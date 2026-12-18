import { useEffect, useRef } from 'react'

/**
 * ABOUT 海洋水膜交互层（N+43：焦散折射波场 —— 对照原站浅海尾迹重做）。
 *
 * 原站海面被扰动时不是规则同心圆环，而是沿波面被折射/聚焦出来的
 * **碎裂亮焦散网**：一段段不规则的浅青/白色短亮纹，带暗间隙，和海底焦散同一色系。
 *
 * 做法（低功耗 2D 合成，不碰 WebGL 海洋 chunk）：
 *   1) 低分辨率「波高场」：沿指针轨迹/点击印章累积不规则软波环（加性），每帧演化扩散、衰减；
 *   2) 脏区内逐像素读波高场的值 + 梯度：波高场决定扰动范围（柔边、无硬圆），
 *      梯度驱动焦散纹理采样坐标折射偏移（波面弯折 → 焦散网被拉扯/扭曲）；
 *   3) 焦散网来自一次性预生成的 256×256 可平铺纹理（两组波状零点线 + 断续调制），
 *      双层错位慢漂采样 + 扭曲；只取网线亮纹、保留透明暗隙，不做整片雾白填充；
 *   4) Canvas2D 低分辨率合成后 CSS screen 叠在海水高光/焦散之上，压不暗海洋；
 *      静止后清屏并停 rAF；reduced-motion / 触控 / UI 上不触发。
 */
type Stamp = {
  x: number
  y: number
  scale: number
  target: number
  size: number
  op: number
  rot: number
}

