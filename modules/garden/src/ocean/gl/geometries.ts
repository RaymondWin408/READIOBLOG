import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type V3 = [number, number, number]
type Hint = V3 | ((c: V3) => V3)

/**
 * Tiny mesh builder. Every vertex carries
 *   aInfo  (vec4): part id and per-species parameters used by the deformation shaders
 *   aJoint (vec3): pivot for articulated parts (turtle flippers)
 */
class MB {
  P: number[] = []
  I: number[] = []
  J: number[] = []
  F: number[] = []

  v(p: V3, info: number[] = [], j: V3 = [0, 0, 0]) {
    this.P.push(p[0], p[1], p[2])
    this.I.push(info[0] ?? 0, info[1] ?? 0, info[2] ?? 0, info[3] ?? 0)
    this.J.push(j[0], j[1], j[2])
    return this.P.length / 3 - 1
  }

  private tri(a: number, b: number, c: number, hint: Hint) {
    const P = this.P
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2]
    const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2]
    const cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2]
    const e1: V3 = [bx - ax, by - ay, bz - az]
    const e2: V3 = [cx - ax, cy - ay, cz - az]
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const h = typeof hint === 'function' ? hint([(ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3]) : hint
    if (n[0] * h[0] + n[1] * h[1] + n[2] * h[2] < 0) this.F.push(a, c, b)
    else this.F.push(a, b, c)
  }

  grid(
    nu: number,
    nv: number,
    f: (u: number, v: number) => V3,
    info?: (u: number, v: number) => number[],
    joint?: V3,
    hint: Hint = [0, 1, 0],
  ) {
    const base = this.P.length / 3
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = i / nu
        const v = j / nv
        this.v(f(u, v), info ? info(u, v) : [], joint)
      }
    const id = (i: number, j: number) => base + i * (nv + 1) + j
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        this.tri(id(i, j), id(i + 1, j), id(i, j + 1), hint)
        this.tri(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1), hint)
      }
  }

  ellipsoid(c: V3, r: V3, info: number[], joint: V3 = [0, 0, 0], nu = 12, nv = 10) {
    this.grid(
      nu,
      nv,
      (u, v) => {
        const th = u * Math.PI
        const ph = v * Math.PI * 2
        return [c[0] + r[0] * Math.cos(th), c[1] + r[1] * Math.sin(th) * Math.cos(ph), c[2] + r[2] * Math.sin(th) * Math.sin(ph)]
      },
      () => info,
      joint,
      (p) => [p[0] - c[0], p[1] - c[1], p[2] - c[2]],
    )
  }

  build() {
    let g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3))
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.I, 4))
    g.setAttribute('aJoint', new THREE.Float32BufferAttribute(this.J, 3))
    g.setIndex(this.F)
    g = mergeVertices(g, 1e-4)
    g.computeVertexNormals()
    return g
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const PI = Math.PI

// ---------------------------------------------------------------- manta
export function mantaGeometry() {
  const m = new MB()
  const le = (a: number) => 0.4 - 0.46 * Math.pow(a, 1.5) + 0.1 * Math.exp(-Math.pow((a - 0.13) / 0.05, 2))
  const te = (a: number) => -0.38 + 0.32 * Math.pow(a, 2.2)
  const thick = (a: number) => 0.075 * Math.pow(Math.max(1 - Math.pow(a, 1.5), 0), 1.4) + 0.006 + 0.06 * Math.exp(-Math.pow(a / 0.18, 2))
  m.grid(64, 14, (u, v) => {
    const s = -1 + 2 * u
    const a = Math.abs(s)
    return [mix(te(a), le(a), v), thick(a) * Math.pow(Math.sin(PI * v), 0.7), s]
  })
  // long whip tail
  m.grid(
    16,
    2,
    (u, v) => {
      const w = 0.03 * Math.pow(1 - u, 0.8) + 0.004
      const k = v * 2 - 1
      return [-0.38 - 1.95 * u, 0.012 * (1 - u) * (1 - Math.abs(k)) + 0.004, k * w]
    },
    (u) => [1, u, 0, 0],
  )
  return m.build()
}

