import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import BackdropFX from '../components/BackdropFX'
import MeasuredTitle from '../components/MeasuredTitle'
import ScrambleText from '../components/ScrambleText'
import { UI } from '../data/ui'
import { WORKS } from '../data/works'
import { useLang } from '../i18n/store'
import { useView, SWITCH_MS } from '../store/view'
import { createWorksRenderer, type WorksRenderer } from './worksGL'

/**
 * WORKS —— 弧形拱轮（卡片视觉由 ./worksGL 的 WebGL2 管线绘制，对照原站 FlexCarousel）。
 *
 * 渲染：卡片先画进 FBO（圆角 SDF + 描边），再由镜头着色器统一处理 ——
 *   焦点 flatHalf 内完全锐利；两侧 S 形弯曲外推 / 纵向收拢 / 14-tap 棱镜 RGB 色散 /
 *   外缘 10% 淡出 / 上下羽化 / 缓慢波浪漂浮（bend -0.12，dispersion 0.28）。
 *   能量（速度）驱动：卡片收缩、弯曲与色散随速度增强；静止时只留镜头缓慢波浪。
 * 物理（对齐原站）：滚轮累加目标 → 75 刚度临界阻尼弹簧；停 140ms 后吸附最近卡（54 刚度）；
 *   拖拽 1:1 跟手，松手按最后 100ms 速度外推 0.3 并吸附，快甩可多跨一卡。
 * 点击：居中卡 → 放大聚焦、邻居退场（再点/切换恢复）；侧卡 → 转焦；进度条 → 跳段。
 * 交互：流光指针脉冲 / 进度条圆角方块 / Visit 按钮 / 标题局部框选 / ScrambleText 全部保留。
 * 性能：rAF 内只做弹簧积分 + 少量 DOM 写入 + 一次 GL 绘制；静止时物理 rAF 自停，
 *   只剩 24fps 的镜头波浪低功耗循环（reduced-motion 或页面隐藏时停）。
 */

/* ───────────────────────── 轮盘 / 物理参数（对齐原站 FlexCarousel） ───────────────────────── */
/** 速度归一化上限（格/秒）：达到它就按满速算能量 */
const VMAX = 6.5
/** 惯性衰减（1/s） */
const DECAY = 1.85
/** 原站弹簧刚度：普通 54 / 滚轮模式 75（临界阻尼 c = 2√k） */
const SPRING_K = 54
const SPRING_C = 2 * Math.sqrt(54)
const WHEEL_K = 75
const WHEEL_C = 2 * Math.sqrt(75)
/** 滚轮停多久后吸附最近卡片（ms，原站 140） */
const WHEEL_SNAP_MS = 140
/** 原站滚轮：delta 截到 ±120，每单位走 1.3px；折算成格数时除以「卡宽 + 间距」 */
const WHEEL_PX = 1.3
const WHEEL_MAX_DELTA = 120
/** 滚轮顶到首/尾时的极小橡皮筋越位（格）：只做自然回弹，逻辑终点仍严格 0..n-1 */
const WHEEL_EDGE = 0.11
/** 拖拽顶到首/尾时的最大橡皮筋越位（格） */
const DRAG_EDGE = 0.28
/** 卡间距（px）——拖拽 1:1 跟手、滚轮折算都用它 */
const CARD_GAP = 34
/** 端点越界切视图：与全局 useViewWheel 对齐的手势归并 / 阈值 / 冷却 */
const EDGE_IDLE_MS = 220
const EDGE_WHEEL_TRIGGER = 84
const EDGE_DRAG_TRIGGER = 96
/** 鼠标悬停在轮盘区时的滚轮增益（更灵敏） */
const HOVER_BOOST = 1.6
/** 原站松手：按最后 100ms 速度外推 0.3s；甩动超过 380px/s 且已贴近卡位时再跨一卡 */
const DRAG_FORCE = 0.3
const FLICK_PX = 380
const DRAG_SAMPLE_MS = 100
/** 能量上升 / 回落时间常数（秒）——回落慢，停下后光晕慢慢平复 */
const ENERGY_UP = 0.05
const ENERGY_DOWN = 0.34
/** 流光指针交互能量回落时间常数（秒）——指针停住后约 1–2 秒平复 */
const IX_DECAY = 0.55
/** 聚焦弹簧刚度（原站 FOCUS_STIFFNESS 64） */
const FOCUS_K = 64
/** 静止后镜头波浪的刷新间隔（ms，约 24fps 低功耗呼吸） */
const AMBIENT_FRAME_MS = 42

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

type Mode = 'idle' | 'wheel' | 'snap' | 'free'

/** 卡片俯仰尺寸（px）：与 CSS 之前 clamp(212px, 25vw, 336px) 一致，用来折算拖拽/滚轮步距 */
const cardPitch = () => Math.min(336, Math.max(212, window.innerWidth * 0.25)) + CARD_GAP

