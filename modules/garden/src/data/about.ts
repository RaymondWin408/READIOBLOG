import type { Lang } from '../i18n/store'
import type { InlineIconName } from '../components/icons'

/**
 * About 三段文案（富文本），中英文各一份。
 *
 * 拆成节点只是把关键实体包上标记，词序与标点保持原样。
 *
 * 节点类型：
 * - text：普通文字（灰白）
 * - term：关键实体 —— 彩色文字 + 同色半透明下划线 + 前置小图标（承担视觉节奏）
 * - idea：个人理念 —— 斜体 + 轻下划线
 *
 * 配色按语义分组，全站固定六档（颜色定义见 index.css 的 `.hl[data-tone]`）：
 *   blue   身份 / 信息安全（information security, READIO blog）
 *   cyan   技术栈 / 网络（Windows, Linux, open-source, open-web, cybersecurity, Python, code）
 *   violet AI / 学业（AI tools, postgraduate entrance exams, 考研）
 *   amber  音乐 / 运动 / 游戏（music, hoops, games）
 *   green  生活 / 花园（digital garden）
 *   rose   淡红 / 心愿（ordinary but grounded life, 普通但踏实的日子）
 */
export type Tone = 'blue' | 'cyan' | 'violet' | 'amber' | 'green' | 'rose'

export type RichNode =
  | { t: 'text'; v: string }
  | { t: 'term'; v: string; tone: Tone; icon: InlineIconName }
  | { t: 'idea'; v: string }

export const text = (v: string): RichNode => ({ t: 'text', v })
export const term = (v: string, tone: Tone, icon: InlineIconName): RichNode => ({ t: 'term', v, tone, icon })
export const idea = (v: string): RichNode => ({ t: 'idea', v })

export interface AboutBlock {
  id: string
  nav: 'about'
  nodes: RichNode[]
}

const EN: AboutBlock[] = [
  {
    id: 'about-intro',
    nav: 'about',
    nodes: [
      text("Hey, I'm "),
      text('READIO'),
      text(', an '),
      term('information security', 'blue', 'shield'),
      text(' undergrad. I split most of my time between '),
      term('Windows', 'cyan', 'windows'),
      text(' and '),
      term('Linux', 'cyan', 'linux'),
      text(', leaning into the spirit of '),
      term('open-source', 'cyan', 'git'),
      text(' and the '),
      term('open-web', 'cyan', 'globe'),
      text(' world, and I\u0027m also fascinated by '),
      term('cybersecurity', 'cyan', 'lock'),
      text('. I regularly tinker with small projects and security notes using '),
      term('Python', 'cyan', 'python'),
      text(' and '),
      term('AI tools', 'violet', 'chip'),
      text(' — at the end of the day, I just want to figure out how they actually work under the hood.'),
    ],
  },
  {
    id: 'about-downtime',
    nav: 'about',
    nodes: [
      text("When I'm not writing "),
      term('code', 'cyan', 'code'),
      text(', life is pretty simple: jotting down random thoughts and notes on my '),
      term('READIO blog', 'blue', 'avatar'),
      text(', listening to '),
      term('music', 'amber', 'note'),
      text(', shooting '),
      term('hoops', 'amber', 'basketball'),
      text(', playing '),
      term('games', 'amber', 'gamepad'),
      text(' now and then, or casually flipping through whatever book catches my eye. I like handy little tools and clean, minimal configs, and I really enjoy building my own '),
      term('digital garden', 'green', 'sprout'),
      text(' bit by bit — just making today a tiny bit better than yesterday is enough for me.'),
    ],
  },
  {
    id: 'about-focus',
    nav: 'about',
    nodes: [
      text("Right now, I'm mostly keeping my head down to figure out where to go next while preparing for my "),
      term('postgraduate entrance exams', 'violet', 'cap'),
      text(' — taking my time on things I genuinely care about, hoping to live an '),
      term('ordinary but grounded life', 'rose', 'heart'),
      text(' in the future, so that when I look back, I won\u0027t feel like I\u0027ve wasted it.'),
    ],
  },
]

const ZH: AboutBlock[] = [
  {
    id: 'about-intro',
    nav: 'about',
    nodes: [
      text('Hey，我是 '),
      text('READIO'),
      text('，'),
      term('信息安全', 'blue', 'shield'),
      text('专业在读。平时大多在 '),
      term('Windows', 'cyan', 'windows'),
      text(' 和 '),
      term('Linux', 'cyan', 'linux'),
      text(' 之间来回折腾，偏爱'),
      term('开源', 'cyan', 'git'),
      text('与'),
      term('开放', 'cyan', 'globe'),
      text('的那股精神劲儿，也着迷于'),
      term('网络安全', 'cyan', 'lock'),
      text('的世界。平时拿 '),
      term('Python', 'cyan', 'python'),
      text(' 和 '),
      term('AI 工具', 'violet', 'chip'),
      text('鼓捣点小项目、记些安全笔记——说到底，只是想弄明白它们到底是怎么运转的。'),
    ],
  },
  {
    id: 'about-downtime',
    nav: 'about',
    nodes: [
      text('不敲'),
      term('代码', 'cyan', 'code'),
      text('的时候，日子其实也挺简单：在 '),
      term('READIO 博客', 'blue', 'avatar'),
      text('上写点碎碎念和笔记，听听'),
      term('音乐', 'amber', 'note'),
      text('、打打'),
      term('篮球', 'amber', 'basketball'),
      text('、偶尔玩玩'),
      term('游戏', 'amber', 'gamepad'),
      text('，或者随手翻翻感兴趣的书。喜欢趁手有趣的小工具、清爽简洁的小配置，也很享受一点点搭建自己的 '),
      term('数字花园', 'green', 'sprout'),
      text('的过程——让今天比昨天稍微好一点，就挺满足。'),
    ],
  },
  {
    id: 'about-focus',
    nav: 'about',
    nodes: [
      text('眼下主要还是埋头沉淀，一边摸索未来的方向，一边准备'),
      term('考研', 'violet', 'cap'),
      text('——慢慢做自己真正在意的事，希望以后能过上'),
      term('普通但踏实的日子', 'rose', 'heart'),
      text('。'),
    ],
  },
]

export const ABOUT: Record<Lang, AboutBlock[]> = { en: EN, zh: ZH }

export const HERO_TAGLINE: Record<Lang, string> = {
  en: 'A quiet shelf for the parts of me that never made it to the front page.',
  zh: '一个安静的架子，放着那些没能挤上首页的我。',
}
