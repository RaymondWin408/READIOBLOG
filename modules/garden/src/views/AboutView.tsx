import RichText from '../components/RichText'
import MeasuredTitle from '../components/MeasuredTitle'
import { ABOUT } from '../data/about'
import { UI } from '../data/ui'
import { useLang } from '../i18n/store'

/**
 * ABOUT 视图（独立全屏场景）。
 *
 * 海洋背景、生物、右侧控制面板由 App 统一挂在视图层之下（只在这个视图可见/运行），
 * 这里只负责前景排版：标题 + 三段正文，不放 kicker / tagline / 说明段 / 跳转块。
 * 内容超过一屏时**视图内部滚动**，滚到边界才切下一个视图（见 useViewWheel）。
 *
 * 两层指针策略：
 *   - 整块内容 `pointer-events-none`：文字不吃指针，海面/控制面板/目录的交互不被挡；
 *   - 只有标题（MeasuredTitle）自己 `pointer-events-auto`，因为它的 hover 吸附需要命中。
 * 拖选禁用用 `select-none`；即便内容层不可点，滚动容器本身仍能收到滚轮。
 */
export default function AboutView({ immersive }: { immersive: boolean }) {
  const lang = useLang((s) => s.lang)
  const ui = UI[lang]
  const blocks = ABOUT[lang]

  return (
    <div
      data-view="about"
      data-view-scroll
      className={`h-full overflow-y-auto transition-opacity duration-500 ${
        immersive ? 'pointer-events-none opacity-20' : 'opacity-100'
      }`}
    >
      <div className="pointer-events-none w-full select-none px-6 pb-32 pt-24 md:pl-[19.5rem] md:pr-[9rem] md:pt-28 xl:max-w-[1560px]">
        <header className="pointer-events-auto inline-block" data-no-water>
          <MeasuredTitle
            as="h1"
            replayKey={`about-${lang === 'en' ? 'en' : 'zh'}`}
            hollow
            loop
            startDelay={560}
            className="text-4xl font-bold leading-[1.05] tracking-[-0.02em] text-white md:text-[4.75rem]"
          >
            {ui.heroTitle}
          </MeasuredTitle>
        </header>

        <div
          data-lang={lang}
          className="mt-12 max-w-[700px] space-y-10 text-[17px] leading-[1.95] text-white/[0.88] [text-shadow:0_1px_2px_rgba(0,0,0,0.82)] md:ml-[120px] md:mt-16 md:text-[17.5px]"
        >
          {blocks.map((block) => (
            <p key={block.id}>
              <RichText nodes={block.nodes} />
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}