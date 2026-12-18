// Shared world definition. The terrain functions here are mirrored in GLSL (see gl/glsl.ts).
export const world = { hx: 30, hz: 17, aspect: 30 / 17, version: 0, nx: 0, nz: 0 }

export type DecorKind = 'rock' | 'brain' | 'branch' | 'table' | 'grass'
export interface DecorItem {
  kind: DecorKind
  x: number
  z: number
  s: number
  rot: number
  color: [number, number, number]
}
export interface Obstacle {
  x: number
  z: number
  r: number
}

export const decor: DecorItem[] = []
export const obstacles: Obstacle[] = []

const S = Math.sin
export function shoreFieldQ(qx: number, qz: number) {
  return qx + qz + 1.22 + 0.07 * S(qz * 9 + 1.3) + 0.05 * S(qx * 13 + 0.5) + 0.03 * S((qx - qz) * 25)
}
export function shoreFieldW(x: number, z: number) {
  return shoreFieldQ(x / world.hx, z / world.hz)
}
export function depthFromSd(sd: number) {
  const x = Math.min(Math.max(sd / 2.6, 0), 1)
  const t = x * x * (3 - 2 * x)
  return 0.12 + 10 * Math.pow(t, 1.35)
}
export function localDepth(x: number, z: number) {
  return depthFromSd(shoreFieldW(x, z))
}
/** approximate world-space distance to the waterline; unit normal (pointing to the sea) in world.nx/nz */
export function shoreDist(x: number, z: number) {
  const e = 0.5
  const s = shoreFieldW(x, z)
  const gx = (shoreFieldW(x + e, z) - shoreFieldW(x - e, z)) / (2 * e)
  const gz = (shoreFieldW(x, z + e) - shoreFieldW(x, z - e)) / (2 * e)
  const g = Math.hypot(gx, gz) || 1e-6
  world.nx = gx / g
  world.nz = gz / g
  return s / g
}

function mulberry32(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CORAL_PALETTE: [number, number, number][] = [
  [0.95, 0.52, 0.42],
  [0.78, 0.5, 0.85],
  [0.93, 0.8, 0.38],
  [0.35, 0.78, 0.7],
  [0.95, 0.62, 0.7],
]

export function layoutReef() {
  decor.length = 0
  obstacles.length = 0
  const rng = mulberry32(11)
  const { hx, hz } = world
  const clusters: [number, number, number][] = [
    [0.52, 0.3, 0.2],
    [-0.42, 0.58, 0.16],
    [0.76, -0.46, 0.17],
    [-0.02, 0.86, 0.14],
    [0.2, -0.82, 0.15],
    [-0.78, 0.1, 0.12],
  ]
  const TAU = Math.PI * 2
  for (const [cx, cz, cr] of clusters) {
    const X = cx * hx
    const Z = cz * hz
    const R = cr * hz * 2
    const n = 10 + Math.floor(rng() * 6)
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU
      const rr = Math.sqrt(rng()) * R
      const x = X + Math.cos(a) * rr * 1.3
      const z = Z + Math.sin(a) * rr
      if (shoreFieldW(x, z) < 0.55) continue
      const k = rng()
      let kind: DecorKind
      let s: number
      let color: [number, number, number]
      if (k < 0.24) {
        kind = 'rock'
        s = 0.75 + rng() * 1.0
        const g = 0.8 + rng() * 0.4
        color = [0.36 * g, 0.34 * g, 0.31 * g]
      } else if (k < 0.46) {
        kind = 'brain'
        s = 0.65 + rng() * 0.5
        color = CORAL_PALETTE[Math.floor(rng() * CORAL_PALETTE.length)]
      } else if (k < 0.78) {
        kind = 'branch'
        s = 0.9 + rng() * 0.7
        color = CORAL_PALETTE[Math.floor(rng() * CORAL_PALETTE.length)]
      } else {
        kind = 'table'
        s = 0.8 + rng() * 0.7
        const g = 0.85 + rng() * 0.3
        color = [0.72 * g, 0.64 * g, 0.48 * g]
      }
      decor.push({ kind, x, z, s, rot: rng() * TAU, color })
      obstacles.push({ x, z, r: s * (kind === 'rock' ? 0.95 : kind === 'table' ? 0.95 : 0.8) })
    }
  }
  // seagrass tufts across the mid-depth flats
  for (let i = 0; i < 70; i++) {
    const x = (rng() * 2.3 - 1.15) * hx
    const z = (rng() * 2.3 - 1.15) * hz
    const sd = shoreFieldW(x, z)
    if (sd < 0.6) continue
    if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1)) continue
    const g = 0.8 + rng() * 0.4
    decor.push({ kind: 'grass', x, z, s: 0.8 + rng() * 0.7, rot: rng() * TAU, color: [0.18 * g, 0.42 * g, 0.2 * g] })
  }
}

export function setWorldAspect(aspect: number) {
  if (aspect >= 1.5) {
    world.hz = 17
    world.hx = 17 * aspect
  } else {
    world.hx = 25.5
    world.hz = 25.5 / aspect
  }
  world.aspect = aspect
  world.version++
  layoutReef()
}
layoutReef()

export const flow = { x: 0, z: 0 }
export function flowAt(x: number, z: number, t: number) {
  const a = Math.sin(z * 0.09 + t * 0.11) + 0.6 * Math.sin(x * 0.13 - t * 0.07 + 1.7)
  const b = Math.cos(x * 0.08 + t * 0.09) + 0.6 * Math.sin(z * 0.15 + t * 0.06 + 0.4)
  flow.x = 0.45 + 0.5 * a
  flow.z = 0.15 + 0.4 * b
}
