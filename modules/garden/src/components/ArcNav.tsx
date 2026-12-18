import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { UI } from '../data/ui'
import { useLang } from '../i18n/store'
import { useView, type ViewKey } from '../store/view'

/** TODO: 换成真实博客域名（含 https://） */
const BLOG_URL = 'TODO'
/** TODO: 换成真实仓库地址（含 https://） */
const SOURCE_URL = 'TODO'

/**
 * 右侧圆弧目录（原站左弧的镜像）。
 *
 * 几何：整列是大半径圆的一段，圆心固定在**目录左侧** `R` 处；
 * 视口右侧中段（50%）是唯一锚点，激活项恒好停在锚点上，其余项由角度差决定：
 *
 *   θ = (i - activeIndex) * STEP
 *   x = -R * (1 - cos θ) * X_GAIN     // 越远越往左收，形成弧（镜像）
 *   y =  R * sin θ                    // 沿弧的纵向位置
 *   rotate = -θ                       // 文字径向指向左侧圆心：上半逆时针、下半顺时针
 *
 * 与左侧版本严格镜像：x 取反、旋转取反、transform-origin 从 left 换成 right。
 * 因此「上下项角度镜像对称、文字指向同一圆心、整列 spring 沿弧滑动」这些性质都保留。
 *
 * 纵深感：非激活项按格距逐项降透明度（1 → .86 → .72 → .58 → .46 → .36）、
 * 轻微缩小、文字投影同步减弱；相邻两级之间是连续插值，不是三档跳变。
 *
 * 曲率参数（1440×900 定标）：R=620、STEP=0.07rad（相邻纵距 ≈43px）、X_GAIN=1.6。
 */
const R = 404
const STEP = 0.088
const X_GAIN = 1
/** 水平让位上限（px） */
const X_MAX = 60
/** 径向角上限（deg） */
const ROT_MAX = 22
const MAX_SLOT = 5.5

interface Item {
  key: ViewKey | 'blog' | 'source'
  href?: string
}

/** 按格距连续插值：普通视图 0 格 = 1，5 格 = 0.42；亮背景视图（Home/Contact）提高下限，保证白字可读 */
function depth(ad: number, bright = false) {
  if (bright) {
    const o = ad === 0 ? 1 : Math.max(0.72, 1 - ad * 0.06)
    const s = ad === 0 ? 1 : Math.max(0.97, 1 - ad * 0.006)
    return { o, s }
  }
  const o = ad === 0 ? 1 : Math.max(0.42, 1 - ad * 0.118)
  const s = ad === 0 ? 1 : Math.max(0.94, 1 - ad * 0.012)
  return { o, s }
}

function slot(i: number, activeIndex: number, bright = false) {
  const d = i - activeIndex
  const theta = d * STEP
  const ad = Math.abs(d)
  const y = R * Math.sin(theta) - 10 // -10 = 行盒一半，文字基线落在锚点线
  // 圆盘在右：锚点是圆最左端，越远离锚点越朝圆心一侧（右）收，位置严格按圆弧 x = -R(1-cosθ) 的镜像
  const x = R * (1 - Math.cos(theta)) * X_GAIN
  // 文字方向径向对准圆心：切线与半径垂直 → 转角正好等于 θ，上下异号，逐项都不平行
  const rotate = Math.max(-ROT_MAX, Math.min(ROT_MAX, (-theta * 180) / Math.PI))
  const { o, s } = depth(ad, bright)
  return { x, y, rotate, opacity: o, scale: s, ad, hidden: ad > MAX_SLOT, z: 30 - ad }
}

