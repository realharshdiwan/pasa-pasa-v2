import type { PieceType } from '@pasa/engine'

export type Vec3 = readonly [number, number, number]

export type MeshSurfaceGroup =
  | 'plinth'
  | 'originCollar'
  | 'body'
  | 'armorTrim'
  | 'ivory'
  | 'crest'

export interface MeshTriangle {
  a: Vec3
  b: Vec3
  c: Vec3
  group: MeshSurfaceGroup
}

export interface MiniatureMesh3D {
  type: PieceType
  triangles: MeshTriangle[]
  boundsMinY: number
  boundsMaxY: number
  height: number
}

function addTri(
  tris: MeshTriangle[],
  a: Vec3,
  b: Vec3,
  c: Vec3,
  group: MeshSurfaceGroup,
): void {
  tris.push({ a, b, c, group })
}

function addQuad(
  tris: MeshTriangle[],
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  group: MeshSurfaceGroup,
): void {
  addTri(tris, p0, p1, p2, group)
  addTri(tris, p0, p2, p3, group)
}

/**
 * Generates a closed 3D solid of revolution (lathe) around the Y axis.
 */
function addLathe(
  tris: MeshTriangle[],
  profile: Array<{ y: number; r: number; group?: MeshSurfaceGroup }>,
  segments: number,
  defaultGroup: MeshSurfaceGroup,
  offsetX = 0,
  offsetZ = 0,
): void {
  const ringPts: Vec3[][] = profile.map(({ y, r }) => {
    const pts: Vec3[] = []
    for (let i = 0; i < segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2
      pts.push([offsetX + Math.cos(theta) * r, y, offsetZ + Math.sin(theta) * r])
    }
    return pts
  })

  for (let p = 0; p < profile.length - 1; p += 1) {
    const g = profile[p + 1].group ?? profile[p].group ?? defaultGroup
    const r0 = ringPts[p]
    const r1 = ringPts[p + 1]
    for (let i = 0; i < segments; i += 1) {
      const next = (i + 1) % segments
      addQuad(tris, r0[i], r0[next], r1[next], r1[i], g)
    }
  }

  // Cap top if radius > 0.005
  const top = profile[profile.length - 1]
  if (top.r > 0.005) {
    const center: Vec3 = [offsetX, top.y, offsetZ]
    const topRing = ringPts[ringPts.length - 1]
    const g = top.group ?? defaultGroup
    for (let i = 0; i < segments; i += 1) {
      const next = (i + 1) % segments
      addTri(tris, topRing[i], topRing[next], center, g)
    }
  }
}

/**
 * Generates an axis-oriented or tapered 3D box prism centered at (cx, yBottom..yTop, cz).
 */
function addTaperedBox(
  tris: MeshTriangle[],
  params: {
    cx?: number
    cz?: number
    y0: number
    y1: number
    rx0: number
    rz0: number
    rx1?: number
    rz1?: number
    group: MeshSurfaceGroup
  },
): void {
  const cx = params.cx ?? 0
  const cz = params.cz ?? 0
  const rx0 = params.rx0
  const rz0 = params.rz0
  const rx1 = params.rx1 ?? rx0
  const rz1 = params.rz1 ?? rz0
  const { y0, y1, group } = params

  const b0: Vec3 = [cx - rx0, y0, cz - rz0]
  const b1: Vec3 = [cx + rx0, y0, cz - rz0]
  const b2: Vec3 = [cx + rx0, y0, cz + rz0]
  const b3: Vec3 = [cx - rx0, y0, cz + rz0]

  const t0: Vec3 = [cx - rx1, y1, cz - rz1]
  const t1: Vec3 = [cx + rx1, y1, cz - rz1]
  const t2: Vec3 = [cx + rx1, y1, cz + rz1]
  const t3: Vec3 = [cx - rx1, y1, cz + rz1]

  addQuad(tris, b0, b1, t1, t0, group)
  addQuad(tris, b1, b2, t2, t1, group)
  addQuad(tris, b2, b3, t3, t2, group)
  addQuad(tris, b3, b0, t0, t3, group)
  addQuad(tris, t0, t1, t2, t3, group)
}

/**
 * Generates an extruded 3D swept prism along an XY centerline profile with thickness +/-zHalf.
 */
