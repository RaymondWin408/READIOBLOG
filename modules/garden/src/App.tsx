import { useEffect, useRef, useState } from 'react'
import OceanBackground from './components/OceanBackground'
import ArcNav from './components/ArcNav'
import ControlPanel from './components/ControlPanel'
import FieldCard from './components/FieldCard'
import LangSwitch from './components/LangSwitch'
import ViewTransition from './components/ViewTransition'
import HomeView from './views/HomeView'
import AboutView from './views/AboutView'
import WorksView from './views/WorksView'
import ContactView from './views/ContactView'
import { useImmersiveMode } from './hooks/useImmersiveMode'
import { useViewWheel } from './hooks/useViewWheel'
import { useView } from './store/view'
import { useStore } from './ocean/store'
import { promoteOceanLayer } from './ocean/promote'
import { UI } from './data/ui'
import { ASSETS } from './data/assets'
import { useLang } from './i18n/store'

/**
 * 站点外壳：四个**独立全屏视图** + 左侧弧形目录 + 全局语言切换。
 *
 * 视图不是滚动锚点：目录点击 / 滚轮 / 页内按钮都改 `useView.active`，
 * 过渡交给 ViewTransition（AnimatePresence 重叠交叉，方向感知，0.5s）。
 *
 * 海洋资源只属于 About：离开时先让它跟着过渡淡出（520ms），再 `setPaused(true)`
 * —— 暂停会同时把 R3F 的 frameloop 设成 'never'，不绘制、不重建上下文，回 About 立刻恢复。
 *
 * 层级：海洋 z-0 / 视图 z-10 / 目录 z-20 / 面板 z-30 / Field Card z-40 / 语言 z-50。
 */
