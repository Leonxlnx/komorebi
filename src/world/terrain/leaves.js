// Leaf atlas: outlines and veins are drawn as curves per species, a shader turns them into blades with ridges, puckers and decay.
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial, prepareForBake } from '../../core/bake.js';
import { rng } from '../../core/rng.js';
import { Builder, cedarSpray, tube, twigPath } from './shapes.js';

const S2 = Math.PI / 2, ROW = 256;

/** Simple blade. w: half width, peak: where it is widest, e0/e1: roundness of base and tip, teeth per side. */
function simple({ w, peak = 0.5, e0 = 0.8, e1 = 1.1, teeth = 0, amp = 0, drip = 0, veins = 8, angle = 0.85, sway = 0.02, notch = 0 }, R) {
  const y0 = 0.15, y1 = 0.985, mid = t => sway * Math.sin(t * 3.4 + 0.4), side = [], out = [];
  const width = t => {
    const a = t < peak ? Math.sin(S2 * (t / peak) ** e0) : Math.cos(S2 * ((t - peak) / (1 - peak)) ** e1);
    return w * Math.max(a * (1 - drip * Math.max(0, t - 0.8) * 3), t > 0.8 ? w * 0.35 * (1 - t) * 5 * drip : 0);
  };
  const n = teeth ? teeth * 2 : 34;
  for (const s of [-1, 1]) {
    const line = [];
    for (let i = 0; i <= n; i++) {
      let t = i / n, x = width(t);
      if (teeth && i > 1 && i < n) { x += (i & 1 ? amp : -amp * 0.35) * (0.6 + R() * 0.6) * Math.min(1, x / w * 2); t += (i & 1 ? 0.012 : 0); }
      else if (!teeth) x *= 1 + Math.sin(t * 31 + s) * amp;
      line.push([mid(t) + s * x * (1 + (R() - 0.5) * 0.03), y0 + (y1 - y0) * t - notch * (1 - Math.min(1, t * 9)) * Math.min(1, x / w * 4) * 0.5]);
    }
    side.push(line);
  }
  out.push(...side[0], ...side[1].reverse());
  const v = []; const at = t => [mid(t), y0 + (y1 - y0) * t];
  for (let i = 0; i < 8; i++) v.push([...at(i / 8), ...at((i + 1) / 8), 0.0085 * (1.1 - i / 8), 1]);
  for (const s of [-1, 1]) for (let i = 0; i < veins; i++) {
    const t = 0.05 + 0.86 * ((i + (s > 0 ? 0.3 : 0)) / veins) ** 0.95, p = at(t), x = width(t) * 0.55, up = x / Math.tan(angle) / (y1 - y0), q = [mid(t + up) + s * x, y0 + (y1 - y0) * (t + up)];
    const t2 = Math.min(0.99, t + up * 2.3), e = [mid(t2) + s * width(t2) * 0.93, y0 + (y1 - y0) * t2];
    v.push([...p, ...q, 0.0045, 0.75], [...q, ...e, 0.003, 0.6]);
  }
  return { outline: out, veins: v, stem: [0.0, 0.0, mid(0), y0 + 0.02, 0.0085] };
}

/** Maple: seven pointed lobes around the stem. */
function maple({ lobes = 7, spread = 2.15, depth = 0.4, fat = 0.24 }, R) {
  const c = [0, 0.34], out = [], v = [], len = i => { const a = Math.abs(i - (lobes - 1) / 2) / ((lobes - 1) / 2); return 0.63 * (1 - 0.5 * a ** 1.6); };
  const dir = i => (i / (lobes - 1) - 0.5) * 2 * spread, P = (a, r) => [c[0] + Math.sin(a) * r * 0.82, c[1] + Math.cos(a) * r];
  out.push([0.012, c[1] - 0.05]); out.unshift([-0.012, c[1] - 0.05]);
  const ring = [];
  for (let i = 0; i < lobes; i++) {
    const a = dir(i) + (R() - 0.5) * 0.06, l = len(i) * (0.95 + R() * 0.1), da = spread / (lobes - 1), n = 6;
    for (let k = 1; k <= n; k++) { const t = k / n, r = l * (depth + (1 - depth) * t), f = Math.sin(Math.PI * Math.min(1, 0.32 + t * 0.68)) ** 0.8 * fat * l / r; ring.push(P(a - Math.min(da, f), r * (k < n ? 1 : 1))); if (k < n) ring.push(P(a - Math.min(da, f) * 0.86, r + 0.004)); }
    for (let k = n - 1; k >= 1; k--) { const t = k / n, r = l * (depth + (1 - depth) * t), f = Math.sin(Math.PI * Math.min(1, 0.32 + t * 0.68)) ** 0.8 * fat * l / r; ring.push(P(a + Math.min(da, f) * 0.86, r + 0.004)); ring.push(P(a + Math.min(da, f), r)); }
    if (i < lobes - 1) ring.push(P(a + da, Math.min(l, len(i + 1)) * depth * 0.86));
    v.push([...c, ...P(a, l * 0.5), 0.0065, 1], [...P(a, l * 0.5), ...P(a, l * 0.97), 0.0045, 0.9]);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const t = 0.38 + k * 0.14; v.push([...P(a, l * t), ...P(a + s * 0.17 * (1.25 - t), l * (t + 0.13)), 0.0026, 0.55]); }
  }
  return { outline: [[-0.012, c[1] - 0.05], ...ring, [0.012, c[1] - 0.05]], veins: v, stem: [0.05, 0, 0, c[1], 0.008] };
}

