import * as THREE from 'three'
import { LIGHT, MAX_OBS, SU, TERRAIN } from './glsl'

export const obsUniform = {
  uObs: { value: Array.from({ length: MAX_OBS }, () => new THREE.Vector4()) },
  uNObs: { value: 0 },
}

export function makeFloorMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...SU, ...obsUniform },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${TERRAIN}
      ${LIGHT}
      uniform float uPix;
      uniform vec4 uObs[${MAX_OBS}];
      uniform int uNObs;
      varying vec3 vW;
      void main(){
        vec2 xz = vW.xz;
        vec2 q = xz / uHalf;
        float sd = shoreField(q);
        float depth = depthAt(sd);

        float n1 = fbm(xz*0.7);
        float n2 = vnoise(xz*7.0);
        float n3 = vnoise(xz*26.0);
        float rip = sin(sd*40.0 + n1*5.5 + sin(xz.x*0.35)*1.3)*0.5 + 0.5;

        vec3 alb = mix(vec3(0.84,0.74,0.56), vec3(0.6,0.52,0.4), smoothstep(0.5,2.6,sd));
        alb *= 0.9 + 0.13*n2 + 0.06*n3;

        // seagrass / algae beds
        float pm = smoothstep(0.56,0.7,fbm(xz*0.22+7.0)) * smoothstep(0.5,1.4,sd) * (1.0 - smoothstep(2.3,3.0,sd));
        alb = mix(alb, vec3(0.15,0.26,0.11)*(0.8+0.4*n2), pm*0.75);

        // reef bed + soft ambient occlusion / cast shadow from reef objects
        float occ = 0.0, bed = 0.0;
        vec2 sOff = -uSunDir.xz / uSunDir.y;
        for(int i=0;i<${MAX_OBS};i++){
          if(i>=uNObs) break;
          vec4 o = uObs[i];
          float d = length(xz - o.xy);
          bed = max(bed, smoothstep(o.z*2.1, o.z*0.7, d));
          vec2 sc = o.xy + sOff * o.w;
          float ds = length(xz - sc);
          occ = max(occ, smoothstep(o.z*1.35, o.z*0.5, ds) * 0.6);
          occ = max(occ, smoothstep(o.z*1.25, o.z*0.9, d) * 0.35);
        }
        alb = mix(alb, vec3(0.30,0.27,0.22)*(0.8+0.4*n2), bed*0.5);
        alb *= 1.0 - occ*0.65;

        // dry beach
        float dry = smoothstep(0.04, -0.03, sd);
        vec3 dryCol = vec3(0.97,0.91,0.78) * (0.95 + 0.07*n2 + 0.04*n3);
        dryCol *= 0.97 + 0.04*sin((q.x+q.y)*70.0 + n1*9.0);
        float peb = step(0.992, hash12(floor(xz*18.0)));
        dryCol = mix(dryCol, vec3(0.62,0.55,0.46), peb*0.6);
        alb = mix(alb, dryCol, dry);

        // sand relief from screen-space derivatives
        float h = rip*0.35*(1.0-smoothstep(1.4,3.0,sd)) + n2*0.18 + n3*0.08;
        vec3 N = normalize(vec3(-dFdx(h)/uPix*0.35, 1.0, dFdy(h)/uPix*0.35));

        float wetMask = smoothstep(-0.02, 0.1, sd);
        vec3 col = shade(alb, N, vec3(xz.x, -depth, xz.y), depth, wetMask);
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
}

export type DecorMat = 'rock' | 'coral' | 'grass'

export function makeDecorMaterial(kind: DecorMat) {
  const sway = kind === 'grass'
  return new THREE.ShaderMaterial({
    defines: sway ? { SWAY: '1' } : kind === 'coral' ? { CORAL: '1' } : {},
    uniforms: { ...SU },
    side: sway ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vAO; varying vec3 vL;
      void main(){
        vec3 p = position;
        #ifdef SWAY
          float h = p.y;
          vec4 ip = instanceMatrix[3];
          float ph = ip.x*0.7 + ip.z*0.9;
          p.xz += vec2(sin(uTime*1.3 + ph + h*2.0), cos(uTime*1.1 + ph*1.3 + h*1.5)) * 0.09 * h * h;
        #endif
        vec4 w = instanceMatrix * vec4(p, 1.0);
        vN = normalize(mat3(instanceMatrix) * normal);
        vW = w.xyz;
        vCol = instanceColor;
        vAO = mix(0.5, 1.0, smoothstep(0.0, 0.7, position.y));
        vL = position;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${TERRAIN}
      ${LIGHT}
      varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vAO; varying vec3 vL;
      void main(){
        vec3 N = normalize(vN);
        if(!gl_FrontFacing) N = -N;
        float depth = -vW.y;
        float n = vnoise(vL.xz*9.0 + vL.y*6.0);
        vec3 alb = vCol * (0.78 + 0.45*n) * vAO;
        #ifdef CORAL
          alb = pow(alb, vec3(0.78)) * 1.3;
        #endif
        #ifdef SWAY
          alb *= mix(0.55, 1.25, clamp(vL.y/1.2, 0.0, 1.0));
        #endif
        vec3 col = shade(alb, N, vW, depth, 1.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
}
