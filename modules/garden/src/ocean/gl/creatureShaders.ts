import * as THREE from 'three'
import { LIGHT, SU, TERRAIN } from './glsl'
import type { ModelKey } from '../../species/types'

/**
 * ⚠️ 这里是**按 modelKey 分支**，不是按物种。
 * 同一 modelKey 的两个物种（例如玳瑁与绿蠵龟）会走完全相同的 deform + surface，
 * 也就是长得一模一样 —— 这是设计，不是 bug。`visual.palette` 阶段 A 只是元数据，
 * 没进 shader；要真颜色得先给 iC 之外加一路 palette 通道（阶段 B）。
 */

const VS_HEAD = /* glsl */ `
${TERRAIN}
uniform vec3 uSunDir;
attribute vec4 iA; // x, y(-depth), z, scale
attribute vec4 iB; // dir.x, dir.z, bank, phase
attribute vec4 iC; // tint rgb, activity
attribute vec4 iD; // kind, selected, grow, seed
attribute vec4 aInfo;
attribute vec3 aJoint;
varying vec3 vRest;
varying vec3 vN;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec4 vC;
varying vec4 vD;
varying float vDepth;
varying float vDD;
float gPh; float gAct; float gSeed; vec4 gInfo; vec3 gJoint;
`

const VS_MAIN = /* glsl */ `
void main(){
  gPh = iB.w; gAct = iC.w; gSeed = iD.x; gInfo = aInfo; gJoint = aJoint;
  vec3 p0 = position;
  vec3 p = deform(p0);
  vec3 n = normal;
#ifdef FDN
  if(gInfo.x < 0.5){
    float e = 0.02;
    vec3 tx = deform(p0 + vec3(e,0.0,0.0)) - p;
    vec3 tz = deform(p0 + vec3(0.0,0.0,e)) - p;
    vec3 nd = normalize(cross(tz, tx));
    n = normalize(n + (nd - vec3(0.0,1.0,0.0)));
  }
#endif
  float cb = cos(iB.z), sb = sin(iB.z);
  p = vec3(p.x, p.y*cb - p.z*sb, p.y*sb + p.z*cb);
  n = vec3(n.x, n.y*cb - n.z*sb, n.y*sb + n.z*cb);
  p *= iA.w * iD.z;
  vec2 d = iB.xy;
  vec3 w  = vec3(p.x*d.x - p.z*d.y, p.y, p.x*d.y + p.z*d.x);
  vec3 nw = vec3(n.x*d.x - n.z*d.y, n.y, n.x*d.y + n.z*d.x);
  vec3 wp = vec3(iA.x, iA.y, iA.z) + w;
  vDD = 0.0;
#ifdef SHADOW
  float ld = depthAt(shoreField(wp.xz / uHalf));
  float hh = max(wp.y + ld, 0.0);
  wp.xz -= uSunDir.xz / uSunDir.y * hh;
  wp.y = -11.9;
  vDD = hh;
#endif
  vRest = p0; vWorld = wp; vN = nw; vInfo = aInfo; vC = iC; vD = iD; vDepth = -iA.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`

const FS_HEAD = /* glsl */ `
${TERRAIN}
${LIGHT}
varying vec3 vRest;
varying vec3 vN;
varying vec3 vWorld;
varying vec4 vInfo;
varying vec4 vC;
varying vec4 vD;
varying float vDepth;
varying float vDD;

float band(float x, float x0, float w){ return smoothstep(w + 0.012, w, abs(x - x0)); }
vec3 finish(vec3 col, vec3 N){
  vec3 H = normalize(uSunDir + vec3(0.0,1.0,0.0));
  float spec = pow(max(dot(N, H), 0.0), 48.0) * 0.22 * uSunI * exp(-vDepth*0.4);
  col += uSunColor * spec;
  col = mix(col, vec3(1.0,0.93,0.7), vD.y * (0.10 + 0.06*sin(uTime*4.0)));
  return col;
}
`

