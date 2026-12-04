import { describe, expect, it } from 'vitest'
import { createEmptyBoard, createInitialGameState, applyMove, applyPassTurn } from '@pasa/engine'
import {
  computeSeatScoreBreakdowns,
  computeTeamTotals,
  deriveLatestEventCallout,
  getClockSemanticState,
} from './gameEvents'

describe('gameEvents pure event callouts, clock states, and scoring', () => {
  it('distinguishes active, inactive, low-time, and flagged clock states', () => {
    expect(
      getClockSemanticState({
        isActive: true,
        isEliminated: false,
        forfeited: false,
        remainingMs: 120_000,
      }),
    ).toBe('active')

    expect(
      getClockSemanticState({
        isActive: false,
        isEliminated: false,
        forfeited: false,
        remainingMs: 120_000,
      }),
    ).toBe('inactive')

    expect(
      getClockSemanticState({
        isActive: true,
        isEliminated: false,
        forfeited: false,
        remainingMs: 25_000,
      }),
    ).toBe('low-time')

    expect(
      getClockSemanticState({
        isActive: false,
        isEliminated: true,
        forfeited: true,
        remainingMs: 40_000,
      }),
    ).toBe('flagged')

    expect(
      getClockSemanticState({
        isActive: false,
        isEliminated: true,
        forfeited: false,
        remainingMs: 0,
      }),
    ).toBe('flagged')
  })

  it('detects Raja capture (+5), Raja Sinhasana coronation (+3), and forced pass callouts', () => {
    let state = createInitialGameState({
      matchId: 'evt-test-1',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      isRanked: false,
    })
    const board = createEmptyBoard()
    board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    board[2][5] = { id: 'red-ashva', type: 'ashva', color: 'red', controlledBy: 'red' }
    board[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }
    state = { ...state, board }

    // Red Ashva captures Blue Raja on h4 (3,7) -> +5 capture points (Ashva does not trigger Sinhasana)
    const afterRajaCap = applyMove(state, 'red', { row: 2, col: 5 }, { row: 3, col: 7 })
    const rajaEvent = deriveLatestEventCallout(afterRajaCap)
    expect(rajaEvent?.kind).toBe('raja_elimination')
    expect(rajaEvent?.tone).toBe('danger')

    const breakdown = computeSeatScoreBreakdowns(afterRajaCap)
    const redStats = breakdown.find((b) => b.seat === 'red')
    expect(redStats?.capturePoints).toBe(5)
    expect(redStats?.bonusPoints).toBe(0)
    expect(redStats?.totalPoints).toBe(5)

    // Red Raja steps onto eliminated Green Throne a5 (4,0) -> +3 Sinhasana coronation
    const sinhasanaBoard = createEmptyBoard()
    sinhasanaBoard[3][1] = { id: 'red-raja-2', type: 'raja', color: 'red', controlledBy: 'red' }
    sinhasanaBoard[7][4] = { id: 'yellow-raja-2', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    const sinhasanaReady: typeof state = {
      ...state,
      board: sinhasanaBoard,
      currentTurn: 'red',
      players: {
        ...state.players,
        green: { ...state.players.green, isEliminated: true },
      },
    }
    const afterSinhasana = applyMove(sinhasanaReady, 'red', { row: 3, col: 1 }, { row: 4, col: 0 })
    const sinhasanaEvent = deriveLatestEventCallout(afterSinhasana)
    expect(sinhasanaEvent?.kind).toBe('sinhasana')
    expect(sinhasanaEvent?.tone).toBe('accent')
    expect(sinhasanaEvent?.pointsDelta).toBe(3)

    // Forced pass event in classic_dice when Red has zero Ashvas and Raja is boxed in by friendly Padatis
    const diceBase = createInitialGameState({
      matchId: 'evt-test-2',
      ruleEngine: 'classic_dice',
      queueType: '2v2_alliance',
      isRanked: false,
    })
    const stalled = {
      ...diceBase,
      currentRoll: 3 as const,
      board: (() => {
        const b = createEmptyBoard()
        b[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
        b[0][2] = { id: 'red-padati-1', type: 'padati', color: 'red', controlledBy: 'red' }
        b[0][4] = { id: 'red-padati-2', type: 'padati', color: 'red', controlledBy: 'red' }
        b[1][2] = { id: 'red-padati-3', type: 'padati', color: 'red', controlledBy: 'red' }
        b[1][3] = { id: 'red-padati-4', type: 'padati', color: 'red', controlledBy: 'red' }
        b[1][4] = { id: 'red-padati-5', type: 'padati', color: 'red', controlledBy: 'red' }
        b[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
        b[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
        b[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }
        return b
      })(),
    }
    const afterPass = applyPassTurn(stalled, 'red', 1000)
    const passEvt = deriveLatestEventCallout(afterPass)
    expect(passEvt?.kind).toBe('forced_pass')
    expect(passEvt?.tone).toBe('warning')
  })

  it('sums Red+Yellow and Blue+Green team totals cleanly', () => {
    const base = createInitialGameState({
      matchId: 'evt-team-test',
      ruleEngine: 'sabha_diceless',
      queueType: '2v2_alliance',
      isRanked: false,
    })
    const modified = {
      ...base,
      players: {
        ...base.players,
        red: { ...base.players.red, points: 7 },
        yellow: { ...base.players.yellow, points: 4 },
        blue: { ...base.players.blue, points: 5 },
        green: { ...base.players.green, points: 2 },
      },
    }
    const totals = computeTeamTotals(modified)
    expect(totals.red_yellow).toBe(11)
    expect(totals.blue_green).toBe(7)
  })
})
