import crypto from 'node:crypto'
import type { Address, Hex, TransactionReceipt } from 'viem'
import { authenticateBearerUser } from '../_lib/atelierStoreBackend.ts'
import {
  createBasePublicClientForEnv,
  decodeCupCreatedFromReceipt,
  getEscrowAddressFromEnv,
  getTournamentDb,
  validateSkillOnlyCup,
  type TournamentDbAdapter,
  type TournamentEnvConfig,
  type TournamentRecord,
} from '../_lib/tournamentBackend.ts'
import {
  createInitialBracketState,
  type TournamentMode,
} from '../../workers/game-server/src/tournamentBracket.ts'
import type { RuleEngine } from '../../packages/engine/src/index.ts'

export async function processRegisterSponsoredCup(params: {
  authHeader?: string
  body: {
    txHash?: string
    title?: string
    mode?: TournamentMode
    ruleEngine?: RuleEngine
    maxParticipants?: number
    isPlatformSponsored?: boolean
  }
  db?: TournamentDbAdapter
  env?: TournamentEnvConfig
  getReceipt?: (hash: Hex) => Promise<Pick<TransactionReceipt, 'status' | 'logs'>>
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  const user = await authenticateBearerUser(params.authHeader, params.env)
  if (!user) {
    return { status: 401, payload: { error: 'Authentication required to register a cup.' } }
  }

  const env = params.env ?? process.env
  const db = params.db ?? getTournamentDb(env)
  const { txHash, title, mode, ruleEngine, maxParticipants, isPlatformSponsored } = params.body ?? {}

  if (!txHash || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return { status: 400, payload: { error: 'Valid Base createCup transaction hash is required.' } }
  }
  const cleanTitle = (title || '').trim().slice(0, 80)
  if (cleanTitle.length < 3) {
    return { status: 400, payload: { error: 'Tournament title must be at least 3 characters.' } }
  }

  const resolvedMode: TournamentMode = mode === '2v2_alliance' ? '2v2_alliance' : '4p_rapid'
  const resolvedEngine: RuleEngine = ruleEngine ?? 'sabha_diceless'
  try {
    validateSkillOnlyCup(1, resolvedEngine)
  } catch (err) {
    return {
      status: 400,
      payload: { error: err instanceof Error ? err.message : 'Funded cups require sabha_diceless.' },
    }
  }

  const escrowAddress = getEscrowAddressFromEnv(env)
  let receipt: Pick<TransactionReceipt, 'status' | 'logs'>
  try {
    if (params.getReceipt) {
      receipt = await params.getReceipt(txHash as Hex)
    } else {
      const client = createBasePublicClientForEnv(env)
      receipt = await client.getTransactionReceipt({ hash: txHash as Hex })
    }
  } catch {
    return { status: 400, payload: { error: 'Base transaction receipt could not be fetched yet.' } }
  }

  const created = decodeCupCreatedFromReceipt({
    receipt,
    expectedEscrowAddress: escrowAddress,
  })
  if (!created || created.totalPrize <= 0) {
    return {
      status: 400,
      payload: {
        error: 'Transaction did not emit a valid PasaEscrow CupCreated event with funded USDC.',
      },
    }
  }

  const duplicate = await db.getTournamentByCupId(created.cupId)
  if (duplicate) {
    return { status: 409, payload: { error: 'This on-chain cup is already registered.' } }
  }

  const resolvedMax =
    resolvedMode === '2v2_alliance'
      ? maxParticipants === 4
        ? 4
        : 8
      : maxParticipants === 4 || maxParticipants === 8
        ? maxParticipants
        : 16

  const bracket = createInitialBracketState({
    mode: resolvedMode,
    ruleEngine: 'sabha_diceless',
    maxParticipants: resolvedMax,
    totalPrizeUsdc: created.totalPrize,
  })

  const record: TournamentRecord = {
    id: crypto.randomUUID(),
    cup_id_bytes32: created.cupId,
    title: cleanTitle,
    cup_type: isPlatformSponsored ? 'sabha_cup' : 'sponsored_lobby',
    rule_engine: 'sabha_diceless',
    mode: resolvedMode,
    status: 'registration',
    sponsor_address: created.sponsor as Address,
    is_platform_sponsored: Boolean(isPlatformSponsored && created.appliedFeeBps === 0),
    total_prize_usdc: created.totalPrize,
    payout_bps: created.payoutBps,
    platform_fee_bps: created.appliedFeeBps,
    expiry_timestamp: new Date(created.expiryTimestamp * 1000).toISOString(),
    max_participants: resolvedMax,
    bracket_state: bracket,
    create_tx_hash: txHash.toLowerCase(),
    settlement_tx_hash: null,
    final_transcript_hash: null,
    oracle_signature: null,
    winners_roster: null,
    claimed_slots: [],
    created_at: new Date().toISOString(),
    settled_at: null,
  }

  const inserted = await db.createTournament(record)
  return {
    status: 200,
    payload: {
      ok: true,
      tournament: inserted,
    },
  }
}
