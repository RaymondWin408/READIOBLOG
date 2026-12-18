import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import HomeBackdrop from '../components/HomeBackdrop'
import BackdropFX from '../components/BackdropFX'
import MeasuredTitle from '../components/MeasuredTitle'
import { SocialIcon } from '../components/SocialPill'
import QrCard from '../components/QrCard'
import { type QrKind } from '../data/assets'
import { HOME } from '../data/views'
import { SOCIALS_HOME } from '../data/socials'
import { useLang } from '../i18n/store'
import { useView } from '../store/view'

/** TODO: 换成真实外链，现在是占位（不跳转、不编地址） */
const BLOG_URL = 'TODO'
const SOURCE_URL = 'TODO'

/**
 * HOME —— 对照原站 1440 截图与录屏 0–17s：
 *
 *   裸 prompt（品红 host / 白命令 / 闪烁方块）
 *   → `>` + 大号名字（测量 + 2.2s 错位归位）
 *   → 紫竖线引言 → 7 枚玻璃品牌方块 → Blog / Source 胶囊
 *   → About / Works / Get in touch（白描边 hover）→ 底部 chevron
 *
 * 取景按新横向图（2048×1152）校准：人物落在视口右侧约 71%（脸 67–75%），
 * 内容列整列压在左半幅（起点 6vw，右边界 ≈646 @1440），与人物错开、不压脸。
 * 背景保持整幅明亮：不加全屏遮罩 / 暗角 / 右侧渐隐，只给文字自身极轻的落影。
 * 行高与间距按原站 0–15s 关键帧复原：终端 14px、标题 52px、引言 16px、
 * 图标 44px/间距 13、胶囊 40px、按钮 44px。
 */
