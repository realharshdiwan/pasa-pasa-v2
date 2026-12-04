import type { PieceType, PlayerColor } from '@pasa/engine'
import { getMasterMiniatureMesh, type MeshSurfaceGroup, type Vec3 } from './miniatureMesh'
import {
  miniatureAtlas,
  sliceAtlasCellToCanvas,
  type AtlasMemoryStats,
  type ReadyAtlasSprite,
} from './miniatureAtlas'
import { SEAT_PIGMENTS, PIECE_PALETTE } from './pieceArt'
import type { PieceSetId } from './cosmetics'

/**
 * Master Miniature Pipeline Specification:
 * - Primary Runtime Source: Offline Blender Cycles sprite atlases (`miniatureAtlas.ts`, 1600×320 RGBA, 320px cells)
 * - Fallback Format: Procedural 3D triangle meshes (`miniatureMesh.ts`) rendered via identical 28°/-12° camera
 * - Sprite Dimensions: Bucketed physical pixel dimensions {64, 96, 128, 160} px
 * - Cache Limits: Bounded LRU cache (160 entries max, 16 MiB RGBA memory cap) + max 4 concurrent atlases
 */

export const MINIATURE_CAMERA = {
  pitchDeg: 28,
  yawDeg: -12,
} as const

export const MINIATURE_SPRITE_BUCKETS = [64, 96, 128, 160] as const
export type SpriteBucketPx = (typeof MINIATURE_SPRITE_BUCKETS)[number]

export const MINIATURE_CACHE_LIMITS = {
  maxEntries: 160,
  maxBytes: 16 * 1024 * 1024,
} as const

export interface MaterialFinishProfile {
  id: PieceSetId
  label: string
  specularStrength: number
  shininess: number
  ambientFloor: number
  trimColor: string
  ivoryColor: string
  outlineColor: string
  /** Optional body color override (e.g. obsidian or terracotta clay) */
  bodyColorOverride?: (controller: PlayerColor) => string
  /** Optional plinth/rim override */
  plinthColorOverride?: (controller: PlayerColor) => string
  crestColorOverride?: (controller: PlayerColor) => string
}

const TERRACOTTA_CLAY_BODY: Record<PlayerColor, string> = {
  red: '#C25B3A',
  blue: '#4A739C',
  yellow: '#CC8D34',
  green: '#4B825D',
}

export const MATERIAL_FINISH_PROFILES: Record<PieceSetId, MaterialFinishProfile> = {
  traditional_carved: {
    id: 'traditional_carved',
    label: 'Carved Enamel',
    specularStrength: 0.34,
    shininess: 18,
    ambientFloor: 0.36,
    trimColor: '#F3E5CA',
    ivoryColor: '#FFFDF7',
    outlineColor: PIECE_PALETTE.darkOutline,
  },
  gilded_royal: {
    id: 'gilded_royal',
    label: 'Matte Obsidian & Gold-Leaf',
    specularStrength: 0.56,
    shininess: 32,
    ambientFloor: 0.28,
    trimColor: '#F7C744',
    ivoryColor: '#FFF2BD',
    outlineColor: '#0E0B09',
    bodyColorOverride: () => '#232120',
    crestColorOverride: () => '#F7C744',
  },
  ganga_terracotta: {
    id: 'ganga_terracotta',
    label: 'Sun-Baked Clay',
    specularStrength: 0.14,
    shininess: 8,
    ambientFloor: 0.42,
    trimColor: '#EBD5B3',
    ivoryColor: '#F8ECD8',
    outlineColor: '#1E140E',
    bodyColorOverride: (seat) => TERRACOTTA_CLAY_BODY[seat],
  },
  minimal_war_room: {
    id: 'minimal_war_room',
    label: 'War-Room Alloy',
    specularStrength: 0.62,
    shininess: 40,
    ambientFloor: 0.32,
    trimColor: '#E8ECF2',
    ivoryColor: '#F4F7FA',
    outlineColor: '#10141A',
    crestColorOverride: (seat) => SEAT_PIGMENTS[seat].highlight,
  },
}

