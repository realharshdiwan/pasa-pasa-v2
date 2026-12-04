import {
  TURN_ORDER,
  getCapturePoints,
  type GameState,
  type PlayerColor,
  type TeamId,
} from '@pasa/engine'

export type EventCalloutKind =
  | 'chaturaji'
  | 'raja_elimination'
  | 'vrihannauka'
  | 'sinhasana'
  | 'promotion'
  | 'dormant'
  | 'forced_pass'
  | 'timeout_random'

export interface EventCallout {
  id: string
  ply: number
  kind: EventCalloutKind
  seat: PlayerColor
  title: string
  detail: string
  pointsDelta: number
  tone: 'accent' | 'warning' | 'danger' | 'success'
}

export interface SeatScoreBreakdown {
  seat: PlayerColor
  totalPoints: number
  capturePoints: number
  bonusPoints: number
  rajasCaptured: number
  placement: number | null
}

export const LOW_TIME_WARNING_MS = 30_000

export type ClockSemanticState = 'active' | 'inactive' | 'low-time' | 'flagged'

export function getClockSemanticState(params: {
  isActive: boolean
  isEliminated: boolean
  forfeited: boolean
  remainingMs: number
  lowTimeThresholdMs?: number
}): ClockSemanticState {
  const {
    isActive,
    isEliminated,
    forfeited,
    remainingMs,
    lowTimeThresholdMs = LOW_TIME_WARNING_MS,
  } = params
  if (forfeited || (remainingMs <= 0 && isEliminated)) {
    return 'flagged'
  }
  if (remainingMs <= lowTimeThresholdMs && !isEliminated) {
    return 'low-time'
  }
  return isActive && !isEliminated ? 'active' : 'inactive'
}

const SEAT_TITLE: Record<PlayerColor, string> = {
  red: 'Red',
  blue: 'Blue',
  yellow: 'Yellow',
  green: 'Green',
}

const PIECE_TITLE: Record<string, string> = {
  raja: 'Raja',
  gaja: 'Gaja',
  ashva: 'Ashva',
  nauka: 'Nauka',
  padati: 'Padati',
}

