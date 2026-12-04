import {
  BOARD_SIZE,
  cloneBoard,
  getPieceAt,
  getThroneOwnerAt,
  isInBounds,
  positionsEqual,
} from './board'
import { arePlayersAllied, canCaptureTarget, getPieceTypeForDieFace } from './pieces'
import type {
  Board,
  CandidateMove,
  GameState,
  OfficerType,
  Piece,
  PlayerColor,
  Position,
  QueueType,
} from './types'

const ORTHOGONAL_DELTAS: readonly Position[] = [
  { row: 1, col: 0 },
  { row: -1, col: 0 },
  { row: 0, col: 1 },
  { row: 0, col: -1 },
]

const RAJA_DELTAS: readonly Position[] = [
  ...ORTHOGONAL_DELTAS,
  { row: 1, col: 1 },
  { row: 1, col: -1 },
  { row: -1, col: 1 },
  { row: -1, col: -1 },
]

const ASHVA_DELTAS: readonly Position[] = [
  { row: 2, col: 1 },
  { row: 2, col: -1 },
  { row: -2, col: 1 },
  { row: -2, col: -1 },
  { row: 1, col: 2 },
  { row: 1, col: -2 },
  { row: -1, col: 2 },
  { row: -1, col: -2 },
]

const NAUKA_DELTAS: readonly Position[] = [
  { row: 2, col: 2 },
  { row: 2, col: -2 },
  { row: -2, col: 2 },
  { row: -2, col: -2 },
]

export function getPadatiForwardDelta(originColor: PlayerColor): Position {
  switch (originColor) {
    case 'red':
      return { row: 1, col: 0 }
    case 'blue':
      return { row: 0, col: -1 }
    case 'yellow':
      return { row: -1, col: 0 }
    case 'green':
      return { row: 0, col: 1 }
  }
}

export function getPadatiCaptureDeltas(originColor: PlayerColor): Position[] {
  switch (originColor) {
    case 'red':
      return [
        { row: 1, col: 1 },
        { row: 1, col: -1 },
      ]
    case 'blue':
      return [
        { row: 1, col: -1 },
        { row: -1, col: -1 },
      ]
    case 'yellow':
      return [
        { row: -1, col: 1 },
        { row: -1, col: -1 },
      ]
    case 'green':
      return [
        { row: 1, col: 1 },
        { row: -1, col: 1 },
      ]
  }
}

export function shouldPadatiPromote(piece: Piece, to: Position): boolean {
  if (piece.type !== 'padati') return false
  // Conquered Pawn Vector Rule: promotion rank/file follows piece.color (origin army)
  switch (piece.color) {
    case 'red':
      return to.row === 7
    case 'blue':
      return to.col === 0
    case 'yellow':
      return to.row === 0
    case 'green':
      return to.col === 7
  }
}

/**
 * Symmetric Edge Mapping (RULES.md v2.2 Section 4.1):
 * 1st & 8th (0, 7) -> Nauka
 * 2nd & 7th (1, 6) -> Ashva
 * 3rd & 6th (2, 5) and 4th & 5th (3, 4) -> Gaja
 */
export function getPromotionTargetOfficer(
  originColor: PlayerColor,
  to: Position,
): OfficerType {
  const index = originColor === 'red' || originColor === 'yellow' ? to.col : to.row
  if (index === 0 || index === 7) return 'nauka'
  if (index === 1 || index === 6) return 'ashva'
  return 'gaja'
}

export function isOfficerAliveForOrigin(
  board: Board,
  originColor: PlayerColor,
  officer: OfficerType,
): boolean {
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const p = board[row][col]
      if (p && p.color === originColor && p.type === officer) {
        return true
      }
    }
  }
  return false
}

/**
 * Resolves any Dormant Padati pawns whose origin army's target officer slot has been freed.
 * Processes in FIFO order (earliest dormantSincePly first), preserving controlledBy.
 */
export function resolveDormantPromotions(board: Board): {
  board: Board
  promotedCount: number
} {
  const next = cloneBoard(board)
  const dormantList: Array<{ piece: Piece; row: number; col: number }> = []

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const p = next[row][col]
      if (p && p.type === 'padati' && p.isDormant && p.dormantTarget) {
        dormantList.push({ piece: p, row, col })
      }
    }
  }

  dormantList.sort(
    (a, b) =>
      (a.piece.dormantSincePly ?? Number.MAX_SAFE_INTEGER) -
      (b.piece.dormantSincePly ?? Number.MAX_SAFE_INTEGER),
  )

  let promotedCount = 0
  for (const entry of dormantList) {
    const target = entry.piece.dormantTarget!
    if (!isOfficerAliveForOrigin(next, entry.piece.color, target)) {
      next[entry.row][entry.col] = {
        id: entry.piece.id,
        type: target,
        color: entry.piece.color,
        controlledBy: entry.piece.controlledBy,
      }
      promotedCount += 1
    }
  }

  return { board: next, promotedCount }
}

