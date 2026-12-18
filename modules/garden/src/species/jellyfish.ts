import type { SpeciesDefinition } from './types'

/** 水母 · 上游 legacy id = jelly */
export const jellyfish: SpeciesDefinition = {
  meta: {
    id: 'jellyfish',
    name: '水母',
    en: 'Moon Jellyfish',
    latinName: 'Aurelia aurita',
    cardCopy: {
      blurb:
        '身體約九成五是水，沒有腦也沒有心臟。傘膜規律收縮推進，其餘時間大多隨洋流漂移，夜裡會泛出微弱的生物光。',
      facts: [
        { label: '傘徑', value: '約 10–40 cm' },
        { label: '食物', value: '浮游生物' },
        { label: '習性', value: '隨洋流漂浮' },
      ],
    },
  },
  visual: {
    modelKey: 'jelly',
    scale: 0.78,
    scaleVar: 0.35,
    palette: { tints: null, jitter: [0.92, 1.08] },
  },
  behavior: {
    speedRange: [0.08, 0.85],
    depthRange: [0.9, 2.8],
    schooling: false,
    schoolSize: 9,
    activityPattern: 'pelagic',
    steering: { perc: 7, wSep: 1.6, wAli: 0, wCoh: 0.05, wWander: 1.2, wanderFreq: 0.09 },
    motion: { accel: 0.9, turn: 0.9, agility: 2.5, flapHz: 0.5, drag: 0.95, bankK: 0, maxBank: 0 },
    avoidance: { timid: 0.12, scare: 0, avoidReef: false, margin: 3 },
  },
  ecology: { role: 'drifter', populationCap: 110, basePopulation: 14, radiusK: 1.0 },
  simKey: 'jelly',
}