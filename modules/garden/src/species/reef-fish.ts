import type { SpeciesDefinition } from './types'

/** 熱帶魚 · 上游 legacy id = fish */
export const reefFish: SpeciesDefinition = {
  meta: {
    id: 'reef-fish',
    name: '熱帶魚',
    en: 'Reef Fish',
    latinName: 'Pomacentridae · Acanthuridae',
    cardCopy: {
      blurb:
        '珊瑚礁常見的小型魚類。以群體行動降低被捕食的機率，轉向時整群幾乎同步，遇到驚擾會瞬間散開再重新聚攏。',
      facts: [
        { label: '體長', value: '約 5–15 cm' },
        { label: '食物', value: '藻類、浮游生物' },
        { label: '習性', value: '群聚、守護礁區' },
      ],
    },
  },
  visual: {
    modelKey: 'fish',
    scale: 0.95,
    scaleVar: 0.3,
    palette: { tints: null, jitter: [0.92, 1.08] },
  },
  behavior: {
    speedRange: [2.0, 4.6],
    depthRange: [0.9, 2.4],
    schooling: true,
    schoolSize: 28,
    activityPattern: 'pelagic',
    steering: { perc: 5.5, wSep: 2.3, wAli: 1.5, wCoh: 1.0, wWander: 0.55, wanderFreq: 0.35 },
    motion: { accel: 9, turn: 3.6, agility: 5, flapHz: 2.6, drag: 0.3, bankK: 0.4, maxBank: 0.5 },
    avoidance: { timid: 1.0, scare: 0, avoidReef: true, margin: 3 },
  },
  ecology: { role: 'reefSchool', populationCap: 480, basePopulation: 70, radiusK: 0.38 },
  simKey: 'fish',
}