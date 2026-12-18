import { registerSpecies } from './registry'
import { manta } from './manta'
import { stingray } from './stingray'
import { jellyfish } from './jellyfish'
import { reefFish } from './reef-fish'
import { turtle } from './turtle'
import { exampleNewSpecies } from './example-new-species'

/**
 * 物种清单。新增一个物种 = 在这一行后面 push 一次 registerSpecies，其余代码不动。
 * 注册顺序即面板按钮顺序，也即 SPECIES_IDS 顺序（必须与上游一致：manta/ray/jelly/fish/turtle）。
 */
registerSpecies(manta)
registerSpecies(stingray)
registerSpecies(jellyfish)
registerSpecies(reefFish)
registerSpecies(turtle)

/**
 * 示例物种默认关闭。打开前先读 ./example-new-species.ts 的文件头：
 * 阶段 A 里新物种没有自己的 legacy 通道，`enabled: true` 会在 registry 撞上
 * simKey 冲突并抛错（这是刻意的，比静默覆盖 turtle 强）。
 */
if (exampleNewSpecies.enabled) registerSpecies(exampleNewSpecies)

export * from './registry'
export * from './types'