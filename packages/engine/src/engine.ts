import {
  PLAYER_TEAMS,
  TEAMMATE_OF,
  TURN_ORDER,
  cloneBoard,
  createInitialBoard,
  getPieceAt,
  positionsEqual,
  setPieceAt,
} from './board'
import {
  canPassTurn,
  checkVrihannauka,
  getLegalMovesForTurn,
  getLegalMovesFromSquare,
  getPromotionTargetOfficer,
  isOfficerAliveForOrigin,
  resolveDormantPromotions,
  shouldPadatiPromote,
} from './moves'
import { getCapturePoints, rollCryptographicPashaka } from './pieces'
import {
  clonePlayers,
  finalizeFfaPlacements,
  finalizeTeamVictoryPlacements,
  rankPlayersByPointsAndSurvival,
} from './scoring'
import { computeTranscriptHash, formatCanonicalNotation } from './transcript'
import type {
  CandidateMove,
  DieFace,
  GameState,
  MoveRecord,
  Piece,
  PieceType,
  PlayerColor,
  PlayerState,
  Position,
  QueueType,
  RuleEngine,
  TeamId,
  TimeControlConfig,
} from './types'

export const DEFAULT_FISCHER_TIME_CONTROL: TimeControlConfig = {
  type: 'fischer_5_3',
  initialMs: 5 * 60 * 1000,
  incrementMs: 3 * 1000,
}

export const BLITZ_30S_TIME_CONTROL: TimeControlConfig = {
  type: 'blitz_30s',
  initialMs: 30 * 1000,
  incrementMs: 0,
  perMoveMs: 30 * 1000,
}

export function createInitialGameState(params: {
  matchId: string
  ruleEngine: RuleEngine
  queueType: QueueType
  isRanked?: boolean
  timeControl?: TimeControlConfig
}): GameState {
  const timeControl = params.timeControl ?? DEFAULT_FISCHER_TIME_CONTROL
  const players = {} as Record<PlayerColor, PlayerState>

  for (const color of TURN_ORDER) {
    players[color] = {
      color,
      team: PLAYER_TEAMS[color],
      isEliminated: false,
      points: 0,
      rajasCaptured: 0,
      placement: null,
      eliminatedAtPly: null,
      remainingMs: timeControl.initialMs,
      consecutiveTimeouts: 0,
      forfeited: false,
    }
  }

  return {
    matchId: params.matchId,
    ruleEngine: params.ruleEngine,
    queueType: params.queueType,
    isRanked: params.isRanked ?? params.queueType !== 'custom',
    timeControl,
    board: createInitialBoard(),
    players,
    turnOrder: [...TURN_ORDER],
    currentTurn: 'red',
    currentRoll: null,
    ply: 0,
    consecutivePasses: 0,
    pliesSinceCaptureOrPawn: 0,
    sinhasanaClaims: {},
    moves: [],
    phase: 'playing',
    terminationReason: null,
    winningTeam: null,
    winnerSeat: null,
    transcriptHash: null,
  }
}

function transferAllControlledPieces(
  board: GameState['board'],
  fromController: PlayerColor,
  toController: PlayerColor,
): GameState['board'] {
  const next = cloneBoard(board)
  for (let row = 0; row < next.length; row += 1) {
    for (let col = 0; col < next[row].length; col += 1) {
      const p = next[row][col]
      if (p && p.controlledBy === fromController) {
        next[row][col] = { ...p, controlledBy: toController }
      }
    }
  }
  return next
}

function clearControlledPieces(
  board: GameState['board'],
  controller: PlayerColor,
): GameState['board'] {
  const next = cloneBoard(board)
  for (let row = 0; row < next.length; row += 1) {
    for (let col = 0; col < next[row].length; col += 1) {
      const p = next[row][col]
      if (p && p.controlledBy === controller) {
        next[row][col] = null
      }
    }
  }
  return next
}

function getNextTurn(turnOrder: PlayerColor[], current: PlayerColor): PlayerColor {
  if (turnOrder.length === 0) return current
  const idx = turnOrder.indexOf(current)
  if (idx === -1) return turnOrder[0]
  return turnOrder[(idx + 1) % turnOrder.length]
}

