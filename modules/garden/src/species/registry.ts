import {
  DEFAULT_DEPTH_RANGE,
  MODEL_KEYS,
  type LegacySpeciesId,
  type SpeciesDef,
  type SpeciesDefinition,
} from './types'

const byId = new Map<string, SpeciesDefinition>()

/** 注册顺序的缓存副本：遍历直接拿这个引用，不要每帧 Object.values / Array.from */
let ordered: SpeciesDefinition[] = []
let legacyById = new Map<LegacySpeciesId, SpeciesDef>()
let legacyIds: LegacySpeciesId[] = []
let legacyRecord: Record<LegacySpeciesId, SpeciesDef> | null = null

/** 上游 id ↔ 规范 id 的唯一桥接点。simKey 只允许在这个函数里被读到。 */
export function toLegacyId(id: string): LegacySpeciesId | null {
  return byId.get(id)?.simKey ?? null
}

export function fromLegacyId(id: LegacySpeciesId): string | null {
  for (const def of ordered) if (def.simKey === id) return def.meta.id
  return null
}

/** legacy id → 规范 id 的缓存表。语义转换用，热路径（每帧填充实例）请用 rig 自带的分派表。 */
let legacyToCanonical = new Map<string, string>()

/**
 * 规范定义 → 上游 SpeciesDef。
 * 字段顺序刻意与上游 src/sim/species.ts 保持一致：JSON.stringify 逐字对账时，
 * 顺序不同也会被判为不一致，而顺序本身没有语义。
 */
function toLegacy(def: SpeciesDefinition, legacyId: LegacySpeciesId): SpeciesDef {
  const { meta, visual, behavior, ecology } = def
  return {
    id: legacyId,
    name: meta.name,
    en: meta.en,
    latin: meta.latinName,
    blurb: meta.cardCopy.blurb,
    facts: meta.cardCopy.facts,
    cap: ecology.populationCap,
    base: ecology.basePopulation,
    school: behavior.schoolSize,
    size: visual.scale,
    sizeVar: visual.scaleVar,
    radK: ecology.radiusK,
    minS: behavior.speedRange[0],
    maxS: behavior.speedRange[1],
    accel: behavior.motion.accel,
    turn: behavior.motion.turn,
    agility: behavior.motion.agility,
    perc: behavior.steering.perc,
    wSep: behavior.steering.wSep,
    wAli: behavior.steering.wAli,
    wCoh: behavior.steering.wCoh,
    wWander: behavior.steering.wWander,
    wanderFreq: behavior.steering.wanderFreq,
    depth: behavior.depthRange ?? DEFAULT_DEPTH_RANGE,
    hugBottom: behavior.activityPattern === 'benthic',
    timid: behavior.avoidance.timid,
    flapHz: behavior.motion.flapHz,
    drag: behavior.motion.drag,
    avoidReef: behavior.avoidance.avoidReef,
    margin: behavior.avoidance.margin,
    flock: behavior.schooling,
    scare: behavior.avoidance.scare,
    bankK: behavior.motion.bankK,
    maxBank: behavior.motion.maxBank,
  }
}

function rebuild() {
  ordered = Array.from(byId.values())
  legacyById = new Map()
  legacyIds = []
  const owner = new Map<LegacySpeciesId, string>()
  for (const def of ordered) {
    const legacy = toLegacyId(def.meta.id)
    if (!legacy) continue // 理论上不可能：simKey 必填
    const claimedBy = owner.get(legacy)
    if (claimedBy) {
      // 两个规范 id 抢同一个 legacy 通道会静默覆盖前者（几何、实例池、counts 全串味），
      // 这里直接炸掉，比跑到画面上多出一群不对的鱼强。
      throw new Error(`[species] simKey 冲突：'${legacy}' 已被 '${claimedBy}' 占用，'${def.meta.id}' 不能再声称它`)
    }
    owner.set(legacy, def.meta.id)
    legacyById.set(legacy, toLegacy(def, legacy))
    legacyIds.push(legacy)
  }
  legacyToCanonical = new Map()
  for (const def of ordered) legacyToCanonical.set(def.simKey, def.meta.id)
  legacyRecord = null // 下次取用时按需重建一次，之后长期复用
}

