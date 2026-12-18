import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'
import BrandGlyph from './BrandGlyph'
import type { SocialItem } from '../data/socials'
import { useLang } from '../i18n/store'

/** 亮底品牌（GitHub / Heybox）上的图形用深色，其余用白 */
const darkGlyph = new Set(['github', 'bilibili', 'heybox', 'qq', 'afdian'])
/** 深色品牌在暗背景上当描边色会看不见，退回白 */
const darkBrand = new Set(['#161823'])

function Chip({ item, size = 30, small = false }: { item: SocialItem; size?: number; small?: boolean }) {
  return (
    <span
      className="relative grid shrink-0 place-items-center overflow-hidden rounded-full"
      style={{
        width: size,
        height: size,
        background: item.brand,
        color: darkGlyph.has(item.key) ? '#12161c' : '#ffffff',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 2px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.45)',
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(120% 90% at 30% 15%, rgba(255,255,255,0.45), transparent 55%)' }}
      />
      <BrandGlyph name={item.key} className={small ? 'relative h-[13px] w-[13px]' : 'relative h-[15px] w-[15px]'} />
      {!small ? <span aria-hidden className="pill-chip-ring pointer-events-none absolute inset-0 rounded-full" /> : null}
    </span>
  )
}

/**
 * 玻璃胶囊（Contact / Home 共用）。
 *
 * 对照原站：深灰半透明胶囊 + 圆形品牌片 + 白字，hover 时整颗上浮、边缘亮起、
 * 一道柔光从左扫到右。**没有 backdrop-filter** —— 用高 alpha 半透明 +
 * 顶部内高光 + 细亮边模拟，避免 WebGL 下 fixed 浮层被裁剪/掉帧。
 */
export function SocialPill({
  item,
  small = false,
  onQr,
  qrOpen = false,
  qrSlot,
  /** Contact 的轻量脉冲序号：只驱动 ::after 的 opacity，不做 transform */
  pulse,
}: {
  item: SocialItem
  small?: boolean
  onQr?: () => void
  qrOpen?: boolean
  qrSlot?: React.ReactNode
  pulse?: number
}) {
  const isTodo = item.href === 'TODO'
  const isQr = Boolean(onQr)
  const lang = useLang((s) => s.lang)
  const pendingLabel = lang === 'zh' ? '链接待接入' : 'link pending'
  // Contact 大胶囊：悬停时内部底色 conic 渐变随光标方向转动 + 光标处柔光斑（纯 CSS 变量，无 state、无重渲染）
  const onPillMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (small || e.pointerType === 'touch') return
    const r = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - r.left) / Math.max(1, r.width)
    const py = (e.clientY - r.top) / Math.max(1, r.height)
    const ang = (Math.atan2(py - 0.5, px - 0.5) * 180) / Math.PI + 90
    e.currentTarget.style.setProperty('--fx-ang', `${ang.toFixed(1)}deg`)
    e.currentTarget.style.setProperty('--fx-mx', `${(px * 100).toFixed(1)}%`)
    e.currentTarget.style.setProperty('--fx-my', `${(py * 100).toFixed(1)}%`)
  }
  const cls = [
    'pill group relative inline-flex items-center gap-2.5 rounded-full border',
    small ? '' : 'pill-lg',
    qrOpen
      ? 'border-white/[0.5] bg-[linear-gradient(180deg,rgba(196,200,208,0.46),rgba(72,76,84,0.48))] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_0_0_1px_rgba(255,255,255,0.14),0_10px_30px_-14px_rgba(0,0,0,0.95)]'
      : small
        ? 'border-white/[0.12] bg-[linear-gradient(180deg,rgba(84,88,95,0.55),rgba(38,41,46,0.58))] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),inset_0_-1px_0_rgba(0,0,0,0.25),0_8px_22px_-12px_rgba(0,0,0,0.9)]'
        : 'border-white/[0.2] bg-[linear-gradient(180deg,rgba(142,146,156,0.4),rgba(46,50,58,0.46))] shadow-[inset_0_1px_0_rgba(255,255,255,0.24),inset_0_-1px_0_rgba(0,0,0,0.24),0_8px_22px_-12px_rgba(0,0,0,0.9)]',
    'transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out',
    'hover:-translate-y-[2px] hover:border-white/[0.4] hover:bg-[linear-gradient(180deg,rgba(176,182,192,0.5),rgba(62,66,75,0.52))] active:translate-y-0 active:scale-[0.985] active:duration-75',
    small ? 'py-1.5 pl-1.5 pr-3.5' : 'py-2 pl-2 pr-[22px]',
  ].join(' ')

  const inner = (
    <>
      <span aria-hidden className="pill-halo pointer-events-none absolute inset-0 rounded-full" />
      <Chip item={item} size={small ? 22 : 30} small={small} />
      <span
        className={`relative z-10 font-medium transition-colors group-hover:text-white ${small ? 'text-[12px] text-white/[0.85]' : 'scatter pill-label text-[14px] text-white/[0.9]'}`}
        data-text={small ? undefined : item.label}
      >
        {item.label}
      </span>
      {/* 悬停流光 */}
      <span aria-hidden className="pill-sheen" />
    </>
  )

  const body = isQr ? (
    <button type="button" onClick={onQr} aria-haspopup="dialog" aria-expanded={qrOpen} className={cls} data-qr-scope onPointerMove={onPillMove}>
      {inner}
    </button>
  ) : isTodo ? (
    <button
      type="button"
      className={cls}
      data-placeholder="true"
      aria-disabled="true"
      aria-label={`${item.label} · ${pendingLabel}`}
      title={`${item.label} · ${pendingLabel}`}
      onClick={(e) => e.preventDefault()}
      onPointerMove={onPillMove}
    >
      {inner}
    </button>
  ) : (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className={cls} onPointerMove={onPillMove}>
      {inner}
    </a>
  )

  // 有二维码的胶囊：弹层相对胶囊定位，底部小三角指向它
  return (
    <span
      className={`relative inline-flex ${qrOpen ? 'z-20' : ''}`}
      style={pulse === undefined ? undefined : ({ '--pi': pulse } as React.CSSProperties)}
    >
      {body}
      {qrOpen && qrSlot ? (
        <div
          key="qr"
          data-qr-scope
          /* 卡片实测 184px 宽：半宽 92 才能让卡片中心与胶囊中心同轴。
             用 margin 而不是 translate(-50%)，避免与二维码入场动画的 transform 冲突。 */
          style={{ marginLeft: -92 }}
          className="qr-pop absolute bottom-[calc(100%+12px)] left-1/2 z-30"
        >
          {qrSlot}
        </div>
      ) : null}
    </span>
  )
}