export function deriveLatestEventCallout(
  state: GameState,
  seatNames?: Partial<Record<PlayerColor, string>>,
): EventCallout | null {
  const last = state.moves[state.moves.length - 1]
  if (!last) return null

  const actorName = seatNames?.[last.seat] || SEAT_TITLE[last.seat]

  if (state.phase === 'finished' && state.terminationReason === 'chaturaji_sweep') {
    return {
      id: `evt-${last.ply}-chaturaji`,
      ply: last.ply,
      kind: 'chaturaji',
      seat: last.seat,
      title: 'Chaturaji Four-Kings Sweep',
      detail: `${actorName} captured all three opposing Rajas for an immediate 1st-place victory.`,
      pointsDelta: last.pointsAwarded,
      tone: 'accent',
    }
  }

  if (last.capturedPieceType === 'raja' && last.capturedOriginColor) {
    const victimName = seatNames?.[last.capturedOriginColor] || SEAT_TITLE[last.capturedOriginColor]
    const transferTarget =
      state.queueType === '2v2_alliance' ? `${victimName}'s surviving ally` : actorName
    return {
      id: `evt-${last.ply}-raja`,
      ply: last.ply,
      kind: 'raja_elimination',
      seat: last.seat,
      title: `${victimName} Raja Captured`,
      detail: `${actorName} scored +5 pts; remaining ${SEAT_TITLE[last.capturedOriginColor]} forces transferred to ${transferTarget}.`,
      pointsDelta: last.pointsAwarded,
      tone: 'danger',
    }
  }

  if ((last.vrihannaukaCaptures ?? 0) > 0) {
    const count = last.vrihannaukaCaptures ?? 0
    return {
      id: `evt-${last.ply}-vrihannauka`,
      ply: last.ply,
      kind: 'vrihannauka',
      seat: last.seat,
      title: 'Vrihannauka Boat Triumph',
      detail: `${actorName} completed a 2×2 Nauka square, sweeping ${count} hostile Boat${count > 1 ? 's' : ''} for +${count * 2} pts.`,
      pointsDelta: last.pointsAwarded,
      tone: 'success',
    }
  }

  if (last.sinhasanaBonusPts > 0) {
    return {
      id: `evt-${last.ply}-sinhasana`,
      ply: last.ply,
      kind: 'sinhasana',
      seat: last.seat,
      title: 'Sinhasana Coronation',
      detail: `${actorName} occupied a fallen royal Throne for a +${last.sinhasanaBonusPts} bonus.`,
      pointsDelta: last.pointsAwarded,
      tone: 'accent',
    }
  }

  if (last.promotedTo) {
    const officer = PIECE_TITLE[last.promotedTo] ?? last.promotedTo
    return {
      id: `evt-${last.ply}-promotion`,
      ply: last.ply,
      kind: 'promotion',
      seat: last.seat,
      title: `Padati Promoted to ${officer}`,
      detail: `${actorName} promoted an advancing Padati along the opposite edge.`,
      pointsDelta: last.pointsAwarded,
      tone: 'success',
    }
  }

  if ((last.autoPromotedCount ?? 0) > 0) {
    const n = last.autoPromotedCount ?? 1
    return {
      id: `evt-${last.ply}-autopromote`,
      ply: last.ply,
      kind: 'promotion',
      seat: last.seat,
      title: 'Dormant Padati Auto-Promoted',
      detail: `${n} waiting Padati transformed immediately as an origin officer slot opened.`,
      pointsDelta: last.pointsAwarded,
      tone: 'success',
    }
  }

  if (last.actionType === 'pass') {
    return {
      id: `evt-${last.ply}-pass`,
      ply: last.ply,
      kind: 'forced_pass',
      seat: last.seat,
      title: `${actorName} Forced Pass`,
      detail: `Zero legal moves existed on roll ${last.dieRoll ?? '—'} (including Raja Override).`,
      pointsDelta: 0,
      tone: 'warning',
    }
  }

  if (last.actionType === 'timeout_random') {
    return {
      id: `evt-${last.ply}-timeout`,
      ply: last.ply,
      kind: 'timeout_random',
      seat: last.seat,
      title: `${actorName} Move Timer Expired`,
      detail: `Server executed a deterministic random legal move (${last.notation}).`,
      pointsDelta: last.pointsAwarded,
      tone: 'warning',
    }
  }

  return null
}

export function computeSeatScoreBreakdowns(state: GameState): SeatScoreBreakdown[] {
  const captureBySeat: Record<PlayerColor, number> = {
    red: 0,
    blue: 0,
    yellow: 0,
    green: 0,
  }
  const bonusBySeat: Record<PlayerColor, number> = {
    red: 0,
    blue: 0,
    yellow: 0,
    green: 0,
  }

  for (const m of state.moves) {
    const directCapture = m.capturedPieceType ? getCapturePoints(m.capturedPieceType) : 0
    captureBySeat[m.seat] += directCapture
    const explicitBonus = (m.sinhasanaBonusPts ?? 0) + (m.vrihannaukaCaptures ?? 0) * 2
    const extraRemainder = Math.max(0, m.pointsAwarded - directCapture)
    bonusBySeat[m.seat] += Math.max(explicitBonus, extraRemainder)
  }

  return [...TURN_ORDER]
    .sort((a, b) => (state.players[a].placement ?? 9) - (state.players[b].placement ?? 9))
    .map((seat) => {
      const ps = state.players[seat]
      return {
        seat,
        totalPoints: ps.points,
        capturePoints: captureBySeat[seat],
        bonusPoints: Math.max(bonusBySeat[seat], ps.points - captureBySeat[seat]),
        rajasCaptured: ps.rajasCaptured,
        placement: ps.placement,
      }
    })
}

export function computeTeamTotals(state: GameState): Record<TeamId, number> {
  return {
    red_yellow: state.players.red.points + state.players.yellow.points,
    blue_green: state.players.blue.points + state.players.green.points,
  }
}
