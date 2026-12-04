-- Pasa Competitive Multiplayer Schema (Supabase PostgreSQL + RLS)
-- Incorporates RULES.md v2.0, single-JSONB moves[], equip_cosmetic RPC, and skill-only cup constraints.

create extension if not exists "pgcrypto";

-- 1. Users (auto-seeded from auth.users trigger; equipped_loadout mutated only via equip_cosmetic RPC)
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  avatar_url text,
  wallet_address text unique,
  equipped_loadout jsonb not null default '{
    "boardTheme": "classic_sandstone",
    "stickSkin": "carved_ivory",
    "pieceSet": "traditional_carved",
    "flourish": "classic",
    "soundPack": "classic",
    "avatarFrame": "none"
  }'::jsonb,
  seasonal_crest text not null default 'none'
    check (seasonal_crest in ('none', 'senapati', 'maharaja', 'chakravartin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Elo Ratings (4 separate ladders)
create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  ladder text not null check (ladder in ('classic_dice_2v2', 'classic_dice_ffa', 'sabha_2v2', 'sabha_ffa')),
  elo int not null default 1200,
  peak_elo int not null default 1200,
  games_played int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  updated_at timestamptz not null default now(),
  unique(user_id, ladder)
);

create index idx_ratings_ladder_elo on public.ratings(ladder, elo desc);

-- 3. Tournaments (Sabha Cups & Self-Serve Sponsored Lobbies)
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  cup_id_bytes32 text unique not null,
  title text not null,
  cup_type text not null check (cup_type in ('sabha_cup', 'sponsored_lobby')),
  rule_engine text not null default 'sabha_diceless'
    check (rule_engine in ('sabha_diceless', 'classic_dice')),
  mode text not null check (mode in ('2v2_alliance', '4p_rapid')),
  status text not null default 'funding'
    check (status in ('funding', 'registration', 'in_progress', 'settling', 'settled', 'refunded')),
  sponsor_address text not null,
  is_platform_sponsored boolean not null default false,
  total_prize_usdc bigint not null default 0 check (total_prize_usdc >= 0),
  payout_bps int[] not null,
  platform_fee_bps int not null default 1000 check (platform_fee_bps >= 0 and platform_fee_bps <= 2000),
  expiry_timestamp timestamptz not null,
  max_participants int not null default 16,
  bracket_state jsonb not null default '{}'::jsonb,
  create_tx_hash text,
  settlement_tx_hash text,
  final_transcript_hash text,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  constraint chk_funded_cups_diceless_only check (total_prize_usdc = 0 or rule_engine = 'sabha_diceless')
);

create index idx_tournaments_status on public.tournaments(status, created_at desc);

-- 4. Tournament Entries (100% free entry; payout_wallet_address only for sponsor prizes)
create table public.tournament_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  team_key text,
  payout_wallet_address text not null,
  seed int,
  final_placement int,
  payout_usdc bigint not null default 0,
  joined_at timestamptz not null default now(),
  unique(tournament_id, user_id)
);

-- 5. Matches (stores canonical moves[] jsonb directly on match record)
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text unique,
  rule_engine text not null check (rule_engine in ('classic_dice', 'sabha_diceless')),
  queue_type text not null check (queue_type in ('2v2_alliance', '4p_rapid', 'custom')),
  ladder text check (ladder in ('classic_dice_2v2', 'classic_dice_ffa', 'sabha_2v2', 'sabha_ffa')),
  is_ranked boolean not null default true,
  alliance_break_enabled boolean not null default false,
  time_control jsonb not null default '{"type":"fischer","initialMs":300000,"incrementMs":3000}'::jsonb,
  status text not null default 'playing' check (status in ('waiting', 'playing', 'finished', 'aborted')),
  termination_reason text,
  seats jsonb not null default '{}'::jsonb,
  sinhasana_claims jsonb not null default '{}'::jsonb,
  moves jsonb not null default '[]'::jsonb,
  winning_team text check (winning_team in ('red_yellow', 'blue_green')),
  winner_user_id uuid references public.users(id),
  transcript_hash text,
  tournament_id uuid references public.tournaments(id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chk_ranked_no_alliance_break check (not (is_ranked and alliance_break_enabled))
);

create index idx_matches_status_mode on public.matches(status, rule_engine, queue_type, created_at desc);

-- 6. Cosmetics Catalog ("Pasa Atelier" — strictly one-way, non-transferable)
create table public.cosmetics_catalog (
  id text primary key,
  category text not null check (category in ('board_theme', 'stick_skin', 'piece_set', 'flourish', 'sound_pack', 'avatar_frame')),
  name text not null,
  description text not null,
  price_inr_paise int not null check (price_inr_paise >= 0),
  price_usdc_micro bigint not null check (price_usdc_micro >= 0),
  asset_config jsonb not null default '{}'::jsonb,
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 7. User Inventory (permanent, non-transferable ownership)
create table public.user_inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  cosmetic_id text not null references public.cosmetics_catalog(id),
  acquired_via text not null check (acquired_via in ('default', 'razorpay', 'base_usdc', 'seasonal_reward')),
  payment_ref text unique,
  acquired_at timestamptz not null default now(),
  unique(user_id, cosmetic_id)
);

create index idx_user_inventory_user on public.user_inventory(user_id);

