import { useEffect } from 'react'
import { sim } from '../sim/simulation'
import { world } from '../sim/world'
import { pushPointerPing, pushRipple } from '../sim/fx'
import { dbg } from './debug'

/** 浏览模式：window 级 pointermove 驱动洋流，但不占页面事件、不阻止滚动 */
const THROTTLE_MS = 32
/** 低于这个速度视为「手没在动」，不去扰动水体，避免静止时的抖动累积成涟漪 */
const MIN_SPEED = 0.9
/** 主涟漪：半径（世界单位）与强度系数（乘在归一化速度 k 上） */
const RIPPLE_R = 0.7
const RIPPLE_S = 0.32
/** 身后补一枚更弱的尾迹，让连续移动是一条水痕而不是一个个孤点 */
const WAKE_R = 0.55
const WAKE_S = 0.12
const WAKE_LAG = 0.05 // 秒：尾迹落点按速度回推的时间

export function useBrowsingInput(active: boolean) {
  useEffect(() => {
    if (!active) return

    let attached = false
    let lastX = 0
    let lastZ = 0
    let lastT = 0
    let budget = 0

    const onMove = (e: PointerEvent) => {
      // 后台标签页不推进水体
      if (document.hidden) return
      const now = performance.now()
      if (now - budget < THROTTLE_MS) return
      budget = now

      const x = ((e.clientX / window.innerWidth) * 2 - 1) * world.hx
      const z = ((e.clientY / window.innerHeight) * 2 - 1) * world.hz
      const dt = Math.max(1, now - lastT) / 1000
      const vx = (x - lastX) / dt
      const vz = (z - lastZ) / dt
      const speed = Math.hypot(vx, vz)
      lastX = x
      lastZ = z
      lastT = now

      if (speed < MIN_SPEED) return

      sim.touch()
      const k = Math.min(0.55, speed / 70)
      sim.disturb(x, z, vx, vz, k, 2.8)
      pushRipple(x, z, RIPPLE_R, RIPPLE_S * k)
      pushRipple(x - vx * WAKE_LAG, z - vz * WAKE_LAG, WAKE_R, WAKE_S * k)
      pushPointerPing(x, z, 0.55 + 0.45 * k)
      dbg('[ocean] browse pointermove', { x: +x.toFixed(2), z: +z.toFixed(2), speed: +speed.toFixed(1) })
    }

    const attach = () => {
      if (attached) return
      window.addEventListener('pointermove', onMove, { passive: true })
      attached = true
      dbg('[ocean] browse input attached')
    }

    const detach = () => {
      if (!attached) return
      window.removeEventListener('pointermove', onMove)
      attached = false
      dbg('[ocean] browse input detached')
    }

    const onVisibility = () => {
      if (document.hidden) detach()
      else attach()
    }

    if (!document.hidden) attach()
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      detach()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active])
}