/** Ragged piece of a broken leaf. */
function fragment(o, R) { const s = simple(o, R), cut = 0.42; s.outline = s.outline.filter(p => p[1] > cut + Math.sin(p[0] * 40) * 0.03).map(p => [p[0] * 1.15, p[1]]); const e = s.outline, a = e[e.length - 1], b = e[0]; for (let i = 1; i < 9; i++) { const t = i / 9; e.push([a[0] + (b[0] - a[0]) * t, a[1] + (R() - 0.35) * 0.11]); } s.stem = [0, 0.5, 0, 0.6, 0.004]; return s; }

// Real lengths in metres. half: the blade fits into this half width of the card. decay: spots and frayed edges, lace: only the vein net is left.
export const LEAVES = [
  { id: 'konara', size: 0.105, half: 0.26, shape: r => simple({ w: 0.215, peak: 0.6, e0: 1.05, e1: 1.6, teeth: 10, amp: 0.026, veins: 9 }, r), decay: 0.25 },
  { id: 'konaraOld', size: 0.1, half: 0.26, shape: r => simple({ w: 0.205, peak: 0.6, e0: 1.0, e1: 1.6, teeth: 9, amp: 0.026, veins: 8, sway: -0.035 }, r), decay: 0.8 },
  { id: 'buna', size: 0.075, half: 0.24, shape: r => simple({ w: 0.205, peak: 0.44, e0: 0.8, e1: 1.1, amp: 0.05, veins: 9, angle: 0.75, sway: 0.03 }, r), decay: 0.2 },
  { id: 'bunaOld', size: 0.072, half: 0.24, shape: r => simple({ w: 0.195, peak: 0.45, e0: 0.75, e1: 1.05, amp: 0.06, veins: 8, sway: -0.035 }, r), decay: 0.7 },
  { id: 'momiji', size: 0.075, half: 0.5, shape: r => maple({}, r), decay: 0.15 },
  { id: 'momijiOld', size: 0.08, half: 0.5, shape: r => maple({ lobes: 7, spread: 2.0, depth: 0.45, fat: 0.27 }, r), decay: 0.6 },
  { id: 'sakura', size: 0.095, half: 0.21, shape: r => simple({ w: 0.185, peak: 0.5, e0: 0.78, e1: 1.0, teeth: 20, amp: 0.010, drip: 1, veins: 8 }, r), decay: 0.3 },
  { id: 'sakuraOld', size: 0.09, half: 0.21, shape: r => simple({ w: 0.18, peak: 0.52, e0: 0.78, e1: 1.0, teeth: 18, amp: 0.012, drip: 0.8, veins: 7, sway: 0.05 }, r), decay: 0.95 },
  { id: 'kuri', size: 0.15, half: 0.16, shape: r => simple({ w: 0.125, peak: 0.45, e0: 0.6, e1: 1.05, teeth: 17, amp: 0.012, veins: 13, angle: 0.95, sway: 0.03 }, r), decay: 0.35 },
  { id: 'hoo', size: 0.2, half: 0.25, shape: r => simple({ w: 0.225, peak: 0.62, e0: 1.1, e1: 1.7, amp: 0.025, veins: 14, angle: 1.0 }, r), decay: 0.5 },
  { id: 'katsura', size: 0.062, half: 0.31, shape: r => simple({ w: 0.27, peak: 0.36, e0: 0.55, e1: 1.2, amp: 0.035, veins: 5, angle: 0.65, notch: 0.12 }, r), decay: 0.25 },
  { id: 'piece', size: 0.055, half: 0.27, shape: r => fragment({ w: 0.19, peak: 0.55, e1: 1.3, teeth: 8, amp: 0.028, veins: 8 }, r), decay: 0.9 },
  { id: 'lace', size: 0.08, half: 0.24, shape: r => simple({ w: 0.21, peak: 0.48, e0: 0.8, e1: 1.1, amp: 0.03, veins: 10 }, r), decay: 0.9, lace: 1 },
  { id: 'sugiA', size: 0.17, half: 0.36, spray: 1 }, { id: 'sugiB', size: 0.13, half: 0.36, spray: 2 }, { id: 'sugiC', size: 0.21, half: 0.36, spray: 3 },
];
export const LAYER_OF = Object.fromEntries(LEAVES.map((l, i) => [l.id, i]));

