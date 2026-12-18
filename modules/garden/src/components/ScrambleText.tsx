import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * ScrambleText —— 对照原站 Works 副标题的「打字 + 乱码落字」效果（纯 DOM，无依赖）。
 *
 * 行为：
 * 1. 入场：从左到右逐字出现——先冒出一个乱码点（.:），60ms 左右切换一次，
 *    约 260ms 后落成真字；未轮到的字符占位不可见 → 像光标一路打过去。
 * 2. 光标划过：鼠标在文字上移动，半径内的字符重新被打乱，离开后逐字落回真字
 *    （节流 45ms；字符位置缓存，pointerenter / resize 时重测）。
 * 3. 静止后 rAF 自停：没有等待显现 / 乱码中的字符时不再请求下一帧。
 *
 * DOM：每个字符一个 span（宽度就是真字宽度，不会因为乱码抖动换行）；
 * 乱码字形通过 `data-j` + CSS `::before{content:attr(data-j)}` 显示，不改文本节点。
 */
const JUNK = [':', ':', ':', ':', '.', '·']

/** 入场：逐字出现间隔（ms） */
const STEP_MS = 19
/** 入场：每个字符从乱码落成真字的时间（ms）—— 区间，逐字随机，落字不是整齐的一波 */
const SCRAMBLE_MIN = 230
const SCRAMBLE_RANGE = 150
/** 乱码字形切换间隔（ms）：逐字 44–86ms 随机跳动 */
const SWAP_MIN = 44
const SWAP_RANGE = 42
/** 光标划过时，字符重打的滞留（ms 基准） */
const TOUCH_BASE = 70
const TOUCH_SPAN = 240
/** pointermove 节流（ms） */
const MOVE_THROTTLE = 45

