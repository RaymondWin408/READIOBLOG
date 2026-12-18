import { useEffect, useRef } from 'react'
import { ASSETS } from '../data/assets'

/**
 * 全屏水膜（N+32：对照原站 RippleDistortion / 效果展示.mp4 Contact 段重做）。
 *
 * 原站视频形态（源码 Footer.tsx + RippleDistortion.tsx）：
 *   - 底图是「未显彩」的水墨/素描态；指针每移动约 15px 落一枚软笔刷印章（brushSize 200），
 *     印章不是扩散圆环，而是一整块圆心渐隐的软斑：初始覆盖约 150px（scale 1.5），
 *     约 1s 内膨胀到 spread×，同时透明度按 500× / 3.8s 衰减——
 *     可感知显彩范围收敛在划开轨迹附近（单枚约 120→210px 半径），约 1.2s 内平滑回落水墨；
 *   - 快划：印章密集叠加（additive），显彩更亮、拖尾更长；慢移：稀疏、轻；
 *     点击：power≈1.7 的局部强扰动（约 400px 内短促绽放后回落）；
 *   - 位移场：wave = amount/(1+0.85·amount)；theta = wave·swirl·2π (swirl 0.35)；
 *     push = (sinθ, cosθ)·wave·strength (0.05 图像 UV)；底图按 push 折射采样，
 *     彩色原图按 push·0.24 采样（与底图紧密套准，只有轻微水膜错位）；
 *   - 显彩权重 reach = smoothstep(0.015, 0.28, amount)：划开整块显彩色原图，衰减连续回水墨；
 *   - 波峰高光：位移场梯度求法线 + 定向光 pow 22（glint 0.45），柔和冷白，集中在笔触边缘/波脊。
 *
 * 实现：Canvas 2D 双层像素（inkData 彩色水墨态 + colorPixels 原图彩色态，同构图同几何烘焙），
 * 低分辨率波场画布渲染印章（additive 径向渐变精灵），读取 alpha 场后预计算
 * pushX/pushY/reach/glint 四通道浮点场，基线像素双线性采样 + 双线性图像采样混合。
 * 顶层光泽 Canvas（z-35，pointer-events:none）只保留很淡的柔光晕，不画圆环；盖在文字上但不挡交互。
 * 仅签名逐字极微动；胶囊/按钮/版权等 UI 不随水波运动。
 * 收缩后脏区从水墨源恢复、光泽层清空、rAF 自停；inert 预热副本与 reduced-motion 不启用。
 */
type Stamp = {
  x: number // CSS px（相对画布左上）
  y: number
  scale: number
  target: number
  size: number
  op: number
}

type Target = {
  el: HTMLElement
  ch: HTMLElement | null
  x: number
  y: number
  w: number
  h: number
  factor: number
  last: string
  lastCh: string
}

// 签名水波采样点（相对字母盒中心的偏移比例）：中心 + 四向，找波峰/波脊落在哪一块
const SIG_SAMPLES: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [-0.3, 0],
  [0.3, 0],
  [0, -0.28],
  [0, 0.28],
]

// N+34：主背景改为用户指定的 contact.jpg（3111×1400 自然横版，EXIF Orientation=8 由浏览器自动转正）。
// 水墨态 contact-bg-baked.webp 由同一张图转 90° 后灰阶烘焙（2400×1080 同比例），与彩色原态严格同构图。
const IMG_SRC = ASSETS.contactBg
const COLOR_SRC = ASSETS.contactColor

const TAU = Math.PI * 2
const START_SCALE = 1.5
const SPREAD = 3.8 // 显彩收敛在划开轨迹附近（原站 5；半径更收，不向外传播太远）
const GROW_RATE = 1.05 // 略缓于原站 1.09，软斑舒展更柔和
const FADE = 4.2 // 原站 3.8s；略放缓，显原彩后更从容地淡回水墨（500× 衰减）
const LIFE_K = Math.log(500)
const SWIRL = 0.35
const STRENGTH = 0.048
const GLINT = 0.36
const RINGS = 3
const AMT_MAX = 2.6 // 场值编码上限：alpha 累加裁剪在 1 → amount 最大 2.6
const PRUNE = 0.07 // 印章透明度低于此值：可见显彩已消失（amount≈0.005），提前收尾
const NAME_FACTOR = 0.22

const SPR = 192
const EDGE = Math.exp(-5)
const LX = -0.35 / Math.hypot(-0.35, 0.55, 1)
const LY = 0.55 / Math.hypot(-0.35, 0.55, 1)
const LZ = 1 / Math.hypot(-0.35, 0.55, 1)
const FLAT_SPEC = Math.pow(LZ, 22)

function makeBrushSprite(rings: number) {
  const c = document.createElement('canvas')
  c.width = SPR
  c.height = SPR
  const cx = c.getContext('2d')
  if (!cx) return c
  const id = cx.createImageData(SPR, SPR)
  const d = id.data
  const half = SPR / 2
  for (let j = 0; j < SPR; j++) {
    const py = (j + 0.5) / half - 1
    for (let i = 0; i < SPR; i++) {
      const px = (i + 0.5) / half - 1
      const r2 = px * px + py * py
      const o = (j * SPR + i) * 4
      d[o] = 255
      d[o + 1] = 255
      d[o + 2] = 255
      if (r2 >= 1) continue
      // waveFragment: brush = (exp(-5r)-EDGE)/(1-EDGE) * (0.55 + 0.45 cos(sqrt(r)*2π*rings))
      const prof =
        ((Math.exp(-5 * r2) - EDGE) / (1 - EDGE)) * (0.55 + 0.45 * Math.cos(Math.sqrt(r2) * TAU * rings))
      const a = prof / AMT_MAX
      d[o + 3] = a > 0 ? a * 255 : 0
    }
  }
  cx.putImageData(id, 0, 0)
  return c
}

