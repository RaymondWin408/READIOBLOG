/**
 * 运行时静态资源统一出口（public/ 下只保留当前用到的素材）。
 *
 * - 所有 JS/JSX 里的图片路径都从 assetUrl() / ASSETS 取，自动跟随 Vite `base`：
 *   默认 '/' → `/assets/xxx`；`BASE_PATH=/garden/` → `/garden/assets/xxx`；
 *   `BASE_PATH=./` → `./assets/xxx`。这样挂到主博客子路径下不会 404。
 * - CSS 字体（src/index.css）由 Vite 按 base 重写；HTML 里的预加载与 favicon 用 `%BASE_URL%`。
 * - 换素材时只替换 public/assets/ 下同名文件或改这里；占位链接不在这里。
 */
export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

export const ASSETS = {
  avatar: { src: assetUrl('/assets/avatar.jpg') },
  qr: {
    /** 白底黑码纯码区（已裁净外圈白边），供 QrCard 弹窗使用 */
    qq: { code: assetUrl('/assets/qr-qq-code.png') },
    wechat: { code: assetUrl('/assets/qr-wechat-code.png') },
  },
  /** Home 背景：灰阶半调底图 / 指针显影彩色原图（HomeBackdrop） */
  homeBgMono: assetUrl('/assets/home-bg-mono.webp'),
  homeBgColor: assetUrl('/assets/home-bg-color-vivid.webp'),
  /** Contact 背景：水墨灰阶底图 / 水膜显彩彩色原图 / 底部极光带 */
  contactBg: assetUrl('/assets/contact-bg-baked.webp'),
  contactColor: assetUrl('/assets/contact.jpg'),
  aurora: assetUrl('/assets/aurora.png'),
} as const

/** 二维码弹窗的数据形状：目前只有 QQ / 微信两种“扫码”入口 */
export type QrKind = 'qq' | 'wechat'