import '../species' // 副作用注册，必须最先求值
import { getAllSpecies, getLegacyIdList, getLegacySpecies, getSpecies } from '../species/registry'
import type { LegacySpeciesId, SpeciesDef, SpeciesDefinition } from '../species/types'

/**
 * WorldState = 模拟循环唯一允许读取的「世界配置」入口。
 * 阶段 A 只有 species；场地（sites）在下一子步并进来。
 */
export interface WorldState {
  species: {
    /** 规范定义，注册顺序（缓存数组，遍历不要复制） */
    readonly all: SpeciesDefinition[]
    /** 上游 id 列表，注册顺序（缓存数组） */
    readonly legacyIds: LegacySpeciesId[]
    getById(id: string): SpeciesDefinition | null
    /** 返回 registry 内缓存的上游形态对象；热路径调用不产生新对象 */
    getByLegacy(id: LegacySpeciesId): SpeciesDef
  }
}

export const worldState: WorldState = {
  species: {
    // 用 getter 而不是快照：registry.rebuild() 会换掉内部数组引用，
    // 快照会让后注册的物种在 worldState 里看不见。
    get all() {
      return getAllSpecies()
    },
    get legacyIds() {
      return getLegacyIdList()
    },
    getById: getSpecies,
    getByLegacy: getLegacySpecies,
  },
}