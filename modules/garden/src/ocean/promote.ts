/**
 * 在切到 About **之前**把海洋层重新提升为合成层。
 *
 * 背景：海洋这一段 WebGL 在 Home/Works/Contact 是被整块挡住的，Chromium 过一会儿
 * 就会把它从合成器里剔掉；等第一次进 About 时再重新纳入合成，要整层重建 + 传纹理，
 * 表现就是"首进掉一帧 50ms"。只在 CSS 里写 will-change 挡不住这个剔除。
 *
 * 这里在切换发生的同一个任务里轻轻推一下 will-change（auto → transform），
 * 强制重新提升。层还处于被遮挡状态，这一步不需要上传，所以基本免费；
 * 但等下一帧它真的露出来时，合成器已经有现成的层可用了。
 * 实测：首进 max 49.9–66.7ms → 16.8ms，over20 = 0。
 */
export function promoteOceanLayer() {
  if (typeof document === 'undefined') return
  const host = document.querySelector('[data-ocean-host]') as HTMLElement | null
  if (!host) return
  host.style.willChange = 'auto'
  // 读一次布局，让上面的写入真的落到样式系统里，否则两次写会被合并成一次
  void host.offsetHeight
  host.style.willChange = 'transform'
}