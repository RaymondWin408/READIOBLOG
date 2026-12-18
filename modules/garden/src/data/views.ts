import type { Lang } from '../i18n/store'

/**
 * Home / Contact 的文案与占位参数（About 的正文在 about.ts，Works 卡片在 works.ts）。
 *
 * 所有外链都是 'TODO'，不要在这里编假地址。
 */
export interface HomeStrings {
  terminal: string
  role: string
  intro: string
  pills: { blog: string; source: string }
  buttons: { about: string; works: string; contact: string }
  hint: string
  portraitNote: string
}

export interface ContactStrings {
  kicker: string
  lead: string
  cta: string
  signature: string
  copyright: string
  todoNote: string
}

export const HOME: Record<Lang, HomeStrings> = {
  en: {
    terminal: 'user@readio:￥$ whoami',
    role: 'security student · b-side keeper',
    intro:
      'Life is code. I will debug it.',
    pills: { blog: 'Blog', source: 'Source' },
    buttons: { about: 'About', works: 'Works', contact: 'Get in touch' },
    hint: 'Scroll to walk the circle',
    portraitNote: 'halftone study · 001',
  },
  zh: {
    terminal: 'user@readio:￥$ whoami',
    role: '信息安全在读 · B 面看守人',
    intro:
      'Life is code. I will debug it.',
    pills: { blog: '博客', source: '源码' },
    buttons: { about: '关于', works: '作品', contact: '联系我' },
    hint: '滚动，目录沿弧走一格',
    portraitNote: '半调研究 · 001',
  },
}

export const CONTACT: Record<Lang, ContactStrings> = {
  en: {
    kicker: 'Contact',
    lead: 'Pick a door. Every one of them reaches me.',
    cta: 'Send e-mail',
    signature: 'READIO',
    copyright: 'Copyright © 2026 READIO',
    todoNote: 'Links are placeholders until the real ones land.',
  },
  zh: {
    kicker: 'Contact',
    lead: '挑一扇门，都能找到我。',
    cta: 'Send e-mail',
    signature: 'READIO',
    copyright: 'Copyright © 2026 READIO',
    todoNote: '链接暂为占位，真实地址待补。',
  },
}