function finalizeMatch(
  state: GameState,
  reason: NonNullable<GameState['terminationReason']>,
  winningTeam: TeamId | null = null,
): GameState {
  let nextPlayers = clonePlayers(state.players)
  let winnerSeat: PlayerColor | null = null

  if (state.queueType === '2v2_alliance') {
    const resolvedTeam: TeamId =
      winningTeam ??
      (nextPlayers.red.points + nextPlayers.yellow.points >=
      nextPlayers.blue.points + nextPlayers.green.points
        ? 'red_yellow'
        : 'blue_green')
    nextPlayers = finalizeTeamVictoryPlacements(nextPlayers, resolvedTeam)
    winnerSeat = resolvedTeam === 'red_yellow' ? 'red' : 'blue'
    winningTeam = resolvedTeam
  } else {
    nextPlayers = finalizeFfaPlacements(nextPlayers)
    const ranked = rankPlayersByPointsAndSurvival(nextPlayers)
    winnerSeat = ranked[0] ?? null
  }

  const finished: GameState = {
    ...state,
    players: nextPlayers,
    currentRoll: null,
    phase: 'finished',
    terminationReason: reason,
    winningTeam,
    winnerSeat,
  }
  return {
    ...finished,
    transcriptHash: computeTranscriptHash(finished),
  }
}

function handleSeatElimination(params: {
  state: GameState
  eliminatedSeat: PlayerColor
  captorSeat: PlayerColor | null
  reasonOnFinish: NonNullable<GameState['terminationReason']>
}): GameState {
  const { state, eliminatedSeat, captorSeat, reasonOnFinish } = params
  if (state.players[eliminatedSeat].isEliminated) return state

  const nextPlayers = clonePlayers(state.players)
  nextPlayers[eliminatedSeat] = {
    ...nextPlayers[eliminatedSeat],
    isEliminated: true,
    eliminatedAtPly: state.ply,
  }

  let nextBoard = state.board
  const nextTurnOrder = state.turnOrder.filter((c) => c !== eliminatedSeat)

  if (state.queueType === '2v2_alliance') {
    const teammate = TEAMMATE_OF[eliminatedSeat]
    const teammateAlive = !nextPlayers[teammate].isEliminated
    if (teammateAlive) {
      // RULES.md v2.1 Section 6: 2v2 Alliance transfers remaining pieces to surviving teammate
      nextBoard = transferAllControlledPieces(nextBoard, eliminatedSeat, teammate)
    } else {
      // Both enemy Rajas eliminated -> immediate Team Victory!
      const winningTeam: TeamId =
        nextPlayers[eliminatedSeat].team === 'red_yellow' ? 'blue_green' : 'red_yellow'
      return finalizeMatch(
        {
          ...state,
          board: clearControlledPieces(nextBoard, eliminatedSeat),
          players: nextPlayers,
          turnOrder: nextTurnOrder,
        },
        'team_victory',
        winningTeam,
      )
    }
  } else {
    // 4P FFA: transfer remaining pieces to captor (if captured), or remove if clock/disconnect forfeit
    if (captorSeat && !nextPlayers[captorSeat].isEliminated) {
      nextBoard = transferAllControlledPieces(nextBoard, eliminatedSeat, captorSeat)
    } else {
      nextBoard = resolveDormantPromotions(
        clearControlledPieces(nextBoard, eliminatedSeat),
      ).board
    }
    if (nextTurnOrder.length <= 1) {
      return finalizeMatch(
        {
          ...state,
          board: nextBoard,
          players: nextPlayers,
          turnOrder: nextTurnOrder,
        },
        reasonOnFinish,
      )
    }
  }

  return {
    ...state,
    board: nextBoard,
    players: nextPlayers,
    turnOrder: nextTurnOrder,
  }
}

export function applyDieRoll(
  state: GameState,
  seat: PlayerColor,
  forcedRoll?: DieFace,
): GameState {
  if (state.phase !== 'playing') {
    throw new Error('Match is already finished.')
  }
  if (state.ruleEngine !== 'classic_dice') {
    throw new Error('Die roll is only valid in classic_dice mode.')
  }
  if (state.currentTurn !== seat) {
    throw new Error(`Not ${seat}'s turn.`)
  }
  if (state.currentRoll !== null) {
    throw new Error('Die has already been rolled for this turn.')
  }

  const roll = forcedRoll ?? rollCryptographicPashaka()
  return {
    ...state,
    currentRoll: roll,
  }
}

