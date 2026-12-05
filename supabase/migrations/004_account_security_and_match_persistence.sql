-- ============================================================================
-- Pasa P-04: Account security, profile preferences, normalized match
-- participants, atomic match completion, signed guest claiming, and wallet
-- signature binding.
--
-- STATUS: DRAFT — DO NOT APPLY REMOTELY UNTIL OWNER REVIEW.
--
-- This migration is additive and idempotent where PostgreSQL permits it. It
-- builds on 001_competitive_schema.sql, 002_atelier_seed.sql, and
-- 003_tournament_claims.sql and does not drop or rewrite existing data.
--
-- Design notes:
--  * Row-level security (RLS) is not column-level ACL. Direct writes to
--    security-sensitive tables are revoked from anon/authenticated and
--    replaced with explicit column grants or SECURITY DEFINER RPCs.
--  * SUPABASE_SERVICE_ROLE_KEY stays server-side. Only the authoritative
--    server calls complete_match(), consume_wallet_binding(), and
--    claim_guest_matches().
--  * Match completion and Elo updates happen in one transaction, keyed by
--    match id, so retries are idempotent and concurrent completions cannot
--    lose rating updates.
--  * Guest/bot seats use nullable user_id plus a guest_id so foreign keys to
--    auth.users never break.
--  * Wallet binding is verified off-database (viem EIP-191), then a single-use
--    nonce is consumed here. PostgreSQL cannot recover secp256k1 signatures.
--  * Guest receipts are HMAC-signed by the server; this migration stores the
--    receipt and consumes it exactly once.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Small helper: safe UUID parsing for legacy jsonb seat payloads.
-- ----------------------------------------------------------------------------
create or replace function public.try_uuid(p_value text)
returns uuid
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_value is null or btrim(p_value) = '' then
    return null;
  end if;
  return p_value::uuid;
exception
  when others then
    return null;
end;
$$;

revoke all on function public.try_uuid(text) from public;

-- ----------------------------------------------------------------------------
-- 1. Profile preferences (cross-device, additive to users.equipped_loadout)
-- ----------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id uuid primary key references public.users(id) on delete cascade,
  auto_rotate_board boolean not null default true,
  audio_muted boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table public.user_preferences is
  'Cross-device client preferences. Writes only through public.update_profile().';

-- Seed preferences for existing accounts.
insert into public.user_preferences (user_id)
select id from public.users
on conflict (user_id) do nothing;

-- Seed preferences for every future public.users row (which is itself created
-- by the existing on_auth_user_created trigger).
create or replace function public.seed_user_preferences()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_public_user_created_preferences on public.users;
create trigger on_public_user_created_preferences
  after insert on public.users
  for each row execute function public.seed_user_preferences();

-- ----------------------------------------------------------------------------
-- 2. Normalized match participants
-- ----------------------------------------------------------------------------
create table if not exists public.match_participants (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  seat text not null check (seat in ('red', 'blue', 'yellow', 'green')),
  user_id uuid references public.users(id) on delete set null,
  guest_id text,
  is_bot boolean not null default false,
  username text not null,
  team text check (team in ('red_yellow', 'blue_green')),
  placement int check (placement between 1 and 4),
  points int not null default 0,
  elo_before int,
  elo_delta int not null default 0,
  elo_after int,
  forfeited boolean not null default false,
  created_at timestamptz not null default now(),
  unique (match_id, seat),
  constraint chk_match_participant_identity
    check (is_bot or user_id is not null or guest_id is not null)
);

create index if not exists idx_match_participants_match
  on public.match_participants(match_id);
create index if not exists idx_match_participants_user_history
  on public.match_participants(user_id, created_at desc)
  where user_id is not null;
create index if not exists idx_match_participants_guest
  on public.match_participants(guest_id)
  where guest_id is not null;
create unique index if not exists uq_match_participants_match_user
  on public.match_participants(match_id, user_id)
  where user_id is not null;

