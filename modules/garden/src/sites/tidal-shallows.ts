import type { SiteConfig } from './types'

/**
 * 潮间浅滩：当前唯一场地，映射现有的 world.ts 地形与日/暮/夜三套光照。
 *
 * ⚠️ `preview: true` 不是谦虚，是事实：面板切换它只改物种池与光照，
 * 海床与水深不会变。加第二个场地时，要么把地形参数化（改双份深度场），
 * 要么给场地加「地形贴图 + 双端采样」的中间层。见 EXTENDING 3。
 */
export const tidalShallows: SiteConfig = {
  id: 'tidal-shallows',
  name: 'Tidal Shallows',
  // allowedSpecies 省略 = 全部已注册物种（含 enabled: true 的示例物种）
  waterDepthProfile: '近岸缓坡，0 → 12 单位，三条正弦扰动',
  seabedStyle: '沙地 + 珊瑚块 + 海草（world.ts 的 decor 生成）',
  lightingPreset: 'day',
  preview: true,
}