/**
 * Vrihannauka ("Boat Triumph") — RULES.md v2.1 Section 5.1:
 * If a Nauka move completes any contiguous 2x2 block of 4 Nauka pieces,
 * all hostile Nauka pieces in that 2x2 are immediately captured (+2 pts each).
 */
export function checkVrihannauka(
  board: Board,
  movedPiece: Piece,
  movedTo: Position,
  queueType: QueueType,
): {
  board: Board
  capturedPieces: Piece[]
  pointsAwarded: number
} {
  if (movedPiece.type !== 'nauka') {
    return { board, capturedPieces: [], pointsAwarded: 0 }
  }

  const next = cloneBoard(board)
  const capturedCoords = new Map<string, Position>()

  const offsets = [-1, 0]
  for (const dr of offsets) {
    for (const dc of offsets) {
      const r0 = movedTo.row + dr
      const c0 = movedTo.col + dc
      if (r0 < 0 || r0 + 1 >= BOARD_SIZE || c0 < 0 || c0 + 1 >= BOARD_SIZE) {
        continue
      }

      const cells: Array<{ pos: Position; piece: Piece | null }> = [
        { pos: { row: r0, col: c0 }, piece: next[r0][c0] },
        { pos: { row: r0, col: c0 + 1 }, piece: next[r0][c0 + 1] },
        { pos: { row: r0 + 1, col: c0 }, piece: next[r0 + 1][c0] },
        { pos: { row: r0 + 1, col: c0 + 1 }, piece: next[r0 + 1][c0 + 1] },
      ]

      if (cells.every((cell) => cell.piece?.type === 'nauka')) {
        for (const cell of cells) {
          const occ = cell.piece!
          if (canCaptureTarget(movedPiece.controlledBy, occ.controlledBy, queueType)) {
            capturedCoords.set(`${cell.pos.row},${cell.pos.col}`, cell.pos)
          }
        }
      }
    }
  }

  const capturedPieces: Piece[] = []
  for (const pos of capturedCoords.values()) {
    const occ = next[pos.row][pos.col]
    if (occ) {
      capturedPieces.push(occ)
      next[pos.row][pos.col] = null
    }
  }

  return {
    board: next,
    capturedPieces,
    pointsAwarded: capturedPieces.length * 2,
  }
}

function getPseudoMovesForPiece(
  board: Board,
  piece: Piece,
  from: Position,
  queueType: QueueType,
): Position[] {
  const targets: Position[] = []

  switch (piece.type) {
    case 'raja': {
      for (const d of RAJA_DELTAS) {
        const to = { row: from.row + d.row, col: from.col + d.col }
        if (!isInBounds(to)) continue
        const occupant = getPieceAt(board, to)
        if (!occupant || canCaptureTarget(piece.controlledBy, occupant.controlledBy, queueType)) {
          targets.push(to)
        }
      }
      break
    }

    case 'gaja': {
      // Elephant: Orthogonal Rook slide; cannot jump
      for (const d of ORTHOGONAL_DELTAS) {
        let cur = { row: from.row + d.row, col: from.col + d.col }
        while (isInBounds(cur)) {
          const occupant = getPieceAt(board, cur)
          if (!occupant) {
            targets.push({ ...cur })
          } else {
            if (canCaptureTarget(piece.controlledBy, occupant.controlledBy, queueType)) {
              targets.push({ ...cur })
            }
            break
          }
          cur = { row: cur.row + d.row, col: cur.col + d.col }
        }
      }
      break
    }

    case 'nauka': {
      // Boat: Moves exactly 2 squares diagonally; can jump intermediate square
      for (const d of NAUKA_DELTAS) {
        const to = { row: from.row + d.row, col: from.col + d.col }
        if (!isInBounds(to)) continue
        const occupant = getPieceAt(board, to)
        if (!occupant || canCaptureTarget(piece.controlledBy, occupant.controlledBy, queueType)) {
          targets.push(to)
        }
      }
      break
    }

    case 'ashva': {
      for (const d of ASHVA_DELTAS) {
        const to = { row: from.row + d.row, col: from.col + d.col }
        if (!isInBounds(to)) continue
        const occupant = getPieceAt(board, to)
        if (!occupant || canCaptureTarget(piece.controlledBy, occupant.controlledBy, queueType)) {
          targets.push(to)
        }
      }
      break
    }

    case 'padati': {
      // Dormant Padati are immobile until their origin army officer slot opens
      if (piece.isDormant) break
      // Conquered Pawn Vector Rule: always uses piece.color for movement direction
      const fwd = getPadatiForwardDelta(piece.color)
      const fwdTo = { row: from.row + fwd.row, col: from.col + fwd.col }
      if (isInBounds(fwdTo) && !getPieceAt(board, fwdTo)) {
        targets.push(fwdTo)
      }
      for (const capDelta of getPadatiCaptureDeltas(piece.color)) {
        const capTo = { row: from.row + capDelta.row, col: from.col + capDelta.col }
        if (!isInBounds(capTo)) continue
        const occupant = getPieceAt(board, capTo)
        if (occupant && canCaptureTarget(piece.controlledBy, occupant.controlledBy, queueType)) {
          targets.push(capTo)
        }
      }
      break
    }
  }

  return targets
}