comment on table public.match_participants is
  'Normalized seats for a match. user_id is set only for verified Supabase accounts; guest_id covers guest seats; bots have is_bot = true.';

-- Best-effort backfill from the legacy matches.seats jsonb shape. Only rows
-- that satisfy chk_match_participant_identity are inserted.
with parsed as (
  select
    m.id as match_id,
    s.key as seat,
    public.try_uuid(s.value->>'userId') as user_uuid,
    s.value as seat_json
  from public.matches m
  cross join lateral jsonb_each(
    case
      when jsonb_typeof(m.seats) = 'object' then m.seats
      else '{}'::jsonb
    end
  ) as s
  where s.key in ('red', 'blue', 'yellow', 'green')
)
insert into public.match_participants (
  match_id,
  seat,
  user_id,
  guest_id,
  is_bot,
  username,
  team,
  placement,
  points,
  elo_delta,
  forfeited
)
select
  p.match_id,
  p.seat,
  u.id,
  case
    when u.id is not null then null
    when (p.seat_json->>'userId') is null then null
    when (p.seat_json->>'userId') like 'bot-%' then null
    else p.seat_json->>'userId'
  end,
  coalesce((p.seat_json->>'userId') like 'bot-%', false),
  coalesce(nullif(p.seat_json->>'username', ''), 'Player'),
  nullif(p.seat_json->>'team', ''),
  nullif(p.seat_json->>'placement', '')::int,
  coalesce((p.seat_json->>'points')::int, 0),
  coalesce((p.seat_json->>'eloDelta')::int, 0),
  coalesce((p.seat_json->>'forfeited')::boolean, false)
from parsed p
left join public.users u on u.id = p.user_uuid
where coalesce((p.seat_json->>'userId') like 'bot-%', false)
   or u.id is not null
   or (
     (p.seat_json->>'userId') is not null
     and (p.seat_json->>'userId') not like 'bot-%'
   )
on conflict (match_id, seat) do nothing;

-- ----------------------------------------------------------------------------
-- 3. Signed guest receipts and claims
-- ----------------------------------------------------------------------------
create table if not exists public.guest_receipts (
  id uuid primary key default gen_random_uuid(),
  guest_id text not null,
  user_id uuid references public.users(id) on delete set null,
  match_ids uuid[] not null default '{}'::uuid[],
  payload_hash text not null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  consumed_by uuid references public.users(id) on delete set null,
  unique (guest_id, payload_hash)
);

create index if not exists idx_guest_receipts_open
  on public.guest_receipts(guest_id, expires_at)
  where consumed_at is null;

create table if not exists public.guest_claims (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.guest_receipts(id) on delete cascade,
  guest_id text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  match_ids uuid[] not null default '{}'::uuid[],
  claimed_count int not null default 0,
  claimed_at timestamptz not null default now(),
  unique (receipt_id)
);

create index if not exists idx_guest_claims_user
  on public.guest_claims(user_id, claimed_at desc);

comment on table public.guest_receipts is
  'Server-issued, HMAC-signed guest history receipts. The HMAC is verified off-database; this row makes claiming single-use and auditable.';
comment on table public.guest_claims is
  'Audit of guest match ownership transfers. Claiming attaches history; it does not retroactively replay Elo.';

-- ----------------------------------------------------------------------------
-- 4. Wallet signature binding (nonce + audit)
-- ----------------------------------------------------------------------------
create table if not exists public.wallet_link_nonces (
  nonce text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  address text not null,
  message text not null,
  chain_id int not null default 8453,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  signature_hash text
);

create index if not exists idx_wallet_link_nonces_user
  on public.wallet_link_nonces(user_id, consumed_at);

create table if not exists public.wallet_binding_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  address text not null,
  nonce text,
  signature_hash text,
  bound_at timestamptz not null default now()
);

create index if not exists idx_wallet_binding_audit_user
  on public.wallet_binding_audit(user_id, bound_at desc);