export default function App() {
  const active = useView((s) => s.active)
  const lang = useLang((s) => s.lang)
  const selectedId = useStore((s) => s.selectedId)
  const { immersive, toggle, exit } = useImmersiveMode()
  const pausedBefore = useRef(false)
  const reducedRef = useRef(false)
  /** 持有预解码 Image 的引用，避免解码结果被 GC 丢掉后又在新视图里重解码 */
  const preloaded = useRef<HTMLImageElement[]>([])
  const prevView = useRef(active)
  /** 海洋层是否还留在画面上：离开 About 后再撑 520ms（跟着过渡淡出），然后才真停 */
  const [oceanOn, setOceanOn] = useState(active === 'about')
  /** 首屏后把 Works / Contact 错峰预挂载：先 Works（WebGL 纹理上传重），随后 Contact，避免抢同一帧 */
  const [warm, setWarm] = useState<0 | 1 | 2>(0)
  useViewWheel()

  useEffect(() => {
    const t1 = window.setTimeout(() => setWarm((w) => (w < 1 ? 1 : w)), 700)
    const t2 = window.setTimeout(() => setWarm((w) => (w < 2 ? 2 : w)), 1500)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [])

  // reduced-motion：等海洋先画出第一帧静态画面后暂停引擎（不销毁 canvas / 上下文），
  // 避免持续水面动画；偏好恢复时若在 About 则恢复用户之前的暂停状态。
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    let stopTimer = 0
    const syncReduced = () => {
      reducedRef.current = mq.matches
      window.clearTimeout(stopTimer)
      if (mq.matches) {
        stopTimer = window.setTimeout(() => {
          if (reducedRef.current) useStore.getState().setPaused(true)
        }, 900)
      } else if (useView.getState().active === 'about') {
        useStore.getState().setPaused(pausedBefore.current)
      }
    }
    syncReduced()
    mq.addEventListener('change', syncReduced)
    return () => {
      window.clearTimeout(stopTimer)
      mq.removeEventListener('change', syncReduced)
    }
  }, [])

  // 首次进 About 的合成层预热：store 里切视图时会推一次（见 src/ocean/promote.ts），
  // 但同一个任务里改状态可能来不及让合成器看到提升，所以再在 pointerdown / wheel / keydown
  // 这些**先于**切换发生的事件上提前推一把（节流 200ms，纯属性写，几乎无成本）。
  useEffect(() => {
    let last = 0
    const poke = () => {
      const now = performance.now()
      if (now - last < 200) return
      last = now
      promoteOceanLayer()
    }
    const opts: AddEventListenerOptions = { capture: true, passive: true }
    window.addEventListener('pointerdown', poke, opts)
    window.addEventListener('wheel', poke, opts)
    window.addEventListener('keydown', poke, opts)
    window.addEventListener('touchstart', poke, opts)
    return () => {
      window.removeEventListener('pointerdown', poke, opts)
      window.removeEventListener('wheel', poke, opts)
      window.removeEventListener('keydown', poke, opts)
      window.removeEventListener('touchstart', poke, opts)
    }
  }, [])

  /**
   * 预解码 Contact 封面、彩色原图与极光图：三者都是大图，第一次切到 Contact 时
   * 解码/首绘会撞在 500ms 过渡里。400ms 错峰并行 decode（不抢首屏、不引入 rAF）；
   * contact.jpg 是水膜“显彩色原态”的取源，提前解码后 Contact 首挂不再现场解码 3111×1400。
   * 失败静默，不影响正常加载。
   */
  useEffect(() => {
    const srcs = [ASSETS.contactBg, ASSETS.contactColor, ASSETS.aurora]
    let cancelled = false
    const timer = window.setTimeout(() => {
      for (const src of srcs) {
        if (cancelled) return
        const img = new Image()
        img.src = src
        preloaded.current.push(img)
        void img.decode().catch(() => {
          /* 解码失败就让浏览器按需加载 */
        })
      }
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  // 离开 About：只在"About → 别的视图"这一刻记住用户原本的暂停状态；
  // 回到 About：立刻可见 + 恢复那个状态。只在 About↔非 About 的边界上取值，
  // 否则 Home→Contact 这种切换会把 pausedBefore 覆盖成 true，回来就永久卡在 Paused。
  //
  // 暂停**延后**到过渡结束再执行：动画期间海洋还在动，退场画面才不会像"背景被抽走"；
  // 停的时候只是 sim.paused + frameloop='never'，不卸载 Canvas、不重建 WebGL 上下文。
  useEffect(() => {
    const prev = prevView.current
    if (prev === active) return
    prevView.current = active
    if (active === 'about') {
      setOceanOn(true)
      useStore.getState().setPaused(reducedRef.current ? true : pausedBefore.current)
      return
    }
    if (prev === 'about') {
      if (!reducedRef.current) pausedBefore.current = useStore.getState().paused
      exit()
      useStore.setState({ selectedId: null })
      // 两段定时器：520ms 先跟着过渡淡出、摘掉画面（纯 CSS opacity，不动 JS）；
      // 1000ms 才真正停引擎 —— 把 frameloop 的切换挪出过渡窗口，
      // 实测直接停在 520ms 会在过渡尾巴上掉一帧（28ms）。
      const hide = window.setTimeout(() => setOceanOn(false), 520)
      const stop = window.setTimeout(() => useStore.getState().setPaused(true), 1000)
      return () => {
        window.clearTimeout(hide)
        window.clearTimeout(stop)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  const isAbout = active === 'about'

  return (
    <div className="relative h-[100svh] w-full overflow-hidden bg-abyss">
      {/*
        预热层：不参与任何交互，把 Works / Contact 的首次挂载成本提前付掉。
        放在海洋之前、同层 z-0：Home/About/Works/Contact 的正式视图都会盖住它；
        两个视图各套 absolute inset-0 重叠在同一视口（不能普通流上下排，否则 Contact 会被推到第二屏、
        浏览器判定不可见而跳过栅格化）；2% 不透明度足以让合成器提前付掉栅格化。
        Home/Works/Contact 有自带的不透明底，2% 层被盖住；**About 是透明海洋底**，
        2% 的 Contact 手写 READIO 签名会在正文右侧透出来（实测最大 5/255）。
        所以 About 时直接 visibility:hidden —— 预热成本已在 Home 阶段付掉，
        不再参与绘制/合成，也不影响之后切 Works/Contact 的缓存收益。
      */}
      {warm >= 1 && (
        <div
          aria-hidden
          ref={(el) => {
            if (el) el.setAttribute('inert', '')
          }}
          className="pointer-events-none fixed inset-0 z-0"
          style={{ opacity: 0.02, visibility: isAbout ? 'hidden' : 'visible' }}
        >
          <div className="absolute inset-0">
            <WorksView />
          </div>
          {warm >= 2 && (
            <div className="absolute inset-0">
              <ContactView />
            </div>
          )}
        </div>
      )}

      {/* 海洋层常驻可见（被上层不透明视图遮住），只在 About 时露出。
          这一版**不再用 visibility/opacity 隐藏**：一隐藏，Chromium 就把 WebGL
          合成层摘掉，下次进 About 要重新上传整屏纹理（实测首帧 50–83ms）。
          让它一直在合成器里、只是被视图盖住，进 About 就没有冷首帧。 */}
      <div className="absolute inset-0 z-0" aria-hidden>
        <OceanBackground interactive={immersive && isAbout} water={isAbout} />
      </div>

      {/* 整屏压暗：只服务 About 的浅色正文，别的视图自己有底色 */}
      {oceanOn && (
        <>
          <div className="text-veil pointer-events-none fixed inset-0 z-[5]" aria-hidden />
          <div className="reading-scrim pointer-events-none fixed left-0 top-0 z-[4] h-full w-full" aria-hidden />
        </>
      )}

      <div className="absolute inset-0 z-10">
        <ViewTransition>
          {active === 'home' && <HomeView />}
          {active === 'about' && <AboutView immersive={immersive} />}
          {active === 'works' && <WorksView />}
          {active === 'contact' && <ContactView />}
        </ViewTransition>
      </div>

      <ArcNav />

      {/* 控制面板**常驻挂载**，只靠 display 开关：
          以前是 `isAbout && <ControlPanel/>`，每次回 About 都要重新挂 140 多个节点 + 滑杆，
          实测切回 About 那一下有 100–200ms 的长任务（掉帧）。常驻之后挂载成本只付一次。 */}
      <div className={isAbout ? '' : 'hidden'}>
        <ControlPanel immersive={immersive} onToggleImmersive={toggle} />
      </div>

      {isAbout && immersive && (
        <p className="pointer-events-none fixed inset-x-0 top-16 z-[15] text-center text-[11px] uppercase tracking-widest text-white/30 md:top-8">
          {UI[lang].immersiveHint}
        </p>
      )}

      {isAbout && selectedId !== null && (
        <FieldCard onClose={() => useStore.setState({ selectedId: null })} />
      )}

      <LangSwitch />
      {!(isAbout && selectedId !== null) && <BackHomeAvatar />}
    </div>
  )
}

/**
 * 右下角圆形头像：点击整页返回聚合站主基地（PrimaryBase）。
 *
 * garden 是 `/garden/` 子路径下的独立产物，用户需要从这里回到主入口，
 * 否则只能靠浏览器后退。用**相对路径** `../` 跳转：
 *   - 根路径部署：/garden/ → /
 *   - 仓库子路径：/READIOBLOG/garden/ → /READIOBLOG/
 * 不需要知道 BASE_PATH，换自定义域名或迁服务器也不用改。
 *
 * 头像样式沿用 Contact 原「回到顶部」小头像（圆环 + hover 微浮/放大 + focus ring）；
 * 这里改为全局常驻、右下角、返回主基地。Field Card（物种详情）打开时临时隐藏，
 * 避免两个右下角浮层重叠。`data-no-water` 让它不参与水膜交互。
 */
function BackHomeAvatar() {
  const lang = useLang((s) => s.lang)
  const label = lang === 'zh' ? '返回主基地' : 'Back to base'
  return (
    <button
      type="button"
      onClick={() => {
        window.location.href = '../'
      }}
      aria-label={label}
      title={label}
      data-no-water
      className="fixed bottom-5 right-5 z-[45] h-10 w-10 cursor-pointer overflow-hidden rounded-full outline-none ring-1 ring-white/30 transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:scale-105 hover:ring-white/70 hover:shadow-[0_0_0_4px_rgba(255,255,255,0.12),0_10px_22px_-10px_rgba(0,0,0,0.7)] focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-2 focus-visible:ring-offset-[#04080e] active:scale-95 active:duration-100"
    >
      <img src={ASSETS.avatar.src} alt="" className="h-full w-full object-cover" draggable={false} />
    </button>
  )
}




