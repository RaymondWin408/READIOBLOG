import type { SpeciesDefinition } from './types'

/** 魟魚 · 上游 legacy id = ray */
export const stingray: SpeciesDefinition = {
  meta: {
    id: 'stingray',
    name: '魟魚',
    en: 'Blue-spotted Stingray',
    latinName: 'Neotrygon kuhlii',
    cardCopy: {
      blurb:
        '貼著沙底滑行的扁平魚類，以波浪狀拍動胸鰭前進。尾端帶有毒棘，只在受到威脅時才用來自衛。',
      facts: [
        { label: '體盤', value: '約 0.5–1.5 m' },
        { label: '食物', value: '甲殼類、小魚' },
        { label: '習性', value: '底棲滑行' },
      ],
    },
  },
  visual: {
    modelKey: 'ray',
    scale: 1.35,
    scaleVar: 0.25,
    palette: { tints: null, jitter: [0.92, 1.08] },
  },
  behavior: {
    speedRange: [0.9, 2.1],
    depthRange: [2.5, 4.5],
    schooling: true,
    schoolSize: 9,
    activityPattern: 'benthic',
    steering: { perc: 12, wSep: 2.0, wAli: 0.7, wCoh: 0.4, wWander: 1.0, wanderFreq: 0.17 },
    motion: { accel: 1.8, turn: 1.3, agility: 3.5, flapHz: 0.85, drag: 0.2, bankK: 0.9, maxBank: 0.45 },
    avoidance: { timid: 0.55, scare: 0.8, avoidReef: true, margin: 4 },
  },
  ecology: { role: 'benthicPredator', populationCap: 70, basePopulation: 8, radiusK: 0.8 },
  simKey: 'ray',
}