-- 8. Payment Orders (idempotent checkout tracking)
create table public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  cosmetic_id text not null references public.cosmetics_catalog(id),
  provider text not null check (provider in ('razorpay', 'base_usdc')),
  external_order_id text unique not null,
  tx_hash text unique,
  amount bigint not null check (amount > 0),
  currency text not null check (currency in ('INR', 'USDC')),
  status text not null default 'pending' check (status in ('pending', 'settled', 'failed')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

-- ============================================================================
-- Triggers & Security-Definer RPCs
-- ============================================================================

-- Auto-seed public.users + 4 Elo ratings rows on auth.users signup
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_name text;
begin
  base_name := coalesce(
    nullif(regexp_replace(split_part(coalesce(new.email, 'player'), '@', 1), '[^a-zA-Z0-9_]', '', 'g'), ''),
    'senapati'
  ) || '_' || substr(new.id::text, 1, 6);

  insert into public.users (id, username, avatar_url)
  values (
    new.id,
    base_name,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.ratings (user_id, ladder, elo, peak_elo)
  values
    (new.id, 'classic_dice_2v2', 1200, 1200),
    (new.id, 'classic_dice_ffa', 1200, 1200),
    (new.id, 'sabha_2v2', 1200, 1200),
    (new.id, 'sabha_ffa', 1200, 1200)
  on conflict (user_id, ladder) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Secure cosmetic equipping RPC: verifies default or owned item before mutating equipped_loadout
create or replace function public.equip_cosmetic(p_cosmetic_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_category text;
  v_is_default boolean;
  v_owned boolean;
  v_loadout_key text;
  v_updated jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select category, is_default
  into v_category, v_is_default
  from public.cosmetics_catalog
  where id = p_cosmetic_id and is_active = true;

  if v_category is null then
    raise exception 'Cosmetic item not found or inactive';
  end if;

  if not v_is_default then
    select exists (
      select 1 from public.user_inventory
      where user_id = v_uid and cosmetic_id = p_cosmetic_id
    ) into v_owned;

    if not v_owned then
      raise exception 'Cosmetic item not owned';
    end if;
  end if;

  v_loadout_key := case v_category
    when 'board_theme' then 'boardTheme'
    when 'stick_skin' then 'stickSkin'
    when 'piece_set' then 'pieceSet'
    when 'flourish' then 'flourish'
    when 'sound_pack' then 'soundPack'
    when 'avatar_frame' then 'avatarFrame'
  end;

  update public.users
  set
    equipped_loadout = jsonb_set(equipped_loadout, array[v_loadout_key], to_jsonb(p_cosmetic_id), true),
    updated_at = now()
  where id = v_uid
  returning equipped_loadout into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.equip_cosmetic(text) from public;
grant execute on function public.equip_cosmetic(text) to authenticated;

-- ============================================================================
-- Row-Level Security (RLS)
-- ============================================================================

alter table public.users enable row level security;
alter table public.ratings enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_entries enable row level security;
alter table public.matches enable row level security;
alter table public.cosmetics_catalog enable row level security;
alter table public.user_inventory enable row level security;
alter table public.payment_orders enable row level security;

-- Users: public read; owner may ONLY update username, avatar_url, wallet_address (never equipped_loadout or seasonal_crest)
create policy "Public read users"
  on public.users for select
  using (true);

create policy "Users update own profile fields only"
  on public.users for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and equipped_loadout is not distinct from (select u.equipped_loadout from public.users u where u.id = auth.uid())
    and seasonal_crest is not distinct from (select u.seasonal_crest from public.users u where u.id = auth.uid())
  );

-- Ratings, Catalog, Tournaments, Entries: public read, service_role writes
create policy "Public read ratings" on public.ratings for select using (true);
create policy "Public read catalog" on public.cosmetics_catalog for select using (is_active = true);
create policy "Public read tournaments" on public.tournaments for select using (true);
create policy "Public read tournament entries" on public.tournament_entries for select using (true);

-- Matches: public read on finished or non-ranked matches (live ranked FFA masking enforced by DO)
create policy "Public read finished or casual matches"
  on public.matches for select
  using (status = 'finished' or not (is_ranked and queue_type = '4p_rapid'));

-- User Inventory & Payment Orders: strictly owner read, service_role write
create policy "Owner read inventory"
  on public.user_inventory for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Owner read payment orders"
  on public.payment_orders for select
  to authenticated
  using (auth.uid() = user_id);

-- Seed Default Cosmetics
insert into public.cosmetics_catalog (id, category, name, description, price_inr_paise, price_usdc_micro, is_default)
values
  ('classic_sandstone', 'board_theme', 'Classic Sandstone', 'Warm sandstone & weathered teak squares', 0, 0, true),
  ('carved_ivory', 'stick_skin', 'Carved Ivory Pashaka', 'Traditional bone-ivory oblong stick with ebony pips', 0, 0, true),
  ('traditional_carved', 'piece_set', 'Traditional Carved', 'Classical Indian Chaturaji silhouettes', 0, 0, true),
  ('classic', 'flourish', 'Classic Capture', 'Crisp ring & directional chime', 0, 0, true),
  ('classic', 'sound_pack', 'Wood & Ivory', 'Procedural sandalwood and bone-stick acoustics', 0, 0, true),
  ('none', 'avatar_frame', 'No Frame', 'Clean player crest border', 0, 0, true)
on conflict (id) do nothing;
