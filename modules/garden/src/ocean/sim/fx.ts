// Queue of surface disturbances produced by simulation / input, drained by the water ripple pass.
export interface Ripple {
  x: number
  z: number
  r: number // world units
  s: number // signed strength
}
export const ripples: Ripple[] = []
export function pushRipple(x: number, z: number, r: number, s: number) {
  if (ripples.length < 96) ripples.push({ x, z, r, s })
}

/**
 * 指针「水痕」：给水面合成着色器的一组显式圆环，和上面的波场模拟互补。
 *
 * 为什么另开一条：波场是 256×144 的低分辨率模拟，鼠标快速划过时只有很薄的
 * 高度起伏，放大到全屏几乎看不见。这里直接用指针轨迹画同心圆环（主环 + 拖尾环），
 * 半径随时间向外扩，衰减也随时间走，所以「划过 → 一圈圈荡开 → 慢慢消失」肉眼可见，
 * 且成本只有 8 个点的循环，不含任何噪波。
 */
export interface PointerPing {
  x: number
  z: number
  t: number // performance.now() 的时刻
  s: number // 0–1
}
export const pointerPings: PointerPing[] = []
const PING_CAP = 24
export function pushPointerPing(x: number, z: number, s: number, now = performance.now()) {
  if (pointerPings.length >= PING_CAP) pointerPings.shift()
  pointerPings.push({ x, z, t: now, s })
}