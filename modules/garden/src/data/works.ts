import type { Lang } from '../i18n/store'

/**
 * Works 轮盘数据。
 *
 * ⚠️ 当前是**占位卡片**：`href` 全部是 'TODO'，卡片外观由 WorksView 里的渐变占位块提供。
 * 换真作品只需要改这个文件：href 填真实链接；cover 填 `'/works/xxx.jpg'`（图片放 `public/works/`），
 * 不填则继续用渐变占位块，不会破版。
 *
 * 数量即轮盘格数：增删条目，底部点阵的分段与焦点卡会自动跟着变。
 */
export interface WorkItem {
  id: string
  title: string
  blurb: string
  href: string
  cover?: string
  meta?: string
}

const EN: WorkItem[] = [
  { id: 'w01', title: 'Web experiment', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'WEB' },
  { id: 'w02', title: 'CLI tool', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'CLI' },
  { id: 'w03', title: 'Security notes', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'NOTES' },
  { id: 'w04', title: 'Design system', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'UI' },
  { id: 'w05', title: 'Live demo', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'DEMO' },
  { id: 'w06', title: 'Open-source kit', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'OSS' },
  { id: 'w07', title: 'Desktop app', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'APP' },
  { id: 'w08', title: 'Visual study', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'ART' },
  { id: 'w09', title: 'Data sketch', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'DATA' },
  { id: 'w10', title: 'Personal infra', blurb: 'Placeholder card · project page pending.', href: 'TODO', meta: 'INFRA' },
]

const ZH: WorkItem[] = [
  { id: 'w01', title: '网页实验', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: 'WEB' },
  { id: 'w02', title: '命令行工具', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: 'CLI' },
  { id: 'w03', title: '安全笔记', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: '笔记' },
  { id: 'w04', title: '设计系统', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: 'UI' },
  { id: 'w05', title: '在线演示', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: '演示' },
  { id: 'w06', title: '开源组件', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: '开源' },
  { id: 'w07', title: '桌面应用', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: '应用' },
  { id: 'w08', title: '视觉实验', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: '视觉' },
  { id: 'w09', title: '数据草图', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: '数据' },
  { id: 'w10', title: '个人基建', blurb: '占位卡片 · 项目页待接入。', href: 'TODO', meta: '基建' },
]

export const WORKS: Record<Lang, WorkItem[]> = { en: EN, zh: ZH }
