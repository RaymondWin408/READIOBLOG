import type { QrKind } from './assets'

/**
 * 社交/外链清单（Home 的图标行、Contact 的胶囊组共用）。
 *
 * ⚠️ 全部是**占位**：`href: 'TODO'` 时渲染成不可跳转的按钮并带 `data-placeholder`，
 * 鼠标上会提示"待填"。填真链接只改这一个文件，视图不用动。
 * `brand` 是图标正面品牌色；`glow` 是背后那枚斜置玻璃片的第二色（渐变用），
 * 缺省时用 brand 自己。
 */
export type SocialKey =
  | 'github'
  | 'steam'
  | 'bilibili'
  | 'douyin'
  | 'heybox'
  | 'wechat'
  | 'qq'
  | 'afdian'
  | 'email'
  | 'rss'

export interface SocialItem {
  key: SocialKey
  label: string
  href: string
  /** 图标底/主色 */
  brand: string
  /** 背后玻璃片的第二色（渐变），不填用 brand */
  glow?: string
  /** Contact 的两排；Home 取前面常用的七个 */
  row: 1 | 2
  /** 有值 → 点击弹二维码 */
  qr?: QrKind
}

export const SOCIALS: SocialItem[] = [
  { key: 'github', label: 'GitHub', href: 'TODO', brand: '#9fb0c4', glow: '#2f3b4a', row: 1 },
  { key: 'steam', label: 'Steam', href: 'TODO', brand: '#3a6ea5', glow: '#24507d', row: 1 },
  { key: 'bilibili', label: 'Bilibili', href: 'TODO', brand: '#fb7299', glow: '#b3405f', row: 1 },
  { key: 'douyin', label: 'Douyin', href: 'TODO', brand: '#37d6c0', glow: '#ff3f7f', row: 1 },
  { key: 'heybox', label: 'Heybox', href: 'TODO', brand: '#e6eaf0', glow: '#5c6675', row: 2 },
  { key: 'wechat', label: 'WeChat', href: 'TODO', brand: '#07c160', glow: '#0a8f49', row: 2, qr: 'wechat' },
  { key: 'qq', label: 'QQ', href: 'TODO', brand: '#12b7f5', glow: '#7a74e8', row: 2, qr: 'qq' },
  { key: 'afdian', label: 'Afdian', href: 'TODO', brand: '#946ce6', row: 2 },
]

/**
 * Home 的图标行：对照原站是 7 枚（GitHub / Steam / Bilibili / 抖音 / 小黑盒 / 微信 / QQ）。
 * 顺序与 Contact 的两排保持一致，填链接后自动生效。
 */
export const SOCIALS_HOME = SOCIALS.filter((s) =>
  ['github', 'steam', 'bilibili', 'douyin', 'heybox', 'wechat', 'qq'].includes(s.key),
)
