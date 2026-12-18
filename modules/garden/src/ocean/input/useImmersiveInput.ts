import { useEffect, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent, PointerEventHandler } from 'react'
import { sim, type Creature } from '../sim/simulation'
import { world } from '../sim/world'
import { pushPointerPing, pushRipple } from '../sim/fx'
import { audio } from '../audio'
import { SPAWN_COUNT, useStore } from '../store'
import { toLegacyId } from '../../species/registry'
import { dbg } from './debug'

type HostEl = HTMLDivElement

/**
 * near miss 容忍半径（屏幕像素）。
 *
 * 为什么需要：`sim.pick()` 的判据是 `rad * 1.15 + extra`（extra 0.5 世界单位），
 * 换算到 507px 宽的窗口，水母半径只有几个像素。手指/鼠标第一次点不中就是交互断裂，
 * 而「点不中」的表现是**生成一只新的**，比没反应更容易让人误解。
 *
 * 精确命中仍然先走 `sim.pick()`（行为完全不变），只有它返回 null 时才在屏幕空间
 * 找最近的一只：14px 内算命中。触摸放大到 24px（指尖比指针粗）。
 */
const NEAR_MISS_MOUSE_PX = 14
const NEAR_MISS_TOUCH_PX = 24
const HOVER_SCALE = 1.1

interface Held {
  down: boolean
  pointerId: number
  lx: number
  lz: number
  lt: number
  px: number
  pz: number
  hold: number
  held: Set<number>
}

/**
 * 沉浸模式输入。全部走 React 合成事件（不 addEventListener、也不走 R3F 场景射线事件）。
 *
 * 为什么不是 R3F 的场景事件：R13 实测确认，Canvas 容器 pointer-events:none 时
 * R3F 的 onPointerDown / onPointerMove 一次都不触发（meshDown=0 / meshMove=0），
 * 而我们的 canvas 常驻 none（浏览模式必须让出滚轮与点击），所以场景事件这条路
 * 在本页结构下不成立。React 事件挂在同级的 host div 上，一个 prop 决定有没有处理器，
 * 结构上不可能出现「addEventListener + onPointer 双路径各生成一只」。
 *
 * 坐标映射沿用上游 toWorld 的矩形归一化：相机是固定正交俯视，屏幕比例即世界比例，
 * 不需要射线。pickCreature 也只吃世界坐标，与实现无关。
 */
