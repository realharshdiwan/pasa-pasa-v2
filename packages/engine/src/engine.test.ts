import { describe, expect, it } from 'vitest'
import {
  BLITZ_30S_TIME_CONTROL,
  applyDieRoll,
  applyDisconnectForfeit,
  applyMove,
  applyPassTurn,
  applyTurnTimeout,
  canPassTurn,
  compute2v2EloDeltas,
  computeFfaEloDeltas,
  computeTranscriptHash,
  createEmptyBoard,
  createInitialGameState,
  getLegalMovesFromSquare,
  getPieceTypeForDieFace,
  parseSquareName,
} from './index'

describe('Pasa v2.2 Tithitattva Dual-Engine Core', () => {
  it('initializes the v2.2 8x8 corner setups (Nauka in corners, Gaja on 3rd squares)', () => {
    const state = createInitialGameState({
      matchId: 'm-init',
      ruleEngine: 'classic_dice',
      queueType: '4p_rapid',
    })
    expect(state.turnOrder).toEqual(['red', 'blue', 'yellow', 'green'])

    // Red corner: a1=Nauka, b1=Ashva, c1=Gaja, d1=Raja
    expect(state.board[0][0]?.type).toBe('nauka')
    expect(state.board[0][1]?.type).toBe('ashva')
    expect(state.board[0][2]?.type).toBe('gaja')
    expect(state.board[0][3]?.type).toBe('raja')

    // Blue corner: h1=Nauka, h2=Ashva, h3=Gaja, h4=Raja
    expect(state.board[0][7]?.type).toBe('nauka')
    expect(state.board[1][7]?.type).toBe('ashva')
    expect(state.board[2][7]?.type).toBe('gaja')
    expect(state.board[3][7]?.type).toBe('raja')

    // Yellow corner: h8=Nauka, g8=Ashva, f8=Gaja, e8=Raja
    expect(state.board[7][7]?.type).toBe('nauka')
    expect(state.board[7][6]?.type).toBe('ashva')
    expect(state.board[7][5]?.type).toBe('gaja')
    expect(state.board[7][4]?.type).toBe('raja')

    // Green corner: a8=Nauka, a7=Ashva, a6=Gaja, a5=Raja
    expect(state.board[7][0]?.type).toBe('nauka')
    expect(state.board[6][0]?.type).toBe('ashva')
    expect(state.board[5][0]?.type).toBe('gaja')
    expect(state.board[4][0]?.type).toBe('raja')
  })

  it('enforces v2.2 2|3|4|5 die mapping, corner Nauka 2-diagonal jump, and Raja override', () => {
    expect(getPieceTypeForDieFace(2)).toBe('nauka')
    expect(getPieceTypeForDieFace(3)).toBe('ashva')
    expect(getPieceTypeForDieFace(4)).toBe('gaja')
    expect(getPieceTypeForDieFace(5)).toBe('padati')

    let state = createInitialGameState({
      matchId: 'm-roll',
      ruleEngine: 'classic_dice',
      queueType: '4p_rapid',
    })
    // Clear d2 so Red Raja (d1) can override roll of 2 (Nauka) and step to d2
    state.board[1][3] = null
    state = applyDieRoll(state, 'red', 2)

    // Red corner Nauka at a1 jumps over b2 pawn to c3 (row=2, col=2)
    const naukaMoves = getLegalMovesFromSquare(state, parseSquareName('a1'))
    expect(naukaMoves.some((m) => m.to.row === 2 && m.to.col === 2)).toBe(true)

    const rajaOverrideMoves = getLegalMovesFromSquare(state, parseSquareName('d1'))
    expect(rajaOverrideMoves.some((m) => m.usedRajaOverride && m.to.row === 1 && m.to.col === 3)).toBe(true)

    const padatiBlocked = getLegalMovesFromSquare(state, parseSquareName('a2'))
    expect(padatiBlocked.length).toBe(0)
  })

  it('prevents Raja from stepping into attacked squares (Gaja Rook attack)', () => {
    const state = createInitialGameState({
      matchId: 'm-raja-safety',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    state.board = createEmptyBoard()
    state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[1][7] = { id: 'blue-gaja', type: 'gaja', color: 'blue', controlledBy: 'blue' }

    const rajaMoves = getLegalMovesFromSquare(state, parseSquareName('d1'))
    // Rank 2 (row 1) is attacked orthogonally by Blue Gaja at h2 -> c2, d2, e2 must be illegal
    expect(rajaMoves.some((m) => m.to.row === 1)).toBe(false)
    // c1 and e1 are safe
    expect(rajaMoves.some((m) => m.to.row === 0 && m.to.col === 2)).toBe(true)
    expect(rajaMoves.some((m) => m.to.row === 0 && m.to.col === 4)).toBe(true)
  })

  it('enforces Forced Pass Rule (illegal when moves exist, ends on full-cycle pass)', () => {
    let state = createInitialGameState({
      matchId: 'm-pass',
      ruleEngine: 'classic_dice',
      queueType: '4p_rapid',
    })
    state = applyDieRoll(state, 'red', 5)
    expect(canPassTurn(state)).toBe(false)
    expect(() => applyPassTurn(state, 'red')).toThrow()

    // Isolate Red Raja at a1 and Blue Raja at h8 so neither has legal moves on roll=5 / roll=4
    state.board = createEmptyBoard()
    state.board[0][0] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[7][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    // Blue Ashvas trap Red Raja at a1 (c3 attacks a2, b1; d3 attacks b2)
    state.board[2][2] = { id: 'blue-ashva-1', type: 'ashva', color: 'blue', controlledBy: 'blue' }
    state.board[2][3] = { id: 'blue-ashva-2', type: 'ashva', color: 'blue', controlledBy: 'blue' }
    // Red Gajas (Rooks) trap Blue Raja at h8 (g1 attacks g8, g7; a7 attacks h7)
    state.board[0][6] = { id: 'red-gaja-1', type: 'gaja', color: 'red', controlledBy: 'red' }
    state.board[6][0] = { id: 'red-gaja-2', type: 'gaja', color: 'red', controlledBy: 'red' }

    state.players.yellow.isEliminated = true
    state.players.green.isEliminated = true
    state.turnOrder = ['red', 'blue']
    state.currentRoll = 5 // Red has no Padati, Raja is trapped
    state.players.red.points = 7
    state.players.blue.points = 4

    expect(canPassTurn(state)).toBe(true)
    state = applyPassTurn(state, 'red')
    expect(state.phase).toBe('playing')
    state = applyDieRoll(state, 'blue', 4) // Blue has no Gaja, Raja is trapped
    expect(canPassTurn(state)).toBe(true)
    state = applyPassTurn(state, 'blue')
    expect(state.phase).toBe('finished')
    expect(state.terminationReason).toBe('full_cycle_pass')
    expect(state.players.red.placement).toBe(1)
    expect(state.players.blue.placement).toBe(2)
  })

  it('enforces v2.2 corner Nauka vs 3rd-square Gaja promotion, Dormant Padati, and FIFO auto-promotion', () => {
    let state = createInitialGameState({
      matchId: 'm-pool-promo',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    state.board = createEmptyBoard()
    state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    state.board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    state.board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

    // Red's original Nauka is ALIVE at a1; Red's original Gaja is off-board (captured)
    state.board[0][0] = { id: 'red-nauka', type: 'nauka', color: 'red', controlledBy: 'red' }
    // Red pawn a7 -> a8 (1st/corner file -> Nauka): Nauka alive -> Dormant!
    state.board[6][0] = { id: 'red-padati-1', type: 'padati', color: 'red', controlledBy: 'red' }
    // Red pawn c7 -> c8 (3rd file -> Gaja): Gaja off-board -> promotes immediately to Gaja!
    state.board[6][2] = { id: 'red-padati-2', type: 'padati', color: 'red', controlledBy: 'red' }
    // Red pawn d7 -> d8 (4th/Raja center file -> Gaja): waits behind c8 promotion as Dormant Gaja!
    state.board[6][3] = { id: 'red-padati-3', type: 'padati', color: 'red', controlledBy: 'red' }
    // Conquered Blue pawn at b2 -> a2 (2nd file on Col a -> Ashva), controlled by Red
    state.board[1][1] = { id: 'blue-padati-1', type: 'padati', color: 'blue', controlledBy: 'red' }

    // 1. Conquered Blue pawn promotes immediately on a2 to Ashva while keeping controlledBy='red'
    state = applyMove(state, 'red', parseSquareName('b2'), parseSquareName('a2'))
    expect(state.board[1][0]?.type).toBe('ashva')
    expect(state.board[1][0]?.color).toBe('blue')
    expect(state.board[1][0]?.controlledBy).toBe('red')

    // 2. Red pawn c7 -> c8 (3rd square) promotes immediately to Gaja
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('c7'), parseSquareName('c8'))
    expect(state.board[7][2]?.type).toBe('gaja')
    expect(state.board[7][2]?.isDormant).toBeUndefined()

    // 3. Red pawn a7 -> a8 (corner) reaches Nauka square while Red Nauka is alive -> Dormant Padati!
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('a7'), parseSquareName('a8'))
    expect(state.board[7][0]?.type).toBe('padati')
    expect(state.board[7][0]?.isDormant).toBe(true)
    expect(state.board[7][0]?.dormantTarget).toBe('nauka')
    expect(getLegalMovesFromSquare(state, parseSquareName('a8'))).toHaveLength(0)

    // 4. Red pawn d7 -> d8 reaches Raja-center Gaja square while c8 Gaja is alive -> Dormant Padati (Gaja)
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('d7'), parseSquareName('d8'))
    expect(state.board[7][3]?.type).toBe('padati')
    expect(state.board[7][3]?.isDormant).toBe(true)
    expect(state.board[7][3]?.dormantTarget).toBe('gaja')

    // 5. Blue captures Red's Nauka at a1 -> corner Dormant Padati at a8 auto-promotes immediately to Nauka!
    state.board[0][4] = { id: 'blue-gaja', type: 'gaja', color: 'blue', controlledBy: 'blue' }
    state.board[0][3] = null // clear d1 temporarily so Blue Gaja slides e1 -> a1
    state.board[0][5] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.currentTurn = 'blue'
    state = applyMove(state, 'blue', parseSquareName('e1'), parseSquareName('a1'))
    expect(state.board[7][0]?.type).toBe('nauka')
    expect(state.board[7][0]?.isDormant).toBeUndefined()
    // d8 remains dormant because Red's Gaja at c8 is still alive
    expect(state.board[7][3]?.type).toBe('padati')
    expect(state.board[7][3]?.isDormant).toBe(true)
  })

  it('triggers Vrihannauka 2x2 Boat Triumph with corner-origin boats (+2 each) while sparing allied boats', () => {
    let state = createInitialGameState({
      matchId: 'm-vrihannauka',
      ruleEngine: 'sabha_diceless',
      queueType: '2v2_alliance',
    })
    state.board = createEmptyBoard()
    state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    state.board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    state.board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

    // Corner-origin Nauka pieces converging on 2x2 [d4, e4, d5, e5]:
    // d4: Yellow Nauka (from h8 -> f6 -> d4; Red's 2v2 ally -> must NOT be captured)
    // e4: Blue Nauka (hostile -> MUST be captured +2)
    // d5: Green Nauka (hostile -> MUST be captured +2)
    state.board[3][3] = { id: 'yellow-nauka', type: 'nauka', color: 'yellow', controlledBy: 'yellow' }
    state.board[3][4] = { id: 'blue-nauka', type: 'nauka', color: 'blue', controlledBy: 'blue' }
    state.board[4][3] = { id: 'green-nauka', type: 'nauka', color: 'green', controlledBy: 'green' }

    // Dormant Green Padati waiting for Green Nauka slot at h1 (1st/corner square of Green Col h -> Nauka!)
    state.board[0][7] = {
      id: 'green-padati-1',
      type: 'padati',
      color: 'green',
      controlledBy: 'green',
      isDormant: true,
      dormantSincePly: 1,
      dormantTarget: 'nauka',
    }

    // Red corner-origin Nauka starts at a1, hops a1 -> c3, then c3 -> e5 to complete 2x2 [d4,e4,d5,e5]
    state.board[0][0] = { id: 'red-nauka', type: 'nauka', color: 'red', controlledBy: 'red' }
    state = applyMove(state, 'red', parseSquareName('a1'), parseSquareName('c3'))
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('c3'), parseSquareName('e5'))

    // Hostile Blue & Green Boats removed; Red & Yellow Boats survive!
    expect(state.board[3][4]).toBeNull() // e4 captured
    expect(state.board[4][3]).toBeNull() // d5 captured
    expect(state.board[3][3]?.type).toBe('nauka') // Yellow ally spared
    expect(state.board[4][4]?.type).toBe('nauka') // Red mover stays
    expect(state.players.red.points).toBe(4) // 2 hostile Boats * +2 pts
    expect(state.moves[1].vrihannaukaCaptures).toBe(2)
    expect(state.moves[1].notation).toContain('[VRIH+4]')

    // Green's Dormant Padati at h1 auto-promoted to Nauka when Green's Nauka was removed by Vrihannauka!
    expect(state.board[0][7]?.type).toBe('nauka')
    expect(state.board[0][7]?.isDormant).toBeUndefined()
  })

  it('awards +10 bonus and immediate Chaturaji Sweep victory on 3rd Raja capture in 4P FFA', () => {
    let state = createInitialGameState({
      matchId: 'm-chaturaji',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    state.board = createEmptyBoard()
    state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[1][3] = { id: 'red-gaja', type: 'gaja', color: 'red', controlledBy: 'red' }
    state.board[3][3] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    state.board[5][3] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    state.board[7][3] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

    // Capture 1: Red Gaja captures Blue Raja (+5)
    state = applyMove(state, 'red', parseSquareName('d2'), parseSquareName('d4'))
    expect(state.players.red.rajasCaptured).toBe(1)
    expect(state.players.red.points).toBe(5)

    // Capture 2: Red Gaja captures Yellow Raja (+5 -> 10)
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('d4'), parseSquareName('d6'))
    expect(state.players.red.rajasCaptured).toBe(2)
    expect(state.players.red.points).toBe(10)

    // Capture 3: Red Gaja captures Green Raja (+5 capture +10 Chaturaji Sweep -> 25 total!)
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('d6'), parseSquareName('d8'))
    expect(state.phase).toBe('finished')
    expect(state.terminationReason).toBe('chaturaji_sweep')
    expect(state.winnerSeat).toBe('red')
    expect(state.players.red.rajasCaptured).toBe(3)
    expect(state.players.red.points).toBe(25)
    expect(state.players.red.placement).toBe(1)
    expect(state.moves[2].notation).toContain('[CHATURAJI+10]')
  })

  it('transfers 2v2 eliminated army to surviving teammate and ends immediately on Team Victory', () => {
    let state = createInitialGameState({
      matchId: 'm-2v2',
      ruleEngine: 'sabha_diceless',
      queueType: '2v2_alliance',
    })
    state.board = createEmptyBoard()
    state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[1][3] = { id: 'red-gaja', type: 'gaja', color: 'red', controlledBy: 'red' }
    state.board[3][3] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    state.board[4][4] = { id: 'blue-ashva', type: 'ashva', color: 'blue', controlledBy: 'blue' }
    state.board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    state.board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

    // Red captures Blue Raja -> Blue's Ashva transfers to Green (Blue's teammate), NOT Red!
    state = applyMove(state, 'red', parseSquareName('d2'), parseSquareName('d4'))
    expect(state.phase).toBe('playing')
    expect(state.board[4][4]?.controlledBy).toBe('green')

    // Next turn is Yellow (Blue was eliminated from turnOrder)
    expect(state.currentTurn).toBe('yellow')
    // Give Yellow a Gaja (Rook) attacking Green Raja at a5 (row=4, col=0)
    state.board[4][4] = { id: 'yellow-gaja', type: 'gaja', color: 'yellow', controlledBy: 'yellow' }
    state = applyMove(state, 'yellow', parseSquareName('e5'), parseSquareName('a5'))

    expect(state.phase).toBe('finished')
    expect(state.terminationReason).toBe('team_victory')
    expect(state.winningTeam).toBe('red_yellow')
    expect(state.players.red.placement).toBe(1)
    expect(state.players.yellow.placement).toBe(1)
    expect(state.players.blue.placement).toBe(3)
    expect(state.players.green.placement).toBe(3)
  })

  it('awards +3 Sinhasana bonus once per eliminated throne', () => {
    let state = createInitialGameState({
      matchId: 'm-sinhasana',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    state.board = createEmptyBoard()
    // Red Raja at g4 (row=3, col=6), adjacent to Blue's throne h4 (row=3, col=7)
    state.board[3][6] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    state.board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }
    state.players.blue.isEliminated = true
    state.turnOrder = ['red', 'yellow', 'green']

    state = applyMove(state, 'red', parseSquareName('g4'), parseSquareName('h4'))
    expect(state.players.red.points).toBe(3)
    expect(state.sinhasanaClaims.blue).toBe('red')
    expect(state.moves[0].notation).toContain('[SIN+3]')

    // Moving off and back onto h4 does not double-award
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('h4'), parseSquareName('g4'))
    state.currentTurn = 'red'
    state = applyMove(state, 'red', parseSquareName('g4'), parseSquareName('h4'))
    expect(state.players.red.points).toBe(3)
  })

  it('ends match after 40 consecutive plies with zero captures and zero Padati moves', () => {
    let state = createInitialGameState({
      matchId: 'm-stagnation',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    state.board = createEmptyBoard()
    state.board[0][0] = { id: 'red-gaja', type: 'gaja', color: 'red', controlledBy: 'red' }
    state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[7][7] = { id: 'blue-gaja', type: 'gaja', color: 'blue', controlledBy: 'blue' }
    state.board[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    state.turnOrder = ['red', 'blue']
    state.players.yellow.isEliminated = true
    state.players.green.isEliminated = true
    state.players.blue.points = 10

    for (let i = 0; i < 40; i += 1) {
      if (state.phase === 'finished') break
      if (state.currentTurn === 'red') {
        const to = state.board[0][0] ? parseSquareName('a2') : parseSquareName('a1')
        const from = state.board[0][0] ? parseSquareName('a1') : parseSquareName('a2')
        state = applyMove(state, 'red', from, to)
      } else {
        const to = state.board[7][7] ? parseSquareName('h7') : parseSquareName('h8')
        const from = state.board[7][7] ? parseSquareName('h8') : parseSquareName('h7')
        state = applyMove(state, 'blue', from, to)
      }
    }

    expect(state.phase).toBe('finished')
    expect(state.terminationReason).toBe('stagnation_40_ply')
    expect(state.players.blue.placement).toBe(1)
  })

  it('executes random move on 1st blitz_30s timeout and forfeits seat on 2nd consecutive timeout', () => {
    let state = createInitialGameState({
      matchId: 'm-blitz',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      timeControl: BLITZ_30S_TIME_CONTROL,
    })

    state = applyTurnTimeout(state, 'red')
    expect(state.players.red.consecutiveTimeouts).toBe(1)
    expect(state.players.red.isEliminated).toBe(false)
    expect(state.moves[0].actionType).toBe('timeout_random')
    expect(state.currentTurn).toBe('blue')

    // Force back to red for 2nd consecutive timeout
    state.currentTurn = 'red'
    state = applyTurnTimeout(state, 'red')
    expect(state.players.red.isEliminated).toBe(true)
    expect(state.players.red.forfeited).toBe(true)
    expect(state.turnOrder).not.toContain('red')
  })

  it('computes identical deterministic keccak256 transcriptHash and accurate Elo deltas', () => {
    let s1 = createInitialGameState({
      matchId: 'm-hash',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    s1 = applyMove(s1, 'red', parseSquareName('a2'), parseSquareName('a3'))
    s1 = applyDisconnectForfeit(s1, 'blue')
    s1 = applyDisconnectForfeit(s1, 'yellow')
    s1 = applyDisconnectForfeit(s1, 'green')

    expect(s1.phase).toBe('finished')
    expect(s1.transcriptHash).toMatch(/^0x[0-9a-f]{64}$/)
    expect(computeTranscriptHash(s1)).toBe(s1.transcriptHash)

    const deltas2v2 = compute2v2EloDeltas({
      elos: { red: 1200, yellow: 1200, blue: 1200, green: 1200 },
      winningTeam: 'red_yellow',
    })
    expect(deltas2v2.red).toBe(16)
    expect(deltas2v2.blue).toBe(-16)

    const deltasFfa = computeFfaEloDeltas({
      elos: { red: 1200, blue: 1200, yellow: 1200, green: 1200 },
      placements: { red: 1, blue: 2, yellow: 3, green: 4 },
    })
    expect(deltasFfa.red).toBeGreaterThan(deltasFfa.blue)
    expect(deltasFfa.blue).toBeGreaterThan(deltasFfa.yellow)
    expect(deltasFfa.yellow).toBeGreaterThan(deltasFfa.green)
  })

  it('permanently binds Nauka to its 32 starting-colour squares even while jumping blockers', () => {
    const state = createInitialGameState({
      matchId: 'm-nauka-color',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    // Every Nauka move (±2, ±2) preserves (row + col) % 2, so across all 32 squares of either colour
    // no Nauka can ever land on any of the 32 squares of the opposite colour.
    for (const targetParity of [0, 1] as const) {
      let checkedSquares = 0
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          if ((r + c) % 2 !== targetParity) continue
          checkedSquares += 1
          const probe = createInitialGameState({
            matchId: 'm-probe',
            ruleEngine: 'sabha_diceless',
            queueType: '4p_rapid',
          })
          probe.board = createEmptyBoard()
          probe.board[r][c] = {
            id: 'probe-nauka',
            type: 'nauka',
            color: 'red',
            controlledBy: 'red',
          }
          // Place a hostile blocker on every adjacent diagonal to prove jumping still stays colour-bound
          for (const [dr, dc] of [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ]) {
            const br = r + dr
            const bc = c + dc
            if (br >= 0 && br < 8 && bc >= 0 && bc < 8) {
              probe.board[br][bc] = {
                id: `blk-${br}-${bc}`,
                type: 'padati',
                color: 'blue',
                controlledBy: 'blue',
              }
            }
          }
          const moves = getLegalMovesFromSquare(probe, { row: r, col: c })
          expect(moves.length).toBeGreaterThan(0)
          for (const m of moves) {
            expect((m.to.row + m.to.col) % 2).toBe(targetParity)
          }
        }
      }
      expect(checkedSquares).toBe(32)
    }
    expect(state.board[0][0]?.type).toBe('nauka')
    expect(state.board[0][7]?.type).toBe('nauka')
  })

  it('enforces Padati forward-only step, diagonal-only capture, and absence of en passant', () => {
    let state = createInitialGameState({
      matchId: 'm-padati-enpassant',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    state.board = createEmptyBoard()
    state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    state.board[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
    state.board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    state.board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

    // Red Padati at b2; hostile Blue Padati at c3 (diagonal forward) & Yellow Padati at b3 (blocking forward)
    state.board[1][1] = { id: 'red-padati-1', type: 'padati', color: 'red', controlledBy: 'red' }
    state.board[2][1] = { id: 'yellow-padati-1', type: 'padati', color: 'yellow', controlledBy: 'yellow' }
    state.board[2][2] = { id: 'blue-padati-1', type: 'padati', color: 'blue', controlledBy: 'blue' }

    const blockedMoves = getLegalMovesFromSquare(state, parseSquareName('b2'))
    // Cannot move forward onto occupied b3, cannot move to empty diagonal a3, CAN capture c3
    expect(blockedMoves.map((m) => `${m.to.row},${m.to.col}`)).toEqual(['2,2'])

    // Verify absence of en passant: clear b3 & c3, advance Red Padati b2 -> b3, place adjacent Green Padati at c3
    // (Green moves East; Red moves North). Neither can perform en passant on empty squares behind passed pawns.
    state.board[2][1] = null
    state.board[2][2] = null
    state.board[2][3] = { id: 'green-padati-1', type: 'padati', color: 'green', controlledBy: 'green' }
    state = applyMove(state, 'red', parseSquareName('b2'), parseSquareName('b3'))
    // Blue Padati at c4 (moves West toward a) cannot capture b2 en passant behind b3
    state.board[3][2] = { id: 'blue-padati-2', type: 'padati', color: 'blue', controlledBy: 'blue' }
    state.currentTurn = 'blue'
    const bluePawnMoves = getLegalMovesFromSquare(state, parseSquareName('c4'))
    // Only legal move for Blue Padati at c4 (row=3,col=2) moving West (-1 col) is b4 (row=3,col=1) and diagonal capture b3 (row=2,col=1)
    expect(bluePawnMoves.some((m) => m.to.row === 1 && m.to.col === 1)).toBe(false)
    expect(bluePawnMoves.some((m) => m.to.row === 2 && m.to.col === 1)).toBe(true) // direct diagonal capture on b3
    expect(bluePawnMoves.some((m) => m.to.row === 3 && m.to.col === 1)).toBe(true) // forward West step to b4
  })

  it('enforces exact Pashaka mapping (2=Nauka, 3=Ashva, 4=Gaja, 5=Padati) and unrestricted Raja override on every face', () => {
    const faces = [
      { roll: 2 as const, expected: 'nauka' as const },
      { roll: 3 as const, expected: 'ashva' as const },
      { roll: 4 as const, expected: 'gaja' as const },
      { roll: 5 as const, expected: 'padati' as const },
    ]
    for (const { roll, expected } of faces) {
      expect(getPieceTypeForDieFace(roll)).toBe(expected)
      let state = createInitialGameState({
        matchId: `m-face-${roll}`,
        ruleEngine: 'classic_dice',
        queueType: '4p_rapid',
      })
      state.board = createEmptyBoard()
      state.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
      state.board[0][0] = { id: 'red-nauka', type: 'nauka', color: 'red', controlledBy: 'red' }
      state.board[0][1] = { id: 'red-ashva', type: 'ashva', color: 'red', controlledBy: 'red' }
      state.board[0][2] = { id: 'red-gaja', type: 'gaja', color: 'red', controlledBy: 'red' }
      state.board[1][0] = { id: 'red-padati-1', type: 'padati', color: 'red', controlledBy: 'red' }
      state.board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
      state.board[3][7] = { id: 'blue-raja', type: 'raja', color: 'blue', controlledBy: 'blue' }
      state.board[4][0] = { id: 'green-raja', type: 'raja', color: 'green', controlledBy: 'green' }

      state = applyDieRoll(state, 'red', roll)
      const allTurnMoves = getLegalMovesForSquareList(state)
      const movedTypes = new Set(allTurnMoves.map((m) => m.piece.type))
      expect(movedTypes.has(expected)).toBe(true)
      expect(movedTypes.has('raja')).toBe(true)
      for (const t of movedTypes) {
        expect(t === expected || t === 'raja').toBe(true)
      }
      const rajaMoves = getLegalMovesFromSquare(state, parseSquareName('d1'))
      expect(rajaMoves.length).toBeGreaterThan(0)
      expect(rajaMoves.every((m) => m.usedRajaOverride)).toBe(true)
      expect(canPassTurn(state)).toBe(false)
    }

    // Helper using getLegalMovesFromSquare across all Red pieces
    function getLegalMovesForSquareList(s: ReturnType<typeof createInitialGameState>) {
      const out = []
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          out.push(...getLegalMovesFromSquare(s, { row: r, col: c }))
        }
      }
      return out
    }
  })

  it('forbids voluntary pass in sabha_diceless and distinguishes stagnation vs ordinary elimination rankings', () => {
    const diceless = createInitialGameState({
      matchId: 'm-no-pass-diceless',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    expect(canPassTurn(diceless)).toBe(false)
    expect(() => applyPassTurn(diceless, 'red')).toThrow()

    // Ordinary elimination vs Stagnation ranking:
    // Suppose Blue captured pieces (15 pts) and was later eliminated at ply 10,
    // while Red (4 pts) and Yellow (9 pts) survive into 40-ply stagnation.
    // Under stagnation/deadlock ranking, surviving Rajas ALWAYS rank ahead of eliminated seats!
    let stag = createInitialGameState({
      matchId: 'm-stag-rank',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
    })
    stag.board = createEmptyBoard()
    stag.board[0][0] = { id: 'red-gaja', type: 'gaja', color: 'red', controlledBy: 'red' }
    stag.board[0][3] = { id: 'red-raja', type: 'raja', color: 'red', controlledBy: 'red' }
    stag.board[7][7] = { id: 'yellow-gaja', type: 'gaja', color: 'yellow', controlledBy: 'yellow' }
    stag.board[7][4] = { id: 'yellow-raja', type: 'raja', color: 'yellow', controlledBy: 'yellow' }
    stag.players.blue.isEliminated = true
    stag.players.blue.eliminatedAtPly = 10
    stag.players.blue.points = 15
    stag.players.green.isEliminated = true
    stag.players.green.eliminatedAtPly = 4
    stag.players.green.points = 2
    stag.players.red.points = 4
    stag.players.yellow.points = 9
    stag.turnOrder = ['red', 'yellow']

    for (let i = 0; i < 40; i += 1) {
      if (stag.phase === 'finished') break
      if (stag.currentTurn === 'red') {
        const from = stag.board[0][0] ? parseSquareName('a1') : parseSquareName('a2')
        const to = stag.board[0][0] ? parseSquareName('a2') : parseSquareName('a1')
        stag = applyMove(stag, 'red', from, to)
      } else {
        const from = stag.board[7][7] ? parseSquareName('h8') : parseSquareName('h7')
        const to = stag.board[7][7] ? parseSquareName('h7') : parseSquareName('h8')
        stag = applyMove(stag, 'yellow', from, to)
      }
    }
    expect(stag.phase).toBe('finished')
    expect(stag.terminationReason).toBe('stagnation_40_ply')
    // Surviving seats rank 1st (Yellow 9 pts) and 2nd (Red 4 pts) ahead of eliminated Blue (15 pts, 3rd) and Green (4th)
    expect(stag.players.yellow.placement).toBe(1)
    expect(stag.players.red.placement).toBe(2)
    expect(stag.players.blue.placement).toBe(3)
    expect(stag.players.green.placement).toBe(4)
  })

  it('produces valid unbiased Pashaka faces (2, 3, 4, 5) from CSPRNG rollCryptographicPashaka', async () => {
    const { rollCryptographicPashaka } = await import('./pieces')
    const counts = new Map<number, number>([
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
    ])
    for (let i = 0; i < 400; i += 1) {
      const face = rollCryptographicPashaka()
      expect([2, 3, 4, 5]).toContain(face)
      counts.set(face, (counts.get(face) ?? 0) + 1)
    }
    for (const face of [2, 3, 4, 5]) {
      expect(counts.get(face)!).toBeGreaterThan(40)
    }
  })
})

