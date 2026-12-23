// Procedural sky, weather presets, sky cube for reflections and SH for ambient light.
import * as THREE from 'three';
import { G } from './globals.js';
import { Pass } from './pass.js';
import { COMMON, TARGETS } from './glsl.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const dir = (azDeg, elDeg) => { const a = azDeg * Math.PI / 180, e = elDeg * Math.PI / 180; return V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); };
// All colours linear, radiance in scene units (an overcast zenith is about 1).
export const WEATHER = {
  bedeckt:  { sun: dir(35, 52), sunCol: V(0.26, 0.25, 0.23), sunSoft: 0.6, zenith: V(1.0, 1.08, 1.18), horizon: V(1.15, 1.17, 1.18), glow: V(0.25, 0.23, 0.2), cloud: 1.0, cloudCol: V(1.12, 1.14, 1.18), cloudDark: V(0.62, 0.67, 0.74), fog: 0.0004, fogH: 30, fogCol: V(0.55, 0.61, 0.62), wet: 0.12, exposure: 1.0, wind: 0.5, night: 0 },
  sonne:    { sun: dir(-118, 46), sunCol: V(15.0, 12.8, 9.4), sunSoft: 0.05, zenith: V(0.40, 0.60, 1.00), horizon: V(1.12, 1.20, 1.26), glow: V(2.3, 1.9, 1.3), cloud: 0.42, cloudCol: V(1.9, 1.85, 1.78), cloudDark: V(0.72, 0.78, 0.88), fog: 0.0019, fogH: 16, fogCol: V(0.60, 0.74, 0.80), wet: 0.05, exposure: 1.2, wind: 0.5, night: 0 },
  golden:   { sun: dir(62, 24), sunCol: V(15.5, 9.0, 4.0), sunSoft: 0.05, zenith: V(0.58, 0.68, 0.88), horizon: V(1.55, 1.08, 0.66), glow: V(3.8, 2.1, 0.9), cloud: 0.42, cloudCol: V(1.9, 1.32, 0.88), cloudDark: V(0.60, 0.53, 0.53), fog: 0.0014, fogH: 18, fogCol: V(0.98, 0.84, 0.66), wet: 0.0, exposure: 1.10, wind: 0.45, night: 0 },
  nebel:    { sun: dir(-50, 24), sunCol: V(3.6, 3.2, 2.7), sunSoft: 0.14, zenith: V(0.8, 0.9, 1.02), horizon: V(1.05, 1.08, 1.08), glow: V(0.9, 0.8, 0.6), cloud: 0.85, cloudCol: V(1.05, 1.06, 1.08), cloudDark: V(0.75, 0.79, 0.84), fog: 0.020, fogH: 14, fogCol: V(0.78, 0.84, 0.88), wet: 0.35, exposure: 0.95, wind: 0.15, night: 0 },
  regen:    { sun: dir(20, 55), sunCol: V(0.22, 0.23, 0.25), sunSoft: 0.4, zenith: V(0.50, 0.56, 0.64), horizon: V(0.62, 0.67, 0.72), glow: V(0, 0, 0), cloud: 1.0, cloudCol: V(0.64, 0.70, 0.78), cloudDark: V(0.32, 0.36, 0.42), fog: 0.0075, fogH: 40, fogCol: V(0.42, 0.48, 0.53), wet: 1.0, exposure: 1.25, wind: 0.95, night: 0 },
  nacht:    { sun: dir(-40, 38), sunCol: V(0.085, 0.115, 0.17), sunSoft: 0.06, zenith: V(0.012, 0.020, 0.042), horizon: V(0.022, 0.032, 0.055), glow: V(0.05, 0.06, 0.08), cloud: 0.35, cloudCol: V(0.045, 0.055, 0.075), cloudDark: V(0.010, 0.013, 0.02), fog: 0.004, fogH: 20, fogCol: V(0.016, 0.022, 0.034), wet: 0.1, exposure: 2.3, wind: 0.3, night: 1 },
};