-- Case-insensitive uniqueness for wallet addresses, guarded so the migration
-- does not fail on pre-existing case-variant duplicates. The bind RPC also
-- performs this check explicitly.
do $$
begin
  if not exists (
    select 1
    from public.users
    where wallet_address is not null
    group by lower(wallet_address)
    having count(*) > 1
  ) then
    execute 'create unique index if not exists uq_users_wallet_address_lower '
         || 'on public.users (lower(wallet_address)) '
         || 'where wallet_address is not null';
  else
    raise notice 'Skipping uq_users_wallet_address_lower: duplicate case-variant wallet addresses exist; clean them up before re-running.';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. RLS for the new tables
-- ----------------------------------------------------------------------------
alter table public.user_preferences enable row level security;
alter table public.match_participants enable row level security;
alter table public.guest_receipts enable row level security;
alter table public.guest_claims enable row level security;
alter table public.wallet_link_nonces enable row level security;
alter table public.wallet_binding_audit enable row level security;

-- Preferences are owner-readable; writes go through public.update_profile().
drop policy if exists "Owner read preferences" on public.user_preferences;
create policy "Owner read preferences"
  on public.user_preferences for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Participants are readable when the parent match is publicly visible, or
-- when the row belongs to the current account (covers live ranked FFA seats).
drop policy if exists "Read participants of visible matches" on public.match_participants;
create policy "Read participants of visible matches"
  on public.match_participants for select
  to anon, authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.matches m
      where m.id = public.match_participants.match_id
        and (
          m.status = 'finished'
          or not (m.is_ranked and m.queue_type = '4p_rapid')
        )
    )
  );

-- guest_receipts, guest_claims, wallet_link_nonces, wallet_binding_audit:
-- RLS is enabled with no policies, which denies anon/authenticated. The
-- service role bypasses RLS and is the only caller of the RPCs below.

-- ----------------------------------------------------------------------------
-- 6. Column-level grants (RLS is row-level, not column ACL)
-- ----------------------------------------------------------------------------
-- Users: public profile read, but wallet_address is no longer exposed to
-- clients. Direct writes are limited to username/avatar_url; loadout, crest,
-- and wallet binding go through RPCs.
revoke all on public.users from anon, authenticated;
grant select (id, username, avatar_url, equipped_loadout, seasonal_crest, created_at, updated_at)
  on public.users to anon, authenticated;
grant update (username, avatar_url) on public.users to authenticated;

-- Ratings and matches are server-authored.
revoke all on public.ratings from anon, authenticated;
grant select on public.ratings to anon, authenticated;

revoke all on public.matches from anon, authenticated;
grant select on public.matches to anon, authenticated;

-- Tournaments and entries are server-authored. Payout wallet addresses are
-- intentionally omitted from the client-readable column list.
revoke all on public.tournaments from anon, authenticated;
grant select on public.tournaments to anon, authenticated;

revoke all on public.tournament_entries from anon, authenticated;
grant select (
  id,
  tournament_id,
  user_id,
  team_key,
  seed,
  final_placement,
  payout_usdc,
  joined_at
) on public.tournament_entries to anon, authenticated;

-- Catalog is read-only to clients.
revoke all on public.cosmetics_catalog from anon, authenticated;
grant select on public.cosmetics_catalog to anon, authenticated;

-- Inventory and payment orders remain owner-readable via RLS, server-written.
revoke all on public.user_inventory from anon, authenticated;
grant select on public.user_inventory to authenticated;

revoke all on public.payment_orders from anon, authenticated;
grant select on public.payment_orders to authenticated;

-- New tables.
revoke all on public.user_preferences from anon, authenticated;
grant select on public.user_preferences to authenticated;

revoke all on public.match_participants from anon, authenticated;
grant select on public.match_participants to anon, authenticated;