export function applyMove(
  state: GameState,
  seat: PlayerColor,
  from: Position,
  to: Position,
  options?: {
    promotionPiece?: PieceType
    actionType?: 'move' | 'timeout_random'
    elapsedMs?: number
  },
): GameState {
  if (state.phase !== 'playing') {
    throw new Error('Match is already finished.')
  }
  if (state.currentTurn !== seat) {
    throw new Error(`Not ${seat}'s turn.`)
  }
  if (state.ruleEngine === 'classic_dice' && state.currentRoll === null) {
    throw new Error('Must roll Pashaka stick before moving in classic_dice mode.')
  }

  const legalFromSquare = getLegalMovesFromSquare(state, from)
  const chosen: CandidateMove | undefined = legalFromSquare.find((m) =>
    positionsEqual(m.to, to),
  )
  if (!chosen) {
    throw new Error('Illegal move.')
  }

  const nextPly = state.ply + 1
  const movingPiece = getPieceAt(state.board, from)!
  const captured = getPieceAt(state.board, to)

  // Move piece & handle authentic v2.1 file-based piece-pool promotion
  let nextBoard = setPieceAt(state.board, from, null)
  nextBoard = setPieceAt(nextBoard, to, null)

  let promotedTo: PieceType | null = null
  let becameDormant = false
  let placedPiece: Piece = { ...movingPiece }

  if (shouldPadatiPromote(movingPiece, to)) {
    const targetOfficer = getPromotionTargetOfficer(movingPiece.color, to)
    if (!isOfficerAliveForOrigin(nextBoard, movingPiece.color, targetOfficer)) {
      promotedTo = targetOfficer
      placedPiece = {
        id: movingPiece.id,
        type: targetOfficer,
        color: movingPiece.color,
        controlledBy: movingPiece.controlledBy,
      }
    } else {
      becameDormant = true
      placedPiece = {
        ...movingPiece,
        isDormant: true,
        dormantSincePly: nextPly,
        dormantTarget: targetOfficer,
      }
    }
  }

  nextBoard = setPieceAt(nextBoard, to, placedPiece)

  // Vrihannauka ("Boat Triumph"): 2x2 formation of 4 Nauka captures hostile Boats (+2 pts each)
  const vrih = checkVrihannauka(nextBoard, placedPiece, to, state.queueType)
  nextBoard = vrih.board

  // Instant Auto-Promotion of earliest Dormant Padati if an origin officer slot opened
  let autoPromotedCount = 0
  if (captured !== null || vrih.capturedPieces.length > 0) {
    const dormantRes = resolveDormantPromotions(nextBoard)
    nextBoard = dormantRes.board
    autoPromotedCount = dormantRes.promotedCount
  }

  // Clock update
  const nextPlayers = clonePlayers(state.players)
  const elapsedMs = Math.max(0, options?.elapsedMs ?? 0)
  if (state.timeControl.type === 'fischer_5_3') {
    nextPlayers[seat].remainingMs = Math.max(
      0,
      nextPlayers[seat].remainingMs - elapsedMs + state.timeControl.incrementMs,
    )
  } else if (state.timeControl.type === 'blitz_30s') {
    nextPlayers[seat].remainingMs = state.timeControl.perMoveMs ?? 30_000
  }
  if (options?.actionType !== 'timeout_random') {
    nextPlayers[seat].consecutiveTimeouts = 0
  }

  // Points: capture + Vrihannauka (+2/boat) + Sinhasana (+3) + Chaturaji 3-Raja Sweep (+10)
  let pointsAwarded = 0
  if (captured) {
    pointsAwarded += getCapturePoints(captured.type)
  }
  pointsAwarded += vrih.pointsAwarded

  const nextSinhasanaClaims = { ...state.sinhasanaClaims }
  const sinhasanaBonusPts = chosen.sinhasanaThroneOwner ? 3 : 0
  if (chosen.sinhasanaThroneOwner) {
    pointsAwarded += sinhasanaBonusPts
    nextSinhasanaClaims[chosen.sinhasanaThroneOwner] = seat
  }

  let isChaturajiSweep = false
  if (captured && captured.type === 'raja') {
    nextPlayers[seat].rajasCaptured += 1
    if (state.queueType === '4p_rapid' && nextPlayers[seat].rajasCaptured >= 3) {
      isChaturajiSweep = true
      pointsAwarded += 10
    }
  }
  nextPlayers[seat].points += pointsAwarded

  const notation = formatCanonicalNotation({
    seat,
    actionType: options?.actionType ?? 'move',
    pieceType: movingPiece.type,
    from,
    to,
    capturedPieceType: captured?.type ?? null,
    capturedOriginColor: captured?.color ?? null,
    promotedTo,
    becameDormant,
    sinhasanaBonusPts,
    vrihannaukaCaptures: vrih.capturedPieces.length,
    isChaturajiSweep,
    usedRajaOverride: chosen.usedRajaOverride,
  })

  const record: MoveRecord = {
    ply: nextPly,
    seat,
    actionType: options?.actionType ?? 'move',
    dieRoll: state.currentRoll,
    usedRajaOverride: chosen.usedRajaOverride,
    notation,
    from,
    to,
    pieceId: movingPiece.id,
    pieceType: movingPiece.type,
    pieceOriginColor: movingPiece.color,
    capturedPieceType: captured?.type ?? null,
    capturedOriginColor: captured?.color ?? null,
    promotedTo,
    sinhasanaBonusPts,
    vrihannaukaCaptures: vrih.capturedPieces.length,
    autoPromotedCount,
    pointsAwarded,
    timeRemainingMs: nextPlayers[seat].remainingMs,
  }

  const nextPliesSinceCaptureOrPawn =
    captured || vrih.capturedPieces.length > 0 || movingPiece.type === 'padati'
      ? 0
      : state.pliesSinceCaptureOrPawn + 1

  let nextState: GameState = {
    ...state,
    board: nextBoard,
    players: nextPlayers,
    ply: nextPly,
    currentRoll: null,
    consecutivePasses: 0,
    pliesSinceCaptureOrPawn: nextPliesSinceCaptureOrPawn,
    sinhasanaClaims: nextSinhasanaClaims,
    moves: [...state.moves, record],
  }

  // Check Raja elimination & Chaturaji 3-Raja Sweep
  if (captured && captured.type === 'raja') {
    nextState = handleSeatElimination({
      state: nextState,
      eliminatedSeat: captured.controlledBy,
      captorSeat: seat,
      reasonOnFinish: isChaturajiSweep ? 'chaturaji_sweep' : 'last_raja_standing',
    })
    if (nextState.phase === 'finished') {
      return nextState
    }
    if (isChaturajiSweep) {
      return finalizeMatch(nextState, 'chaturaji_sweep')
    }
  }

  // 40-Ply Stagnation Rule
  if (nextState.pliesSinceCaptureOrPawn >= 40) {
    return finalizeMatch(nextState, 'stagnation_40_ply')
  }

  return {
    ...nextState,
    currentTurn: getNextTurn(nextState.turnOrder, seat),
  }
}