interface ProjectedTri {
  ax: number
  ay: number
  bx: number
  by: number
  cx: number
  cy: number
  depthZ: number
  fill: string
}

function normalize(v: Vec3): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / len, v[1] / len, v[2] / len]
}

const KEY_LIGHT = normalize([-0.55, 0.72, 0.42])
const FILL_LIGHT = normalize([0.65, 0.32, 0.25])
const VIEW_DIR = normalize([0, 0.47, 0.88])
const HALF_KEY = normalize([
  KEY_LIGHT[0] + VIEW_DIR[0],
  KEY_LIGHT[1] + VIEW_DIR[1],
  KEY_LIGHT[2] + VIEW_DIR[2],
])

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const num = parseInt(clean, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function shadeColor(
  hex: string,
  diffuse: number,
  fillBounce: number,
  specular: number,
  ao: number,
  rim: number,
): string {
  const [r, g, b] = hexToRgb(hex)
  const lit = Math.min(1.42, diffuse * ao + fillBounce * 0.22)
  const specAdd = specular * 255 + rim * 42
  const rr = Math.min(255, Math.max(0, Math.round(r * lit + specAdd)))
  const gg = Math.min(255, Math.max(0, Math.round(g * lit + specAdd * 0.92)))
  const bb = Math.min(255, Math.max(0, Math.round(b * lit + specAdd * 0.78)))
  return `rgb(${rr},${gg},${bb})`
}

function rotatePoint3D(v: Vec3, pitchRad: number, yawRad: number): [number, number, number] {
  // Yaw around Y
  const cy = Math.cos(yawRad)
  const sy = Math.sin(yawRad)
  const x1 = v[0] * cy + v[2] * sy
  const y1 = v[1]
  const z1 = -v[0] * sy + v[2] * cy

  // Pitch around X (tilt camera down from above)
  const cp = Math.cos(pitchRad)
  const sp = Math.sin(pitchRad)
  const y2 = y1 * cp - z1 * sp
  const z2 = y1 * sp + z1 * cp
  return [x1, y2, z2]
}

function resolveGroupBaseHex(params: {
  group: MeshSurfaceGroup
  material: MaterialFinishProfile
  controllerColor: PlayerColor
  originColor: PlayerColor
}): string {
  const { group, material, controllerColor, originColor } = params
  const ctrl = SEAT_PIGMENTS[controllerColor]
  const orig = SEAT_PIGMENTS[originColor]
  const isConquered = controllerColor !== originColor

  switch (group) {
    case 'plinth':
      return material.plinthColorOverride
        ? material.plinthColorOverride(controllerColor)
        : ctrl.rim
    case 'originCollar':
      // Unmistakable origin collar ring whenever conquered; cohesive deck otherwise
      return isConquered ? orig.originRing : ctrl.primary
    case 'armorTrim':
      return material.trimColor
    case 'ivory':
      return material.ivoryColor
    case 'crest':
      if (isConquered) return orig.primary
      return material.crestColorOverride ? material.crestColorOverride(controllerColor) : ctrl.highlight
    case 'body':
    default:
      return material.bodyColorOverride ? material.bodyColorOverride(controllerColor) : ctrl.primary
  }
}

export function projectMiniatureTriangles(params: {
  type: PieceType
  pieceSet: PieceSetId
  controllerColor: PlayerColor
  originColor: PlayerColor
  pixelSize: number
}): { projected: ProjectedTri[]; outlineColor: string } {
  const { type, pieceSet, controllerColor, originColor, pixelSize } = params
  const mesh = getMasterMiniatureMesh(type)
  const material = MATERIAL_FINISH_PROFILES[pieceSet] ?? MATERIAL_FINISH_PROFILES.traditional_carved
  const pitchRad = (MINIATURE_CAMERA.pitchDeg * Math.PI) / 180
  const yawRad = (MINIATURE_CAMERA.yawDeg * Math.PI) / 180

  const scale = pixelSize * 0.72
  const cx = pixelSize * 0.5
  const baseY = pixelSize * 0.85

  const out: ProjectedTri[] = []

  for (const tri of mesh.triangles) {
    const pA = rotatePoint3D(tri.a, pitchRad, yawRad)
    const pB = rotatePoint3D(tri.b, pitchRad, yawRad)
    const pC = rotatePoint3D(tri.c, pitchRad, yawRad)

    // Screen coordinates (Y inverted because canvas Y grows downward)
    const ax = cx + pA[0] * scale
    const ay = baseY - pA[1] * scale
    const bx = cx + pB[0] * scale
    const by = baseY - pB[1] * scale
    const cx2 = cx + pC[0] * scale
    const cy2 = baseY - pC[1] * scale

    // Compute 3D rotated normal for lighting
    const ux = pB[0] - pA[0]
    const uy = pB[1] - pA[1]
    const uz = pB[2] - pA[2]
    const vx = pC[0] - pA[0]
    const vy = pC[1] - pA[1]
    const vz = pC[2] - pA[2]

    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const nLen = Math.hypot(nx, ny, nz) || 1
    nx /= nLen
    ny /= nLen
    nz /= nLen

    // Ensure outward facing relative to camera (+Z) when double-sided cap flips
    if (nz < 0) {
      nx = -nx
      ny = -ny
      nz = -nz
    }

    const ndotl = Math.max(0, nx * KEY_LIGHT[0] + ny * KEY_LIGHT[1] + nz * KEY_LIGHT[2])
    const fill = Math.max(0, nx * FILL_LIGHT[0] + ny * FILL_LIGHT[1] + nz * FILL_LIGHT[2])
    const ndoth = Math.max(0, nx * HALF_KEY[0] + ny * HALF_KEY[1] + nz * HALF_KEY[2])
    const specular = Math.pow(ndoth, material.shininess) * material.specularStrength
    const rim = Math.pow(1 - Math.max(0, nz), 2.5) * (material.specularStrength * 0.45)

    const avgY = (tri.a[1] + tri.b[1] + tri.c[1]) / 3
    const ao = 0.72 + Math.min(0.28, avgY * 0.34)
    const diffuse = material.ambientFloor + (1 - material.ambientFloor) * ndotl

    const baseHex = resolveGroupBaseHex({
      group: tri.group,
      material,
      controllerColor,
      originColor,
    })

    out.push({
      ax,
      ay,
      bx,
      by,
      cx: cx2,
      cy: cy2,
      depthZ: (pA[2] + pB[2] + pC[2]) / 3,
      fill: shadeColor(baseHex, diffuse, fill, specular, ao, rim),
    })
  }

  // Painter's algorithm back-to-front depth sort
  out.sort((t1, t2) => t1.depthZ - t2.depthZ)
  return { projected: out, outlineColor: material.outlineColor }
}

export function pickSpriteBucketPx(tileSize: number, dpr = 2): SpriteBucketPx {
  const target = tileSize * Math.min(2, Math.max(1, dpr))
  for (const bucket of MINIATURE_SPRITE_BUCKETS) {
    if (target <= bucket) return bucket
  }
  return 160
}

export function buildMiniatureCacheKey(params: {
  pieceSet: PieceSetId
  type: PieceType
  controllerColor: PlayerColor
  originColor: PlayerColor
  isDormant?: boolean
  bucketPx: SpriteBucketPx
}): string {
  return `${params.pieceSet}:${params.type}:${params.controllerColor}:${params.originColor}:${params.isDormant ? 1 : 0}:${params.bucketPx}`
}

export type MiniatureSpriteSource = 'atlas' | 'procedural'

interface CacheEntry {
  key: string
  canvas: HTMLCanvasElement
  dataUrl: string | null
  bytes: number
  source: MiniatureSpriteSource
}

export interface SpriteCacheStats {
  entryCount: number
  totalRgbaBytes: number
  atlasSliceCount: number
  atlasSliceBytes: number
  proceduralCount: number
  proceduralBytes: number
  dataUrlCount: number
  maxEntries: number
  maxBytes: number
}

export interface KonvaStageMemorySnapshot {
  id: string
  layerCount: number
  backingStoreBytes: number
  cachedNodeBytes: number
}

export interface MiniatureMemoryReport {
  timestampMs: number
  atlases: AtlasMemoryStats
  sprites: SpriteCacheStats
  konva: {
    stageCount: number
    layerCount: number
    backingStoreBytes: number
    cachedNodeBytes: number
    stages: KonvaStageMemorySnapshot[]
  }
  totals: {
    decodedCpuBytes: number
    estimatedGpuBytesWithMipmaps: number
  }
}

class MiniatureSpriteCache {
  private entries = new Map<string, CacheEntry>()
  private totalBytes = 0

  get(key: string): CacheEntry | undefined {
    const found = this.entries.get(key)
    if (!found) return undefined
    // Refresh LRU order
    this.entries.delete(key)
    this.entries.set(key, found)
    return found
  }

  set(key: string, canvas: HTMLCanvasElement, source: MiniatureSpriteSource): CacheEntry {
    const bytes = canvas.width * canvas.height * 4
    const existing = this.entries.get(key)
    if (existing) {
      this.totalBytes -= existing.bytes
      existing.canvas.width = 0
      existing.canvas.height = 0
      this.entries.delete(key)
    }

    const entry: CacheEntry = { key, canvas, dataUrl: null, bytes, source }
    this.entries.set(key, entry)
    this.totalBytes += bytes

    while (
      this.entries.size > MINIATURE_CACHE_LIMITS.maxEntries ||
      this.totalBytes > MINIATURE_CACHE_LIMITS.maxBytes
    ) {
      const oldestKey = this.entries.keys().next().value
      if (!oldestKey || oldestKey === key) break
      const oldest = this.entries.get(oldestKey)
      if (oldest) {
        this.totalBytes -= oldest.bytes
        oldest.canvas.width = 0
        oldest.canvas.height = 0
      }
      this.entries.delete(oldestKey)
    }

    return entry
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      entry.canvas.width = 0
      entry.canvas.height = 0
    }
    this.entries.clear()
    this.totalBytes = 0
  }

  stats(): SpriteCacheStats {
    let atlasSliceCount = 0
    let atlasSliceBytes = 0
    let proceduralCount = 0
    let proceduralBytes = 0
    let dataUrlCount = 0

    for (const entry of this.entries.values()) {
      if (entry.source === 'atlas') {
        atlasSliceCount += 1
        atlasSliceBytes += entry.bytes
      } else {
        proceduralCount += 1
        proceduralBytes += entry.bytes
      }
      if (entry.dataUrl) {
        dataUrlCount += 1
      }
    }

    return {
      entryCount: this.entries.size,
      totalRgbaBytes: this.totalBytes,
      atlasSliceCount,
      atlasSliceBytes,
      proceduralCount,
      proceduralBytes,
      dataUrlCount,
      maxEntries: MINIATURE_CACHE_LIMITS.maxEntries,
      maxBytes: MINIATURE_CACHE_LIMITS.maxBytes,
    }
  }
}

