import { keccak256, toBytes } from 'viem'
import { TURN_ORDER, toSquareName } from './board'
import type { GameState, MoveRecord, PieceType, PlayerColor } from './types'

const SEAT_CODE: Record<PlayerColor, string> = {
  red: 'R',
  blue: 'B',
  yellow: 'Y',
  green: 'G',
}

const PIECE_CODE: Record<PieceType, string> = {
  raja: 'K',
  gaja: 'E',
  ashva: 'H',
  nauka: 'B',
  padati: 'P',
}

export function formatCanonicalNotation(params: {
  seat: PlayerColor
  actionType: MoveRecord['actionType']
  pieceType: PieceType | null
  from: { row: number; col: number } | null
  to: { row: number; col: number } | null
  capturedPieceType: PieceType | null
  capturedOriginColor: PlayerColor | null
  promotedTo: PieceType | null
  becameDormant?: boolean
  sinhasanaBonusPts: number
  vrihannaukaCaptures?: number
  isChaturajiSweep?: boolean
  usedRajaOverride: boolean
}): string {
  const s = SEAT_CODE[params.seat]
  if (params.actionType === 'pass') {
    return `${s}:PASS`
  }
  if (!params.from || !params.to || !params.pieceType) {
    return `${s}:TIMEOUT`
  }
  const p = PIECE_CODE[params.pieceType]
  const fromSq = toSquareName(params.from)
  const toSq = toSquareName(params.to)
  const cap = params.capturedPieceType
    ? `x${params.capturedOriginColor ? SEAT_CODE[params.capturedOriginColor] : ''}${PIECE_CODE[params.capturedPieceType]}`
    : '-'
  const promo = params.promotedTo
    ? `=${PIECE_CODE[params.promotedTo]}`
    : params.becameDormant
      ? '=DORM'
      : ''
  const ov = params.usedRajaOverride ? '*' : ''
  const sin = params.sinhasanaBonusPts > 0 ? '[SIN+3]' : ''
  const vrih =
    params.vrihannaukaCaptures && params.vrihannaukaCaptures > 0
      ? `[VRIH+${params.vrihannaukaCaptures * 2}]`
      : ''
  const sweep = params.isChaturajiSweep ? '[CHATURAJI+10]' : ''
  const toPrefix = params.actionType === 'timeout_random' ? '!' : ''
  return `${s}:${toPrefix}${p}${fromSq}${cap}${toSq}${promo}${ov}${sin}${vrih}${sweep}`
}

export interface CanonicalTranscriptPayload {
  matchId: string
  ruleEngine: GameState['ruleEngine']
  queueType: GameState['queueType']
  terminationReason: GameState['terminationReason']
  winningTeam: GameState['winningTeam']
  winnerSeat: GameState['winnerSeat']
  moves: string[]
  finalScores: Record<PlayerColor, number>
  placements: Record<PlayerColor, number | null>
}

export function buildCanonicalTranscriptPayload(state: GameState): CanonicalTranscriptPayload {
  const finalScores = {} as Record<PlayerColor, number>
  const placements = {} as Record<PlayerColor, number | null>

  for (const color of TURN_ORDER) {
    finalScores[color] = state.players[color].points
    placements[color] = state.players[color].placement
  }

  return {
    matchId: state.matchId,
    ruleEngine: state.ruleEngine,
    queueType: state.queueType,
    terminationReason: state.terminationReason,
    winningTeam: state.winningTeam,
    winnerSeat: state.winnerSeat,
    moves: state.moves.map((m) => m.notation),
    finalScores,
    placements,
  }
}

export function computeTranscriptHash(state: GameState): `0x${string}` {
  const payload = buildCanonicalTranscriptPayload(state)
  const canonicalJson = JSON.stringify(payload)
  return keccak256(toBytes(canonicalJson))
}