function addExtrudedProfile(
  tris: MeshTriangle[],
  pointsXY: ReadonlyArray<readonly [number, number]>,
  zFront: number,
  zBack: number,
  group: MeshSurfaceGroup,
): void {
  const n = pointsXY.length
  if (n < 3) return
  let cx = 0
  let cy = 0
  for (const [x, y] of pointsXY) {
    cx += x
    cy += y
  }
  cx /= n
  cy /= n
  const frontCenter: Vec3 = [cx, cy, zFront]
  const backCenter: Vec3 = [cx, cy, zBack]

  for (let i = 0; i < n; i += 1) {
    const next = (i + 1) % n
    const [x0, y0] = pointsXY[i]
    const [x1, y1] = pointsXY[next]
    const f0: Vec3 = [x0, y0, zFront]
    const f1: Vec3 = [x1, y1, zFront]
    const b0: Vec3 = [x0, y0, zBack]
    const b1: Vec3 = [x1, y1, zBack]

    // Side bevel wall
    addQuad(tris, b0, b1, f1, f0, group)
    // Front & back fan
    addTri(tris, f0, f1, frontCenter, group)
    addTri(tris, b1, b0, backCenter, group)
  }
}

function addSharedBasePedestal(tris: MeshTriangle[], radius = 0.36): void {
  addLathe(
    tris,
    [
      { y: 0.0, r: radius, group: 'plinth' },
      { y: 0.055, r: radius * 0.98, group: 'plinth' },
      { y: 0.085, r: radius * 0.88, group: 'plinth' },
      { y: 0.105, r: radius * 0.82, group: 'originCollar' },
      { y: 0.145, r: radius * 0.72, group: 'originCollar' },
      { y: 0.16, r: radius * 0.54, group: 'body' },
    ],
    14,
    'plinth',
  )
}

function buildRajaMesh(): MeshTriangle[] {
  const tris: MeshTriangle[] = []
  addSharedBasePedestal(tris, 0.37)

  // Fluted royal pavilion sanctum core + 4 outer corner pillars
  addLathe(
    tris,
    [
      { y: 0.16, r: 0.21, group: 'body' },
      { y: 0.44, r: 0.17, group: 'body' },
      { y: 0.48, r: 0.25, group: 'armorTrim' },
      { y: 0.54, r: 0.27, group: 'armorTrim' },
    ],
    12,
    'body',
  )

  // 6 carved pavilion pillars around sanctum
  for (let i = 0; i < 6; i += 1) {
    const theta = (i / 6) * Math.PI * 2 + 0.25
    const px = Math.cos(theta) * 0.21
    const pz = Math.sin(theta) * 0.21
    addTaperedBox(tris, {
      cx: px,
      cz: pz,
      y0: 0.16,
      y1: 0.5,
      rx0: 0.032,
      rz0: 0.032,
      rx1: 0.026,
      rz1: 0.026,
      group: 'crest',
    })
  }

  // Tiered Chhatri Lotus Dome + Royal Kalasha Finial (Tallest Piece: y = 1.00)
  addLathe(
    tris,
    [
      { y: 0.54, r: 0.28, group: 'armorTrim' },
      { y: 0.62, r: 0.27, group: 'body' },
      { y: 0.72, r: 0.22, group: 'body' },
      { y: 0.81, r: 0.13, group: 'crest' },
      { y: 0.86, r: 0.045, group: 'armorTrim' },
      { y: 0.92, r: 0.068, group: 'crest' },
      { y: 1.0, r: 0.008, group: 'crest' },
    ],
    14,
    'body',
  )

  return tris
}

