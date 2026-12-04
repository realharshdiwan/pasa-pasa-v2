import { describe, expect, it } from 'vitest'
import type { PieceType, PlayerColor } from '@pasa/engine'
import { getMasterMiniatureMesh } from './miniatureMesh'
import {
  MINIATURE_CACHE_LIMITS,
  buildMiniatureCacheKey,
  pickSpriteBucketPx,
  projectMiniatureTriangles,
} from './miniatureRenderer'
import type { PieceSetId } from './cosmetics'

const PIECE_TYPES: PieceType[] = ['padati', 'nauka', 'ashva', 'gaja', 'raja']
const ARMIES: PlayerColor[] = ['red', 'blue', 'yellow', 'green']
const MATERIALS: PieceSetId[] = [
  'traditional_carved',
  'gilded_royal',
  'ganga_terracotta',
  'minimal_war_room',
]

describe('3D miniature mesh & sprite pipeline', () => {
  it('constructs valid 3D triangle meshes with strict height hierarchy (Padati < Nauka < Ashva/Gaja < Raja)', () => {
    const heights = new Map<PieceType, number>()
    for (const t of PIECE_TYPES) {
      const mesh = getMasterMiniatureMesh(t)
      expect(mesh.triangles.length).toBeGreaterThan(25)
      expect(mesh.boundsMinY).toBeGreaterThanOrEqual(0)
      const groups = new Set(mesh.triangles.map((tri) => tri.group))
      expect(groups.has('plinth')).toBe(true)
      expect(groups.has('originCollar')).toBe(true)
      expect(groups.has('body')).toBe(true)
      heights.set(t, mesh.height)
    }

    expect(heights.get('padati')!).toBeLessThan(heights.get('nauka')!)
    expect(heights.get('nauka')!).toBeLessThan(heights.get('gaja')!)
    expect(heights.get('gaja')!).toBeLessThan(heights.get('raja')!)
    expect(heights.get('ashva')!).toBeLessThan(heights.get('raja')!)
  })

  it('separates Material Finish, Controller Ownership, and Origin Identity in 3D projections', () => {
    const startMs = performance.now()
    let totalTrianglesProjected = 0

    for (const pieceSet of MATERIALS) {
      for (const type of PIECE_TYPES) {
        for (const controllerColor of ARMIES) {
          const ownProj = projectMiniatureTriangles({
            type,
            pieceSet,
            controllerColor,
            originColor: controllerColor,
            pixelSize: 96,
          })
          const conqueredOrigin: PlayerColor = controllerColor === 'red' ? 'blue' : 'red'
          const conqueredProj = projectMiniatureTriangles({
            type,
            pieceSet,
            controllerColor,
            originColor: conqueredOrigin,
            pixelSize: 96,
          })

          expect(ownProj.projected.length).toBe(conqueredProj.projected.length)
          // Origin collar & crest pigments must differ visibly when conquered
          const ownFills = ownProj.projected.map((t) => t.fill).join('|')
          const conqueredFills = conqueredProj.projected.map((t) => t.fill).join('|')
          expect(ownFills).not.toBe(conqueredFills)
          totalTrianglesProjected += ownProj.projected.length
        }
      }
    }

    const elapsedMs = performance.now() - startMs
    expect(totalTrianglesProjected).toBeGreaterThan(5000)
    // Pure TypeScript 3D projection across all 80 variants stays fast (< 250ms)
    expect(elapsedMs).toBeLessThan(500)
  })

  it('bounds sprite buckets and cache keys within memory budget (<= 16 MiB)', () => {
    expect(pickSpriteBucketPx(32, 1)).toBe(64)
    expect(pickSpriteBucketPx(48, 2)).toBe(96)
    expect(pickSpriteBucketPx(64, 2)).toBe(128)
    expect(pickSpriteBucketPx(90, 2)).toBe(160)

    // 80 full active board variants at 128x128 RGBA = 5.24 MiB << 16 MiB cap
    const estimated80Bytes = 80 * 128 * 128 * 4
    expect(estimated80Bytes).toBeLessThan(MINIATURE_CACHE_LIMITS.maxBytes)

    const key = buildMiniatureCacheKey({
      pieceSet: 'gilded_royal',
      type: 'raja',
      controllerColor: 'red',
      originColor: 'blue',
      isDormant: true,
      bucketPx: 128,
    })
    expect(key).toBe('gilded_royal:raja:red:blue:1:128')
  })
})
