import { create } from 'zustand'
import { sim } from './sim/simulation'
import { emptyCanonicalCounts, toLegacyId } from '../species/registry'
// 只取类型：type-only import 会被擦除，不会把 gl/env（以及它带进来的 three）拉进入口 chunk。
// 运行时的 setEnvironment 走 action 里的动态 import。
import type { EnvId } from './gl/env'
import { audio } from './audio'
import { envBridge } from './envBridge'

export type Quality = 'low' | 'medium' | 'high'
export type { EnvId }

interface State {
  /** 当前选中的物种，**规范 id**（manta / stingray / jellyfish / reef-fish / turtle） */
  tool: string
  spawnCount: number
  density: number
  speed: number
  current: number
  paused: boolean
  env: EnvId
  quality: Quality
  autoQuality: boolean
  autoMode: boolean
  sound: boolean
  volume: number
  showFps: boolean
  photo: boolean
  autoHide: boolean
  settingsOpen: boolean
  selectedId: number | null
  /** 键为规范 id。上游通道的计数在 Ocean.tsx 里经 registry 翻译后写进来。 */
  counts: Record<string, number>
  fps: number

  setTool: (t: string) => void
  setDensity: (v: number) => void
  setSpeed: (v: number) => void
  setCurrent: (v: number) => void
  togglePause: () => void
  /** 显式设置暂停（视图切换时用：离开 About 暂停引擎、回来恢复），会同步写 sim.paused */
  setPaused: (v: boolean) => void
  setEnv: (e: EnvId) => void
  cycleEnv: () => void
  set: (p: Partial<State>) => void
  toggleSound: () => void
  setVolume: (v: number) => void
  clear: () => void
  reset: () => void
  school: () => void
}

/** how many creatures one click or drop adds —— 键为规范 id */
export const SPAWN_COUNT: Record<string, number> = { manta: 1, stingray: 2, jellyfish: 3, 'reef-fish': 8, turtle: 1 }

export const useStore = create<State>((set, get) => ({
  tool: 'manta',
  spawnCount: SPAWN_COUNT.manta,
  density: 1,
  speed: 1,
  current: 1,
  paused: false,
  env: 'day',
  quality: 'medium',
  autoQuality: true,
  autoMode: true,
  sound: false,
  volume: 0.6,
  showFps: false,
  photo: false,
  autoHide: true,
  settingsOpen: false,
  selectedId: null,
  counts: emptyCanonicalCounts(),
  fps: 60,

  setTool: (tool) => set({ tool, spawnCount: SPAWN_COUNT[tool] ?? 1 }),
  setDensity: (density) => {
    sim.setDensity(density)
    set({ density })
  },
  setSpeed: (speed) => {
    sim.speedMul = speed
    set({ speed })
  },
  setCurrent: (current) => {
    sim.currentMul = current
    set({ current })
  },
  togglePause: () => {
    const paused = !get().paused
    sim.paused = paused
    set({ paused })
  },
  setPaused: (v) => {
    if (get().paused === v) return
    sim.paused = v
    set({ paused: v })
  },
  setEnv: (env) => {
    // 走桥：gl/env.ts import 了 three，store 直接 import 会把它拖进入口 chunk。
    envBridge.apply(env)
    audio.setEnv(env)
    set({ env })
  },
  cycleEnv: () => {
    const order: EnvId[] = ['day', 'dusk', 'night']
    get().setEnv(order[(order.indexOf(get().env) + 1) % order.length])
  },
  set: (p) => set(p),
  toggleSound: () => {
    const sound = !get().sound
    audio.enable(sound, get().volume)
    audio.setEnv(get().env)
    set({ sound })
  },
  setVolume: (volume) => {
    audio.setVolume(volume)
    set({ volume })
  },
  clear: () => {
    sim.clear()
    sim.touch()
    set({ selectedId: null })
  },
  reset: () => {
    sim.reset()
    sim.touch()
    set({ selectedId: null })
  },
  school: () => {
    sim.touch()
    // store 用规范 id，simulation 仍吃上游通道 id —— 桥接只发生在这一处边界
    const legacy = toLegacyId(get().tool)
    if (!legacy) return
    if (sim.spawnSchool(legacy) > 0) audio.splash(0.8)
  },
}))

