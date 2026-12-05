import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { PieceType, PlayerColor } from '@pasa/engine'
import type { PieceSetId } from './cosmetics'
import {
  buildAtlasId,
  computeAspectFitRect,
  isValidMiniatureManifest,
  miniatureAtlas,
  type ImageLike,
  type MiniatureManifest,
} from './miniatureAtlas'
import {
  clearAllMiniatureCaches,
  getMiniatureMemoryReport,
  registerKonvaMemorySnapshot,
  unregisterKonvaMemorySnapshot,
} from './miniatureRenderer'

const MANIFEST_PATH = path.resolve(process.cwd(), 'public/assets/miniatures/manifest.json')
const REAL_MANIFEST = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as MiniatureManifest

const FINISHES: PieceSetId[] = [
  'traditional_carved',
  'gilded_royal',
  'ganga_terracotta',
  'minimal_war_room',
]
const ARMIES: PlayerColor[] = ['red', 'blue', 'yellow', 'green']
const PIECES: PieceType[] = ['raja', 'gaja', 'ashva', 'nauka', 'padati']

class FakeImage implements ImageLike {
  private _src = ''
  crossOrigin: string | null = null
  decoding?: string
  naturalWidth = 0
  naturalHeight = 0
  onload: ((ev: Event) => unknown) | null = null
  onerror: ((ev: Event | string) => unknown) | null = null
  decode?: () => Promise<void>

  constructor(private onSrcSet?: (img: FakeImage, src: string) => void) {}

  get src(): string {
    return this._src
  }

  set src(val: string) {
    this._src = val
    this.onSrcSet?.(this, val)
  }

  triggerLoad(width = 1600, height = 320): void {
    this.naturalWidth = width
    this.naturalHeight = height
    this.onload?.({} as Event)
  }

  triggerError(): void {
    this.naturalWidth = 0
    this.naturalHeight = 0
    this.onerror?.({} as Event)
  }
}