revoke all on public.guest_receipts from anon, authenticated;
revoke all on public.guest_claims from anon, authenticated;
revoke all on public.wallet_link_nonces from anon, authenticated;
revoke all on public.wallet_binding_audit from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. Security-definer RPC: profile + preferences
-- ----------------------------------------------------------------------------
create or replace function public.update_profile(
  p_username text default null,
  p_avatar_url text default null,
  p_preferences jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_username text;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_username := nullif(btrim(coalesce(p_username, '')), '');
  if v_username is not null then
    if char_length(v_username) < 3 or char_length(v_username) > 24 then
      raise exception 'Username must be between 3 and 24 characters';
    end if;
    if v_username !~ '^[A-Za-z0-9 _.-]+$' then
      raise exception 'Username may only contain letters, numbers, spaces, _, ., and -';
    end if;

    update public.users
    set username = v_username,
        updated_at = now()
    where id = v_uid;
  end if;

  if p_avatar_url is not null then
    if char_length(p_avatar_url) > 2048 then
      raise exception 'Avatar URL is too long';
    end if;

    update public.users
    set avatar_url = nullif(btrim(p_avatar_url), ''),
        updated_at = now()
    where id = v_uid;
  end if;

  if p_preferences is not null then
    if jsonb_typeof(p_preferences) <> 'object' then
      raise exception 'Preferences must be a JSON object';
    end if;

    update public.user_preferences
    set auto_rotate_board = case
          when jsonb_typeof(p_preferences->'autoRotateBoard') = 'boolean'
            then (p_preferences->>'autoRotateBoard')::boolean
          else auto_rotate_board
        end,
        audio_muted = case
          when jsonb_typeof(p_preferences->'audioMuted') = 'boolean'
            then (p_preferences->>'audioMuted')::boolean
          else audio_muted
        end,
        updated_at = now()
    where user_id = v_uid;
  end if;

  select
    to_jsonb(u) || jsonb_build_object('preferences', to_jsonb(p))
  into v_result
  from public.users u
  left join public.user_preferences p on p.user_id = u.id
  where u.id = v_uid;

  return v_result;
exception
  when unique_violation then
    raise exception 'Username is already taken';
end;
$$;

revoke all on function public.update_profile(text, text, jsonb) from public;
grant execute on function public.update_profile(text, text, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 8. Security-definer RPC: wallet signature binding
-- ----------------------------------------------------------------------------
create or replace function public.issue_wallet_nonce(
  p_address text,
  p_chain_id int default 8453
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_address text;
  v_nonce text;
  v_message text;
  v_expires_at timestamptz := now() + interval '10 minutes';
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_address := lower(btrim(coalesce(p_address, '')));
  if v_address !~ '^0x[0-9a-f]{40}$' then
    raise exception 'Invalid EVM address';
  end if;
  if p_chain_id not in (8453, 84532) then
    raise exception 'Unsupported chain; expected Base (8453) or Base Sepolia (84532)';
  end if;

  if exists (
    select 1
    from public.users
    where id <> v_uid
      and lower(wallet_address) = v_address
  ) then
    raise exception 'Wallet address is already bound to another account';
  end if;

  -- Invalidate any previous unconsumed nonce for this account.
  update public.wallet_link_nonces
  set consumed_at = now()
  where user_id = v_uid
    and consumed_at is null;

  v_nonce := replace(gen_random_uuid()::text, '-', '');
  v_message := format(
    E'Pasa Wallet Binding\n\nAddress: %s\nNonce: %s\nIssued At: %s\nChain ID: %s',
    v_address,
    v_nonce,
    to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    p_chain_id
  );

  insert into public.wallet_link_nonces (
    nonce, user_id, address, message, chain_id, expires_at
  )
  values (
    v_nonce, v_uid, v_address, v_message, p_chain_id, v_expires_at
  );

  return jsonb_build_object(
    'nonce', v_nonce,
    'message', v_message,
    'chainId', p_chain_id,
    'expiresAt', v_expires_at
  );
end;
$$;

revoke all on function public.issue_wallet_nonce(text, int) from public;
grant execute on function public.issue_wallet_nonce(text, int) to authenticated;

create or replace function public.consume_wallet_binding(
  p_user_id uuid,
  p_address text,
  p_nonce text,
  p_signature_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_address text;
  v_nonce public.wallet_link_nonces%rowtype;
begin
  if p_user_id is null or p_nonce is null or btrim(p_nonce) = '' then
    raise exception 'user id and wallet nonce are required';
  end if;

  v_address := lower(btrim(coalesce(p_address, '')));
  if v_address !~ '^0x[0-9a-f]{40}$' then
    raise exception 'Invalid EVM address';
  end if;

  select *
  into v_nonce
  from public.wallet_link_nonces
  where nonce = p_nonce
    and user_id = p_user_id
    and lower(address) = v_address
  for update;

  if not found then
    raise exception 'Wallet nonce not found';
  end if;
  if v_nonce.consumed_at is not null then
    raise exception 'Wallet nonce has already been used';
  end if;
  if v_nonce.expires_at <= now() then
    raise exception 'Wallet nonce has expired';
  end if;

  if exists (
    select 1
    from public.users
    where id <> p_user_id
      and lower(wallet_address) = v_address
  ) then
    raise exception 'Wallet address is already bound to another account';
  end if;

  update public.users
  set wallet_address = v_address,
      updated_at = now()
  where id = p_user_id;

  update public.wallet_link_nonces
  set consumed_at = now(),
      signature_hash = p_signature_hash
  where nonce = p_nonce;

  insert into public.wallet_binding_audit (
    user_id, address, nonce, signature_hash
  )
  values (
    p_user_id, v_address, p_nonce, p_signature_hash
  );

  return jsonb_build_object('ok', true, 'walletAddress', v_address);
end;
$$;

revoke all on function public.consume_wallet_binding(uuid, text, text, text) from public;
grant execute on function public.consume_wallet_binding(uuid, text, text, text) to service_role;

-- ----------------------------------------------------------------------------
-- 9. Security-definer RPC: atomic match completion + Elo
-- ----------------------------------------------------------------------------
create or replace function public.complete_match(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match jsonb := p_payload->'match';
  v_participants jsonb := coalesce(p_payload->'participants', '[]'::jsonb);
  v_match_id uuid;
  v_inserted_id uuid;
  v_is_ranked boolean;
  v_ladder text;
  v_participant jsonb;
  v_seat text;
  v_user_uuid uuid;
  v_guest_id text;
  v_is_bot boolean;
  v_delta int;
  v_elo_before int;
  v_elo_after int;
  v_won boolean;
  v_rated int := 0;
  v_participant_count int := 0;
  v_winner_seat text;
begin
  if v_match is null or jsonb_typeof(v_match) <> 'object' then
    raise exception 'complete_match: match payload is required';
  end if;
  if jsonb_typeof(v_participants) <> 'array' then
    raise exception 'complete_match: participants must be an array';
  end if;
  if jsonb_array_length(v_participants) = 0 then
    raise exception 'complete_match: at least one participant is required';
  end if;

  v_match_id := public.try_uuid(v_match->>'id');
  if v_match_id is null then
    raise exception 'complete_match: match.id must be a UUID';
  end if;

  v_is_ranked := coalesce((v_match->>'isRanked')::boolean, false);
  v_ladder := nullif(v_match->>'ladder', '');

  insert into public.matches (
    id,
    room_code,
    rule_engine,
    queue_type,
    ladder,
    is_ranked,
    alliance_break_enabled,
    time_control,
    status,
    termination_reason,
    seats,
    sinhasana_claims,
    moves,
    winning_team,
    winner_user_id,
    transcript_hash,
    tournament_id,
    started_at,
    finished_at
  )
  values (
    v_match_id,
    nullif(v_match->>'roomCode', ''),
    coalesce(v_match->>'ruleEngine', 'classic_dice'),
    coalesce(v_match->>'queueType', 'custom'),
    v_ladder,
    v_is_ranked,
    coalesce((v_match->>'allianceBreakEnabled')::boolean, false),
    coalesce(
      v_match->'timeControl',
      '{"type":"fischer","initialMs":300000,"incrementMs":3000}'::jsonb
    ),
    coalesce(v_match->>'status', 'finished'),
    nullif(v_match->>'terminationReason', ''),
    coalesce(v_match->'seats', '{}'::jsonb),
    coalesce(v_match->'sinhasanaClaims', '{}'::jsonb),
    coalesce(v_match->'moves', '[]'::jsonb),
    nullif(v_match->>'winningTeam', ''),
    null,
    nullif(v_match->>'transcriptHash', ''),
    public.try_uuid(v_match->>'tournamentId'),
    coalesce(nullif(v_match->>'startedAt', '')::timestamptz, now()),
    coalesce(nullif(v_match->>'finishedAt', '')::timestamptz, now())
  )
  on conflict (id) do nothing
  returning id into v_inserted_id;

  -- Idempotency: a retry after a committed completion must not replay Elo.
  if v_inserted_id is null then
    return jsonb_build_object(
      'status', 'already_completed',
      'matchId', v_match_id
    );
  end if;

  for v_participant in
    select value from jsonb_array_elements(v_participants)
  loop
    v_seat := v_participant->>'seat';
    if v_seat is null or v_seat not in ('red', 'blue', 'yellow', 'green') then
      raise exception 'complete_match: invalid seat %', v_seat;
    end if;

    v_user_uuid := public.try_uuid(v_participant->>'userId');
    if v_user_uuid is not null
       and not exists (select 1 from public.users u where u.id = v_user_uuid) then
      v_user_uuid := null;
    end if;

    v_is_bot := coalesce((v_participant->>'isBot')::boolean, false);

    v_guest_id := nullif(v_participant->>'guestId', '');
    if v_guest_id is null and v_user_uuid is null and not v_is_bot then
      v_guest_id := nullif(v_participant->>'userId', '');
    end if;

    if not v_is_bot and v_user_uuid is null and v_guest_id is null then
      raise exception
        'complete_match: seat % needs a verified userId, a guestId, or isBot=true',
        v_seat;
    end if;

    insert into public.match_participants (
      match_id,
      seat,
      user_id,
      guest_id,
      is_bot,
      username,
      team,
      placement,
      points,
      elo_before,
      elo_delta,
      elo_after,
      forfeited
    )
    values (
      v_match_id,
      v_seat,
      v_user_uuid,
      v_guest_id,
      v_is_bot,
      coalesce(nullif(v_participant->>'username', ''), 'Player'),
      nullif(v_participant->>'team', ''),
      nullif(v_participant->>'placement', '')::int,
      coalesce((v_participant->>'points')::int, 0),
      nullif(v_participant->>'eloBefore', '')::int,
      coalesce((v_participant->>'eloDelta')::int, 0),
      nullif(v_participant->>'eloAfter', '')::int,
      coalesce((v_participant->>'forfeited')::boolean, false)
    )
    on conflict (match_id, seat) do nothing;

    v_participant_count := v_participant_count + 1;

    if v_is_ranked
       and v_ladder is not null
       and v_user_uuid is not null
       and not v_is_bot then
      v_delta := coalesce((v_participant->>'eloDelta')::int, 0);

      -- Serialize rating updates for this (user, ladder) pair so concurrent
      -- match completions cannot lose an update.
      perform pg_advisory_xact_lock(
        hashtextextended(v_user_uuid::text || ':' || v_ladder, 0)
      );

      select elo
      into v_elo_before
      from public.ratings
      where user_id = v_user_uuid
        and ladder = v_ladder;

      if not found then
        v_elo_before := 1200;
      end if;

      v_elo_after := greatest(100, v_elo_before + v_delta);
      v_won := coalesce(nullif(v_participant->>'placement', '')::int, 4) = 1;

      insert into public.ratings (
        user_id,
        ladder,
        elo,
        peak_elo,
        games_played,
        wins,
        losses,
        updated_at
      )
      values (
        v_user_uuid,
        v_ladder,
        v_elo_after,
        v_elo_after,
        1,
        case when v_won then 1 else 0 end,
        case when v_won then 0 else 1 end,
        now()
      )
      on conflict (user_id, ladder) do update
      set elo = excluded.elo,
          peak_elo = greatest(public.ratings.peak_elo, excluded.elo),
          games_played = public.ratings.games_played + 1,
          wins = public.ratings.wins + case when v_won then 1 else 0 end,
          losses = public.ratings.losses + case when v_won then 0 else 1 end,
          updated_at = now();

      update public.match_participants
      set elo_before = v_elo_before,
          elo_after = v_elo_after,
          elo_delta = v_delta
      where match_id = v_match_id
        and seat = v_seat;

      v_rated := v_rated + 1;
    end if;
  end loop;

  v_winner_seat := nullif(v_match->>'winnerSeat', '');
  if v_winner_seat in ('red', 'blue', 'yellow', 'green') then
    update public.matches m
    set winner_user_id = (
      select mp.user_id
      from public.match_participants mp
      where mp.match_id = m.id
        and mp.seat = v_winner_seat
        and mp.user_id is not null
    )
    where m.id = v_match_id;
  end if;

  return jsonb_build_object(
    'status', 'completed',
    'matchId', v_match_id,
    'participants', v_participant_count,
    'ratedParticipants', v_rated
  );
end;
$$;

revoke all on function public.complete_match(jsonb) from public;
grant execute on function public.complete_match(jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 10. Security-definer RPC: claim signed guest receipt
-- ----------------------------------------------------------------------------
create or replace function public.claim_guest_matches(
  p_user_id uuid,
  p_receipt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_receipt public.guest_receipts%rowtype;
  v_existing public.guest_claims%rowtype;
  v_match_id uuid;
  v_claimed int := 0;
begin
  if p_user_id is null or p_receipt_id is null then
    raise exception 'user id and receipt id are required';
  end if;

  select *
  into v_receipt
  from public.guest_receipts
  where id = p_receipt_id
  for update;

  if not found then
    raise exception 'Guest receipt not found';
  end if;

  if v_receipt.consumed_at is not null then
    select *
    into v_existing
    from public.guest_claims
    where receipt_id = p_receipt_id;

    return jsonb_build_object(
      'status', 'already_claimed',
      'claimedMatches', coalesce(v_existing.claimed_count, 0)
    );
  end if;

  if v_receipt.expires_at <= now() then
    raise exception 'Guest receipt has expired';
  end if;
  if v_receipt.user_id is not null and v_receipt.user_id <> p_user_id then
    raise exception 'Guest receipt belongs to another account';
  end if;

  foreach v_match_id in array v_receipt.match_ids loop
    update public.match_participants
    set user_id = p_user_id,
        guest_id = null
    where match_id = v_match_id
      and guest_id = v_receipt.guest_id
      and user_id is null
      and is_bot = false;

    if found then
      v_claimed := v_claimed + 1;
    end if;
  end loop;

  insert into public.guest_claims (
    receipt_id,
    guest_id,
    user_id,
    match_ids,
    claimed_count
  )
  values (
    p_receipt_id,
    v_receipt.guest_id,
    p_user_id,
    v_receipt.match_ids,
    v_claimed
  );

  update public.guest_receipts
  set consumed_at = now(),
      consumed_by = p_user_id,
      user_id = coalesce(user_id, p_user_id)
  where id = p_receipt_id;

  return jsonb_build_object(
    'status', 'claimed',
    'claimedMatches', v_claimed
  );
end;
$$;

revoke all on function public.claim_guest_matches(uuid, uuid) from public;
grant execute on function public.claim_guest_matches(uuid, uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 11. PostgREST schema cache
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';
