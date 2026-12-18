/**
 * 场地配置。阶段 A 只让 allowedSpecies 与 lightingPreset 真正生效，
 * waterDepthProfile / seabedStyle 是**描述字段 + TODO**（面板里标 `(preview)`）。
 *
 * 为什么不能只改配置就换海床：深度场在 GPU（gl/glsl.ts:22-28）与 CPU（sim/world.ts:23-33）
 * 各有一份同样的公式，改一处必须同步改另一处，否则生物会穿模或悬空。详见 EXTENDING 3。
 */
export interface SiteConfig {
  id: string
  name: string
  /**
   * 该场地允许出现的物种，规范 id。
   * 省略 = 全部已注册物种（新增物种自动出现在面板，不需要回来改这里）。
   */
  allowedSpecies?: string[]
  /** 描述字段：水深剖面。阶段 A 不生效 */
  waterDepthProfile: string
  /** 描述字段：海床样式。阶段 A 不生效 */
  seabedStyle: string
  /** 该场地默认光照（真正生效） */
  lightingPreset: 'day' | 'dusk' | 'night'
  /** 是否为预览配置：面板里标 (preview) 并挂 Tooltip */
  preview: boolean
}

/** 面板里 `(preview)` 项的 Tooltip 文案，逐字固定 */
export const PREVIEW_TOOLTIP =
  'Depth & seabed change planned; current build only switches species pool and lighting'