import { TURN_ORDER, type PlayerColor, type RuleEngine, type TeamId } from '../../../packages/engine/src/index.ts'

export type TournamentMode = '2v2_alliance' | '4p_rapid'

export interface BracketEntrant {
  userId: string
  username: string
  walletAddress: string
  teamKey?: string
  seed?: number
}

export interface BracketMatchNode {
  matchSlotId: string
  roundIndex: number
  roundName: string
  mode: TournamentMode
  ruleEngine: RuleEngine
  status: 'pending' | 'ready' | 'in_progress' | 'finished'
  roomCode: string | null
  matchId: string | null
  transcriptHash: string | null
  entrants: BracketEntrant[]
  advancing: BracketEntrant[]
  winningTeam?: TeamId | null
}

export interface BracketRound {
  roundIndex: number
  name: string
  matches: BracketMatchNode[]
}

export interface TournamentBracketState {
  mode: TournamentMode
  ruleEngine: RuleEngine
  maxParticipants: number
  rounds: BracketRound[]
}

export interface WinnerSlotRecord {
  slotIndex: number
  userId: string
  username: string
  walletAddress: string
  placement: number
  amountUsdc: number
}

export function assertSkillOnlyRule(totalPrizeUsdc: number, ruleEngine: RuleEngine): void {
  if (totalPrizeUsdc > 0 && ruleEngine !== 'sabha_diceless') {
    throw new Error('Funded USDC tournaments must strictly use sabha_diceless pure strategy.')
  }
}

