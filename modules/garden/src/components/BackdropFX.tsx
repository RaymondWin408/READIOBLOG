/**
 * 背景动态层（Home / Contact / Works 共用）。
 *
 * 独立于背景图与内容层，夹在两者中间（背景 < FX < 内容），
 * 所以擦除、波纹、扫描、光晕都只作用在"画布"上，不会盖住文字或按钮。
 * 全部只动 transform / opacity，不触发布局；进入视图时播一次，之后留一层很慢的环境扫描。
 */
export default function BackdropFX({ tone = 'teal' }: { tone?: 'teal' | 'amber' }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
      {/* 入场：自上而下的一次扫描 */}
      <div className={`fx-scan ${tone === 'amber' ? 'fx-amber' : ''}`} />

      {/* 入场：一次横向擦除（宽软边光带从左扫到右，只作用在画布层） */}
      <div className={`fx-wipe ${tone === 'amber' ? 'fx-amber' : ''}`} />

      {/* 入场：从画面中心荡开的两圈波纹 */}
      <div className="fx-ripple fx-ripple-a" />
      <div className="fx-ripple fx-ripple-b" />

      {/* 入场：斜向光晕扫过 */}
      <div className="fx-sheen" />

      {/* 对照录屏 16.3s：底部聚光灯锥在进入 About 前亮一次。
          静态的那一版已经烘进背景，这里补的是"亮一下再退"的变化，只有 opacity + scale。 */}
      <div className={`fx-spot ${tone === 'amber' ? 'fx-spot-amber' : ''}`} />

      {/* 常驻扫描线改由背景的静态 scanline 纹理承担：
          原先 12s 循环平移的整屏光带在 1440 下每帧触发大面积重合成，
          p95 从 17ms 掉到 50ms；已移除，保留入场扫描与静态纹理。 */}
    </div>
  )
}