import { useEffect, useMemo, useState } from 'react'
import { getAllSpecies, toLegacyId } from '../species/registry'
import { SPAWN_COUNT, useStore } from '../ocean/store'
import { sim } from '../ocean/sim/simulation'
import { pushRipple } from '../ocean/sim/fx'
import { getAllSites, getCurrentSiteId, setCurrentSiteId, PREVIEW_TOOLTIP } from '../sites/registry'
import type { Quality } from '../ocean/store'
import { useLang } from '../i18n/store'
import { PANEL } from '../data/ui'

interface Props {
  immersive: boolean
  onToggleImmersive: () => void
}

function Group({
  title,
  children,
  defaultOpen = true,
}: {
  title: string
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="border-t border-white/10 py-2 first:border-t-0 first:pt-0">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between py-1 text-left"
      >
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/[0.55]">{title}</span>
        <span className={`text-white/30 transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </button>
      {open && <div className="mt-2 space-y-2">{children}</div>}
    </section>
  )
}

function Btn({
  active,
  onClick,
  children,
  className = '',
}: {
  active?: boolean
  onClick: () => void
  children: React.ReactNode
  className?: string
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-md border px-2 py-1 text-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-[background-color,border-color,color,box-shadow] ${
        active
          ? 'border-glimmer/[0.55] bg-glimmer/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_14px_-4px_rgba(92,207,198,0.55)]'
          : 'border-white/[0.12] bg-white/[0.035] text-white/60 hover:border-white/[0.26] hover:bg-white/[0.075] hover:text-white'
      } ${className}`}
    >
      {children}
    </button>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-white/[0.55]">{label}</span>
      {children}
    </div>
  )
}

/**
 * 右侧控制面板。五组：Mode / Species / Environment / Site / Tools。
 * Species 列表**遍历 getAllSpecies()**，不写死五个按钮 ——
 * 新增物种注册后，这里会自动多一项（这是扩展路径的 UI 验收点）。
 */