export default function ScrambleText({
  text,
  className = '',
  startDelay = 180,
  radius = 96,
  replayKey,
}: {
  text: string
  className?: string
  startDelay?: number
  radius?: number
  replayKey?: string | number
}) {
  const chars = Array.from(text)
  const count = chars.length
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const spansRef = useRef<(HTMLSpanElement | null)[]>([])

  /** 0 = 未出现, 1 = 乱码中, 2 = 已落成真字 */
  const stateRef = useRef<Uint8Array>(new Uint8Array(count))
  const showAtRef = useRef<Float64Array>(new Float64Array(count))
  const revealAtRef = useRef<Float64Array>(new Float64Array(count))
  const glyphAtRef = useRef<Float64Array>(new Float64Array(count))
  /** 每个字符自己的乱码跳跃节奏（ms），让乱码像电信号一样不均匀地闪 */
  const swapRef = useRef<Float64Array>(new Float64Array(count))
  const rafRef = useRef<number | null>(null)
  const lastMoveRef = useRef(0)
  const centersRef = useRef<{ x: number; y: number }[]>([])
  const centersDirtyRef = useRef(true)

  const reduced = () =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const tick = useCallback(() => {
    rafRef.current = null
    const now = performance.now()
    let pending = false
    for (let i = 0; i < count; i++) {
      if (chars[i] === ' ') continue
      const el = spansRef.current[i]
      if (!el) continue
      const s = stateRef.current[i]
      if (s === 0) {
        pending = true
        if (now >= showAtRef.current[i]) {
          stateRef.current[i] = 1
          el.className = 'sc-ch is-junk'
          glyphAtRef.current[i] = now
          el.dataset.j = JUNK[(Math.random() * JUNK.length) | 0]
        }
      } else if (s === 1) {
        if (now >= revealAtRef.current[i]) {
          stateRef.current[i] = 2
          // 落字：轻微上浮 + 残光淡入（CSS sc-settle），不是硬切
          el.className = 'sc-ch is-settle'
        } else {
          pending = true
          if (now - glyphAtRef.current[i] >= swapRef.current[i]) {
            glyphAtRef.current[i] = now
            el.dataset.j = JUNK[(Math.random() * JUNK.length) | 0]
            swapRef.current[i] = SWAP_MIN + Math.random() * SWAP_RANGE
          }
        }
      }
    }
    if (pending) rafRef.current = window.requestAnimationFrame(tick)
  }, [chars, count])

  const kick = useCallback(() => {
    if (rafRef.current !== null) return
    rafRef.current = window.requestAnimationFrame(tick)
  }, [tick])

  /** 从头打一遍：全部先隐藏，再按顺序排显现时间 */
  const play = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (reduced()) {
      for (let i = 0; i < count; i++) {
        const el = spansRef.current[i]
        if (!el) continue
        stateRef.current[i] = 2
        el.className = 'sc-ch'
      }
      return
    }
    const now = performance.now()
    for (let i = 0; i < count; i++) {
      const el = spansRef.current[i]
      if (!el) continue
      if (chars[i] === ' ') {
        stateRef.current[i] = 2
        continue
      }
      stateRef.current[i] = 0
      showAtRef.current[i] = now + startDelay + i * STEP_MS
      revealAtRef.current[i] = showAtRef.current[i] + SCRAMBLE_MIN + Math.random() * SCRAMBLE_RANGE
      swapRef.current[i] = SWAP_MIN + Math.random() * SWAP_RANGE
      el.className = 'sc-ch is-hidden'
    }
    kick()
  }, [chars, count, kick, startDelay])

  // 初次挂载 + replayKey 变化：重播
  useLayoutEffect(() => {
    play()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey])

  useEffect(() => {
    const onResize = () => {
      centersDirtyRef.current = true
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  /** 缓存每个字符在视口里的中心点（pointerenter / resize 后重测） */
  const measureCenters = () => {
    const next: { x: number; y: number }[] = []
    for (let i = 0; i < count; i++) {
      const el = spansRef.current[i]
      if (!el) {
        next.push({ x: -1e5, y: -1e5 })
        continue
      }
      const r = el.getBoundingClientRect()
      next.push({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
    }
    centersRef.current = next
    centersDirtyRef.current = false
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (reduced()) return
    const now = performance.now()
    if (now - lastMoveRef.current < MOVE_THROTTLE) return
    lastMoveRef.current = now
    if (centersDirtyRef.current || centersRef.current.length !== count) measureCenters()
    const mx = e.clientX
    const my = e.clientY
    let touched = false
    for (let i = 0; i < count; i++) {
      if (chars[i] === ' ') continue
      const el = spansRef.current[i]
      if (!el) continue
      // 还没入场的先不打乱，让它按原节奏打出来
      if (stateRef.current[i] === 0) continue
      const c = centersRef.current[i]
      const dx = mx - c.x
      const dy = my - c.y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d >= radius) continue
      showAtRef.current[i] = now
      revealAtRef.current[i] = now + TOUCH_BASE + (d / radius) * TOUCH_SPAN
      glyphAtRef.current[i] = 0
      swapRef.current[i] = SWAP_MIN + Math.random() * SWAP_RANGE
      if (stateRef.current[i] === 2) {
        stateRef.current[i] = 1
        el.className = 'sc-ch is-junk'
        el.dataset.j = JUNK[(Math.random() * JUNK.length) | 0]
      }
      touched = true
    }
    if (touched) kick()
  }

  // 持续慢显：首轮显现完成后，每隔一段随机间隔有一小缕字符重新被打乱再落回真字
  //（像电流/扫描沿文字缓慢流过）；鼠标划过重打照旧，两者互不冲突。
  useEffect(() => {
    if (reduced()) return
    let alive = true
    let timer = 0
    let cursor = 0
    const step = () => {
      const delay = 780 + Math.random() * 520
      timer = window.setTimeout(() => {
        if (!alive) return
        if (!document.hidden) {
          const now = performance.now()
          let i = cursor % Math.max(1, count)
          let tries = 0
          while (tries < count && (chars[i] === ' ' || stateRef.current[i] !== 2)) {
            i = (i + 1) % count
            tries += 1
          }
          if (tries < count) {
            const streak = Math.random() < 0.45 ? 2 : 1
            for (let k = 0; k < streak; k++) {
              const j = (i + k) % count
              if (chars[j] === ' ' || stateRef.current[j] !== 2) continue
              const ej = spansRef.current[j]
              if (!ej) continue
              stateRef.current[j] = 1
              revealAtRef.current[j] = now + 120 + k * 75 + Math.random() * 90
              glyphAtRef.current[j] = 0
              swapRef.current[j] = 52 + Math.random() * 30
              ej.className = 'sc-ch is-junk'
              ej.dataset.j = JUNK[(Math.random() * JUNK.length) | 0]
            }
            cursor = i + streak
            kick()
          }
        }
        step()
      }, delay)
    }
    step()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [chars, count, kick])

  // 按「词」分组：每个词内部字符禁止折行（inline-block 词块），空格处才允许换行 →
  // 小屏上不会把单词拦腰截断（之前逐字 inline-block 会出现 "sid / e" 这种断词）
  const nodes: ReactNode[] = []
  let word: number[] = []
  const flush = (key: number) => {
    if (word.length === 0) return
    const idx = word
    word = []
    nodes.push(
      <span key={`w-${key}`} className="inline-block whitespace-nowrap">
        {idx.map((i) => (
          <span
            key={i}
            ref={(el) => {
              spansRef.current[i] = el
            }}
            className="sc-ch"
            data-j=":"
          >
            {chars[i]}
          </span>
        ))}
      </span>,
    )
  }
  chars.forEach((ch, i) => {
    if (ch === ' ') {
      flush(i)
      nodes.push(
        <span key={`s-${i}`} className="sc-ch">
          {'\u00A0'}
        </span>,
      )
    } else {
      word.push(i)
    }
  })
  flush(count)

  return (
    <p className={className}>
      <span className="sr-only">{text}</span>
      <span
        ref={wrapRef}
        aria-hidden
        onPointerMove={onPointerMove}
        onPointerEnter={() => {
          centersDirtyRef.current = true
        }}
        className="inline"
      >
        {nodes}
      </span>
    </p>
  )
}