// ---------------------------------------------------------------- stingray
export function rayGeometry() {
  const m = new MB()
  const g = (a: number) => Math.pow(Math.max(1 - Math.pow(a, 2.2), 0), 0.5)
  const le = (a: number) => 0.12 + 0.52 * g(a) + 0.1 * Math.pow(1 - a, 4)
  const te = (a: number) => 0.12 - 0.5 * g(a)
  const thick = (a: number) => 0.06 * Math.pow(Math.max(1 - a * a, 0), 0.9) + 0.006 + 0.04 * Math.exp(-Math.pow(a / 0.25, 2))
  m.grid(48, 12, (u, v) => {
    const s = -1 + 2 * u
    const a = Math.abs(s)
    return [mix(te(a), le(a), v), thick(a) * Math.pow(Math.sin(PI * v), 0.7), s * 0.95]
  })
  m.grid(
    14,
    2,
    (u, v) => {
      const w = 0.032 * Math.pow(1 - u, 0.7) + 0.003
      const k = v * 2 - 1
      return [-0.36 - 1.9 * u, 0.012 * (1 - u) * (1 - Math.abs(k)) + 0.004, k * w]
    },
    (u) => [1, u, 0, 0],
  )
  return m.build()
}

// ---------------------------------------------------------------- fish
export function fishGeometry() {
  const m = new MB()
  const prof = (t: number) => 0.16 * Math.pow(Math.sin(PI * Math.pow(t, 0.7)), 0.8) + 0.03 * t
  m.grid(
    24,
    12,
    (u, v) => {
      const x = 0.5 - u
      const r = prof(u)
      const a = v * PI * 2
      return [x, r * 1.15 * Math.cos(a), r * 0.78 * Math.sin(a)]
    },
    () => [0, 0, 0, 0],
    undefined,
    (c) => [0, c[1], c[2]],
  )
  // forked tail fin
  m.grid(
    8,
    6,
    (u, v) => {
      const k = v * 2 - 1
      const spread = 0.025 + 0.2 * Math.pow(u, 0.85)
      return [-0.49 - 0.3 * u + 0.1 * (1 - Math.abs(k)) * u, 0.002, k * spread]
    },
    (u) => [1, u, 0, 0],
  )
  // dorsal fin
  m.grid(
    8,
    3,
    (u, v) => {
      const x = 0.28 - 0.5 * u
      const h = 0.1 * Math.sin(PI * Math.pow(u, 0.8)) * v
      return [x, prof(0.5 - x + 0.02) * 1.1 + h * 1.0, 0]
    },
    () => [2, 0, 0, 0],
    undefined,
    [0, 0, 1],
  )
  // pectoral fins
  for (const side of [-1, 1]) {
    m.grid(
      4,
      3,
      (u, v) => {
        const w = 0.07 * Math.sin(PI * (0.2 + 0.7 * v))
        return [0.16 - 0.16 * u - w * 0.5, -0.02, side * (0.1 + 0.15 * v)]
      },
      () => [side > 0 ? 4 : 3, 0, 0, 0],
      undefined,
      [0, 1, 0],
    )
  }
  return m.build()
}

