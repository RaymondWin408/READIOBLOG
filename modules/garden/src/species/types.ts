/**
 * 物种类型层。
 *
 * 两套词汇并存是阶段 A 的刻意设计：
 * - 规范 id（manta / stingray / jellyfish / reef-fish / turtle）—— 对外的唯一身份，
 *   registry / 面板 / Field Card / 新增物种都用它。
 * - 上游 legacy id（manta / ray / jelly / fish / turtle）—— 几何、着色、状态表都还是
 *   按老 id 建索引的（gl/rig.ts 的 GEOS、gl/creatureShaders.ts、sim/simulation.ts 的分支）。
 *   桥接只允许发生在 registry 内部，阶段 B 拆掉。
 */

/**
 * 上游五个 legacy id。**只是文档/提示用的「已知值」**，不是闭集 ——
 * 阶段 A 之后 `simKey` 已放开为 string，新物种可以声称自己的通道（见 EXTENDING 1.1）。
 */
export type KnownLegacyId = 'manta' | 'ray' | 'jelly' | 'fish' | 'turtle'

/** 上游形态的 id。开放为 string：物种数量不再由类型层锁死。 */
export type LegacySpeciesId = string

/**
 * 几何 + 着色分支的键。`gl/rig.ts` 的 GEOS 与 `gl/creatureShaders.ts` 的
 * DEFORM / SURFACE 都按它建表 —— **加新物种不改这里，加新模型才改**。
 */
export const MODEL_KEYS = ['manta', 'ray', 'jelly', 'fish', 'turtle'] as const
export type ModelKey = (typeof MODEL_KEYS)[number]

/**
 * `depthRange` 缺省时的兜底值。
 * 注意：`activityPattern: 'benthic'` 时深度由海床决定，这个值不会生效，
 * 只是让上游 `SpeciesDef.depth` 有个合法数组（见 EXTENDING 1.2②）。
 */
export const DEFAULT_DEPTH_RANGE: [number, number] = [2, 5]

/** 物种在生态里的角色，影响默认行为与面板分组 */
export type SpeciesRole = 'filterFeeder' | 'benthicPredator' | 'drifter' | 'reefSchool' | 'grazer'

/** 活动水层：pelagic 在中上层巡游，benthic 贴底滑行 */
export type ActivityPattern = 'pelagic' | 'benthic'

export interface SpeciesMeta {
  /** 规范 id，全局唯一，也是 URL/存档里的稳定键 */
  id: string
  /** 中文名（面板按钮与卡片标题） */
  name: string
  /** 英文名 */
  en: string
  /** 学名 */
  latinName: string
  /** Field Card 文案，从上游 blurb + facts 逐字迁移 */
  cardCopy: {
    blurb: string
    facts: { label: string; value: string }[]
  }
}

export interface SpeciesVisual {
  /**
   * 复用哪套几何与着色。决定 `GEOS[modelKey]` 与 `DEFORM/SURFACE[modelKey]`，
   * 也决定同 modelKey 的物种能否共用一个实例池（还要 palette 也相同，见 gl/rig.ts）。
   */
  modelKey: ModelKey
  /** 模型基准缩放 */
  scale: number
  /** 缩放随机幅度（± 比例） */
  scaleVar: number
  /**
   * 体色。tints 非空时从里面挑一个，否则在 [1-jitter, 1+jitter] 上做 RGB 抖动。
   * **阶段 A 是惰性字段**：只用于判定共池，没有进 shader，着色仍按 modelKey 的默认分支。
   * 阶段 B 才接真颜色。
   */
  palette: { tints: [number, number, number][] | null; jitter: [number, number] | null }
}

export interface SpeciesBehavior {
  /** 巡航速度区间（= 上游 minS / maxS） */
  speedRange: [number, number]
  /**
   * 活动深度区间，单位与世界 y 轴一致（= 上游 depth）。
   * **可选**：缺省时用 DEFAULT_DEPTH_RANGE；`activityPattern: 'benthic'` 时本字段被忽略
   * （目标深度 = 海床 - 0.6），registry 会 warn，见 EXTENDING 1.2②。
   */
  depthRange?: [number, number]
  /** 是否群游（= 上游 flock） */
  schooling: boolean
  /** 一次成群时的个体数（= 上游 school） */
  schoolSize: number
  /** 活动水层（= 上游 hugBottom 取反） */
  activityPattern: ActivityPattern
  /**
   * 以下三组是上游 SpeciesDef 的调参项，阶段 A 原样保留字段名与数值。
   * 阶段 B 会把它们折叠进 behavior 回调（见 EXTENDING.md「阶段 B」）。
   */
  steering: { perc: number; wSep: number; wAli: number; wCoh: number; wWander: number; wanderFreq: number }
  motion: { accel: number; turn: number; agility: number; flapHz: number; drag: number; bankK: number; maxBank: number }
  avoidance: { timid: number; scare: number; avoidReef: boolean; margin: number }
}

export interface SpeciesEcology {
  role: SpeciesRole
  /** 种群上限（= 上游 cap） */
  populationCap: number
  /** 环境种群基数（= 上游 base） */
  basePopulation: number
  /** 碰撞半径系数，半径 = radiusK × scale（= 上游 radK） */
  radiusK: number
}

export interface SpeciesDefinition {
  meta: SpeciesMeta
  visual: SpeciesVisual
  behavior: SpeciesBehavior
  ecology: SpeciesEcology
  /**
   * 上游通道键。**仅供 registry 内部桥接**（toLegacyId / fromLegacyId）。
   * 外部文件一律通过 registry 的 toLegacyId() / fromLegacyId() 拿，不读本字段。
   * 已放开为 string：新物种可以有自己的通道，不必抢已有 id。详见 EXTENDING 1.1。
   */
  simKey: string
}

/**
 * 上游 SpeciesDef 的逐字拷贝（字段名、顺序都不动）。
 * 存在的意义只有一个：让 simulation / rig / store 在阶段 A 零改动地继续工作，
 * 并且能和上游做 JSON 逐字对账。
 */
export interface SpeciesDef {
  id: LegacySpeciesId
  name: string
  en: string
  latin: string
  blurb: string
  facts: { label: string; value: string }[]
  cap: number
  base: number
  school: number
  size: number
  sizeVar: number
  radK: number
  minS: number
  maxS: number
  accel: number
  turn: number
  agility: number
  perc: number
  wSep: number
  wAli: number
  wCoh: number
  wWander: number
  wanderFreq: number
  depth: [number, number]
  hugBottom: boolean
  timid: number
  flapHz: number
  drag: number
  avoidReef: boolean
  margin: number
  flock: boolean
  scare: number
  bankK: number
  maxBank: number
}