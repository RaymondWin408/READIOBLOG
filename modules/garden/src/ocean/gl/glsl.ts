import * as THREE from 'three'

/** Uniforms shared by every underwater material (same {value} objects => updated once per frame). */
export const SU = {
  uTime: { value: 0 },
  uHalf: { value: new THREE.Vector2(30, 17) },
  uPix: { value: 0.03 },
  uSunDir: { value: new THREE.Vector3(-0.35, 0.85, -0.3).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.96, 0.86) },
  uSunI: { value: 1.1 },
  uAmbient: { value: new THREE.Color(0.25, 0.34, 0.38) },
  uShallow: { value: new THREE.Color(0.1, 0.62, 0.6) },
  uDeep: { value: new THREE.Color(0.02, 0.14, 0.32) },
  uAbsorb: { value: new THREE.Vector3(0.28, 0.085, 0.045) },
  uCaust: { value: 1 },
  uNight: { value: 0 },
  uCI: { value: 4 },
}

export const TERRAIN = /* glsl */ `
uniform vec2 uHalf;
float shoreField(vec2 q){
  return q.x+q.y+1.22+0.07*sin(q.y*9.0+1.3)+0.05*sin(q.x*13.0+0.5)+0.03*sin((q.x-q.y)*25.0);
}
float depthAt(float sd){
  float t = smoothstep(0.0, 2.6, max(sd, 0.0));
  return 0.12 + 10.0*pow(t, 1.35);
}
`

export const LIGHT = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunI;
uniform vec3 uAmbient;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uAbsorb;
uniform float uCaust;
uniform float uNight;
uniform int uCI;

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash12(i), b=hash12(i+vec2(1.0,0.0)), c=hash12(i+vec2(0.0,1.0)), d=hash12(i+vec2(1.0,1.0));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=0.5; } return s; }

// tiling caustic network (after the well-known "water caustic" construction)
float caustic(vec2 w, float t){
  const float TAU = 6.28318530718;
  vec2 p = mod(w/9.0*TAU, TAU) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for(int n=0;n<6;n++){
    if(n>=uCI) break;
    float tt = t*(1.0-(3.5/float(n+1)));
    i = p + vec2(cos(tt-i.x)+sin(tt+i.y), sin(tt-i.y)+cos(tt+i.x));
    c += 1.0/length(vec2(p.x/(sin(i.x+tt)/inten), p.y/(cos(i.y+tt)/inten)));
  }
  c /= float(uCI);
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.6);
}

vec3 shade(vec3 alb, vec3 N, vec3 wp, float depth, float cm){
  float ndl = max(dot(N, uSunDir), 0.0);
  float cs = uCaust * caustic(wp.xz, uTime*0.5+23.0) * exp(-depth*0.09) * cm;
  vec3 Ts = exp(-uAbsorb*depth*0.7);
  vec3 lit = (uAmbient*(0.55+0.45*N.y) + uSunColor*uSunI*ndl*(0.6 + cs*1.9)) * Ts;
  vec3 Tv = exp(-uAbsorb*depth);
  vec3 direct = alb*lit*Tv;
  vec3 scat = mix(uShallow, uDeep, 1.0-exp(-depth*0.25));
  return mix(direct, scat, 1.0-exp(-depth*0.16));
}
`

export const MAX_OBS = 64
