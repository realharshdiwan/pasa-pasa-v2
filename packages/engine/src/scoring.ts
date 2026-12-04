import { TURN_ORDER } from './board'
import type { PlayerColor, PlayerState, TeamId } from './types'

export function clonePlayers(
  players: Record<PlayerColor, PlayerState>,
): Record<PlayerColor, PlayerState> {
  return {
    red: { ...players.red },
    blue: { ...players.blue },
    yellow: { ...players.yellow },
    green: { ...players.green },
  }
}

/**
 * Ranks all 4 players by:
 * 1. Surviving players ahead of eliminated players (when deciding final table after deadlock/stagnation)
 * 2. Highest Capture Points
 * 3. Longest survival (higher eliminatedAtPly)
 */
export function rankPlayersByPointsAndSurvival(
  players: Record<PlayerColor, PlayerState>,
): PlayerColor[] {
  return [...TURN_ORDER].sort((a, b) => {
    const pa = players[a]
    const pb = players[b]
    if (pa.isEliminated !== pb.isEliminated) {
      return pa.isEliminated ? 1 : -1
    }
    if (pb.points !== pa.points) {
      return pb.points - pa.points
    }
    const aPly = pa.eliminatedAtPly ?? Number.MAX_SAFE_INTEGER
    const bPly = pb.eliminatedAtPly ?? Number.MAX_SAFE_INTEGER
    if (bPly !== aPly) {
      return bPly - aPly
    }
    return TURN_ORDER.indexOf(a) - TURN_ORDER.indexOf(b)
  })
}

export function finalizeFfaPlacements(
  players: Record<PlayerColor, PlayerState>,
): Record<PlayerColor, PlayerState> {
  const next = clonePlayers(players)
  const ranked = rankPlayersByPointsAndSurvival(next)
  ranked.forEach((color, idx) => {
    next[color].placement = idx + 1
  })
  return next
}

export function finalizeTeamVictoryPlacements(
  players: Record<PlayerColor, PlayerState>,
  winningTeam: TeamId,
): Record<PlayerColor, PlayerState> {
  const next = clonePlayers(players)
  for (const color of TURN_ORDER) {
    next[color].placement = next[color].team === winningTeam ? 1 : 3
  }
  return next
}
