import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import BackdropFX from '../components/BackdropFX'
import WaterMembrane from '../components/WaterMembrane'
import { SocialPill } from '../components/SocialPill'
import { ASSETS, type QrKind } from '../data/assets'
import QrCard from '../components/QrCard'
import { CONTACT } from '../data/views'
import { SOCIALS } from '../data/socials'
import { EMAIL } from '../data/contact'
import { useLang } from '../i18n/store'

/**
 * CONTACT —— 对照原站截图 / 录制视频（45–58s）校准。
 *
 * 版式（1440×900）：
 *   左侧留给弧形目录；主列居中偏下（约 68% 高度）—— 两排半透明玻璃胶囊 →
 *   玻璃 Get in touch 主胶囊 → 手写签名 + 手绘下划线 → 版权行；
 *   返回主基地入口在 App 级右下角圆形头像。
 *
 * 背景（N+34）：以用户指定 contact.jpg（3111×1400 自然横版，EXIF Orientation=8）为唯一主图，
 *   尽量完整等比 cover 铺满（无黑边/无模糊补边条/不拉伸，仅极轻微等比裁边保住双眼），
 *   水墨态 contact-bg-baked.webp 由同一张图转正后灰阶烘焙（2400×1080 同比例同构图）；
 *   叠加花青/赭石/胭脂/墨青彩墨 + 轻墨韵 + 宣纸肌理 + 轻尘/十字星点 + 底部极淡极光 +
 *   BackdropFX 入场扫描；全部纯 CSS 合成，不动画 filter。
 *
 * 二维码：WeChat / QQ 点击在胶囊上方弹白色圆角小卡（三角与胶囊同轴、中心头像同轴）；
 * 点外部 / Esc / 再次点击关闭；语言浮窗在 [data-qr-scope] 之外，不误关。
 *
 * 首挂性能：不用 framer-motion（改用 CSS transform 过渡），极光图 decoding=async 延迟解码，
 * 预热与图片解码在 App 里错峰提前付掉。
 */
/**
 * Contact 背景板（N+34）：contact.jpg 转正后 3111×1400（2.222:1）等比 cover 铺满屏幕，
 * 无补边条、无模糊延展、不拉伸。桌面居中（50%/46%）完整保住双眼与主体；
 * 16:10 仅左右极轻裁边约 14%/侧（两端为水面留白），16:9 约 10%/侧，超宽屏更接近全幅；
 * 移动端按高度铺满，横向窗口收在主眼（42%/46%）。
 * 水墨态 DOM 与 WaterMembrane 的灰阶/原彩取源、焦点公式完全一致，显原彩时同构图对齐。
 */
function ContactBackdrop() {
  return (
    <div aria-hidden className="contact-bg-stage contact-bg-soft pointer-events-none absolute inset-0 overflow-hidden">
      <img
        src={ASSETS.contactBg}
        alt=""
        draggable={false}
        decoding="async"
        className="contact-bg-main view-bg-in absolute inset-0 h-full w-full select-none object-cover"
        style={{ objectPosition: 'var(--contact-bg-pos)' }}
      />
    </div>
  )
}