// Linear albedo of dead leaves. The baked pattern has a mean of about PATTERN, so its pale veins keep headroom; divide by it.
export const PATTERN = 0.64;
export const TINTS = {
  tan: [0.385, 0.285, 0.205], pale: [0.450, 0.362, 0.280], orange: [0.390, 0.218, 0.120], rust: [0.285, 0.160, 0.104], brown: [0.225, 0.155, 0.110], dark: [0.092, 0.064, 0.048],
  grey: [0.245, 0.198, 0.158], ochre: [0.410, 0.300, 0.160], olive: [0.175, 0.160, 0.090], black: [0.040, 0.030, 0.024],
};

const BLADE = /* glsl */`
uniform sampler2D tSeg; uniform float uRow,uNO,uNV,uDecay,uLace,uSeed2; uniform vec4 uStem; uniform float uStemW;
float seg(vec2 p,vec2 a,vec2 b,out float t){ vec2 d=b-a; t=clamp(dot(p-a,d)/max(dot(d,d),1e-8),0.,1.); return length(p-a-d*t); }
float outline(vec2 p){ // signed distance, negative inside
  float d=1e9,s=1.; int n=int(uNO); vec2 b=texelFetch(tSeg,ivec2(n-1,int(uRow)*2),0).xy;
  for(int i=0;i<n;i++){ vec2 a=texelFetch(tSeg,ivec2(i,int(uRow)*2),0).xy; float t; d=min(d,seg(p,a,b,t)); bvec3 c=bvec3(p.y>=a.y,p.y<b.y,(b.x-a.x)*(p.y-a.y)>(b.y-a.y)*(p.x-a.x)); if(all(c)||all(not(c))) s=-s; b=a; }
  return s*d; }
vec2 veins(vec2 p){ // x: ridge height, y: distance to the closest vein
  float r=0.,dm=1.; for(int i=0;i<int(uNV);i++){ vec4 a=texelFetch(tSeg,ivec2(i*2,int(uRow)*2+1),0), w=texelFetch(tSeg,ivec2(i*2+1,int(uRow)*2+1),0); float t; float d=seg(p,a.xy,a.zw,t); r=max(r,w.y*exp(-sq(d/w.x)*1.4)); dm=min(dm,d); }
  return vec2(r,dm); }
float netv(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y)+hash22(i+vec2(x,y)+uSeed2)-f; float d=dot(o,o); if(d<a){ b=a; a=d; } else b=min(b,d); } return sqrt(b)-sqrt(a); }
void bake(inout Bake b){
  vec2 p=vec2(vUv.x-.5,vUv.y); float d=outline(p); float t; float st=seg(p,uStem.xy,uStem.zw,t)-uStemW*(1.25-t*.5);
  vec2 v=veins(p); float n1=fbm(p*9.+uSeed2*3.),n2=fbm(p*26.+uSeed2*7.),net=netv(p*34.); float fray=(n2-.5)*.05*uDecay+(n1-.55)*.035*uDecay;
  float hole=smoothstep(.0,.04,(n1*.65+n2*.35)-mix(.86,.60,uDecay*uDecay));
  bool blade=d<fray-.002&&hole<.5; if(uLace>.5) blade=blade&&(v.x>.18||net<.13||n1>.60||d>-.03);
  b.alpha=(blade||st<0.||(v.x>.45&&d<0.))?1.:0.;
  float n3=fbm(p*4.3+uSeed2*17.); vec3 c=vec3(.74)*mix(.72,1.06,n1)*mix(.84,1.10,n2);
  c*=mix(vec3(1.08,1.04,.98),vec3(.66,.55,.47),smoothstep(.42,.66,n3+(n2-.5)*.25));            // the leaf dries unevenly: pale and deep brown areas
  c*=mix(vec3(.52,.43,.38),vec3(1.),smoothstep(.0,.06,-d+(n1-.5)*.07));                        // dark rim
  c*=mix(.80,1.,smoothstep(.0,.045,v.y));                                                      // the blade sinks in beside its veins
  c=mix(c,vec3(1.0,.93,.80),clamp(v.x*.62,0.,1.)); c*=mix(.82,1.,smoothstep(.0,.2,net));       // pale veins, fine net
  float spot=smoothstep(.60,.72,fbm(p*13.+uSeed2*11.)); c=mix(c,c*vec3(.34,.28,.25),spot*uDecay); c*=mix(vec3(1.),vec3(.86,.83,.81),uDecay*.6);
  c*=mix(1.,.72,smoothstep(.9,1.,p.y)); if(!blade&&st<0.) c=vec3(.62,.50,.40);
  float puck=smoothstep(0.,.06,v.y), h=v.x*.0070+puck*.013+abs(p.x)*.20+smoothstep(0.,.25,net)*.0022*(1.-v.x)+(fbm(p*7.+uSeed2)-.5)*.05+(fbm(p*19.+uSeed2)-.5)*.012;
  vec2 g=vec2(dFdx(h)/dFdx(p.x),dFdy(h)/dFdy(p.y));
  b.albedo=clamp(c,0.,1.); b.normal=normalize(vec3(-g*.95,1.)); b.extraB=clamp(v.x*.8+.1,0.,1.); b.ao=1.;
}`;

