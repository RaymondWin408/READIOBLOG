import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { motion } from 'framer-motion'

/**
 * 测量感标题（逐字母）。
 *
 * 对照原站 About 关键帧（19.5s / 22s）：
 * - 进场时一枚测量游标一个字母一个字母跳过去，**被量的那个字母本身变成空心描边**；
 * - 测量框是四条边都有刻度的尺寸框（不是一个大外框）：上下两条横向尺寸线、
 *   左右两条纵向尺寸线、四角 L 形角标、四角向外的虚线延长线，上方浮 `宽 × 高` 标签；
 * - 鼠标移到某个字母上，游标**弹**到那一个字母（spring，不硬切），该字母变空心；
 * - 不 hover 时进入慢循环：游标每 2.4s 滑到下一个字母，一直转，不停在第一帧；
 * - 进场：字母先错位再衰减归位（CSS 动画），归位后完整不透明。
 *
 * 性能：只有一个绝对定位的测量框在动（transform + 宽高），字母本身只切一个 class。
 */
export default function MeasuredTitle({
  children,
  as: Tag = 'h1',
  className = '',
  replayKey,
  autoPlay = true,
  /** 被量的字母显示为空心描边（About 用；Home 保持实心） */
  hollow = false,
  /** 进场扫完后继续慢循环（About 用） */
  loop = false,
  /** 循环节奏：每个字母停留多久（ms）——Works 用稍快的节奏，About 保持默认 2400 */
  loopMs = 2400,
  /** 四角用实心小方块锚点（Figma 选框手感；Works 用，默认仍是 L 形角标） */
  anchors = false,
  /** 左上角尺寸标签加一根标注引线 + 端点（Works 用） */
  leader = false,
  /** 入场播完后鼠标划过是否还能唤出测量框（Works 设 false：播完即全部隐藏） */
  hoverReveal = true,
  /** 进场延迟（ms）：About 视图有 500ms 淡入，等淡入结束再开始量 */
  startDelay = 40,
  /** 变节奏（Works 用）：入场扫过/idle 循环都按长短不一的节拍走，hover 弹跳更利落；About/Home 不传保持匀速 */
  rhythm = false,
}: {
  children: string
  as?: 'h1' | 'h2'
  className?: string
  replayKey?: string | number
  autoPlay?: boolean
  hollow?: boolean
  loop?: boolean
  loopMs?: number
  anchors?: boolean
  leader?: boolean
  hoverReveal?: boolean
  startDelay?: number
  rhythm?: boolean
}) {
  const letters = Array.from(children)
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const letterRefs = useRef<(HTMLSpanElement | null)[]>([])
  const [boxes, setBoxes] = useState<{ x: number; y: number; w: number; h: number }[]>([])
  const [hover, setHover] = useState<number | null>(null)
  const [sweep, setSweep] = useState<number | null>(null)
  const [idle, setIdle] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'intro' | 'done'>('idle')
  const [scramble, setScramble] = useState(0)
  const [gone, setGone] = useState(false)

  /** 每个字母一组固定的伪随机错位量，避免每次 render 抖动 */
  const jitter = (i: number, salt: number) => {
    const n = Math.sin((i + 1) * 12.9898 + (scramble + 1) * 78.233 + salt) * 43758.5453
    return n - Math.floor(n)
  }

  // 量每个字母（位置 + cap 高度），行盒的上下留白不算进去
  const measure = useCallback(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const base = wrap.getBoundingClientRect()
    const ctx = document.createElement('canvas').getContext('2d')
    const next = letterRefs.current.slice(0, letters.length).map((el) => {
      if (!el) return { x: 0, y: 0, w: 0, h: 0 }
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      let h = r.height
      if (ctx) {
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
        const m = ctx.measureText(el.textContent ?? '')
        const asc = m.actualBoundingBoxAscent || Number.parseFloat(cs.fontSize) * 0.72
        const desc = m.actualBoundingBoxDescent || 0
        const fontAsc = m.fontBoundingBoxAscent || Number.parseFloat(cs.fontSize) * 0.8
        const fontDesc = m.fontBoundingBoxDescent || Number.parseFloat(cs.fontSize) * 0.2
        const baseline = (r.height - (fontAsc + fontDesc)) / 2 + fontAsc
        h = asc + desc
        return { x: r.left - base.left, y: baseline - asc, w: r.width, h }
      }
      return { x: r.left - base.left, y: 0, w: r.width, h }
    })
    setBoxes(next)
  }, [letters.length])

  useLayoutEffect(() => {
    measure()
    const wrap = wrapRef.current
    if (!wrap) return
    const ro = new ResizeObserver(measure)
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [measure, children])

  // 进场扫一遍：每字母 110ms
  const play = useCallback(() => {
    // 预热副本（inert）不跑测字动画，避免隐形副本常驻定时器/重渲染
    if (wrapRef.current?.closest('[inert]')) return
    setGone(false)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('done')
      setSweep(null)
      return
    }
    setPhase('intro')
    setScramble((s) => s + 1)
    setSweep(0)
    if (rhythm) {
      // 变节奏扫掠（对照原站视频）：首字母多停一拍看清框选，中间快慢交替，
      // 末尾字母短暂停留后交回 idle 循环 —— 不是每格固定 110ms 的匀速滑步
      const DWELL = [300, 128, 168, 116, 190, 132, 112]
      let alive = true
      const timers: number[] = []
      let i = 0
      const step = () => {
        const dwell = DWELL[i % DWELL.length]
        timers.push(
          window.setTimeout(() => {
            if (!alive) return
            i += 1
            if (i >= letters.length) {
              timers.push(
                window.setTimeout(() => {
                  if (!alive) return
                  setSweep(null)
                  setPhase('done')
                  setIdle(0)
                  if (!loop) setGone(true)
                }, 280),
              )
              return
            }
            setSweep(i)
            step()
          }, dwell),
        )
      }
      step()
      return () => {
        alive = false
        timers.forEach((t) => window.clearTimeout(t))
      }
    }
    let i = 0
    const tick = window.setInterval(() => {
      i += 1
      if (i >= letters.length) {
        window.clearInterval(tick)
        window.setTimeout(() => {
          setSweep(null)
          setPhase('done')
          setIdle(0)
          if (!loop) setGone(true)
        }, 240)
        return
      }
      setSweep(i)
    }, 110)
    return () => window.clearInterval(tick)
  }, [letters.length, loop, rhythm])

  useEffect(() => {
    if (!autoPlay) return
    const t = window.setTimeout(play, startDelay)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const lastKey = useRef(replayKey)
  useEffect(() => {
    if (replayKey === undefined || replayKey === lastKey.current) return
    lastKey.current = replayKey
    play()
  }, [replayKey, play])

  // 慢循环：进场扫完之后一直沿字母走；hover 时暂停，移开继续
  useEffect(() => {
    if (!loop || phase !== 'done' || hover !== null) return
    if (wrapRef.current?.closest('[inert]')) return
    // reduced-motion 下停掉常驻 idle 游标循环，只保留 hover 时的静态测量
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!rhythm) {
      const tick = window.setInterval(() => setIdle((n) => (n + 1) % letters.length), loopMs)
      return () => window.clearInterval(tick)
    }
    // 变节奏 idle（Works）：不套固定周期的死板节拍 —— 每次停留时长由确定性的伪随机数在
    // 「慢看—快掠—长停」之间摆动，偶尔跳测下一个或回头量相邻字母，像真在设计稿里逐字校对；
    // hover 仍即时接管，移开后从当前位置继续循环。
    const hash01 = (k: number) => {
      const v = Math.sin(k * 127.1 + letters.length * 17.3 + 311.7) * 43758.5453
      return v - Math.floor(v)
    }
    let alive = true
    let timer = 0
    let step = 0
    const next = () => {
      const s = step
      step += 1
      const r = hash01(s)
      const r2 = hash01(s * 3.7 + 9.1)
      let k = 0.58 + r * 0.72
      if (s % 5 === 3) k = 0.42 + r * 0.12
      else if (s % 7 === 5) k = 1.25 + r2 * 0.2
      timer = window.setTimeout(() => {
        if (!alive) return
        let delta = 1
        if (s > 2 && s % 6 === 4) delta = 2
        else if (s > 3 && s % 8 === 6) delta = -1
        setIdle((n) => (n + delta + letters.length * 2) % letters.length)
        next()
      }, loopMs * k)
    }
    next()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [loop, loopMs, phase, hover, letters.length, rhythm])

  const shown = hover ?? (phase === 'intro' ? sweep : phase === 'done' && loop ? idle : null)
  const active = shown !== null && boxes[shown] ? boxes[shown] : null
  const visible = active !== null && !(gone && hover === null)
  const pad = 5

  const boxW = active ? active.w + pad * 2 : 0
  const boxH = active ? active.h + pad * 2 : 0

  return (
    <Tag className={className}>
      <span ref={wrapRef} className="relative inline-block" onMouseLeave={() => setHover(null)}>
        {letters.map((ch, i) => (
          <span
            key={`${ch}-${i}`}
            ref={(el) => {
              letterRefs.current[i] = el
            }}
            onMouseEnter={() => {
              if (hoverReveal) setHover(i)
            }}
            className="inline-block cursor-default"
          >
            <span
              key={`${scramble}-${i}`}
              className={`title-scramble ${hollow && shown === i ? 'letter-hollow' : ''}`}
              style={
                {
                  '--i': i,
                  '--sx': `${((jitter(i, 1) - 0.5) * 56).toFixed(2)}px`,
                  '--sy': `${((jitter(i, 2) - 0.5) * 38).toFixed(2)}px`,
                  '--sr': `${((jitter(i, 3) - 0.5) * 14).toFixed(2)}deg`,
                } as CSSProperties
              }
            >
              {ch === ' ' ? '\u00A0' : ch}
            </span>
          </span>
        ))}

        {/*
          测量框：四边尺寸线 + 四角 L 角标 + 四角虚线延长线。
          spring 让它「弹」到目标字母；宽度/高度只在这一枚绝对定位节点上变化。
        */}
        <motion.span
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.65))]"
          initial={false}
          animate={{
            x: active ? active.x - pad : 0,
            y: active ? active.y - pad : 0,
            opacity: visible ? 1 : 0,
            width: boxW,
            height: boxH,
          }}
          transition={
            rhythm
              ? { type: 'spring', stiffness: 520, damping: 33, mass: 0.5 }
              : { type: 'spring', stiffness: 420, damping: 34, mass: 0.55 }
          }
        >
          {/* 虚线包围框 */}
          <span className="absolute inset-0 border border-dashed border-white/[0.52]" />
          {/* 细碎噪点/网点纹理：选框不是光洁矢量线 —— 外圈点状粗边 + 框内颗粒网点（Works 用） */}
          {anchors ? (
            <>
              <span aria-hidden className="mt-frame-noise" />
              <span aria-hidden className="mt-grain" />
            </>
          ) : null}

          {/* 四角角标：默认 L 形；anchors 模式下换成 Figma 式实心小方块锚点 */}
          {anchors ? (
            <>
              <span className="mt-tick absolute -left-[3px] -top-[3px] h-[5px] w-[5px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.55)]" style={{ animationDelay: '0ms' }} />
              <span className="mt-tick absolute -right-[3px] -top-[3px] h-[5px] w-[5px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.55)]" style={{ animationDelay: '180ms' }} />
              <span className="mt-tick absolute -bottom-[3px] -left-[3px] h-[5px] w-[5px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.55)]" style={{ animationDelay: '360ms' }} />
              <span className="mt-tick absolute -bottom-[3px] -right-[3px] h-[5px] w-[5px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.55)]" style={{ animationDelay: '540ms' }} />
            </>
          ) : (
            <>
              <span className="mt-tick absolute -left-px -top-px h-[8px] w-[8px] border-l-2 border-t-2 border-white/[0.95]" style={{ animationDelay: '0ms' }} />
              <span className="mt-tick absolute -right-px -top-px h-[8px] w-[8px] border-r-2 border-t-2 border-white/[0.95]" style={{ animationDelay: '180ms' }} />
              <span className="mt-tick absolute -bottom-px -left-px h-[8px] w-[8px] border-b-2 border-l-2 border-white/[0.95]" style={{ animationDelay: '360ms' }} />
              <span className="mt-tick absolute -bottom-px -right-px h-[8px] w-[8px] border-b-2 border-r-2 border-white/[0.95]" style={{ animationDelay: '540ms' }} />
            </>
          )}

          {/* 横向尺寸线（上 / 下）+ 两端刻度 */}
          <span className="mt-dim absolute inset-x-0 -top-[9px] h-px bg-white/[0.66]" />
          <span className="absolute -left-px -top-[13px] h-[9px] w-px bg-white/[0.95]" />
          <span className="absolute -right-px -top-[13px] h-[9px] w-px bg-white/[0.95]" />
          <span className="mt-dim absolute inset-x-0 -bottom-[9px] h-px bg-white/[0.44]" style={{ animationDelay: '600ms' }} />
          <span className="absolute -left-px -bottom-[13px] h-[9px] w-px bg-white/[0.72]" />
          <span className="absolute -right-px -bottom-[13px] h-[9px] w-px bg-white/[0.72]" />

          {/* 纵向尺寸线（左 / 右）+ 两端刻度 */}
          <span className="mt-dim absolute -left-[9px] inset-y-0 w-px bg-white/[0.66]" style={{ animationDelay: '260ms' }} />
          <span className="absolute -left-[13px] -top-px h-px w-[9px] bg-white/[0.95]" />
          <span className="absolute -left-[13px] -bottom-px h-px w-[9px] bg-white/[0.95]" />
          <span className="mt-dim absolute -right-[9px] inset-y-0 w-px bg-white/[0.44]" style={{ animationDelay: '820ms' }} />
          <span className="absolute -right-[13px] -top-px h-px w-[9px] bg-white/[0.72]" />
          <span className="absolute -right-[13px] -bottom-px h-px w-[9px] bg-white/[0.72]" />

          {/* 四角向外的虚线延长线 */}
          {leader ? (
            <>
              {/* 标注引线：从框左上角连到尺寸标签，端头一枚小方块 */}
              <span aria-hidden className="absolute left-0 -top-[22px] h-[13px] w-px bg-white/[0.58]" />
              <span aria-hidden className="absolute -left-[2.5px] -top-[26px] h-[5px] w-[5px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.55)]" />
            </>
          ) : (
            <span className="absolute -top-[20px] left-0 h-[10px] w-px bg-[repeating-linear-gradient(to_bottom,rgba(255,255,255,0.34)_0_2px,transparent_2px_4px)]" />
          )}
          <span className="absolute -top-[20px] right-0 h-[10px] w-px bg-[repeating-linear-gradient(to_bottom,rgba(255,255,255,0.34)_0_2px,transparent_2px_4px)]" />
          <span className="absolute -left-[20px] top-0 h-px w-[10px] bg-[repeating-linear-gradient(to_right,rgba(255,255,255,0.34)_0_2px,transparent_2px_4px)]" />
          <span className="absolute -left-[20px] bottom-0 h-px w-[10px] bg-[repeating-linear-gradient(to_right,rgba(255,255,255,0.34)_0_2px,transparent_2px_4px)]" />

          {/* 框内扫描线：3.4s 从上往下扫一遍 */}
          <span aria-hidden className="mt-scan" style={{ ['--scan-h' as string]: `${Math.max(boxH - 1, 0)}px` }} />

          {/* 左上角测量游标点：和尺寸线同轴，慢闪 */}
          <span aria-hidden className="mt-dot" />

          {/* 尺寸标签：宽 × 高，压在左上角外面 */}
          <span
            className="absolute whitespace-nowrap font-mono text-[10px] leading-none tracking-[0.1em] text-white/[0.92]"
            style={{ top: -24, left: leader ? 9 : 0, textShadow: '0 1px 6px rgba(0,0,0,0.85)' }}
          >
            {active ? `${Math.round(active.w)} × ${Math.round(active.h)}` : ''}
          </span>
        </motion.span>
      </span>
    </Tag>
  )
}

