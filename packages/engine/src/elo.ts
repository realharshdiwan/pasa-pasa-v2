import type { LadderId, PlayerColor, QueueType, RuleEngine, TeamId } from './types'

export function resolveLadderId(ruleEngine: RuleEngine, queueType: QueueType): LadderId | null {
  if (queueType === '2v2_alliance') {
    return ruleEngine === 'classic_dice' ? 'classic_dice_2v2' : 'sabha_2v2'
  }
  if (queueType === '4p_rapid') {
    return ruleEngine === 'classic_dice' ? 'classic_dice_ffa' : 'sabha_ffa'
  }
  return null
}

/**
 * 2v2 Alliance Elo Update: uses team average Elo for expected score, K=32.
 */
export function compute2v2EloDeltas(params: {
  elos: Record<PlayerColor, number>
  winningTeam: TeamId
  kFactor?: number
}): Record<PlayerColor, number> {
  const K = params.kFactor ?? 32
  const ryAvg = (params.elos.red + params.elos.yellow) / 2
  const bgAvg = (params.elos.blue + params.elos.green) / 2

  const expectedRY = 1 / (1 + Math.pow(10, (bgAvg - ryAvg) / 400))
  const expectedBG = 1 - expectedRY

  const actualRY = params.winningTeam === 'red_yellow' ? 1 : 0
  const actualBG = 1 - actualRY

  const deltaRY = Math.round(K * (actualRY - expectedRY))
  const deltaBG = Math.round(K * (actualBG - expectedBG))

  return {
    red: deltaRY,
    yellow: deltaRY,
    blue: deltaBG,
    green: deltaBG,
  }
}

/**
 * 4P FFA Pairwise Elo Update: compares all 6 seat pairs by placement (1st > 2nd > 3rd > 4th).
 */
export function computeFfaEloDeltas(params: {
  elos: Record<PlayerColor, number>
  placements: Record<PlayerColor, number>
  kFactor?: number
}): Record<PlayerColor, number> {
  const K = (params.kFactor ?? 36) / 3 // scaled across 3 opponents
  const seats: PlayerColor[] = ['red', 'blue', 'yellow', 'green']
  const deltas: Record<PlayerColor, number> = { red: 0, blue: 0, yellow: 0, green: 0 }

  for (let i = 0; i < seats.length; i += 1) {
    const a = seats[i]
    let sum = 0
    for (let j = 0; j < seats.length; j += 1) {
      if (i === j) continue
      const b = seats[j]
      const expected = 1 / (1 + Math.pow(10, (params.elos[b] - params.elos[a]) / 400))
      const actual =
        params.placements[a] < params.placements[b]
          ? 1
          : params.placements[a] > params.placements[b]
            ? 0
            : 0.5
      sum += K * (actual - expected)
    }
    deltas[a] = Math.round(sum)
  }

  return deltas
}