export function registerSpecies(def: SpeciesDefinition): void {
  // modelKey 决定 GEOS / DEFORM / SURFACE 三张表能不能命中。
  // 写错在这里就炸，不要拖到 OceanRig 构造时炸成 "GEOS[id] is not a function"。
  if (!MODEL_KEYS.includes(def.visual.modelKey)) {
    throw new Error(
      `[species] modelKey '${def.visual.modelKey}' 未在 GEOS 中定义，请先在 rig.ts 补充几何`,
    )
  }
  if (!def.simKey) {
    throw new Error(`[species] '${def.meta.id}' 缺少 simKey`)
  }
  // 通知，不是错误：benthic 本身合法，「benthic + 显式 depthRange」才是自相矛盾的声明。
  // simulation.ts 里 hugBottom 优先（目标深度 = 海床 - 0.6），depthRange 完全不参与。
  if (def.behavior.activityPattern === 'benthic' && def.behavior.depthRange) {
    console.warn(
      `[species] '${def.meta.id}' 声明了 benthic 且设置了 depthRange，阶段 A 会忽略 depthRange（hugBottom 优先）`,
    )
  }
  byId.set(def.meta.id, def)
  rebuild()
}

export function getSpecies(id: string): SpeciesDefinition | null {
  return byId.get(id) ?? null
}

/** 返回注册顺序的缓存数组本体（不要 push / sort，会污染全局） */
export function getAllSpecies(): SpeciesDefinition[] {
  return ordered
}

export function getLegacyIdList(): LegacySpeciesId[] {
  return legacyIds
}

/** 上游形态的单个物种定义（缓存对象，只读） */
export function getLegacySpecies(id: LegacySpeciesId): SpeciesDef {
  const d = legacyById.get(id)
  if (!d) throw new Error(`[species] 未注册的 legacy id: ${id}`)
  return d
}

/** 上游形态的整张表，供 sim/species.ts 兼容层一次性取用 */
export function getLegacySpeciesRecord(): Record<LegacySpeciesId, SpeciesDef> {
  if (legacyRecord) return legacyRecord
  const rec = {} as Record<LegacySpeciesId, SpeciesDef>
  for (const id of legacyIds) rec[id] = legacyById.get(id)!
  legacyRecord = rec
  return rec
}

/**
 * 视觉缩放区间（派生值，不单独存储）。
 * 单独存一份 scaleRange 会在 toLegacy 反解 size/sizeVar 时引入浮点往返误差
 * （3.1×0.78 与 3.1×1.22 再平均回来不是同一个二进制数），
 * 那样和上游的逐字对账就永远不可能归零。所以 source of truth 只有 scale / scaleVar。
 */
export function getScaleRange(def: SpeciesDefinition): [number, number] {
  const { scale, scaleVar } = def.visual
  return [scale * (1 - scaleVar), scale * (1 + scaleVar)]
}

/** 调试用：规范 id → 上游 id。业务代码不要用，阶段 B 会删。 */
export function debugBridge(id: string): { canonical: string; legacy: LegacySpeciesId | null; back: string | null } {
  const legacy = toLegacyId(id)
  return { canonical: id, legacy, back: legacy ? fromLegacyId(legacy) : null }
}

/**
 * legacy 键的计数表 → 规范键。
 * 供 Ocean.tsx 每 0.3s 同步 store 用（不是帧内热路径）；键对不上时原样保留，
 * 免得某个未注册的通道被静默吞掉。
 */
export function toCanonicalCounts(legacy: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const k in legacy) out[legacyToCanonical.get(k) ?? k] = legacy[k]
  return out
}

/** 全零计数表，键为规范 id（store 初始化用） */
export function emptyCanonicalCounts(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const def of ordered) out[def.meta.id] = 0
  return out
}