const FS_MAIN = /* glsl */ `
void main(){
#ifdef SHADOW
  vec3 N = normalize(vN);
  float sdf = shoreField(vWorld.xz / uHalf);
  float beach = smoothstep(0.0, 0.08, sdf);
  float a = exp(-vDD*0.16) * 0.34 * beach * smoothstep(0.05, 0.6, abs(N.y)) * SHADOW_A;
  gl_FragColor = vec4(0.0, 0.025, 0.06, a);
#else
  surface();
#endif
}
`

const DEFORM: Record<ModelKey, string> = {
  manta: /* glsl */ `
vec3 deform(vec3 p){
  if(gInfo.x < 0.5){
    float a = abs(p.z);
    float amp = 0.52*gAct + 0.07;
    float th = amp * sin(gPh - a*1.7 - p.x*0.9) * pow(a, 1.1);
    p.y += a * sin(th) * 0.95;
    p.z = sign(p.z) * a * cos(th);
    p.x -= 0.07 * abs(th) * a;
    p.y += 0.07*gAct*a*clamp(0.25 - p.x, 0.0, 1.0)*sin(gPh - a*1.7 - p.x*4.0 + 1.0);
  } else {
    float u = gInfo.y;
    p.z += sin(gPh*0.5 - u*5.0) * u * 0.2 * (0.6 + 0.4*gAct);
    p.y += 0.04 * sin(gPh*0.5 - u*5.0 + 1.0) * u;
  }
  return p;
}`,
  ray: /* glsl */ `
vec3 deform(vec3 p){
  if(gInfo.x < 0.5){
    float a = abs(p.z);
    float w = sin(gPh - p.x*5.5 - a*0.8);
    p.y += 0.2*(0.35 + 0.65*gAct) * w * pow(a, 1.2);
    p.z *= 1.0 - 0.05*gAct*w*a;
  } else {
    float u = gInfo.y;
    p.z += sin(gPh*0.8 - u*6.0) * u * 0.22;
    p.y += 0.03 * sin(gPh*0.8 - u*6.0 + 1.0) * u;
  }
  return p;
}`,
  fish: /* glsl */ `
vec3 deform(vec3 p){
  float k = floor(gSeed*5.0);
  float hs = (k > 0.5 && k < 2.5) ? 1.22 : ((k > 2.5 && k < 3.5) ? 1.3 : 1.0);
  p.y *= hs;
  if(gInfo.x < 0.5 && k < 0.5) p.z *= 1.12;
  float bend = 0.05 + 0.11*gAct;
  float w = pow(clamp(0.45 - p.x, 0.0, 1.5)/0.95, 1.7);
  p.z += bend * w * sin(gPh - p.x*5.5);
  p.z += 0.012 * sin(gPh - 2.0) * (1.0 - w);
  if(gInfo.x > 2.5){
    float side = gInfo.x > 3.5 ? 1.0 : -1.0;
    p.z += side * 0.035 * (0.5 + 0.5*sin(gPh*0.6 + (side > 0.0 ? 0.0 : 1.4)));
  }
  return p;
}`,
  turtle: /* glsl */ `
vec3 deform(vec3 p){
  int limb = int(gInfo.x + 0.5);
  if(limb == 1){
    p.z += 0.03 * sin(gPh*0.5) * (p.x - 0.4);
    p.y += 0.012 * sin(gPh);
  } else if(limb >= 2 && limb <= 5){
    float side = sign(gJoint.z);
    bool front = limb <= 3;
    float ph = gPh + (front ? 0.0 : (side > 0.0 ? 1.6 : 4.7));
    float swing = (front ? 0.62 : 0.32) * sin(ph) * (0.35 + 0.65*gAct);
    float flap  = (front ? 0.5 : 0.22) * cos(ph) * (0.35 + 0.65*gAct);
    vec3 r = p - gJoint;
    float cs = cos(swing*side), sn = sin(swing*side);
    vec3 r2 = vec3(r.x*cs - r.z*sn, r.y, r.x*sn + r.z*cs);
    r2.y += length(vec2(r.x, r.z)) * sin(flap);
    p = gJoint + r2;
  } else if(limb == 6){
    p.z += 0.03 * sin(gPh*0.8) * (-p.x - 0.5);
  }
  p.z += 0.008 * sin(gPh) * p.x;
  return p;
}`,
  jelly: /* glsl */ `
vec3 deform(vec3 p){
  float c = sin(gPh);
  if(gInfo.x < 0.5){
    float bt = gInfo.y;
    float rs = 1.0 - 0.17*c*(0.3 + 0.7*bt);
    p.xz *= rs;
    p.y *= 1.0 + 0.30*c*(1.0 - 0.5*bt);
    p.y += 0.08*c*bt;
    p.y += 0.02*sin(atan(p.z, p.x)*8.0 + gPh*2.0)*bt*bt;
  } else {
    float u = gInfo.y;
    float k = gInfo.w;
    float rimScale = 1.0 - 0.17*c;
    p.xz *= mix(rimScale, 1.0, u);
    vec2 dir = normalize(p.xz + 1e-4);
    vec2 lat = vec2(-dir.y, dir.x);
    float sw = sin(gPh*0.45 - u*5.0 + k*1.7);
    p.xz += lat * sw * 0.10 * u;
    p.xz += dir * c * 0.06 * u;
    p.x -= u*u*0.25*(0.4 + 0.6*gAct);
  }
  return p;
}`,
}