// ---------------------------------------------------------------- turtle
export function turtleGeometry() {
  const m = new MB()
  // shell
  m.grid(
    14,
    40,
    (u, v) => {
      const ang = v * PI * 2
      const rho = u * 1.07
      const ca = Math.cos(ang)
      const rx = 0.5 * (ca < 0 ? 1 - 0.1 * ca * ca : 1)
      const x = rho * rx * ca
      const z = rho * 0.42 * Math.sin(ang)
      let y = rho <= 1 ? 0.2 * Math.pow(Math.max(1 - rho * rho, 0), 0.55) : -(rho - 1) * 1.6
      y += 0.02 * Math.exp(-Math.pow(z / 0.09, 2)) * (rho <= 1 ? 1 : 0)
      return [x, y, z]
    },
    () => [0, 0, 0, 0],
    undefined,
    [0, 1, 0],
  )
  // head + neck
  m.ellipsoid([0.6, 0.03, 0], [0.14, 0.07, 0.09], [1, 0, 0, 0], [0.42, 0, 0], 12, 10)
  m.ellipsoid([0.48, 0.03, 0], [0.12, 0.055, 0.07], [1, 0, 0, 0], [0.42, 0, 0], 8, 8)
  m.ellipsoid([-0.54, 0.0, 0], [0.09, 0.025, 0.03], [6, 0, 0, 0], [-0.46, 0, 0], 6, 6)
  // flippers: id 2/3 = front L/R, 4/5 = rear L/R
  const flipper = (id: number, J: V3, dir: V3, L: number, W: number) => {
    const len = Math.hypot(dir[0], dir[2])
    const d: V3 = [dir[0] / len, 0, dir[2] / len]
    const perp: V3 = [-d[2], 0, d[0]]
    m.grid(
      10,
      4,
      (u, v) => {
        const w = W * (0.35 + 0.65 * Math.sin(PI * (u * 0.85 + 0.05))) * (1 - 0.4 * u)
        const k = v * 2 - 1
        return [J[0] + d[0] * L * u + perp[0] * k * w, 0.012 * (1 - Math.abs(k)) * (1 - u) + 0.004, J[2] + d[2] * L * u + perp[2] * k * w]
      },
      () => [id, 0, 0, 0],
      J,
      [0, 1, 0],
    )
  }
  flipper(2, [0.26, 0, -0.3], [-0.3, 0, -1], 0.58, 0.1)
  flipper(3, [0.26, 0, 0.3], [-0.3, 0, 1], 0.58, 0.1)
  flipper(4, [-0.28, 0, -0.25], [-0.6, 0, -0.8], 0.3, 0.075)
  flipper(5, [-0.28, 0, 0.25], [-0.6, 0, 0.8], 0.3, 0.075)
  return m.build()
}

// ---------------------------------------------------------------- jellyfish
export function jellyGeometry() {
  const m = new MB()
  // bell. aInfo.y = 0 (apex) .. 1 (rim)
  m.grid(
    16,
    36,
    (u, v) => {
      const th = u * 1.75
      const ph = v * PI * 2
      const r = Math.sin(th) * (1 + 0.1 * Math.sin(th * 2))
      return [r * Math.cos(ph), 0.62 * Math.cos(th), r * Math.sin(ph)]
    },
    (u) => [0, u, 0, 0],
    undefined,
    (c) => [c[0], c[1] + 0.2, c[2]],
  )
  // four oral arms
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2 + PI / 4
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    m.grid(
      10,
      2,
      (u, v) => {
        const r = 0.06 + 0.58 * u
        const w = (0.075 * Math.sin(PI * (0.1 + 0.8 * u)) + 0.012) * (v * 2 - 1) + 0.025 * Math.sin(u * 16) * (v - 0.5)
        return [dx * r - dz * w, -0.12 - 0.5 * Math.pow(u, 0.8), dz * r + dx * w]
      },
      (u) => [1, u, 0, k],
      undefined,
      [0, 1, 0],
    )
  }
  // rim tentacles
  const NT = 28
  for (let k = 0; k < NT; k++) {
    const a = (k / NT) * PI * 2
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    m.grid(
      10,
      1,
      (u, v) => {
        const r = 0.95 + 0.5 * u
        const w = (v * 2 - 1) * 0.016
        return [dx * r - dz * w, -0.1 - 1.15 * u, dz * r + dx * w]
      },
      (u) => [2, u, 0, k],
      undefined,
      [0, 1, 0],
    )
  }
  return m.build()
}

// ---------------------------------------------------------------- reef decor
function noise3(x: number, y: number, z: number) {
  return Math.sin(x * 3.1 + Math.sin(y * 2.3 + z)) * Math.cos(z * 2.7 + Math.sin(x * 1.9)) * 0.5 + Math.sin(x * 7.3 + y * 5.1 + z * 6.2) * 0.25
}

export function rockGeometry() {
  const g = welded(new THREE.IcosahedronGeometry(1, 3))
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const n = 1 + 0.28 * noise3(x * 1.6, y * 1.6, z * 1.6)
    p.setXYZ(i, x * n, Math.max(y, -0.15) * n * 0.6, z * n)
  }
  g.computeVertexNormals()
  return g
}

