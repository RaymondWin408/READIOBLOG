/**
 * 调色板。OCEAN_BG 同时用于 Canvas 的 clearColor 和 rig 里 sceneRT 的 clearColor，
 * 必须同源，否则水下和水面会差一个色。
 */
export const OCEAN_BG = 0x050f1f
export const OCEAN_BG_CSS = '#050f1f'
export const GLIMMER = '#5ccfc6'
/** 同色，给需要拼进 rgba() 的地方用 */
export const GLIMMER_NUM = '92,207,198'