function buildGajaMesh(): MeshTriangle[] {
  const tris: MeshTriangle[] = []
  addSharedBasePedestal(tris, 0.36)

  // Four sturdy elephant pillar legs
  for (const [lx, lz] of [
    [-0.14, 0.09],
    [0.1, 0.09],
    [-0.14, -0.09],
    [0.1, -0.09],
  ] as const) {
    addTaperedBox(tris, {
      cx: lx,
      cz: lz,
      y0: 0.15,
      y1: 0.36,
      rx0: 0.06,
      rz0: 0.055,
      rx1: 0.065,
      rz1: 0.06,
      group: 'body',
    })
  }

  // Sculpted elephant barrel torso
  addTaperedBox(tris, {
    cx: -0.02,
    cz: 0,
    y0: 0.29,
    y1: 0.57,
    rx0: 0.22,
    rz0: 0.16,
    rx1: 0.21,
    rz1: 0.15,
    group: 'body',
  })

  // Armored caparison blanket draped over back
  addTaperedBox(tris, {
    cx: -0.04,
    cz: 0,
    y0: 0.42,
    y1: 0.585,
    rx0: 0.16,
    rz0: 0.175,
    rx1: 0.15,
    rz1: 0.165,
    group: 'armorTrim',
  })

  // Sculpted domed head + armored ear shields
  addTaperedBox(tris, {
    cx: 0.2,
    cz: 0,
    y0: 0.37,
    y1: 0.61,
    rx0: 0.11,
    rz0: 0.125,
    rx1: 0.095,
    rz1: 0.11,
    group: 'body',
  })
  addTaperedBox(tris, {
    cx: 0.15,
    cz: 0.14,
    y0: 0.4,
    y1: 0.57,
    rx0: 0.055,
    rz0: 0.022,
    group: 'armorTrim',
  })
  addTaperedBox(tris, {
    cx: 0.15,
    cz: -0.14,
    y0: 0.4,
    y1: 0.57,
    rx0: 0.055,
    rz0: 0.022,
    group: 'armorTrim',
  })

  // Raised curved trunk (extruded 3D arc)
  addExtrudedProfile(
    tris,
    [
      [0.27, 0.48],
      [0.36, 0.46],
      [0.41, 0.54],
      [0.39, 0.64],
      [0.34, 0.63],
      [0.35, 0.54],
      [0.29, 0.52],
    ],
    0.045,
    -0.045,
    'body',
  )

  // Twin curved 3D Ivory Tusks
  for (const zSign of [1, -1]) {
    addExtrudedProfile(
      tris,
      [
        [0.27, 0.39],
        [0.38, 0.38],
        [0.44, 0.45],
        [0.37, 0.42],
        [0.28, 0.42],
      ],
      zSign * 0.068 + 0.018,
      zSign * 0.068 - 0.018,
      'ivory',
    )
  }

  // Royal Howdah Turret on Elephant's Back (y = 0.89)
  addTaperedBox(tris, {
    cx: -0.04,
    cz: 0,
    y0: 0.58,
    y1: 0.78,
    rx0: 0.135,
    rz0: 0.125,
    rx1: 0.15,
    rz1: 0.135,
    group: 'crest',
  })
  addLathe(
    tris,
    [
      { y: 0.78, r: 0.125, group: 'armorTrim' },
      { y: 0.84, r: 0.08, group: 'crest' },
      { y: 0.89, r: 0.01, group: 'crest' },
    ],
    10,
    'crest',
    -0.04,
    0,
  )

  return tris
}

function buildAshvaMesh(): MeshTriangle[] {
  const tris: MeshTriangle[] = []
  addSharedBasePedestal(tris, 0.35)

  // Muscular equine chest & swept neck
  addExtrudedProfile(
    tris,
    [
      [-0.17, 0.16],
      [0.16, 0.16],
      [0.19, 0.36],
      [0.12, 0.56],
      [0.26, 0.62],
      [0.23, 0.72],
      [0.05, 0.81],
      [-0.08, 0.89],
      [-0.12, 0.77],
      [-0.2, 0.62],
      [-0.21, 0.39],
    ],
    0.115,
    -0.115,
    'body',
  )

  // Sculpted tapered muzzle front & bridle armor
  addTaperedBox(tris, {
    cx: 0.18,
    cz: 0,
    y0: 0.61,
    y1: 0.73,
    rx0: 0.1,
    rz0: 0.075,
    rx1: 0.065,
    rz1: 0.058,
    group: 'body',
  })
  addTaperedBox(tris, {
    cx: 0.05,
    cz: 0,
    y0: 0.33,
    y1: 0.49,
    rx0: 0.145,
    rz0: 0.13,
    group: 'armorTrim',
  })

  // Carapace dorsal mane ridge crest (5 sculpted notches)
  addExtrudedProfile(
    tris,
    [
      [-0.18, 0.34],
      [-0.25, 0.51],
      [-0.23, 0.66],
      [-0.16, 0.79],
      [-0.1, 0.9],
      [-0.03, 0.82],
      [-0.12, 0.67],
      [-0.15, 0.44],
    ],
    0.042,
    -0.042,
    'crest',
  )

  // Twin pointed ears
  for (const zSign of [1, -1]) {
    addTaperedBox(tris, {
      cx: -0.02,
      cz: zSign * 0.065,
      y0: 0.8,
      y1: 0.91,
      rx0: 0.035,
      rz0: 0.022,
      rx1: 0.01,
      rz1: 0.01,
      group: 'armorTrim',
    })
  }

  return tris
}