const SPRITE_CACHE = new MiniatureSpriteCache()
const KONVA_MEMORY_REGISTRY = new Map<string, KonvaStageMemorySnapshot>()

export function registerKonvaMemorySnapshot(snapshot: KonvaStageMemorySnapshot): void {
  KONVA_MEMORY_REGISTRY.set(snapshot.id, snapshot)
}

export function unregisterKonvaMemorySnapshot(id: string): void {
  KONVA_MEMORY_REGISTRY.delete(id)
}

export function getMiniatureCacheStats(): SpriteCacheStats {
  return SPRITE_CACHE.stats()
}

export function clearMiniatureSpriteCache(): void {
  SPRITE_CACHE.clear()
}

export function clearAllMiniatureCaches(): void {
  SPRITE_CACHE.clear()
  miniatureAtlas.clear()
}

export function getMiniatureMemoryReport(): MiniatureMemoryReport {
  const atlases = miniatureAtlas.getStats()
  const sprites = SPRITE_CACHE.stats()
  const stages = Array.from(KONVA_MEMORY_REGISTRY.values())
  let layerCount = 0
  let backingStoreBytes = 0
  let cachedNodeBytes = 0

  for (const st of stages) {
    layerCount += st.layerCount
    backingStoreBytes += st.backingStoreBytes
    cachedNodeBytes += st.cachedNodeBytes
  }

  const konvaTotalBytes = backingStoreBytes + cachedNodeBytes
  return {
    timestampMs: Date.now(),
    atlases,
    sprites,
    konva: {
      stageCount: stages.length,
      layerCount,
      backingStoreBytes,
      cachedNodeBytes,
      stages,
    },
    totals: {
      decodedCpuBytes: atlases.decodedBytes + sprites.totalRgbaBytes + konvaTotalBytes,
      estimatedGpuBytesWithMipmaps:
        atlases.gpuBytesWithMipmaps + sprites.totalRgbaBytes + konvaTotalBytes,
    },
  }
}