export function applyPassTurn(
  state: GameState,
  seat: PlayerColor,
  elapsedMs: number = 0,
): GameState {
  if (state.phase !== 'playing') {
    throw new Error('Match is already finished.')
  }
  if (state.currentTurn !== seat) {
    throw new Error(`Not ${seat}'s turn.`)
  }
  if (!canPassTurn(state)) {
    throw new Error('Pass Turn is illegal when legal moves exist.')
  }

  const nextPlayers = clonePlayers(state.players)
  if (state.timeControl.type === 'fischer_5_3') {
    nextPlayers[seat].remainingMs = Math.max(
      0,
      nextPlayers[seat].remainingMs - elapsedMs + state.timeControl.incrementMs,
    )
  }

  const nextPly = state.ply + 1
  const nextConsecutivePasses = state.consecutivePasses + 1
  const record: MoveRecord = {
    ply: nextPly,
    seat,
    actionType: 'pass',
    dieRoll: state.currentRoll,
    usedRajaOverride: false,
    notation: formatCanonicalNotation({
      seat,
      actionType: 'pass',
      pieceType: null,
      from: null,
      to: null,
      capturedPieceType: null,
      capturedOriginColor: null,
      promotedTo: null,
      sinhasanaBonusPts: 0,
      usedRajaOverride: false,
    }),
    from: null,
    to: null,
    pieceId: null,
    pieceType: null,
    pieceOriginColor: null,
    capturedPieceType: null,
    capturedOriginColor: null,
    promotedTo: null,
    sinhasanaBonusPts: 0,
    pointsAwarded: 0,
    timeRemainingMs: nextPlayers[seat].remainingMs,
  }

  const nextState: GameState = {
    ...state,
    players: nextPlayers,
    ply: nextPly,
    currentRoll: null,
    consecutivePasses: nextConsecutivePasses,
    pliesSinceCaptureOrPawn: state.pliesSinceCaptureOrPawn + 1,
    moves: [...state.moves, record],
  }

  if (nextConsecutivePasses >= nextState.turnOrder.length) {
    return finalizeMatch(nextState, 'full_cycle_pass')
  }

  if (nextState.pliesSinceCaptureOrPawn >= 40) {
    return finalizeMatch(nextState, 'stagnation_40_ply')
  }

  return {
    ...nextState,
    currentTurn: getNextTurn(nextState.turnOrder, seat),
  }
}