/**
 * Checks whether a square is attacked by any piece hostile to `defendingController`.
 * Used to forbid a Raja from stepping onto an attacked square.
 */
export function isSquareAttackedByHostile(
  board: Board,
  square: Position,
  defendingController: PlayerColor,
  queueType: QueueType,
): boolean {
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const attacker = board[row][col]
      if (!attacker || attacker.isDormant) continue
      if (arePlayersAllied(attacker.controlledBy, defendingController, queueType)) {
        continue
      }
      const from = { row, col }
      if (attacker.type === 'padati') {
        for (const capDelta of getPadatiCaptureDeltas(attacker.color)) {
          if (row + capDelta.row === square.row && col + capDelta.col === square.col) {
            return true
          }
        }
        continue
      }
      const pseudo = getPseudoMovesForPiece(board, attacker, from, queueType)
      if (pseudo.some((pos) => positionsEqual(pos, square))) {
        return true
      }
    }
  }
  return false
}

export function getLegalMovesForPiece(
  state: Pick<GameState, 'board' | 'players' | 'queueType' | 'ruleEngine' | 'sinhasanaClaims'>,
  from: Position,
  usedRajaOverride: boolean = false,
): CandidateMove[] {
  const piece = getPieceAt(state.board, from)
  if (!piece || piece.isDormant) return []

  const pseudoTargets = getPseudoMovesForPiece(state.board, piece, from, state.queueType)
  const legalMoves: CandidateMove[] = []

  for (const to of pseudoTargets) {
    if (piece.type === 'raja') {
      // Raja cannot enter a square attacked by a hostile piece
      if (isSquareAttackedByHostile(state.board, to, piece.controlledBy, state.queueType)) {
        continue
      }
    }

    const captured = getPieceAt(state.board, to)
    const isPromotion = shouldPadatiPromote(piece, to)

    let sinhasanaThroneOwner: PlayerColor | null = null
    if (piece.type === 'raja') {
      const owner = getThroneOwnerAt(to)
      if (
        owner &&
        owner !== piece.controlledBy &&
        state.players[owner].isEliminated &&
        !state.sinhasanaClaims[owner]
      ) {
        sinhasanaThroneOwner = owner
      }
    }

    legalMoves.push({
      piece,
      from,
      to,
      captured,
      isPromotion,
      usedRajaOverride,
      sinhasanaThroneOwner,
    })
  }

  return legalMoves
}

export function getLegalMovesForTurn(state: GameState): CandidateMove[] {
  if (state.phase !== 'playing') return []

  const player = state.currentTurn
  if (state.players[player].isEliminated) return []

  if (state.ruleEngine === 'classic_dice') {
    if (state.currentRoll === null) return []
    const rolledType = getPieceTypeForDieFace(state.currentRoll)
    const moves: CandidateMove[] = []

    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let col = 0; col < BOARD_SIZE; col += 1) {
        const piece = state.board[row][col]
        if (!piece || piece.controlledBy !== player || piece.isDormant) continue
        if (piece.type === rolledType) {
          moves.push(...getLegalMovesForPiece(state, { row, col }, false))
        } else if (piece.type === 'raja') {
          moves.push(...getLegalMovesForPiece(state, { row, col }, true))
        }
      }
    }
    return moves
  }

  // sabha_diceless: any non-dormant piece under current player's control
  const moves: CandidateMove[] = []
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const piece = state.board[row][col]
      if (!piece || piece.controlledBy !== player || piece.isDormant) continue
      moves.push(...getLegalMovesForPiece(state, { row, col }, false))
    }
  }
  return moves
}

export function getLegalMovesFromSquare(state: GameState, from: Position): CandidateMove[] {
  const piece = getPieceAt(state.board, from)
  if (!piece || piece.controlledBy !== state.currentTurn || state.phase !== 'playing' || piece.isDormant) {
    return []
  }
  if (state.ruleEngine === 'classic_dice') {
    if (state.currentRoll === null) return []
    const rolledType = getPieceTypeForDieFace(state.currentRoll)
    if (piece.type !== rolledType && piece.type !== 'raja') {
      return []
    }
    return getLegalMovesForPiece(state, from, piece.type === 'raja')
  }
  return getLegalMovesForPiece(state, from, false)
}

/**
 * Forced Pass Rule (Anti-Stall):
 * Voluntary passing is illegal. Pass Turn is allowed ONLY in classic_dice mode
 * after a die roll when zero legal moves exist (including Raja override).
 */
export function canPassTurn(state: GameState): boolean {
  if (state.phase !== 'playing') return false
  if (state.ruleEngine !== 'classic_dice') return false
  if (state.currentRoll === null) return false
  return getLegalMovesForTurn(state).length === 0
}
