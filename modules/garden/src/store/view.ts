import { create } from 'zustand'
import { promoteOceanLayer } from '../ocean/promote'

/**
 * 视图切换的唯一状态源。
 *
 * Home / About / Works / Contact 是四个**独立全屏视图**，不是同一页的滚动锚点：
 * 目录点击、滚轮上下、页内按钮都走 `go()`；`dir` 只描述方向（1 = 向下/向后，-1 = 向上/向前），
 * 过渡动画据此决定从上方还是下方进入。
 *
 * `switchAt` 是本轮新增的：记录最后一次切换的时刻（performance.now），
 * 滚轮钩子和目录都靠它把「动画还在跑」的这段时间挡掉，避免一次手势连切两屏。
 *
 * Blog / Source 是外链，不在这张表里，也不参与任何切换。
 */
export type ViewKey = 'home' | 'about' | 'works' | 'contact'

export const VIEW_ORDER: ViewKey[] = ['home', 'about', 'works', 'contact']

/**
 * 初始视图：正常访问是 **home**（对照原站首页与录屏 0–17s）；
 * 带 `?view=about|works|contact` 时直接从那个视图的首帧渲染（不走过场动画），
 * 只用于截图/调试，不影响正常行为。
 */
const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
const wanted = params.get('view')
const INITIAL: ViewKey = wanted && (VIEW_ORDER as string[]).includes(wanted) ? (wanted as ViewKey) : 'home'

/** 切换动画时长（ms）。滚轮冷却、目录锁定都以它为准，不要在多处写死不同的值。 */
export const SWITCH_MS = 500

interface ViewState {
  active: ViewKey
  dir: 1 | -1
  /** 最后一次切换发生的时间戳（performance.now） */
  switchAt: number
  index: () => number
  go: (next: ViewKey) => void
  step: (d: 1 | -1) => void
}

export const useView = create<ViewState>((set, get) => ({
  active: INITIAL,
  dir: 1,
  switchAt: 0,
  index: () => VIEW_ORDER.indexOf(get().active),
  go: (next) => {
    const { active } = get()
    if (next === active) return
    if (next === 'about') promoteOceanLayer()
    const from = VIEW_ORDER.indexOf(active)
    const to = VIEW_ORDER.indexOf(next)
    set({ active: next, dir: to > from ? 1 : -1, switchAt: performance.now() })
  },
  step: (d) => {
    const { active } = get()
    const i = VIEW_ORDER.indexOf(active)
    const j = i + d
    if (j < 0 || j >= VIEW_ORDER.length) return
    if (VIEW_ORDER[j] === 'about') promoteOceanLayer()
    set({ active: VIEW_ORDER[j], dir: d, switchAt: performance.now() })
  },
}))