export function applyTurnTimeout(state: GameState, seat: PlayerColor): GameState {
  if (state.phase !== 'playing' || state.currentTurn !== seat) {
    return state
  }

  if (state.timeControl.type === 'fischer_5_3') {
    const flaggedPlayers = clonePlayers(state.players)
    flaggedPlayers[seat].remainingMs = 0
    flaggedPlayers[seat].forfeited = true

    const eliminated = handleSeatElimination({
      state: { ...state, players: flaggedPlayers },
      eliminatedSeat: seat,
      captorSeat: null,
      reasonOnFinish: 'clock_flag',
    })
    if (eliminated.phase === 'finished') {
      return eliminated
    }
    return {
      ...eliminated,
      currentRoll: null,
      currentTurn: getNextTurn(state.turnOrder, seat),
    }
  }

  // blitz_30s: 2 consecutive timeouts forfeit the seat; otherwise execute a random legal move
  const nextTimeoutCount = state.players[seat].consecutiveTimeouts + 1
  if (nextTimeoutCount >= 2) {
    const forfeiting = clonePlayers(state.players)
    forfeiting[seat].consecutiveTimeouts = nextTimeoutCount
    forfeiting[seat].forfeited = true
    const eliminated = handleSeatElimination({
      state: { ...state, players: forfeiting },
      eliminatedSeat: seat,
      captorSeat: null,
      reasonOnFinish: 'timeout_forfeit',
    })
    if (eliminated.phase === 'finished') {
      return eliminated
    }
    return {
      ...eliminated,
      currentRoll: null,
      currentTurn: getNextTurn(state.turnOrder, seat),
    }
  }

  let workingState = {
    ...state,
    players: clonePlayers(state.players),
  }
  workingState.players[seat].consecutiveTimeouts = nextTimeoutCount

  if (workingState.ruleEngine === 'classic_dice' && workingState.currentRoll === null) {
    workingState = applyDieRoll(workingState, seat)
  }

  const legalMoves = getLegalMovesForTurn(workingState)
  if (legalMoves.length === 0 && canPassTurn(workingState)) {
    return applyPassTurn(workingState, seat, 0)
  }

  if (legalMoves.length > 0) {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    const chosen = legalMoves[buf[0] % legalMoves.length]
    return applyMove(workingState, seat, chosen.from, chosen.to, {
      actionType: 'timeout_random',
      elapsedMs: 0,
    })
  }

  // Fallback if diceless with 0 moves
  return handleSeatElimination({
    state: workingState,
    eliminatedSeat: seat,
    captorSeat: null,
    reasonOnFinish: 'timeout_forfeit',
  })
}

export function applyDisconnectForfeit(state: GameState, seat: PlayerColor): GameState {
  if (state.phase !== 'playing' || state.players[seat].isEliminated) {
    return state
  }
  const players = clonePlayers(state.players)
  players[seat].forfeited = true

  const eliminated = handleSeatElimination({
    state: { ...state, players },
    eliminatedSeat: seat,
    captorSeat: null,
    reasonOnFinish: 'disconnect_forfeit',
  })
  if (eliminated.phase === 'finished') {
    return eliminated
  }
  if (state.currentTurn === seat) {
    return {
      ...eliminated,
      currentRoll: null,
      currentTurn: getNextTurn(state.turnOrder, seat),
    }
  }
  return eliminated
}
