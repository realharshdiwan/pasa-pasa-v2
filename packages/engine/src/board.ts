import type { Board, Piece, PlayerColor, Position, TeamId } from './types'

export const BOARD_SIZE = 8
export const TURN_ORDER: readonly PlayerColor[] = ['red', 'blue', 'yellow', 'green']

export const PLAYER_TEAMS: Record<PlayerColor, TeamId> = {
  red: 'red_yellow',
  yellow: 'red_yellow',
  blue: 'blue_green',
  green: 'blue_green',
}

export const TEAMMATE_OF: Record<PlayerColor, PlayerColor> = {
  red: 'yellow',
  yellow: 'red',
  blue: 'green',
  green: 'blue',
}

// Sinhasana (Throne) starting squares for each Raja
export const THRONE_SQUARES: Record<PlayerColor, Position> = {
  red: { row: 0, col: 3 }, // d1
  blue: { row: 3, col: 7 }, // h4
  yellow: { row: 7, col: 4 }, // e8
  green: { row: 4, col: 0 }, // a5
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

export function toSquareName(pos: Position): string {
  return `${FILES[pos.col]}${pos.row + 1}`
}

export function parseSquareName(sq: string): Position {
  if (!/^[a-h][1-8]$/.test(sq)) {
    throw new Error(`Invalid square name: ${sq}`)
  }
  const col = FILES.indexOf(sq[0] as (typeof FILES)[number])
  const row = Number(sq[1]) - 1
  return { row, col }
}

export function isInBounds(pos: Position): boolean {
  return pos.row >= 0 && pos.row < BOARD_SIZE && pos.col >= 0 && pos.col < BOARD_SIZE
}

export function positionsEqual(a: Position | null | undefined, b: Position | null | undefined): boolean {
  if (!a || !b) return false
  return a.row === b.row && a.col === b.col
}

export function createEmptyBoard(): Board {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  )
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)))
}

export function getPieceAt(board: Board, pos: Position): Piece | null {
  if (!isInBounds(pos)) return null
  return board[pos.row][pos.col]
}

export function setPieceAt(board: Board, pos: Position, piece: Piece | null): Board {
  const next = cloneBoard(board)
  next[pos.row][pos.col] = piece ? { ...piece } : null
  return next
}

export function getThroneOwnerAt(pos: Position): PlayerColor | null {
  for (const color of TURN_ORDER) {
    if (positionsEqual(THRONE_SQUARES[color], pos)) {
      return color
    }
  }
  return null
}

/**
 * Creates the authoritative RULES.md v2.2 (Tithitattva) 8x8 initial setup:
 * Red:    a1=Nauka, b1=Ashva, c1=Gaja, d1=Raja | Pawns: a2..d2
 * Blue:   h1=Nauka, h2=Ashva, h3=Gaja, h4=Raja | Pawns: g1..g4
 * Yellow: h8=Nauka, g8=Ashva, f8=Gaja, e8=Raja | Pawns: h7..e7
 * Green:  a8=Nauka, a7=Ashva, a6=Gaja, a5=Raja | Pawns: b8..b5
 */
export function createInitialBoard(): Board {
  const board = createEmptyBoard()

  const place = (
    sq: string,
    id: string,
    type: Piece['type'],
    color: PlayerColor,
  ) => {
    const { row, col } = parseSquareName(sq)
    board[row][col] = { id, type, color, controlledBy: color }
  }

  // Red (bottom-left)
  place('a1', 'red-nauka', 'nauka', 'red')
  place('b1', 'red-ashva', 'ashva', 'red')
  place('c1', 'red-gaja', 'gaja', 'red')
  place('d1', 'red-raja', 'raja', 'red')
  place('a2', 'red-padati-1', 'padati', 'red')
  place('b2', 'red-padati-2', 'padati', 'red')
  place('c2', 'red-padati-3', 'padati', 'red')
  place('d2', 'red-padati-4', 'padati', 'red')

  // Blue (bottom-right)
  place('h1', 'blue-nauka', 'nauka', 'blue')
  place('h2', 'blue-ashva', 'ashva', 'blue')
  place('h3', 'blue-gaja', 'gaja', 'blue')
  place('h4', 'blue-raja', 'raja', 'blue')
  place('g1', 'blue-padati-1', 'padati', 'blue')
  place('g2', 'blue-padati-2', 'padati', 'blue')
  place('g3', 'blue-padati-3', 'padati', 'blue')
  place('g4', 'blue-padati-4', 'padati', 'blue')

  // Yellow (top-right)
  place('h8', 'yellow-nauka', 'nauka', 'yellow')
  place('g8', 'yellow-ashva', 'ashva', 'yellow')
  place('f8', 'yellow-gaja', 'gaja', 'yellow')
  place('e8', 'yellow-raja', 'raja', 'yellow')
  place('h7', 'yellow-padati-1', 'padati', 'yellow')
  place('g7', 'yellow-padati-2', 'padati', 'yellow')
  place('f7', 'yellow-padati-3', 'padati', 'yellow')
  place('e7', 'yellow-padati-4', 'padati', 'yellow')

  // Green (top-left)
  place('a8', 'green-nauka', 'nauka', 'green')
  place('a7', 'green-ashva', 'ashva', 'green')
  place('a6', 'green-gaja', 'gaja', 'green')
  place('a5', 'green-raja', 'raja', 'green')
  place('b8', 'green-padati-1', 'padati', 'green')
  place('b7', 'green-padati-2', 'padati', 'green')
  place('b6', 'green-padati-3', 'padati', 'green')
  place('b5', 'green-padati-4', 'padati', 'green')

  return board
}