export default function ContactView() {
  const lang = useLang((s) => s.lang)
  const t = CONTACT[lang]
  const [qr, setQr] = useState<QrKind | null>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sigRef = useRef<HTMLDivElement>(null)
  const sigGlowRef = useRef<HTMLDivElement>(null)
  const row1 = SOCIALS.filter((s) => s.row === 1)
  const row2 = SOCIALS.filter((s) => s.row === 2)
  // Get in touch：src/data/contact.ts 的 EMAIL 配成真实邮箱后自动走 mailto；
  // 未提供（仍是 TODO / 空 / 含空格）时保持占位提示，不编造地址、不跳转。
  const email = EMAIL.trim()
  const mailtoHref =
    email && email !== 'TODO' && !/\s/.test(email) ? `mailto:${email.replace(/^mailto:/i, '')}` : null
  const emailPendingLabel = lang === 'zh' ? '邮箱链接待接入' : 'Email link pending'

  // 名字 hover：**只做边缘镭射，不放大字母**。
  //   · 字形本身不动（不 scale、不改字号/字重/基线），也不会整名字全亮；
  //   · 指针附近的字母，边缘露出极窄的品红/青双色散（彩色副本被白色字形盖住，只在边角露头）；
  //   · 再叠一层裁到字形里的镭射渐变，用跟随指针的径向 mask 只点亮指针压住的那一侧；
  //   · pointermove 只记坐标，写样式收敛到 rAF 一帧一次；移开平滑淡出、恢复干净对齐。
  const sigPtr = useRef<{ x: number; y: number } | null>(null)
  const sigRaf = useRef<number | null>(null)

  const paintSig = () => {
    sigRaf.current = null
    const root = sigRef.current
    const glow = sigGlowRef.current
    if (!root) return
    const chars = root.querySelectorAll<HTMLElement>('.sig-char')
    const ptr = sigPtr.current

    if (!ptr) {
      glow?.classList.remove('is-on')
      root.classList.remove('is-hover')
      chars.forEach((ch) => {
        // hover 的 --k 写在 .sig-ch（伪元素 ::after 读它）；--hsc/--hor/--hsh 写在 .sig-char
        // 水波使用独立的 --w* 变量与 .is-waved 类，两边互不覆盖、可叠加
        ch.parentElement?.style.setProperty('--k', '0')
        ch.classList.remove('is-hover')
        ch.style.removeProperty('--hsc')
        ch.style.removeProperty('--hor')
        ch.style.removeProperty('--hsh')
      })
      return
    }

    const r = root.getBoundingClientRect()
    const x = ptr.x - r.left
    const y = ptr.y - r.top

    if (glow) {
      // 光斑已移出滚动内容层（挂在视图根的非滚动覆盖层），坐标基准改用 Contact 根，
      // 避免 300×300 的绝对定位光斑把滚动内容撑高导致滚到底露黑屏。
      const vr = viewRef.current?.getBoundingClientRect()
      if (vr) {
        const gx = ptr.x - vr.left
        const gy = ptr.y - vr.top
        glow.style.transform = `translate3d(${(gx - 150).toFixed(1)}px, ${(gy - 150).toFixed(1)}px, 0)`
        glow.classList.add('is-on')
      }
    }
    root.classList.add('is-hover')

    chars.forEach((ch) => {
      const box = ch.parentElement
      if (!box) return
      const br = box.getBoundingClientRect()
      // 相对 .contact-sig 的字母盒坐标（x/y 也是相对坐标，不能混用视口坐标）
      const bx = br.left - r.left
      const by = br.top - r.top
      const cx = bx + br.width / 2
      const cy = by + br.height / 2
      const dx = x - cx
      const dy = y - cy
      // 收紧横向衰减：只有指针压住的字母明显，相邻最多带一点边角色散
      const k = Math.exp(-(dx * dx) / (2 * 26 * 26)) * Math.exp(-(dy * dy) / (2 * 42 * 42))

      if (k < 0.02) {
        box.style.setProperty('--k', '0')
        ch.classList.remove('is-hover')
        ch.style.removeProperty('--hsc')
        ch.style.removeProperty('--hor')
        ch.style.removeProperty('--hsh')
        return
      }

      // 虹彩亮在哪一侧：指针落在该字母内部的位置（百分比）→ 写在外层 .sig-ch 上供伪元素读取
      const mx = Math.max(6, Math.min(94, ((x - bx) / Math.max(1, br.width)) * 100))
      const my = Math.max(10, Math.min(90, ((y - by) / Math.max(1, br.height)) * 100))
      const kk = Math.min(1, k * 1.15)
      box.style.setProperty('--k', kk.toFixed(3))
      box.style.setProperty('--mx', `${mx.toFixed(1)}%`)
      box.style.setProperty('--my', `${my.toFixed(1)}%`)

      // 局部微放大：CSS 变量 --hsc / --hor 写在内层；水波变形走独立 --w* 变量在同一 transform 里叠加
      ch.classList.add('is-hover')
      ch.style.setProperty('--hor', `${mx.toFixed(1)}% ${my.toFixed(1)}%`)
      ch.style.setProperty('--hsc', (1 + 0.045 * kk).toFixed(3))

      // 边缘镭射色散 + 柔和光晕：四层高饱和色散边 + 两层扩散柔光，明显但不重故障风
      const off = 1.25 + 1.75 * kk
      const oy = ((y - cy) / Math.max(1, br.height)) * 1.2 * kk
      const blur = (0.24 + 0.45 * kk).toFixed(2)
      const a = (0.82 * kk).toFixed(3)
      const a2 = (0.68 * kk).toFixed(3)
      const b2 = (0.35 + 0.55 * kk).toFixed(2)
      const glowA = (0.34 * kk).toFixed(3)
      ch.style.setProperty(
        '--hsh',
        [
          `${(-off).toFixed(2)}px ${(-0.45 * kk + oy).toFixed(2)}px ${blur}px rgba(255,38,148,${a})`,
          `${off.toFixed(2)}px ${(0.45 * kk - oy).toFixed(2)}px ${blur}px rgba(30,178,255,${a})`,
          `${(0.38 * kk).toFixed(2)}px ${(-off * 0.76).toFixed(2)}px ${b2}px rgba(255,208,92,${a2})`,
          `${(-0.38 * kk).toFixed(2)}px ${(off * 0.64).toFixed(2)}px ${b2}px rgba(148,92,255,${a2})`,
          `0 0 9px rgba(255,160,224,${glowA})`,
          `0 0 13px rgba(104,208,255,${glowA})`,
        ].join(', '),
      )
    })
  }

  const scheduleSig = () => {
    if (sigRaf.current !== null) return
    sigRaf.current = window.requestAnimationFrame(paintSig)
  }

  const onSigMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return
    sigPtr.current = { x: e.clientX, y: e.clientY }
    scheduleSig()
  }
  const onSigLeave = () => {
    sigPtr.current = null
    scheduleSig()
  }

  useEffect(
    () => () => {
      if (sigRaf.current !== null) window.cancelAnimationFrame(sigRaf.current)
    },
    [],
  )

  // Get in touch：悬停内部底色 conic 渐变随光标方向转动 + 指针处高光（CSS 变量，无 state）
  const onCtaMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / Math.max(1, r.width)
    const py = (e.clientY - r.top) / Math.max(1, r.height)
    const ang = (Math.atan2(py - 0.5, px - 0.5) * 180) / Math.PI + 90
    el.style.setProperty('--fx-ang', `${ang.toFixed(1)}deg`)
    el.style.setProperty('--fx-mx', `${(px * 100).toFixed(1)}%`)
    el.style.setProperty('--fx-my', `${(py * 100).toFixed(1)}%`)
  }

  // Esc 关闭二维码；点外部关闭
  useEffect(() => {
    if (!qr) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setQr(null)
    const onDown = (e: PointerEvent) => {
      const el = viewRef.current
      if (!el) return
      if (!(e.target instanceof Element)) return
      if (!e.target.closest('[data-qr-scope]')) setQr(null)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [qr])

  // 返回主基地的入口已上移到 App 级（全局右下角圆形头像），Contact 里不再放头像/返回按钮。

  const ctaClass =
    'pill pill-lg contact-cta group relative mt-9 inline-flex items-center gap-2.5 rounded-full border border-white/[0.2] bg-[linear-gradient(180deg,rgba(142,146,156,0.4),rgba(46,50,58,0.46))] py-2 pl-2 pr-[22px] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24),inset_0_-1px_0_rgba(0,0,0,0.24),0_8px_22px_-12px_rgba(0,0,0,0.9)] transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out hover:-translate-y-[2px] hover:border-white/[0.4] hover:bg-[linear-gradient(180deg,rgba(176,182,192,0.5),rgba(62,66,75,0.52))] active:translate-y-0 active:scale-[0.985] active:duration-75'
  const ctaInner = (
    <>
      {/* 悬停内底：conic 彩光随光标方向转动 + 指针处柔高光（与社交胶囊同款，纯 CSS 变量） */}
      <span aria-hidden className="pill-halo pointer-events-none absolute inset-0 rounded-full" />
      {/* 左侧圆形邮箱玻璃片：与社交胶囊的圆形品牌片同尺寸同质感 */}
      <span aria-hidden className="contact-cta-chip relative grid shrink-0 place-items-center overflow-hidden rounded-full">
        <svg
          className="relative z-[1] h-[15px] w-[15px]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="5.6" width="18" height="12.8" rx="2.4" />
          <path d="m4.4 7.6 7.6 5.4 7.6-5.4" />
        </svg>
        <span aria-hidden className="pill-chip-ring pointer-events-none absolute inset-0 rounded-full" />
      </span>
      <span className="scatter pill-label relative z-10 font-medium text-[14px] text-white/[0.9] transition-colors group-hover:text-white" data-text={t.cta}>
        {t.cta}
      </span>
      {/* 悬停流光：与社交胶囊同款从左侧扫过 */}
      <span aria-hidden className="pill-sheen" />
    </>
  )

  return (
    <div data-view="contact" ref={viewRef} className="relative h-full overflow-hidden bg-[#04080e]">
      <h1 className="sr-only">{t.kicker}</h1>
      <ContactBackdrop />
      {/* 彩色水墨 CSS 底（Canvas 就绪前的兜底层，同时在视觉上是底层色调；Canvas 会按同色盘烘焙水墨态） */}
      <div aria-hidden className="contact-wash pointer-events-none absolute inset-0" />
      <div aria-hidden className="contact-tint pointer-events-none absolute inset-0" />
      {/* 全屏水膜：底层 Canvas（z-1，水墨折射 + 轨迹软笔触整块显彩色原图）+ 顶层光泽 Canvas（z-35） */}
      <WaterMembrane origin="50% 46%" />
      <BackdropFX />
      {/* 水墨晕染 + 宣纸肌理（轻量，去掉灰蒙与网格感） */}
      <div aria-hidden className="contact-ink pointer-events-none absolute inset-0 z-[2]" />
      <div aria-hidden className="contact-paper pointer-events-none absolute inset-0 z-[2]" />

      {/* 阴影先全去：只允许底部文字区极轻可读性渐暗，四周不做暗角压黑 */}
      <div aria-hidden className="contact-scrim pointer-events-none absolute inset-0 z-[2]" />

      {/* 适量柔光星尘（克制，不抢水膜） */}
      <div aria-hidden className="contact-dust pointer-events-none absolute inset-0 z-[2]">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>

      {/* 环境光：两团极淡的青色/琥珀光晕，缓慢漂移，只服务氛围 */}
      <div aria-hidden className="contact-glow-layer pointer-events-none absolute inset-0 z-[2] overflow-hidden">
        <div className="contact-glow contact-glow-a" />
        <div className="contact-glow contact-glow-b" />
      </div>

      {/* 对照录屏 62–65s：底部一层极淡粉紫青极光，只做氛围，不压签名 */}
      <div aria-hidden className="contact-aurora z-[2]">
        <img src={ASSETS.aurora} alt="" draggable={false} loading="lazy" decoding="async" className="h-full w-full select-none object-cover" />
      </div>

      <div data-view-scroll ref={scrollRef} className="relative z-[3] h-full overflow-y-auto overflow-x-hidden overscroll-contain">
      <div className="relative flex min-h-full flex-col items-center justify-center px-6 pb-24 pt-24 md:justify-end md:pb-[5.5rem] md:pl-[9rem] md:pr-8 md:pt-28">
        {/* 两排玻璃胶囊 */}
        <div className="contact-pills flex w-full max-w-[820px] flex-col items-center gap-3.5">
          <div className="flex flex-wrap items-center justify-center gap-4">
            {row1.map((s, i) => (
              <SocialPill
                key={s.key}
                item={s}
                pulse={i}
                onQr={s.qr ? () => setQr((cur) => (cur === s.qr ? null : (s.qr as QrKind))) : undefined}
                qrOpen={Boolean(s.qr && qr === s.qr)}
                qrSlot={s.qr ? <QrCard kind={s.qr as QrKind} /> : null}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {row2.map((s, i) => (
              <SocialPill
                key={s.key}
                item={s}
                pulse={i + 4}
                onQr={s.qr ? () => setQr((cur) => (cur === s.qr ? null : (s.qr as QrKind))) : undefined}
                qrOpen={Boolean(s.qr && qr === s.qr)}
                qrSlot={s.qr ? <QrCard kind={s.qr as QrKind} /> : null}
              />
            ))}
          </div>
        </div>

        {/* Get in touch：与上方社交胶囊同一套玻璃胶囊效果（.pill/.pill-lg/.pill-halo/.pill-sheen：
            半透明灰玻璃、悬停 conic 彩光随光标转动、白边高亮、上浮/按压、微光扫过；无 backdrop-filter）。
            EMAIL 已配置真实邮箱时渲染 mailto 链接；未配置前保持占位提示、不跳转不编地址 */}
        {mailtoHref ? (
          <a href={mailtoHref} title={t.cta} className={ctaClass} onPointerMove={onCtaMove}>
            {ctaInner}
          </a>
        ) : (
          <button
            type="button"
            aria-disabled="true"
            aria-label={`${t.cta} · ${emailPendingLabel}`}
            data-placeholder="true"
            title={emailPendingLabel}
            className={ctaClass}
            onClick={(e) => e.preventDefault()}
            onPointerMove={onCtaMove}
          >
            {ctaInner}
          </button>
        )}

        {/* 手写签名 + 手绘下划线 */}
        <div
          ref={sigRef}
          className="contact-sig relative mt-6 select-none"
          onPointerMove={onSigMove}
          onPointerLeave={onSigLeave}
          onPointerCancel={onSigLeave}
        >
          {/* 名字附近的可感应热区（含名字下方一小段），只用于局部光圈/逐字镭射定位 */}
          <span aria-hidden className="absolute -inset-x-10 -bottom-7 -top-4" />
          {/* 名字保持干净（不做整块亮）；外层 .sig-ch 随水波极微动，内层 .sig-char 只在指针附近露边缘镭射（不放大字形） */}
          <span className="signature block text-center text-[4rem] leading-[1.05] text-white md:text-[5rem]" aria-label={t.signature}>
            {Array.from(t.signature).map((ch, i) => (
              <span key={i} className="sig-ch" data-water-target="sig" aria-hidden>
                <span className="sig-char" data-ch={ch}>
                  {ch}
                </span>
              </span>
            ))}
          </span>
          <svg
            aria-hidden
            viewBox="0 0 340 28"
            className="signature-line mx-auto -mt-1 h-[20px] w-[90%] text-white/80"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M4 15c40-8 84-10 126-7 27 2 46 4 68 2 22-2 38-5 58-3 12 1 20 3 26 4" />
            <path d="M132 23c34-3 74-4 108-2" strokeWidth="1" opacity="0.5" />
          </svg>
          </div>

        <p className="contact-copy mt-8 font-mono text-[11px] tracking-[0.12em] text-white/[0.52] [text-shadow:0_1px_10px_rgba(0,0,0,0.72)] md:text-[12px]">
          <span className="scatter" data-text={t.copyright}>{t.copyright}</span>
        </p>
      </div>
      </div>

      {/* 指针局部光晕：跟随指针的径向渐变光斑（挂在根层，不参与滚动高度；签名之上、顶水膜 z-35 之下） */}
      <div ref={sigGlowRef} aria-hidden className="sig-spot pointer-events-none absolute left-0 top-0 z-[4] h-[300px] w-[300px]" />

      </div>
  )
}