-- Phase 3: Non-Custodial Base Escrow Claim Tracking & Oracle Attestations
alter table public.tournaments
  add column if not exists oracle_signature text,
  add column if not exists winners_roster jsonb,
  add column if not exists claimed_slots int[] not null default '{}';

create index if not exists idx_tournaments_cup_id
  on public.tournaments(cup_id_bytes32);

-- Guardrail confirmation: funded USDC cups must always use skill-only sabha_diceless engine
-- and maintain zero entry fee on tournament_entries (payout_usdc records claimable allocation).
comment on column public.tournaments.oracle_signature is
  'EIP-712 SettleCup(bytes32 cupId,address[] winners,bytes32 finalTranscriptHash) signature issued by oracle.';
comment on column public.tournaments.winners_roster is
  'Ordered array of {slotIndex,userId,username,walletAddress,placement,amountUsdc} matching payout_bps.';
comment on column public.tournaments.claimed_slots is
  'Zero-based payout_bps slot indices confirmed claimed on-chain via PasaEscrow.PrizeClaimed.';
