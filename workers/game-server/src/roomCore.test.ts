import { describe, expect, it } from 'vitest'
import { parseSquareName } from '../../../packages/engine/src/index.ts'
import { DISCONNECT_GRACE_MS, PasaRoomCore } from './roomCore.ts'
import { MatchmakerCore } from './MatchmakerDO.ts'

describe('Authoritative PasaRoomCore & MatchmakerCore', () => {
  it('masks Seat 1-4 and disables public chat during ranked 4p_rapid until completion', () => {
    const core = new PasaRoomCore({
      matchId: 'm-ws-1',
      roomCode: 'ROOM01',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      isRanked: true,
      timeControlType: 'fischer_5_3',
    })

    core.assignPlayerToSeat({ playerId: 'u1', username: 'Alice', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u2', username: 'Bob', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u3', username: 'Carol', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u4', username: 'Dave', nowMs: 1000 })

    const snap = core.getLiveStateSnapshot(1500)
    expect(snap.participants.red.username).toBe('Seat 1')
    expect(snap.participants.blue.username).toBe('Seat 2')
    expect(snap.chatEnabled).toBe(false)

    const chatAttempt = core.handleClientAction('u1', { type: 'CHAT', text: 'team up?' }, 1500)
    expect(chatAttempt.ok).toBe(false)
  })

  it('hydrates full state on reconnect within 45s grace window and forfeits after 45s timeout', () => {
    const core = new PasaRoomCore({
      matchId: 'm-grace',
      roomCode: 'ROOM02',
      ruleEngine: 'sabha_diceless',
      queueType: '4p_rapid',
      isRanked: false,
      timeControlType: 'fischer_5_3',
    })

    core.assignPlayerToSeat({ playerId: 'u1', username: 'Alice', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u2', username: 'Bob', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u3', username: 'Carol', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u4', username: 'Dave', nowMs: 1000 })

    // Red makes opening move
    const moveRes = core.handleClientAction(
      'u1',
      { type: 'MOVE', from: parseSquareName('a2'), to: parseSquareName('a3') },
      2000,
    )
    expect(moveRes.ok).toBe(true)

    // Blue disconnects at t=3000ms
    const dcSeat = core.handleDisconnect('u2', 3000)
    expect(dcSeat).toBe('blue')
    expect(core.participants.blue.graceExpiresAtMs).toBe(3000 + DISCONNECT_GRACE_MS)

    // Reconnect before 45s clears grace timer and preserves board
    core.assignPlayerToSeat({ playerId: 'u2', username: 'Bob', nowMs: 20_000 })
    expect(core.participants.blue.connected).toBe(true)
    expect(core.participants.blue.graceExpiresAtMs).toBeNull()
    expect(core.getLiveStateSnapshot(20_000).state.moves).toHaveLength(1)

    // Disconnect again at t=25_000 and let 45s expire -> seat forfeits
    core.handleDisconnect('u2', 25_000)
    const tick = core.tickTimers(25_000 + DISCONNECT_GRACE_MS)
    expect(tick.changed).toBe(true)
    expect(tick.forfeitedSeats).toContain('blue')
    expect(core.state.players.blue.isEliminated).toBe(true)
    expect(core.state.players.blue.forfeited).toBe(true)
  })

  it('pairs 4 queued players into a ranked match ticket in MatchmakerCore', () => {
    const mm = new MatchmakerCore()
    for (let i = 1; i <= 3; i += 1) {
      const res = mm.enqueue({
        playerId: `p-${i}`,
        username: `Player${i}`,
        elo: 1200,
        ruleEngine: 'classic_dice',
        queueType: '2v2_alliance',
        timeControlType: 'fischer_5_3',
        enqueuedAtMs: 1000 * i,
      })
      expect(res).toBeNull()
    }
    const ticket = mm.enqueue({
      playerId: 'p-4',
      username: 'Player4',
      elo: 1220,
      ruleEngine: 'classic_dice',
      queueType: '2v2_alliance',
      timeControlType: 'fischer_5_3',
      enqueuedAtMs: 4000,
    })
    expect(ticket).not.toBeNull()
    expect(ticket?.players).toHaveLength(4)
    expect(ticket?.roomCode).toHaveLength(6)
  })

  it('enforces server-authoritative Pashaka dice rolls in classic_dice rooms', () => {
    const core = new PasaRoomCore({
      matchId: 'm-server-dice',
      roomCode: 'DICE01',
      ruleEngine: 'classic_dice',
      queueType: '4p_rapid',
      isRanked: false,
      timeControlType: 'fischer_5_3',
    })
    core.assignPlayerToSeat({ playerId: 'u1', username: 'Alice', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u2', username: 'Bob', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u3', username: 'Carol', nowMs: 1000 })
    core.assignPlayerToSeat({ playerId: 'u4', username: 'Dave', nowMs: 1000 })

    // Client cannot move before server issues a roll
    const preRollMove = core.handleClientAction(
      'u1',
      { type: 'MOVE', from: parseSquareName('a2'), to: parseSquareName('a3') },
      1200,
    )
    expect(preRollMove.ok).toBe(false)

    // Non-active player cannot roll
    const wrongTurnRoll = core.handleClientAction('u2', { type: 'ROLL' }, 1300)
    expect(wrongTurnRoll.ok).toBe(false)

    // Active player rolls -> server generates unbiased [2,3,4,5] face
    const rollRes = core.handleClientAction('u1', { type: 'ROLL' }, 1400)
    expect(rollRes.ok).toBe(true)
    expect([2, 3, 4, 5]).toContain(core.state.currentRoll)

    // Second roll on same turn is rejected
    const doubleRoll = core.handleClientAction('u1', { type: 'ROLL' }, 1500)
    expect(doubleRoll.ok).toBe(false)
  })
})

