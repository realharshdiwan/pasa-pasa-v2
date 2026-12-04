import type { MoveRecord, PlayerColor } from '@pasa/engine'

export interface FloatingScorePopup {
  id: string
  row: number
  col: number
  text: string
  tone: 'gold' | 'crimson' | 'emerald'
}

export interface RankBadgeMeta {
  title: string
  tier: 'bronze' | 'silver' | 'gold' | 'royal'
}

/**
 * Derives a transient floating score popup for impactful moves (captures, Sinhasana, Vrihannauka).
 */
export function deriveFloatingPopupForMove(
  move: MoveRecord | null | undefined,
): FloatingScorePopup | null {
  if (!move || !move.to) return null

  if ((move.vrihannaukaCaptures ?? 0) > 0) {
    const pts = (move.vrihannaukaCaptures ?? 0) * 2
    return {
      id: `pop-${move.ply}`,
      row: move.to.row,
      col: move.to.col,
      text: `+${pts} VRIHANNAUKA`,
      tone: 'emerald',
    }
  }

  if (move.sinhasanaBonusPts > 0) {
    return {
      id: `pop-${move.ply}`,
      row: move.to.row,
      col: move.to.col,
      text: `+${move.pointsAwarded} SINHASANA`,
      tone: 'gold',
    }
  }

  if (move.capturedPieceType === 'raja') {
    return {
      id: `pop-${move.ply}`,
      row: move.to.row,
      col: move.to.col,
      text: '+5 RAJA FALLEN',
      tone: 'crimson',
    }
  }

  if (move.pointsAwarded > 0) {
    return {
      id: `pop-${move.ply}`,
      row: move.to.row,
      col: move.to.col,
      text: `+${move.pointsAwarded}`,
      tone: 'gold',
    }
  }

  return null
}

/**
 * Computes current live ranking (1..4) across the four seats based on score & elimination order.
 */
export function computeLiveSeatRanks(
  players: Record<PlayerColor, { points: number; isEliminated: boolean }>,
): Record<PlayerColor, number> {
  const seats: PlayerColor[] = ['red', 'blue', 'yellow', 'green']
  const sorted = [...seats].sort((a, b) => {
    const pa = players[a]
    const pb = players[b]
    if (pb.points !== pa.points) return pb.points - pa.points
    if (pa.isEliminated !== pb.isEliminated) return pa.isEliminated ? 1 : -1
    return seats.indexOf(a) - seats.indexOf(b)
  })
  return {
    red: sorted.indexOf('red') + 1,
    blue: sorted.indexOf('blue') + 1,
    yellow: sorted.indexOf('yellow') + 1,
    green: sorted.indexOf('green') + 1,
  }
}

export function getRankBadgeMeta(elo: number): RankBadgeMeta {
  if (elo >= 1600) return { title: 'Chakravartin', tier: 'royal' }
  if (elo >= 1450) return { title: 'Maharaja', tier: 'gold' }
  if (elo >= 1300) return { title: 'Senapati', tier: 'silver' }
  return { title: 'Sainika', tier: 'bronze' }
}
