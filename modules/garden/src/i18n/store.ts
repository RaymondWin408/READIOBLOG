import { create } from 'zustand'

export type Lang = 'en' | 'zh'

const STORAGE_KEY = 'readio.lang'

function readInitial(): Lang {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === 'en' || v === 'zh') return v
  } catch {
    // 隐私模式下 localStorage 可能不可用，回落到默认语言
  }
  return 'en'
}

interface LangState {
  lang: Lang
  setLang: (l: Lang) => void
}

/**
 * 全局语言状态。默认英文（About 三段原文是英文，一字不改），
 * 选择结果写进 localStorage，刷新后保持。
 */
export const useLang = create<LangState>((set) => ({
  lang: readInitial(),
  setLang: (l) => {
    try {
      localStorage.setItem(STORAGE_KEY, l)
    } catch {
      // 存不了就只在内存里生效，不影响切换
    }
    set({ lang: l })
  },
}))

/** 取当前语言的文案表：`pick(UI, lang)` */
export function pick<T>(table: Record<Lang, T>, lang: Lang): T {
  return table[lang]
}