/** hex → rgba，给品牌色算玻璃片的染色 */
function rgba(hex: string, a: number) {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${a})`
}

/**
 * Home 的玻璃品牌方块（没有文字）。
 *
 * 对照原站 3× 裁切（ref-home-icons）：每枚是**两层** squircle ——
 * 后面一片品牌色玻璃斜置（右上偏移、逆时针约 10°、带同色投影），
 * 前面一片**品牌色玻璃**（顶部白高光、下半压暗成暗楔、细亮边），品牌图形白色。
 * 交互：hover 上浮 + 后片张开 + 高光扫过 + 指针微倾；press 回弹；focus-visible 有环。
 * 全部只动 transform / opacity，不引入 blur / backdrop-filter。
 */
export function SocialIcon({
  item,
  onQr,
  qrOpen = false,
  qrSlot,
}: {
  item: SocialItem
  onQr?: () => void
  qrOpen?: boolean
  qrSlot?: React.ReactNode
}) {
  const isTodo = item.href === 'TODO' && !onQr
  const lightFront = item.key === 'heybox'
  const glow = item.glow ?? item.brand
  // 正面染色：QQ 原站是紫玻璃（不是天蓝），抖音是青→粉双色，GitHub 是中性灰
  const frontBrand =
    item.key === 'qq' ? '#7a74e8'
      : item.key === 'github' ? '#39434f'
        : item.key === 'steam' ? '#4272a8'
          : item.brand
  const frontBase =
    item.key === 'douyin'
      ? `linear-gradient(135deg, ${rgba('#37d6c0', 0.9)} 0%, ${rgba('#ff3f7f', 0.86)} 100%)`
      : `linear-gradient(158deg, ${rgba(frontBrand, 0.94)} 0%, ${rgba(frontBrand, 0.86)} 100%)`

  const base =
    'icon-tile group relative grid h-[40px] w-[40px] shrink-0 place-items-center rounded-[12px] md:h-[44px] md:w-[44px] md:rounded-[13px] ' +
    'outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050a11] '

  // 指针微倾：直接写 --rx/--ry 到元素上，交给 CSS 合成，不进 state
  const tilt = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width - 0.5
    const py = (e.clientY - r.top) / r.height - 0.5
    e.currentTarget.style.setProperty('--ry', `${(px * 12).toFixed(2)}deg`)
    e.currentTarget.style.setProperty('--rx', `${(-py * 10).toFixed(2)}deg`)
  }
  const reset = (e: ReactMouseEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty('--rx', '0deg')
    e.currentTarget.style.setProperty('--ry', '0deg')
  }

  const inner = (
    <>
      <span
        aria-hidden
        className="icon-tile-back"
        style={{
          background: `linear-gradient(148deg, ${item.brand}, ${glow})`,
          boxShadow: `0 14px 24px -13px ${glow}`,
        }}
      />
      <span
        className={`icon-tile-front ${lightFront ? 'icon-tile-front-light' : ''}`}
        style={{
          background: lightFront
            ? [
                'linear-gradient(172deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.16) 12%, rgba(0,0,0,0.02) 46%, rgba(0,0,0,0.18) 100%)',
                'radial-gradient(80% 64% at 2% 100%, rgba(5,6,9,0.5) 0%, rgba(5,6,9,0.22) 42%, rgba(5,6,9,0) 66%)',
                'linear-gradient(96deg, rgba(6,7,10,0.42) 0%, rgba(6,7,10,0.2) 13%, rgba(6,7,10,0) 33%)',
                'linear-gradient(158deg, rgba(253,254,255,0.96) 0%, rgba(236,240,246,0.92) 56%, rgba(206,212,221,0.88) 100%)',
              ].join(', ')
            : [
                'linear-gradient(172deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0.06) 9%, rgba(255,255,255,0) 22%)',
                'radial-gradient(124% 90% at -8% 110%, rgba(5,6,9,0.90) 0%, rgba(5,6,9,0.64) 30%, rgba(5,6,9,0.20) 58%, rgba(5,6,9,0) 80%)',
                'linear-gradient(0deg, rgba(5,6,9,0.50) 0%, rgba(5,6,9,0.16) 12%, rgba(5,6,9,0) 30%)',
                'linear-gradient(96deg, rgba(6,7,10,0.86) 0%, rgba(6,7,10,0.55) 16%, rgba(6,7,10,0) 44%)',
                'linear-gradient(178deg, rgba(6,7,10,0.02) 0%, rgba(6,7,10,0.10) 58%, rgba(6,7,10,0.24) 100%)',
                'linear-gradient(178deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0.03) 52%, rgba(255,255,255,0.01) 100%)',
                frontBase,
              ].join(', '),
          color: lightFront ? undefined : 'rgba(255,255,255,0.96)',
        }}
      >
        <BrandGlyph name={item.key} className="icon-glyph relative z-[2] h-[20px] w-[20px] md:h-[22px] md:w-[22px]" />
        <span aria-hidden className="icon-tile-sheen" />
      </span>
      <span className="icon-tile-label" aria-hidden>
        {isTodo ? `${item.label} · 链接待接入` : item.label}
      </span>
    </>
  )

  const handlers = { onPointerMove: tilt, onPointerLeave: reset }

  if (onQr) {
    return (
      <span className={`relative inline-flex ${qrOpen ? 'z-30' : ''}`}>
        <button
          type="button"
          onClick={onQr}
          aria-haspopup="dialog"
          aria-expanded={qrOpen}
          data-qr-scope
          className={base}
          title={item.label}
          aria-label={item.label}
          {...handlers}
        >
          {inner}
        </button>
        {qrOpen && qrSlot ? (
          <span className="absolute bottom-[calc(100%+10px)] left-1/2 z-30 block" style={{ marginLeft: -92 }}>
            {qrSlot}
          </span>
        ) : null}
      </span>
    )
  }

  if (isTodo) {
    return (
      <button type="button" className={base} data-placeholder="true" aria-label={item.label} aria-disabled="true" {...handlers}>
        {inner}
      </button>
    )
  }
  return (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className={base} title={item.label} aria-label={item.label} {...handlers}>
      {inner}
    </a>
  )
}