if (typeof window !== 'undefined') {
  try {
    Object.defineProperty(window, '__PASA_MEMORY__', {
      configurable: true,
      get: () => getMiniatureMemoryReport(),
    })
  } catch {
    // Ignore read-only environments
  }
}

export function resolveReadyAtlasSprite(params: {
  pieceSet: PieceSetId
  type: PieceType
  controllerColor: PlayerColor
}): ReadyAtlasSprite | null {
  return miniatureAtlas.getReadySprite(params.pieceSet, params.controllerColor, params.type)
}

function renderProceduralCanvas(params: {
  pieceSet: PieceSetId
  type: PieceType
  controllerColor: PlayerColor
  originColor: PlayerColor
  isDormant?: boolean
  bucketPx: SpriteBucketPx
}): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = params.bucketPx
  canvas.height = params.bucketPx
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const { projected, outlineColor } = projectMiniatureTriangles({
    type: params.type,
    pieceSet: params.pieceSet,
    controllerColor: params.controllerColor,
    originColor: params.originColor,
    pixelSize: params.bucketPx,
  })

  // Grounded contact shadow ellipse under plinth
  ctx.save()
  ctx.fillStyle = 'rgba(12, 9, 7, 0.36)'
  ctx.beginPath()
  ctx.ellipse(
    params.bucketPx * 0.5,
    params.bucketPx * 0.855,
    params.bucketPx * 0.31,
    params.bucketPx * 0.095,
    0,
    0,
    Math.PI * 2,
  )
  ctx.fill()
  ctx.restore()

  // Pass 1: crisp outer silhouette stroke (2px equivalent at bucket scale)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = outlineColor
  ctx.lineWidth = Math.max(1.8, params.bucketPx * 0.025)
  for (const t of projected) {
    ctx.beginPath()
    ctx.moveTo(t.ax, t.ay)
    ctx.lineTo(t.bx, t.by)
    ctx.lineTo(t.cx, t.cy)
    ctx.closePath()
    ctx.stroke()
  }
  ctx.restore()

  // Pass 2: Blinn-Phong shaded 3D triangles (with hairline seam fill)
  ctx.save()
  ctx.lineJoin = 'round'
  for (const t of projected) {
    ctx.beginPath()
    ctx.moveTo(t.ax, t.ay)
    ctx.lineTo(t.bx, t.by)
    ctx.lineTo(t.cx, t.cy)
    ctx.closePath()
    ctx.fillStyle = t.fill
    ctx.fill()
    ctx.strokeStyle = t.fill
    ctx.lineWidth = 0.55
    ctx.stroke()
  }
  ctx.restore()

  // Dormant brass stasis ring
  if (params.isDormant) {
    ctx.save()
    ctx.strokeStyle = PIECE_PALETTE.dormantBrass
    ctx.lineWidth = Math.max(1.8, params.bucketPx * 0.024)
    ctx.setLineDash([params.bucketPx * 0.055, params.bucketPx * 0.035])
    ctx.beginPath()
    ctx.ellipse(
      params.bucketPx * 0.5,
      params.bucketPx * 0.82,
      params.bucketPx * 0.34,
      params.bucketPx * 0.11,
      0,
      0,
      Math.PI * 2,
    )
    ctx.stroke()
    ctx.restore()
  }

  return canvas
}

