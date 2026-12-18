import type { Lang } from '../i18n/store'

/** 页面骨架文案（目录、标题、ocean 段、提示行、Contact 标签）。 */
export interface UiStrings {
  nav: { home: string; about: string; works: string; contact: string; blog: string; source: string }
  heroKicker: string
  heroTitle: string
  introHeading: string
  oceanHeading: string
  oceanBody: string[]
  worksHeading: string
  worksSub: string
  worksVisit: string
  contactHeading: string
  contactLabels: { github: string; email: string; rss: string }
  immersiveHint: string
  langButton: string
  langOptions: { en: string; zh: string }
}

export const UI: Record<Lang, UiStrings> = {
  en: {
    nav: { home: 'Home', about: 'About', works: 'Works', contact: 'Contact', blog: 'Blog', source: 'Source' },
    heroKicker: 'B-side',
    heroTitle: 'About',
    introHeading: "Hey, I'm READIO",
    oceanHeading: 'The water',
    oceanBody: [
      'The background is not a video. It is a live simulation — a shallow shelf with its own currents, caustics and creatures. Move the cursor and the water follows. Turn on immersive mode on the right and you can reach into it.',
      'Every species here is a file. Adding one means writing a definition and registering it — nothing else changes.',
    ],
    worksHeading: 'Works',
    worksSub: 'Open-source tools, desktop apps, personal infrastructure & side projects built along the way.',
    worksVisit: 'Visit project',
    contactHeading: 'Contact',
    contactLabels: { github: 'GitHub', email: 'Email', rss: 'RSS' },
    immersiveHint: 'Click empty water to spawn · Esc to exit',
    langButton: 'Switch language',
    langOptions: { en: 'EN', zh: '中文' },
  },
  zh: {
    nav: { home: '首页', about: '关于', works: '作品', contact: '联系', blog: '博客', source: '源码' },
    heroKicker: 'B-side',
    heroTitle: '关于',
    introHeading: '我是 READIO',
    oceanHeading: '这片水',
    oceanBody: [
      '这里的背景不是视频，是一套实时模拟——一片有自己洋流、焦散和生物的浅滩。移动指针，水会跟着动；打开右侧的沉浸模式，你就能伸手进去。',
      '这里的每个物种都是一个文件。加一个物种，只需要写一份定义并注册它——其它什么都不用改。',
    ],
    worksHeading: '作品',
    worksSub: '开源工具、桌面应用、个人基础设施，以及一路做下来的副项目。',
    worksVisit: '查看项目',
    contactHeading: '联系',
    contactLabels: { github: 'GitHub', email: '邮箱', rss: '订阅' },
    immersiveHint: '点空水面生成 · Esc 退出',
    langButton: '切换语言',
    langOptions: { en: 'EN', zh: '中文' },
  },
}

/**
 * 控制面板文案。
 *
 * 物种名/场地名在数据层只存一种写法（物种是繁体中文名、场地是英文名），
 * 这里按语言做**显示层**映射，不动 species/ 与 sites/ 的数据结构。
 * 新增物种时在这里补一行；漏了会回落到 `meta.name`，不会出现空按钮。
 */
export interface PanelStrings {
  title: string
  mode: string
  immersive: string
  pause: string
  on: string
  off: string
  running: string
  paused: string
  species: string
  school: string
  clearAll: string
  environment: string
  current: string
  waterDim: string
  site: string
  tools: string
  sound: string
  photo: string
  quality: string
  preview: string
  siteNote: string
  env: { day: string; dusk: string; night: string }
  openControls: string
  collapseControls: string
  speciesLabel: Record<string, string>
  siteLabel: Record<string, string>
}

export const PANEL: Record<Lang, PanelStrings> = {
  en: {
    title: 'Controls',
    mode: 'Mode',
    immersive: 'Immersive',
    pause: 'Pause',
    on: 'On',
    off: 'Off',
    running: 'Running',
    paused: 'Paused',
    species: 'Species',
    school: 'School',
    clearAll: 'Clear all',
    environment: 'Environment',
    current: 'Current',
    waterDim: 'Water dim',
    site: 'Site',
    tools: 'Tools',
    sound: 'Sound',
    photo: 'Photo',
    quality: 'Quality',
    preview: 'preview',
    siteNote: 'Depth & seabed change planned; current build only switches species pool and lighting',
    env: { day: 'day', dusk: 'dusk', night: 'night' },
    openControls: 'Open controls',
    collapseControls: 'Collapse controls',
    speciesLabel: {
      jellyfish: 'Jellyfish',
      manta: 'Manta ray',
      'reef-fish': 'Reef fish',
      stingray: 'Stingray',
      turtle: 'Sea turtle',
      'example-hawksbill': 'Hawksbill',
    },
    siteLabel: { 'tidal-shallows': 'Tidal Shallows' },
  },
  zh: {
    title: '控制台',
    mode: '模式',
    immersive: '沉浸',
    pause: '暂停',
    on: '开',
    off: '关',
    running: '运行中',
    paused: '已暂停',
    species: '物种',
    school: '成群',
    clearAll: '全部清空',
    environment: '环境',
    current: '洋流',
    waterDim: '水体压暗',
    site: '场地',
    tools: '工具',
    sound: '声音',
    photo: '截图',
    quality: '画质',
    preview: '预览版',
    siteNote: '深度与海床变化在计划中；当前版本只切换物种池与光照',
    env: { day: '白天', dusk: '黄昏', night: '夜晚' },
    openControls: '打开控制台',
    collapseControls: '收起控制台',
    speciesLabel: {
      jellyfish: '水母',
      manta: '鬼蝠魟',
      'reef-fish': '热带鱼',
      stingray: '魟鱼',
      turtle: '海龟',
      'example-hawksbill': '玳瑁',
    },
    siteLabel: { 'tidal-shallows': '潮间浅滩' },
  },
}