/** 外链（Blog / Source）后缀：向右上角箭头 ↗，与文字同一行、随行盒对齐 */
function NavLabel({ label, arrow = false, small = false }: { label: string; arrow?: boolean; small?: boolean }) {
  return (
    <span className={`inline-flex items-center ${small ? 'gap-[2px]' : 'gap-[3px]'}`}>
      <span>{label}</span>
      {arrow ? (
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          className={`arc-nav-arrow ${small ? 'h-[9px] w-[9px]' : 'h-[10px] w-[10px]'} shrink-0`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3.1 8.9 8.9 3.1M4.5 3.1h4.4v4.4" />
        </svg>
      ) : null}
    </span>
  )
}

export default function ArcNav() {
  const lang = useLang((s) => s.lang)
  const nav = UI[lang].nav
  const active = useView((s) => s.active)
  const go = useView((s) => s.go)
  const [wide, setWide] = useState(true)
  const reduced = Boolean(useReducedMotion())
  const pendingLabel = lang === 'zh' ? '链接待接入' : 'link pending'

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)')
    const sync = () => setWide(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const items: Item[] = [
    { key: 'home' },
    { key: 'about' },
    { key: 'works' },
    { key: 'contact' },
    { key: 'blog', href: BLOG_URL },
    { key: 'source', href: SOURCE_URL },
  ]

  const activeIndex = Math.max(0, items.findIndex((it) => it.key === active))
  /** 亮背景视图（Home / Contact）启用可读性增强：局部渐变衬底 + 加重投影 + 更高非激活项透明度；About/Works 保持原样 */
  const brightNav = active === 'home' || active === 'contact'

  // 窄屏：顶部横条，不施加弧形
  if (!wide) {
    return (
      <nav
        data-no-water
        aria-label="Sections"
        className="pointer-events-auto fixed inset-x-0 top-0 z-20 flex gap-2.5 overflow-x-auto border-b border-white/5 bg-abyss/[0.92] py-3 pl-4 pr-[62px]"
      >
        {items.map((item) => {
          const isActive = item.key === active
          const isTodo = item.href === 'TODO'
          const isOuter = Boolean(item.href)
          const label = nav[item.key as keyof typeof nav]
          const tone = isOuter ? 'text-white/25' : isActive ? 'text-white' : 'text-white/[0.45]'
          return isOuter && !isTodo ? (
            <a
              key={item.key}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center whitespace-nowrap text-[12px] ${tone}`}
            >
              <NavLabel label={label} arrow small />
            </a>
          ) : isTodo ? (
            <button
              key={item.key}
              type="button"
              aria-disabled="true"
              data-placeholder="true"
              title={`${label} · ${pendingLabel}`}
              onClick={(e) => e.preventDefault()}
              className={`inline-flex cursor-not-allowed items-center whitespace-nowrap text-[12px] ${tone}`}
            >
              <NavLabel label={label} arrow small />
            </button>
          ) : (
            <button
              key={item.key}
              onClick={() => go(item.key as ViewKey)}
              aria-current={isActive ? 'true' : undefined}
              className={`inline-flex items-center whitespace-nowrap text-[12px] ${tone}`}
            >
              {label}
            </button>
          )
        })}
      </nav>
    )
  }

  return (
    <nav
      data-no-water
      data-tone={brightNav ? 'bright' : 'normal'}
      aria-label="Sections"
      className="arc-nav pointer-events-none fixed right-0 top-1/2 z-20 hidden h-0 w-[220px] -translate-y-1/2 md:block"
    >
      {/* 亮背景视图的局部渐变衬底：只在右侧目录背后铺一层羽化暗晕，不做大框/毛玻璃，不挡背景主体 */}
      <span aria-hidden className="arc-nav-scrim" />

      {items.map((item, i) => {
        const s = slot(i, activeIndex, brightNav)
        const isActive = item.key === active
        const isTodo = item.href === 'TODO'
        const isOuter = Boolean(item.href)
        const label = nav[item.key as keyof typeof nav]
        const tone = isOuter
          ? isTodo
            ? brightNav
              ? 'cursor-not-allowed text-white/[0.86] hover:text-white'
              : 'cursor-not-allowed text-white/[0.5] hover:text-white/[0.64]'
            : brightNav
              ? 'text-white hover:text-white'
              : 'text-white/[0.82] hover:text-white'
          : isActive
            ? 'text-white'
            : 'text-white hover:text-white'

        const motionProps = {
          initial: false as const,
          animate: {
            x: s.x,
            y: s.y,
            rotate: s.rotate,
            opacity: s.hidden ? 0 : s.opacity,
            scale: s.scale,
          },
          transition: reduced ? { duration: 0 } : { type: 'spring' as const, stiffness: 300, damping: 34, mass: 0.6 },
          style: {
            zIndex: s.z,
            pointerEvents: s.hidden ? ('none' as const) : ('auto' as const),
            transformOrigin: 'right center',
          },
          className: `arc-nav-item absolute right-[68px] top-0 whitespace-nowrap text-right text-[16px] italic leading-5 tracking-[0.02em] transition-colors duration-300 ${tone} ${
            isActive ? 'font-bold tracking-[0.03em]' : 'font-medium'
          }`,
        }

        if (isOuter && !isTodo) {
          return (
            <motion.a
              key={item.key}
              {...motionProps}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              title={item.href}
              whileHover={reduced ? undefined : { x: s.x - 3 }}
            >
              <NavLabel label={label} arrow />
            </motion.a>
          )
        }
        if (isTodo) {
          return (
            <motion.button
              key={item.key}
              {...motionProps}
              type="button"
              aria-disabled="true"
              data-placeholder="true"
              title={`${label} · ${pendingLabel}`}
              onClick={(e) => e.preventDefault()}
            >
              <NavLabel label={label} arrow />
            </motion.button>
          )
        }
        return (
          <motion.button
            key={item.key}
            {...motionProps}
            type="button"
            onClick={() => go(item.key as ViewKey)}
            aria-current={isActive ? 'true' : undefined}
            whileHover={reduced ? undefined : { x: s.x - 3 }}
          >
            {label}
          </motion.button>
        )
      })}
    </nav>
  )
}











