/**
 * Works 卡片舞台 —— 对照原站 FlexCarousel 的 WebGL2 渲染管线（零依赖，手写 GLSL）。
 *
 * 管线完全按原站两步走：
 *   1) FBO pass：每张卡按拱轮姿态（x / y / 透视缩放 / rotateY 横向收窄 / rotateZ 微倾）
 *      画进离屏帧缓冲，圆角用 SDF 遮罩 + 内侧 1px 高光描边，纹理 1.05 倍放大留出视差位移。
 *   2) Lens pass：全屏三角形跑镜头着色器（原站 LENS_FRAGMENT 逻辑）——
 *      焦点卡所在 flatHalf 区完全锐利；两侧 S 形弯曲外推、纵向收拢、外缘 10% 淡出、
 *      上下羽化、缓慢波浪漂浮，以及 14-tap 棱镜 RGB 色散（色散/弯曲幅度随轮盘能量略增）。
 *
 * 参数对照原站 Works：bend = -0.12、dispersion = 0.28、圆角相对原站 radius 24 / 卡高 459
 * 折合到本卡高度约 16px；FBO 纹理逐帧 generateMipmap 供镜头 textureGrad 采样。
 * 无 WebGL2 时退化为 2D canvas（景深模糊 + 透明度）保证可看，不白屏。
 */

export interface CardFace {
  meta?: string
  num: string
}

export interface StageState {
  angle: number
  energy: number
  /** 聚焦弹簧 0..1（点击居中卡放大、邻居退场） */
  focus: number
  focusIndex: number
  /** 镜头波浪时间（秒） */
  time: number
}

export interface StageGeom {
  /** canvas CSS 宽高（px） */
  w: number
  h: number
  /** 拱轮中心在 canvas 内的 x（CSS px） */
  centerX: number
  /** stage 左缘相对 canvas 左缘的偏移（px，用于点击命中换算） */
  offsetX: number
  /** stage 实际宽高（px） */
  stageW: number
  stageH: number
}

export interface WorksRenderer {
  resize(g: StageGeom): void
  setCards(cards: CardFace[]): void
  render(s: StageState): void
  hitTest(x: number, y: number): { index: number } | null
  dispose(): void
}

/* ── 拱轮姿态（与之前 DOM 版一致：上拱 + 透视 + 环抱） ── */
const STEP_DEG = 12.5
const ARC_RX = 1040
const ARC_RY = 460
const MAX_T = 4.2
const PERSPECTIVE = 1600