export function createInitialBracketState(params: {
  mode: TournamentMode
  ruleEngine: RuleEngine
  maxParticipants: number
  totalPrizeUsdc: number
}): TournamentBracketState {
  assertSkillOnlyRule(params.totalPrizeUsdc, params.ruleEngine)

  if (params.mode === '2v2_alliance') {
    // 4 teams (8 players): 2 Semifinals -> 1 Grand Final
    const rounds: BracketRound[] =
      params.maxParticipants <= 4
        ? [
            {
              roundIndex: 0,
              name: 'Grand Final',
              matches: [
                {
                  matchSlotId: 'FINAL',
                  roundIndex: 0,
                  roundName: 'Grand Final',
                  mode: '2v2_alliance',
                  ruleEngine: params.ruleEngine,
                  status: 'pending',
                  roomCode: null,
                  matchId: null,
                  transcriptHash: null,
                  entrants: [],
                  advancing: [],
                },
              ],
            },
          ]
        : [
            {
              roundIndex: 0,
              name: 'Semifinals',
              matches: [
                {
                  matchSlotId: 'SF-1',
                  roundIndex: 0,
                  roundName: 'Semifinals',
                  mode: '2v2_alliance',
                  ruleEngine: params.ruleEngine,
                  status: 'pending',
                  roomCode: null,
                  matchId: null,
                  transcriptHash: null,
                  entrants: [],
                  advancing: [],
                },
                {
                  matchSlotId: 'SF-2',
                  roundIndex: 0,
                  roundName: 'Semifinals',
                  mode: '2v2_alliance',
                  ruleEngine: params.ruleEngine,
                  status: 'pending',
                  roomCode: null,
                  matchId: null,
                  transcriptHash: null,
                  entrants: [],
                  advancing: [],
                },
              ],
            },
            {
              roundIndex: 1,
              name: 'Grand Final',
              matches: [
                {
                  matchSlotId: 'FINAL',
                  roundIndex: 1,
                  roundName: 'Grand Final',
                  mode: '2v2_alliance',
                  ruleEngine: params.ruleEngine,
                  status: 'pending',
                  roomCode: null,
                  matchId: null,
                  transcriptHash: null,
                  entrants: [],
                  advancing: [],
                },
              ],
            },
          ]
    return {
      mode: params.mode,
      ruleEngine: params.ruleEngine,
      maxParticipants: params.maxParticipants,
      rounds,
    }
  }

  // 4p_rapid brackets: 4 players (Final only), 8 players (2 Semis -> Final), 16 players (4 QFs -> 2 Semis -> Final)
  if (params.maxParticipants <= 4) {
    return {
      mode: '4p_rapid',
      ruleEngine: params.ruleEngine,
      maxParticipants: 4,
      rounds: [
        {
          roundIndex: 0,
          name: 'Final Table',
          matches: [
            {
              matchSlotId: 'FINAL',
              roundIndex: 0,
              roundName: 'Final Table',
              mode: '4p_rapid',
              ruleEngine: params.ruleEngine,
              status: 'pending',
              roomCode: null,
              matchId: null,
              transcriptHash: null,
              entrants: [],
              advancing: [],
            },
          ],
        },
      ],
    }
  }

  if (params.maxParticipants <= 8) {
    return {
      mode: '4p_rapid',
      ruleEngine: params.ruleEngine,
      maxParticipants: 8,
      rounds: [
        {
          roundIndex: 0,
          name: 'Semifinals',
          matches: ['SF-1', 'SF-2'].map((slotId) => ({
            matchSlotId: slotId,
            roundIndex: 0,
            roundName: 'Semifinals',
            mode: '4p_rapid',
            ruleEngine: params.ruleEngine,
            status: 'pending',
            roomCode: null,
            matchId: null,
            transcriptHash: null,
            entrants: [],
            advancing: [],
          })),
        },
        {
          roundIndex: 1,
          name: 'Grand Final',
          matches: [
            {
              matchSlotId: 'FINAL',
              roundIndex: 1,
              roundName: 'Grand Final',
              mode: '4p_rapid',
              ruleEngine: params.ruleEngine,
              status: 'pending',
              roomCode: null,
              matchId: null,
              transcriptHash: null,
              entrants: [],
              advancing: [],
            },
          ],
        },
      ],
    }
  }

  return {
    mode: '4p_rapid',
    ruleEngine: params.ruleEngine,
    maxParticipants: 16,
    rounds: [
      {
        roundIndex: 0,
        name: 'Quarterfinals',
        matches: ['QF-1', 'QF-2', 'QF-3', 'QF-4'].map((slotId) => ({
          matchSlotId: slotId,
          roundIndex: 0,
          roundName: 'Quarterfinals',
          mode: '4p_rapid',
          ruleEngine: params.ruleEngine,
          status: 'pending',
          roomCode: null,
          matchId: null,
          transcriptHash: null,
          entrants: [],
          advancing: [],
        })),
      },
      {
        roundIndex: 1,
        name: 'Semifinals',
        matches: ['SF-1', 'SF-2'].map((slotId) => ({
          matchSlotId: slotId,
          roundIndex: 1,
          roundName: 'Semifinals',
          mode: '4p_rapid',
          ruleEngine: params.ruleEngine,
          status: 'pending',
          roomCode: null,
          matchId: null,
          transcriptHash: null,
          entrants: [],
          advancing: [],
        })),
      },
      {
        roundIndex: 2,
        name: 'Grand Final',
        matches: [
          {
            matchSlotId: 'FINAL',
            roundIndex: 2,
            roundName: 'Grand Final',
            mode: '4p_rapid',
            ruleEngine: params.ruleEngine,
            status: 'pending',
            roomCode: null,
            matchId: null,
            transcriptHash: null,
            entrants: [],
            advancing: [],
          },
        ],
      },
    ],
  }
}

function defaultRoomAlloc(): { roomCode: string; matchId: string } {
  const matchId = crypto.randomUUID()
  return {
    matchId,
    roomCode: `CUP${matchId.slice(0, 5).toUpperCase()}`,
  }
}