export default function HomeView() {
  const lang = useLang((s) => s.lang)
  const t = HOME[lang]
  const go = useView((s) => s.go)
  const [qr, setQr] = useState<QrKind | null>(null)
  const reduced = Boolean(useReducedMotion())

  // 点空白 / Esc 关闭二维码；触发图标与卡片都带 data-qr-scope，点它们不算“外面”
  useEffect(() => {
    if (!qr) return
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('[data-qr-scope]')) return
      setQr(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQr(null)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [qr])

  const isTodo = (u: string) => u === 'TODO'
  // 终端文案 `user@readio:￥$ whoami` 拆成 host / 命令两段上色
  const [promptHost, promptCmd] = t.terminal.split(':￥$ ')

  return (
    <div data-view="home" data-view-scroll className="relative h-full overflow-y-auto bg-[#050a11]">
      <HomeBackdrop />
      <BackdropFX />

      {/* 文字区局部柔光衬底：只铺左半幅的 46vw、四周大幅羽化，人物一侧(≥55%)完全不碰，
          不是整屏遮罩，也不压暗人物；目的是让白字压住身后亮海报 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 z-[1] hidden md:block"
        style={{
          width: '46vw',
          background:
            'radial-gradient(74% 58% at 20% 47%, rgba(4,7,11,0.42) 0%, rgba(4,7,11,0.30) 42%, rgba(4,7,11,0.10) 68%, rgba(4,7,11,0) 84%)',
        }}
      />

      <div className="relative z-[2] flex min-h-full flex-col justify-center px-6 pb-16 pt-24 md:pl-[6vw] md:pr-[44vw] md:pb-14 md:pt-[5vh]">
        <div
          className="home-col w-full max-w-[560px] select-none"
          style={{ textShadow: '0 1px 2px rgba(0,0,0,0.95), 0 2px 14px rgba(0,0,0,0.9), 0 0 26px rgba(0,0,0,0.55)' }}
        >
          {/* 终端提示行：整行统一红色系，字号略大于引言、加字距；`:￥$` 与命令同一套红，
            `￥` 仍单独下压到与 `$` 的视觉中线 */}
          <div className="home-prompt whitespace-nowrap font-mono text-[15px] leading-none tracking-[0.06em] md:text-[18px]">
            <span className="prompt-line">
              {promptHost}:<span className="yen">￥</span>$ <span className="prompt-cmd">{promptCmd}</span>
            </span>
          </div>

          {/* 大号名字 + 闪烁下划线：> 与标题同高，光标贴在基线 */}
          <div className="mt-[22px] flex items-end">
            <span aria-hidden className="mb-[2px] mr-[9px] font-mono text-[32px] font-light leading-none text-white/[0.55] md:text-[44px]">
              &gt;
            </span>
            <MeasuredTitle
              as="h1"
              replayKey="home"
              className="home-title name-hue text-[2.9rem] font-bold leading-[0.88] tracking-[-0.035em] md:text-[3.3rem]"
            >
              READIO
            </MeasuredTitle>
            {/* 名字后的下划线当光标处理：只闪，不参与名字变色 */}
            <span aria-hidden className="name-caret mb-[7px] ml-[4px] h-[6px] w-[34px] self-end" />
          </div>

          {/* 引言：原站 16px 单行 + 紫色竖线（窄屏自动换行，不撑破 292） */}
          <div className="mt-[14px] flex gap-[11px]">
            <span aria-hidden className="quote-bar" />
            <p className="home-intro whitespace-nowrap font-mono text-[14px] leading-[1.55] md:text-[16px] max-md:max-w-[292px] max-md:whitespace-normal">
              <span aria-hidden className="mr-[1px] text-white/[0.75]">&quot;</span>
              {t.intro}
              <span aria-hidden className="ml-[1px] text-white/[0.75]">&quot;</span>
            </p>
          </div>

          {/* 玻璃品牌方块：7 枚，44px / 间距 13；QQ / 微信点开二维码 */}
          <div className="mt-[30px] flex flex-wrap items-center gap-[9px] md:gap-[13px]">
            {SOCIALS_HOME.map((s) => {
              const kind: QrKind | null = s.qr ?? null
              return (
                <SocialIcon
                  key={s.key}
                  item={s}
                  {...(kind ? { onQr: () => setQr((v) => (v === kind ? null : kind)) } : {})}
                  qrOpen={!!kind && qr === kind}
                  qrSlot={kind ? <QrCard kind={kind} /> : undefined}
                />
              )
            })}
          </div>

          {/* 外链胶囊：图标 + 标签 + ↗；TODO 态保持禁用，不挂假地址 */}
          <div className="group/tip relative mt-[14px] flex flex-wrap items-center gap-2.5 md:w-max">
            {[
              { label: t.pills.blog, href: BLOG_URL, icon: <PenGlyph /> },
              { label: t.pills.source, href: SOURCE_URL, icon: <CodeGlyph /> },
            ].map((p) => {
              const todo = isTodo(p.href)
              return (
                <span key={p.label} className="relative inline-flex">
                  <a
                    href={todo ? undefined : p.href}
                    aria-disabled={todo || undefined}
                    {...(todo ? { 'data-placeholder': 'true' } : { target: '_blank', rel: 'noopener noreferrer' })}
                    onClick={todo ? (e) => e.preventDefault() : undefined}
                    className={`home-pill pill group relative inline-flex h-[40px] items-center gap-[9px] rounded-full border bg-[linear-gradient(180deg,rgba(56,60,68,0.55),rgba(20,22,27,0.62))] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-1px_0_rgba(0,0,0,0.3)] px-[20px] font-mono text-[12px] tracking-[0.04em] transition-[transform,background-color,border-color,color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050a11] ${
                      todo
                        ? 'cursor-not-allowed border-white/[0.16] text-white/[0.56]'
                        : 'border-white/[0.22] text-white/80 hover:-translate-y-[1px] hover:border-white/40 hover:text-white hover:shadow-[0_8px_20px_-14px_rgba(255,255,255,0.6)] active:translate-y-0 active:scale-[0.985] active:duration-100'
                    }`}
                  >
                    <span aria-hidden className={`transition-colors ${todo ? 'text-white/[0.62]' : 'text-white/[0.55] group-hover:text-white/80'}`}>
                      {p.icon}
                    </span>
                    {p.label}
                    <span aria-hidden className={`text-[10px] leading-none ${todo ? 'text-white/[0.5]' : 'text-white/[0.3]'}`}>
                      {todo ? '· 链接待接入' : ''}
                    </span>
                    <span aria-hidden className={`text-[11px] leading-none transition-colors ${todo ? 'text-white/[0.28]' : 'text-white/[0.35] group-hover:text-white/60'}`}>↗</span>
                    <span aria-hidden className="pill-sheen" />
                  </a>
                </span>
              )
            })}
            {/* 行级轻提示：两枚 TODO 胶囊共用，浮在行右侧空白处，不压任何控件 */}
            <span
              aria-hidden
              className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-20 -translate-y-1/2 whitespace-nowrap rounded-[5px] border border-white/[0.14] bg-[#0a0f16]/[0.94] px-2 py-[4px] font-mono text-[9px] leading-none tracking-[0.08em] text-white/[0.66] opacity-0 shadow-[0_8px_18px_-10px_rgba(0,0,0,0.9)] transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 max-md:hidden"
            >
              链接待接入
            </span>
          </div>

          {/* 主按钮组：两枚深色实底 + 一枚白底高对比（hover 白描边环 / press 回弹） */}
          <div className="mt-[28px] flex flex-wrap items-center gap-[12px]">
            <button
              onClick={() => go('about')}
              className="btn-main group inline-flex h-[44px] items-center gap-[6px] rounded-full border border-white/10 bg-[#2b3036] px-[24px] font-sans text-[14px] font-medium text-white/[0.92] transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-[2px] hover:bg-[#343a41] hover:shadow-[0_0_0_3px_rgba(5,10,17,1),0_0_0_5px_rgba(255,255,255,0.82),0_16px_34px_-20px_rgba(255,255,255,0.55)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.75)] active:translate-y-0 active:scale-[0.975] active:duration-100"
            >
              {t.buttons.about}
              <span aria-hidden className="text-[11px] leading-none text-white/60 transition-transform duration-200 group-hover:translate-x-0.5">→</span>
            </button>
            <button
              onClick={() => go('works')}
              className="btn-main group inline-flex h-[44px] items-center gap-[6px] rounded-full border border-white/[0.08] bg-[#22272d] px-[24px] font-sans text-[14px] font-medium text-white/80 transition-[transform,background-color,color,box-shadow] duration-200 hover:-translate-y-[2px] hover:text-white hover:bg-[#2b3038] hover:shadow-[0_0_0_3px_rgba(5,10,17,1),0_0_0_5px_rgba(255,255,255,0.6),0_16px_34px_-20px_rgba(255,255,255,0.4)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.7)] active:translate-y-0 active:scale-[0.975] active:duration-100"
            >
              {t.buttons.works}
              <span aria-hidden className="text-[11px] leading-none text-white/50 transition-transform duration-200 group-hover:translate-x-0.5">→</span>
            </button>
            <button
              onClick={() => go('contact')}
              className="btn-main group inline-flex h-[44px] items-center gap-[7px] rounded-full bg-white px-[24px] font-sans text-[14px] font-medium text-[#06121a] transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-[2px] hover:bg-[#f2f5f8] hover:shadow-[0_0_0_3px_rgba(5,10,17,1),0_0_0_5px_rgba(255,255,255,0.9),0_18px_38px_-18px_rgba(255,255,255,0.6)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.8)] active:translate-y-0 active:scale-[0.975] active:duration-100"
            >
              {t.buttons.contact}
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                className="h-[16px] w-[16px] transition-transform duration-200 group-hover:-translate-y-[1px]"
                fill="currentColor"
              >
                <path d="M3.4 6h17.2a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H3.4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 3.4 6Zm.9 2.2 7.2 5.1 7.2-5.1v-1H4.3v1Z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* 底部向下箭头：只有 chevron，没有圆底（对照原站 bottom≈66px / 22px） */}
      <motion.button
        onClick={() => go('about')}
        aria-label={t.buttons.about}
        className="group absolute bottom-[62px] left-1/2 z-10 grid h-9 w-9 -translate-x-1/2 place-items-center text-white/[0.45] transition-colors hover:text-white md:bottom-[64px]"
        animate={reduced ? undefined : { y: [0, 5, 0] }}
        transition={reduced ? { duration: 0 } : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9.5 12 15.5 18 9.5" />
        </svg>
      </motion.button>
    </div>
  )
}

/** 胶囊左侧的小图标：笔尖（Blog） */
function PenGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20l1.2-4.6L16 4.6l3.4 3.4L8.6 18.8 4 20Z" />
      <path d="M14.6 6l3.4 3.4" />
    </svg>
  )
}

/** 胶囊左侧的小图标：尖括号（Source） */
function CodeGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8.5 7.5 4 12l4.5 4.5" />
      <path d="M15.5 7.5 20 12l-4.5 4.5" />
    </svg>
  )
}












