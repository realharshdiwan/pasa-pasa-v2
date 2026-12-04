import crypto from 'node:crypto'
import {
  createPublicClient,
  decodeEventLog,
  http,
  isAddress,
  keccak256,
  toHex,
  type Address,
  type Hex,
  type TransactionReceipt,
} from 'viem'
import { base, baseSepolia } from 'viem/chains'
import {
  ATTEST_CHAIN_FALLBACK_ESCROW,
  buildSeededTournaments,
} from './tournamentSeeds.ts'
import {
  advanceBracketOnMatchComplete,
  assertSkillOnlyRule,
  createInitialBracketState,
  seedAndStartRoundOne,
  type BracketEntrant,
  type TournamentBracketState,
  type TournamentMode,
  type WinnerSlotRecord,
} from '../../workers/game-server/src/tournamentBracket.ts'
import {
  PASA_ESCROW_ABI,
  getActiveBaseChainId,
} from '../../src/utils/pasaEscrow.ts'
import type { PlayerColor, RuleEngine, TeamId } from '../../packages/engine/src/index.ts'

export type TournamentStatus =
  | 'funding'
  | 'registration'
  | 'in_progress'
  | 'settling'
  | 'settled'
  | 'refunded'

export interface TournamentRecord {
  id: string
  cup_id_bytes32: string
  title: string
  cup_type: 'sabha_cup' | 'sponsored_lobby'
  rule_engine: RuleEngine
  mode: TournamentMode
  status: TournamentStatus
  sponsor_address: string
  is_platform_sponsored: boolean
  total_prize_usdc: number
  payout_bps: number[]
  platform_fee_bps: number
  expiry_timestamp: string
  max_participants: number
  bracket_state: TournamentBracketState
  create_tx_hash: string | null
  settlement_tx_hash: string | null
  final_transcript_hash: string | null
  oracle_signature: string | null
  winners_roster: WinnerSlotRecord[] | null
  claimed_slots: number[]
  created_at: string
  settled_at: string | null
}

export interface TournamentEntryRecord {
  id: string
  tournament_id: string
  user_id: string
  username: string
  team_key: string | null
  payout_wallet_address: string
  seed: number
  final_placement: number | null
  payout_usdc: number
  joined_at: string
}

export interface TournamentDbAdapter {
  listTournaments(): Promise<Array<{ tournament: TournamentRecord; entries: TournamentEntryRecord[] }>>
  getTournament(id: string): Promise<{ tournament: TournamentRecord; entries: TournamentEntryRecord[] } | null>
  getTournamentByCupId(cupIdBytes32: string): Promise<TournamentRecord | null>
  createTournament(record: TournamentRecord): Promise<TournamentRecord>
  addEntry(entry: TournamentEntryRecord): Promise<TournamentEntryRecord>
  updateUserWallet(userId: string, walletAddress: string): Promise<void>
  updateTournament(
    id: string,
    patch: Partial<
      Pick<
        TournamentRecord,
        | 'status'
        | 'bracket_state'
        | 'final_transcript_hash'
        | 'oracle_signature'
        | 'winners_roster'
        | 'claimed_slots'
        | 'settlement_tx_hash'
        | 'settled_at'
      >
    >,
  ): Promise<TournamentRecord | null>
}

export interface TournamentEnvConfig {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  INTERNAL_ORACLE_SECRET?: string
  ORACLE_PRIVATE_KEY?: string
  BASE_RPC_URL?: string
  VITE_BASE_RPC_URL?: string
  VITE_BASE_CHAIN_ID?: string
  VITE_PASA_ESCROW_ADDRESS?: string
  PASA_ESCROW_ADDRESS?: string
}

export function getEscrowAddressFromEnv(env: TournamentEnvConfig = process.env): Address {
  const candidate = env.PASA_ESCROW_ADDRESS || env.VITE_PASA_ESCROW_ADDRESS
  if (candidate && isAddress(candidate)) {
    return candidate
  }
  return ATTEST_CHAIN_FALLBACK_ESCROW
}

export function createBasePublicClientForEnv(env: TournamentEnvConfig = process.env) {
  const chainId = getActiveBaseChainId(env.VITE_BASE_CHAIN_ID)
  const chain = chainId === 84532 ? baseSepolia : base
  const rpcUrl =
    env.BASE_RPC_URL ||
    env.VITE_BASE_RPC_URL ||
    (chainId === 84532 ? 'https://sepolia.base.org' : 'https://mainnet.base.org')
  return createPublicClient({
    chain,
    transport: http(rpcUrl),
  })
}