export default function WaterMembrane({ origin = '54% 48%' }: { origin?: string }) {
  const baseRef = useRef<HTMLCanvasElement>(null)
  const sheenRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const baseCanvas = baseRef.current
    const sheenCanvas = sheenRef.current
    if (!baseCanvas || !sheenCanvas) return
    if (baseCanvas.closest('[inert]')) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = baseCanvas.getContext('2d', { alpha: false })
    const sctx = sheenCanvas.getContext('2d')
    if (!ctx || !sctx) return

    const coarse = window.matchMedia('(pointer: coarse)').matches
    const mobile = coarse || window.innerWidth < 768
    const MAX_STAMPS = mobile ? 24 : 56
    const RES_SCALE = mobile ? 0.58 : 0.82
    const MAX_W = mobile ? 540 : 1200
    const FIELD_SCALE = mobile ? 0.26 : 0.36
    const BRUSH = mobile ? 150 : 190
    const CLICK_POWER = mobile ? 1.3 : 1.7
    const MOVE_BASE = mobile ? 0.82 : 0.86
    // 取景焦点：cover 铺满 + 对准脸部/主眼（与 DOM 的 CSS --contact-bg-pos 同条件同值）
    // contact.jpg 横版 3111×1400（2.222:1）：桌面居中保住双眼；移动端竖向按高度铺满，窗口收在主眼（x≈0.42）
    const ANCHOR_X = mobile ? 0.42 : 0.5
    const ANCHOR_Y = mobile ? 0.46 : 0.46

    let cssW = 0
    let cssH = 0
    let lw = 0
    let lh = 0
    let scaleX = 1
    let scaleY = 1
    let fw = 0
    let fh = 0
    let fxs = 1
    let fys = 1
    let sw = 0
    let sh = 0
    let sScaleX = 1
    let sScaleY = 1
    let dwPx = 1
    let dhPx = 1

    let srcData: ImageData | null = null
    let outData: ImageData | null = null
    let colorPixels: Uint8ClampedArray | null = null
    let imgReady = false

    let fieldCanvas: HTMLCanvasElement | null = null
    let fieldCtx: CanvasRenderingContext2D | null = null
    let field4 = new Float32Array(0)
    let amt = new Float32Array(0)
    let amtS = new Float32Array(0)
    let amtT = new Float32Array(0)
    let col0 = new Int32Array(0)
    let col1 = new Int32Array(0)
    let cw0 = new Float32Array(0)
    let cw1 = new Float32Array(0)
    let row0 = new Int32Array(0)
    let row1 = new Int32Array(0)
    let rw0 = new Float32Array(0)
    let rw1 = new Float32Array(0)

    let strokes: Stamp[] = []
    let raf = 0
    let lastFrameT = 0
    let prevDirty: [number, number, number, number] | null = null
    let resizeTimer = 0
    let sprite: HTMLCanvasElement | null = null

    let hasLast = false
    let lastCX = 0
    let lastCY = 0
    let lastT = 0
    let prevSX = 0
    let prevSY = 0
    let speedS = 0

    const off = document.createElement('canvas')
    const offCtx = off.getContext('2d', { willReadFrequently: true })
    const colorCanvas = document.createElement('canvas')
    const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true })

    const scope = (baseCanvas.closest('[data-view]') as HTMLElement | null) || document
    const targetEls = Array.from(scope.querySelectorAll<HTMLElement>('[data-water-target]'))
    let targets: Target[] = []

    const clearTarget = (tg: Target) => {
      tg.el.style.transform = ''
      tg.el.classList.remove('is-waved')
      tg.el.style.removeProperty('--wk')
      tg.el.style.removeProperty('--wmx')
      tg.el.style.removeProperty('--wmy')
      if (tg.ch) {
        tg.ch.style.removeProperty('--wtx')
        tg.ch.style.removeProperty('--wty')
        tg.ch.style.removeProperty('--wrot')
        tg.ch.style.removeProperty('--wsx')
        tg.ch.style.removeProperty('--wsy')
        tg.ch.style.removeProperty('--wsh')
      }
      tg.last = ''
      tg.lastCh = ''
    }

    const resetTargets = () => {
      for (const tg of targets) clearTarget(tg)
    }

    const refreshTargets = () => {
      resetTargets()
      const cr = baseCanvas.getBoundingClientRect()
      const list: Target[] = []
      for (const el of targetEls) {
        const r = el.getBoundingClientRect()
        if (r.width < 1 || r.height < 1) continue
        list.push({
          el,
          ch: el.querySelector<HTMLElement>('.sig-char'),
          x: r.left + r.width / 2 - cr.left,
          y: r.top + r.height / 2 - cr.top,
          w: r.width,
          h: r.height,
          factor: el.dataset.waterTarget === 'sig' ? NAME_FACTOR : 0,
          last: '',
          lastCh: '',
        })
      }
      targets = list
    }

    const imgGray = new Image()
    imgGray.decoding = 'async'
    const imgColor = new Image()
    imgColor.decoding = 'async'

    // —— Canvas 版水墨彩绘调色（与 CSS .contact-wash / .contact-tint 色盘一致）——
    const ellipseFill = (
      mode: GlobalCompositeOperation,
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      c0: string,
      c1: string,
      stop: number,
    ) => {
      if (!offCtx) return
      offCtx.save()
      offCtx.globalCompositeOperation = mode
      offCtx.translate(cx * lw, cy * lh)
      offCtx.scale(Math.max(0.001, rx * lw), Math.max(0.001, ry * lh))
      const g = offCtx.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, c0)
      g.addColorStop(stop, c1)
      offCtx.fillStyle = g
      offCtx.fillRect(-1, -1, 2, 2)
      offCtx.restore()
    }

    const buildColorLayer = () => {
      if (!colorCtx || !imgColor.naturalWidth || !lw || !lh) return
      colorCanvas.width = lw
      colorCanvas.height = lh
      colorCtx.globalCompositeOperation = 'source-over'
      colorCtx.filter = 'none'
      colorCtx.fillStyle = '#04080e'
      colorCtx.fillRect(0, 0, lw, lh)
      try {
        colorCtx.filter = 'blur(0.35px)'
      } catch {
        /* noop */
      }
      colorCtx.drawImage(imgColor, (lw - dwPx) * ANCHOR_X, (lh - dhPx) * ANCHOR_Y, dwPx, dhPx)
      try {
        colorCtx.filter = 'none'
      } catch {
        /* noop */
      }
      colorPixels = colorCtx.getImageData(0, 0, lw, lh).data
    }

    const setup = () => {
      // 用 clientWidth/Height 取布局尺寸（避免入场 scale 动画期间测量被放大导致取景错位）
      const cw = baseCanvas.clientWidth
      const ch = baseCanvas.clientHeight
      if (cw < 2 || ch < 2 || !offCtx) return
      cssW = cw
      cssH = ch
      const rs = Math.min(RES_SCALE, MAX_W / cssW)
      lw = Math.max(2, Math.round(cssW * rs))
      lh = Math.max(2, Math.round(cssH * rs))
      scaleX = lw / cssW
      scaleY = lh / cssH
      baseCanvas.width = lw
      baseCanvas.height = lh
      off.width = lw
      off.height = lh

      fw = Math.max(2, Math.round(cssW * FIELD_SCALE))
      fh = Math.max(2, Math.round(cssH * FIELD_SCALE))
      fxs = fw / cssW
      fys = fh / cssH
      if (!fieldCanvas) {
        fieldCanvas = document.createElement('canvas')
        fieldCtx = fieldCanvas.getContext('2d', { willReadFrequently: true })
      }
      if (fieldCanvas) {
        fieldCanvas.width = fw
        fieldCanvas.height = fh
      }
      field4 = new Float32Array(fw * fh * 4)
      amt = new Float32Array(fw * fh)
      amtS = new Float32Array(fw * fh)
      amtT = new Float32Array(fw * fh)
      if (!sprite) sprite = makeBrushSprite(RINGS)

      // 基线像素 → 波场像素双线性映射
      col0 = new Int32Array(lw)
      col1 = new Int32Array(lw)
      cw0 = new Float32Array(lw)
      cw1 = new Float32Array(lw)
      for (let x = 0; x < lw; x++) {
        let fc = ((x + 0.5) * fw) / lw - 0.5
        if (fc <= 0) {
          col0[x] = 0
          col1[x] = 0
          cw0[x] = 1
          cw1[x] = 0
        } else if (fc >= fw - 1) {
          col0[x] = fw - 1
          col1[x] = fw - 1
          cw0[x] = 1
          cw1[x] = 0
        } else {
          const i = fc | 0
          const f = fc - i
          col0[x] = i
          col1[x] = i + 1
          cw0[x] = 1 - f
          cw1[x] = f
        }
      }
      row0 = new Int32Array(lh)
      row1 = new Int32Array(lh)
      rw0 = new Float32Array(lh)
      rw1 = new Float32Array(lh)
      for (let y = 0; y < lh; y++) {
        let fr = ((y + 0.5) * fh) / lh - 0.5
        if (fr <= 0) {
          row0[y] = 0
          row1[y] = 0
          rw0[y] = 1
          rw1[y] = 0
        } else if (fr >= fh - 1) {
          row0[y] = fh - 1
          row1[y] = fh - 1
          rw0[y] = 1
          rw1[y] = 0
        } else {
          const i = fr | 0
          const f = fr - i
          row0[y] = i
          row1[y] = i + 1
          rw0[y] = 1 - f
          rw1[y] = f
        }
      }

      const iw = imgGray.naturalWidth
      const ih = imgGray.naturalHeight
      if (!iw || !ih) return
      // 背景取景：只按 cover 等比铺满（无补边条、无模糊延展、不拉伸），焦点 50%/46% 对准双眼
      // 水墨灰阶层（2400×1080）与彩色原图（3111×1400）同为 2.222:1，共用同一 dx/dy/dwPx/dhPx 几何，显彩零错位
      const sCover = Math.max(lw / iw, lh / ih)
      dwPx = iw * sCover
      dhPx = ih * sCover
      const dx = (lw - dwPx) * ANCHOR_X
      const dy = (lh - dhPx) * ANCHOR_Y

      // 1) 灰阶立绘 → 柔化去网点
      offCtx.globalCompositeOperation = 'source-over'
      offCtx.filter = 'none'
      offCtx.fillStyle = '#04080e'
      offCtx.fillRect(0, 0, lw, lh)
      try {
        offCtx.filter = 'blur(1.5px) contrast(1.05)'
      } catch {
        /* noop */
      }
      offCtx.drawImage(imgGray, dx, dy, dwPx, dhPx)
      try {
        offCtx.filter = 'none'
      } catch {
        /* noop */
      }

      // 2) 水墨彩绘染色（color + soft-light），与 CSS 层同色盘
      ellipseFill('color', 0.2, 0.24, 0.52, 0.5, 'rgba(52,114,146,0.92)', 'rgba(52,114,146,0)', 0.72)
      ellipseFill('color', 0.78, 0.22, 0.46, 0.44, 'rgba(216,170,114,0.84)', 'rgba(216,170,114,0)', 0.72)
      ellipseFill('color', 0.6, 0.66, 0.42, 0.44, 'rgba(174,90,128,0.72)', 'rgba(174,90,128,0)', 0.74)
      ellipseFill('color', 0.88, 0.58, 0.36, 0.36, 'rgba(94,148,152,0.62)', 'rgba(94,148,152,0)', 0.74)
      ellipseFill('color', 0.26, 0.88, 0.56, 0.5, 'rgba(44,82,128,0.88)', 'rgba(44,82,128,0)', 0.76)
      offCtx.save()
      offCtx.globalCompositeOperation = 'color'
      const lg = offCtx.createLinearGradient(lw * 0.06, lh * 0.14, lw * 0.94, lh * 0.86)
      lg.addColorStop(0, 'rgba(86,132,156,0.56)')
      lg.addColorStop(0.46, 'rgba(158,128,124,0.44)')
      lg.addColorStop(1, 'rgba(186,154,118,0.52)')
      offCtx.fillStyle = lg
      offCtx.fillRect(0, 0, lw, lh)
      offCtx.restore()
      ellipseFill('soft-light', 0.78, 0.18, 0.4, 0.36, 'rgba(255,226,174,0.4)', 'rgba(255,226,174,0)', 0.7)
      ellipseFill('soft-light', 0.18, 0.34, 0.44, 0.4, 'rgba(54,168,196,0.36)', 'rgba(54,168,196,0)', 0.72)
      ellipseFill('soft-light', 0.64, 0.74, 0.4, 0.4, 'rgba(226,104,162,0.28)', 'rgba(226,104,162,0)', 0.74)
      ellipseFill('soft-light', 0.3, 0.88, 0.46, 0.44, 'rgba(68,104,204,0.32)', 'rgba(68,104,204,0)', 0.76)
      offCtx.globalCompositeOperation = 'source-over'

      srcData = offCtx.getImageData(0, 0, lw, lh)
      outData = offCtx.createImageData(lw, lh)
      outData.data.set(srcData.data)

      // 3) 原图彩色状态（与水墨层同构图、同取景几何）
      colorPixels = null
      if (imgColor.naturalWidth) buildColorLayer()

      // 光泽层尺寸
      sScaleX = Math.min(0.55, 760 / cssW)
      sw = Math.max(2, Math.round(cssW * sScaleX))
      sh = Math.max(2, Math.round(cssH * (sw / cssW)))
      sScaleY = sh / cssH
      sScaleX = sw / cssW
      sheenCanvas.width = sw
      sheenCanvas.height = sh
      sctx.clearRect(0, 0, sw, sh)

      ctx.putImageData(srcData, 0, 0)
      baseCanvas.classList.add('is-ready')

      strokes = []
      lastFrameT = 0
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      prevDirty = null
      resetTargets()
      sheenCanvas.classList.remove('is-active')
      refreshTargets()
    }

    imgGray.onload = () => {
      if (!imgReady) {
        imgReady = true
        setup()
      }
    }
    imgColor.onload = () => {
      if (imgReady) buildColorLayer()
    }
    imgGray.src = IMG_SRC
    imgColor.src = COLOR_SRC
    if (imgGray.complete && imgGray.naturalWidth) {
      imgReady = true
      setup()
    }
    if (imgColor.complete && imgColor.naturalWidth && imgReady) buildColorLayer()
    void document.fonts?.ready.then(() => {
      if (imgReady && !raf) refreshTargets()
    })

    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => {
        if (imgReady) setup()
      }, 140)
    }
    window.addEventListener('resize', onResize)

    const finish = () => {
      // 最后一帧：还原脏区为水墨态、清光泽、复位签名、停 rAF
      if (prevDirty && srcData && outData) {
        const [x0, y0, x1, y1] = prevDirty
        const src = srcData.data
        const rowBytes = (x1 - x0) * 4
        for (let y = y0; y < y1; y++) {
          const start = (y * lw + x0) * 4
          outData.data.set(src.subarray(start, start + rowBytes), start)
        }
        ctx.putImageData(outData, 0, 0, x0, y0, x1 - x0, y1 - y0)
      }
      prevDirty = null
      strokes = []
      lastFrameT = 0
      sctx.clearRect(0, 0, sw, sh)
      sheenCanvas.classList.remove('is-active')
      resetTargets()
    }

    const spawn = (x: number, y: number, power: number) => {
      if (!imgReady || !srcData || !outData) return
      strokes.push({
        x,
        y,
        scale: START_SCALE * power,
        target: START_SCALE * SPREAD * power,
        size: BRUSH,
        op: 1,
      })
      if (strokes.length > MAX_STAMPS) strokes.shift()
      sheenCanvas.classList.add('is-active')
      if (!raf) {
        refreshTargets()
        lastFrameT = 0
        raf = requestAnimationFrame(frame)
      }
    }

    const onMove = (e: PointerEvent) => {
      if (document.hidden || !imgReady || cssW < 2) return
      const r = baseCanvas.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return
      // 入场动画缩放期间也按布局尺寸等比换算，保证波场坐标与画面像素对齐
      const x = (e.clientX - r.left) * (cssW / r.width)
      const y = (e.clientY - r.top) * (cssH / r.height)
      if (x < 0 || y < 0 || x > cssW || y > cssH) {
        hasLast = false
        return
      }
      const now = performance.now()
      if (!hasLast || now - lastT > 280) {
        hasLast = true
        lastCX = x
        lastCY = y
        lastT = now
        prevSX = x
        prevSY = y
        speedS = 0
        return
      }
      const dx = x - lastCX
      const dy = y - lastCY
      const d = Math.hypot(dx, dy)
      if (d < 0.4) return
      const dt = Math.max(6, now - lastT) / 1000
      const inst = d / dt
      speedS = speedS * 0.6 + inst * 0.4
      lastCX = x
      lastCY = y
      lastT = now

      const sp = Math.min(1, speedS / 1500)
      const spacing = mobile ? 20 : 16 + (1 - sp) * 6 // 略密一点、慢移稍疏，快划更连贯
      if (Math.hypot(x - prevSX, y - prevSY) < spacing) return
      prevSX = x
      prevSY = y
      // 速度强弱：慢移轻、快划明显；点击另走 CLICK_POWER
      spawn(x, y, MOVE_BASE + 0.3 * sp)
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== undefined && e.button > 0) return
      if (document.hidden || !imgReady || cssW < 2) return
      const r = baseCanvas.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return
      const x = (e.clientX - r.left) * (cssW / r.width)
      const y = (e.clientY - r.top) * (cssH / r.height)
      if (x < 0 || y < 0 || x > cssW || y > cssH) return
      const now = performance.now()
      hasLast = true
      lastCX = x
      lastCY = y
      prevSX = x
      prevSY = y
      lastT = now
      speedS = 0
      spawn(x, y, CLICK_POWER)
    }

    const onLeave = () => {
      hasLast = false
      speedS = 0
    }

    const frame = (now: number) => {
      raf = 0
      if (!srcData || !outData) return
      const src = srcData.data
      const out = outData.data

      const dt = lastFrameT ? Math.min(0.05, Math.max(0.001, (now - lastFrameT) / 1000)) : 0.016
      lastFrameT = now
      const growth = 1 - Math.exp(-dt * GROW_RATE)
      const decay = Math.exp((-dt * LIFE_K) / FADE)

      // 1) 印章演化：scale 向 target 膨胀，opacity 按 500×/3.8s 衰减
      let alive = 0
      for (const st of strokes) {
        st.op *= decay
        st.scale += (st.target - st.scale) * growth
        if (st.op > PRUNE) strokes[alive++] = st
      }
      strokes.length = alive
      if (!strokes.length) {
        finish()
        return
      }

      // 2) 当前脏区（所有印章的覆盖框）
      let cx0 = lw
      let cy0 = lh
      let cx1 = 0
      let cy1 = 0
      let anyBox = false
      for (const st of strokes) {
        const op2 = st.op * st.op
        if (op2 < 0.008) continue
        const half = st.scale * st.size * 0.5
        const bx0 = Math.max(0, Math.floor((st.x - half) * scaleX))
        const by0 = Math.max(0, Math.floor((st.y - half) * scaleY))
        const bx1 = Math.min(lw, Math.ceil((st.x + half) * scaleX))
        const by1 = Math.min(lh, Math.ceil((st.y + half) * scaleY))
        if (bx1 <= bx0 || by1 <= by0) continue
        anyBox = true
        if (bx0 < cx0) cx0 = bx0
        if (by0 < cy0) cy0 = by0
        if (bx1 > cx1) cx1 = bx1
        if (by1 > cy1) cy1 = by1
      }
      if (!anyBox) {
        finish()
        return
      }

      // 还原上一帧脏区到水墨源
      if (prevDirty) {
        const [px0, py0, px1, py1] = prevDirty
        const rowBytes = (px1 - px0) * 4
        for (let y = py0; y < py1; y++) {
          const start = (y * lw + px0) * 4
          out.set(src.subarray(start, start + rowBytes), start)
        }
      }

      // 3) 波场：把印章精灵以 additive 方式画进低分辨率波场画布，读 alpha 累加值
      if (fieldCtx && fieldCanvas && sprite) {
        fieldCtx.globalCompositeOperation = 'source-over'
        fieldCtx.globalAlpha = 1
        fieldCtx.clearRect(0, 0, fw, fh)
        fieldCtx.globalCompositeOperation = 'lighter'
        for (const st of strokes) {
          const op2 = st.op * st.op
          if (op2 < 0.008) continue
          const half = st.scale * st.size * 0.5
          const fx = st.x * fxs - half * fxs
          const fy = st.y * fys - half * fys
          const fszX = half * 2 * fxs
          const fszY = half * 2 * fys
          fieldCtx.globalAlpha = op2 > 1 ? 1 : op2
          fieldCtx.drawImage(sprite, fx, fy, fszX, fszY)
        }
        fieldCtx.globalAlpha = 1
        fieldCtx.globalCompositeOperation = 'source-over'

        const fimg = fieldCtx.getImageData(0, 0, fw, fh).data
        for (let j = 0, n = fw * fh; j < n; j++) {
          amt[j] = fimg[j * 4 + 3] * (AMT_MAX / 255)
        }
      }

      // 4) 由 amount 场预计算：pushX, pushY, reach, glint
      // glint 用两遍可分离 1-2-1 平滑后的场求梯度（去掉 8bit 量化噪声，避免被 pow(22) 放大成白点）
      for (let y = 0; y < fh; y++) {
        const row = y * fw
        for (let x = 0; x < fw; x++) {
          const xl = x > 0 ? x - 1 : x
          const xr = x < fw - 1 ? x + 1 : x
          amtS[row + x] = (amt[row + xl] + amt[row + x] * 2 + amt[row + xr]) * 0.25
        }
      }
      for (let y = 0; y < fh; y++) {
        const row = y * fw
        const yu = y > 0 ? y - 1 : y
        const yd = y < fh - 1 ? y + 1 : y
        for (let x = 0; x < fw; x++) {
          amtT[row + x] = (amtS[yu * fw + x] + amtS[row + x] * 2 + amtS[yd * fw + x]) * 0.25
        }
      }
      for (let y = 0; y < fh; y++) {
        const row = y * fw
        for (let x = 0; x < fw; x++) {
          const xl = x > 0 ? x - 1 : x
          const xr = x < fw - 1 ? x + 1 : x
          amtS[row + x] = (amtT[row + xl] + amtT[row + x] * 2 + amtT[row + xr]) * 0.25
        }
      }
      for (let y = 0; y < fh; y++) {
        const row = y * fw
        const yu = y > 0 ? y - 1 : y
        const yd = y < fh - 1 ? y + 1 : y
        for (let x = 0; x < fw; x++) {
          amtT[row + x] = (amtS[yu * fw + x] + amtS[row + x] * 2 + amtS[yd * fw + x]) * 0.25
        }
      }
      const gScale = 26 * (FIELD_SCALE / 0.7) * 1.22
      const f4 = field4
      for (let y = 0; y < fh; y++) {
        const row = y * fw
        for (let x = 0; x < fw; x++) {
          const idx = row + x
          const o4 = idx * 4
          const a = amt[idx]
          if (a < 0.004) {
            f4[o4] = 0
            f4[o4 + 1] = 0
            f4[o4 + 2] = 0
            f4[o4 + 3] = 0
            continue
          }
          const wave = a / (1 + 0.85 * a)
          const th = wave * SWIRL * TAU
          const wSin = Math.sin(th) * wave
          const wCos = Math.cos(th) * wave
          f4[o4] = wSin
          f4[o4 + 1] = wCos
          let t = (a - 0.015) / 0.265
          t = t < 0 ? 0 : t > 1 ? 1 : t
          f4[o4 + 2] = t * t * (3 - 2 * t)
          // glint：平滑场梯度法线 + 定向光
          const xl = x > 0 ? x - 2 : x
          const xr = x < fw - 2 ? x + 2 : x
          const ex = amtT[row + xr] - amtT[row + xl]
          const ey = amtT[Math.min(fh - 1, y + 2) * fw + x] - amtT[(y > 2 ? y - 2 : 0) * fw + x]
          const nx = -ex * gScale
          const ny = -ey * gScale
          const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1)
          const dot = (nx * LX + ny * LY + LZ) * inv
          if (dot > 0) {
            const spec = Math.pow(dot, 22)
            let gl = (spec - FLAT_SPEC) / (1 - FLAT_SPEC)
            gl = gl < 0 ? 0 : gl > 1 ? 1 : gl
            f4[o4 + 3] = gl * GLINT
          } else {
            f4[o4 + 3] = 0
          }
        }
      }

      // 5) 逐像素合成：位移 + 显彩混合 + glint
      const col = colorPixels
      const pushScaleX = STRENGTH * dwPx
      const pushScaleY = STRENGTH * dhPx
      const maxImgX = lw - 1.001
      const maxImgY = lh - 1.001

      let qr = 0
      let qg = 0
      let qb = 0
      const bil = (buf: Uint8ClampedArray, sx: number, sy: number) => {
        if (sx < 0) sx = 0
        else if (sx > maxImgX) sx = maxImgX
        if (sy < 0) sy = 0
        else if (sy > maxImgY) sy = maxImgY
        const ix = sx | 0
        const iy = sy | 0
        const fx = sx - ix
        const fy = sy - iy
        const i00 = (iy * lw + ix) * 4
        const i10 = i00 + 4
        const i01 = i00 + lw * 4
        const i11 = i01 + 4
        const m00 = (1 - fx) * (1 - fy)
        const m10 = fx * (1 - fy)
        const m01 = (1 - fx) * fy
        const m11 = fx * fy
        qr = buf[i00] * m00 + buf[i10] * m10 + buf[i01] * m01 + buf[i11] * m11
        qg = buf[i00 + 1] * m00 + buf[i10 + 1] * m10 + buf[i01 + 1] * m01 + buf[i11 + 1] * m11
        qb = buf[i00 + 2] * m00 + buf[i10 + 2] * m10 + buf[i01 + 2] * m01 + buf[i11 + 2] * m11
      }

      const TILE = 6
      for (let y = cy0; y < cy1; y++) {
        const r0 = row0[y]
        const r1 = row1[y]
        const ry0 = rw0[y]
        const ry1 = rw1[y]
        const r0base = r0 * fw
        const r1base = r1 * fw
        let x = cx0
        while (x < cx1) {
          const xEnd = x + TILE < cx1 ? x + TILE : cx1
          // 粗筛：块中心波场近乎为 0 则整块跳过（保留水墨源）
          const tcx = (x + xEnd - 1) >> 1
          const ti = (r0base + col0[tcx]) * 4
          const tpx = f4[ti]
          const tpy = f4[ti + 1]
          const tre = f4[ti + 2]
          const tgl = f4[ti + 3]
          if (tre < 0.0015 && Math.abs(tpx) + Math.abs(tpy) < 0.006 && tgl < 0.0015) {
            x = xEnd
            continue
          }
          for (; x < xEnd; x++) {
            const c0 = col0[x]
            const c1 = col1[x]
            const wx0 = cw0[x]
            const wx1 = cw1[x]
            const i00 = (r0base + c0) * 4
            const i10 = (r0base + c1) * 4
            const i01 = (r1base + c0) * 4
            const i11 = (r1base + c1) * 4
            const a0 = f4[i00] * wx0 + f4[i10] * wx1
            const a1 = f4[i01] * wx0 + f4[i11] * wx1
            const pushX = a0 * ry0 + a1 * ry1
            const b0 = f4[i00 + 1] * wx0 + f4[i10 + 1] * wx1
            const b1 = f4[i01 + 1] * wx0 + f4[i11 + 1] * wx1
            const pushY = b0 * ry0 + b1 * ry1
            const c0v = f4[i00 + 2] * wx0 + f4[i10 + 2] * wx1
            const c1v = f4[i01 + 2] * wx0 + f4[i11 + 2] * wx1
            let reach = c0v * ry0 + c1v * ry1
            const g0v = f4[i00 + 3] * wx0 + f4[i10 + 3] * wx1
            const g1v = f4[i01 + 3] * wx0 + f4[i11 + 3] * wx1
            const glint = g0v * ry0 + g1v * ry1

            if (reach < 0.004 && pushX * pushX + pushY * pushY < 0.00004 && glint < 0.004) continue
            if (!col) reach = 0

            const pxShift = pushX * pushScaleX
            const pyShift = pushY * pushScaleY
            const o = (y * lw + x) * 4

            if (reach > 0.996) {
              bil(col as Uint8ClampedArray, x + pxShift * 0.24, y + pyShift * 0.24)
            } else if (reach < 0.004) {
              bil(src, x + pxShift, y + pyShift)
            } else {
              bil(src, x + pxShift, y + pyShift)
              const ir = qr
              const ig = qg
              const ib = qb
              bil(col as Uint8ClampedArray, x + pxShift * 0.24, y + pyShift * 0.24)
              qr = ir + (qr - ir) * reach
              qg = ig + (qg - ig) * reach
              qb = ib + (qb - ib) * reach
            }

            if (glint > 0.001) {
              const g8 = glint * 255
              qr += g8
              qg += g8
              qb += g8
            }
            out[o] = qr
            out[o + 1] = qg
            out[o + 2] = qb
            out[o + 3] = 255
          }
        }
      }

      // 6) 提交脏区（上一帧 + 本帧合并范围）
      let ux0 = cx0
      let uy0 = cy0
      let ux1 = cx1
      let uy1 = cy1
      if (prevDirty) {
        if (prevDirty[0] < ux0) ux0 = prevDirty[0]
        if (prevDirty[1] < uy0) uy0 = prevDirty[1]
        if (prevDirty[2] > ux1) ux1 = prevDirty[2]
        if (prevDirty[3] > uy1) uy1 = prevDirty[3]
      }
      ctx.putImageData(outData, 0, 0, ux0, uy0, ux1 - ux0, uy1 - uy0)
      prevDirty = [cx0, cy0, cx1, cy1]

      // 7) 顶层柔光（很淡，无圆环硬边）
      sctx.clearRect(0, 0, sw, sh)
      sctx.globalCompositeOperation = 'lighter'
      for (const st of strokes) {
        const op2 = st.op * st.op
        if (op2 < 0.03) continue
        const cx = st.x * sScaleX
        const cy = st.y * sScaleY
        const r = st.scale * st.size * 0.5 * sScaleX * 0.9
        if (r < 2) continue
        const alpha = 0.045 * Math.min(1, op2 * 1.35)
        const g = sctx.createRadialGradient(cx, cy, 0, cx, cy, r)
        g.addColorStop(0, `rgba(230,242,255,${(alpha * 0.45).toFixed(4)})`)
        g.addColorStop(0.55, `rgba(226,240,255,${alpha.toFixed(4)})`)
        g.addColorStop(0.82, `rgba(255,170,215,${(alpha * 0.32).toFixed(4)})`)
        g.addColorStop(1, 'rgba(255,255,255,0)')
        sctx.fillStyle = g
        sctx.beginPath()
        sctx.arc(cx, cy, r, 0, TAU)
        sctx.fill()
      }
      sctx.globalCompositeOperation = 'source-over'

      // 8) 签名逐字响应：外层极微位移/斜切 + 内层水波折射/色散/高光（与 hover 的 --h* 变量叠加，不互相覆盖）
      if (targets.length) {
        for (const tg of targets) {
          let bestScore = -1
          let bestSx = 0
          let bestSy = 0
          let bpx = 0
          let bpy = 0
          let breach = 0
          let bgl = 0
          let brim = 0
          for (let si = 0; si < SIG_SAMPLES.length; si++) {
            const sxN = SIG_SAMPLES[si][0]
            const syN = SIG_SAMPLES[si][1]
            const gx = Math.min(fw - 1, Math.max(0, Math.floor((tg.x + sxN * tg.w) * fxs)))
            const gy = Math.min(fh - 1, Math.max(0, Math.floor((tg.y + syN * tg.h) * fys)))
            const fi = (gy * fw + gx) * 4
            const px = f4[fi]
            const py = f4[fi + 1]
            const reach = f4[fi + 2]
            const gl = f4[fi + 3]
            const mag = Math.sqrt(px * px + py * py)
            const xl = gx > 2 ? gx - 2 : 0
            const xr = gx < fw - 2 ? gx + 2 : fw - 1
            const yu = gy > 2 ? gy - 2 : 0
            const yd = gy < fh - 2 ? gy + 2 : fh - 1
            const ex = amtT[gy * fw + xr] - amtT[gy * fw + xl]
            const ey = amtT[yd * fw + gx] - amtT[yu * fw + gx]
            let rim = Math.sqrt(ex * ex + ey * ey) * gScale * 0.82
            if (rim > 1) rim = 1
            const glN = Math.min(1, gl / GLINT)
            const score = reach * 0.5 + mag * 0.55 + rim * 0.9 + glN * 0.55
            if (score > bestScore) {
              bestScore = score
              bestSx = sxN
              bestSy = syN
              bpx = px
              bpy = py
              breach = reach
              bgl = glN
              brim = rim
            }
          }
          const mag = Math.sqrt(bpx * bpx + bpy * bpy)
          let wk = Math.max(breach * 0.56 + brim * 0.68, bgl * 1.05)
          if (wk > 1) wk = 1
          if (mag < 0.02 && wk < 0.022) {
            if (tg.last || tg.lastCh) clearTarget(tg)
            continue
          }

          // 外层：水波经过时的轻微位移/斜切（幅度克制，不扭坏字）
          const k = Math.min(1, mag * 1.5) * tg.factor
          const dxv = Math.max(-1.4, Math.min(1.4, bpx * k * 5.6))
          const dyv = Math.max(-1.0, Math.min(1.0, bpy * k * 5.0))
          const sk = Math.max(-0.6, Math.min(0.6, bpy * k * 4.2))
          const tr = `translate3d(${dxv.toFixed(2)}px, ${dyv.toFixed(2)}px, 0) skewX(${sk.toFixed(2)}deg)`
          const wmx = Math.max(8, Math.min(92, 50 + bestSx * 100))
          const wmy = Math.max(12, Math.min(88, 50 + bestSy * 100))
          const wkS = wk.toFixed(3)
          const wmxS = `${wmx.toFixed(1)}%`
          const wmyS = `${wmy.toFixed(1)}%`
          const outKey = `${tr}|${wkS}|${wmxS}|${wmyS}`
          if (tg.last !== outKey) {
            tg.el.style.transform = tr
            tg.el.classList.add('is-waved')
            tg.el.style.setProperty('--wk', wkS)
            tg.el.style.setProperty('--wmx', wmxS)
            tg.el.style.setProperty('--wmy', wmyS)
            tg.last = outKey
          }

          // 内层：折射微变形 + 色散边 + 柔和光晕；写 --w* 变量，与 hover 的 --h* 变量在 CSS 中相加/相乘
          if (tg.ch) {
            const ux = mag > 0.0001 ? bpx / mag : 0
            const uy = mag > 0.0001 ? bpy / mag : 0
            const w = Math.min(1, wk * 1.18)
            const wtx = Math.max(-1.8, Math.min(1.8, bpx * w * 3.8))
            const wty = Math.max(-1.5, Math.min(1.5, bpy * w * 3.5))
            const wrot = Math.max(-1.3, Math.min(1.3, (bpx * 0.55 - bpy * 0.3) * w * 4.0))
            const squash = Math.max(-0.022, Math.min(0.022, (bpy - bpx * 0.6) * w * 0.044))
            const wsx = 1 + squash
            const wsy = 1 - squash * 0.65
            const off = 1.1 + 2.3 * w
            const a1 = (0.82 * w).toFixed(3)
            const a2 = (0.66 * w).toFixed(3)
            const ga = (0.32 * w).toFixed(3)
            const wsh = [
              `${(-ux * off).toFixed(2)}px ${(-uy * off).toFixed(2)}px 0.5px rgba(255,38,148,${a1})`,
              `${(ux * off).toFixed(2)}px ${(uy * off).toFixed(2)}px 0.5px rgba(30,178,255,${a1})`,
              `${(-uy * off * 0.7).toFixed(2)}px ${(ux * off * 0.7).toFixed(2)}px 0.85px rgba(255,208,92,${a2})`,
              `${(uy * off * 0.55).toFixed(2)}px ${(-ux * off * 0.55).toFixed(2)}px 0.85px rgba(148,92,255,${a2})`,
              `0 0 ${(7 + 7 * w).toFixed(1)}px rgba(142,224,255,${ga})`,
            ].join(', ')
            const inKey = `${wtx.toFixed(2)}|${wty.toFixed(2)}|${wrot.toFixed(2)}|${wsx.toFixed(3)}|${wsy.toFixed(3)}|${wsh}`
            if (tg.lastCh !== inKey) {
              tg.ch.style.setProperty('--wtx', `${wtx.toFixed(2)}px`)
              tg.ch.style.setProperty('--wty', `${wty.toFixed(2)}px`)
              tg.ch.style.setProperty('--wrot', `${wrot.toFixed(2)}deg`)
              tg.ch.style.setProperty('--wsx', wsx.toFixed(3))
              tg.ch.style.setProperty('--wsy', wsy.toFixed(3))
              tg.ch.style.setProperty('--wsh', wsh)
              tg.lastCh = inKey
            }
          }
        }
      }

      raf = requestAnimationFrame(frame)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('blur', onLeave)

    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('blur', onLeave)
      window.clearTimeout(resizeTimer)
      if (raf) cancelAnimationFrame(raf)
      imgGray.onload = null
      imgColor.onload = null
      resetTargets()
      baseCanvas.classList.remove('is-ready')
      sheenCanvas.classList.remove('is-active')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <canvas
        ref={baseRef}
        aria-hidden
        className="water-membrane view-bg-in pointer-events-none absolute inset-0 z-[1] h-full w-full"
        style={{ transformOrigin: origin }}
      />
      <canvas
        ref={sheenRef}
        aria-hidden
        className="water-sheen pointer-events-none absolute inset-0 z-[35] h-full w-full"
      />
    </>
  )
}