export const SKY_GLSL = /* glsl */`
uniform vec3 uZenith,uHorizon,uGlow,uCloudCol,uCloudDark; uniform float uCloud,uNight,uSkyTime;
vec3 skyColor(vec3 d,vec3 L){
  float y=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-pow(1.-y,3.2)); float s=max(dot(d,L),0.);
  c+=uGlow*(pow(s,6.)*.35+pow(s,48.)*.9);
  if(uNight>0.){ vec3 q=floor(d*220.); float st=hash13(q); c+=vec3(.9,.95,1.)*uNight*smoothstep(.9985,1.,st)*.22*smoothstep(.02,.3,y); c+=vec3(1.,.97,.9)*uNight*smoothstep(.99955,.99968,s)*1.6; }
  if(uCloud>0.){ vec2 p=d.xz/(y+.16)*1.15+uSkyTime*vec2(.004,.002); float n=fbm(p*1.3+fbm(p*.7)*1.6); float n2=fbm(p*1.3+L.xz*.13+fbm(p*.7+L.xz*.1)*1.6);
    float cov=smoothstep(1.02-uCloud*.95,1.32-uCloud*.8,n+.28*uCloud); float lit=saturate(.62+(n-n2)*3.2+pow(s,3.)*.35);
    vec3 cc=mix(uCloudDark,uCloudCol,lit*(.55+.9*(n-.25))); cc+=uGlow*pow(s,9.)*.6*(1.-n); c=mix(c,cc,cov*smoothstep(-.02,.16,d.y+.02)); }
  return max(c,0.);
}`;