const TILE = 256
const TILE_MASK = 255
const START_SCALE = 0.56
const SPREAD = 1.48
const GROW_RATE = 1.55
const FADE = 3.9
const LIFE_K = Math.log(400)
const PRUNE = 0.058
const TAU = Math.PI * 2

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(a: number, b: number, x: number) {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** 波高场印章：不规则软波环 + 弱内环，只存 alpha（加性叠进低分辨率波高场） */
function makeRingMask(): HTMLCanvasElement {
  const S = 144
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const cx = c.getContext('2d')
  if (!cx) return c
  const id = cx.createImageData(S, S)
  const d = id.data
  const half = S / 2
  for (let j = 0; j < S; j++) {
    const py = (j + 0.5 - half) / half
    for (let i = 0; i < S; i++) {
      const px = (i + 0.5 - half) / half
      const r = Math.hypot(px, py)
      if (r >= 1 || r < 0.015) continue
      const ang = Math.atan2(py, px)
      // 轻微不规则摆动：波环不是尺规正圆
      const wob = 1 + 0.05 * Math.sin(ang * 3 + 0.7) + 0.028 * Math.sin(ang * 5 - 1.2)
      const rr = r / wob
      const dm = (rr - 0.72) / 0.148
      const main = Math.exp(-dm * dm)
      const di = (rr - 0.42) / 0.08
      const inner = Math.exp(-di * di) * 0.36
      const dc = rr / 0.27
      const core = Math.exp(-dc * dc) * 0.13
      let a = (main + inner + core) * (1 - smoothstep(0.86, 0.99, r))
      if (a < 0.004) continue
      a = Math.min(1, a)
      const o = (j * S + i) * 4
      d[o] = 255
      d[o + 1] = 255
      d[o + 2] = 255
      d[o + 3] = a * 255
    }
  }
  cx.putImageData(id, 0, 0)
  return c
}

/**
 * 可平铺焦散纹理（256×256，0..1）：
 * 两组扭曲波纹的零点线交叉出波状细亮网，再叠一层细丝与断续调制，
 * 把网线切成一段段不规则短亮纹，保留大量透明暗隙。
 */
function makeCausticTile(): Float32Array {
  const tex = new Float32Array(TILE * TILE)
  for (let j = 0; j < TILE; j++) {
    const Y = ((j + 0.5) / TILE) * TAU
    for (let i = 0; i < TILE; i++) {
      const X = ((i + 0.5) / TILE) * TAU
      const A = Math.sin(X * 5 + 1.85 * Math.sin(Y * 2 + 0.5) + 1.25 * Math.sin(X * 2 - Y * 3))
      const B = Math.sin(Y * 6 + 1.75 * Math.sin(X * 3 - 0.7) + 1.15 * Math.sin(X * 2 + Y * 2))
      let c = 1 - Math.abs(A * B)
      c *= c
      c *= c
      c *= c
      c = smoothstep(0.06, 0.62, c)

      const C = Math.sin(X * 9 + 1.6 * Math.sin(Y * 4 + 1.1) + Y * 2)
      const D = Math.sin(Y * 10 + 1.5 * Math.sin(X * 4 - 0.9) - X * 1)
      let f = 1 - Math.abs(C * D)
      f *= f
      f *= f
      f = smoothstep(0.12, 0.7, f)

      const D1 = 0.5 + 0.5 * Math.sin(X * 4 + Y * 3 + 1.5 * Math.sin(Y * 2 + 0.3))
      const D2 = 0.5 + 0.5 * Math.sin(X * 3 - Y * 5 + 1.4 * Math.sin(X * 2 + 0.9))
      const dash = smoothstep(0.25, 0.7, D1) * (0.2 + 0.8 * smoothstep(0.2, 0.75, D2))
      const val = (c * 0.9 + f * 0.28) * dash * 1.55
      tex[j * TILE + i] = val > 1 ? 1 : val < 0 ? 0 : val
    }
  }
  return tex
}

export default function OceanWaterLayer() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || canvas.closest('[inert]')) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const coarse = window.matchMedia('(pointer: coarse)').matches
    const mobile = coarse || window.innerWidth < 768
    const RES_SCALE = mobile ? 0.42 : 0.55
    const MAX_W = mobile ? 400 : 820
    const FIELD_SCALE = mobile ? 0.26 : 0.3
    const MAX_STAMPS = mobile ? 12 : 26
    const RING_SIZE = mobile ? 156 : 196
    const CLICK_POWER = mobile ? 1.22 : 1.35
    const MOVE_BASE = mobile ? 0.58 : 0.6
    const MOVE_GAIN = mobile ? 0.34 : 0.38
    const THROTTLE_MS = mobile ? 38 : 32
    const MIN_SPEED = 14
    const WARP = mobile ? 56 : 74

    let cssW = 0
    let cssH = 0
    let lw = 0
    let lh = 0
    let fw = 0
    let fh = 0
    let outData: ImageData | null = null
    const field = document.createElement('canvas')
    const fctx = field.getContext('2d', { willReadFrequently: true })

    let strokes: Stamp[] = []
    let raf = 0
    let lastFrameT = 0
    let prevDirty: [number, number, number, number] | null = null
    let resizeTimer = 0
    let ringMask: HTMLCanvasElement | null = null
    let causticTex: Float32Array | null = null

    let hasLast = false
    let lastCX = 0
    let lastCY = 0
    let lastT = 0
    let prevSX = 0
    let prevSY = 0
    let speedS = 0
    let lastSpawnT = 0

    const setup = () => {
      const cw = canvas.clientWidth
      const ch = canvas.clientHeight
      if (cw < 2 || ch < 2) return
      cssW = cw
      cssH = ch
      const rs = Math.min(RES_SCALE, MAX_W / cw)
      lw = Math.max(2, Math.round(cw * rs))
      lh = Math.max(2, Math.round(ch * rs))
      fw = Math.max(2, Math.round(cw * FIELD_SCALE))
      fh = Math.max(2, Math.round(ch * FIELD_SCALE))
      canvas.width = lw
      canvas.height = lh
      field.width = fw
      field.height = fh
      outData = ctx.createImageData(lw, lh)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, lw, lh)
      if (!ringMask) ringMask = makeRingMask()
      if (!causticTex) causticTex = makeCausticTile()
      strokes = []
      prevDirty = null
      lastFrameT = 0
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      hasLast = false
      speedS = 0
      lastSpawnT = 0
    }

    const finish = () => {
      if (lw > 0 && lh > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = 1
        ctx.clearRect(0, 0, lw, lh)
      }
      prevDirty = null
      strokes = []
      lastFrameT = 0
      hasLast = false
      speedS = 0
    }

    const pushStamp = (x: number, y: number, power: number, scaleMul = 1, forceClick = false) => {
      if (lw < 2) return
      const sf = (0.84 + 0.3 * power) * scaleMul
      strokes.push({
        x,
        y,
        scale: START_SCALE * sf,
        target: (forceClick ? 1.56 : SPREAD) * sf,
        size: RING_SIZE * (forceClick ? 1.06 : 1),
        op: power,
        rot: Math.random() * TAU,
      })
      if (strokes.length > MAX_STAMPS) strokes.shift()
      if (!raf) {
        lastFrameT = 0
        raf = requestAnimationFrame(frame)
      }
    }

    const spawn = (x: number, y: number, power: number) => pushStamp(x, y, power)

    // 控制面板 / 目录 / 语言浮窗 / 二维码 / 标题等 UI 上不触发水波；移动端触控不误触发
    const isUiTarget = (e: Event) => {
      const t = e.target
      return (
        t instanceof Element &&
        Boolean(t.closest('[data-no-water], button, a, input, select, textarea, label, nav, [role="menu"], [data-qr-scope], header'))
      )
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      if (isUiTarget(e)) {
        hasLast = false
        speedS = 0
        return
      }
      if (document.hidden || lw < 2 || cssW < 2) return
      const r = canvas.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return
      const x = (e.clientX - r.left) * (cssW / r.width)
      const y = (e.clientY - r.top) * (cssH / r.height)
      if (x < 0 || y < 0 || x > cssW || y > cssH) {
        hasLast = false
        return
      }
      const now = performance.now()
      if (!hasLast || now - lastT > 260) {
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
      if (d < 0.45) return
      const dt = Math.max(6, now - lastT) / 1000
      const inst = d / dt
      speedS = speedS * 0.64 + inst * 0.36
      lastCX = x
      lastCY = y
      lastT = now

      if (now - lastSpawnT < THROTTLE_MS) return
      if (speedS < MIN_SPEED) return
      const sp = Math.min(1, speedS / 1000)
      // 沿轨迹连续铺开扰动带（不是间隔很大的几何圆）
      const spacing = (mobile ? 28 : 32) + (1 - sp) * (mobile ? 18 : 22)
      if (Math.hypot(x - prevSX, y - prevSY) < spacing) return
      prevSX = x
      prevSY = y
      lastSpawnT = now
      spawn(x, y, MOVE_BASE + MOVE_GAIN * sp)
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== undefined && e.button > 0) return
      if (e.pointerType === 'touch' || isUiTarget(e)) return
      if (document.hidden || lw < 2 || cssW < 2) return
      const r = canvas.getBoundingClientRect()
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
      lastSpawnT = now
      speedS = 0
      // 点击局部强：主波环 + 一枚收住的小内环，形成局部亮焦散涌动
      pushStamp(x, y, CLICK_POWER, 1, true)
      pushStamp(x, y, CLICK_POWER * 0.45, 0.5, true)
    }

    const onLeave = () => {
      hasLast = false
      speedS = 0
    }

    const frame = (now: number) => {
      raf = 0
      if (lw < 2 || fw < 2 || !outData || !ringMask || !causticTex) return
      const fcx = fctx
      if (!fcx) return
      const dt = lastFrameT ? Math.min(0.05, Math.max(0.001, (now - lastFrameT) / 1000)) : 0.016
      lastFrameT = now
      const growth = 1 - Math.exp(-dt * GROW_RATE)
      const decay = Math.exp((-dt * LIFE_K) / FADE)

      // 1) 波高场演化 / 剪枝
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

      // 2) 当前帧脏区（只算可见印章的包围盒）+ 上一帧脏区（覆盖刚消失区域）
      let cx0 = lw
      let cy0 = lh
      let cx1 = 0
      let cy1 = 0
      for (const st of strokes) {
        if (st.op < 0.075) continue
        const half = st.size * st.scale * 0.53 + 2
        const bx0 = Math.max(0, Math.floor(((st.x - half) * lw) / cssW))
        const by0 = Math.max(0, Math.floor(((st.y - half) * lh) / cssH))
        const bx1 = Math.min(lw, Math.ceil(((st.x + half) * lw) / cssW))
        const by1 = Math.min(lh, Math.ceil(((st.y + half) * lh) / cssH))
        if (bx1 <= bx0 || by1 <= by0) continue
        if (bx0 < cx0) cx0 = bx0
        if (by0 < cy0) cy0 = by0
        if (bx1 > cx1) cx1 = bx1
        if (by1 > cy1) cy1 = by1
      }
      if (cx1 <= cx0 || cy1 <= cy0) {
        finish()
        return
      }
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

      // 3) 重绘低分辨率波高场（清空 + 加性印章）
      fcx.setTransform(1, 0, 0, 1, 0, 0)
      fcx.globalCompositeOperation = 'source-over'
      fcx.globalAlpha = 1
      fcx.clearRect(0, 0, fw, fh)
      fcx.setTransform(fw / cssW, 0, 0, fh / cssH, 0, 0)
      fcx.globalCompositeOperation = 'lighter'
      for (const st of strokes) {
        if (st.op < 0.075) continue
        const d = st.size * st.scale
        fcx.globalAlpha = Math.min(1, st.op * 0.9)
        fcx.save()
        fcx.translate(st.x, st.y)
        fcx.rotate(st.rot)
        fcx.drawImage(ringMask, -d / 2, -d / 2, d, d)
        fcx.restore()
      }
      fcx.globalAlpha = 1
      fcx.globalCompositeOperation = 'source-over'
      // 画布变换是 (fw/cssW, fh/cssH)，drawImage 的 d 用 CSS 像素 → 正好落位

      // 读取脏区对应的波高场（含 2px 边缘给梯度）
      const fr = fw / lw
      const frY = fh / lh
      const fx0 = Math.max(0, Math.floor(ux0 * fr) - 2)
      const fy0 = Math.max(0, Math.floor(uy0 * frY) - 2)
      const fx1 = Math.min(fw, Math.ceil(ux1 * fr) + 2)
      const fy1 = Math.min(fh, Math.ceil(uy1 * frY) + 2)
      const fwi = fx1 - fx0
      const fhi = fy1 - fy0
      if (fwi < 3 || fhi < 3) {
        finish()
        return
      }
      const fimg = fcx.getImageData(fx0, fy0, fwi, fhi)
      const fdata = fimg.data
      const sampleField = (fxx: number, fyy: number) => {
        if (fxx < 0 || fyy < 0 || fxx > fwi - 1 || fyy > fhi - 1) return 0
        const ix = Math.floor(fxx)
        const iy = Math.floor(fyy)
        const tx = fxx - ix
        const ty = fyy - iy
        const ix1 = ix + 1 < fwi ? ix + 1 : ix
        const iy1 = iy + 1 < fhi ? iy + 1 : iy
        const r0 = iy * fwi + ix
        const r1 = iy1 * fwi + ix
        const a00 = fdata[r0 * 4 + 3]
        const a10 = fdata[(r0 + (ix1 - ix)) * 4 + 3]
        const a01 = fdata[r1 * 4 + 3]
        const a11 = fdata[(r1 + (ix1 - ix)) * 4 + 3]
        const top = a00 + (a10 - a00) * tx
        const bot = a01 + (a11 - a01) * tx
        return (top + (bot - top) * ty) / 255
      }

      // 4) 脏区逐像素焦散折射合成
      const tex = causticTex
      const od = outData.data
      const tSec = now * 0.001
      const valAt = (u: number, v: number) => {
        const x0f = Math.floor(u)
        const y0f = Math.floor(v)
        const tx = u - x0f
        const ty = v - y0f
        const x0 = x0f & TILE_MASK
        const y0 = y0f & TILE_MASK
        const x1 = (x0 + 1) & TILE_MASK
        const y1 = (y0 + 1) & TILE_MASK
        const r0 = y0 * TILE
        const r1 = y1 * TILE
        const a00 = tex[r0 + x0]
        const a10 = tex[r0 + x1]
        const a01 = tex[r1 + x0]
        const a11 = tex[r1 + x1]
        const top = a00 + (a10 - a00) * tx
        const bot = a01 + (a11 - a01) * tx
        return top + (bot - top) * ty
      }

      const scaleX = fw / lw
      const scaleY = fh / lh
      for (let y = uy0; y < uy1; y++) {
        const fyPix = (y + 0.5) * scaleY - 0.5 - fy0
        const rowBase = y * lw
        for (let x = ux0; x < ux1; x++) {
          const fxPix = (x + 0.5) * scaleX - 0.5 - fx0
          const a = sampleField(fxPix, fyPix)
          const o = (rowBase + x) * 4
          if (a < 0.028) {
            od[o + 3] = 0
            continue
          }
          const mask = smoothstep(0.028, 0.4, a)
          // 波高场梯度 → 折射位移（最近邻差就够扭曲焦散网，省掉每像素 4 次双线性采样）
          let ixF = Math.floor(fxPix)
          let iyF = Math.floor(fyPix)
          if (ixF < 1) ixF = 1
          else if (ixF > fwi - 2) ixF = fwi - 2
          if (iyF < 1) iyF = 1
          else if (iyF > fhi - 2) iyF = fhi - 2
          const gIdx = (iyF * fwi + ixF) * 4 + 3
          const gx = ((fdata[gIdx + 4] - fdata[gIdx - 4]) / 255) * WARP
          const gy = ((fdata[gIdx + fwi * 4] - fdata[gIdx - fwi * 4]) / 255) * WARP
          const slope = Math.min(1, Math.sqrt(gx * gx + gy * gy) / WARP)

          // 双层错位慢漂焦散网（screen 叠色，透明暗隙保留海水本体）
          const t1 = valAt(
            x * 0.9 + y * 0.1 + tSec * 19 + gx,
            y * 0.84 - x * 0.05 - tSec * 13 + gy,
          )
          const t2 = valAt(
            x * 1.17 - y * 0.13 - tSec * 15 - gx * 0.72,
            y * 1.05 + x * 0.08 + tSec * 11 - gy * 0.72,
          )
          let web = t1 * 0.94 + t2 * 0.68
          if (web > 1) web = 1
          if (web < 0.014) {
            od[o + 3] = 0
            continue
          }
          // 再打断成短亮纹（参考原站尾迹：碎亮纹/碎焦散，不是连成长条的亮线）
          const cutRaw =
            0.5 +
            0.5 *
              Math.sin(x * 0.23 + y * 0.17 + tSec * 2.3 + gx * 0.25) *
              Math.sin(x * 0.09 - y * 0.25 - tSec * 1.7 + gy * 0.2)
          web *= 0.42 + 0.58 * smoothstep(0.2, 0.72, cutRaw)
          // 高坡度处略提亮（波脊/折射边缘更亮），并加一点极淡的湿面反光
          const ridge = smoothstep(0.08, 0.46, slope)
          const inten = mask * web * (0.95 + 0.36 * ridge)
          const alpha = inten * 1.12 + mask * ridge * 0.03
          if (alpha < 0.006) {
            od[o + 3] = 0
            continue
          }
          const core = clamp01(web * 1.25)
          od[o] = 140 + 104 * core
          od[o + 1] = 238 + 17 * core
          od[o + 2] = 245 + 9 * core
          od[o + 3] = Math.min(255, alpha * 255)
        }
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.putImageData(outData, 0, 0, ux0, uy0, ux1 - ux0, uy1 - uy0)

      prevDirty = [cx0, cy0, cx1, cy1]
      raf = requestAnimationFrame(frame)
    }

    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(setup, 140)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    window.addEventListener('blur', onLeave)
    window.addEventListener('resize', onResize)
    setup()
    // 首挂时海洋父层可能还在布局，下一帧再量一次尺寸兜底
    const boot = window.setTimeout(() => {
      if (lw < 2 || lh < 2) setup()
    }, 180)

    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('blur', onLeave)
      window.removeEventListener('resize', onResize)
      window.clearTimeout(resizeTimer)
      window.clearTimeout(boot)
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      strokes = []
      prevDirty = null
      if (lw > 0 && lh > 0) ctx.clearRect(0, 0, lw, lh)
    }
  }, [])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="ocean-water-layer pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}