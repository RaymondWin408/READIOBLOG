// [B-side] 变更块（相对上游 ReiKama414/ocean-shallows · main）
// 1. 背景化：剥离原站的 Overlay / 拖拽投放 dropSpawn / 全屏快捷键，只保留场景与帧循环。
// 2. 双模式输入进引擎：新增 interactive prop。
//    - interactive=false（浏览）：canvas 与 host 都 pointer-events:none，
//      不挂任何指针处理器；洋流由 input/useBrowsingInput 的 window pointermove 驱动。
//    - interactive=true（沉浸）：host 挂 React 指针处理器（见 input/useImmersiveInput），
//      canvas 本身始终 pointer-events:none，射线事件永不参与，避免双路径。
// 3. 原 bindPointer 的 window 键盘（Space 暂停 / F 全屏 / 1-5 换工具）全部移除：
//    在博客页里这些键必须还给页面。
// 4. 底色 0x06303a → #050f1f（OCEAN_BG）。⚠️ 需目视确认：
//    深海更暗后，水面缝隙的高光对比度会变强，可能比原站更「硬」。
import { useEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OceanRig, QUALITY } from './gl/rig'
import { setEnvironment } from './gl/env'
import { envBridge } from './envBridge'
import { sim } from './sim/simulation'
import { toCanonicalCounts } from '../species/registry'
import { useStore, type Quality } from './store'
import { OCEAN_BG } from './palette'
import { useBrowsingInput } from './input/useBrowsingInput'
import { useImmersiveInput } from './input/useImmersiveInput'

export const rigRef: { current: OceanRig | null } = { current: null }

function Driver() {
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const dpr = useThree((s) => s.viewport.dpr)
  const quality = useStore((s) => s.quality)
  const rig = useRef<OceanRig | null>(null)
  const acc = useRef({ fpsT: 0, frames: 0, countT: 0, slow: 0, age: 0 })

  useEffect(() => {
    const r = new OceanRig()
    rig.current = r
    rigRef.current = r
    setEnvironment('day', true)
    // 把自己的光照实现注册给页面层（store 不直接 import gl/env，否则 three 进主包）
    envBridge.set(setEnvironment)
    r.setQuality(useStore.getState().quality)
    r.resize(size.width, size.height, dpr)
    return () => {
      envBridge.set(null)
      r.dispose()
      rigRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    rig.current?.resize(size.width, size.height, dpr)
  }, [size.width, size.height, dpr])

  useEffect(() => {
    rig.current?.setQuality(quality)
  }, [quality])

  useFrame((state, delta) => {
    const r = rig.current
    if (!r) return
    const dt = Math.min(delta, 0.1)
    sim.step(dt)
    r.frame(gl, dt, state.clock.elapsedTime, useStore.getState().selectedId)

    const a = acc.current
    a.age += dt
    a.frames++
    a.fpsT += dt
    a.countT += dt
    if (a.countT > 0.3) {
      a.countT = 0
      // sim.counts 的键是上游通道 id；store 用规范 id。翻译只在 registry 里做一次。
      const c = toCanonicalCounts(sim.counts)
      const cur = useStore.getState().counts
      let changed = false
      for (const k in c) {
        if (c[k] !== cur[k]) {
          changed = true
          break
        }
      }
      if (changed) useStore.setState({ counts: c })
    }
    if (a.fpsT >= 1) {
      const fps = Math.round(a.frames / a.fpsT)
      a.frames = 0
      a.fpsT = 0
      useStore.setState({ fps })
      const st = useStore.getState()
      // 后台/被节流的标签页报出的低帧率不代表 GPU 性能
      if (st.autoQuality && a.age > 4 && !st.paused && document.visibilityState === 'visible' && document.hasFocus()) {
        a.slow = fps < 28 ? a.slow + 1 : 0
        if (a.slow >= 3) {
          a.slow = 0
          const next: Quality | null = st.quality === 'high' ? 'medium' : st.quality === 'medium' ? 'low' : null
          if (next) useStore.setState({ quality: next })
        }
      }
    }
  }, 1)
  return null
}

export interface OceanProps {
  /** false = 浏览模式（背景只做视觉）；true = 沉浸模式（接管指针与滚轮语义） */
  interactive?: boolean
  /** 首帧渲染完成（canvas 已建、底色已刷） */
  onReady?: () => void
}

export default function Ocean({ interactive = false, onReady }: OceanProps) {
  const quality = useStore((s) => s.quality)
  const paused = useStore((s) => s.paused)
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, QUALITY[quality].dpr)
  const input = useImmersiveInput(interactive)
  useBrowsingInput(!interactive)

  return (
    <div
      ref={input.hostRef}
      data-ocean-host="true"
      className="absolute inset-0"
      style={{
        pointerEvents: interactive ? 'auto' : 'none',
        touchAction: interactive ? 'none' : 'auto',
        cursor: interactive ? 'crosshair' : 'auto',
      }}
      {...(interactive ? input.handlers : {})}
    >
      <Canvas
        dpr={dpr}
        flat
        linear
        // 暂停时把渲染循环停掉（'never'），不是只冻结模拟：
        // 离开 About 之后这一层没有 draw call，回来再恢复 'always'。
        // 不卸载 Canvas —— 重建 WebGL 上下文会掉帧、会重新编译 shader。
        // ⚠️ 别忘 index.css 里给 `[data-ocean-host] canvas` 的 will-change:transform：
        // 没有它，第一次显示这块 1440×900 的 WebGL 层会在合成器里重建，单帧 60–83ms。
        frameloop={paused ? 'never' : 'always'}
        // 常驻 none：浏览模式让出滚动与点击；沉浸模式由上面的 host 接事件。
        // R13 实测：容器 none 时 R3F 场景射线事件完全不触发，因此不存在第二条输入路径。
        style={{ pointerEvents: 'none' }}
        gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.setClearColor(OCEAN_BG, 1)
          onReady?.()
        }}
      >
        <Driver />
      </Canvas>
    </div>
  )
}