export function seedAndStartRoundOne(params: {
  bracket: TournamentBracketState
  entrants: BracketEntrant[]
  allocateRoom?: () => { roomCode: string; matchId: string }
}): {
  bracket: TournamentBracketState
  spawnedMatches: BracketMatchNode[]
} {
  const allocate = params.allocateRoom ?? defaultRoomAlloc
  const next: TournamentBracketState = structuredClone(params.bracket)
  const round0 = next.rounds[0]
  if (!round0) {
    throw new Error('Bracket has no rounds.')
  }

  const ordered = [...params.entrants].sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999))
  const spawned: BracketMatchNode[] = []

  if (next.mode === '2v2_alliance') {
    // Group players in pairs into teams: slots 0-1 (Team A) & slots 2-3 (Team B) per match
    // Seats in PasaRoomCore: Red(0) + Yellow(2) vs Blue(1) + Green(3).
    // So reorder [TeamA[0], TeamB[0], TeamA[1], TeamB[1]] per table of 4!
    round0.matches.forEach((match, idx) => {
      const slice = ordered.slice(idx * 4, idx * 4 + 4)
      if (slice.length === 4) {
        const teamGrouped = new Map<string, BracketEntrant[]>()
        for (const p of slice) {
          const key = p.teamKey || `team_${Math.floor(slice.indexOf(p) / 2)}`
          const arr = teamGrouped.get(key) ?? []
          arr.push(p)
          teamGrouped.set(key, arr)
        }
        const teams = Array.from(teamGrouped.values())
        const arranged =
          teams.length >= 2 && teams[0].length >= 2 && teams[1].length >= 2
            ? [teams[0][0], teams[1][0], teams[0][1], teams[1][1]]
            : [slice[0], slice[2], slice[1], slice[3]]

        const alloc = allocate()
        match.entrants = arranged
        match.status = 'ready'
        match.roomCode = alloc.roomCode
        match.matchId = alloc.matchId
        spawned.push(match)
      }
    })
  } else {
    round0.matches.forEach((match, idx) => {
      const slice = ordered.slice(idx * 4, idx * 4 + 4)
      if (slice.length === 4) {
        const alloc = allocate()
        match.entrants = slice
        match.status = 'ready'
        match.roomCode = alloc.roomCode
        match.matchId = alloc.matchId
        spawned.push(match)
      }
    })
  }

  return { bracket: next, spawnedMatches: spawned }
}

export interface SeatFinishInput {
  userId: string | null
  username: string
  placement: number
  points: number
}