const SURFACE: Record<ModelKey, string> = {
  manta: /* glsl */ `
void surface(){
  vec3 N = normalize(vN);
  bool front = gl_FrontFacing;
  if(!front) N = -N;
  vec3 r = vRest;
  float a = abs(r.z);
  vec3 alb;
  if(front){
    vec3 black = vec3(0.03, 0.036, 0.048);
    float e1 = length((vec2(r.x-0.08, a-0.22))/vec2(0.2,0.14));
    float p1 = smoothstep(1.0,0.78,e1) * smoothstep(0.03,0.08,a);
    float mott = vnoise(r.xz*22.0);
    p1 *= 0.85 + 0.15*mott;
    alb = mix(black, vec3(0.92,0.94,0.95), p1*0.95*step(vInfo.x, 0.5));
    alb += vec3(0.0,0.012,0.03) * (1.0 - N.y);
  } else {
    float spots = smoothstep(0.7,0.74,vnoise(r.xz*14.0)) * smoothstep(0.55,0.1,a) * 0.6;
    alb = mix(vec3(0.86,0.88,0.9), vec3(0.28,0.3,0.34), spots);
    alb = mix(alb, vec3(0.22,0.24,0.28), smoothstep(0.78,1.0,a)*0.6);
  }
  alb *= vC.rgb;
  vec3 col = shade(alb, N, vWorld, vDepth, 1.0);
  gl_FragColor = vec4(finish(col, N), 1.0);
}`,
  ray: /* glsl */ `
void surface(){
  vec3 N = normalize(vN);
  bool front = gl_FrontFacing;
  if(!front) N = -N;
  vec3 r = vRest;
  vec3 alb;
  if(front){
    float m = fbm(r.xz*9.0);
    alb = mix(vec3(0.44,0.35,0.24), vec3(0.62,0.5,0.34), m);
    float sp = smoothstep(0.72,0.76,vnoise(r.xz*17.0));
    alb = mix(alb, vec3(0.28,0.55,0.85), sp*0.8*step(vInfo.x,0.5));
    float eye = smoothstep(0.05,0.03,length(vec2(r.x-0.46, abs(r.z)-0.16)));
    alb = mix(alb, vec3(0.02), eye*step(vInfo.x,0.5));
    float spir = smoothstep(0.05,0.03,length(vec2(r.x-0.36, abs(r.z)-0.2)));
    alb = mix(alb, vec3(0.1,0.08,0.06), spir*0.8*step(vInfo.x,0.5));
    if(vInfo.x > 0.5) alb = mix(vec3(0.3,0.24,0.17), vec3(0.18,0.14,0.1), vInfo.y);
  } else {
    alb = vec3(0.86,0.84,0.78);
  }
  alb *= vC.rgb;
  vec3 col = shade(alb, N, vWorld, vDepth, 1.0);
  gl_FragColor = vec4(finish(col, N), 1.0);
}`,
  fish: /* glsl */ `
void surface(){
  vec3 N = normalize(vN);
  if(!gl_FrontFacing) N = -N;
  vec3 r = vRest;
  float kind = floor(vD.x*5.0);
  float part = vInfo.x;
  float x = r.x;
  float az = abs(r.z);
  vec3 col;
  if(kind < 0.5){
    col = vec3(1.0,0.42,0.06);
    if(part < 0.5){
      float b1 = band(x,0.2,0.05), b2 = band(x,-0.12,0.045);
      float e1 = smoothstep(0.075,0.05,abs(x-0.2)) - b1;
      float e2 = smoothstep(0.07,0.047,abs(x+0.12)) - b2;
      col = mix(col, vec3(0.02), clamp(e1+e2,0.0,1.0)*0.9);
      col = mix(col, vec3(0.97,0.95,0.92), max(b1,b2));
    } else col = mix(col, vec3(0.05,0.03,0.02), smoothstep(0.55,1.0,vInfo.y)*0.8);
  } else if(kind < 1.5){
    col = vec3(0.05,0.24,0.86);
    if(part < 0.5){
      float dark = smoothstep(0.06,0.0,az-0.012-0.05*(0.2-x)) * smoothstep(-0.38,-0.1,x) * smoothstep(0.35,0.1,x);
      col = mix(col, vec3(0.01,0.02,0.07), dark*0.9);
    } else if(part < 1.5) col = vec3(1.0,0.86,0.1);
  } else if(kind < 2.5){
    col = vec3(1.0,0.84,0.05) * (0.92 + 0.12*smoothstep(0.0,0.1,az));
    if(part > 0.5 && part < 1.5) col = vec3(1.0,0.95,0.55);
  } else if(kind < 3.5){
    col = mix(vec3(0.97,0.95,0.88), vec3(1.0,0.8,0.1), smoothstep(0.0,-0.22,x));
    if(part < 0.5){
      float b = band(x,0.28,0.028);
      float ed = smoothstep(0.065,0.04,abs(x-0.28)) - b;
      col = mix(col, vec3(1.0), ed*0.8);
      col = mix(col, vec3(0.02), b);
    } else if(part < 1.5) col = vec3(1.0,0.82,0.15);
  } else {
    col = mix(vec3(0.1,0.72,0.62), vec3(0.18,0.42,0.86), smoothstep(-0.3,0.3,x));
    col += vec3(0.1,0.08,-0.05)*(1.0-N.y);
    if(part > 0.5 && part < 1.5) col = mix(col, vec3(0.05,0.1,0.2), smoothstep(0.6,1.0,vInfo.y));
  }
  float eye = smoothstep(0.04,0.024,length(vec2(x-0.37, az-0.082)));
  col = mix(col, vec3(0.02), eye*step(part,0.5));
  col *= 0.82 + 0.18*N.y;
  col *= vC.rgb;
  col = shade(col, N, vWorld, vDepth, 1.0);
  gl_FragColor = vec4(finish(col, N), 1.0);
}`,
  turtle: /* glsl */ `
void surface(){
  vec3 N = normalize(vN);
  if(!gl_FrontFacing) N = -N;
  vec3 r = vRest;
  float limb = vInfo.x;
  vec3 alb;
  if(limb < 0.5){
    vec2 p = r.xz * vec2(1.0,1.15) * 7.5;
    vec2 ip = floor(p), fp = fract(p);
    float md = 8.0, md2 = 8.0; vec2 id = vec2(0.0);
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash12(ip+g), hash12(ip+g+17.3));
      vec2 dd = g + 0.5 + 0.4*(o-0.5) - fp;
      float d = dot(dd,dd);
      if(d < md){ md2 = md; md = d; id = ip+g; } else if(d < md2) md2 = d;
    }
    float edge = smoothstep(0.0, 0.08, sqrt(md2) - sqrt(md));
    float h = hash12(id);
    vec3 scute = mix(vec3(0.30,0.24,0.10), vec3(0.50,0.4,0.18), h);
    scute *= 0.85 + 0.3*fbm(r.xz*30.0);
    alb = mix(vec3(0.09,0.07,0.04), scute, edge);
    float rim = smoothstep(0.86, 1.0, length(r.xz / vec2(0.5,0.42)));
    alb = mix(alb, vec3(0.5,0.45,0.28), rim*0.7);
  } else {
    float m = vnoise(r.xz*40.0);
    alb = mix(vec3(0.40,0.45,0.28), vec3(0.58,0.55,0.36), m);
    if(limb > 1.5 && limb < 5.5) alb = mix(alb, vec3(0.7,0.66,0.45), smoothstep(0.7,1.0,length(vRest.xz - vec2(0.0))*0.0 + m)*0.3);
    if(limb < 1.5){
      float eye = smoothstep(0.03,0.018,length(vec2(r.x-0.65, abs(r.z)-0.055)));
      alb = mix(alb, vec3(0.02), eye);
    }
  }
  alb *= vC.rgb;
  vec3 col = shade(alb, N, vWorld, vDepth, 1.0);
  gl_FragColor = vec4(finish(col, N), 1.0);
}`,
  jelly: /* glsl */ `
void surface(){
  vec3 N = normalize(vN);
  if(!gl_FrontFacing) N = -N;
  float part = vInfo.x;
  vec3 base = vC.rgb;
  float fres = pow(1.0 - abs(N.y), 1.5);
  float alpha;
  vec3 alb = base;
  if(part < 0.5){
    float r = length(vRest.xz);
    float ang = atan(vRest.z, vRest.x);
    alpha = 0.16 + 0.5*fres;
    alpha += pow(abs(sin(ang*8.0)), 24.0) * smoothstep(0.15,0.9,r) * 0.12;
    float ring = smoothstep(0.1, 0.0, abs(r - 0.36*(1.0 + 0.12*cos(4.0*ang + 0.4))));
    alpha += ring*0.38;
    alb = mix(base, vec3(1.0,0.5,0.66), ring*0.7);
    alpha += smoothstep(0.92,1.0,r)*0.16;
  } else if(part < 1.5){
    alpha = 0.42; alb = base*1.04 + 0.05;
  } else {
    alpha = 0.55*(1.0 - vInfo.y*0.55); alb = base*1.1;
  }
  vec3 col = shade(alb, vec3(0.0,1.0,0.0)*0.7 + N*0.3, vWorld, vDepth, 0.7);
  col = mix(col, alb*1.15, 0.28);
  vec3 glowC = mix(vec3(0.25,0.85,1.0), vec3(0.7,0.4,1.0), base.r - base.g + 0.5);
  col += uNight * glowC * (0.18 + 0.7*fres + (part < 0.5 ? 0.25 : 0.35)) * 0.9;
  alpha = clamp(alpha + uNight*0.12*fres, 0.0, 0.92);
  col = mix(col, vec3(1.0,0.93,0.7), vD.y*0.1);
  gl_FragColor = vec4(col, alpha);
}`,
}

const FDN: ModelKey[] = ['manta', 'ray']

/** 着色按 modelKey 选分支：同 modelKey 的物种必然同色（palette 阶段 B 才接） */
export function makeCreatureMaterial(modelKey: ModelKey, shadow: boolean) {
  const defines: Record<string, string> = {}
  if (FDN.includes(modelKey)) defines.FDN = '1'
  if (shadow) {
    defines.SHADOW = '1'
    defines.SHADOW_A = modelKey === 'jelly' ? '0.42' : modelKey === 'fish' ? '0.8' : '1.0'
  }
  const m = new THREE.ShaderMaterial({
    defines,
    uniforms: { ...SU },
    vertexShader: VS_HEAD + DEFORM[modelKey] + VS_MAIN,
    fragmentShader: FS_HEAD + SURFACE[modelKey] + FS_MAIN,
    side: THREE.DoubleSide,
    transparent: shadow || modelKey === 'jelly',
    depthWrite: !(shadow || modelKey === 'jelly'),
  })
  return m
}