export function renderMiniatureCanvas(params: {
  pieceSet: PieceSetId
  type: PieceType
  controllerColor: PlayerColor
  originColor: PlayerColor
  isDormant?: boolean
  bucketPx: SpriteBucketPx
  forceProcedural?: boolean
}): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const key = buildMiniatureCacheKey(params)
  const atlasSprite = params.forceProcedural ? null : resolveReadyAtlasSprite(params)
  const hit = SPRITE_CACHE.get(key)

  if (hit) {
    // Return cached atlas slice immediately, or cached procedural if atlas isn't ready / forced
    if (hit.source === 'atlas' || !atlasSprite || params.forceProcedural) {
      return hit.canvas
    }
  }

  if (atlasSprite) {
    const sliced = sliceAtlasCellToCanvas({
      sprite: atlasSprite,
      bucketPx: params.bucketPx,
      controllerColor: params.controllerColor,
      originColor: params.originColor,
      isDormant: params.isDormant,
    })
    if (sliced) {
      SPRITE_CACHE.set(key, sliced, 'atlas')
      return sliced
    }
  }

  const proceduralCanvas = renderProceduralCanvas(params)
  if (!proceduralCanvas) return null
  SPRITE_CACHE.set(key, proceduralCanvas, 'procedural')
  return proceduralCanvas
}

