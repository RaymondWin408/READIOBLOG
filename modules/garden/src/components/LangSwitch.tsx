import { useEffect, useRef, useState } from 'react'
import { useLang, type Lang } from '../i18n/store'
import { UI } from '../data/ui'
import { LanguagesIcon } from './icons'

/**
 * 全局语言切换。
 *
 * 打开方式有两种，状态要分开：
 * - hover：鼠标移进来临时展开，移出后延迟 180ms 收起（给"从图标移到浮窗"留缓冲）；
 * - click：**锁定打开**。锁定后滚轮、视图切换、鼠标移出都不关，只有
 *   点外部 / Esc / 选中一项 才关 —— 之前的问题是 hover 和 click 共用一个 open 状态，
 *   鼠标一抖或页面一滚就没了。
 *
 * 浮窗不用 backdrop-filter（全屏 WebGL 下会把 fixed 浮层裁掉，见 EXTENDING 7）。
 */
export default function LangSwitch() {
  const lang = useLang((s) => s.lang)
  const setLang = useLang((s) => s.setLang)
  const [hovered, setHovered] = useState(false)
  const [locked, setLocked] = useState(false)
  const open = hovered || locked
  const boxRef = useRef<HTMLDivElement | null>(null)
  const closeTimer = useRef<number | null>(null)

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  }, [lang])

  // 点外部 / Esc 才收起（锁定态和 hover 态都收）
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setLocked(false)
        setHovered(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLocked(false)
        setHovered(false)
      }
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const scheduleClose = () => {
    if (locked) return
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setHovered(false), 180)
  }
  const cancelClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = null
  }

  const options: Lang[] = ['en', 'zh']

  return (
    <div
      ref={boxRef}
      data-no-water
      className="fixed right-6 top-6 z-50"
      onMouseEnter={() => {
        cancelClose()
        setHovered(true)
      }}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        aria-label={UI[lang].langButton}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setLocked((v) => !v)}
        className="p-1 text-white transition-opacity duration-200"
        style={{ opacity: open ? 1 : 0.25 }}
      >
        <LanguagesIcon className="h-[18px] w-[18px]" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={UI[lang].langButton}
          className="lang-menu absolute right-0 mt-1 w-28 rounded-xl border border-white/10 bg-[#0a1622]/90 p-1 shadow-inner"
        >
          {options.map((l) => {
            const active = l === lang
            return (
              <button
                key={l}
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setLang(l)
                  setLocked(false)
                  setHovered(false)
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] transition-colors ${
                  active ? 'bg-white/10 text-white' : 'text-white/[0.55] hover:bg-white/5 hover:text-white/[0.85]'
                }`}
              >
                <span>{UI[lang].langOptions[l]}</span>
                {active && <span className="h-1 w-1 rounded-full bg-[#5ccfc6]" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}