export function brainGeometry() {
  const g = welded(new THREE.IcosahedronGeometry(1, 4))
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const groove = Math.sin(x * 16 + Math.sin(y * 11 + z * 9) * 2.4) * 0.035
    const n = 1 + groove + 0.08 * noise3(x * 2, y * 2, z * 2)
    p.setXYZ(i, x * n, Math.max(y, -0.1) * n * 0.7, z * n)
  }
  g.computeVertexNormals()
  return g
}

export function branchGeometry() {
  const parts: THREE.BufferGeometry[] = []
  const add = (len: number, r0: number, r1: number, pos: THREE.Vector3, dir: THREE.Vector3) => {
    const c = new THREE.CylinderGeometry(r1, r0, len, 6, 3)
    c.translate(0, len / 2, 0)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
    c.applyQuaternion(q)
    c.translate(pos.x, pos.y, pos.z)
    parts.push(c)
    return pos.clone().add(dir.clone().normalize().multiplyScalar(len))
  }
  const nMain = 7
  for (let i = 0; i < nMain; i++) {
    const a = (i / nMain) * PI * 2 + (i % 2) * 0.3
    const tilt = 0.45 + (i % 3) * 0.18
    const dir = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt))
    const tip = add(0.75, 0.085, 0.05, new THREE.Vector3(0, 0, 0), dir)
    for (let k = 0; k < 2; k++) {
      const a2 = a + (k ? 0.7 : -0.7)
      const d2 = new THREE.Vector3(Math.cos(a2) * 0.7, 0.8, Math.sin(a2) * 0.7)
      const t2 = add(0.4, 0.045, 0.025, tip.clone().sub(dir.clone().normalize().multiplyScalar(0.25)), d2)
      void t2
    }
  }
  const merged = mergeGeos(parts)
  merged.computeVertexNormals()
  return merged
}

export function tableGeometry() {
  const g = new THREE.CylinderGeometry(1, 0.18, 0.2, 18, 3, true)
  g.translate(0, 0.5, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const a = Math.atan2(z, x)
    const wob = 1 + 0.09 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 11)
    const ridge = y > 0.55 ? 0.015 * Math.sin(Math.hypot(x, z) * 28) : 0
    p.setXYZ(i, x * wob, y + ridge, z * wob)
  }
  const stalk = new THREE.CylinderGeometry(0.14, 0.2, 0.5, 8, 1)
  stalk.translate(0, 0.25, 0)
  const merged = mergeGeos([g, stalk])
  merged.computeVertexNormals()
  return merged
}

export function grassGeometry() {
  const parts: THREE.BufferGeometry[] = []
  const blades = 9
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * PI * 2 + i * 0.4
    const h = 0.8 + (i % 3) * 0.25
    const lean = 0.25 + (i % 4) * 0.12
    const segs = 5
    const pos: number[] = []
    const idx: number[] = []
    for (let s = 0; s <= segs; s++) {
      const t = s / segs
      const w = 0.045 * (1 - t * 0.85)
      const out = lean * t * t * h
      const cx = Math.cos(a) * out
      const cz = Math.sin(a) * out
      const px = -Math.sin(a) * w
      const pz = Math.cos(a) * w
      pos.push(cx - px, t * h, cz - pz, cx + px, t * h, cz + pz)
      if (s < segs) {
        const b = s * 2
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    parts.push(g)
  }
  const merged = mergeGeos(parts)
  merged.computeVertexNormals()
  return merged
}

function mergeGeos(list: THREE.BufferGeometry[]) {
  const pos: number[] = []
  const idx: number[] = []
  for (const g of list) {
    const base = pos.length / 3
    const arr = g.attributes.position.array
    for (let i = 0; i < arr.length; i++) pos.push(arr[i])
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i))
    else for (let i = 0; i < g.attributes.position.count; i++) idx.push(base + i)
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setIndex(idx)
  return out
}

function welded(g: THREE.BufferGeometry) {
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  return mergeVertices(g, 1e-4)
}