/* ── 原站镜头参数（Works.tsx: bend={-0.12} dispersion={0.28} radius={24}） ── */
const BEND = -0.12
const DISPERSION = 0.28
const RADIUS_RATIO = 16 / 252 // 原站 radius 24 / 卡高 459 的比例
const TAPS = 14

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const easeInOut = (v: number) => {
  const t = clamp01(v)
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

interface Pose {
  x: number
  y: number
  z: number
  scale: number
  rotY: number
  rotZ: number
}

function layout(t: number): Pose {
  const th = (t * STEP_DEG * Math.PI) / 180
  const a = Math.abs(t)
  return {
    x: ARC_RX * Math.sin(th),
    y: ARC_RY * (1 - Math.cos(th)) + a * 3,
    z: -a * 46,
    scale: Math.max(0.46, 1 - a * 0.1 - a * a * 0.0055),
    rotY: clamp(t * 13, -42, 42),
    rotZ: t * 2.2,
  }
}

/* ───────────────────────────── GLSL ───────────────────────────── */

const CARD_VERTEX = `#version 300 es
in vec2 aPos;
uniform vec4 uRect;      // cx, cy, halfW, halfH（CSS px，y 向下）
uniform vec2 uResolution; // canvas CSS 宽高
uniform float uRot;      // rotateZ（弧度）
out vec2 vLocal;
void main() {
  vec2 l = aPos * uRect.zw;
  float c = cos(uRot), s = sin(uRot);
  vec2 r = vec2(l.x * c - l.y * s, l.x * s + l.y * c);
  vLocal = r;
  vec2 px = uRect.xy + r;
  gl_Position = vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0);
}`

const CARD_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D tMap;
uniform vec2 uSize;      // 卡片整宽整高（CSS px）
uniform float uRadius;   // 圆角半径（CSS px）
uniform float uAlpha;
uniform float uShift;    // 横向视差位移 -1..1
uniform float uDpr;
in vec2 vLocal;
out vec4 fragColor;

float roundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main() {
  float sd = roundedBox(vLocal, uSize * 0.5, min(uRadius, min(uSize.x, uSize.y) * 0.5));
  float mask = clamp(0.5 - sd * uDpr, 0.0, 1.0);
  vec2 local = vLocal / uSize + 0.5;
  // 1.05 倍放大留出视线位移余量（原站逻辑：scale /= 1.05; uv.x += uShift*(1-scale.x)*0.5）
  vec2 uv = (local - 0.5) / 1.05 + 0.5;
  uv.x += uShift * (1.0 - 1.0 / 1.05) * 0.5;
  vec3 color = texture(tMap, clamp(uv, 0.002, 0.998)).rgb;
  // 卡片内缘 1px 细描边高光（原站 rim）
  float rim = smoothstep(-1.6 / uDpr, -0.4 / uDpr, sd) * (1.0 - smoothstep(-0.2 / uDpr, 0.6 / uDpr, sd));
  color = mix(color, color + vec3(0.14), rim * 0.65);
  float alpha = mask * uAlpha;
  fragColor = vec4(color * alpha, alpha);
}`

const LENS_VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`

const LENS_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D tScene;
uniform vec2 uResolution;
uniform float uDpr;
uniform vec2 uCenter;
uniform float uFlatHalf;
uniform float uFlow;
uniform float uDispersion;
uniform float uStrength;
uniform float uTime;
out vec4 fragColor;

void main() {
  vec2 frag = gl_FragCoord.xy / uDpr;
  vec2 uv = frag / uResolution;
  vec2 rel = frag - vec2(uCenter.x, uResolution.y - uCenter.y);

  // 焦点预览区（flatHalf 内）完全水平、静止、锐利；区外左右侧翼才走 S 形弯曲 + 缓慢波浪
  float halfW = uResolution.x * 0.5;
  float flankSpan = max(halfW - uFlatHalf, 1.0);
  float t = clamp((abs(rel.x) - uFlatHalf) / flankSpan, 0.0, 1.0);
  float sCurve = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  float sSlope = 16.0 * t * t * (1.0 - t) * (1.0 - t);
  float side = sign(rel.x);

  // 从左到右缓慢行进的波浪，被 sCurve 门控：中心静止，只有两侧呼吸漂浮
  float ripple = sin(uTime * 1.15 - side * t * 2.1) * 0.72 + sin(uTime * 0.65 - side * t * 1.1 + 1.2) * 0.28;
  float floatWave = ripple * sCurve;

  float lift = (sCurve * side * uFlow + floatWave * abs(uFlow) * 0.28) * uStrength;
  float pinchY = (rel.y - lift) * sCurve * (0.11 + 0.025 * ripple) * uStrength;
  // 外侧沿曲面拉伸（导数始终 < 1，像素像厚透镜边缘一样被平滑拉长，不会折回）
  float stretchX = -side * sCurve * flankSpan * (0.2 + 0.025 * ripple) * uStrength;
  vec2 drift = vec2(stretchX, -lift + pinchY);
  vec2 shifted = uv + drift / uResolution;

  vec2 texels = uResolution * uDpr;
  vec2 gx = dFdx(shifted);
  vec2 gy = dFdy(shifted);
  gx *= min(1.0, 3.0 / max(length(gx * texels), 1e-4));
  gy *= min(1.0, 3.0 / max(length(gy * texels), 1e-4));

  vec4 color = textureGrad(tScene, shifted, gx, gy);

  // 棱镜色散：14-tap 沿外侧折射切线做光谱采样（中心严格为 0）
  float flowSign = uFlow < 0.0 ? -1.0 : 1.0;
  vec2 spreadDir = vec2(
    side * (0.85 * sCurve + 0.25 * sSlope),
    side * flowSign * (0.48 * sSlope + 0.22 * sCurve) + floatWave * 0.16
  );
  vec2 spread = spreadDir * (uDispersion * uStrength) / uResolution;
  float spreadPx = length(spread * texels);
  if (spreadPx > 0.35) {
    vec3 sumRgb = vec3(0.0);
    vec3 sumA = vec3(0.0);
    vec3 normW = vec3(0.0);
    for (int i = 0; i < ${TAPS}; i++) {
      float s = (float(i) + 0.5) / float(${TAPS});
      vec4 c = textureGrad(tScene, shifted + spread * (s - 0.5), gx, gy);
      vec3 w = max(1.0 - abs(vec3(s) - vec3(0.14, 0.5, 0.86)) * 2.5, 0.0);
      sumRgb += c.rgb * w;
      sumA += vec3(c.a) * w;
      normW += w;
    }
    vec3 dispRgb = sumRgb / max(normW, vec3(1e-4));
    vec3 aCh = sumA / max(normW, vec3(1e-4));
    float dispA = max(aCh.r, max(aCh.g, aCh.b));
    color = mix(color, vec4(dispRgb, dispA), smoothstep(0.35, 2.0, spreadPx));
  }

  // 外缘淡出（最外 10%）+ 上下羽化（聚焦放大时收紧，放大卡边缘保持干脆）
  float edgeFade = smoothstep(0.0, 0.1, uv.x) * smoothstep(1.0, 0.9, uv.x);
  float vEdge = mix(0.012, 0.04, uStrength);
  float verticalFade = smoothstep(0.0, vEdge, uv.y) * smoothstep(1.0, 1.0 - vEdge, uv.y);
  fragColor = color * (edgeFade * verticalFade);
}`

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)
  if (!s) return null
  gl.shaderSource(s, src)
  gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn('[worksGL] shader', gl.getShaderInfoLog(s))
    gl.deleteShader(s)
    return null
  }
  return s
}

function link(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  const prog = vs && fs ? gl.createProgram() : null
  if (!prog) return null
  gl.attachShader(prog, vs!)
  gl.attachShader(prog, fs!)
  gl.linkProgram(prog)
  gl.deleteShader(vs!)
  gl.deleteShader(fs!)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('[worksGL] link', gl.getProgramInfoLog(prog))
    return null
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {}
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i)
    if (info) uniforms[info.name] = gl.getUniformLocation(prog, info.name)
  }
  return { program: prog, uniforms }
}

/* ───────────────────────── 卡片占位纹理（2D canvas → WebGL 纹理） ───────────────────────── */

/** 10 张同色系、深浅递进的渐变卡面（紫 → 蓝紫 → 靛），三色对应 CSS 148deg 渐变的 0 / 52% / 100% */
const CARD_GRADS: [string, string, string][] = [
  ['#3a2b6b', '#241a45', '#0c0a1c'],
  ['#43307a', '#281d4d', '#0c0a1e'],
  ['#4a3387', '#2c2054', '#0d0b20'],
  ['#4f3691', '#2f2259', '#0d0b22'],
  ['#523a9b', '#31245f', '#0e0c24'],
  ['#4b3a94', '#2d2560', '#0d0c23'],
  ['#3f3a8e', '#262458', '#0b0b20'],
  ['#354089', '#1f2552', '#0a0b1d'],
  ['#2e4383', '#1c264c', '#090b1a'],
  ['#2b4578', '#1a2743', '#080b17'],
]

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

/** 把占位卡面画成离屏 canvas（后续接真实封面时，这里换成加载图片即可直接进同一管线） */
function drawCardCanvas(card: CardFace, i: number): HTMLCanvasElement {
  const W = 640
  const H = 480
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d')!
  const S = W / 336 // 与原 DOM 卡面 336px 宽等比换算
  const px = (v: number) => v * S

  // 1) 148deg 线性渐变底
  const rad = (148 * Math.PI) / 180
  const dx = Math.sin(rad)
  const dy = -Math.cos(rad)
  const len = Math.abs(W * dx) + Math.abs(H * dy)
  const g = x.createLinearGradient(W / 2 - (dx * len) / 2, H / 2 - (dy * len) / 2, W / 2 + (dx * len) / 2, H / 2 + (dy * len) / 2)
  const stops = CARD_GRADS[i % CARD_GRADS.length]
  g.addColorStop(0, stops[0])
  g.addColorStop(0.52, stops[1])
  g.addColorStop(1, stops[2])
  x.fillStyle = g
  x.fillRect(0, 0, W, H)

  // 2) 下半部网点（radial-gradient 70%×66% at 30% 82% 遮罩）
  const step = px(7)
  const rDot = px(0.8)
  for (let gy = step / 2; gy < H; gy += step) {
    for (let gx = step / 2; gx < W; gx += step) {
      const nx = (gx / W - 0.3) / 0.7
      const ny = (gy / H - 0.82) / 0.66
      const d = Math.sqrt(nx * nx + ny * ny)
      const fall = clamp01(1 - d / 0.88)
      if (fall <= 0) continue
      x.fillStyle = `rgba(255,255,255,${(0.16 * 0.55 * fall).toFixed(3)})`
      x.beginPath()
      x.arc(gx, gy, rDot, 0, Math.PI * 2)
      x.fill()
    }
  }

  // 3) 顶部内高光 + 底部压暗
  x.fillStyle = 'rgba(255,255,255,0.18)'
  x.fillRect(0, 0, W, Math.max(1.5, px(0.6)))
  const vg = x.createLinearGradient(0, 0, 0, H)
  vg.addColorStop(0, 'rgba(4,6,12,0.12)')
  vg.addColorStop(0.42, 'rgba(4,6,12,0)')
  vg.addColorStop(1, 'rgba(4,6,12,0.46)')
  x.fillStyle = vg
  x.fillRect(0, 0, W, H)

  // 4) 左上 meta 胶囊
  if (card.meta) {
    const cs = (x as unknown as { letterSpacing?: string }).letterSpacing
    x.font = `500 ${px(8.5)}px ${MONO}`
    try { (x as unknown as { letterSpacing: string }).letterSpacing = `${px(1.5)}px` } catch { /* older */ }
    const tw = x.measureText(card.meta).width
    const padX = px(8)
    const ch = px(19)
    const cw = tw + padX * 2
    const cx0 = px(14)
    const cy0 = px(14)
    x.beginPath()
    x.roundRect(cx0, cy0, cw, ch, ch / 2)
    x.fillStyle = 'rgba(0,0,0,0.32)'
    x.fill()
    x.lineWidth = Math.max(1.2, px(0.7))
    x.strokeStyle = 'rgba(255,255,255,0.18)'
    x.stroke()
    x.fillStyle = 'rgba(255,255,255,0.7)'
    x.textBaseline = 'middle'
    x.fillText(card.meta.toUpperCase(), cx0 + padX, cy0 + ch / 2 + px(0.5))

    // 5) 左下序号
    x.font = `500 ${px(10)}px ${MONO}`
    try { (x as unknown as { letterSpacing: string }).letterSpacing = `${px(2.4)}px` } catch { /* */ }
    x.fillStyle = 'rgba(255,255,255,0.45)'
    x.textBaseline = 'alphabetic'
    x.fillText(card.num, px(16), H - px(12))
    try { (x as unknown as { letterSpacing: string }).letterSpacing = '0px' } catch { /* */ }
    if (cs !== undefined) { /* keep */ }
  }

  // 6) 右下大号淡序号
  x.font = `500 ${px(27.2)}px ${MONO}`
  x.textAlign = 'right'
  x.fillStyle = 'rgba(255,255,255,0.12)'
  x.textBaseline = 'alphabetic'
  x.fillText(card.num, W - px(13), H - px(6))

  return c
}

/* ───────────────────────── 绘制清单计算（供 GL / 2D 兜底 / 命中测试共用） ───────────────────────── */

interface Draw {
  /** 取样卡面索引（0..n-1）：虚拟首尾克隆槽位会映射回真实卡面，仅用于视觉衔接 */
  i: number
  /** 虚拟槽位序号（0..n-1 为真实卡；两端外侧为克隆槽位，仅绘制，不参与逻辑角度） */
  slot: number
  a: number
  rel: number
  x: number
  y: number
  cw: number
  ch: number
  rot: number
  alpha: number
  shift: number
}

interface InternalGeom extends StageGeom {
  cardW: number
  cardH: number
  focusScale: number
}

function computeDraws(n: number, s: StageState, G: InternalGeom): Draw[] {
  const W = G.w
  const H = G.h
  const homeX = G.centerX
  const homeY = H * 0.5
  const focusAmount = clamp01(s.focus)
  const focusEase = easeInOut(focusAmount)
  const shrink = 1 - 0.14 * s.energy // 原站：运动时整组卡片略缩
  const out: Draw[] = []

  // 有限区间 0..n-1 不变；仅视觉上在两端外侧铺「首尾克隆槽位」，让第一张左边/最后一张右边
  // 仍有弧面延展衔接，不再大片空白。n 较大时同一屏不会出现重复卡面（10 张 > 2×MAX_T）。
  const useClones = n > 6
  const slotFrom = useClones ? Math.ceil(s.angle - MAX_T) : 0
  const slotTo = useClones ? Math.floor(s.angle + MAX_T) : n - 1

  for (let slot = slotFrom; slot <= slotTo; slot++) {
    if (!useClones && (slot < 0 || slot >= n)) continue
    const t = slot - s.angle
    const a = Math.abs(t)
    if (a > MAX_T) continue
    const real = slot >= 0 && slot < n
    const i = real ? slot : ((slot % n) + n) % n
    const P = layout(t)
    const proj = PERSPECTIVE / (PERSPECTIVE - P.z)
    let x = homeX + P.x * proj
    let y = homeY + P.y * proj
    let scale = P.scale * proj * shrink
    // 景深微弱透明度衰减（焦点卡 1，越远越淡，给侧翼一点空气感；首尾克隆再柔一档）
    let alpha = Math.max(0.32, 1 - a * 0.12) * (real ? 1 : 0.84)

    if (focusAmount > 0) {
      if (slot === s.focusIndex) {
        scale *= 1 + (G.focusScale - 1) * focusEase
        y -= 8 * focusEase
      } else {
        // 原站：邻居按距离先后向两侧退场并淡出
        const order = Math.min(Math.abs(x - homeX) / W, 1) * 0.25
        const part = easeInOut(focusAmount * 1.25 - order)
        x += (Math.sign(x - homeX) || (t >= 0 ? 1 : -1)) * part * W * 0.55
        alpha *= 1 - part
      }
    }
    if (alpha <= 0.001) continue

    const ry = Math.cos((P.rotY * Math.PI) / 180)
    const cw = G.cardW * scale * Math.max(0.2, ry)
    const ch = G.cardH * scale
    out.push({
      i,
      slot,
      a,
      rel: x - homeX,
      x,
      y,
      cw,
      ch,
      rot: (P.rotZ * Math.PI) / 180,
      alpha,
      shift: clamp((x - homeX) / (W * 0.75), -1, 1),
    })
  }
  // 远的先画，近的后画
  out.sort((A, B) => Math.abs(B.rel) - Math.abs(A.rel))
  return out
}

/* ───────────────────────── 渲染器 ───────────────────────── */

export function createWorksRenderer(canvas: HTMLCanvasElement, initialCards: CardFace[]): WorksRenderer {
  let cardFaces = initialCards
  let cardCanvases: HTMLCanvasElement[] = []
  let G: InternalGeom = { w: 940, h: 340, centerX: 470, offsetX: 0, stageW: 940, stageH: 340, cardW: 336, cardH: 252, focusScale: 1.3 }
  let lastRects: { index: number; cx: number; cy: number; w: number; h: number }[] = []
  let disposed = false

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  })

  /* ── 2D 兜底（无 WebGL2 时） ── */
  if (!gl) {
    const ctx = canvas.getContext('2d')
    let dpr = 1
    const rebuildCanvasTextures = (cards: CardFace[]) => {
      cardCanvases = cards.map((c, i) => drawCardCanvas(c, i))
    }
    rebuildCanvasTextures(initialCards)
    return {
      resize(g) {
        G = { ...G, ...g, cardW: Math.min(336, Math.max(212, window.innerWidth * 0.25)), cardH: 0, focusScale: 1.3 }
        G.cardH = G.cardW * 0.75
        G.focusScale = Math.min(1.42, (g.stageH - 12) / G.cardH)
        dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.4e6 / Math.max(1, g.w * g.h)))
        canvas.width = Math.max(2, Math.round(g.w * dpr))
        canvas.height = Math.max(2, Math.round(g.h * dpr))
      },
      setCards(cards) {
        cardFaces = cards
        rebuildCanvasTextures(cards)
      },
      render(s) {
        if (!ctx || !cardCanvases.length) return
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, G.w, G.h)
        const draws = computeDraws(cardCanvases.length, s, G)
        lastRects = []
        for (const d of draws) {
          const depth = clamp01((d.a - 0.15) / 2.6)
          const blur = Math.min(6, Math.pow(Math.max(0, d.a - 0.15), 1.4) * 1.35 + s.energy * 3)
          ctx.save()
          ctx.translate(d.x, d.y)
          ctx.rotate(d.rot)
          ctx.globalAlpha = d.alpha * (1 - depth * 0.3)
          ctx.filter = blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : 'none'
          ctx.drawImage(cardCanvases[d.i], -d.cw / 2, -d.ch / 2, d.cw, d.ch)
          ctx.restore()
          lastRects.push({ index: d.i, cx: d.x - G.offsetX, cy: d.y, w: d.cw, h: d.ch })
        }
      },
      hitTest(x, y) {
        for (const r of lastRects) {
          if (Math.abs(x - r.cx) <= r.w * 0.48 && Math.abs(y - r.cy) <= r.h * 0.48) return { index: r.index }
        }
        return null
      },
      dispose() {
        disposed = true
      },
    }
  }

  /* ── WebGL2 管线 ── */
  const cardProg = link(gl, CARD_VERTEX, CARD_FRAGMENT)
  const lensProg = link(gl, LENS_VERTEX, LENS_FRAGMENT)
  if (!cardProg || !lensProg) {
    // 极端情况：着色器编译失败 → 直接返回空渲染器（避免抛错拖垮视图）
    return {
      resize() {},
      setCards() {},
      render() {},
      hitTest() {
        return null
      },
      dispose() {},
    }
  }

  // 2D 四边形（triangle strip 用 6 顶点，aPos ∈ [-1,1]）
  const quadVao = gl.createVertexArray()!
  gl.bindVertexArray(quadVao)
  const quadBuf = gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
  const aPosLoc = gl.getAttribLocation(cardProg.program, 'aPos')
  gl.enableVertexAttribArray(aPosLoc)
  gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)

  // 全屏三角形（无属性，gl_VertexID）
  const lensVao = gl.createVertexArray()!

  // 卡片纹理
  const textures: (WebGLTexture | null)[] = []
  const uploadTextures = () => {
    textures.forEach((t) => t && gl.deleteTexture(t))
    textures.length = 0
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    cardFaces.forEach((c, i) => {
      const cv = drawCardCanvas(c, i)
      const tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      textures.push(tex)
    })
  }
  uploadTextures()

  // FBO（离屏场景纹理，逐帧 generateMipmap）
  const fbo = gl.createFramebuffer()!
  const fboTex = gl.createTexture()!
  let pw = 2
  let ph = 2
  let dpr = 1
  const allocFbo = () => {
    pw = Math.max(2, Math.round(G.w * dpr))
    ph = Math.max(2, Math.round(G.h * dpr))
    gl.bindTexture(gl.TEXTURE_2D, fboTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, pw, ph, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  const onLost = (e: Event) => e.preventDefault()
  canvas.addEventListener('webglcontextlost', onLost)

  return {
    resize(g) {
      G = { ...G, ...g, cardW: Math.min(336, Math.max(212, window.innerWidth * 0.25)), cardH: 0, focusScale: 1.3 }
      G.cardH = G.cardW * 0.75
      G.focusScale = Math.min(1.42, (g.stageH - 12) / G.cardH)
      dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.4e6 / Math.max(1, g.w * g.h)))
      canvas.width = Math.max(2, Math.round(g.w * dpr))
      canvas.height = Math.max(2, Math.round(g.h * dpr))
      allocFbo()
    },
    setCards(cards) {
      cardFaces = cards
      uploadTextures()
    },
    render(s) {
      if (disposed || gl.isContextLost()) return
      const W = G.w
      const H = G.h
      const n = cardFaces.length
      if (n === 0) return

      /* Pass 1 — 卡片进 FBO（圆角 SDF + 描边 + 预乘 alpha，远→近） */
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      gl.viewport(0, 0, pw, ph)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.useProgram(cardProg.program)
      gl.bindVertexArray(quadVao)
      const cu = cardProg.uniforms
      gl.uniform2f(cu.uResolution, W, H)
      gl.uniform1f(cu.uDpr, dpr)
      gl.uniform1i(cu.tMap, 0)

      const draws = computeDraws(n, s, G)
      lastRects = []
      for (const d of draws) {
        const tex = textures[d.i]
        if (!tex) continue
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.uniform4f(cu.uRect, d.x, d.y, d.cw * 0.5 + 1, d.ch * 0.5 + 1)
        gl.uniform2f(cu.uSize, d.cw, d.ch)
        gl.uniform1f(cu.uRadius, G.cardH * RADIUS_RATIO * (d.ch / G.cardH))
        gl.uniform1f(cu.uAlpha, d.alpha)
        gl.uniform1f(cu.uShift, d.shift)
        gl.uniform1f(cu.uRot, d.rot)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        lastRects.push({ index: d.i, cx: d.x - G.offsetX, cy: d.y, w: d.cw, h: d.ch })
      }

      // 生成 mipmap 供镜头着色器 textureGrad 采样（与外缘折射锐度）
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, fboTex)
      gl.generateMipmap(gl.TEXTURE_2D)

      /* Pass 2 — 镜头着色器输出到屏幕 */
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.disable(gl.BLEND)
      gl.useProgram(lensProg.program)
      gl.bindVertexArray(lensVao)
      const lu = lensProg.uniforms
      const narrowFactor = Math.min(1, Math.max(0.26, (W - 260) / 440))
      const flatHalf = Math.min(W * 0.42, G.cardW * 0.5)
      const focusEase = easeInOut(clamp01(s.focus))
      const strength = 1 - focusEase
      // 能量驱动：转得快时弯曲/色散更强（bend / dispersion 原站参数为基准）
      const bend = BEND * (1 + s.energy * 0.55)
      const dispersion = DISPERSION * (1 + s.energy * 0.85)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, fboTex)
      gl.uniform1i(lu.tScene, 0)
      gl.uniform2f(lu.uResolution, W, H)
      gl.uniform1f(lu.uDpr, dpr)
      gl.uniform2f(lu.uCenter, G.centerX, H * 0.5)
      gl.uniform1f(lu.uFlatHalf, flatHalf)
      gl.uniform1f(lu.uFlow, bend * narrowFactor * W * 0.34)
      gl.uniform1f(lu.uDispersion, dispersion * narrowFactor * W * 0.056)
      gl.uniform1f(lu.uStrength, strength)
      gl.uniform1f(lu.uTime, s.time)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    hitTest(x, y) {
      for (const r of lastRects) {
        if (Math.abs(x - r.cx) <= r.w * 0.48 && Math.abs(y - r.cy) <= r.h * 0.48) return { index: r.index }
      }
      return null
    },
    dispose() {
      disposed = true
      canvas.removeEventListener('webglcontextlost', onLost)
      textures.forEach((t) => t && gl.deleteTexture(t))
      gl.deleteTexture(fboTex)
      gl.deleteFramebuffer(fbo)
      gl.deleteBuffer(quadBuf)
      gl.deleteVertexArray(quadVao)
      gl.deleteVertexArray(lensVao)
      gl.deleteProgram(cardProg.program)
      gl.deleteProgram(lensProg.program)
    },
  }
}