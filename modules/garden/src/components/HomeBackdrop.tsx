import { useEffect, useRef } from 'react'
import { ASSETS } from '../data/assets'

/**
 * Home 背景 —— 三层结构（对照原站 Home 段：黑白印刷 → 指针处显影）。
 *
 *   底层：home-bg-mono.webp —— 横图烘成的灰阶 + 印刷网点（网点在图层里，不平铺整屏）。
 *   中层：<canvas> —— 把彩色同取景图铺在同一套坐标上，用一张"笔迹遮罩"裁出显影区。
 *   上层：终端 / 玻璃图标（在 HomeView，z 更高）。
 *
 * 取景（N+6 修正）：横图按 125vw 铺、左移 2.5vw → 图从 -2.5vw 铺到 122.5vw，左侧没有黑边；
 *   高度 = 125vw / 1.7778（1440 下 = 1012px），顶部对齐，底部自然裁掉 112px（裁在腿部）。
 *
 * 显影（N+8 Canvas 版）：不再叠多层 DOM mask，改成一张低分辨率"笔迹画布"：
 *   - pointermove 时沿轨迹补点，用软边径向笔刷往画布上盖章；
 *   - 每帧对画布做一次 destination-out 淡出，于是旧笔迹自然衰减成长拖尾；
 *   - 停手后先 holdMs 不动，再用更大的衰减系数快速收到干净，收完清空并停掉 rAF；
 *   - 彩色图与灰阶底图共用同一 plate 坐标，显影区与网点严丝合缝。
 *
 * 调参入口（全在这一个对象里，改完刷新即可）：
 *   radius      —— 单次显影半径（px），笔刷软边直径 = 2×radius
 *   maskScale   —— 笔迹画布分辨率比例（越小越省、边缘越软）
 *   moveDecay   —— 移动时每帧衰减（越接近 1，尾巴越长）
 *   idleDecay   —— 停手后每帧衰减（越小收得越快）
 *   holdMs      —— 停手后保持不动的时长
 *   spacing     —— 补点间距 = radius × spacing（快划不出现断点）
 */
const TRAIL = {
  radius: 175,
  maskScale: 0.5,
  moveDecay: 0.95,
  idleDecay: 0.935,
  holdMs: 420,
  spacing: 0.22,
  /** 能量低于此值就认为已经收干净，清空画布并停 rAF */
  stopBelow: 0.012,
}

const MONO = ASSETS.homeBgMono
const COLOR = ASSETS.homeBgColor

export default function HomeBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    /** 低分辨率笔迹遮罩：只在上面盖章 / 淡出，最后整体放大当 alpha 用 */
    const mask = document.createElement('canvas')
    const mctx = mask.getContext('2d')
    if (!mctx) return

    let W = 0
    let H = 0
    let MW = 0
    let MH = 0
    const plate = { x: 0, y: 0, w: 0, h: 0 }

    const resize = () => {
      W = canvas.clientWidth || window.innerWidth
      H = canvas.clientHeight || window.innerHeight
      canvas.width = W
      canvas.height = H
      MW = Math.max(1, Math.round(W * TRAIL.maskScale))
      MH = Math.max(1, Math.round(H * TRAIL.maskScale))
      mask.width = MW
      mask.height = MH
      plate.w = W * 1.25
      plate.h = plate.w / 1.7778
      plate.x = W * 0.6 - plate.w / 2
      plate.y = 0
    }
    resize()

    const img = new Image()
    let ready = false
    img.onload = () => {
      ready = true
      draw()
    }
    img.src = COLOR

    let raf = 0
    let running = false
    let energy = 0
    let lastX = 0
    let lastY = 0
    let hasLast = false
    let lastMoveAt = 0
    let holdUntil = 0

    /** 软边笔刷：中心实、外圈快速收，落一次就是一个显影圆 */
    const stamp = (x: number, y: number) => {
      const cx = x * TRAIL.maskScale
      const cy = y * TRAIL.maskScale
      const r = TRAIL.radius * TRAIL.maskScale
      const g = mctx.createRadialGradient(cx, cy, 0, cx, cy, r)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.55, 'rgba(255,255,255,0.97)')
      g.addColorStop(0.82, 'rgba(255,255,255,0.5)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      mctx.fillStyle = g
      mctx.beginPath()
      mctx.arc(cx, cy, r, 0, Math.PI * 2)
      mctx.fill()
    }

    const fadeMask = (k: number) => {
      mctx.globalCompositeOperation = 'destination-out'
      mctx.fillStyle = `rgba(0,0,0,${(1 - k).toFixed(4)})`
      mctx.fillRect(0, 0, MW, MH)
      mctx.globalCompositeOperation = 'source-over'
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      if (!ready) return
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(img, plate.x, plate.y, plate.w, plate.h)
      // 用笔迹遮罩当 alpha：只在画过的地方留下彩色
      ctx.globalCompositeOperation = 'destination-in'
      ctx.drawImage(mask, 0, 0, MW, MH, 0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
    }

    const loop = () => {
      const now = performance.now()
      const moving = now - lastMoveAt < 80
      if (moving) {
        fadeMask(TRAIL.moveDecay)
        energy *= TRAIL.moveDecay
      } else if (now > holdUntil) {
        fadeMask(TRAIL.idleDecay)
        energy *= TRAIL.idleDecay
      }
      draw()
      if (moving || now <= holdUntil || energy > TRAIL.stopBelow) {
        raf = requestAnimationFrame(loop)
      } else {
        running = false
        raf = 0
        mctx.clearRect(0, 0, MW, MH)
        ctx.clearRect(0, 0, W, H)
      }
    }

    const onMove = (e: PointerEvent) => {
      const x = e.clientX
      const y = e.clientY
      if (!hasLast) {
        lastX = x
        lastY = y
        hasLast = true
        stamp(x, y)
      } else {
        const dx = x - lastX
        const dy = y - lastY
        const dist = Math.hypot(dx, dy)
        const step = Math.max(4, TRAIL.radius * TRAIL.spacing)
        if (dist >= step) {
          const n = Math.floor(dist / step)
          for (let i = 1; i <= n; i += 1) {
            stamp(lastX + (dx * i) / n, lastY + (dy * i) / n)
          }
          lastX = x
          lastY = y
        } else if (dist > 0.6) {
          stamp(x, y)
          lastX = x
          lastY = y
        }
      }
      energy = Math.min(1.4, energy + 0.3)
      lastMoveAt = performance.now()
      holdUntil = lastMoveAt + TRAIL.holdMs
      if (!running) {
        running = true
        raf = requestAnimationFrame(loop)
      }
    }

    const onLeave = () => {
      holdUntil = 0
    }

    const onResize = () => {
      resize()
      draw()
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onMove, { passive: true })
    window.addEventListener('pointerleave', onLeave)
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
      window.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('resize', onResize)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  /**
   * 两层图共用同一取景：125vw 宽、左移 2.5vw、顶对齐。
   * 1440×900 下 = 1800×1012，左边缘 -36（不出黑边），底边 +112（裁在腿上）。
   */
  const plate = {
    position: 'absolute' as const,
    top: 0,
    left: 'calc(60vw - 62.5vw)',
    width: '125vw',
    height: 'calc(125vw / 1.7778)',
    backgroundSize: '100% 100%',
    backgroundRepeat: 'no-repeat',
  }

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden bg-[#101317]">
      {/* 1 · 灰阶 + 网点 */}
      <div style={{ ...plate, backgroundImage: `url(${MONO})` }} />

      {/* 2 · 彩色显影：一张全屏 canvas，遮罩由 pointer 笔迹累积而成 */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  )
}