describe('Blender miniature atlas manifest, LRU cache, and race safety', () => {
  afterEach(() => {
    clearAllMiniatureCaches()
    unregisterKonvaMemorySnapshot('test-board')
  })

  it('validates the real generated manifest schema, 16 atlases, sprite rects, and 4-atlas budget', () => {
    expect(isValidMiniatureManifest(REAL_MANIFEST)).toBe(true)
    expect(REAL_MANIFEST.atlases).toHaveLength(16)
    expect(REAL_MANIFEST.budgets.maxConcurrentAtlases).toBe(4)
    expect(REAL_MANIFEST.budgets.decodedBytesPerAtlas).toBe(2_048_000)
    expect(REAL_MANIFEST.budgets.decodedBytesPerFinish).toBe(8_192_000)

    for (const finish of FINISHES) {
      for (const army of ARMIES) {
        const entry = REAL_MANIFEST.atlases.find((a) => a.id === buildAtlasId(finish, army))
        expect(entry).toBeDefined()
        expect(entry!.width).toBe(1600)
        expect(entry!.height).toBe(320)
        expect(entry!.cells).toHaveLength(5)
        for (let i = 0; i < PIECES.length; i += 1) {
          const cell = entry!.cells.find((c) => c.piece === PIECES[i])
          expect(cell).toBeDefined()
          expect(cell!.sprite).toEqual({
            x: i * 320,
            y: 0,
            width: 320,
            height: 320,
          })
        }
      }
    }
  })

  it('preserves aspect ratio and transparent centering in computeAspectFitRect', () => {
    expect(computeAspectFitRect(320, 320, 68, 68)).toEqual({
      x: 0,
      y: 0,
      width: 68,
      height: 68,
    })

    const tallFit = computeAspectFitRect(200, 400, 100, 100)
    expect(tallFit.width).toBe(50)
    expect(tallFit.height).toBe(100)
    expect(tallFit.x).toBe(25)
    expect(tallFit.y).toBe(0)

    const wideFit = computeAspectFitRect(400, 200, 100, 100)
    expect(wideFit.width).toBe(100)
    expect(wideFit.height).toBe(50)
    expect(wideFit.x).toBe(0)
    expect(wideFit.y).toBe(25)
  })

  it('caps concurrent atlases at 4, evicts LRU entries cleanly, and stays within 8.19 MB decoded budget', () => {
    const created: Array<{ img: FakeImage; src: string }> = []
    miniatureAtlas.configureForTesting({
      manifest: REAL_MANIFEST,
      imageFactory: () =>
        new FakeImage((img, src) => {
          if (src) {
            created.push({ img, src })
            img.triggerLoad(1600, 320)
          }
        }),
    })

    // Load finish 1 (4 armies)
    for (const army of ARMIES) {
      miniatureAtlas.requestAtlas('traditional_carved', army)
    }

    let stats = miniatureAtlas.getStats()
    expect(stats.loadedCount).toBe(4)
    expect(stats.decodedBytes).toBe(8_192_000)
    expect(stats.gpuBytesWithMipmaps).toBe(4 * REAL_MANIFEST.budgets.gpuBytesPerAtlasWithMipmaps)
    expect(stats.evictionCount).toBe(0)
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'red', 'raja')?.cell.sprite.x).toBe(0)
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'blue', 'padati')?.cell.sprite.x).toBe(
      1280,
    )

    // Switch rapidly to finish 2 (4 armies): must evict finish 1 and clear img.src
    for (const army of ARMIES) {
      miniatureAtlas.requestAtlas('gilded_royal', army)
    }

    stats = miniatureAtlas.getStats()
    expect(stats.loadedCount).toBe(4)
    expect(stats.decodedBytes).toBe(8_192_000)
    expect(stats.evictionCount).toBe(4)
    expect(stats.activeAtlasIds.every((id) => id.startsWith('gilded_royal__'))).toBe(true)
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'red', 'raja')).toBeNull()
    expect(miniatureAtlas.getReadySprite('gilded_royal', 'green', 'nauka')?.cell.sprite.x).toBe(960)

    // Evicted FakeImages must have src released to empty string
    expect(created.slice(0, 4).every((entry) => entry.img.src === '')).toBe(true)
  })

  it('drops stale delayed decode() settlements after rapid finish switching without corrupting active finish', async () => {
    const inFlight = new Map<string, FakeImage>()
    const decodeResolvers = new Map<string, () => void>()

    miniatureAtlas.configureForTesting({
      manifest: REAL_MANIFEST,
      imageFactory: () => {
        const img = new FakeImage((self, src) => {
          if (src) inFlight.set(src, self)
        })
        img.decode = () =>
          new Promise<void>((resolve) => {
            decodeResolvers.set(img.src, resolve)
          })
        return img
      },
    })

    // Start loading finish 1 (traditional_carved) and fire onload -> pending async decode()
    const releaseOld: Array<() => void> = []
    for (const army of ARMIES) {
      releaseOld.push(miniatureAtlas.acquireLease('traditional_carved', army))
      const oldUrl = `/assets/miniatures/pasa_miniatures_traditional_carved_${army}.png`
      inFlight.get(oldUrl)!.triggerLoad(1600, 320)
    }
    expect(miniatureAtlas.getStats().loadingCount).toBe(4)

    // Rapidly switch before decode() settles: release old leases & acquire new finish
    for (const release of releaseOld) release()
    for (const army of ARMIES) {
      miniatureAtlas.acquireLease('minimal_war_room', army)
      const url = `/assets/miniatures/pasa_miniatures_minimal_war_room_${army}.png`
      inFlight.get(url)!.triggerLoad(1600, 320)
      decodeResolvers.get(url)!()
    }
    await Promise.resolve()
    await Promise.resolve()

    // Now the stale delayed decode() promises for traditional_carved settle late
    for (const army of ARMIES) {
      const oldUrl = `/assets/miniatures/pasa_miniatures_traditional_carved_${army}.png`
      decodeResolvers.get(oldUrl)!()
    }
    await Promise.resolve()
    await Promise.resolve()

    const stats = miniatureAtlas.getStats()
    expect(stats.loadedCount).toBe(4)
    expect(stats.staleDropCount).toBe(4)
    expect(stats.activeAtlasIds.every((id) => id.startsWith('minimal_war_room__'))).toBe(true)
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'red', 'raja')).toBeNull()
    expect(miniatureAtlas.getReadySprite('minimal_war_room', 'red', 'raja')).not.toBeNull()
  })

  it('falls back cleanly when manifest or individual PNG fails or has invalid dimensions', async () => {
    miniatureAtlas.configureForTesting({
      manifest: null,
      fetchImpl: (async () => ({
        ok: false,
        status: 404,
      })) as unknown as typeof fetch,
    })
    await miniatureAtlas.ensureManifest()
    expect(miniatureAtlas.getManifestStatus()).toBe('error')
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'red', 'raja')).toBeNull()

    // Valid manifest, broken PNG & corrupt dimensions
    miniatureAtlas.configureForTesting({
      manifest: REAL_MANIFEST,
      imageFactory: () =>
        new FakeImage((img, src) => {
          if (src.endsWith('_red.png')) {
            img.triggerError()
          } else if (src.endsWith('_blue.png')) {
            img.triggerLoad(100, 100) // wrong dimensions!
          } else if (src) {
            img.triggerLoad(1600, 320)
          }
        }),
    })

    miniatureAtlas.requestAtlas('traditional_carved', 'red')
    miniatureAtlas.requestAtlas('traditional_carved', 'blue')
    miniatureAtlas.requestAtlas('traditional_carved', 'yellow')

    expect(miniatureAtlas.getAtlasStatus('traditional_carved', 'red')).toBe('error')
    expect(miniatureAtlas.getAtlasStatus('traditional_carved', 'blue')).toBe('error')
    expect(miniatureAtlas.getAtlasStatus('traditional_carved', 'yellow')).toBe('ready')
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'red', 'raja')).toBeNull()
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'blue', 'raja')).toBeNull()
    expect(miniatureAtlas.getReadySprite('traditional_carved', 'yellow', 'raja')).not.toBeNull()
  })

  it('aggregates atlas, sprite, and Konva backing-store memory accurately', () => {
    miniatureAtlas.configureForTesting({
      manifest: REAL_MANIFEST,
      imageFactory: () =>
        new FakeImage((img, src) => {
          if (src) img.triggerLoad(1600, 320)
        }),
    })

    miniatureAtlas.requestAtlas('ganga_terracotta', 'red')
    registerKonvaMemorySnapshot({
      id: 'test-board',
      layerCount: 4,
      backingStoreBytes: 4_000_000,
      cachedNodeBytes: 1_000_000,
    })

    const report = getMiniatureMemoryReport()
    expect(report.atlases.loadedCount).toBe(1)
    expect(report.atlases.decodedBytes).toBe(2_048_000)
    expect(report.konva.stageCount).toBe(1)
    expect(report.konva.layerCount).toBe(4)
    expect(report.konva.backingStoreBytes).toBe(4_000_000)
    expect(report.konva.cachedNodeBytes).toBe(1_000_000)
    expect(report.totals.decodedCpuBytes).toBeGreaterThanOrEqual(7_048_000)
  })
})
