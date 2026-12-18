import type { SpeciesDefinition } from './types'

/**
 * 示例物种：玳瑁（Hawksbill Sea Turtle）。
 *
 * 作用是把「新增物种」这条路走通一遍，同时给出一条**共用几何但不共池**的样本：
 * `modelKey: 'turtle'` 复用绿蠵龟的几何与着色分支，但 `palette` 不同，
 * 所以它拿到自己独立的实例池（独立 instance buffer，共享 GEOS.turtle 的顶点属性）。
 *
 * 因此它和绿蠵龟**长得一模一样**（着色按 modelKey 走），差别只在：
 * scale、speedRange、depthRange、populationCap、cardCopy —— 也就是 behavior 与文案。
 * 要它有自己的体色，得给 shader 加 palette 通道（阶段 B）。
 *
 * `simKey: 'hawksbill'` 是它自己的上游通道：simKey 已放开为 string，
 * 不必再抢 turtle 的通道（那会导致 counts / 实例池串味，见 EXTENDING 1.1）。
 *
 * 默认 `enabled: false`；`./index.ts` 里按开关决定是否注册。
 * 打开它 = 6 物种共存，用于验证注册表扩展路径。
 */
export const exampleNewSpecies: SpeciesDefinition & { enabled: boolean } = {
  enabled: false,
  meta: {
    id: 'example-hawksbill',
    name: '玳瑁',
    en: 'Hawksbill Sea Turtle',
    latinName: 'Eretmochelys imbricata',
    cardCopy: {
      blurb:
        '玳瑁的背甲有覆瓦状排列的角质鳞片，边缘如锯齿。牠們多半单独活动，在珊瑚礁缝隙间寻找海绵为食，性情比绿蠵龟更为警觉。',
      facts: [
        { label: '甲長', value: '约 0.6–1.0 m' },
        { label: '食物', value: '海绵、珊瑚礁无脊椎动物' },
        { label: '習性', value: '独行、贴近礁体觅食' },
      ],
    },
  },
  visual: {
    // 复用绿蠵龟的几何与着色；palette 与 turtle 不同 → 不共池
    modelKey: 'turtle',
    scale: 1.9,
    scaleVar: 0.18,
    // 阶段 A 惰性字段：只参与「能否共池」的判定，尚未进 shader
    palette: { tints: null, jitter: [0.95, 1.05] },
  },
  behavior: {
    speedRange: [0.5, 1.35],
    // 比绿蠵龟更贴底
    depthRange: [0.8, 2.0],
    schooling: false,
    schoolSize: 2,
    // 注意：'benthic' 会让 simulation 忽略 depthRange（目标深度 = 海床 - 0.6）。
    // 这里用 pelagic 是为了让 depthRange 真正生效、可被验证；见 EXTENDING 1.1 表注。
    activityPattern: 'pelagic',
    steering: { perc: 12, wSep: 2.2, wAli: 0, wCoh: 0, wWander: 1.4, wanderFreq: 0.12 },
    motion: { accel: 1.2, turn: 0.6, agility: 2.8, flapHz: 0.55, drag: 0.28, bankK: 0.5, maxBank: 0.28 },
    avoidance: { timid: 0.24, scare: 0.8, avoidReef: true, margin: 6 },
  },
  ecology: { role: 'grazer', populationCap: 12, basePopulation: 2, radiusK: 0.55 },
  // 自己的通道，不与 turtle 冲突
  simKey: 'hawksbill',
}