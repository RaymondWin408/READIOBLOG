// [B-side] 兼容层（shim）。上游 src/sim/species.ts 的定义已迁到 src/species/*.ts，
// 这里保持上游的导出名不变，让 rig.ts / store.ts / creatureShaders.ts 的引用一行都不改。
//
// ⚠️ 这里导出的 SPECIES / SPECIES_IDS 是 registry 内部缓存的同一批对象，只读；
// 任何写入都会污染全局物种表。
import '../../species' // 副作用：注册 5 个物种（必须先于下面的取值）
import { getLegacyIdList, getLegacySpeciesRecord } from '../../species/registry'
import type { LegacySpeciesId, SpeciesDef } from '../../species/types'

export type SpeciesId = LegacySpeciesId
export type { SpeciesDef }

export const SPECIES: Record<SpeciesId, SpeciesDef> = getLegacySpeciesRecord()
export const SPECIES_IDS: SpeciesId[] = getLegacyIdList()