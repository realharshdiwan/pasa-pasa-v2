import { describe, expect, it } from 'vitest'
import {
  applyMove,
  computeTranscriptHash,
  createEmptyBoard,
  createInitialGameState,
} from '@pasa/engine'
import { deriveSeatAchievements, verifyMatchTranscript } from './matchVerification'

describe('matchVerification', () => {
  it('returns verified=true only when computeTranscriptHash(state) matches transcriptHash', () => {
    const base = createInitialGameState({
      matchId: 'verify-test-1',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      isRanked: false,
    })
    const board = createEmptyBoard()
    board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    board[1][3] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }

    const finished = applyMove(
      {
        ...base,
        turnOrder: ['red', 'blue'],
        board,
        players: {
          ...base.players,
          yellow: { ...base.players.yellow, isEliminated: true, placement: 4 },
          green: { ...base.players.green, isEliminated: true, placement: 3 },
        },
      },
      'red',
      { row: 0, col: 3 },
      { row: 1, col: 3 },
    )

    expect(finished.phase).toBe('finished')
    expect(finished.transcriptHash).toBe(computeTranscriptHash(finished))

    const ok = verifyMatchTranscript(finished)
    expect(ok.executed).toBe(true)
    expect(ok.verified).toBe(true)

    const tampered = { ...finished, transcriptHash: '0x0000000000000000000000000000000000000000000000000000000000000000' as const }
    const bad = verifyMatchTranscript(tampered)
    expect(bad.executed).toBe(true)
    expect(bad.verified).toBe(false)
  })

  it('derives authoritative achievement badges strictly from move records', () => {
    const base = createInitialGameState({
      matchId: 'achieve-test-1',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      isRanked: false,
    })
    const board = createEmptyBoard()
    board[2][6] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

    const afterSinhasana = applyMove(
      {
        ...base,
        board,
        players: {
          ...base.players,
          blue: { ...base.players.blue, isEliminated: true },
        },
      },
      'red',
      { row: 2, col: 6 },
      { row: 3, col: 7 },
    )

    const badges = deriveSeatAchievements(afterSinhasana, 'red')
    expect(badges.map((b) => b.id)).toContain('sinhasana')
    expect(badges.map((b) => b.id)).not.toContain('chaturaji')
  })
})
