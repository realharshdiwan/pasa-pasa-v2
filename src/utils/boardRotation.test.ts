import { describe, expect, it } from 'vitest'
import {
  fromDisplayCoords,
  getCornerSeatMapping,
  getRotationStepsForSeat,
  pointerToBoardCoords,
  rotatePawnAngleDeg,
  toDisplayCoords,
} from './boardRotation'

describe('boardRotation pure orientation math', () => {
  it('places every seat starting corner at bottom-left (dRow=7, dCol=0) when auto-rotated', () => {
    // Red corner a1 (row 0, col 0)
    expect(toDisplayCoords({ row: 0, col: 0 }, getRotationStepsForSeat('red', true))).toEqual({
      displayRow: 7,
      displayCol: 0,
    })
    // Blue corner h1 (row 0, col 7)
    expect(toDisplayCoords({ row: 0, col: 7 }, getRotationStepsForSeat('blue', true))).toEqual({
      displayRow: 7,
      displayCol: 0,
    })
    // Yellow corner h8 (row 7, col 7)
    expect(toDisplayCoords({ row: 7, col: 7 }, getRotationStepsForSeat('yellow', true))).toEqual({
      displayRow: 7,
      displayCol: 0,
    })
    // Green corner a8 (row 7, col 0)
    expect(toDisplayCoords({ row: 7, col: 0 }, getRotationStepsForSeat('green', true))).toEqual({
      displayRow: 7,
      displayCol: 0,
    })
  })

  it('places every seat Raja at bottom-left 4th file (dRow=7, dCol=3)', () => {
    expect(toDisplayCoords({ row: 0, col: 3 }, getRotationStepsForSeat('red', true))).toEqual({
      displayRow: 7,
      displayCol: 3,
    })
    expect(toDisplayCoords({ row: 3, col: 7 }, getRotationStepsForSeat('blue', true))).toEqual({
      displayRow: 7,
      displayCol: 3,
    })
    expect(toDisplayCoords({ row: 7, col: 4 }, getRotationStepsForSeat('yellow', true))).toEqual({
      displayRow: 7,
      displayCol: 3,
    })
    expect(toDisplayCoords({ row: 4, col: 0 }, getRotationStepsForSeat('green', true))).toEqual({
      displayRow: 7,
      displayCol: 3,
    })
  })

  it('inverts display coordinates symmetrically across all 64 squares for every rotation', () => {
    for (const rot of [0, 1, 2, 3] as const) {
      for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
          const disp = toDisplayCoords({ row, col }, rot)
          expect(disp.displayRow).toBeGreaterThanOrEqual(0)
          expect(disp.displayRow).toBeLessThanOrEqual(7)
          expect(disp.displayCol).toBeGreaterThanOrEqual(0)
          expect(disp.displayCol).toBeLessThanOrEqual(7)
          expect(fromDisplayCoords(disp.displayRow, disp.displayCol, rot)).toEqual({ row, col })
        }
      }
    }
  })

  it('completes pixel-to-square pointer round-trips for all 64 squares across all 4 rotations', () => {
    const boardSize = 512
    const sq = boardSize / 8
    for (const rot of [0, 1, 2, 3] as const) {
      for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
          const disp = toDisplayCoords({ row, col }, rot)
          const centerX = disp.displayCol * sq + sq / 2
          const centerY = disp.displayRow * sq + sq / 2
          expect(pointerToBoardCoords(centerX, centerY, boardSize, rot)).toEqual({ row, col })
          // Edge inset near top-left & bottom-right of square
          expect(pointerToBoardCoords(disp.displayCol * sq + 2, disp.displayRow * sq + 2, boardSize, rot)).toEqual({
            row,
            col,
          })
        }
      }
      expect(pointerToBoardCoords(-1, 10, boardSize, rot)).toBeNull()
      expect(pointerToBoardCoords(boardSize, 10, boardSize, rot)).toBeNull()
    }
  })

  it('aligns pawn march angles and outer corner seat plaques cleanly per rotation', () => {
    // Blue pawns (270° West) point upward (0°) when Blue rotates to bottom-left (rot=1)
    expect(rotatePawnAngleDeg(270, 1)).toBe(0)
    // Yellow pawns (180° South) point upward (0°) when Yellow rotates to bottom-left (rot=2)
    expect(rotatePawnAngleDeg(180, 2)).toBe(0)
    // Green pawns (90° East) point upward (0°) when Green rotates to bottom-left (rot=3)
    expect(rotatePawnAngleDeg(90, 3)).toBe(0)

    expect(getCornerSeatMapping(0)).toEqual({
      bottomLeft: 'red',
      bottomRight: 'blue',
      topRight: 'yellow',
      topLeft: 'green',
    })
    expect(getCornerSeatMapping(1)).toEqual({
      bottomLeft: 'blue',
      bottomRight: 'yellow',
      topRight: 'green',
      topLeft: 'red',
    })
    expect(getCornerSeatMapping(2)).toEqual({
      bottomLeft: 'yellow',
      bottomRight: 'green',
      topRight: 'red',
      topLeft: 'blue',
    })
  })
})