export function createSupabaseTournamentDb(env: {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}): TournamentDbAdapter {
  const baseUrl = env.SUPABASE_URL.replace(/\/$/, '')
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY

  const headers = (extra?: Record<string, string>) => ({
    'Content-Type': 'application/json',
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    ...extra,
  })

  async function fetchEntriesForTournament(tournamentId: string): Promise<TournamentEntryRecord[]> {
    const res = await fetch(
      `${baseUrl}/rest/v1/tournament_entries?tournament_id=eq.${encodeURIComponent(tournamentId)}&select=*,users(username)&order=seed.asc`,
      { headers: headers() },
    )
    if (!res.ok) return []
    const rows = (await res.json()) as Array<
      Omit<TournamentEntryRecord, 'username'> & { users?: { username?: string } | null }
    >
    return rows.map((r) => ({
      id: r.id,
      tournament_id: r.tournament_id,
      user_id: r.user_id,
      username: r.users?.username ?? `Player_${r.seed ?? 1}`,
      team_key: r.team_key,
      payout_wallet_address: r.payout_wallet_address,
      seed: Number(r.seed ?? 1),
      final_placement: r.final_placement,
      payout_usdc: Number(r.payout_usdc ?? 0),
      joined_at: r.joined_at,
    }))
  }

  return {
    async listTournaments() {
      const res = await fetch(
        `${baseUrl}/rest/v1/tournaments?select=*&order=created_at.desc&limit=30`,
        { headers: headers() },
      )
      if (!res.ok) return []
      const rows = (await res.json()) as TournamentRecord[]
      const withEntries = await Promise.all(
        rows.map(async (t) => ({
          tournament: {
            ...t,
            total_prize_usdc: Number(t.total_prize_usdc),
            claimed_slots: Array.isArray(t.claimed_slots) ? t.claimed_slots : [],
          },
          entries: await fetchEntriesForTournament(t.id),
        })),
      )
      return withEntries
    },

    async getTournament(id) {
      const res = await fetch(
        `${baseUrl}/rest/v1/tournaments?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
        { headers: headers() },
      )
      if (!res.ok) return null
      const rows = (await res.json()) as TournamentRecord[]
      const t = rows[0]
      if (!t) return null
      return {
        tournament: {
          ...t,
          total_prize_usdc: Number(t.total_prize_usdc),
          claimed_slots: Array.isArray(t.claimed_slots) ? t.claimed_slots : [],
        },
        entries: await fetchEntriesForTournament(t.id),
      }
    },

    async getTournamentByCupId(cupIdBytes32) {
      const res = await fetch(
        `${baseUrl}/rest/v1/tournaments?cup_id_bytes32=eq.${encodeURIComponent(cupIdBytes32)}&select=*&limit=1`,
        { headers: headers() },
      )
      if (!res.ok) return null
      const rows = (await res.json()) as TournamentRecord[]
      return rows[0] ?? null
    },

    async createTournament(record) {
      const res = await fetch(`${baseUrl}/rest/v1/tournaments`, {
        method: 'POST',
        headers: headers({ Prefer: 'return=representation' }),
        body: JSON.stringify(record),
      })
      if (!res.ok) {
        throw new Error(`Failed to persist tournament (${res.status})`)
      }
      const rows = (await res.json()) as TournamentRecord[]
      return rows[0]
    },

    async addEntry(entry) {
      const res = await fetch(`${baseUrl}/rest/v1/tournament_entries`, {
        method: 'POST',
        headers: headers({ Prefer: 'return=representation' }),
        body: JSON.stringify({
          id: entry.id,
          tournament_id: entry.tournament_id,
          user_id: entry.user_id,
          team_key: entry.team_key,
          payout_wallet_address: entry.payout_wallet_address,
          seed: entry.seed,
          final_placement: entry.final_placement,
          payout_usdc: entry.payout_usdc,
        }),
      })
      if (!res.ok) {
        const text = await res.text()
        throw new Error(`Unable to register for tournament: ${text}`)
      }
      return entry
    },

    async updateUserWallet(userId, walletAddress) {
      if (!isAddress(walletAddress)) return
      await fetch(`${baseUrl}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: headers(),
        body: JSON.stringify({ wallet_address: walletAddress }),
      })
    },

    async updateTournament(id, patch) {
      const res = await fetch(`${baseUrl}/rest/v1/tournaments?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: headers({ Prefer: 'return=representation' }),
        body: JSON.stringify(patch),
      })
      if (!res.ok) return null
      const rows = (await res.json()) as TournamentRecord[]
      return rows[0] ?? null
    },
  }
}

export class InMemoryTournamentDb implements TournamentDbAdapter {
  public tournaments = new Map<string, TournamentRecord>()
  public entries = new Map<string, TournamentEntryRecord[]>()

  constructor(seedDefaults = true) {
    if (seedDefaults) {
      for (const item of buildSeededTournaments()) {
        this.tournaments.set(item.tournament.id, item.tournament)
        this.entries.set(item.tournament.id, item.entries)
      }
    }
  }

  async listTournaments() {
    return Array.from(this.tournaments.values())
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((t) => ({
        tournament: structuredClone(t),
        entries: structuredClone(this.entries.get(t.id) ?? []),
      }))
  }

  async getTournament(id: string) {
    const t = this.tournaments.get(id)
    if (!t) return null
    return {
      tournament: structuredClone(t),
      entries: structuredClone(this.entries.get(id) ?? []),
    }
  }

  async getTournamentByCupId(cupIdBytes32: string) {
    for (const t of this.tournaments.values()) {
      if (t.cup_id_bytes32.toLowerCase() === cupIdBytes32.toLowerCase()) {
        return structuredClone(t)
      }
    }
    return null
  }

  async createTournament(record: TournamentRecord) {
    this.tournaments.set(record.id, structuredClone(record))
    if (!this.entries.has(record.id)) {
      this.entries.set(record.id, [])
    }
    return structuredClone(record)
  }

  async addEntry(entry: TournamentEntryRecord) {
    const list = this.entries.get(entry.tournament_id) ?? []
    if (list.some((e) => e.user_id === entry.user_id)) {
      throw new Error('You are already registered for this tournament.')
    }
    list.push(structuredClone(entry))
    this.entries.set(entry.tournament_id, list)
    return structuredClone(entry)
  }

  async updateUserWallet(): Promise<void> {
    // No-op in local preview memory
  }

  async updateTournament(
    id: string,
    patch: Partial<
      Pick<
        TournamentRecord,
        | 'status'
        | 'bracket_state'
        | 'final_transcript_hash'
        | 'oracle_signature'
        | 'winners_roster'
        | 'claimed_slots'
        | 'settlement_tx_hash'
        | 'settled_at'
      >
    >,
  ) {
    const existing = this.tournaments.get(id)
    if (!existing) return null
    const updated = { ...existing, ...patch }
    this.tournaments.set(id, updated)
    return structuredClone(updated)
  }
}

const singletonTournamentDb = new InMemoryTournamentDb(true)

export function getTournamentDb(env: TournamentEnvConfig = process.env): TournamentDbAdapter {
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    return createSupabaseTournamentDb({
      SUPABASE_URL: env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
    })
  }
  return singletonTournamentDb
}

export function verifyTimingSafeSecret(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function decodeCupCreatedFromReceipt(params: {
  receipt: Pick<TransactionReceipt, 'status' | 'logs'>
  expectedEscrowAddress: Address
}): {
  cupId: Hex
  sponsor: Address
  totalPrize: number
  expiryTimestamp: number
  appliedFeeBps: number
  payoutBps: number[]
} | null {
  if (params.receipt.status !== 'success') return null
  const target = params.expectedEscrowAddress.toLowerCase()

  for (const log of params.receipt.logs) {
    if (log.address.toLowerCase() !== target) continue
    try {
      const decoded = decodeEventLog({
        abi: PASA_ESCROW_ABI,
        data: log.data,
        topics: log.topics,
      })
      if (decoded.eventName === 'CupCreated') {
        const args = decoded.args as {
          cupId: Hex
          sponsor: Address
          totalPrize: bigint
          expiryTimestamp: bigint
          appliedFeeBps: number
          payoutBps: readonly number[]
        }
        return {
          cupId: args.cupId,
          sponsor: args.sponsor,
          totalPrize: Number(args.totalPrize),
          expiryTimestamp: Number(args.expiryTimestamp),
          appliedFeeBps: Number(args.appliedFeeBps),
          payoutBps: args.payoutBps.map((n) => Number(n)),
        }
      }
    } catch {
      // Skip unrelated event
    }
  }
  return null
}

export function decodePrizeClaimedFromReceipt(params: {
  receipt: Pick<TransactionReceipt, 'status' | 'logs'>
  expectedEscrowAddress: Address
}): {
  cupId: Hex
  slotIndex: number
  winner: Address
  amount: number
  finalTranscriptHash: Hex
} | null {
  if (params.receipt.status !== 'success') return null
  const target = params.expectedEscrowAddress.toLowerCase()

  for (const log of params.receipt.logs) {
    if (log.address.toLowerCase() !== target) continue
    try {
      const decoded = decodeEventLog({
        abi: PASA_ESCROW_ABI,
        data: log.data,
        topics: log.topics,
      })
      if (decoded.eventName === 'PrizeClaimed') {
        const args = decoded.args as {
          cupId: Hex
          slotIndex: bigint
          winner: Address
          amount: bigint
          finalTranscriptHash: Hex
        }
        return {
          cupId: args.cupId,
          slotIndex: Number(args.slotIndex),
          winner: args.winner,
          amount: Number(args.amount),
          finalTranscriptHash: args.finalTranscriptHash,
        }
      }
    } catch {
      // Skip unrelated event
    }
  }
  return null
}

export async function registerPlayerInTournament(params: {
  tournamentId: string
  userId: string
  username: string
  walletAddress?: string
  teamKey?: string
  db?: TournamentDbAdapter
  onSpawnMatch?: (match: {
    tournamentId: string
    roomCode: string
    matchId: string
    mode: TournamentMode
    ruleEngine: RuleEngine
  }) => void
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const db = params.db ?? getTournamentDb()
  const found = await db.getTournament(params.tournamentId)
  if (!found) {
    return { status: 404, payload: { error: 'Tournament not found.' } }
  }
  const { tournament, entries } = found

  if (tournament.status !== 'registration') {
    return { status: 409, payload: { error: 'Registration is closed for this tournament.' } }
  }
  if (entries.length >= tournament.max_participants) {
    return { status: 409, payload: { error: 'Tournament bracket is full.' } }
  }
  if (entries.some((e) => e.user_id === params.userId)) {
    return { status: 409, payload: { error: 'You are already registered in this cup.' } }
  }

  const cleanedWallet = (params.walletAddress || '').trim()
  if (tournament.total_prize_usdc > 0 && !isAddress(cleanedWallet)) {
    return {
      status: 400,
      payload: {
        error: 'Bind a Base Smart Wallet or EVM address to claim USDC prizes if you place.',
      },
    }
  }

  const effectiveWallet = isAddress(cleanedWallet)
    ? cleanedWallet
    : '0x0000000000000000000000000000000000000000'

  const nextSeed = entries.length + 1
  const teamKey =
    tournament.mode === '2v2_alliance'
      ? params.teamKey?.trim() || `Team ${Math.ceil(nextSeed / 2)}`
      : null

  const newEntry: TournamentEntryRecord = {
    id: crypto.randomUUID(),
    tournament_id: tournament.id,
    user_id: params.userId,
    username: params.username || `Player ${nextSeed}`,
    team_key: teamKey,
    payout_wallet_address: effectiveWallet,
    seed: nextSeed,
    final_placement: null,
    payout_usdc: 0,
    joined_at: new Date().toISOString(),
  }

  await db.addEntry(newEntry)
  if (isAddress(effectiveWallet)) {
    await db.updateUserWallet(params.userId, effectiveWallet)
  }

  const allEntries = [...entries, newEntry]
  let updatedTournament = tournament

  if (allEntries.length >= tournament.max_participants) {
    const entrants: BracketEntrant[] = allEntries.map((e) => ({
      userId: e.user_id,
      username: e.username,
      walletAddress: e.payout_wallet_address,
      teamKey: e.team_key ?? undefined,
      seed: e.seed,
    }))
    const started = seedAndStartRoundOne({
      bracket: tournament.bracket_state,
      entrants,
    })
    const patched = await db.updateTournament(tournament.id, {
      status: 'in_progress',
      bracket_state: started.bracket,
    })
    if (patched) updatedTournament = patched

    if (params.onSpawnMatch) {
      for (const match of started.spawnedMatches) {
        if (match.roomCode && match.matchId) {
          params.onSpawnMatch({
            tournamentId: tournament.id,
            roomCode: match.roomCode,
            matchId: match.matchId,
            mode: match.mode,
            ruleEngine: match.ruleEngine,
          })
        }
      }
    }
  }

  return {
    status: 200,
    payload: {
      ok: true,
      entry: newEntry,
      tournament: updatedTournament,
      entries: allEntries,
    },
  }
}

export async function launchTournamentRoundNow(params: {
  tournamentId: string
  db?: TournamentDbAdapter
  onSpawnMatch?: (match: {
    tournamentId: string
    roomCode: string
    matchId: string
    mode: TournamentMode
    ruleEngine: RuleEngine
  }) => void
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const db = params.db ?? getTournamentDb()
  const found = await db.getTournament(params.tournamentId)
  if (!found) return { status: 404, payload: { error: 'Tournament not found.' } }
  const { tournament, entries } = found
  if (tournament.status !== 'registration') {
    return { status: 409, payload: { error: 'Tournament already started or completed.' } }
  }
  if (entries.length < 4) {
    return { status: 400, payload: { error: 'At least 4 registered players are required.' } }
  }

  // Pad remaining bracket slots up to nearest 4-player table size using registered roster or practice fill
  const targetMax = entries.length >= 8 ? 8 : 4
  const bracket = createInitialBracketState({
    mode: tournament.mode,
    ruleEngine: tournament.rule_engine,
    maxParticipants: targetMax,
    totalPrizeUsdc: tournament.total_prize_usdc,
  })
  const entrants: BracketEntrant[] = entries.slice(0, targetMax).map((e) => ({
    userId: e.user_id,
    username: e.username,
    walletAddress: e.payout_wallet_address,
    teamKey: e.team_key ?? undefined,
    seed: e.seed,
  }))
  const started = seedAndStartRoundOne({ bracket, entrants })
  const updated = await db.updateTournament(tournament.id, {
    status: 'in_progress',
    bracket_state: started.bracket,
  })

  if (params.onSpawnMatch) {
    for (const match of started.spawnedMatches) {
      if (match.roomCode && match.matchId) {
        params.onSpawnMatch({
          tournamentId: tournament.id,
          roomCode: match.roomCode,
          matchId: match.matchId,
          mode: match.mode,
          ruleEngine: match.ruleEngine,
        })
      }
    }
  }

  return {
    status: 200,
    payload: {
      ok: true,
      tournament: updated ?? tournament,
      entries,
    },
  }
}

export async function handleTournamentMatchFinished(params: {
  tournamentId: string
  matchId: string
  roomCode: string
  transcriptHash: string
  seats: Record<PlayerColor, { userId: string | null; username: string; placement: number; points: number }>
  winningTeam: TeamId | null
  db?: TournamentDbAdapter
  env?: TournamentEnvConfig
  onSpawnMatch?: (match: {
    tournamentId: string
    roomCode: string
    matchId: string
    mode: TournamentMode
    ruleEngine: RuleEngine
  }) => void
  onFinalReadyForAttestation?: (args: {
    tournamentId: string
    finalTranscriptHash: Hex
    winners: Address[]
    winnersRoster: WinnerSlotRecord[]
  }) => Promise<void>
}): Promise<void> {
  const db = params.db ?? getTournamentDb(params.env)
  const found = await db.getTournament(params.tournamentId)
  if (!found) return

  const { tournament } = found
  const result = advanceBracketOnMatchComplete({
    bracket: tournament.bracket_state,
    matchId: params.matchId,
    roomCode: params.roomCode,
    transcriptHash: params.transcriptHash,
    seats: params.seats,
    winningTeam: params.winningTeam,
    payoutBps: tournament.payout_bps,
    totalPrizeUsdc: tournament.total_prize_usdc,
    platformFeeBps: tournament.platform_fee_bps,
  })

  if (!result.matchedSlot) return

  if (params.onSpawnMatch) {
    for (const m of result.newlySpawnedMatches) {
      if (m.roomCode && m.matchId) {
        params.onSpawnMatch({
          tournamentId: tournament.id,
          roomCode: m.roomCode,
          matchId: m.matchId,
          mode: m.mode,
          ruleEngine: m.ruleEngine,
        })
      }
    }
  }

  if (result.isTournamentComplete && result.finalTranscriptHash && result.winnersRoster) {
    const updated = await db.updateTournament(tournament.id, {
      bracket_state: result.bracket,
      final_transcript_hash: result.finalTranscriptHash,
      winners_roster: result.winnersRoster,
      status: tournament.total_prize_usdc > 0 ? 'settling' : 'settled',
      settled_at: tournament.total_prize_usdc > 0 ? null : new Date().toISOString(),
    })

    if (tournament.total_prize_usdc > 0 && params.onFinalReadyForAttestation && updated) {
      const winnerAddresses = result.winnersRoster.map((w) => w.walletAddress as Address)
      await params.onFinalReadyForAttestation({
        tournamentId: tournament.id,
        finalTranscriptHash: result.finalTranscriptHash as Hex,
        winners: winnerAddresses,
        winnersRoster: result.winnersRoster,
      })
    }
    return
  }

  await db.updateTournament(tournament.id, {
    bracket_state: result.bracket,
  })
}

export function deriveDeterministicCupId(sponsorAddress: string, nonce: string): Hex {
  return keccak256(toHex(`pasa-cup:${sponsorAddress.toLowerCase()}:${nonce}`))
}

export function validateSkillOnlyCup(totalPrizeUsdc: number, ruleEngine: RuleEngine): void {
  assertSkillOnlyRule(totalPrizeUsdc, ruleEngine)
}
