import { BOARD_SIZE, TURN_ORDER, type PlayerColor, type Position } from '@pasa/engine'

export type RotationSteps = 0 | 1 | 2 | 3

export interface DisplayCoords {
  displayRow: number // 0 (top) .. 7 (bottom)
  displayCol: number // 0 (left) .. 7 (right)
}

export interface CornerSeatMapping {
  topLeft: PlayerColor
  topRight: PlayerColor
  bottomLeft: PlayerColor
  bottomRight: PlayerColor
}

/**
 * Returns clockwise 90-degree screen-space rotation steps so the seated player's
 * starting corner rests at the Bottom-Left quadrant (displayRow 4..7, displayCol 0..3).
 */
export function getRotationStepsForSeat(
  seat: PlayerColor | null | undefined,
  autoRotate: boolean,
): RotationSteps {
  if (!autoRotate || !seat) return 0
  if (seat === 'blue') return 1
  if (seat === 'yellow') return 2
  if (seat === 'green') return 3
  return 0
}

/**
 * Maps canonical board position (row 0=rank 1 bottom .. 7=rank 8 top, col 0='a' .. 7='h')
 * into 0-indexed screen grid coordinates under clockwise 90-deg rotations.
 */
export function toDisplayCoords(pos: Position, rotationSteps: RotationSteps): DisplayCoords {
  const r0 = BOARD_SIZE - 1 - pos.row
  const c0 = pos.col

  if (rotationSteps === 1) {
    return { displayRow: c0, displayCol: BOARD_SIZE - 1 - r0 }
  }
  if (rotationSteps === 2) {
    return { displayRow: BOARD_SIZE - 1 - r0, displayCol: BOARD_SIZE - 1 - c0 }
  }
  if (rotationSteps === 3) {
    return { displayRow: BOARD_SIZE - 1 - c0, displayCol: r0 }
  }
  return { displayRow: r0, displayCol: c0 }
}

/**
 * Inverse mapping from screen grid coordinates back to canonical board coordinates.
 */
export function fromDisplayCoords(
  displayRow: number,
  displayCol: number,
  rotationSteps: RotationSteps,
): Position {
  let r0 = displayRow
  let c0 = displayCol

  if (rotationSteps === 1) {
    r0 = BOARD_SIZE - 1 - displayCol
    c0 = displayRow
  } else if (rotationSteps === 2) {
    r0 = BOARD_SIZE - 1 - displayRow
    c0 = BOARD_SIZE - 1 - displayCol
  } else if (rotationSteps === 3) {
    r0 = displayCol
    c0 = BOARD_SIZE - 1 - displayRow
  }

  return {
    row: BOARD_SIZE - 1 - r0,
    col: c0,
  }
}

/**
 * Rotates a canonical Padati pawn angle (0=Up, 90=Right, 180=Down, 270=Left)
 * to match the visual direction on the rotated board.
 */
export function rotatePawnAngleDeg(baseAngleDeg: number, rotationSteps: RotationSteps): number {
  return (baseAngleDeg + rotationSteps * 90) % 360
}

/**
 * Computes which seat physically occupies each outer corner of the displayed board.
 */
export function getCornerSeatMapping(rotationSteps: RotationSteps): CornerSeatMapping {
  return {
    bottomLeft: TURN_ORDER[rotationSteps % 4],
    bottomRight: TURN_ORDER[(rotationSteps + 1) % 4],
    topRight: TURN_ORDER[(rotationSteps + 2) % 4],
    topLeft: TURN_ORDER[(rotationSteps + 3) % 4],
  }
}

/**
 * Converts pointer coordinates inside the playable 8x8 grid stage (0..boardSize)
 * back to canonical board coordinates for the active rotationSteps.
 */
export function pointerToBoardCoords(
  localX: number,
  localY: number,
  boardSize: number,
  rotationSteps: RotationSteps,
): Position | null {
  if (boardSize <= 0 || localX < 0 || localY < 0 || localX >= boardSize || localY >= boardSize) {
    return null
  }
  const sq = boardSize / BOARD_SIZE
  const displayCol = Math.min(BOARD_SIZE - 1, Math.max(0, Math.floor(localX / sq)))
  const displayRow = Math.min(BOARD_SIZE - 1, Math.max(0, Math.floor(localY / sq)))
  return fromDisplayCoords(displayRow, displayCol, rotationSteps)
}

