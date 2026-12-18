// [B-side] 阶段 A：物种定义搬去 src/species/*.ts，本文件不再 import 具体物种。
// 读取入口统一收敛到 worldState（species registry）；上游的 speciesId 字面量分支原样保留，
// 新物种走 default 兜底，阶段 B 再把分支下放到 SpeciesDefinition.behavior 回调。
import { worldState } from '../../world/state'
import type { SpeciesId } from './species'
import { world, shoreFieldW, shoreDist, localDepth, obstacles, flow, flowAt } from './world'
import { pushRipple } from './fx'

/** 上游形态的物种定义（registry 内缓存对象，热路径调用不产生新对象） */
const speciesOf = (id: SpeciesId) => worldState.species.getByLegacy(id)
/** 注册顺序的缓存数组本体，遍历直接用它，禁止每帧 Object.values / Array.from */
const SPECIES_IDS: SpeciesId[] = worldState.species.legacyIds

/**
 * counts 初值：与上游 simulation.ts:71 / 273 完全一致（五项全 0，键固定）。
 * basePopulation 不参与这里 —— 初始种群由 reset() 按各物种 base 计算，保持原行为；
 * basePopulation 只是给「以后新增物种」做默认参考。
 */
function initCounts(): Record<SpeciesId, number> {
  return { manta: 0, ray: 0, jelly: 0, fish: 0, turtle: 0 }
}

const TAU = Math.PI * 2
const PHASE_PERIOD = TAU * 20
const wrap = (a: number) => {
  while (a > Math.PI) a -= TAU
  while (a < -Math.PI) a += TAU
  return a
}
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const rand = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a))

const JELLY_TINTS: [number, number, number][] = [
  [0.82, 0.86, 0.98],
  [0.95, 0.78, 0.9],
  [0.7, 0.9, 0.95],
  [0.98, 0.86, 0.72],
  [0.8, 0.74, 0.96],
]

export class Creature {
  id = 0
  sp: SpeciesId = 'fish'
  x = 0
  z = 0
  h = 0
  s = 0
  w = 0
  depth = 2
  scale = 1
  rad = 1
  bank = 0
  phase = 0
  act = 0.5
  kind = 0
  wseed = 0
  tint: [number, number, number] = [1, 1, 1]
  grow = 0
  dying = false
  dead = false
  ambient = false
  leaving = false
  leaveAt = Infinity
  flee = 0
  dodge = 0 // side committed to while steering round a reef obstacle
}

interface Disturbance {
  x: number
  z: number
  vx: number
  vz: number
  s: number
  r: number
  life: number
}

export interface SpawnOpts {
  heading?: number
  spread?: number
  ambient?: boolean
  instant?: boolean
  kind?: number
  leaveAt?: number
}

class Simulation {
  list: Creature[] = []
  counts: Record<SpeciesId, number> = initCounts()
  paused = false
  speedMul = 1
  currentMul = 1
  density = 1
  autoMode = true
  time = 0
  rawTime = 0
  lastInput = 0
  ecoSuspended = false
  private nextId = 1
  private fish: Creature[] = []
  private others: Creature[] = []
  private bigs: Creature[] = []
  private dist: Disturbance[] = []
  private head = new Int32Array(1)
  private nextIdx = new Int32Array(1)
  private cols = 1
  private rows = 1
  private ox = 0
  private oz = 0
  private ecoT = 0
  private nextVisit = 20
  private readonly CELL = 6

  constructor() {
    this.reset()
  }

  touch() {
    this.lastInput = this.rawTime
  }

  // ---------- population ----------
  reset() {
    this.list.length = 0
    this.dist.length = 0
    this.ecoSuspended = false
    this.nextVisit = this.time + 25
    for (const id of SPECIES_IDS) {
      const d = speciesOf(id)
      let n = Math.round(d.base * this.density)
      while (n > 0) {
        const g = id === 'fish' ? Math.min(n, 18 + Math.floor(rand(0, 12))) : id === 'manta' && n > 1 ? Math.min(n, 2) : 1
        const p = this.randomWaterPos(id)
        this.spawn(id, p[0], p[1], g, { ambient: true, instant: true, spread: id === 'fish' ? 3 : 4 })
        n -= g
      }
    }
  }

  clear() {
    for (const c of this.list) c.dying = true
    this.ecoSuspended = true
  }