function buildNaukaMesh(): MeshTriangle[] {
  const tris: MeshTriangle[] = []
  addSharedBasePedestal(tris, 0.35)

  // Curved lofted river-galley hull (keel -> gunwale -> raised prow & stern)
  addExtrudedProfile(
    tris,
    [
      [-0.24, 0.17],
      [0.24, 0.17],
      [0.37, 0.31],
      [0.41, 0.43],
      [0.3, 0.36],
      [-0.3, 0.36],
      [-0.41, 0.45],
      [-0.37, 0.31],
    ],
    0.145,
    -0.145,
    'body',
  )

  // Gold/trim gunwale rail along deck
  addTaperedBox(tris, {
    cx: 0,
    cz: 0,
    y0: 0.34,
    y1: 0.385,
    rx0: 0.29,
    rz0: 0.155,
    group: 'armorTrim',
  })

  // Central cylindrical 3D mast
  addLathe(
    tris,
    [
      { y: 0.38, r: 0.032, group: 'armorTrim' },
      { y: 0.86, r: 0.022, group: 'armorTrim' },
    ],
    8,
    'armorTrim',
  )

  // Primary billowing 3D main lateen sail (catching upper-left key light)
  addExtrudedProfile(
    tris,
    [
      [-0.02, 0.41],
      [0.28, 0.43],
      [0.19, 0.64],
      [-0.01, 0.82],
    ],
    0.095,
    0.035,
    'ivory',
  )

  // Secondary aft sail
  addExtrudedProfile(
    tris,
    [
      [-0.27, 0.42],
      [-0.04, 0.41],
      [-0.04, 0.72],
      [-0.2, 0.59],
    ],
    0.065,
    0.015,
    'crest',
  )

  return tris
}

function buildPadatiMesh(): MeshTriangle[] {
  const tris: MeshTriangle[] = []
  addSharedBasePedestal(tris, 0.32)

  // Compact sentinel torso armor
  addLathe(
    tris,
    [
      { y: 0.15, r: 0.18, group: 'body' },
      { y: 0.36, r: 0.19, group: 'body' },
      { y: 0.43, r: 0.13, group: 'armorTrim' },
    ],
    12,
    'body',
  )

  // Angled kite dhal shield on front-right shoulder
  addExtrudedProfile(
    tris,
    [
      [0.02, 0.19],
      [0.2, 0.23],
      [0.21, 0.43],
      [0.02, 0.45],
    ],
    0.165,
    0.115,
    'armorTrim',
  )

  // Crested sentinel helm + spear finial tip (Shortest piece: y = 0.72)
  addLathe(
    tris,
    [
      { y: 0.43, r: 0.125, group: 'body' },
      { y: 0.56, r: 0.135, group: 'body' },
      { y: 0.64, r: 0.085, group: 'crest' },
      { y: 0.72, r: 0.012, group: 'crest' },
    ],
    12,
    'body',
  )

  return tris
}

const MESH_BUILDERS: Record<PieceType, () => MeshTriangle[]> = {
  raja: buildRajaMesh,
  gaja: buildGajaMesh,
  ashva: buildAshvaMesh,
  nauka: buildNaukaMesh,
  padati: buildPadatiMesh,
}

const MESH_CACHE = new Map<PieceType, MiniatureMesh3D>()

/**
 * Returns the canonical 3D triangle mesh for one of the 5 Pasa divisions.
 * Strictly cached in memory once per piece type.
 */
export function getMasterMiniatureMesh(type: PieceType): MiniatureMesh3D {
  const cached = MESH_CACHE.get(type)
  if (cached) return cached

  const triangles = MESH_BUILDERS[type]()
  let minY = Infinity
  let maxY = -Infinity
  for (const t of triangles) {
    for (const v of [t.a, t.b, t.c]) {
      if (v[1] < minY) minY = v[1]
      if (v[1] > maxY) maxY = v[1]
    }
  }
  const mesh: MiniatureMesh3D = {
    type,
    triangles,
    boundsMinY: minY,
    boundsMaxY: maxY,
    height: maxY - minY,
  }
  MESH_CACHE.set(type, mesh)
  return mesh
}
