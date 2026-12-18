import * as THREE from 'three'
import { LIGHT, SU, TERRAIN } from './glsl'

export const FULLSCREEN_VS = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

/** Damped wave equation; state = (height, previous height). */
export function makeRippleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tPrev: { value: null as THREE.Texture | null },
      uTexel: { value: new THREE.Vector2(1 / 256, 1 / 144) },
      uDamp: { value: 0.993 },
      uAsp: { value: 1.7 },
      uN: { value: 0 },
      uD: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
    },
    vertexShader: FULLSCREEN_VS,
    fragmentShader: /* glsl */ `
      uniform sampler2D tPrev;
      uniform vec2 uTexel;
      uniform float uDamp;
      uniform float uAsp;
      uniform int uN;
      uniform vec4 uD[24];
      varying vec2 vUv;
      void main(){
        vec4 s = texture2D(tPrev, vUv);
        float h = s.r, hp = s.g;
        float n = texture2D(tPrev, vUv + vec2(uTexel.x, 0.0)).r + texture2D(tPrev, vUv - vec2(uTexel.x, 0.0)).r
                + texture2D(tPrev, vUv + vec2(0.0, uTexel.y)).r + texture2D(tPrev, vUv - vec2(0.0, uTexel.y)).r;
        float hn = (n*0.5 - hp) * uDamp;
        vec2 e = min(vUv, 1.0 - vUv);
        hn *= mix(0.85, 1.0, smoothstep(0.0, 0.03, min(e.x, e.y)));
        for(int i=0;i<24;i++){
          if(i>=uN) break;
          vec4 d = uD[i];
          vec2 dv = (vUv - d.xy) * vec2(uAsp, 1.0);
          float q = dot(dv,dv) / (d.z*d.z);
          hn += d.w * exp(-q*1.6);
        }
        gl_FragColor = vec4(clamp(hn, -1.5, 1.5), h, 0.0, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  })
}

/** Final water surface: refraction of the underwater image, shoreline foam, glitter, grading. */
export function makeCompositeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...SU,
      tScene: { value: null as THREE.Texture | null },
      tRipple: { value: null as THREE.Texture | null },
      uRTexel: { value: new THREE.Vector2(1 / 256, 1 / 144) },
      uRes: { value: new THREE.Vector2(1920, 1080) },
      uWaves: { value: 6 },
      uSky: { value: new THREE.Color(0.7, 0.85, 0.95) },
      uGlint: { value: 1 },
      uWaveK: { value: 1 },
      uPt: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
      uPtN: { value: 0 },
    },
    vertexShader: FULLSCREEN_VS,
    fragmentShader: /* glsl */ `
      ${TERRAIN}
      ${LIGHT}
      uniform sampler2D tScene;
      uniform sampler2D tRipple;
      uniform vec2 uRTexel;
      uniform vec2 uRes;
      uniform int uWaves;
      uniform vec3 uSky;
      uniform float uGlint;
      uniform float uWaveK;
      uniform vec4 uPt[8];
      uniform int uPtN;
      varying vec2 vUv;

      const vec4 W[6] = vec4[6](
        vec4(0.3, 0.9, 0.7, 0.060), vec4(2.1, 1.4, 0.9, 0.045), vec4(4.0, 2.0, -1.1, 0.030),
        vec4(5.2, 2.9, 1.3, 0.020), vec4(1.1, 3.6, 1.7, 0.014), vec4(3.3, 4.8, -2.2, 0.010));
      const vec4 FW[4] = vec4[4](
        vec4(0.5, 7.0, 2.3, 0.025), vec4(2.4, 9.5, -2.9, 0.020), vec4(4.1, 12.0, 3.4, 0.016), vec4(5.6, 15.0, -3.9, 0.012));

      vec2 waveGrad(vec2 p, float t, int n){
        vec2 g = vec2(0.0);
        for(int i=0;i<6;i++){
          if(i>=n) break;
          vec4 w = W[i];
          vec2 d = vec2(cos(w.x), sin(w.x));
          g += d * w.w * w.y * cos(dot(d,p)*w.y + t*w.z);
        }
        return g;
      }
      vec2 fineGrad(vec2 p, float t){
        vec2 g = vec2(0.0);
        for(int i=0;i<4;i++){
          vec4 w = FW[i];
          vec2 d = vec2(cos(w.x), sin(w.x));
          g += d * w.w * w.y * cos(dot(d,p)*w.y + t*w.z);
        }
        return g;
      }

      void main(){
        vec2 uv = vUv;
        vec2 xz = vec2((uv.x*2.0-1.0)*uHalf.x, (1.0-uv.y*2.0)*uHalf.y);
        vec2 q = xz / uHalf;
        float t = uTime;
        float sd = shoreField(q);
        float depth = depthAt(sd);

        float along = q.x - q.y;
        float swash = 0.028*sin(t*0.75 + along*7.0) + 0.016*sin(t*1.45 + along*13.0 + 1.3) + 0.012*sin(t*0.33 + along*3.0);
        float sdw = sd + swash;
        float wmask = smoothstep(-0.015, 0.05, sdw);

        // surface slopes: swell + interactive ripples
        vec2 g = waveGrad(xz, t, uWaves) * uWaveK;
        float hL = texture2D(tRipple, uv - vec2(uRTexel.x,0.0)).r;
        float hR = texture2D(tRipple, uv + vec2(uRTexel.x,0.0)).r;
        float hD = texture2D(tRipple, uv - vec2(0.0,uRTexel.y)).r;
        float hU = texture2D(tRipple, uv + vec2(0.0,uRTexel.y)).r;
        vec2 rg = vec2(hR-hL, hU-hD);

        float df = clamp(depth/6.0, 0.12, 1.0);
        vec2 offW = g * df * 0.75;
        vec2 off = vec2(offW.x/(2.0*uHalf.x), -offW.y/(2.0*uHalf.y)) + rg*0.10;

        // 指针水痕：显式同心圆环（最多 8 个落点），半径随时间外扩、幅度随时间衰减，
        // 快划时叠成一串，慢移时只留一圈；和上面的波场模拟叠加，不替换它
        vec2 ringOff = vec2(0.0);
        float ringHi = 0.0;
        float asp = uRes.x / uRes.y;
        for (int i = 0; i < 8; i++) {
          if (i >= uPtN) break;
          vec4 p = uPt[i];
          vec2 dv = (uv - p.xy) * vec2(asp, 1.0);
          float d = length(dv);
          float age = p.z;
          float front = age * 0.11;
          float band = exp(-pow((d - front) / 0.03, 2.0));
          float fade = p.w * exp(-age * 1.9) * smoothstep(0.0, 0.025, d);
          float wv = sin((d - front) * 150.0) * band * fade;
          ringOff += normalize(dv + vec2(1e-5)) * wv * 0.02;
          ringHi += abs(wv) * 0.6;
        }
        off += ringOff;
        off *= wmask;

        vec3 col;
        col.r = texture2D(tScene, uv + off*1.05).r;
        col.g = texture2D(tScene, uv + off).g;
        col.b = texture2D(tScene, uv + off*0.95).b;

        // sky haze on the surface (very subtle)
        col = mix(col, uSky, 0.045*wmask);

        // sun glitter
        vec2 gf = g*1.3 + fineGrad(xz, t) + vec2(rg.x, -rg.y)*3.4;
        vec3 nrm = normalize(vec3(-gf.x, 1.0, -gf.y));
        vec3 H = normalize(uSunDir + vec3(0.0,1.0,0.0));
        float sp = pow(max(dot(nrm, H), 0.0), 7000.0);
        col += uSunColor * sp * uGlint * wmask * 2.2;

        // shoreline: foam, swash lines, wet sand
        float nz = fbm(xz*1.4 + vec2(t*0.08, -t*0.05));
        float band = smoothstep(0.08, 0.0, sdw) * smoothstep(-0.03, 0.006, sdw);
        float lines = smoothstep(0.6, 0.92, sin(sdw*72.0 - t*0.9 + nz*3.5)*0.5+0.5) * smoothstep(0.24, 0.06, sdw) * smoothstep(0.02, 0.08, sdw) * 0.7;
        float foam = clamp(band*(0.6+0.7*nz) + lines*nz, 0.0, 1.0);
        foam *= smoothstep(0.32, 0.62, nz + band*0.5);
        float lum = clamp(dot(uSunColor*uSunI*0.55 + uAmbient*1.1, vec3(0.3333))*1.3 + 0.08, 0.1, 1.0);
        vec3 foamCol = vec3(0.94,0.98,1.0) * lum;
        float wet = smoothstep(0.0, -0.1, sdw) * smoothstep(-0.3, -0.02, sdw);
        col *= 1.0 - wet*0.26;
        col = mix(col, foamCol, foam*0.85);

        // 指针圆环的亮边（细，不铺面）
        col += vec3(0.85, 0.95, 1.0) * min(ringHi, 1.2) * 0.22 * wmask;

        // 指针/生物涟漪：波峰补一层淡蓝高光，让扰动在亮水面上也读得出来（不做大块泛光）
        float rip = clamp(length(rg) * 3.4, 0.0, 1.0);
        col += vec3(0.78, 0.93, 1.0) * rip * rip * 0.10 * wmask;

        // 焦散网纹：两条互相扰动的正弦网格取「节线」当亮线，缓慢漂移；
        // 再用一层低频斑块打散，避免整屏均匀的网格感；浅滩更明显，深水很轻
        vec2 cq = xz * 2.45;
        float w1 = sin(cq.x + sin(cq.y*2.1 + t*0.6)*1.1);
        float w2 = sin(cq.y*1.08 + sin(cq.x*0.85 - t*0.5)*1.1);
        float web = pow(1.0 - abs(w1*w2), 14.0);
        float blotch = 0.5 + 0.5*sin(xz.x*0.21 + t*0.09)*sin(xz.y*0.17 - t*0.06);
        col += vec3(0.62, 0.86, 1.0) * web * (0.25 + 0.75*blotch) * 0.10 * wmask * smoothstep(0.1, 0.5, sd);

        // grade
        float vig = smoothstep(1.35, 0.3, length((uv-0.5)*vec2(uRes.x/uRes.y, 1.0)));
        col *= mix(0.9, 1.0, vig);
        col = mix(col, col*col*(3.0-2.0*col), 0.22);
        col += (hash12(gl_FragCoord.xy + fract(t)*61.0) - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  })
}
