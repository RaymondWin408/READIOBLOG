import type { SpeciesDefinition } from './types'

/** 鬼蝠魟 · 上游 legacy id = manta */
export const manta: SpeciesDefinition = {
  meta: {
    id: 'manta',
    name: '鬼蝠魟',
    en: 'Giant Oceanic Manta',
    latinName: 'Mobula birostris',
    cardCopy: {
      blurb:
        '體盤寬可達七公尺的濾食性巨魟。以頭鰭把浮游生物導入口中，靠連續而優雅的拍翼在開闊水域巡遊，常結伴盤旋。',
      facts: [
        { label: '翼展', value: '約 4–7 m' },
        { label: '食物', value: '浮游生物' },
        { label: '習性', value: '鬆散結伴巡遊' },
      ],
    },
  },
  visual: {
    modelKey: 'manta',
    scale: 3.1,
    scaleVar: 0.22,
    palette: { tints: null, jitter: [0.92, 1.08] },
  },
  behavior: {
    speedRange: [1.7, 3.2],
    depthRange: [2.8, 4.4],
    schooling: true,
    schoolSize: 5,
    activityPattern: 'pelagic',
    steering: { perc: 20, wSep: 2.2, wAli: 0.55, wCoh: 0.3, wWander: 0.9, wanderFreq: 0.12 },
    motion: { accel: 1.6, turn: 0.75, agility: 2, flapHz: 0.42, drag: 0.15, bankK: 1.1, maxBank: 0.55 },
    avoidance: { timid: 0.3, scare: 1.4, avoidReef: false, margin: 7 },
  },
  ecology: { role: 'filterFeeder', populationCap: 28, basePopulation: 3, radiusK: 0.72 },
  simKey: 'manta',
}