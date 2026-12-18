import { useEffect, useRef } from 'react'
import { sim } from '../ocean/sim/simulation'
import { getSpecies, fromLegacyId } from '../species/registry'
import { useStore } from '../ocean/store'
import { useLang } from '../i18n/store'

/**
 * Field Card。
 *
 * 数据流固定为：pickCreature → selectedId → creature.sp → fromLegacyId → getSpecies() → def.meta.cardCopy。
 * **不拿面板状态当数据源**：面板里的 tool 只是「点一下生成什么」，
 * 和「你现在选中了哪一只」是两件事。
 */
export default function FieldCard({ onClose }: { onClose: () => void }) {
  const selectedId = useStore((s) => s.selectedId)
  const lang = useLang((s) => s.lang)
  const ref = useRef<HTMLDivElement | null>(null)

  // Esc 全局有效
  useEffect(() => {
    if (selectedId === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, onClose])

  // 点空白关闭：点在卡片内忽略；点在海洋 host 上让引擎处理（它自己会清选中并生成）
  useEffect(() => {
    if (selectedId === null) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      if (ref.current && t && ref.current.contains(t)) return
      if (t && t.closest('[data-ocean-host]')) return
      onClose()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [selectedId, onClose])

  if (selectedId === null) return null

  const creature = sim.find(selectedId)
  if (!creature) return null
  const canonical = fromLegacyId(creature.sp)
  const def = canonical ? getSpecies(canonical) : null
  if (!def) return null

  const { name, en, latinName, cardCopy } = def.meta
  // 物种数据里同时有中文名与英文名：按当前语言取显示名，正文卡面文案保持原文不动
  const displayName = lang === 'zh' ? name : en

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`${displayName} field card`}
      data-field-card="true"
      className="pointer-events-auto fixed bottom-6 left-1/2 z-40 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border border-white/10 bg-[#070d16]/96 p-5 text-sm md:bottom-8 md:left-auto md:right-8 md:translate-x-0"
    >
      <button
        onClick={onClose}
        aria-label="Close"
        className="absolute right-3 top-3 text-white/40 transition-colors hover:text-white"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
          <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>

      <h3 className="pr-6 text-base font-semibold text-white">{displayName}</h3>
      <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-white/40">
        {en} · <span className="italic normal-case tracking-normal">{latinName}</span>
      </p>

      <p className="mt-4 text-[13px] leading-6 text-white/75">{cardCopy.blurb}</p>

      <dl className="mt-4 space-y-1.5 border-t border-white/10 pt-3">
        {cardCopy.facts.map((f) => (
          <div key={f.label} className="flex gap-3 text-[12px]">
            <dt className="w-12 shrink-0 text-white/40">{f.label}</dt>
            <dd className="text-white/70">{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}