export function getMiniatureDataUrlWithSource(params: {
  pieceSet: PieceSetId
  type: PieceType
  controllerColor: PlayerColor
  originColor: PlayerColor
  isDormant?: boolean
  bucketPx?: SpriteBucketPx
  forceProcedural?: boolean
}): { dataUrl: string | null; source: MiniatureSpriteSource } {
  const bucketPx = params.bucketPx ?? 96
  const key = buildMiniatureCacheKey({ ...params, bucketPx })
  const atlasSprite = params.forceProcedural ? null : resolveReadyAtlasSprite(params)
  const hit = SPRITE_CACHE.get(key)

  if (hit?.dataUrl) {
    if (hit.source === 'atlas' || !atlasSprite || params.forceProcedural) {
      return { dataUrl: hit.dataUrl, source: hit.source }
    }
  }

  const canvas = renderMiniatureCanvas({ ...params, bucketPx })
  if (!canvas) return { dataUrl: null, source: 'procedural' }
  const entry = SPRITE_CACHE.get(key)
  if (entry?.dataUrl) {
    return { dataUrl: entry.dataUrl, source: entry.source }
  }
  const url = canvas.toDataURL('image/png')
  if (entry) entry.dataUrl = url
  return { dataUrl: url, source: entry?.source ?? 'procedural' }
}

export function getMiniatureDataUrl(params: {
  pieceSet: PieceSetId
  type: PieceType
  controllerColor: PlayerColor
  originColor: PlayerColor
  isDormant?: boolean
  bucketPx?: SpriteBucketPx
  forceProcedural?: boolean
}): string | null {
  return getMiniatureDataUrlWithSource(params).dataUrl
}

