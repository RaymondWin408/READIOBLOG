import * as THREE from 'three'
import gsap from 'gsap'
import { SU } from './glsl'

export type EnvId = 'day' | 'dusk' | 'night'

interface EnvPreset {
  sunDir: [number, number, number]
  sunColor: [number, number, number]
  sunI: number
  ambient: [number, number, number]
  shallow: [number, number, number]
  deep: [number, number, number]
  absorb: [number, number, number]
  caust: number
  night: number
  sky: [number, number, number]
  glint: number
}

export const ENVS: Record<EnvId, EnvPreset> = {
  day: {
    sunDir: [-0.35, 0.86, -0.3],
    sunColor: [1.0, 0.96, 0.86],
    sunI: 1.1,
    ambient: [0.26, 0.36, 0.4],
    shallow: [0.12, 0.66, 0.62],
    deep: [0.015, 0.14, 0.33],
    absorb: [0.28, 0.085, 0.045],
    caust: 1.0,
    night: 0,
    sky: [0.72, 0.87, 0.95],
    glint: 0.9,
  },
  dusk: {
    sunDir: [-0.78, 0.4, -0.45],
    sunColor: [1.0, 0.56, 0.3],
    sunI: 0.95,
    ambient: [0.2, 0.17, 0.3],
    shallow: [0.3, 0.46, 0.5],
    deep: [0.035, 0.07, 0.2],
    absorb: [0.3, 0.1, 0.05],
    caust: 0.75,
    night: 0.1,
    sky: [0.95, 0.62, 0.5],
    glint: 1.5,
  },
  night: {
    sunDir: [-0.3, 0.82, -0.3],
    sunColor: [0.5, 0.62, 0.95],
    sunI: 0.34,
    ambient: [0.06, 0.1, 0.19],
    shallow: [0.03, 0.15, 0.22],
    deep: [0.003, 0.02, 0.075],
    absorb: [0.3, 0.1, 0.05],
    caust: 0.45,
    night: 1,
    sky: [0.12, 0.18, 0.32],
    glint: 0.55,
  },
}

export const EU = {
  uSky: { value: new THREE.Color(0.72, 0.87, 0.95) },
  uGlint: { value: 0.9 },
}

function apply(p: EnvPreset, duration: number) {
  const ease = 'power2.inOut'
  const col = (c: THREE.Color, v: number[]) => gsap.to(c, { r: v[0], g: v[1], b: v[2], duration, ease, overwrite: true })
  col(SU.uSunColor.value, p.sunColor)
  col(SU.uAmbient.value, p.ambient)
  col(SU.uShallow.value, p.shallow)
  col(SU.uDeep.value, p.deep)
  col(EU.uSky.value, p.sky)
  gsap.to(SU.uSunDir.value, { x: p.sunDir[0], y: p.sunDir[1], z: p.sunDir[2], duration, ease, overwrite: true })
  gsap.to(SU.uAbsorb.value, { x: p.absorb[0], y: p.absorb[1], z: p.absorb[2], duration, ease, overwrite: true })
  gsap.to(SU.uSunI, { value: p.sunI, duration, ease, overwrite: true })
  gsap.to(SU.uCaust, { value: p.caust, duration, ease, overwrite: true })
  gsap.to(SU.uNight, { value: p.night, duration, ease, overwrite: true })
  gsap.to(EU.uGlint, { value: p.glint, duration, ease, overwrite: true })
}

export function setEnvironment(id: EnvId, instant = false) {
  apply(ENVS[id], instant ? 0 : 3.2)
  if (instant) {
    SU.uSunDir.value.normalize()
  }
}
