import type { PieceType, PlayerColor } from '@pasa/engine'
import type { PieceSetId } from './cosmetics'
import { PIECE_PALETTE, SEAT_PIGMENTS } from './pieceArt'

export const MINIATURE_MANIFEST_URL = '/assets/miniatures/manifest.json'
export const DEFAULT_MAX_CONCURRENT_ATLASES = 4

export interface SpriteRect {
  x: number
  y: number
  width: number
  height: number
}

export interface AtlasCellEntry {
  piece: PieceType
  index: number
  sprite: SpriteRect
  content: SpriteRect
  coverage: number
}

export interface AtlasManifestEntry {
  id: string
  finish: PieceSetId
  army: PlayerColor
  file: string
  url: string
  width: number
  height: number
  bytes: number
  sha256: string
  decodedBytes: number
  gpuBytesWithMipmaps: number
  cells: AtlasCellEntry[]
}

export interface MiniatureManifestBudgets {
  decodedBytesAllAtlases: number
  decodedBytesPerAtlas: number
  decodedBytesPerFinish: number
  gpuBytesAllAtlasesWithMipmaps: number
  gpuBytesPerAtlasWithMipmaps: number
  gpuBytesPerFinishWithMipmaps: number
  maxConcurrentAtlases: number
}

export interface MiniatureManifest {
  schemaVersion: number
  pipelineVersion: string
  atlas: {
    cellSize: number
    columns: number
    rows: number
    width: number
    height: number
  }
  pieces: PieceType[]
  armies: Array<{ id: PlayerColor; label: string; primary: string }>
  finishes: Array<{ id: PieceSetId; label: string }>
  budgets: MiniatureManifestBudgets
  atlases: AtlasManifestEntry[]
}

export interface ReadyAtlasSprite {
  atlasId: string
  finish: PieceSetId
  army: PlayerColor
  image: HTMLImageElement
  entry: AtlasManifestEntry
  cell: AtlasCellEntry
}

export interface AtlasMemoryStats {
  manifestStatus: 'idle' | 'loading' | 'ready' | 'error'
  maxConcurrentAtlases: number
  loadedCount: number
  loadingCount: number
  failedCount: number
  decodedBytes: number
  gpuBytesWithMipmaps: number
  evictionCount: number
  staleDropCount: number
  activeAtlasIds: string[]
}

export interface ImageLike {
  src: string
  crossOrigin: string | null
  decoding?: string
  naturalWidth: number
  naturalHeight: number
  onload: ((ev: Event) => unknown) | null
  onerror: ((ev: Event | string) => unknown) | null
  decode?: () => Promise<void>
}

export type ImageFactory = () => ImageLike
export type FetchLike = typeof fetch

export function buildAtlasId(finish: PieceSetId, army: PlayerColor): string {
  return `${finish}__${army}`
}

export function isValidMiniatureManifest(value: unknown): value is MiniatureManifest {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<MiniatureManifest>
  if (candidate.schemaVersion !== 1) return false
  if (!Array.isArray(candidate.atlases) || candidate.atlases.length === 0) return false
  if (!candidate.budgets || typeof candidate.budgets.maxConcurrentAtlases !== 'number') return false

  for (const atlas of candidate.atlases) {
    if (
      !atlas ||
      typeof atlas.id !== 'string' ||
      typeof atlas.finish !== 'string' ||
      typeof atlas.army !== 'string' ||
      typeof atlas.url !== 'string' ||
      typeof atlas.width !== 'number' ||
      typeof atlas.height !== 'number' ||
      !Array.isArray(atlas.cells) ||
      atlas.cells.length === 0
    ) {
      return false
    }
    for (const cell of atlas.cells) {
      if (
        !cell ||
        typeof cell.piece !== 'string' ||
        !cell.sprite ||
        cell.sprite.width <= 0 ||
        cell.sprite.height <= 0 ||
        cell.sprite.x < 0 ||
        cell.sprite.y < 0 ||
        cell.sprite.x + cell.sprite.width > atlas.width ||
        cell.sprite.y + cell.sprite.height > atlas.height
      ) {
        return false
      }
    }
  }
  return true
}