  private randomWaterPos(sp: SpeciesId): [number, number] {
    const d = speciesOf(sp)
    for (let i = 0; i < 40; i++) {
      const x = rand(-0.92, 0.92) * world.hx
      const z = rand(-0.92, 0.92) * world.hz
      if (shoreDist(x, z) < 4 + d.size) continue
      // pelagic species need water deep enough to hold their preferred band
      if (!d.hugBottom && d.depth[0] >= 2.5 && localDepth(x, z) < d.depth[0] + 0.45) continue
      if (d.avoidReef && obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 2.5)) continue
      return [x, z]
    }
    return [world.hx * 0.5, world.hz * 0.4]
  }

  count(sp: SpeciesId) {
    let n = 0
    for (const c of this.list) if (c.sp === sp && !c.dying) n++
    return n
  }

  spawn(sp: SpeciesId, x: number, z: number, n: number, o: SpawnOpts = {}) {
    const d = speciesOf(sp)
    const room = d.cap - this.count(sp)
    n = Math.min(n, room)
    const baseH = o.heading ?? rand(TAU)
    const spread = o.spread ?? (n > 1 ? 1.2 + Math.sqrt(n) * (sp === 'fish' ? 0.55 : d.size * 1.1) : 0)
    const schoolKind = o.kind ?? Math.floor(rand(5))
    for (let i = 0; i < n; i++) {
      const c = new Creature()
      c.id = this.nextId++
      c.sp = sp
      const a = rand(TAU)
      const r = Math.sqrt(Math.random()) * spread
      c.x = x + Math.cos(a) * r
      c.z = z + Math.sin(a) * r
      c.h = baseH + rand(-0.35, 0.35)
      c.wseed = Math.random()
      c.scale = d.size * (1 + rand(-d.sizeVar, d.sizeVar))
      c.rad = d.radK * c.scale
      c.s = rand(d.minS, d.maxS) * 0.6
      c.phase = rand(TAU)
      c.depth = rand(d.depth[0], d.depth[1])
      c.kind = sp === 'fish' ? (Math.random() < 0.8 ? schoolKind : Math.floor(rand(5))) : Math.floor(rand(2))
      if (sp === 'jelly') c.tint = JELLY_TINTS[Math.floor(rand(JELLY_TINTS.length))]
      else c.tint = [rand(0.92, 1.08), rand(0.92, 1.08), rand(0.92, 1.08)]
      c.grow = o.instant ? 1 : 0
      c.ambient = !!o.ambient
      c.leaveAt = o.leaveAt ?? Infinity
      // keep out of the beach
      const sd = shoreDist(c.x, c.z)
      if (sd < c.rad + 1) {
        c.x += world.nx * (c.rad + 1 - sd)
        c.z += world.nz * (c.rad + 1 - sd)
      }
      this.list.push(c)
    }
    return n
  }

  spawnSchool(sp: SpeciesId, user = true) {
    const d = speciesOf(sp)
    const p = this.randomWaterPos(sp)
    const n = Math.max(1, Math.round(d.school * (0.6 + 0.4 * this.density)))
    const h = Math.atan2(-p[1], -p[0]) + rand(-0.5, 0.5)
    return this.spawn(sp, p[0], p[1], n, { heading: h, ambient: !user })
  }

  private spawnArrival(sp: SpeciesId, n: number, leaveAfter: number | null) {
    const d = speciesOf(sp)
    const bx = world.hx + d.margin + 3
    const bz = world.hz + d.margin + 3
    let x = 0
    let z = 0
    for (let i = 0; i < 12; i++) {
      const side = Math.floor(rand(4))
      if (side === 0) { x = -bx; z = rand(-bz, bz) }
      else if (side === 1) { x = bx; z = rand(-bz, bz) }
      else if (side === 2) { z = -bz; x = rand(-bx, bx) }
      else { z = bz; x = rand(-bx, bx) }
      if (shoreFieldW(x, z) > 0.3) break
    }
    const h = Math.atan2(-z, -x) + rand(-0.4, 0.4)
    this.spawn(sp, x, z, n, {
      heading: h,
      ambient: true,
      instant: true,
      spread: 2 + n * 0.3,
      leaveAt: leaveAfter ? this.time + leaveAfter : undefined,
    })
  }

  setDensity(v: number) {
    this.density = v
  }

  setAutoMode(on: boolean) {
    this.autoMode = on
    if (on) this.ecoSuspended = false // switching it on also repopulates a cleared sea
  }

  // ---------- interaction ----------
  disturb(x: number, z: number, vx: number, vz: number, s: number, r: number) {
    this.dist.push({ x, z, vx, vz, s, r, life: 1 })
    if (this.dist.length > 48) this.dist.shift()
  }

  pick(x: number, z: number, extra = 0.5) {
    let best: Creature | null = null
    let bd = 1e9
    for (const c of this.list) {
      if (c.dying) continue
      const d = Math.hypot(c.x - x, c.z - z)
      if (d < c.rad * 1.15 + extra && d < bd) {
        bd = d
        best = c
      }
    }
    return best
  }

  find(id: number) {
    for (const c of this.list) if (c.id === id && !c.dying) return c
    return null
  }

  // ---------- step ----------
  step(dtReal: number) {
    this.rawTime += dtReal
    const dt = this.paused ? 0 : Math.min(dtReal, 0.05)
    if (dt > 0) {
      this.time += dt
      for (let i = this.dist.length - 1; i >= 0; i--) {
        this.dist[i].life -= dt / 1.4
        if (this.dist[i].life <= 0) this.dist.splice(i, 1)
      }
      this.buildLists()
      for (const c of this.list) this.update(c, dt)
      this.ecology(dt)
      let w = 0
      for (let i = 0; i < this.list.length; i++) {
        const c = this.list[i]
        if (!c.dead) this.list[w++] = c
      }
      this.list.length = w
    } else this.stepTransitions(Math.min(dtReal, 0.05))
    const cnt = this.counts
    // 白名单清零：只清已注册物种的通道，不写死字面量、也不遍历全部键。
    // 遍历全部键（for...in）会把以后可能加的聚合键（total / 合计）一起误清；
    // 写死五个字面量则漏掉后注册的物种（曾经把 hawksbill 累到 1476）。见 EXTENDING 1.2①。
    for (const k of SPECIES_IDS) cnt[k] = 0
    for (const c of this.list) if (!c.dying) cnt[c.sp] = (cnt[c.sp] ?? 0) + 1
  }

  /** while paused, creatures added or removed by the user still fade in and out */
  private stepTransitions(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.fade(this.list[i], dt)) this.list.splice(i, 1)
    }
  }

  /** advances the grow / shrink animation; true once a removed creature is gone */
  private fade(c: Creature, dt: number) {
    if (c.dying) {
      c.grow -= dt / 0.7
      if (c.grow <= 0) c.dead = true
    } else if (c.grow < 1) c.grow = Math.min(1, c.grow + dt / 1.1)
    return c.dead
  }

  private buildLists() {
    this.fish.length = 0
    this.others.length = 0
    this.bigs.length = 0
    for (const c of this.list) {
      if (c.dying) continue
      if (c.sp === 'fish') this.fish.push(c)
      else {
        this.others.push(c)
        if (c.sp !== 'jelly') this.bigs.push(c)
      }
    }
    const R = 14
    this.ox = -(world.hx + R)
    this.oz = -(world.hz + R)
    this.cols = Math.ceil((2 * (world.hx + R)) / this.CELL) + 1
    this.rows = Math.ceil((2 * (world.hz + R)) / this.CELL) + 1
    if (this.head.length < this.cols * this.rows) this.head = new Int32Array(this.cols * this.rows)
    if (this.nextIdx.length < this.fish.length) this.nextIdx = new Int32Array(this.fish.length + 256)
    this.head.fill(-1, 0, this.cols * this.rows)
    for (let i = 0; i < this.fish.length; i++) {
      const c = this.fish[i]
      const k = this.cellOf(c.x, c.z)
      this.nextIdx[i] = this.head[k]
      this.head[k] = i
    }
  }

  private cellOf(x: number, z: number) {
    const cx = clamp(Math.floor((x - this.ox) / this.CELL), 0, this.cols - 1)
    const cz = clamp(Math.floor((z - this.oz) / this.CELL), 0, this.rows - 1)
    return cz * this.cols + cx
  }

  private update(c: Creature, dt: number) {
    const d = speciesOf(c.sp)
    const sm = this.speedMul
    this.fade(c, dt)
    if (c.dying) return
    if (!c.leaving && this.time > c.leaveAt) c.leaving = true

    const ch = Math.cos(c.h)
    const sh = Math.sin(c.h)
    const accel = d.accel * sm
    let ax = 0
    let az = 0
    let sepx = 0
    let sepz = 0
    let alx = 0
    let alz = 0
    let cox = 0
    let coz = 0
    let nal = 0

    // --- neighbours ---
    if (c.sp === 'fish') {
      const cx = clamp(Math.floor((c.x - this.ox) / this.CELL), 0, this.cols - 1)
      const cz = clamp(Math.floor((c.z - this.oz) / this.CELL), 0, this.rows - 1)
      const sepR = c.rad * 3.2 + 0.4
      for (let gz = Math.max(0, cz - 1); gz <= Math.min(this.rows - 1, cz + 1); gz++) {
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(this.cols - 1, cx + 1); gx++) {
          for (let j = this.head[gz * this.cols + gx]; j !== -1; j = this.nextIdx[j]) {
            const o = this.fish[j]
            if (o === c) continue
            const dx = c.x - o.x
            const dz = c.z - o.z
            const d2 = dx * dx + dz * dz
            if (d2 > d.perc * d.perc) continue
            alx += Math.cos(o.h)
            alz += Math.sin(o.h)
            cox += o.x
            coz += o.z
            nal++
            if (d2 < sepR * sepR) {
              const dist = Math.sqrt(d2) || 0.01
              const w = 1 - dist / sepR
              sepx += (dx / dist) * w
              sepz += (dz / dist) * w
              const minD = (c.rad + o.rad) * 0.9
              if (dist < minD) {
                const push = (minD - dist) * Math.min(1, 6 * dt) * 0.5
                c.x += (dx / dist) * push
                c.z += (dz / dist) * push
              }
            }
          }
        }
      }
      // large animals frighten fish
      for (const b of this.bigs) {
        const dx = c.x - b.x
        const dz = c.z - b.z
        const R = b.rad + 2.5 + speciesOf(b.sp).scare
        const d2 = dx * dx + dz * dz
        if (d2 < R * R) {
          const dist = Math.sqrt(d2) || 0.01
          const w = (1 - dist / R) * speciesOf(b.sp).scare * 0.7
          ax += (dx / dist) * w * accel * 2.2
          az += (dz / dist) * w * accel * 2.2
          c.flee = Math.max(c.flee, Math.min(0.6, w * 0.5))
        }
      }
    } else {
      for (const o of this.others) {
        if (o === c) continue
        const dx = c.x - o.x
        const dz = c.z - o.z
        const d2 = dx * dx + dz * dz
        const rr = (c.rad + o.rad) * 1.5 + 0.8
        if (d2 < rr * rr && Math.abs(c.depth - o.depth) < 1.1) {
          const dist = Math.sqrt(d2) || 0.01
          const w = 1 - dist / rr
          sepx += (dx / dist) * w
          sepz += (dz / dist) * w
          const minD = (c.rad + o.rad) * 0.85
          if (dist < minD) {
            const push = (minD - dist) * Math.min(1, 6 * dt) * 0.5
            c.x += (dx / dist) * push
            c.z += (dz / dist) * push
          }
        }
        if (d.flock && o.sp === c.sp && d2 < d.perc * d.perc) {
          alx += Math.cos(o.h)
          alz += Math.sin(o.h)
          cox += o.x
          coz += o.z
          nal++
        }
      }
    }
    ax += sepx * d.wSep * accel * 2.5
    az += sepz * d.wSep * accel * 2.5
    if (nal > 0) {
      const m = Math.hypot(alx, alz) || 1
      ax += (alx / m - ch) * d.wAli * accel
      az += (alz / m - sh) * d.wAli * accel
      const ccx = cox / nal - c.x
      const ccz = coz / nal - c.z
      const cd = Math.hypot(ccx, ccz) || 1
      const k = Math.min(1, cd / d.perc)
      ax += (ccx / cd) * k * d.wCoh * accel
      az += (ccz / cd) * k * d.wCoh * accel
    }

    // --- wander ---
    const wf =
      Math.sin(this.time * d.wanderFreq * TAU + c.wseed * 60) * 0.65 +
      Math.sin(this.time * d.wanderFreq * TAU * 2.7 + c.wseed * 23) * 0.35
    ax += -sh * wf * d.wWander * accel
    az += ch * wf * d.wWander * accel

    // --- boundary steering / leaving ---
    if (c.leaving) {
      const m = Math.hypot(c.x, c.z) || 1
      ax += (c.x / m - ch) * accel * 1.5
      az += (c.z / m - sh) * accel * 1.5
      if (Math.abs(c.x) > world.hx + d.margin + 9 || Math.abs(c.z) > world.hz + d.margin + 9) {
        c.dead = true
        return
      }
    } else {
      const look = 1.2 + c.s * (c.sp === 'manta' ? 3.2 : 1.8)
      const px = c.x + ch * look
      const pz = c.z + sh * look
      const zone = 7 + d.size * 1.5
      const bx = world.hx + d.margin
      const bz = world.hz + d.margin
      const ex = Math.abs(px) - (bx - zone)
      if (ex > 0) ax += -Math.sign(px) * Math.min(1.5, (ex / zone) ** 2) * accel * 3.2
      const ez = Math.abs(pz) - (bz - zone)
      if (ez > 0) az += -Math.sign(pz) * Math.min(1.5, (ez / zone) ** 2) * accel * 3.2
    }

    // --- obstacle avoidance: beach ---
    const lookA = c.rad * 1.2 + 2 + c.s * (c.sp === 'manta' ? 2.6 : 1.5)
    // mantas turn before the ~9u contour where the water is finally deep enough for them
    const safe = c.sp === 'manta' ? 10.5 : c.rad + 2.4 + c.s * 0.9
    for (let k = 0.5; k <= 1.01; k += 0.5) {
      const sdist = shoreDist(c.x + ch * lookA * k, c.z + sh * lookA * k)
      if (sdist < safe) {
        const f = (1 - Math.max(sdist, 0) / safe) * accel * 4
        const nx = world.nx
        const nz = world.nz
        const tx = -nz
        const tz = nx
        const s = ch * tx + sh * tz >= 0 ? 1 : -1 // slide along the shore in the direction we already head
        ax += nx * f + tx * s * f * 0.8
        az += nz * f + tz * s * f * 0.8
      }
    }
    // --- obstacle avoidance: reef ---
    if (d.avoidReef) {
      for (const o of obstacles) {
        const tx = o.x - c.x
        const tz = o.z - c.z
        const dist = Math.hypot(tx, tz)
        const R = o.r + c.rad + 1.2 + c.s * 0.6
        if (dist > R + lookA) continue
        const ahead = tx * ch + tz * sh
        if (ahead < -c.rad) continue
        const cross = ch * tz - sh * tx
        const lat = Math.abs(cross)
        if (lat < R) {
          const f = (1 - lat / R) * accel * 3.5 * Math.min(1, (R + lookA) / (dist + 0.1))
          // steer away from the obstacle's side; keep the chosen side while it is nearly dead ahead
          if (lat > R * 0.25 || c.dodge === 0) c.dodge = cross > 0 ? 1 : -1
          const sg = c.dodge
          ax += sh * sg * f
          az += -ch * sg * f
          if (dist < R) {
            ax -= (tx / (dist || 1)) * accel * 2
            az -= (tz / (dist || 1)) * accel * 2
          }
        }
      }
    }

    // --- disturbance response (mouse / current) ---
    let dfx = 0
    let dfz = 0
    for (const q of this.dist) {
      const dx = c.x - q.x
      const dz = c.z - q.z
      const R = q.r + c.rad
      const d2 = dx * dx + dz * dz
      if (d2 > R * R * 2.2) continue
      const dist = Math.sqrt(d2) || 0.01
      const w = Math.exp(-(d2 / (R * R))) * q.s * q.life
      dfx += (dx / dist) * w * 1.6 + q.vx * w * 0.02
      dfz += (dz / dist) * w * 1.6 + q.vz * w * 0.02
      const fl = w * d.timid
      ax += (dx / dist) * fl * accel * 4
      az += (dz / dist) * fl * accel * 4
      c.flee = Math.max(c.flee, Math.min(1, fl * 1.3))
    }
    c.flee = Math.max(0, c.flee - dt * 0.7)

    // --- integrate ---
    const am = Math.hypot(ax, az)
    const maxA = accel * 3.5
    if (am > maxA) {
      ax *= maxA / am
      az *= maxA / am
    }
    const spN = c.s / (d.maxS * sm + 1e-4)
    let targetS: number
    if (c.sp === 'jelly') {
      const pulse = Math.max(0, Math.sin(c.phase + 1.1))
      targetS = d.minS + (d.maxS - d.minS) * Math.pow(pulse, 1.4)
    } else {
      targetS = d.minS + (d.maxS - d.minS) * (0.5 + 0.28 * Math.sin(this.time * 0.17 + c.wseed * 30))
    }
    targetS = (targetS + c.flee * d.maxS * 0.7) * sm
    const vx = ch * c.s + ax * dt + ch * (targetS - c.s) * dt * 1.6
    const vz = sh * c.s + az * dt + sh * (targetS - c.s) * dt * 1.6
    const na = Math.atan2(vz, vx)
    const maxW = d.turn * Math.max(sm, 0.4) * (1 + c.flee * 1.3)
    // ease the turn rate toward what steering asks for, so competing forces can't flip the heading every frame
    const wantW = clamp(wrap(na - c.h) / dt, -maxW, maxW)
    c.w += (wantW - c.w) * (1 - Math.exp(-dt * d.agility * Math.max(sm, 1) * (1 + c.flee)))
    c.h = wrap(c.h + c.w * dt)
    const vmax = d.maxS * sm * (1 + 0.8 * c.flee) + 0.001
    c.s = clamp(Math.hypot(vx, vz), d.minS * 0.5 * sm, vmax)

    flowAt(c.x, c.z, this.time)
    const drag = d.drag * this.currentMul
    c.x += (Math.cos(c.h) * c.s + flow.x * drag + dfx * (0.2 + d.drag * 0.8)) * dt
    c.z += (Math.sin(c.h) * c.s + flow.z * drag + dfz * (0.2 + d.drag * 0.8)) * dt

    // --- hard constraints (never walk onto the beach or into the reef) ---
    // corrections are speed-limited so a deep overlap eases out instead of popping
    const maxPush = (c.s + 1.5) * dt
    const sdist = shoreDist(c.x, c.z)
    // manta wings extend about one body-scale past the center; keep that disc off the sand
    const minD = c.sp === 'manta' ? c.scale * 1.05 + 1.2 : c.rad * 0.7 + 0.3
    if (sdist < minD) {
      const push = Math.min((minD - sdist) * Math.min(1, 14 * dt), maxPush)
      c.x += world.nx * push
      c.z += world.nz * push
    }
    if (d.avoidReef) {
      for (const o of obstacles) {
        const dx = c.x - o.x
        const dz = c.z - o.z
        const dist = Math.hypot(dx, dz)
        const mn = o.r + c.rad * 0.6
        if (dist < mn) {
          const push = Math.min((mn - dist) * Math.min(1, 14 * dt), maxPush)
          c.x += (dx / (dist || 1)) * push
          c.z += (dz / (dist || 1)) * push
        }
      }
    }
    if (!c.leaving) {
      const lx = world.hx + d.margin + 5
      const lz = world.hz + d.margin + 5
      c.x = clamp(c.x, -lx, lx)
      c.z = clamp(c.z, -lz, lz)
    }
    if (c.sp === 'manta' && !c.leaving) {
      const need = d.depth[0] + 0.45
      const lx = world.hx + d.margin + 5
      const lz = world.hz + d.margin + 5
      if (localDepth(c.x, c.z) < need) {
        // glide back to deep water; snapping there in one frame reads as a twitch
        shoreDist(c.x, c.z)
        c.x += world.nx * 4 * sm * dt
        c.z += world.nz * 4 * sm * dt
      }
      c.x = clamp(c.x, -lx, lx)
      c.z = clamp(c.z, -lz, lz)
    }

    // --- depth ---
    const ld = localDepth(c.x, c.z)
    let td: number
    if (d.hugBottom) td = ld - 0.6
    else td = d.depth[0] + (d.depth[1] - d.depth[0]) * (0.5 + 0.5 * Math.sin(this.time * 0.06 + c.wseed * 40))
    td = Math.max(0.25, Math.min(td, ld - 0.4))
    c.depth += (td - c.depth) * Math.min(1, dt * 0.9)

    // --- animation state ---
    let ph = 0
    switch (c.sp) {
      case 'manta': {
        const g = 0.5 + 0.5 * Math.sin(this.time * 0.2 + c.wseed * 20)
        const tgt = 0.3 + 0.7 * clamp((g - 0.2) / 0.5, 0, 1)
        c.act += (tgt - c.act) * Math.min(1, dt * 1.4)
        ph = d.flapHz * (0.4 + 0.6 * c.act) * (0.8 + 0.4 * spN)
        break
      }
      case 'ray':
        c.act += (0.45 + 0.55 * spN - c.act) * Math.min(1, dt * 2)
        ph = d.flapHz * (0.6 + 0.8 * spN)
        break
      case 'jelly':
        c.act += (spN - c.act) * Math.min(1, dt * 2)
        ph = d.flapHz * (0.85 + 0.5 * c.flee)
        break
      case 'fish': {
        const a = clamp(spN * 0.85 + c.flee * 0.5, 0, 1)
        c.act += (a - c.act) * Math.min(1, dt * 4)
        ph = d.flapHz * (0.45 + 1.3 * spN + c.flee)
        break
      }
      default:
        c.act += (0.35 + 0.65 * spN - c.act) * Math.min(1, dt * 1.5)
        ph = d.flapHz * (0.5 + 0.6 * spN)
    }
    const prev = c.phase
    // wrapped so GPU float precision never degrades; every shader multiple of the phase repeats within this period
    c.phase = (c.phase + dt * TAU * ph * sm) % PHASE_PERIOD
    const tb = clamp(c.w * d.bankK, -d.maxBank, d.maxBank)
    c.bank += (tb - c.bank) * Math.min(1, dt * 3)

    // surface wake
    if (c.sp === 'jelly') {
      if (Math.sin(prev) < 0.9 && Math.sin(c.phase) >= 0.9 && Math.random() < 0.5) pushRipple(c.x, c.z, 0.7 * c.scale, 0.1 * (2 / (c.depth + 1)))
    } else if (c.sp !== 'fish' && Math.random() < dt * 10 * Math.min(1, c.s * 0.5)) {
      pushRipple(c.x, c.z, c.rad * 0.45, 0.07 * (4 / (c.depth + 2.5)) * Math.min(1, c.scale / 2))
    } else if (c.sp === 'fish' && Math.random() < dt * 0.35 && c.depth < 1.8) {
      pushRipple(c.x, c.z, 0.35, 0.05)
    }
  }

  // ---------- ecology ----------
  private ecology(dt: number) {
    this.ecoT += dt
    if (this.ecoT < 1.5) return
    this.ecoT = 0
    if (this.ecoSuspended || !this.autoMode) return
    const idle = this.rawTime - this.lastInput > 6
    const have: Record<SpeciesId, number> = initCounts()
    // 同上：新物种的通道不在初值表里，先补 0 再累加
    for (const c of this.list)
      if (c.ambient && !c.leaving && !c.dying) have[c.sp] = (have[c.sp] ?? 0) + 1
    let spawned = false
    for (const id of SPECIES_IDS) {
      const d = speciesOf(id)
      const target = Math.round(d.base * this.density)
      const h = have[id] ?? 0
      if (h < target * 0.8 && !spawned) {
        this.spawnArrival(id, Math.min(target - h, id === 'fish' ? 22 : id === 'manta' ? 2 : 3), null)
        spawned = true
      } else if (h > target * 1.25 + 1) {
        let n = Math.ceil(h - target)
        for (const c of this.list) {
          if (n <= 0) break
          if (c.sp === id && c.ambient && !c.leaving) {
            c.leaving = true
            n--
          }
        }
      }
    }
    // occasional visitors that pass through the frame
    if (idle && this.time > this.nextVisit) {
      this.nextVisit = this.time + rand(22, 40)
      const pool: SpeciesId[] = ['manta', 'ray', 'fish', 'fish', 'jelly', 'turtle']
      const id = pool[Math.floor(rand(pool.length))]
      const d = speciesOf(id)
      if (this.count(id) < d.cap * 0.6) {
        const n = id === 'fish' ? Math.round(rand(14, 26)) : id === 'manta' ? 2 : id === 'ray' ? 4 : id === 'jelly' ? 5 : 1
        this.spawnArrival(id, n, rand(50, 85))
      }
    }
  }
}

export const sim = new Simulation()