export default function WorksView() {
  const lang = useLang((s) => s.lang)
  const ui = UI[lang]
  const works = WORKS[lang]
  const n = works.length

  const [active, setActive] = useState(0)
  /** TODO 链接的点击反馈：不编造地址，只明确“项目页待接入” */
  const [todo, setTodo] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  /** 根节点：App 里还有一份 opacity:0.02 + inert 的预热副本，键盘监听要排除它 */
  const rootRef = useRef<HTMLDivElement | null>(null)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  /** 项目展示区（流光带范围）：弧形拱轮 + 卡下信息 + Visit 按钮 */
  const zoneRef = useRef<HTMLDivElement | null>(null)
  /** WebGL 画布：全屏通栏宽（works-gl 包裹层），卡片全部由 ./worksGL 绘制 */
  const glWrapRef = useRef<HTMLDivElement | null>(null)
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const rendererRef = useRef<WorksRenderer | null>(null)
  const glowRefs = useRef<(HTMLDivElement | null)[]>([])
  const glowPtrRef = useRef<HTMLDivElement | null>(null)
  const pillRef = useRef<HTMLDivElement | null>(null)
  const haloRef = useRef<HTMLDivElement | null>(null)
  /** 进度条亮层的遮罩容器：写 --lit-sy 让亮起的方块纵向微微鼓起 */
  const litRef = useRef<HTMLDivElement | null>(null)
  /** 落卡“微微放大”脉冲（0..~0.9）：跨到新卡片时置高、指数回落，驱动进度高亮 scale/亮度反馈 */
  const popRef = useRef(0)

  /* ── 物理状态（全部放 ref，rAF 里直接读写） ── */
  /** 轮盘角度：浮点格号（整数 = 某张卡正居中） */
  const angleRef = useRef(0)
  /** 角速度（格/秒） */
  const velRef = useRef(0)
  const modeRef = useRef<Mode>('idle')
  /** 磁吸/弹簧目标（格号） */
  const snapRef = useRef<number | null>(0)
  /** 滚轮目标位置（原站 goal）与最近一次滚轮时间（停 140ms 后吸附） */
  const wheelGoalRef = useRef(0)
  const wheelAtRef = useRef(0)
  /** 能量 0..1：快升慢落，驱动流光/进度拉伸与镜头弯曲强度 */
  const energyRef = useRef(0)
  /** 聚焦弹簧（原站 focus）：target 0/1，t 当前值，v 速度，index 聚焦卡号 */
  const focusRef = useRef({ target: 0, t: 0, v: 0, index: -1 })
  const rafRef = useRef<number | null>(null)
  /** 静止后的镜头波浪低功耗循环（setTimeout） */
  const ambientRef = useRef<number | null>(null)
  /** 镜头波浪时间（秒） */
  const waveRef = useRef(0)
  const lastRef = useRef(0)
  const activeRef = useRef(0)
  const hoverRef = useRef(false)
  const dragRef = useRef<{ down: boolean; x: number; t: number; pitch: number; samples: { x: number; t: number }[] } | null>(null)
  /** 本次按下累计的位移：区分「点卡」和「拖拽后松手」 */
  const movedRef = useRef(0)
  const capturedRef = useRef(false)
  /** 底部进度单段宽度（px） */
  const segRef = useRef(0)
  /** 流光指针交互：nx/ny 归一化坐标（视差）、px/py 根内容像素（光斑）、e 滑动能量、pulse 点击脉冲 */
  const ixRef = useRef({ nx: 0.5, ny: 0.5, x: 0.5, y: 0.5, tpx: 0, tpy: 0, px: 0, py: 0, e: 0, pulse: 0, init: false, w: 1 })
  /** 端点越界手势累计（滚轮/拖拽共用）：dir -1 上一视图 / 1 下一视图，armed 一次手势只切一次 */
  const edgeRef = useRef({ dir: 0 as -1 | 0 | 1, acc: 0, last: 0, armed: true })

  useEffect(() => () => window.clearTimeout(timer.current), [])
  const announceTodo = (title: string) => {
    setTodo(title)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setTodo(null), 1800)
  }

  /** 把当前 angle / energy / focus 交给 WebGL 舞台，并把流光 / 指针光斑 / 进度落到 DOM 上 */
  const apply = useCallback(() => {
    const angle = angleRef.current
    const vel = velRef.current
    const energy = energyRef.current
    const ix = ixRef.current

    const dir = vel >= 0 ? 1 : -1

    // 卡片舞台：WebGL2 管线（FBO 卡片 → 镜头着色器 S 弯曲 / 14-tap 棱镜色散 / 波浪漂浮）
    const f = focusRef.current
    rendererRef.current?.render({ angle, energy, focus: f.t, focusIndex: f.index, time: waveRef.current })
    // 调试/样式钩子：聚焦状态同步到 stage data 属性（只在变化时写）
    const stageEl = stageRef.current
    if (stageEl) {
      const fv = f.target > 0 ? '1' : ''
      if ((stageEl.dataset.focus || '') !== fv) {
        if (fv) stageEl.dataset.focus = fv
        else delete stageEl.dataset.focus
      }
    }
    // 指针交互量：划过/拖拽的 e + 点击脉冲 pulse
    const px = ix.x - 0.5
    const py = ix.y - 0.5
    const ixe = Math.min(1.25, ix.e + ix.pulse * 0.9)

    // 下层流光：随 angle 周期流动 + 随速度拉伸 + 随指针偏移（三层不同幅度做视差）
    // 静止时由 waveRef 驱动缓慢轻柔的飘逸/呼吸（与镜头波浪同拍），交互时再由 ixe/pulse 明显增强
    const w = (Math.PI * 2) / n
    const t = waveRef.current
    const breathe = reducedMotion() ? 0 : 1
    const slowA = Math.sin(t * 0.62) * breathe
    const slowB = Math.sin(t * 0.43 + 1.7) * breathe
    const slowC = Math.sin(t * 0.5 - 0.8) * breathe
    const g1 = glowRefs.current[0]
    const g2 = glowRefs.current[1]
    const g3 = glowRefs.current[2]
    if (g1)
      g1.style.transform = `translate3d(${(Math.sin(angle * w + slowA * 0.45) * 88 + slowA * 16 + px * 64).toFixed(1)}px, ${(py * 26 - ixe * 5 + slowC * 4).toFixed(1)}px, 0) scaleX(${(1 + energy * 0.6 + ixe * 0.16 + 0.028 * breathe + 0.028 * slowA).toFixed(3)}) scaleY(${(1 + energy * 0.1 + ixe * 0.12 + 0.028 * slowB).toFixed(3)})`
    if (g2)
      g2.style.transform = `translate3d(${(Math.sin(angle * w * 2 + 1.1 + slowB * 0.55) * 148 + slowB * 26 + px * 132).toFixed(1)}px, ${(py * 54 + slowA * 7).toFixed(1)}px, 0) rotate(${(Math.sin(angle * w + 0.6 + slowA * 0.3) * 1.5 + px * 2.4 + slowC * 0.6).toFixed(2)}deg) scaleX(${(1 + energy * 0.95 + ixe * 0.28 + 0.045 * breathe + 0.045 * slowB).toFixed(3)}) scaleY(${(1 + energy * 0.16 + ixe * 0.1 + 0.03 * slowA).toFixed(3)})`
    if (g3)
      g3.style.transform = `translate3d(${(Math.sin(angle * w + 2.4 + slowC * 0.5) * 56 + slowC * 14 + px * 36).toFixed(1)}px, ${(py * 16 + slowB * 4).toFixed(1)}px, 0) rotate(${(Math.sin(angle * w + 1.9 - slowB * 0.35) * -1.1 - px * 1.6 + slowA * 0.45).toFixed(2)}deg) scaleX(${(1 + energy * 0.42 + ixe * 0.12 + 0.022 * breathe + 0.022 * slowC).toFixed(3)}) scaleY(${(1 + ixe * 0.08 + 0.02 * slowB).toFixed(3)})`

    // 指针光斑：跟随光标、划过渐亮、点击放大喷一下、停住慢慢平复
    const ptr = glowPtrRef.current
    if (ptr) {
      // 光斑随距离权重柔和衰减：展示区内全亮，远处只剩很淡的一层（水波主要靠下方流光带响应）
      const vis = Math.min(0.95, (ix.e * 1.05 + ix.pulse * 1.35) * (0.14 + 0.86 * ix.w * ix.w))
      if (vis < 0.012) {
        if (ptr.dataset.on !== '0') {
          ptr.style.opacity = '0'
          ptr.dataset.on = '0'
        }
      } else {
        const sc = 0.8 + ix.e * 0.28 + ix.pulse * 0.5
        ptr.style.transform = `translate3d(${ix.px.toFixed(1)}px, ${ix.py.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`
        ptr.style.opacity = vis.toFixed(2)
        if (ptr.dataset.on !== '1') ptr.dataset.on = '1'
      }
    }

    // 底部进度：有限区间（0..n-1），高亮胶囊宽 1/n 成比例；滑行时顺方向拉伸、停稳收束，不套圈
    // 落卡/滑行时微微放大：亮层方块纵向鼓起（--lit-sy）、胶囊 scale + brightness 放大，停稳自然回落
    const pill = pillRef.current
    const halo = haloRef.current
    if (pill && segRef.current > 0) {
      const seg = segRef.current
      const total = n * seg
      const lead = dir * energy * seg * 0.26
      let cx = (angle + 0.5) * seg + lead
      // 不越界：中心收在轨道内
      const minCx = seg * 0.22
      const maxCx = total - seg * 0.22
      if (cx < minCx) cx = minCx
      else if (cx > maxCx) cx = maxCx
      const pop = popRef.current
      const litSy = Math.min(1.4, 1 + energy * 0.3 + pop * 0.42)
      const sx = 1 + energy * 1.05 + pop * 0.14
      const tf = `translate3d(${cx.toFixed(1)}px, -50%, 0) translateX(-50%) scale(${sx.toFixed(3)}, ${(litSy * 0.97).toFixed(3)})`
      pill.style.transform = tf
      pill.style.filter = `brightness(${(1 + energy * 0.4 + pop * 0.38).toFixed(3)})`
      if (litRef.current) litRef.current.style.setProperty('--lit-sy', litSy.toFixed(3))
      if (halo) {
        halo.style.transform = `translate3d(${cx.toFixed(1)}px, -50%, 0) translateX(-50%) scale(${sx.toFixed(3)}, ${(litSy + 0.08).toFixed(3)})`
        halo.style.opacity = (0.42 + energy * 0.3 + pop * 0.28 + ix.pulse * 0.16).toFixed(2)
      }
    }

    const idx = Math.max(0, Math.min(n - 1, Math.round(angle)))
    if (idx !== activeRef.current) {
      activeRef.current = idx
      // 跨到新卡：给进度高亮一记克制的“微微放大”脉冲（约 0.5s 回落）
      popRef.current = Math.max(popRef.current, 0.88)
      setActive(idx)
    }
  }, [n])

  const stopAmbient = useCallback(() => {
    if (ambientRef.current !== null) {
      window.clearTimeout(ambientRef.current)
      ambientRef.current = null
    }
  }, [])

  /** 静止后的低功耗循环（约 24fps）：镜头波浪 + 流光缓慢呼吸同拍（物理/交互都不跑） */
  const scheduleAmbient = useCallback(() => {
    if (reducedMotion() || document.hidden || ambientRef.current !== null) return
    if (rootRef.current?.closest('[inert]')) return
    const step = () => {
      ambientRef.current = null
      if (rafRef.current !== null || document.hidden) return
      waveRef.current += AMBIENT_FRAME_MS / 1000
      apply()
      ambientRef.current = window.setTimeout(step, AMBIENT_FRAME_MS)
    }
    ambientRef.current = window.setTimeout(step, AMBIENT_FRAME_MS)
  }, [apply])

  /** 一帧物理：滚轮弹簧(75) / 磁吸弹簧(54) / 聚焦弹簧(64) → 能量与指针缓动 → 写 DOM + GL */
  const tick = useCallback(
    (ts: number) => {
      rafRef.current = null
      let dt = (ts - lastRef.current) / 1000
      lastRef.current = ts
      if (!(dt > 0)) dt = 1 / 60
      dt = Math.min(0.05, dt)
      waveRef.current += dt

      let angle = angleRef.current
      let vel = velRef.current
      let mode = modeRef.current
      const maxAngle = n - 1
      const sub = 4
      const h = dt / sub

      if (dragRef.current?.down) {
        // 拖拽中：angle 由 pointermove 1:1 写入，这里不动
      } else if (mode === 'wheel') {
        // 滚轮：向 wheelGoal 走 75 刚度临界阻尼弹簧；停手 140ms 后吸附最近卡片转普通弹簧(54)
        // 端点外保留极小的 WHEEL_EDGE 橡皮筋位移，停手后 snap 回 0/n-1（有限不循环）
        const target = Math.max(-WHEEL_EDGE, Math.min(maxAngle + WHEEL_EDGE, wheelGoalRef.current))
        for (let i = 0; i < sub; i++) {
          const acc = WHEEL_K * (target - angle) - WHEEL_C * vel
          vel += acc * h
          angle += vel * h
        }
        if (ts - wheelAtRef.current > WHEEL_SNAP_MS) {
          snapRef.current = Math.max(0, Math.min(maxAngle, Math.round(Math.max(0, Math.min(maxAngle, target)))))
          mode = 'snap'
        }
      } else if (mode === 'snap') {
        const target = Math.max(0, Math.min(maxAngle, snapRef.current ?? Math.round(angle)))
        for (let i = 0; i < sub; i++) {
          const acc = SPRING_K * (target - angle) - SPRING_C * vel
          vel += acc * h
          angle += vel * h
        }
        if (Math.abs(target - angle) < 0.0008 && Math.abs(vel) < 0.02) {
          angle = target
          vel = 0
          mode = 'idle'
        }
      } else if (mode === 'free') {
        angle += vel * dt
        if (angle <= 0) {
          angle = 0
          if (vel < 0) vel = 0
        } else if (angle >= maxAngle) {
          angle = maxAngle
          if (vel > 0) vel = 0
        }
        vel *= Math.exp(-DECAY * dt)
        if (Math.abs(vel) < 0.35) {
          snapRef.current = Math.max(0, Math.min(maxAngle, Math.round(angle)))
          mode = 'snap'
        }
      }
      // 弹簧瞬态限幅：最多越界半格，随后被弹簧拉回，不会跑飞
      if (angle < -0.5) {
        angle = -0.5
        if (vel < 0) vel = 0
      } else if (angle > maxAngle + 0.5) {
        angle = maxAngle + 0.5
        if (vel > 0) vel = 0
      }
      angleRef.current = angle
      velRef.current = vel
      modeRef.current = mode

      // 能量：速度上去快、下来慢 → 流光 / 进度 / 镜头弯曲与色散“拉伸—平复”
      const sp = Math.min(1, Math.abs(vel) / VMAX)
      const tau = sp > energyRef.current ? ENERGY_UP : ENERGY_DOWN
      let e = energyRef.current + (sp - energyRef.current) * (1 - Math.exp(-dt / tau))
      if (e < 0.0015) e = 0
      energyRef.current = e

      // 聚焦弹簧（原站 FOCUS_STIFFNESS 64，临界阻尼）：点击居中卡放大、邻居退场；再点/切换收回
      const f = focusRef.current
      f.v += (FOCUS_K * (f.target - f.t) - 2 * Math.sqrt(FOCUS_K) * f.v) * dt
      f.t += f.v * dt
      if (f.t < 0) {
        f.t = 0
        f.v = 0
      } else if (f.t > 1) {
        f.t = 1
        f.v = 0
      } else if (Math.abs(f.target - f.t) < 0.0008 && Math.abs(f.v) < 0.004) {
        f.t = f.target
        f.v = 0
      }

      // 流光指针交互：坐标平滑跟随；划过/拖拽能量与点击脉冲衰减，停住后慢慢平复
      const ix = ixRef.current
      const kIx = 1 - Math.exp(-dt * 12)
      ix.x += (ix.nx - ix.x) * kIx
      ix.y += (ix.ny - ix.y) * kIx
      ix.px += (ix.tpx - ix.px) * kIx
      ix.py += (ix.tpy - ix.py) * kIx
      if (ix.e > 0) {
        ix.e *= Math.exp(-dt / IX_DECAY)
        if (ix.e < 0.003) ix.e = 0
      }
      if (ix.pulse > 0) {
        // 点击余韵：比之前更慢地回落，像水波一圈圈散掉再平复
        ix.pulse *= Math.exp(-dt * 2.1)
        if (ix.pulse < 0.003) ix.pulse = 0
      }
      // 落卡脉冲回落（约 150ms 时间常数）：进度高亮微微放大后自然收束
      if (popRef.current > 0) {
        popRef.current *= Math.exp(-dt * 6.8)
        if (popRef.current < 0.004) popRef.current = 0
      }

      apply()

      const ixSettled =
        ix.e === 0 &&
        ix.pulse === 0 &&
        Math.abs(ix.nx - ix.x) < 0.002 &&
        Math.abs(ix.ny - ix.y) < 0.002 &&
        Math.abs(ix.tpx - ix.px) < 0.4 &&
        Math.abs(ix.tpy - ix.py) < 0.4
      const focusSettled = f.t === f.target && f.v === 0
      const popSettled = popRef.current === 0
      const settled = mode === 'idle' && !dragRef.current?.down && e === 0 && focusSettled && ixSettled && popSettled
      if (settled) {
        // 归中后把速度/能量彻底清零，做一次干净收尾；之后交给 24fps 镜头波浪低功耗循环
        velRef.current = 0
        if (Math.abs(angle - Math.round(angle)) < 0.0005) angleRef.current = Math.round(angle)
        ix.x = ix.nx
        ix.y = ix.ny
        ix.px = ix.tpx
        ix.py = ix.tpy
        apply()
        scheduleAmbient()
        return
      }
      rafRef.current = window.requestAnimationFrame(tick)
    },
    [apply, n, scheduleAmbient],
  )

  const kick = useCallback(() => {
    stopAmbient()
    if (rafRef.current !== null) return
    lastRef.current = performance.now()
    rafRef.current = window.requestAnimationFrame(tick)
  }, [stopAmbient, tick])

  /** 收回聚焦（再点 / 切换卡片时）：邻居退场动画反向播回 */
  const closeFocus = useCallback(() => {
    const f = focusRef.current
    if (f.target === 0) return
    f.target = 0
    kick()
  }, [kick])

  /** 居中卡点击 → 原站行为：放大聚焦、邻居向两侧退场淡出 */
  const enterFocus = useCallback(
    (i: number) => {
      if (reducedMotion()) return
      const f = focusRef.current
      f.index = i
      f.target = 1
      kick()
    },
    [kick],
  )

  const stepTo = useCallback(
    (delta: number) => {
      closeFocus()
      const base =
        modeRef.current === 'snap' && snapRef.current !== null
          ? snapRef.current
          : Math.round(angleRef.current)
      // 有限区间：到头就不再越界
      const target = Math.max(0, Math.min(n - 1, base + delta))
      if (target === base) return
      if (reducedMotion()) {
        angleRef.current = target
        velRef.current = 0
        energyRef.current = 0
        modeRef.current = 'idle'
        snapRef.current = target
        const f = focusRef.current
        f.target = 0
        f.t = 0
        f.v = 0
        apply()
        return
      }
      snapRef.current = target
      modeRef.current = 'snap'
      velRef.current = 0
      kick()
    },
    [apply, closeFocus, kick, n],
  )

  /** 侧卡 / 进度条跳段：轮盘慢慢转到第 i 张并磁吸居中（切换会收回聚焦） */
  const focusCard = useCallback(
    (i: number) => {
      const angle = angleRef.current
      const t = i - angle // 有限区间，不取模
      if (Math.abs(t) < 0.04 && Math.abs(velRef.current) < 0.05) return
      closeFocus()
      if (reducedMotion()) {
        angleRef.current = i
        velRef.current = 0
        energyRef.current = 0
        modeRef.current = 'idle'
        snapRef.current = i
        apply()
        return
      }
      snapRef.current = i
      modeRef.current = 'snap'
      velRef.current = 0
      kick()
    },
    [apply, closeFocus, kick],
  )

  /**
   * 端点越界达到阈值 → 切上一/下一视图（有限 0..9，不循环、不空白）。
   * 与全局 useViewWheel 共用 SWITCH_MS 冷却：动画期间不接活，一次手势只切一屏；
   * 切走前先把轮盘收回端点，退场的那半秒里画面不会卡在橡皮筋位置。
   */
  const switchEdge = useCallback(
    (dir: -1 | 1) => {
      const root = rootRef.current
      const st = useView.getState()
      if (!root || root.closest('[inert]') || st.active !== 'works') return false
      if (performance.now() - st.switchAt < SWITCH_MS) return false
      snapRef.current = dir > 0 ? n - 1 : 0
      velRef.current = 0
      modeRef.current = 'snap'
      dragRef.current = null
      capturedRef.current = false
      kick()
      st.step(dir)
      return true
    },
    [kick, n],
  )

  // 滚轮（对齐原站）：累加目标位置 → 75 刚度弹簧跟手；停 140ms 后吸附最近卡；悬停轮盘更灵敏
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      if (Math.abs(d) < 1) return
      e.preventDefault()
      const maxA = n - 1
      const wheelDir: -1 | 1 = d > 0 ? 1 : -1
      if (reducedMotion()) {
        if (wheelDir < 0 && angleRef.current <= 0.02) switchEdge(-1)
        else if (wheelDir > 0 && angleRef.current >= maxA - 0.02) switchEdge(1)
        else stepTo(wheelDir)
        return
      }
      closeFocus()
      const pitch = cardPitch()
      const boost = hoverRef.current ? HOVER_BOOST : 1
      const clamped = Math.max(-WHEEL_MAX_DELTA, Math.min(WHEEL_MAX_DELTA, d))
      const base = modeRef.current === 'wheel' ? wheelGoalRef.current : angleRef.current
      let nextGoal = base + (clamped * WHEEL_PX * boost) / pitch
      // 越界橡皮筋：端点外只走 WHEEL_EDGE，停手后 snap 回端点；不会跳回另一头
      if (nextGoal < 0) {
        nextGoal = base <= 0
          ? Math.max(-WHEEL_EDGE, base + (nextGoal - base) * 0.28)
          : Math.max(-WHEEL_EDGE, nextGoal * 0.28)
      } else if (nextGoal > maxA) {
        nextGoal = base >= maxA
          ? Math.min(maxA + WHEEL_EDGE, base + (nextGoal - base) * 0.28)
          : Math.min(maxA + WHEEL_EDGE, maxA + (nextGoal - maxA) * 0.28)
      }

      // 端点继续向外滚：同手势累计越界滚轮量，达到阈值后切上一/下一视图（橡皮筋保留给未达阈值的推拉）
      const now = performance.now()
      const hitStart = wheelDir < 0 && base <= 0.02 && angleRef.current <= 0.06
      const hitEnd = wheelDir > 0 && base >= maxA - 0.02 && angleRef.current >= maxA - 0.06
      const ed = edgeRef.current
      if (hitStart || hitEnd) {
        if (now - ed.last > EDGE_IDLE_MS) {
          ed.armed = true
          ed.acc = 0
          ed.dir = 0
        }
        ed.last = now
        if (ed.dir !== wheelDir) {
          ed.dir = wheelDir
          ed.acc = 0
        }
        if (ed.armed) {
          const st = useView.getState()
          if (now - st.switchAt >= SWITCH_MS) {
            ed.acc += Math.min(Math.abs(d), 120)
            if (ed.acc >= EDGE_WHEEL_TRIGGER) {
              ed.acc = 0
              ed.armed = false
              if (switchEdge(wheelDir)) return
            }
          } else {
            ed.acc = 0
          }
        }
      } else {
        ed.acc = 0
        ed.dir = 0
      }

      wheelGoalRef.current = nextGoal
      wheelAtRef.current = now
      modeRef.current = 'wheel'
      snapRef.current = null
      kick()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [closeFocus, kick, n, stepTo, switchEdge])

  /**
   * 全屏指针联动：屏幕任意位置滑动/点击都带动下方流光与水波律动，
   * 展示区（拱轮 + 卡下信息 + Visit）内满强度；区外按到展示区矩形的距离柔和衰减（最低 ~0.2 底噪，不绝零），
   * 边界没有硬切换。光斑层与流光带同宽（全屏通栏），指针走到两侧也不会被内容框硬裁。
   */
  const trackIx = (e: PointerEvent, bump: number) => {
    const zone = zoneRef.current
    const ix = ixRef.current
    if (!zone) return
    const zr = zone.getBoundingClientRect()
    const nx = (e.clientX - zr.left) / Math.max(1, zr.width)
    const ny = (e.clientY - zr.top) / Math.max(1, zr.height)
    // 视差坐标允许略微越界（区外仍有一点点视差），限制在温和范围
    ix.nx = Math.max(-0.3, Math.min(1.3, nx))
    ix.ny = Math.max(-0.4, Math.min(1.4, ny))
    // 光斑层 .works-glow-ptr-wrap 与 .works-glow 同宽同基准（视口中线 + --glow-shift），换算成层内像素
    const wrapW = Math.max(window.innerWidth, zr.width * 1.5)
    const wrapLeft = zr.left + zr.width / 2 - wrapW / 2
    ix.tpx = e.clientX - wrapLeft
    ix.tpy = e.clientY - zr.top
    if (!ix.init) {
      // 第一次进入：光斑直接落在指针处，不从左上角飞过来
      ix.init = true
      ix.x = ix.nx
      ix.y = ix.ny
      ix.px = ix.tpx
      ix.py = ix.tpy
    }
    ix.e = Math.min(1, ix.e + bump)
  }

  useEffect(() => {
    // 预热副本（inert）/ 退场过渡期间不响应全局指针：避免隐形副本跟着跑 rAF
    const live = () => {
      const el = rootRef.current
      if (!el || el.closest('[inert]') || getComputedStyle(el).visibility === 'hidden') return false
      return useView.getState().active === 'works'
    }
    const weightAt = (x: number, y: number) => {
      const zr = zoneRef.current?.getBoundingClientRect()
      if (!zr) return 1
      const dx = Math.max(zr.left - x, 0, x - zr.right)
      const dy = Math.max(zr.top - y, 0, y - zr.bottom)
      if (dx === 0 && dy === 0) return 1
      return 0.2 + 0.8 * Math.exp(-Math.hypot(dx, dy) / 320)
    }
    const onMove = (e: PointerEvent) => {
      if (!live()) return
      const w = weightAt(e.clientX, e.clientY)
      const ix = ixRef.current
      ix.w = w
      const dragging = !!dragRef.current?.down && movedRef.current > 4
      // 全屏滑动：展示区满强度 0.22，区外按权重柔和衰减；拖拽时能量更大
      trackIx(e, (dragging ? 0.3 : 0.2) * (0.3 + 0.7 * w))
      kick()
    }
    const onDown = (e: PointerEvent) => {
      if (!live()) return
      if (e.button !== 0) return
      const w = weightAt(e.clientX, e.clientY)
      const ix = ixRef.current
      ix.w = w
      // 点击脉冲：展示区内 1.0，越远越轻，但不会完全没反应；平复更慢，像水波余韵
      ix.pulse = Math.max(ix.pulse, 0.35 + 0.65 * w)
      trackIx(e, 0.26 * (0.3 + 0.7 * w))
      kick()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [kick])
  /** 点击命中：把视口坐标换成 stage 内坐标问 WebGL 渲染器 */
  const hitAt = (clientX: number, clientY: number) => {
    const stage = stageRef.current
    const r = rendererRef.current
    if (!stage || !r) return null
    const sr = stage.getBoundingClientRect()
    return r.hitTest(clientX - sr.left, clientY - sr.top)
  }

  /** 鼠标样式提示（原站 affordance）：卡片上 zoom-in，聚焦时 zoom-out，否则默认 grab */
  const updateCursor = (clientX: number, clientY: number) => {
    const stage = stageRef.current
    if (!stage) return
    const f = focusRef.current
    const next = f.target > 0 ? 'close' : hitAt(clientX, clientY) ? 'open' : ''
    if ((stage.dataset.cur || '') !== next) {
      if (next) stage.dataset.cur = next
      else delete stage.dataset.cur
    }
  }

  // 拖拽（对齐原站）：按下 1:1 跟手；松手按最后 100ms 速度外推 0.3s 吸附，快甩多跨一卡
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const now = performance.now()
    const ed = edgeRef.current
    ed.acc = 0
    ed.dir = 0
    ed.armed = true
    ed.last = now
    dragRef.current = { down: true, x: e.clientX, t: now, pitch: cardPitch(), samples: [{ x: e.clientX, t: now }] }
    movedRef.current = 0
    // 点一下居中卡 = 放大聚焦（再点收回）；真正的拖拽在 onPointerMove 里才收回聚焦
    // 流光脉冲与指针能量由外层的 onZoneDown 统一注入（展示区范围内才触发）
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d?.down) {
      updateCursor(e.clientX, e.clientY)
      return
    }
    const now = performance.now()
    const dx = e.clientX - d.x
    d.x = e.clientX
    d.t = now
    movedRef.current += Math.abs(dx)
    if (movedRef.current > 4 && !capturedRef.current) {
      capturedRef.current = true
      closeFocus()
      ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    }
    // 采样只保留最后 100ms，用来到松手时算甩动速度
    d.samples.push({ x: e.clientX, t: now })
    while (d.samples.length > 2 && now - d.samples[0].t > DRAG_SAMPLE_MS) d.samples.shift()
    // 流光能量由外层 onZoneMove 注入（拖拽时给得更多）
    if (movedRef.current <= 4) return

    // 原站 1:1 跟手：向右拖 → 内容右移 → 轮盘角度往回走；到两端带阻尼橡皮筋，松手弹回终点，不越界不循环
    const curA = angleRef.current
    const maxA = n - 1
    let next = curA - dx / d.pitch
    const pushStart = next < 0 && curA <= 0.04
    const pushEnd = next > maxA && curA >= maxA - 0.04
    // 端点继续向外拖：累计真实越界位移，达到阈值直接切上一/下一视图（未达阈值继续橡皮筋回弹）
    if (pushStart || pushEnd) {
      const dir: -1 | 1 = pushStart ? -1 : 1
      const ed = edgeRef.current
      const nowEdge = performance.now()
      if (nowEdge - ed.last > EDGE_IDLE_MS) {
        ed.armed = true
        ed.acc = 0
        ed.dir = 0
      }
      ed.last = nowEdge
      if (ed.dir !== dir) {
        ed.dir = dir
        ed.acc = 0
      }
      if (ed.armed) {
        const st = useView.getState()
        if (nowEdge - st.switchAt >= SWITCH_MS) {
          ed.acc += Math.abs(dx)
          if (ed.acc >= EDGE_DRAG_TRIGGER) {
            ed.acc = 0
            ed.armed = false
            if (switchEdge(dir)) {
              const ce = e.currentTarget as HTMLElement
              if (ce.hasPointerCapture?.(e.pointerId)) ce.releasePointerCapture(e.pointerId)
              return
            }
          }
        } else {
          ed.acc = 0
        }
      }
    } else if (curA > 0.04 && curA < maxA - 0.04) {
      const ed = edgeRef.current
      ed.acc = 0
      ed.dir = 0
    }
    if (next < 0) {
      next = curA <= 0 ? Math.max(-DRAG_EDGE, curA + (next - curA) * 0.28) : Math.max(-DRAG_EDGE, next * 0.28)
    } else if (next > maxA) {
      next = curA >= maxA ? Math.min(maxA + DRAG_EDGE, curA + (next - curA) * 0.28) : Math.min(maxA + DRAG_EDGE, maxA + (next - maxA) * 0.28)
    }
    angleRef.current = next
    velRef.current = 0
    snapRef.current = null
    modeRef.current = 'idle'
    apply()
    kick()
  }

  /** 点击舞台（非拖拽）：聚焦 / 收回聚焦 / 侧卡转焦 */
  const handleStageClick = (clientX: number, clientY: number) => {
    const stage = stageRef.current
    if (!stage) return
    const f = focusRef.current
    // 聚焦中：任意点击都先收回（再点恢复），与原站一致
    if (f.target > 0 || f.t > 0.01) {
      closeFocus()
      return
    }
    const hit = hitAt(clientX, clientY)
    if (!hit) return
    const idx = hit.index
    const curAngle = angleRef.current
    if (idx === Math.round(curAngle) && Math.abs(curAngle - idx) < 0.05 && modeRef.current === 'idle') {
      enterFocus(idx) // 居中卡 → 放大聚焦、邻居退场
    } else {
      focusCard(idx) // 侧卡 → 转焦到中间
    }
  }

  const finishDrag = (e?: React.PointerEvent) => {
    capturedRef.current = false
    const d = dragRef.current
    if (!d?.down) return
    dragRef.current = { ...d, down: false }
    if (movedRef.current > 4) {
      const now = performance.now()
      const s0 = d.samples[0]
      const s1 = d.samples[d.samples.length - 1]
      let vpx = 0
      if (s0 && s1 && s1.t > s0.t && now - s1.t < 130) {
        vpx = (-(s1.x - s0.x) / (s1.t - s0.t)) * 1000
      }
      const vCards = vpx / d.pitch
      if (reducedMotion()) {
        velRef.current = 0
        snapRef.current = Math.max(0, Math.min(n - 1, Math.round(angleRef.current)))
        modeRef.current = 'snap'
      } else {
        const angle = angleRef.current
        let landing = Math.max(0, Math.min(n - 1, Math.round(angle + vCards * DRAG_FORCE)))
        // 快甩且松手时已贴近某张卡 → 按原站再跨一卡
        if (Math.abs(vpx) > FLICK_PX && Math.abs(landing - angle) < 0.12) {
          landing = Math.max(0, Math.min(n - 1, landing + Math.sign(vpx)))
        }
        snapRef.current = landing
        velRef.current = Math.max(-VMAX, Math.min(VMAX, vCards))
        modeRef.current = 'snap'
      }
      kick()
    } else if (e) {
      // 位移 ≤ 4px：当作点击处理
      handleStageClick(e.clientX, e.clientY)
    }
    dragRef.current = null
  }

  // 左右方向键切卡（只在本视图可见时生效）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = rootRef.current
      if (!el || el.closest('[inert]') || getComputedStyle(el).visibility === 'hidden') return
      if (useView.getState().active !== 'works') return
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && t.closest('input, select, textarea, [contenteditable="true"], [role="menu"], [aria-haspopup="menu"][aria-expanded="true"], [data-no-view-wheel]')) return
      if (e.key === 'ArrowLeft') {
        if (angleRef.current <= 0.03 && modeRef.current !== 'wheel') {
          if (switchEdge(-1)) return
        }
        stepTo(-1)
      } else if (e.key === 'ArrowRight') {
        if (angleRef.current >= n - 1 - 0.03 && modeRef.current !== 'wheel') {
          if (switchEdge(1)) return
        }
        stepTo(1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [n, stepTo, switchEdge])

  /** 量舞台/画布几何并通知 WebGL 渲染器（--glow-shift 也在这里统一写，保证 wrap 变换已生效） */
  const sizeStage = useCallback(() => {
    const zone = zoneRef.current
    const wrap = glWrapRef.current
    const stage = stageRef.current
    if (zone) {
      const zr = zone.getBoundingClientRect()
      zone.style.setProperty('--glow-shift', `${(window.innerWidth / 2 - (zr.left + zr.width / 2)).toFixed(1)}px`)
    }
    if (!wrap || !stage) return
    const wr = wrap.getBoundingClientRect()
    const sr = stage.getBoundingClientRect()
    if (wr.width < 2 || wr.height < 2) return
    rendererRef.current?.resize({
      w: wr.width,
      h: wr.height,
      centerX: sr.left + sr.width / 2 - wr.left,
      offsetX: sr.left - wr.left,
      stageW: sr.width,
      stageH: sr.height,
    })
  }, [])

  // WebGL 舞台：挂载 / 切语言时创建渲染器与占位卡纹理（画进 FBO → 镜头着色器）
  useLayoutEffect(() => {
    const canvas = glCanvasRef.current
    if (!canvas) return
    const r = createWorksRenderer(
      canvas,
      works.map((w, i) => ({ meta: w.meta ?? '', num: String(i + 1).padStart(2, '0') })),
    )
    rendererRef.current = r
    sizeStage()
    apply()
    if (modeRef.current === 'idle') scheduleAmbient()
    return () => {
      if (rendererRef.current === r) rendererRef.current = null
      r.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang])

  // 首帧落位 + 尺寸变化时重算点阵段宽 / 舞台几何；页面隐藏时暂停镜头波浪
  useLayoutEffect(() => {
    const measure = () => {
      const el = trackRef.current
      const w = el?.clientWidth ?? 0
      segRef.current = n > 0 ? w / n : 0
      if (el && w > 0) {
        // 圆角小方块阵列：节距按轨道宽度取整分配（约 16px 一块），正好铺满、两端不出半块
        const count = Math.max(1, Math.round(w / 16))
        el.style.setProperty('--sq-pitch', `${(w / count).toFixed(3)}px`)
      }
      sizeStage()
      apply()
    }
    measure()
    window.addEventListener('resize', measure)
    const onVis = () => {
      if (document.hidden) {
        stopAmbient()
      } else {
        apply()
        if (modeRef.current === 'idle' && rafRef.current === null) scheduleAmbient()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('resize', measure)
      document.removeEventListener('visibilitychange', onVis)
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      stopAmbient()
    }
  }, [n, apply, sizeStage, stopAmbient, scheduleAmbient])

  /** 进度条长按拖动状态：按下先不动，位移 >3px 才算拖动；没拖动过松手仍按“点击某段跳转”处理 */
  const trackDragRef = useRef<{ down: boolean; moved: boolean; startX: number } | null>(null)

  /** 指针横坐标 → 对应的轮盘角度（0..n-1 连续；指针在某段中心时正好停在某张卡） */
  const trackAngleAt = (clientX: number) => {
    const el = trackRef.current
    if (!el) return 0
    const r = el.getBoundingClientRect()
    const f = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)))
    return Math.max(0, Math.min(n - 1, f * n - 0.5))
  }

  /** 进度条按下：捕获指针，准备长按拖动（反向驱动卡片轮）；未位移松手 = 点击跳段 */
  const onTrackDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const el = trackRef.current
    if (!el) return
    trackDragRef.current = { down: true, moved: false, startX: e.clientX }
    el.setPointerCapture?.(e.pointerId)
  }

  /** 长按拖动进度条：轮盘角度 1:1 跟着指针位置走（进度高亮/流光同步），松手磁吸最近卡 */
  const onTrackMove = (e: React.PointerEvent) => {
    const d = trackDragRef.current
    if (!d?.down) return
    if (!d.moved && Math.abs(e.clientX - d.startX) > 3) {
      d.moved = true
      closeFocus()
    }
    if (!d.moved) return
    const next = trackAngleAt(e.clientX)
    angleRef.current = next
    velRef.current = 0
    snapRef.current = null
    modeRef.current = 'idle'
    if (reducedMotion()) {
      energyRef.current = 0
      apply()
      return
    }
    apply()
    kick()
  }

  const onTrackUp = (e: React.PointerEvent) => {
    const d = trackDragRef.current
    trackDragRef.current = null
    const el = trackRef.current
    if (el?.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)
    if (!d?.down) return
    if (!d.moved) {
      // 没拖动：点击某段 → 轮盘平滑转到对应卡片
      if (!el) return
      const r = el.getBoundingClientRect()
      const idx = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / Math.max(1, r.width)) * n)))
      focusCard(idx)
      return
    }
    const angle = angleRef.current
    const target = Math.max(0, Math.min(n - 1, Math.round(angle)))
    if (reducedMotion()) {
      angleRef.current = target
      apply()
      return
    }
    snapRef.current = target
    velRef.current = 0
    modeRef.current = 'snap'
    kick()
  }

  const cur = works[active]
  const openItem = (w: (typeof works)[number]) => {
    if (w.href === 'TODO') announceTodo(w.title)
    else window.open(w.href, '_blank', 'noopener,noreferrer')
  }
  const openCur = () => openItem(cur)

  return (
    // 背景纯黑（对照原站 Works 截图：黑底 + 光带 + 卡片），装饰只留 BackdropFX 的入场扫描
    <div ref={rootRef} data-view="works" data-view-scroll className="relative h-full overflow-y-auto overflow-x-clip bg-black">
      <BackdropFX />

      <div className="relative z-[2] mx-auto w-full max-w-[1180px] px-6 pb-8 pt-14 md:pl-[13rem] md:pr-8 md:pt-[4.5rem]">
        <header className="max-w-[700px] select-none -ml-1 md:-ml-7">
          <MeasuredTitle
            as="h1"
            replayKey="works"
            hollow
            anchors
            leader
            loop
            loopMs={1700}
            rhythm
            startDelay={140}
            className="text-[3.1rem] font-bold leading-[1.02] tracking-[-0.03em] text-white md:text-[4.5rem]"
          >
            {ui.worksHeading}
          </MeasuredTitle>
          <ScrambleText
            className="mt-4 max-w-[720px] text-[13.5px] leading-6 text-white/[0.52] md:text-[14.5px] md:leading-7"
            text={ui.worksSub}
            replayKey={`works-${lang}`}
            startDelay={220}
          />
        </header>

        {/*
          项目展示区（流光带范围）：弧形拱轮 + 卡下信息 + Visit 按钮。
          流光只在这一段里铺开（在卡片之下、进度条之上），底部进度条落在带外的深色区域里。
          isolate 把 z 层关在本区里：流光 z-0 / 指针光斑 z-1 / 卡片与文案 z-2。
        */}
        <div ref={zoneRef} className="relative isolate">
          {/* 流光背景：粉紫蓝流体，三层视差；在卡片之下、进度条之上，收敛在展示区中间带 */}
          <div aria-hidden className="works-glow">
            {[0, 1, 2].map((k) => (
              <div
                key={k}
                ref={(el) => {
                  glowRefs.current[k] = el
                }}
                className="works-glow-move"
              >
                <div className={`works-glow-inner works-glow-${k === 0 ? 'a' : k === 1 ? 'b' : 'c'}`} />
              </div>
            ))}
          </div>

          {/* 丝缕高光 + 微尘粒子：叠在主丝带上的细亮丝与星点，缓慢漂移明灭，增加层次（纯 CSS） */}
          <div aria-hidden className="works-glow-silk">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div aria-hidden className="works-glow-dust" />

          {/* 指针局部光斑：与流光带同宽（全屏通栏），在基础流光之上、卡片之下；跟随光标、划过渐亮、点击脉冲，移开慢慢平复 */}
          <div aria-hidden className="works-glow-ptr-wrap">
            <div ref={glowPtrRef} className="works-glow-ptr" data-on="0">
              <div className="works-glow-ptr-core" />
            </div>
          </div>

          {/* 弧形拱轮：卡片由 ./worksGL 的 WebGL2 管线绘制（FBO 卡片 → 镜头着色器），
              canvas 全屏通栏宽以容纳两侧被弯曲/色散的侧翼，外缘 10% 由镜头着色器淡出 */}
          <div
            ref={stageRef}
            data-no-view-wheel
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => finishDrag(e)}
            onPointerCancel={() => finishDrag()}
            onPointerEnter={() => {
              hoverRef.current = true
            }}
            onPointerLeave={() => {
              hoverRef.current = false
              if (!capturedRef.current) finishDrag()
              if (stageRef.current) delete stageRef.current.dataset.cur
            }}
            className="arc-stage relative z-[2] mt-6 h-[286px] touch-pan-y select-none md:mt-8 md:h-[340px]"
          >
            {/* 全屏通栏画布：以视口中线居中（--glow-shift），左右超出内容区，两侧卡片不会被裁在内容框里 */}
            <div ref={glWrapRef} aria-hidden className="works-gl">
              <canvas ref={glCanvasRef} className="block h-full w-full" />
            </div>
            {/* 屏幕阅读器可读的项目列表（卡片本体是 canvas） */}
            <ul className="sr-only">
              {works.map((w, i) => (
                <li key={w.id}>
                  <button type="button" onClick={() => focusCard(i)}>
                    {String(i + 1).padStart(2, '0')} {w.title}
                  </button>
                </li>
              ))}
            </ul>
        </div>

        {/* 卡下信息：同一行「01 / 10 · 项目名」，下面一句简介 + 按钮 */}
        <div className="relative z-[2] mt-1 flex select-none flex-col items-center text-center md:mt-2">
          <div key={active} className="works-info-in flex flex-col items-center">
            <div className="flex items-baseline justify-center gap-3">
              <span className="font-mono text-[11px] uppercase tracking-[0.22em] text-white/[0.46] [text-shadow:0_1px_8px_rgba(0,0,0,0.6)]">
                {String(active + 1).padStart(2, '0')}
                <span className="mx-1.5 text-white/[0.26]">/</span>
                {String(n).padStart(2, '0')}
              </span>
              <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-white/[0.96] [text-shadow:0_1px_16px_rgba(0,0,0,0.55)] md:text-[21px]">{cur.title}</h2>
            </div>
            <p className="mt-2 max-w-[560px] text-[13px] leading-6 text-white/[0.62] [text-shadow:0_1px_10px_rgba(0,0,0,0.55)] md:text-[13.5px] md:leading-7">{cur.blurb}</p>
          </div>
          <span className="visit-wrap relative mt-4 inline-flex md:mt-5">
            <button
              type="button"
              onClick={openCur}
              title={
                cur.href === 'TODO'
                  ? lang === 'zh'
                    ? '项目页待接入'
                    : 'project page pending'
                  : cur.href
              }
              className="visit-btn group relative inline-flex h-[52px] items-center gap-3 overflow-hidden rounded-[14px] border border-white/[0.15] bg-[#070b11]/92 px-7 font-sans text-[15.5px] font-medium tracking-[0.01em] text-white/[0.96] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_22px_48px_-26px_rgba(0,0,0,0.98)] transition-[transform,background-color,border-color,box-shadow] duration-200 hover:-translate-y-[2px] hover:border-white/[0.32] hover:bg-[#101825] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_28px_56px_-26px_rgba(0,0,0,1),0_0_28px_-6px_rgba(190,170,255,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-black active:translate-y-[1px] active:scale-[0.965] active:duration-75"
            >
              {/* 与轮切换联动：active 变化就重播一次微光 */}
              <span key={`pulse-${active}`} aria-hidden className="visit-pulse pointer-events-none absolute inset-0" />
              <span aria-hidden className="work-sheen pointer-events-none absolute inset-0" />
              <span className="relative">{ui.worksVisit}</span>
              <span
                aria-hidden
                className="relative text-[13px] leading-none text-white/55 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              >
                ↗
              </span>
            </button>
            {/* 右上角星芒：原视频按钮右上角那枚小 sparkle，常亮呼吸、悬停更亮更闪 */}
            <span aria-hidden className="visit-spark pointer-events-none absolute -right-[5px] -top-[5px] h-[12px] w-[12px]">
              <svg viewBox="0 0 12 12" fill="currentColor" className="h-full w-full">
                <path d="M6 .4c.32 3.04 1.66 4.66 5.6 5.6-3.94.94-5.28 2.56-5.6 5.6C5.68 8.56 4.34 6.94.4 6 4.34 5.06 5.68 3.44 6 .4Z" />
              </svg>
            </span>
          </span>
        </div>
        </div>
        {/* ↑ 项目展示区 / 流光带结束；下面进度条在带外的深色底上 */}

        {/* 底部进度：一排圆角小方块（CSS 平铺，单节点）+ 成比例渐变高亮（单个胶囊，遮罩对齐方块）
            有限区间 0..n-1 不套圈；点某一段 → 轮盘慢慢转到对应卡片 */}
        <div
          ref={trackRef}
          role="group"
          aria-label={lang === 'zh' ? '作品进度，点击某段跳到对应作品' : 'Works progress — click a segment to jump'}
          className="prog-track mt-7 md:mt-8"
          onPointerDown={onTrackDown}
          onPointerMove={onTrackMove}
          onPointerUp={onTrackUp}
          onPointerCancel={onTrackUp}
        >
          <div aria-hidden className="prog-halo-wrap">
            <div ref={haloRef} className="prog-halo" style={{ width: `${100 / n}%` }} />
          </div>
          <div aria-hidden className="prog-base" />
          <div ref={litRef} aria-hidden className="prog-lit">
            <div ref={pillRef} className="prog-pill" style={{ width: `${100 / n}%` }} />
          </div>
        </div>
      </div>

      <AnimatePresence>
        {todo ? (
          <motion.div
            key="todo"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.985 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed inset-x-0 bottom-6 z-30 mx-auto w-fit rounded-full border border-white/[0.14] bg-[#0b141d]/92 px-4 py-2 font-mono text-[10.5px] tracking-[0.08em] text-white/60"
            role="status"
          >
            《{todo}》{lang === 'zh' ? '项目页待接入 · TODO' : 'project page pending · TODO'}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}