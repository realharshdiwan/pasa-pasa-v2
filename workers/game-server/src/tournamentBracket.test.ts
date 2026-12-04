import { describe, expect, it } from 'vitest'
import {
  advanceBracketOnMatchComplete,
  assertSkillOnlyRule,
  createInitialBracketState,
  seedAndStartRoundOne,
  type BracketEntrant,
} from './tournamentBracket.ts'

function makeEntrants(count: number, teamPair = false): BracketEntrant[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `user-${idx + 1}`,
    username: `Player${idx + 1}`,
    walletAddress: `0x${String(idx + 1).padStart(40, '0')}`,
    teamKey: teamPair ? `team-${Math.floor(idx / 2) + 1}` : undefined,
    seed: idx + 1,
  }))
}

describe('Tournament Bracket Engine', () => {
  it('assertSkillOnlyRule rejects classic_dice on USDC-funded tournaments', () => {
    expect(() => assertSkillOnlyRule(100_000_000, 'classic_dice')).toThrow(/sabha_diceless/)
    expect(() => assertSkillOnlyRule(100_000_000, 'sabha_diceless')).not.toThrow()
    expect(() => assertSkillOnlyRule(0, 'classic_dice')).not.toThrow()
  })

  it('2v2 Alliance 8-player bracket spawns Semifinals -> Final and computes zero-dust 50/50 split', () => {
    const initial = createInitialBracketState({
      mode: '2v2_alliance',
      ruleEngine: 'sabha_diceless',
      maxParticipants: 8,
      totalPrizeUsdc: 250_000_000,
    })
    let seq = 0
    const alloc = () => {
      seq += 1
      return { roomCode: `ROOM${seq}`, matchId: `match-${seq}` }
    }

    const seeded = seedAndStartRoundOne({
      bracket: initial,
      entrants: makeEntrants(8, true),
      allocateRoom: alloc,
    })
    expect(seeded.spawnedMatches.length).toBe(2)
    expect(seeded.spawnedMatches[0].roomCode).toBe('ROOM1')
    expect(seeded.spawnedMatches[1].roomCode).toBe('ROOM2')

    const sf1Res = advanceBracketOnMatchComplete({
      bracket: seeded.bracket,
      matchId: 'match-1',
      transcriptHash: '0x' + '11'.repeat(32),
      seats: {
        red: { userId: 'user-1', username: 'Player1', placement: 1, points: 24 },
        blue: { userId: 'user-3', username: 'Player3', placement: 2, points: 10 },
        yellow: { userId: 'user-2', username: 'Player2', placement: 1, points: 18 },
        green: { userId: 'user-4', username: 'Player4', placement: 2, points: 9 },
      },
      winningTeam: 'red_yellow',
      payoutBps: [5000, 5000],
      totalPrizeUsdc: 250_000_000,
      platformFeeBps: 0,
      allocateRoom: alloc,
    })
    expect(sf1Res.isTournamentComplete).toBe(false)
    expect(sf1Res.newlySpawnedMatches.length).toBe(0)

    const sf2Res = advanceBracketOnMatchComplete({
      bracket: sf1Res.bracket,
      matchId: 'match-2',
      transcriptHash: '0x' + '22'.repeat(32),
      seats: {
        red: { userId: 'user-5', username: 'Player5', placement: 2, points: 12 },
        blue: { userId: 'user-7', username: 'Player7', placement: 1, points: 22 },
        yellow: { userId: 'user-6', username: 'Player6', placement: 2, points: 11 },
        green: { userId: 'user-8', username: 'Player8', placement: 1, points: 20 },
      },
      winningTeam: 'blue_green',
      payoutBps: [5000, 5000],
      totalPrizeUsdc: 250_000_000,
      platformFeeBps: 0,
      allocateRoom: alloc,
    })
    expect(sf2Res.isTournamentComplete).toBe(false)
    expect(sf2Res.newlySpawnedMatches.length).toBe(1)
    expect(sf2Res.newlySpawnedMatches[0].matchSlotId).toBe('FINAL')
    expect(sf2Res.newlySpawnedMatches[0].roomCode).toBe('ROOM3')

    const finalHash = '0x' + 'ff'.repeat(32)
    const finalRes = advanceBracketOnMatchComplete({
      bracket: sf2Res.bracket,
      matchId: 'match-3',
      transcriptHash: finalHash,
      seats: {
        red: { userId: 'user-1', username: 'Player1', placement: 1, points: 30 },
        blue: { userId: 'user-7', username: 'Player7', placement: 2, points: 12 },
        yellow: { userId: 'user-2', username: 'Player2', placement: 1, points: 21 },
        green: { userId: 'user-8', username: 'Player8', placement: 2, points: 14 },
      },
      winningTeam: 'red_yellow',
      payoutBps: [5000, 5000],
      totalPrizeUsdc: 250_000_000,
      platformFeeBps: 0,
      allocateRoom: alloc,
    })
    expect(finalRes.isTournamentComplete).toBe(true)
    expect(finalRes.finalTranscriptHash).toBe(finalHash)
    expect(finalRes.winnersRoster?.length).toBe(2)
    expect(finalRes.winnersRoster?.[0].userId).toBe('user-1')
    expect(finalRes.winnersRoster?.[1].userId).toBe('user-2')
    expect(finalRes.winnersRoster?.[0].amountUsdc).toBe(125_000_000)
    expect(finalRes.winnersRoster?.[1].amountUsdc).toBe(125_000_000)
  })

  it('4p_rapid 8-player bracket advances top 2 from each Semifinal to Final and splits odd USDC cleanly', () => {
    const initial = createInitialBracketState({
      mode: '4p_rapid',
      ruleEngine: 'sabha_diceless',
      maxParticipants: 8,
      totalPrizeUsdc: 123_456_789,
    })
    let seq = 0
    const alloc = () => {
      seq += 1
      return { roomCode: `FFA${seq}`, matchId: `ffa-match-${seq}` }
    }
    const seeded = seedAndStartRoundOne({
      bracket: initial,
      entrants: makeEntrants(8, false),
      allocateRoom: alloc,
    })

    const r1 = advanceBracketOnMatchComplete({
      bracket: seeded.bracket,
      matchId: 'ffa-match-1',
      transcriptHash: '0x' + 'aa'.repeat(32),
      seats: {
        red: { userId: 'user-1', username: 'Player1', placement: 1, points: 25 },
        blue: { userId: 'user-2', username: 'Player2', placement: 3, points: 8 },
        yellow: { userId: 'user-3', username: 'Player3', placement: 2, points: 16 },
        green: { userId: 'user-4', username: 'Player4', placement: 4, points: 2 },
      },
      winningTeam: null,
      payoutBps: [5000, 3000, 1000, 1000],
      totalPrizeUsdc: 123_456_789,
      platformFeeBps: 1000,
      allocateRoom: alloc,
    })
    const r2 = advanceBracketOnMatchComplete({
      bracket: r1.bracket,
      matchId: 'ffa-match-2',
      transcriptHash: '0x' + 'bb'.repeat(32),
      seats: {
        red: { userId: 'user-5', username: 'Player5', placement: 4, points: 1 },
        blue: { userId: 'user-6', username: 'Player6', placement: 2, points: 19 },
        yellow: { userId: 'user-7', username: 'Player7', placement: 3, points: 9 },
        green: { userId: 'user-8', username: 'Player8', placement: 1, points: 29 },
      },
      winningTeam: null,
      payoutBps: [5000, 3000, 1000, 1000],
      totalPrizeUsdc: 123_456_789,
      platformFeeBps: 1000,
      allocateRoom: alloc,
    })

    expect(r2.newlySpawnedMatches.length).toBe(1)
    const finalEntrantIds = r2.newlySpawnedMatches[0].entrants.map((e) => e.userId)
    expect(finalEntrantIds).toEqual(['user-1', 'user-8', 'user-3', 'user-6'])

    const fin = advanceBracketOnMatchComplete({
      bracket: r2.bracket,
      matchId: 'ffa-match-3',
      transcriptHash: '0x' + 'cc'.repeat(32),
      seats: {
        red: { userId: 'user-1', username: 'Player1', placement: 2, points: 18 },
        blue: { userId: 'user-8', username: 'Player8', placement: 1, points: 32 },
        yellow: { userId: 'user-3', username: 'Player3', placement: 4, points: 5 },
        green: { userId: 'user-6', username: 'Player6', placement: 3, points: 11 },
      },
      winningTeam: null,
      payoutBps: [5000, 3000, 1000, 1000],
      totalPrizeUsdc: 123_456_789,
      platformFeeBps: 1000,
      allocateRoom: alloc,
    })
    expect(fin.isTournamentComplete).toBe(true)
    const roster = fin.winnersRoster!
    expect(roster.map((w) => w.userId)).toEqual(['user-8', 'user-1', 'user-6', 'user-3'])
    const totalOut = roster.reduce((s, w) => s + w.amountUsdc, 0)
    const fee = Math.floor((123_456_789 * 1000) / 10_000)
    expect(totalOut).toBe(123_456_789 - fee)
  })
})
