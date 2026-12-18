import type { SpeciesDefinition } from './types'

/** 海龜 · 上游 legacy id = turtle */
export const turtle: SpeciesDefinition = {
  meta: {
    id: 'turtle',
    name: '海龜',
    en: 'Green Sea Turtle',
    latinName: 'Chelonia mydas',
    cardCopy: {
      blurb:
        '綠蠵龜以前肢像飛行般划水，緩慢而從容。牠們每隔一段時間就得浮上水面換氣，常在淺礁與海草床間覓食。',
      facts: [
        { label: '甲長', value: '約 0.8–1.2 m' },
        { label: '食物', value: '海草、藻類' },
        { label: '習性', value: '獨行、緩慢巡游' },
      ],
    },
  },
  visual: {
    modelKey: 'turtle',
    scale: 2.5,
    scaleVar: 0.2,
    palette: { tints: null, jitter: [0.92, 1.08] },
  },
  behavior: {
    speedRange: [0.45, 1.25],
    depthRange: [1.2, 2.6],
    schooling: false,
    schoolSize: 3,
    activityPattern: 'pelagic',
    steering: { perc: 14, wSep: 2.0, wAli: 0, wCoh: 0, wWander: 1.2, wanderFreq: 0.1 },
    motion: { accel: 1.1, turn: 0.55, agility: 2.5, flapHz: 0.5, drag: 0.25, bankK: 0.5, maxBank: 0.25 },
    avoidance: { timid: 0.18, scare: 0.7, avoidReef: true, margin: 5 },
  },
  ecology: { role: 'grazer', populationCap: 30, basePopulation: 3, radiusK: 0.6 },
  simKey: 'turtle',
}