export function useImmersiveInput(active: boolean) {
  const hostRef = useRef<HostEl | null>(null)
  const st = useRef<Held>({
    down: false,
    pointerId: -1,
    lx: 0,
    lz: 0,
    lt: 0,
    px: 0,
    pz: 0,
    hold: 0,
    held: new Set<number>(),
  })

  const toWorld = (host: HostEl, clientX: number, clientY: number): [number, number] => [
    ((clientX - host.getBoundingClientRect().left) / host.clientWidth) * 2 * world.hx - world.hx,
    ((clientY - host.getBoundingClientRect().top) / host.clientHeight) * 2 * world.hz - world.hz,
  ]

  /**
   * 命中解析：先精确 `sim.pick()`，没中再做屏幕空间 near miss。
   * 返回的 `c` 是最终判定命中的生物（可能为 null），`dist` 是 near miss 时的像素距离，
   * 仅用于日志，不参与逻辑。
   */
  const resolveHit = (
    host: HostEl,
    clientX: number,
    clientY: number,
    pointerType: string,
  ): { c: Creature | null; x: number; z: number; near: boolean; dist: number } => {
    const [x, z] = toWorld(host, clientX, clientY)
    const touch = pointerType === 'touch'
    const exact = sim.pick(x, z, touch ? 1.1 : 0.5)
    if (exact) return { c: exact, x, z, near: false, dist: 0 }

    // 世界 → 屏幕的比例（正交俯视，等比缩放，直接乘即可）
    const kx = host.clientWidth / (2 * world.hx)
    const kz = host.clientHeight / (2 * world.hz)
    const limit = touch ? NEAR_MISS_TOUCH_PX : NEAR_MISS_MOUSE_PX
    let best: Creature | null = null
    // 用 limit + ε 起算：距离正好等于半径时也算命中（严格 < 会让「刚好 14px」反复落空）
    let bd = limit + 0.001
    for (const c of sim.list) {
      if (c.dying) continue
      const d = Math.hypot((c.x - x) * kx, (c.z - z) * kz)
      if (d < bd) {
        bd = d
        best = c
      }
    }
    return { c: best, x, z, near: !!best, dist: +bd.toFixed(1) }
  }

  /**
   * hover 微缩放。
   *
   * 刻意不改 rig.ts：`fillInstances` 每帧读 `c.scale` 写进实例矩阵的 A[o+3]，
   * 所以在这一层临时乘 1.05 就能得到视觉反馈，退出时精确还原原始值。
   * 代价：hover 期间 manta 的 `minD`（simulation.ts:588）会跟着大 5%，可忽略且自动还原。
   */
  const hover = useRef<{ id: number; base: number } | null>(null)
  const setHover = (c: Creature | null) => {
    const cur = hover.current
    if (cur && c && c.id === cur.id) return
    if (cur) {
      const prev = sim.find(cur.id)
      if (prev) prev.scale = cur.base
      dbg('[ocean] hover out', { id: cur.id, restored: !!prev, scale: prev ? +prev.scale.toFixed(3) : null })
      hover.current = null
    }
    if (c) {
      hover.current = { id: c.id, base: c.scale }
      c.scale = c.scale * HOVER_SCALE
      dbg('[ocean] hover in', { id: c.id, sp: c.sp, from: +hover.current.base.toFixed(3), to: +c.scale.toFixed(3) })
    }
  }

  const spawnHere = (n: number, loud: boolean) => {
    const s = st.current
    const tool = useStore.getState().tool
    // store 的 tool 是规范 id；simulation 仍吃上游通道 id，桥接只在这里发生
    const legacy = toLegacyId(tool)
    if (!legacy) return
    const got = sim.spawn(legacy, s.px, s.pz, Math.max(1, Math.round(n)), {
      heading: Math.random() * Math.PI * 2,
      spread: n > 1 ? undefined : 0,
    })
    if (got > 0) {
      pushRipple(s.px, s.pz, 1.4, 0.5)
      if (loud) audio.splash(0.7)
    }
    dbg('[ocean] immersive spawn', { tool, want: Math.round(n), got })
  }

  /** 结束一次指针交互：释放 capture、清长按、复位方向状态 */
  const endPointer = (host: HostEl | null, id: number) => {
    const s = st.current
    if (host) {
      try {
        host.releasePointerCapture(id)
      } catch {
        // 未持有 / 已被浏览器回收，忽略
      }
    }
    s.held.delete(id)
    if (id !== s.pointerId) return
    window.clearInterval(s.hold)
    s.hold = 0
    s.down = false
    s.pointerId = -1
  }

  const onPointerDown: PointerEventHandler<HostEl> = (e: ReactPointerEvent<HostEl>) => {
    if (!active || e.button !== 0) return
    const s = st.current
    if (s.down) return
    const host = hostRef.current
    if (!host) return

    host.setPointerCapture(e.pointerId)
    s.held.add(e.pointerId)
    s.pointerId = e.pointerId
    s.down = true
    sim.touch()

    const { c: hit, x, z, near, dist } = resolveHit(host, e.clientX, e.clientY, e.pointerType)
    s.px = s.lx = x
    s.pz = s.lz = z
    s.lt = performance.now()

    const cur = useStore.getState().selectedId
    // 一次打点带全决策信息：pick 了谁 / 还是 spawn（near/dist 用来判断是不是差一点点）
    dbg('[ocean] immersive down', {
      px: [Math.round(e.clientX), Math.round(e.clientY)],
      x: +x.toFixed(2),
      z: +z.toFixed(2),
      near,
      dist,
      hit: hit ? hit.sp : null,
    })
    if (hit) {
      useStore.setState({ selectedId: cur === hit.id ? null : hit.id })
      pushRipple(x, z, 1.2, 0.3)
      sim.disturb(x, z, 0, 0, 0.5, 2.2)
      endPointer(host, e.pointerId)
      return
    }

    // 点空水面：清掉当前选中（Field Card 的「点空白关闭」走这条），再生成
    if (cur !== null) useStore.setState({ selectedId: null })

    spawnHere(SPAWN_COUNT[useStore.getState().tool], true)
    sim.disturb(x, z, 0, 0, 0.9, 3.5)
    // 按住连点：单次点击生成一批，按住则持续补，和上游节奏一致（140ms）
    s.hold = window.setInterval(() => {
      const count = SPAWN_COUNT[useStore.getState().tool]
      spawnHere(count > 1 ? 2 : 1, false)
    }, 140)
  }

  const onPointerMove: PointerEventHandler<HostEl> = (e: ReactPointerEvent<HostEl>) => {
    if (!active) return
    const s = st.current
    if (s.down && e.pointerId !== s.pointerId) return
    const host = hostRef.current
    if (!host) return

    const { c: hovered, x, z } = resolveHit(host, e.clientX, e.clientY, e.pointerType)
    const now = performance.now()
    const dt = Math.max(1, now - s.lt) / 1000
    const vx = (x - s.lx) / dt
    const vz = (z - s.lz) / dt
    const speed = Math.hypot(vx, vz)
    s.lx = x
    s.lz = z
    s.lt = now

    // 指针形状与 near miss 用同一套判据，避免「指着生物却显示 crosshair」
    const cursor = hovered ? 'pointer' : 'crosshair'
    if (host.style.cursor !== cursor) host.style.cursor = cursor
    setHover(hovered)

    if (s.down || (e.pointerType === 'mouse' && speed > 8)) {
      sim.touch()
      const k = s.down ? 1 : Math.min(0.55, speed / 70)
      sim.disturb(x, z, vx, vz, s.down ? 0.9 : k, s.down ? 3.2 : 2.6)
      pushRipple(x, z, s.down ? 0.9 : 0.8, s.down ? 0.28 : 0.14 * k)
      pushPointerPing(x, z, s.down ? 0.9 : Math.min(0.8, 0.3 + speed / 60))
      dbg('[ocean] immersive pointermove', { speed: +speed.toFixed(1), down: s.down })
    }
  }

  const onPointerEnd: PointerEventHandler<HostEl> = (e: ReactPointerEvent<HostEl>) => {
    endPointer(hostRef.current, e.pointerId)
  }

  /** 指针离开 host 时清掉 hover 反馈（否则微缩放会一直挂着） */
  const onPointerLeave: PointerEventHandler<HostEl> = () => {
    setHover(null)
    const host = hostRef.current
    if (host) host.style.cursor = ''
  }

  // 键盘：沉浸模式下只有 Esc 取消选中。空格 / F / 数字键全部不接管，
  // 否则博客页按空格会被吞掉（上游把这些绑在 window 上，是原 UI 的快捷键）。
  useEffect(() => {
    if (!active) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      useStore.setState({ selectedId: null })
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      const s = st.current
      window.clearInterval(s.hold)
      s.hold = 0
      const host = hostRef.current
      if (host) {
        // 逐个释放仍然持有的 capture，防止切模式后留下悬空 capture
        for (const id of Array.from(s.held)) {
          try {
            host.releasePointerCapture(id)
          } catch {
            // 忽略已失效的 pointerId
          }
        }
        host.style.cursor = ''
      }
      s.held.clear()
      s.down = false
      s.pointerId = -1
      setHover(null)
      const el = document.activeElement
      if (el instanceof HTMLCanvasElement || (el instanceof HTMLElement && el.dataset.oceanHost === 'true')) {
        el.blur()
      }
    }
  }, [active])

  return {
    hostRef,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onLostPointerCapture: onPointerEnd,
      onPointerLeave,
    },
  }
}