export class Sky {
  constructor() {
    this.u = { uZenith: { value: V(1, 1, 1) }, uHorizon: { value: V(1, 1, 1) }, uGlow: { value: V(0, 0, 0) }, uCloudCol: { value: V(1, 1, 1) }, uCloudDark: { value: V(1, 1, 1) }, uCloud: { value: 1 }, uNight: { value: 0 }, uSkyTime: { value: 0 }, uSunDir: G.uSunDir };
    this.cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); this.cube.texture.colorSpace = THREE.NoColorSpace;
    this.small = new THREE.WebGLCubeRenderTarget(16, { type: THREE.FloatType, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.pass = new Pass('skycube', `uniform vec3 uSunDir; uniform int uFace; uniform float uPack; ${SKY_GLSL}
      vec3 fdir(int f,vec2 p){ return normalize(f==0?vec3(1.,-p.y,-p.x):f==1?vec3(-1.,-p.y,p.x):f==2?vec3(p.x,1.,p.y):f==3?vec3(p.x,-1.,-p.y):f==4?vec3(p.x,-p.y,1.):vec3(-p.x,-p.y,-1.)); }
      void main(){ vec3 d=fdir(uFace,uv*2.-1.); vec3 c=skyColor(normalize(vec3(d.x,max(d.y,.0),d.z)),uSunDir); vec3 g=uHorizon*vec3(.10,.09,.06); c=mix(g,c,smoothstep(-.12,.02,d.y)); o=vec4(uPack>0.?envPack(c):c,1.); }`, { ...this.u, uFace: { value: 0 }, uPack: { value: 0 } });
    G.uEnv.value = this.cube.texture; G.uEnvMips.value = 7;
    this.preset = null;
    // background, drawn at the far plane in main, pre and probe passes
    const vs = z => `in vec3 position; uniform mat4 projectionMatrix,viewMatrix; out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=${z}; }`;
    const base = { glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, vertexShader: vs('p.xyww'), toneMapped: false };
    const head = 'precision highp float; in vec3 vD; layout(location=0) out vec4 o; uniform vec3 uSunDir;' + COMMON;
    const main = new THREE.RawShaderMaterial({ ...base, name: 'sky:main', uniforms: this.u, fragmentShader: head + SKY_GLSL + 'void main(){ o=vec4(skyColor(normalize(vD),uSunDir),1.); }' });
    const probe = new THREE.RawShaderMaterial({ ...base, name: 'sky:probe', uniforms: this.u, fragmentShader: head + SKY_GLSL + 'void main(){ o=vec4(envPack(skyColor(normalize(vD),uSunDir)),1.); }' });
    const pre = new THREE.RawShaderMaterial({ ...base, name: 'sky:pre', uniforms: { uSunDir: G.uSunDir, uViewProj: G.uViewProj, uPrevViewProj: G.uPrevViewProj }, fragmentShader: 'precision highp float; precision highp int; in vec3 vD; uniform vec3 uSunDir;' + COMMON + TARGETS + 'uniform mat4 uViewProj,uPrevViewProj; void main(){ vec4 a=uViewProj*vec4(vD,0.),b=uPrevViewProj*vec4(vD,0.); writeNothing(vec3(0.,0.,1.),(a.xy/a.w-b.xy/b.w)*.5); }' });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), main); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000; this.mesh.name = 'sky';
    this.mesh.userData = { mats: { main, pre, probe, shadow: null }, castShadow: false, inProbe: true };
  }
  /** Sets a weather preset (name or object) and rebuilds cube and SH. */
  apply(renderer, preset) {
    const p = typeof preset === 'string' ? WEATHER[preset] : preset; this.preset = p; const u = this.u;
    u.uZenith.value.copy(p.zenith); u.uHorizon.value.copy(p.horizon); u.uGlow.value.copy(p.glow); u.uCloudCol.value.copy(p.cloudCol); u.uCloudDark.value.copy(p.cloudDark); u.uCloud.value = p.cloud; u.uNight.value = p.night;
    G.uSunDir.value.copy(p.sun).normalize(); G.uSunCol.value.copy(p.sunCol); G.uSunSoft.value = p.sunSoft; G.uFogDensity.value = p.fog; G.uFogHeight.value = p.fogH; G.uFogCol.value.copy(p.fogCol); G.uWet.value = p.wet; G.uWind.value.z = p.wind;
    this.pass.u.uPack.value = 0; for (let f = 0; f < 6; f++) { this.pass.u.uFace.value = f; this.pass.render(renderer, this.small, f); }
    this.projectSH(renderer); this.pass.u.uPack.value = 1;
    for (let f = 0; f < 6; f++) { this.pass.u.uFace.value = f; this.pass.render(renderer, this.cube, f); }
    renderer.setRenderTarget(null);
  }
  projectSH(renderer) {
    const n = 16, buf = new Float32Array(n * n * 4), sh = G.uSkySH.value; sh.forEach(v => v.set(0, 0, 0)); let wsum = 0; const c = V(0, 0, 0);
    for (let f = 0; f < 6; f++) {
      renderer.readRenderTargetPixels(this.small, 0, 0, n, n, buf, f);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const px = ((i + 0.5) / n) * 2 - 1, py = ((j + 0.5) / n) * 2 - 1;
        const d = [V(1, -py, -px), V(-1, -py, px), V(px, 1, py), V(px, -1, -py), V(px, -py, 1), V(-px, -py, -1)][f], w = 4 / Math.pow(1 + px * px + py * py, 1.5); d.normalize();
        if (d.y <= 0) continue; // only the sky; mirrored down so that visibility alone decides what a surface receives
        const k = (j * n + i) * 4; c.set(buf[k], buf[k + 1], buf[k + 2]); wsum += 2 * w; this._acc(sh, d, c, w); d.y = -d.y; this._acc(sh, d, c, w);
      }
    }
    sh.forEach(v => v.multiplyScalar((4 * Math.PI) / wsum));
  }
  _acc(sh, d, c, w) {
    const { x, y, z } = d, b = [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)];
    for (let i = 0; i < 9; i++) sh[i].addScaledVector(c, b[i] * w);
  }
}