export function advanceBracketOnMatchComplete(params: {
  bracket: TournamentBracketState
  matchId?: string | null
  roomCode?: string | null
  transcriptHash: string
  seats: Record<PlayerColor, SeatFinishInput>
  winningTeam: TeamId | null
  payoutBps: number[]
  totalPrizeUsdc: number
  platformFeeBps: number
  allocateRoom?: () => { roomCode: string; matchId: string }
}): {
  bracket: TournamentBracketState
  matchedSlot: BracketMatchNode | null
  newlySpawnedMatches: BracketMatchNode[]
  isTournamentComplete: boolean
  finalTranscriptHash: string | null
  winnersRoster: WinnerSlotRecord[] | null
} {
  const allocate = params.allocateRoom ?? defaultRoomAlloc
  const next: TournamentBracketState = structuredClone(params.bracket)
  const newlySpawnedMatches: BracketMatchNode[] = []

  let targetRoundIdx = -1
  let targetMatchIdx = -1

  for (let r = 0; r < next.rounds.length; r++) {
    const idx = next.rounds[r].matches.findIndex(
      (m) =>
        (params.matchId && m.matchId === params.matchId) ||
        (params.roomCode && m.roomCode === params.roomCode),
    )
    if (idx !== -1) {
      targetRoundIdx = r
      targetMatchIdx = idx
      break
    }
  }

  if (targetRoundIdx === -1) {
    return {
      bracket: next,
      matchedSlot: null,
      newlySpawnedMatches: [],
      isTournamentComplete: false,
      finalTranscriptHash: null,
      winnersRoster: null,
    }
  }

  const node = next.rounds[targetRoundIdx].matches[targetMatchIdx]
  node.status = 'finished'
  node.transcriptHash = params.transcriptHash
  node.winningTeam = params.winningTeam

  const entrantByUserId = new Map(node.entrants.map((e) => [e.userId, e]))

  // Rank seats by placement (1..4), breaking ties by points desc then TURN_ORDER
  const rankedSeats = [...TURN_ORDER].sort((a, b) => {
    const pa = params.seats[a].placement || 99
    const pb = params.seats[b].placement || 99
    if (pa !== pb) return pa - pb
    return params.seats[b].points - params.seats[a].points
  })

  const isFinalRound = targetRoundIdx === next.rounds.length - 1

  if (node.mode === '2v2_alliance') {
    const winSeats: PlayerColor[] =
      params.winningTeam === 'blue_green' ? ['blue', 'green'] : ['red', 'yellow']
    const loseSeats: PlayerColor[] =
      params.winningTeam === 'blue_green' ? ['red', 'yellow'] : ['blue', 'green']

    const winEntrants = winSeats
      .map((s) => {
        const uid = params.seats[s].userId
        return (uid ? entrantByUserId.get(uid) : undefined) ?? node.entrants[TURN_ORDER.indexOf(s)]
      })
      .filter((x): x is BracketEntrant => Boolean(x))

    const loseEntrants = loseSeats
      .map((s) => {
        const uid = params.seats[s].userId
        return (uid ? entrantByUserId.get(uid) : undefined) ?? node.entrants[TURN_ORDER.indexOf(s)]
      })
      .filter((x): x is BracketEntrant => Boolean(x))

    node.advancing = isFinalRound ? [...winEntrants, ...loseEntrants] : winEntrants
  } else {
    const rankedEntrants = rankedSeats
      .map((s) => {
        const uid = params.seats[s].userId
        return (uid ? entrantByUserId.get(uid) : undefined) ?? node.entrants[TURN_ORDER.indexOf(s)]
      })
      .filter((x): x is BracketEntrant => Boolean(x))

    // Top 2 advance in earlier FFA rounds; all 4 ranked in Grand Final
    node.advancing = isFinalRound ? rankedEntrants : rankedEntrants.slice(0, 2)
  }

  // Advance to next round if both feeding matches (idx*2, idx*2+1) are finished
  if (!isFinalRound) {
    const nextRound = next.rounds[targetRoundIdx + 1]
    const parentIdx = Math.floor(targetMatchIdx / 2)
    const feedA = next.rounds[targetRoundIdx].matches[parentIdx * 2]
    const feedB = next.rounds[targetRoundIdx].matches[parentIdx * 2 + 1]
    const parentMatch = nextRound?.matches[parentIdx]

    if (parentMatch && feedA?.status === 'finished' && feedB?.status === 'finished') {
      const combined =
        next.mode === '2v2_alliance'
          ? // Interleave Team A (feedA) and Team B (feedB) onto Red+Yellow vs Blue+Green
            [feedA.advancing[0], feedB.advancing[0], feedA.advancing[1], feedB.advancing[1]].filter(
              Boolean,
            )
          : // Interleave top 2 from table A and table B
            [feedA.advancing[0], feedB.advancing[0], feedA.advancing[1], feedB.advancing[1]].filter(
              Boolean,
            )

      if (combined.length === 4) {
        const alloc = allocate()
        parentMatch.entrants = combined
        parentMatch.status = 'ready'
        parentMatch.roomCode = alloc.roomCode
        parentMatch.matchId = alloc.matchId
        newlySpawnedMatches.push(parentMatch)
      }
    }

    return {
      bracket: next,
      matchedSlot: node,
      newlySpawnedMatches,
      isTournamentComplete: false,
      finalTranscriptHash: null,
      winnersRoster: null,
    }
  }

  // Final completed — compute claimable winner slots aligned with PasaEscrow.sol zero-dust split
  const feeAmount = Math.floor((params.totalPrizeUsdc * params.platformFeeBps) / 10_000)
  const netPrize = Math.max(0, params.totalPrizeUsdc - feeAmount)
  let allocatedBeforeLast = 0

  const winnersRoster: WinnerSlotRecord[] = params.payoutBps.map((bps, slotIndex) => {
    const entrant = node.advancing[slotIndex] ?? node.entrants[slotIndex]
    let amountUsdc = 0
    if (slotIndex < params.payoutBps.length - 1) {
      amountUsdc = Math.floor((netPrize * bps) / 10_000)
      allocatedBeforeLast += amountUsdc
    } else {
      amountUsdc = Math.max(0, netPrize - allocatedBeforeLast)
    }
    return {
      slotIndex,
      userId: entrant?.userId ?? '',
      username: entrant?.username ?? `Winner ${slotIndex + 1}`,
      walletAddress: entrant?.walletAddress ?? '0x0000000000000000000000000000000000000000',
      placement: slotIndex + 1,
      amountUsdc,
    }
  })

  return {
    bracket: next,
    matchedSlot: node,
    newlySpawnedMatches,
    isTournamentComplete: true,
    finalTranscriptHash: params.transcriptHash,
    winnersRoster,
  }
}
