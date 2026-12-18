import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion'
import { useView, SWITCH_MS } from '../store/view'

/**
 * 视图切换的过渡层。
 *
 * 演进：
 * - 第一版 `mode="wait"`：旧视图退完（0.38s）新视图才进，中间有一段"只剩背景"的空拍 →
 *   用户反馈"卡、怪"。
 * - 第二版纯重叠 0.5s：没有空拍了，但两屏都停在 50% 透明度，文字叠文字。
 * - 第三版（本轮）：**位移交给 framer、透明度交给 CSS**。
 *   旧屏 0.2s 快速淡出（位移仍走 0.5s），新屏延迟 0.1s 再淡入（0.36s），
 *   两屏真正"同时可读"的窗口压到 ~60ms，且不会出现空帧。
 *
 * 为什么透明度不用 framer：实测 framer 在入场动画收尾那一帧会把 inline opacity 回落到初始值，
 * 造成**整整一帧全屏闪黑**（CDP screencast 逐帧可见）。改成挂在 class 上的 CSS 动画
 * （`animation-fill-mode: both`）后，起始帧被 fill 住、不会回弹，也不和 framer 抢同一个属性。
 *
 * 只动 transform / opacity（GPU 合成层 + `will-change`），不触发布局。
 * `SWITCH_MS` 与滚轮冷却共用，动画时长只有一个来源。
 */
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1]

const variants: Variants = {
  enter: (d: number) => ({
    y: d > 0 ? '8%' : '-8%',
    scale: 0.995,
    transition: {
      y: { duration: SWITCH_MS / 1000, ease: EASE },
      scale: { duration: SWITCH_MS / 1000, ease: EASE },
    },
  }),
  center: {
    y: '0%',
    scale: 1,
    transition: {
      y: { duration: SWITCH_MS / 1000, ease: EASE },
      scale: { duration: SWITCH_MS / 1000, ease: EASE },
    },
  },
  exit: (d: number) => ({
    y: d > 0 ? '-5%' : '5%',
    opacity: 0,
    scale: 1.002,
    transition: {
      y: { duration: SWITCH_MS / 1000, ease: EASE },
      scale: { duration: SWITCH_MS / 1000, ease: EASE },
      // 旧屏 0.2s 就淡到几乎不可见，剩下的时间只有位移在走，视觉上是一次干净的推屏。
      opacity: { duration: 0.2, ease: 'easeOut' },
    },
  }),
}

export default function ViewTransition({ children }: { children: React.ReactNode }) {
  const active = useView((s) => s.active)
  const dir = useView((s) => s.dir)
  const reduced = Boolean(useReducedMotion())

  // 减少动态效果：只做即时切换，不跑推屏/缩放/淡出
  if (reduced) {
    return <div className="absolute inset-0 overflow-hidden">{children}</div>
  }

  return (
    <div className="absolute inset-0 overflow-hidden">
      <AnimatePresence initial={false} custom={dir}>
        <motion.div
          key={active}
          custom={dir}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          className="view-enter absolute inset-0"
          style={{ willChange: 'transform, opacity', contain: 'layout paint' }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