export default function ControlPanel({ immersive, onToggleImmersive }: Props) {
  const lang = useLang((s) => s.lang)
  const t = PANEL[lang]
  const paused = useStore((s) => s.paused)
  const env = useStore((s) => s.env)
  const quality = useStore((s) => s.quality)
  const sound = useStore((s) => s.sound)
  const current = useStore((s) => s.current)
  const counts = useStore((s) => s.counts)

  // md 以上默认展开，md 以下默认收起
  const [open, setOpen] = useState(true)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)')
    const sync = () => setOpen(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const siteId = getCurrentSiteId()
  const sites = getAllSites()
  const site = sites.find((s) => s.id === siteId) ?? sites[0]

  // 场地允许的物种才出现在列表里（阶段 A 只这一件事真正生效）。
  // allowedSpecies 省略 = 不过滤，新增物种会自动出现（扩展路径的 UI 验收点）。
  const species = useMemo(
    () => getAllSpecies().filter((d) => !site?.allowedSpecies || site.allowedSpecies.includes(d.meta.id)),
    [site],
  )

  const spawn = (canonicalId: string) => {
    const legacy = toLegacyId(canonicalId)
    if (!legacy) return
    const n = SPAWN_COUNT[canonicalId] ?? 1
    const got = sim.spawn(legacy, 0, 0, n, { heading: Math.random() * Math.PI * 2 })
    if (got > 0) {
      pushRipple(0, 0, 1.4, 0.5)
      sim.touch()
    }
  }

  const pickSite = (id: string) => {
    const next = sites.find((s) => s.id === id)
    if (!next) return
    setCurrentSiteId(id)
    // 真正生效的只有光照；海床/水深不动（见 sites/types.ts 与 EXTENDING 3）
    useStore.getState().setEnv(next.lightingPreset)
  }

  const setDim = (v: number) => {
    document.documentElement.style.setProperty('--ocean-dim', v.toFixed(2))
  }

  // 动态 import 引擎：静态引入会把 three 从 Ocean chunk 拽回入口（见 EXTENDING 10）
  const photo = async () => {
    const { rigRef } = await import('../ocean/Ocean')
    const rig = rigRef.current
    if (!rig) return
    rig.captureRequested = (url) => {
      const a = document.createElement('a')
      a.href = url
      a.download = `ocean-${Date.now()}.png`
      a.click()
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        aria-label={t.openControls}
        data-no-water
        /* 移动端往下挪一档：左上角 fixed 位置留给页面标题，右上角留给全局语言切换 */
        className="pointer-events-auto fixed left-3 top-14 z-30 rounded-lg border border-white/[0.12] bg-[#08111b]/80 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_24px_-16px_rgba(0,0,0,0.9)] transition-colors hover:border-white/[0.28] md:left-6 md:top-1/2 md:-translate-y-1/2"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
          <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.3" className="text-white/60" />
        </svg>
      </button>
    )
  }

  return (
    <aside
      data-control-panel="true"
      data-no-water
      className="pointer-events-auto fixed left-0 top-0 z-30 w-[15.5rem] border-r border-white/10 text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.06),24px_0_60px_-30px_rgba(0,0,0,0.9)] md:left-6 md:top-1/2 md:-translate-y-1/2 md:rounded-2xl md:border md:border-white/[0.12]"
    >
      {/*
        ⚠️ 两条硬约束，改之前先看 EXTENDING 7：
        1) 可滚动容器不能直接放在 aside 上：本浏览器里「fixed + overflow-y:auto」这一层会被
           合成到 WebGL canvas 之下，整块面板在画面上消失（命中测试却正常，极难查）。
        2) 滚动容器也不能用 flex-1（flex-basis:0）：aside 高度是 auto 时它会被压成 0，
           内容整块不绘制。必须让它自己按 max-h 收敛，aside 不参与 flex 布局。
      */}
      <div className="panel-glass max-h-[100svh] overflow-y-auto md:max-h-[86svh] md:rounded-2xl">
        {/* 标题行 sticky：内容滚起来以后 X 仍然可点（不然小屏一滚就关不掉）。
            移动端右侧还压着全局语言按钮（fixed right-6 top-6），所以这里留 pr-16 让出位置。 */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.06] bg-[#08111b]/85 pb-2 pl-4 pr-16 pt-4 md:pr-4">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/[0.35]">{t.title}</span>
          <button
            onClick={() => setOpen(false)}
            aria-label={t.collapseControls}
            className="text-white/40 transition-colors hover:text-white"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
              <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
        </div>

        <div className="px-4 pb-4">
      <Group title={t.mode}>
        <Row label={t.immersive}>
          <Btn active={immersive} onClick={onToggleImmersive}>
            {immersive ? t.on : t.off}
          </Btn>
        </Row>
        <Row label={t.pause}>
          <Btn active={paused} onClick={() => useStore.getState().togglePause()}>
            {paused ? t.paused : t.running}
          </Btn>
        </Row>
      </Group>

      <Group title={t.species}>
        <div className="flex flex-wrap gap-1.5">
          {species.map((d) => (
            <Btn key={d.meta.id} onClick={() => spawn(d.meta.id)}>
              {t.speciesLabel[d.meta.id] ?? d.meta.name}
              {counts[d.meta.id] ? <span className="ml-1 text-white/30">{counts[d.meta.id]}</span> : null}
            </Btn>
          ))}
        </div>
        <div className="flex gap-1.5 pt-1">
          <Btn onClick={() => useStore.getState().school()}>{t.school}</Btn>
          <Btn onClick={() => useStore.getState().clear()}>{t.clearAll}</Btn>
        </div>
      </Group>

      <Group title={t.environment}>
        <div className="flex gap-1.5">
          {(['day', 'dusk', 'night'] as const).map((e) => (
            <Btn key={e} active={env === e} onClick={() => useStore.getState().setEnv(e)}>
              {t.env[e]}
            </Btn>
          ))}
        </div>
        <label className="block">
          <span className="text-[11px] text-white/[0.45]">
            {t.current} {current.toFixed(1)}
          </span>
          <input
            type="range"
            min={0.2}
            max={2}
            step={0.1}
            defaultValue={current}
            onChange={(e) => useStore.getState().setCurrent(Number(e.target.value))}
            className="panel-range mt-1 w-full"
          />
        </label>
        <label className="block">
          <span className="text-[11px] text-white/[0.45]">{t.waterDim}</span>
          <input
            type="range"
            min={0}
            max={0.9}
            step={0.05}
            defaultValue={0.15}
            onChange={(e) => setDim(Number(e.target.value))}
            className="panel-range mt-1 w-full"
            title="映射到 CSS 变量 --ocean-dim，实时生效"
          />
        </label>
      </Group>

      <Group title={t.site}>
        <div className="flex items-center gap-1.5">
          <select
            value={siteId}
            onChange={(e) => pickSite(e.target.value)}
            className="w-full rounded-md border border-white/[0.12] bg-white/[0.04] px-2 py-1 text-[11px] text-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] outline-none transition-colors hover:border-white/[0.24] focus:border-glimmer/50"
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {t.siteLabel[s.id] ?? s.name}
                {s.preview ? ` (${t.preview})` : ''}
              </option>
            ))}
          </select>
          <span className="cursor-help text-[11px] text-white/30" title={t.siteNote}>
            ⓘ
          </span>
        </div>
        <p className="text-[10px] leading-4 text-white/30">{t.siteNote}</p>
      </Group>

      <Group title={t.tools} defaultOpen={false}>
        <Row label={t.sound}>
          <Btn active={sound} onClick={() => useStore.getState().toggleSound()}>
            {sound ? t.on : t.off}
          </Btn>
        </Row>
        <Row label={t.photo}>
          <Btn onClick={photo}>PNG</Btn>
        </Row>
        <Row label={t.quality}>
          <div className="flex gap-1">
            {(['low', 'medium', 'high'] as Quality[]).map((q) => (
              <Btn key={q} active={quality === q} onClick={() => useStore.setState({ quality: q })}>
                {q[0].toUpperCase()}
              </Btn>
            ))}
          </div>
        </Row>
      </Group>
        </div>
      </div>
    </aside>
  )
}

