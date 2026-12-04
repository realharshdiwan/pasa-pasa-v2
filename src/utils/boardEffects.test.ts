import { describe, expect, it } from 'vitest'
import type { MoveRecord } from '@pasa/engine'
import {
  computeLiveSeatRanks,
  deriveFloatingPopupForMove,
  getRankBadgeMeta,
} from './boardEffects'

function makeMove(overrides: Partial<MoveRecord>): MoveRecord {
  return {
    ply: 1,
    seat: 'red',
    actionType: 'move',
    pieceId: 'red-raja',
    pieceType: 'raja',
    pieceOriginColor: 'red',
    from: { row: 0, col: 3 },
    to: { row: 1, col: 3 },
    dieRoll: null,
    usedRajaOverride: false,
    capturedPieceType: null,
    capturedOriginColor: null,
    promotedTo: null,
    autoPromotedCount: 0,
    sinhasanaBonusPts: 0,
    vrihannaukaCaptures: 0,
    pointsAwarded: 0,
    timeRemainingMs: 300_000,
    notation: 'R: d1-d2',
    ...overrides,
  }
}

describe('boardEffects', () => {
  it('derives floating score popups for Sinhasana, Vrihannauka, Raja capture, and regular capture', () => {
    expect(deriveFloatingPopupForMove(makeMove({ pointsAwarded: 0 }))).toBeNull()

    expect(
      deriveFloatingPopupForMove(
        makeMove({ ply: 5, sinhasanaBonusPts: 3, pointsAwarded: 3, to: { row: 3, col: 7 } }),
      ),
    ).toEqual({
      id: 'pop-5',
      row: 3,
      col: 7,
      text: '+3 SINHASANA',
      tone: 'gold',
    })

    expect(
      deriveFloatingPopupForMove(
        makeMove({ ply: 6, vrihannaukaCaptures: 2, pointsAwarded: 4, to: { row: 4, col: 4 } }),
      ),
    ).toEqual({
      id: 'pop-6',
      row: 4,
      col: 4,
      text: '+4 VRIHANNAUKA',
      tone: 'emerald',
    })

    expect(
      deriveFloatingPopupForMove(
        makeMove({ ply: 7, capturedPieceType: 'raja', pointsAwarded: 5, to: { row: 4, col: 0 } }),
      ),
    ).toEqual({
      id: 'pop-7',
      row: 4,
      col: 0,
      text: '+5 RAJA FALLEN',
      tone: 'crimson',
    })
  })

  it('computes live seat rankings prioritizing points then survival', () => {
    const ranks = computeLiveSeatRanks({
      red: { points: 7, isEliminated: false },
      blue: { points: 9, isEliminated: false },
      yellow: { points: 7, isEliminated: true },
      green: { points: 2, isEliminated: false },
    })
    expect(ranks).toEqual({
      blue: 1,
      red: 2,
      yellow: 3,
      green: 4,
    })
  })

  it('maps Elo ratings to heritage rank tiers', () => {
    expect(getRankBadgeMeta(1200).tier).toBe('bronze')
    expect(getRankBadgeMeta(1350).tier).toBe('silver')
    expect(getRankBadgeMeta(1500).tier).toBe('gold')
    expect(getRankBadgeMeta(1650).tier).toBe('royal')
  })
})
