import {
  computeTranscriptHash,
  type GameState,
  type PlayerColor,
  type QueueType,
  type RuleEngine,
  type TerminationReason,
} from '@pasa/engine'

export interface TranscriptVerificationResult {
  executed: boolean
  verified: boolean
  computedHash: `0x${string}` | null
  referenceHash: string | null
}

/**
 * Executes the real deterministic keccak256 transcript computation from @pasa/engine
 * and compares it against the stored match transcriptHash reference.
 */
export function verifyMatchTranscript(state: GameState): TranscriptVerificationResult {
  const referenceHash = state.transcriptHash ?? null
  const computedHash = computeTranscriptHash(state)
  return {
    executed: true,
    verified: Boolean(referenceHash && computedHash.toLowerCase() === referenceHash.toLowerCase()),
    computedHash,
    referenceHash,
  }
}

export type SeatAchievementId = 'chaturaji' | 'sinhasana' | 'vrihannauka' | 'raja_slayer'

export interface SeatAchievementBadge {
  id: SeatAchievementId
  label: string
}

/**
 * Derives authoritative per-seat match milestones strictly from engine state & move log.
 */
export function deriveSeatAchievements(
  state: GameState,
  seat: PlayerColor,
): SeatAchievementBadge[] {
  const badges: SeatAchievementBadge[] = []
  if (state.terminationReason === 'chaturaji_sweep' && state.winnerSeat === seat) {
    badges.push({ id: 'chaturaji', label: 'Chaturaji Sweep' })
  }
  const hasSinhasana = state.moves.some((m) => m.seat === seat && m.sinhasanaBonusPts > 0)
  if (hasSinhasana) {
    badges.push({ id: 'sinhasana', label: 'Sinhasana' })
  }
  const hasVrih = state.moves.some((m) => m.seat === seat && (m.vrihannaukaCaptures ?? 0) > 0)
  if (hasVrih) {
    badges.push({ id: 'vrihannauka', label: 'Vrihannauka' })
  }
  const hasRajaCapture = state.moves.some(
    (m) => m.seat === seat && m.capturedPieceType === 'raja',
  )
  if (hasRajaCapture) {
    badges.push({ id: 'raja_slayer', label: 'Raja Slayer' })
  }
  return badges
}

export interface LocalMatchSummary {
  matchId: string
  finishedAtMs: number
  ruleEngine: RuleEngine
  queueType: QueueType
  terminationReason: TerminationReason | null
  mySeat: PlayerColor | null
  myPlacement: number | null
  myPoints: number | null
  winnerSeat: PlayerColor | null
  totalPlies: number
  transcriptHash: string | null
}

const LOCAL_HISTORY_KEY = 'pasa_local_match_history_v1'
const MAX_LOCAL_HISTORY = 20

export function loadLocalMatchHistory(): LocalMatchSummary[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as LocalMatchSummary[]) : []
  } catch {
    return []
  }
}

export function recordLocalMatchHistory(summary: LocalMatchSummary): LocalMatchSummary[] {
  const existing = loadLocalMatchHistory().filter((m) => m.matchId !== summary.matchId)
  const next = [summary, ...existing].slice(0, MAX_LOCAL_HISTORY)
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage restrictions
  }
  return next
}

export function clearLocalMatchHistory(): void {
  try {
    localStorage.removeItem(LOCAL_HISTORY_KEY)
  } catch {
    // Ignore storage restrictions
  }
}
