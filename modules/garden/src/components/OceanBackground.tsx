import { Suspense, lazy, useEffect, useState } from 'react'
import OceanWaterLayer from './OceanWaterLayer'

// 海洋引擎单独成 chunk：three + shaders 体积大，不参与首屏解析
// ⚠️ 这里必须是动态 import：静态引入会把 three 拽回入口 chunk（见 EXTENDING 6.2）
const Ocean = lazy(() => import('../ocean/Ocean'))

/**
 * 背景调色不在这里定义 —— 全部在 src/index.css 的 :root 里：
 * --ocean-dim / --ocean-glimmer / --ocean-fade-top / --ocean-fade-mid / --ocean-fade-bottom。
 * 组件只挂类名，数值留给 DevTools 调。
 */

interface Props {
  /** 沉浸模式由 AboutPage 决定，透传给引擎 */
  interactive: boolean
  /** About 时挂载水波叠层（位于海洋 canvas 之上、海洋遮罩之下） */
  water?: boolean
}

/**
 * 背景层：fixed inset-0 z-0。
 * 挂载策略（R11）：首帧先出纯色 + Loading ocean…，等主线程空出来再挂 canvas，
 * 避免 100+ 生物初始化 + shader 编译把首屏顶住。
 */
export default function OceanBackground({ interactive, water = false }: Props) {
  const [mount, setMount] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [textIn, setTextIn] = useState(false)

  useEffect(() => {
    const id = window.setTimeout(() => setMount(true), 80)
    const t = window.setTimeout(() => setTextIn(true), 140)
    return () => {
      window.clearTimeout(id)
      window.clearTimeout(t)
    }
  }, [])

  return (
    <div aria-hidden className="fixed inset-0 z-0 bg-abyss">
      {mount && (
        <Suspense fallback={null}>
          <Ocean interactive={interactive} onReady={() => setLoaded(true)} />
        </Suspense>
      )}

      {/* About 水波叠层：在 WebGL 海洋之上、压暗/光线/渐隐之下，和海水同一层调色融合 */}
      {water && <OceanWaterLayer />}

      {/* 压暗：把明亮的浅滩落回 #050f1f 的色域，否则白字读不清 */}
      <div className="ocean-dim pointer-events-none absolute inset-0" />
      {/* 光线：低透明度的青色叠加，给水下一点呼吸感 */}
      <div className="ocean-glimmer pointer-events-none absolute inset-0" />
      {/* 上下渐隐：内容区更静，视线留在字上 */}
      <div className="ocean-fade pointer-events-none absolute inset-0" />

      {/* 纯色兜底层：淡入文字，canvas 就绪后淡出，全程不出现白屏 */}
      <div
        className={`pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-abyss transition-opacity duration-700 ${
          loaded ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <span
          className={`font-mono text-[10px] uppercase tracking-[0.32em] text-white/25 transition-opacity duration-700 ${
            textIn ? 'opacity-100' : 'opacity-0'
          }`}
        >
          Loading ocean…
        </span>
      </div>
    </div>
  )
}