export function computeAspectFitRect(
  srcWidth: number,
  srcHeight: number,
  destWidth: number,
  destHeight: number,
): SpriteRect {
  if (srcWidth <= 0 || srcHeight <= 0 || destWidth <= 0 || destHeight <= 0) {
    return { x: 0, y: 0, width: Math.max(0, destWidth), height: Math.max(0, destHeight) }
  }
  const scale = Math.min(destWidth / srcWidth, destHeight / srcHeight)
  const width = srcWidth * scale
  const height = srcHeight * scale
  return {
    x: (destWidth - width) / 2,
    y: (destHeight - height) / 2,
    width,
    height,
  }
}

export function releaseImageElement(img: ImageLike | null): void {
  if (!img) return
  img.onload = null
  img.onerror = null
  try {
    img.src = ''
  } catch {
    // Ignore read-only environments
  }
}

interface AtlasRecord {
  id: string
  finish: PieceSetId
  army: PlayerColor
  entry: AtlasManifestEntry
  status: 'loading' | 'ready' | 'error'
  image: HTMLImageElement | null
  decodedBytes: number
  gpuBytesWithMipmaps: number
  lastAccessedSeq: number
  leaseCount: number
  requestToken: number
  cellMap: Map<PieceType, AtlasCellEntry>
}

interface PendingAtlasRequest {
  finish: PieceSetId
  army: PlayerColor
}

class MiniatureAtlasManager {
  private manifestStatus: 'idle' | 'loading' | 'ready' | 'error' = 'idle'
  private manifest: MiniatureManifest | null = null
  private manifestPromise: Promise<MiniatureManifest | null> | null = null
  private manifestEntries = new Map<string, AtlasManifestEntry>()
  private cellLookup = new Map<string, Map<PieceType, AtlasCellEntry>>()

  private records = new Map<string, AtlasRecord>()
  private failedIds = new Set<string>()
  private pendingPreManifest = new Map<string, PendingAtlasRequest>()
  private listeners = new Set<() => void>()

  private accessSeq = 0
  private nextRequestToken = 0
  private evictionCount = 0
  private staleDropCount = 0
  private scratchDownscaleCanvas: HTMLCanvasElement | null = null

  private fetchImpl: FetchLike | null = null
  private imageFactory: ImageFactory | null = null

  configureForTesting(options: {
    fetchImpl?: FetchLike | null
    imageFactory?: ImageFactory | null
    manifest?: MiniatureManifest | null
  }): void {
    this.clear()
    this.fetchImpl = options.fetchImpl ?? null
    this.imageFactory = options.imageFactory ?? null
    if (options.manifest !== undefined) {
      if (options.manifest === null) {
        this.manifest = null
        this.manifestStatus = 'idle'
      } else if (isValidMiniatureManifest(options.manifest)) {
        this.applyManifest(options.manifest)
      } else {
        this.manifest = null
        this.manifestStatus = 'error'
      }
    }
  }

  private getMaxConcurrentAtlases(): number {
    const budgetCap = this.manifest?.budgets?.maxConcurrentAtlases
    if (typeof budgetCap === 'number' && budgetCap > 0) {
      return Math.min(4, Math.floor(budgetCap))
    }
    return DEFAULT_MAX_CONCURRENT_ATLASES
  }

  private createImageElement(): ImageLike | null {
    if (this.imageFactory) {
      return this.imageFactory()
    }
    if (typeof Image !== 'undefined') {
      return new Image()
    }
    return null
  }