/** Bakes all leaves. Returns { color, normal } arrays, colour is a pattern around 0.8 that gets multiplied by a tint. */
export function bakeLeaves(renderer, size = 256) {
  const n = LEAVES.length, data = new Float32Array(ROW * n * 2 * 4), info = [];
  LEAVES.forEach((l, k) => {
    if (l.spray) return;
    const s = l.shape(rng(100 + k * 7)); info[k] = s;
    s.outline.forEach((p, i) => data.set(p, (k * 2 * ROW + i) * 4));
    s.veins.forEach((v, i) => { const q = ((k * 2 + 1) * ROW + i * 2) * 4; data.set(v.slice(0, 4), q); data.set(v.slice(4), q + 4); });
  });
  const tSeg = new THREE.DataTexture(data, ROW, n * 2, THREE.RGBAFormat, THREE.FloatType); tSeg.needsUpdate = true;
  const quad = prepareForBake(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)), wood = bakeMaterial('void bake(inout Bake b){ b.albedo=vColor.rgb; b.extraB=.5; }'), trash = [quad, wood, tSeg];
  const out = bakeArray(renderer, { width: size, height: size, layers: n, ss: 3, bleed: 20, anisotropy: 4, layer: k => {
    const l = LEAVES[k], object = new THREE.Group();
    if (l.spray) { const g = sprayCard(l); trash.push(g); object.add(new THREE.Mesh(g, wood)); }
    else {
      const s = info[k], m = bakeMaterial(BLADE, { uniforms: { tSeg: { value: tSeg }, uRow: { value: k }, uNO: { value: s.outline.length }, uNV: { value: s.veins.length }, uDecay: { value: l.decay }, uLace: { value: l.lace || 0 }, uSeed2: { value: 3.7 + k * 5.3 }, uStem: { value: new THREE.Vector4(...s.stem.slice(0, 4)) }, uStemW: { value: s.stem[4] } } });
      trash.push(m); object.add(new THREE.Mesh(quad, m));
    }
    return { object, camera: bakeCamera(1, 1, { near: -0.5, far: 0.5, y: 0.5 }) };
  } });
  trash.forEach(t => t.dispose());
  return out;
}

/** Dead cedar twig with side shoots, flat in the card plane, stem at the bottom centre. */
function sprayCard(l) {
  const R = rng(900 + l.spray), B = new Builder(9000, 9000), len = 0.92, k = 1 / l.size, white = [0.56, 0.53, 0.50];
  const main = twigPath(R, { length: len, r0: 0.0022 * k, steps: 9, bend: 0.35, kink: 0.12 });
  tube(B, main, 4, [0.40, 0.33, 0.28, 0.5], { capStart: false, capEnd: false });
  const shoot = (x, z, yaw, length) => cedarSpray(B, R, { x, y: 0, z, yaw, length, color: white, needle: 0.0135 * k, gap: 0.0011 * k, flat: 0.3, bend: 0.5, thick: 1.5 * k });
  const count = [0, 15, 11, 19][l.spray];
  for (let i = 0; i < count; i++) { const t = 0.12 + 0.8 * i / count, p = main[Math.min(9, Math.floor(t * 9))], q = main[Math.min(9, Math.floor(t * 9) + 1)], f = t * 9 % 1; shoot(p[0] + (q[0] - p[0]) * f, p[2] + (q[2] - p[2]) * f, (i & 1 ? 1 : -1) * (0.45 + R() * 0.35), (0.36 - 0.2 * t) * (0.7 + R() * 0.5)); }
  shoot(main[8][0], main[8][2], 0, 0.14);
  return B.geometry().rotateX(-Math.PI / 2).translate(0, 0.02, 0);
}