  private notify(): void {
    for (const listener of Array.from(this.listeners)) {
      listener()
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private applyManifest(manifest: MiniatureManifest): void {
    this.manifest = manifest
    this.manifestStatus = 'ready'
    this.manifestEntries.clear()
    this.cellLookup.clear()

    for (const entry of manifest.atlases) {
      this.manifestEntries.set(entry.id, entry)
      const byPiece = new Map<PieceType, AtlasCellEntry>()
      for (const cell of entry.cells) {
        byPiece.set(cell.piece, cell)
      }
      this.cellLookup.set(entry.id, byPiece)
    }
  }

  async ensureManifest(): Promise<MiniatureManifest | null> {
    if (this.manifestStatus === 'ready' && this.manifest) {
      return this.manifest
    }
    if (this.manifestStatus === 'error') {
      return null
    }
    if (this.manifestPromise) {
      return this.manifestPromise
    }

    const activeFetch = this.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null)
    if (!activeFetch || (typeof window === 'undefined' && !this.fetchImpl)) {
      this.manifestStatus = 'error'
      return null
    }

    this.manifestStatus = 'loading'
    this.manifestPromise = activeFetch(MINIATURE_MANIFEST_URL, { cache: 'default' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Manifest HTTP ${res.status}`)
        }
        const parsed: unknown = await res.json()
        if (!isValidMiniatureManifest(parsed)) {
          throw new Error('Invalid miniature manifest schema')
        }
        this.applyManifest(parsed)
        this.flushPendingRequests()
        this.notify()
        return parsed
      })
      .catch(() => {
        this.manifestStatus = 'error'
        this.manifest = null
        this.pendingPreManifest.clear()
        this.notify()
        return null
      })
      .finally(() => {
        this.manifestPromise = null
      })

    return this.manifestPromise
  }

  private flushPendingRequests(): void {
    if (this.pendingPreManifest.size === 0) return
    const queued = Array.from(this.pendingPreManifest.values())
    this.pendingPreManifest.clear()
    for (const req of queued) {
      this.requestAtlas(req.finish, req.army)
    }
  }

  getManifest(): MiniatureManifest | null {
    return this.manifest
  }

  getManifestStatus(): 'idle' | 'loading' | 'ready' | 'error' {
    return this.manifestStatus
  }

  getReadySprite(finish: PieceSetId, army: PlayerColor, piece: PieceType): ReadyAtlasSprite | null {
    const id = buildAtlasId(finish, army)
    const record = this.records.get(id)
    if (!record || record.status !== 'ready' || !record.image) {
      return null
    }
    const cell = record.cellMap.get(piece)
    if (!cell) return null
    record.lastAccessedSeq = ++this.accessSeq
    return {
      atlasId: record.id,
      finish,
      army,
      image: record.image,
      entry: record.entry,
      cell,
    }
  }

  getAtlasStatus(finish: PieceSetId, army: PlayerColor): 'idle' | 'loading' | 'ready' | 'error' {
    if (this.manifestStatus === 'error') return 'error'
    const id = buildAtlasId(finish, army)
    if (this.failedIds.has(id)) return 'error'
    const record = this.records.get(id)
    if (record) return record.status
    if (this.manifestStatus === 'loading' || this.manifestStatus === 'idle') {
      return this.pendingPreManifest.has(id) ? 'loading' : 'idle'
    }
    return this.manifestEntries.has(id) ? 'idle' : 'error'
  }

  acquireLease(finish: PieceSetId, army: PlayerColor): () => void {
    const id = buildAtlasId(finish, army)
    this.requestAtlas(finish, army)
    const record = this.records.get(id)
    if (record) {
      record.leaseCount += 1
      record.lastAccessedSeq = ++this.accessSeq
    }
    let released = false
    return () => {
      if (released) return
      released = true
      const current = this.records.get(id)
      if (current && current.leaseCount > 0) {
        current.leaseCount -= 1
      }
    }
  }

  requestAtlas(finish: PieceSetId, army: PlayerColor): void {
    if (typeof window === 'undefined' && !this.imageFactory) {
      return
    }
    if (this.manifestStatus === 'error') {
      return
    }

    const id = buildAtlasId(finish, army)
    if (this.failedIds.has(id)) {
      return
    }

    const existing = this.records.get(id)
    if (existing) {
      existing.lastAccessedSeq = ++this.accessSeq
      return
    }

    if (this.manifestStatus !== 'ready') {
      this.pendingPreManifest.set(id, { finish, army })
      void this.ensureManifest()
      return
    }

    const entry = this.manifestEntries.get(id)
    const cellMap = this.cellLookup.get(id)
    if (!entry || !cellMap) {
      this.failedIds.add(id)
      return
    }

    const img = this.createImageElement()
    if (!img) {
      return
    }

    this.evictIfAtCapacity(id)

    const requestToken = ++this.nextRequestToken
    const record: AtlasRecord = {
      id,
      finish,
      army,
      entry,
      status: 'loading',
      image: img as HTMLImageElement,
      decodedBytes: 0,
      gpuBytesWithMipmaps: 0,
      lastAccessedSeq: ++this.accessSeq,
      leaseCount: 0,
      requestToken,
      cellMap,
    }
    this.records.set(id, record)

    img.crossOrigin = 'anonymous'
    img.decoding = 'async'

    const handleLoaded = () => {
      const current = this.records.get(id)
      if (!current || current.requestToken !== requestToken) {
        this.staleDropCount += 1
        releaseImageElement(img)
        return
      }

      if (img.naturalWidth !== entry.width || img.naturalHeight !== entry.height) {
        this.records.delete(id)
        this.failedIds.add(id)
        releaseImageElement(img)
        this.notify()
        return
      }

      current.status = 'ready'
      current.decodedBytes = entry.width * entry.height * 4
      current.gpuBytesWithMipmaps = entry.gpuBytesWithMipmaps
      current.lastAccessedSeq = ++this.accessSeq
      this.notify()
    }

    const handleError = () => {
      const current = this.records.get(id)
      if (!current || current.requestToken !== requestToken) {
        this.staleDropCount += 1
        releaseImageElement(img)
        return
      }

      this.records.delete(id)
      this.failedIds.add(id)
      releaseImageElement(img)
      this.notify()
    }

    img.onload = () => {
      if (typeof img.decode === 'function') {
        void img
          .decode()
          .then(handleLoaded)
          .catch(() => {
            // If decode fails even after load when dimensions exist, verify dimensions
            if (img.naturalWidth === entry.width && img.naturalHeight === entry.height) {
              handleLoaded()
            } else {
              handleError()
            }
          })
      } else {
        handleLoaded()
      }
    }

    img.onerror = handleError
    img.src = entry.url
  }

  private evictIfAtCapacity(incomingId: string): void {
    const cap = this.getMaxConcurrentAtlases()
    while (this.records.size >= cap) {
      let victim: AtlasRecord | null = null

      // Prefer unleased (inactive) entries first, then oldest access sequence
      for (const candidate of this.records.values()) {
        if (candidate.id === incomingId) continue
        if (!victim) {
          victim = candidate
          continue
        }
        const victimUnleased = victim.leaseCount === 0
        const candUnleased = candidate.leaseCount === 0
        if (candUnleased !== victimUnleased) {
          if (candUnleased) victim = candidate
          continue
        }
        if (candidate.lastAccessedSeq < victim.lastAccessedSeq) {
          victim = candidate
        }
      }

      if (!victim) break
      this.evictRecord(victim)
    }
  }

  private evictRecord(record: AtlasRecord): void {
    record.requestToken = -1
    releaseImageElement(record.image)
    record.image = null
    record.decodedBytes = 0
    record.gpuBytesWithMipmaps = 0
    this.records.delete(record.id)
    this.evictionCount += 1
  }

  getScratchCanvas(size: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null
    if (!this.scratchDownscaleCanvas) {
      this.scratchDownscaleCanvas = document.createElement('canvas')
    }
    this.scratchDownscaleCanvas.width = size
    this.scratchDownscaleCanvas.height = size
    return this.scratchDownscaleCanvas
  }

  getStats(): AtlasMemoryStats {
    let loadedCount = 0
    let loadingCount = 0
    let decodedBytes = 0
    let gpuBytesWithMipmaps = 0
    const activeAtlasIds: string[] = []

    for (const rec of this.records.values()) {
      if (rec.status === 'ready') {
        loadedCount += 1
        decodedBytes += rec.decodedBytes
        gpuBytesWithMipmaps += rec.gpuBytesWithMipmaps
        activeAtlasIds.push(rec.id)
      } else if (rec.status === 'loading') {
        loadingCount += 1
        activeAtlasIds.push(rec.id)
      }
    }

    return {
      manifestStatus: this.manifestStatus,
      maxConcurrentAtlases: this.getMaxConcurrentAtlases(),
      loadedCount,
      loadingCount,
      failedCount: this.failedIds.size,
      decodedBytes,
      gpuBytesWithMipmaps,
      evictionCount: this.evictionCount,
      staleDropCount: this.staleDropCount,
      activeAtlasIds,
    }
  }

  clear(): void {
    for (const rec of this.records.values()) {
      rec.requestToken = -1
      releaseImageElement(rec.image)
      rec.image = null
    }
    this.records.clear()
    this.failedIds.clear()
    this.pendingPreManifest.clear()
    this.manifestStatus = 'idle'
    this.manifest = null
    this.manifestPromise = null
    this.manifestEntries.clear()
    this.cellLookup.clear()
    this.accessSeq = 0
    this.nextRequestToken = 0
    this.evictionCount = 0
    this.staleDropCount = 0
    if (this.scratchDownscaleCanvas) {
      this.scratchDownscaleCanvas.width = 0
      this.scratchDownscaleCanvas.height = 0
      this.scratchDownscaleCanvas = null
    }
    this.notify()
  }
}

export const miniatureAtlas = new MiniatureAtlasManager()

/**
 * Slices a pre-lit Blender sprite cell onto a square bucket canvas while preserving
 * exact 1:1 aspect ratio and transparent cell padding, without runtime pixel tinting.
 * Draws non-tinting tactical pedestal badges only for conquered origin identity or dormant stasis.
 */
export function sliceAtlasCellToCanvas(params: {
  sprite: ReadyAtlasSprite
  bucketPx: number
  controllerColor: PlayerColor
  originColor: PlayerColor
  isDormant?: boolean
}): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const { sprite, bucketPx, controllerColor, originColor, isDormant = false } = params
  const canvas = document.createElement('canvas')
  canvas.width = bucketPx
  canvas.height = bucketPx
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const { cell, image } = sprite
  const { x: sx, y: sy, width: sw, height: sh } = cell.sprite
  const fit = computeAspectFitRect(sw, sh, bucketPx, bucketPx)

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  // Two-step downscale when halving >2x keeps gold trim crisp without shimmer
  if (sw > bucketPx * 2 && sh > bucketPx * 2) {
    const midSize = Math.min(sw, bucketPx * 2)
    const scratch = miniatureAtlas.getScratchCanvas(midSize)
    const sCtx = scratch?.getContext('2d')
    if (scratch && sCtx) {
      sCtx.clearRect(0, 0, midSize, midSize)
      sCtx.imageSmoothingEnabled = true
      sCtx.imageSmoothingQuality = 'high'
      sCtx.drawImage(image, sx, sy, sw, sh, 0, 0, midSize, midSize)
      ctx.drawImage(scratch, 0, 0, midSize, midSize, fit.x, fit.y, fit.width, fit.height)
    } else {
      ctx.drawImage(image, sx, sy, sw, sh, fit.x, fit.y, fit.width, fit.height)
    }
  } else {
    ctx.drawImage(image, sx, sy, sw, sh, fit.x, fit.y, fit.width, fit.height)
  }

  // Non-tinting origin collar ring & jewel when conquered (controllerColor !== originColor)
  if (originColor !== controllerColor) {
    const orig = SEAT_PIGMENTS[originColor]
    ctx.save()
    ctx.strokeStyle = '#1A1410'
    ctx.lineWidth = Math.max(2.6, bucketPx * 0.036)
    ctx.beginPath()
    ctx.ellipse(
      bucketPx * 0.5,
      bucketPx * 0.855,
      bucketPx * 0.345,
      bucketPx * 0.108,
      0,
      0,
      Math.PI * 2,
    )
    ctx.stroke()

    ctx.strokeStyle = orig.primary
    ctx.lineWidth = Math.max(1.5, bucketPx * 0.021)
    ctx.stroke()

    ctx.fillStyle = orig.originRing
    ctx.strokeStyle = '#1A1410'
    ctx.lineWidth = Math.max(1.2, bucketPx * 0.015)
    ctx.beginPath()
    ctx.arc(bucketPx * 0.5, bucketPx * 0.96, Math.max(2.2, bucketPx * 0.038), 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  if (isDormant) {
    ctx.save()
    ctx.strokeStyle = PIECE_PALETTE.dormantBrass
    ctx.lineWidth = Math.max(1.8, bucketPx * 0.024)
    ctx.setLineDash([bucketPx * 0.055, bucketPx * 0.035])
    ctx.beginPath()
    ctx.ellipse(
      bucketPx * 0.5,
      bucketPx * 0.84,
      bucketPx * 0.35,
      bucketPx * 0.112,
      0,
      0,
      Math.PI * 2,
    )
    ctx.stroke()
    ctx.restore()
  }

  return canvas
}
