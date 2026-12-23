// Botanical models for the texture atlas: single leaves, pinnae, twigs and seed heads as dense meshes, photographed once by core/bake.js.
// Model space: metres, base at the origin, growth along +y, upper leaf face towards +z (the camera).
import * as THREE from 'three';
import { bakeMaterial } from '../../core/bake.js';
import { rng } from '../../core/rng.js';

const { sin, cos, abs, min, max, pow, PI, hypot, sqrt } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const place = (x, y, z, rz = 0, s = 1, rx = 0, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX')), new THREE.Vector3(s, s, s));

/** Collects vertices for one bake material. uv: x across the leaf (-1..1), y along it. color: r random, g dryness, b distance to the edge, a occlusion */
export class Model {
  constructor() { this.p = []; this.u = []; this.c = []; this.i = []; }
  grid(m, rows, cols, f) {
    const s = this.p.length / 3, v = new THREE.Vector3();
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const o = f(i, j); v.set(o[0], o[1], o[2]); if (m) v.applyMatrix4(m); this.p.push(v.x, v.y, v.z); this.u.push(o[3], o[4]); this.c.push(o[5], o[6], o[7], o[8]); }
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < cols; i++) { const a = s + j * cols + i, b = a + cols; this.i.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  /** Adds a whole other model, moved by m, darkened by k. */
  append(o, m, k = 1) {
    const s = this.p.length / 3, v = new THREE.Vector3(); for (let i = 0; i < o.p.length; i += 3) { v.set(o.p[i], o.p[i + 1], o.p[i + 2]).applyMatrix4(m); this.p.push(v.x, v.y, v.z); }
    this.u.push(...o.u); for (let i = 0; i < o.c.length; i += 4) this.c.push(o.c[i], o.c[i + 1], o.c[i + 2], o.c[i + 3] * k); for (const i of o.i) this.i.push(i + s);
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4));
    g.setIndex(this.i); g.computeVertexNormals(); return g;
  }

  /** Leaf with outline shape(t) (half width 0..1 along the leaf), optional saw teeth, fold along the midrib, curl and wavy edges. root: occlusion where it sits on the stalk. */
  leaf(m, { L, W, shape, teeth = 0, tooth = 0.12, nu = 6, nv = 14, fold = 0.15, curl = 0.1, wave = 0, waves = 5, bend = 0, r = 0.5, dry = 0, ao = 1, root = 1 }) {
    const ts = []; if (teeth) for (let k = 0; k < teeth; k++) ts.push([k / teeth, 0], [(k + 0.78) / teeth, 1]); else for (let k = 0; k < nv; k++) ts.push([k / nv, 1]); ts.push([1, 0]);
    this.grid(m, ts.length, nu + 1, (i, j) => {
      const [t, k] = ts[j], x = (i / nu) * 2 - 1, ax = abs(x), w = W * shape(t) * (teeth ? 1 + tooth * (k - 0.5) * smooth(0.5, 1, ax) * (1 - t * 0.4) : 1);
      const z = fold * ax * w + wave * W * sin(t * waves * 6.28 + (x > 0 ? 1.7 : 0) + r * 9) * ax * ax * 0.5 - curl * L * t * t;
      return [x * w + bend * L * t * t, t * L + (teeth ? k * 0.35 * (L / teeth) * smooth(0.6, 1, ax) : 0), z, x, t, r, dry, ax, ao * (0.8 + 0.2 * ax) * (root + (1 - root) * smooth(0, 0.45, t))];
    });
  }
  /** Lobed leaf from a polar outline R(angle), angle 0 = tip, petiole at the origin. uv = position / L */
  polar(m, { L, R, rings = 8, steps = 96, cup = 0.1, wave = 0.03, r = 0.5, dry = 0, ao = 1 }) {
    this.grid(m, rings + 1, steps + 1, (i, j) => { const a = (i / steps) * 2 * PI - PI, q = sqrt(j / rings), d = R(a) * q; return [sin(a) * d * L, cos(a) * d * L, L * (cup * d * d + wave * sin(a * 7 + r * 20) * q * q), sin(a) * d, cos(a) * d, r, dry, q, ao]; });
  }
  /** Flat strip along points [[x,y,z]], half width w(t). For blades, twigs and stalks. */
  sweep(m, pts, w, { r = 0.5, dry = 0, ao = 1, ao1 = ao, roof = 0.5 } = {}) {
    const n = pts.length; this.grid(m, n, 3, (i, j) => { const a = pts[max(j - 1, 0)], b = pts[min(j + 1, n - 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy) || 1, t = j / (n - 1), x = i - 1, h = w(t); return [pts[j][0] + (dy / l) * x * h, pts[j][1] - (dx / l) * x * h, pts[j][2] - abs(x) * h * roof, x, t, r, dry, abs(x), ao + (ao1 - ao) * t]; });
  }
}

// Outlines, half width 0..1
export const SHAPES = {
  ovate: t => pow(sin(PI * pow(clamp(t), 0.62)), 0.9), // widest near the base
  elliptic: t => pow(sin(PI * clamp(t)), 0.8),
  obovate: t => pow(sin(PI * pow(clamp(t), 1.5)), 0.85) * (0.35 + 0.65 * smooth(0, 0.45, t)), // widest near the tip
  lance: t => pow(sin(PI * pow(clamp(t), 0.55)), 1.0) * (1 - 0.25 * t),
  strap: t => smooth(0, 0.05, t) * pow(1 - pow(clamp(t), 2.6), 0.75),
  heart: t => pow(sin(PI * pow(clamp(t), 0.56)), 0.72) * (1 - 0.12 * smooth(0.55, 0.95, t)), // broad base, drawn-out tip
  pinnule: t => (0.75 + 0.25 * smooth(0, 0.3, t)) * pow(1 - pow(clamp(t), 3), 0.6),
};

/** Pinna of a fern: pinnules along a thin axis (divided), or one toothed strap (simple). */
export function pinna(M, m, o, r, q = 1) {
  const { L, W, pairs = 13, cut = true, dry = 0, ao = 1, root = 1 } = o, base = r.range(0.25, 0.75);
  if (!cut) { M.leaf(m, { L, W: W / 2, shape: t => SHAPES.strap(t) * (1 - 0.3 * t) * (0.82 + 0.3 * Math.exp(-pow((t - 0.07) / 0.05, 2))), teeth: q > 0.6 ? 24 : 8, tooth: 0.3, nu: q > 0.6 ? 6 : 2, fold: 0.18, curl: r.range(0, 0.06), bend: r.range(-0.05, 0.05), wave: 0.25, r: base, dry, ao, root }); return; }
  const bend = r.range(-0.03, 0.05), T = new THREE.Matrix4(), N = Math.max(4, Math.round(pairs * (q > 0.6 ? 1 : 0.7)));
  for (let k = 0; k <= N; k++) for (const s of k < N ? [-1, 1] : [0]) {
    const t = s ? 0.035 + 0.93 * (k + (s > 0 ? 0.55 : 0.2)) / (N + 0.6) : 0.94, prof = pow(1 - pow(t, 1.8), 0.8) * (0.84 + 0.16 * smooth(0, 0.2, t)), l = s ? (W / 2) * prof * r.range(0.92, 1.06) : L * 0.06;
    T.copy(place(bend * L * t * t, t * L, r.range(-1, 1) * W * 0.02, -s * (1.2 - 0.6 * t + r.gauss() * 0.045), 1, r.range(-0.25, 0.1), s * r.range(0.05, 0.3))); if (m) T.premultiply(m);
    M.leaf(T, { L: l * 1.08, W: s ? ((L / N) * 0.5) * (1 - 0.22 * t) : L * 0.012, shape: SHAPES.pinnule, teeth: q > 0.6 ? 7 : 0, tooth: 0.26, nu: q > 0.6 ? 4 : 2, nv: 4, fold: -0.25, curl: 0.12, r: clamp(base + r.gauss() * 0.12, 0, 0.95), dry: dry && clamp(dry + r.gauss() * 0.15), ao: ao * r.range(0.86, 1) * (root + (1 - root) * smooth(0, 0.4, t)), root: 0.7 });
  }
  const axis = Array.from({ length: 9 }, (_, i) => [bend * L * pow(i / 8 * 0.95, 2), (i / 8) * L * 0.95, W * 0.012]);
  M.sweep(m, axis, t => W * 0.022 * (1 - 0.8 * t) * (q > 0.6 ? 1 : 1.6), { r: 0.98, dry, ao: 1 });
}

/** Where the pinnae of a frond sit. Shared by the baked frond (far) and the modelled frond (near), so both look the same. */
export function frondLayout(sp) {
  const r = rng(sp.seed), out = [];
  for (let k = 0; k < sp.pairs; k++) for (const s of [-1, 1]) {
    const f = (k + (s > 0 ? 0.5 : 0.15)) / sp.pairs, t = sp.bare + (1 - sp.bare) * pow(f, 0.92), l = sp.profile(f) * r.range(0.94, 1.05);
    out.push({ t, side: s, len: l * sp.width, ang: sp.ang0 + (sp.ang1 - sp.ang0) * f + r.gauss() * 0.04, w: sp.pinnaW * (0.45 + 0.55 * l) * (1 - 0.25 * f), k: r.int(0, 3), r: r() });
  }
  out.push({ t: 0.965, side: 0, len: sp.width * 0.2, ang: 0, w: sp.pinnaW * 0.6, k: 0, r: 0.5 });
  return out;
}

// Fern species. width = longest pinna, both as part of the frond length.
export const FERNS = {
  shield: { seed: 5, pairs: 24, bare: 0.15, width: 0.138, pinnaW: 0.0395, ang0: 1.42, ang1: 0.78, cut: true, pinnules: 15, profile: f => (0.72 + 0.28 * smooth(0, 0.22, f)) * pow(1 - pow(f, 1.9), 0.8) + 0.05 },
  sword: { seed: 9, pairs: 25, bare: 0.1, width: 0.08, pinnaW: 0.0275, ang0: 1.5, ang1: 1.0, cut: false, pinnules: 0, profile: f => (0.55 + 0.45 * smooth(0, 0.25, f)) * pow(1 - pow(f, 2.4), 0.75) + 0.06 },
  lady: { seed: 14, pairs: 18, bare: 0.12, width: 0.155, pinnaW: 0.055, ang0: 1.35, ang1: 0.7, cut: true, pinnules: 13, profile: f => (0.45 + 0.55 * smooth(0, 0.35, f)) * pow(1 - pow(f, 1.7), 0.85) + 0.04 },
};
/** Whole frond, length 1, for the distance. */
export function frond(M, sp, seed, dry = 0) {
  const r = rng(seed);
  // pinnae are slimmer than near, turned like louvres and dark where they meet the axis, so the frond still looks feathered when a pinna is one pixel wide
  for (const p of frondLayout(sp)) pinna(M, place(0, p.t, 0.001 * p.side, -p.side * p.ang, 1, r.range(-0.5, 0.2), p.side * -r.range(0.25, 0.6)), { L: p.len * 1.04, W: p.w * 0.86, pairs: sp.pinnules, cut: sp.cut, dry: dry && clamp(dry + r.gauss() * 0.12), ao: r.range(0.7, 1), root: 0.35 }, r, 0.4);
  M.sweep(null, Array.from({ length: 14 }, (_, i) => [0, i / 13, 0.004]), t => 0.0065 * (1 - 0.75 * t), { r: 0.99, dry, ao: 1 });
}

/** Shoot tip seen from above: leaves around a centre, older ones lower and darker. */
export function whorl(M, r, { n, L, W, shape, tilt = 0.5, spread = 2.4, inner = 0.45, leaf = {}, twig = 0 }) {
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), a = i * spread + r.gauss() * 0.14, s = 1 - (1 - inner) * pow(f, 1.6), len = L * s * r.range(0.9, 1.08), d = 0.03 * L;
    M.leaf(place(sin(-a) * -d, cos(a) * d, f * L * 0.4, a, 1, tilt * (0.3 + 0.9 * f)), { L: len, W: W * s, shape, nu: 6, nv: 12, curl: r.range(0.08, 0.24), fold: 0.25, r: clamp(0.3 + 0.5 * f + r.gauss() * 0.12), ao: 0.5 + 0.5 * f, dry: r() < 0.012 ? 0.6 : 0, ...leaf });
  }
  if (twig) M.sweep(null, [[0, -twig, -0.02], [0.001, -twig * 0.5, -0.01], [0, 0, 0]], () => L * 0.025, { r: 0.99, ao: 0.7 });
}

/** Leafy shoot from above: a young whorl over an older, darker one. */
export function shoot(M, r, o) {
  const low = new Model(); whorl(low, r, { ...o, n: Math.round(o.n * 0.7), L: o.L * 1.1, W: o.W * 1.08, tilt: 0.15, inner: 0.8, twig: 0 }); M.append(low, place(r.gauss() * o.L * 0.12, r.gauss() * o.L * 0.12, -0.012, r() * 6), 0.5);
  whorl(M, r, { ...o, L: o.L * 0.82, inner: 0.35 });
}

/** Side twig with alternate leaves in one plane. fan: extra leaves at the tip. */
export function spray(M, r, { L, n, leafL, leafW, shape, ang = 0.95, leaf = {}, zig = 0.02, twigW = 0.012, fan = 0 }) {
  const pts = Array.from({ length: n + 1 }, (_, i) => [((i % 2) - 0.5) * zig * L * (i ? 1 : 0), (i / n) * (L - leafL * 0.92), 0]);
  M.sweep(null, pts, t => L * twigW * (1 - 0.6 * t), { r: 0.99, ao: 0.8 });
  for (let i = 1; i <= n; i++) {
    const s = i % 2 ? 1 : -1, last = i === n, f = i / n, q = pts[i], k = (0.72 + 0.4 * sin(PI * (0.25 + 0.6 * f))) * r.range(0.88, 1.1);
    M.leaf(place(q[0], q[1], 0.002 * i, last ? r.gauss() * 0.15 : -s * (ang - 0.35 * f + r.gauss() * 0.1), 1, r.range(-0.35, 0.05), s * r.range(-0.1, 0.4)), { L: leafL * k, W: leafW * k, shape, nu: 6, nv: 14, curl: r.range(0.02, 0.16), fold: 0.2, wave: 0.12, r: clamp(0.35 + 0.4 * f + r.gauss() * 0.14), ao: r.range(0.78, 1), dry: r() < 0.06 ? 0.6 : 0, root: 0.55, ...leaf });
  }
  for (let i = 0; i < fan; i++) { const a = ((i + 0.5) / fan - 0.5) * 2.6 + r.gauss() * 0.12, k = r.range(0.6, 0.95); M.leaf(place(pts[n][0], pts[n][1], 0.004 + 0.002 * i, a, 1, r.range(-0.5, 0.2), r.gauss() * 0.3), { L: leafL * k, W: leafW * k, shape, nu: 6, nv: 12, curl: r.range(0.05, 0.25), fold: 0.25, r: clamp(0.75 + r.gauss() * 0.14), root: 0.6, ...leaf }); }
}

/** Small tuft of grass from the side: blades that fan out from one root, some of them dead. */
export function sod(M, r, { L, W, n, dead = 0.12, w = 0.0011 }) {
  for (let i = 0; i < n; i++) {
    const x0 = r.gauss() * W * 0.15, a = clamp(r.gauss() * 0.34 + (x0 / W) * 1.3, -1, 1), old = r() < dead, l = L * r.range(0.35, 0.98) * (1 - 0.25 * abs(a)) * (old ? 0.75 : 1), bend = r.range(0.15, 1.35 - abs(a)) * Math.sign(a || 1), z = r.range(-0.01, 0.01), base = L * 0.3 * r() * r() + abs(x0) * 0.35, pts = []; let x = x0, y = 0; // ragged foot, a straight one shows as a cut on the ground
    for (let k = 0; k <= 7; k++) { pts.push([clamp(x, -W * 0.96, W * 0.96), y + base, z + k * 0.0004]); const e = a + bend * pow(k / 7, 1.6); x += (sin(e) * l) / 7; y = min(L * 0.96 - base, y + (cos(e) * l) / 7); }
    const h = w * r.range(0.75, 1.3); M.sweep(null, pts, t => h * pow(1 - pow(t, 2.2), 0.8) + 0.0001, { r: clamp(0.45 + r.gauss() * 0.22, 0, 0.95), dry: old ? r.range(0.8, 1) : 0, ao: 0.3, ao1: 1 });
  }
}

/** Short grass from above: blades that rise from many roots, bend over to all sides and hide the soil. Ragged border. half: half width of the patch. */
export function turf(M, r, { half, n, dead = 0.12, w = 0.0015 }) {
  for (let i = 0; i < n; i++) {
    const a0 = r() * 6.283, d0 = half * 0.85 * pow(r(), 0.72), out = d0 / half, // thins out towards the border
      a = a0 + r.gauss() * (1.5 - out), old = r() < dead, l = half * r.range(0.35, 0.8) * (1 - 0.15 * out), h = w * r.range(0.7, 1.3), pts = [];
    let x = cos(a0) * d0, y = sin(a0) * d0, z = r.range(0, 0.006); const turn = r.gauss() * 0.5, el0 = r.range(0.7, 1.3), arch = r.range(0.8, 1.9);
    for (let k = 0; k <= 6; k++) { pts.push([clamp(x, -half * 0.97, half * 0.97), clamp(y, -half * 0.97, half * 0.97), z]); const t = k / 6, e = el0 - arch * t, b = a + turn * t; x += (cos(b) * cos(e) * l) / 6; y += (sin(b) * cos(e) * l) / 6; z = max(0, z + (sin(e) * l) / 6); }
    const deep = r.range(0.45, 1); M.sweep(null, pts, t => h * pow(1 - pow(t, 2.4), 0.8) + 0.0001, { r: clamp(0.45 + r.gauss() * 0.32, 0, 0.95), dry: old ? r.range(0.8, 1) : 0, ao: 0.18, ao1: deep });
  }
}

/** Seed head: loose panicle or dense spike. */
export function seedHead(M, r, { L, W, dense }) {
  M.sweep(null, Array.from({ length: 8 }, (_, i) => [0.04 * L * pow(i / 7, 2), (i / 7) * L, 0]), t => 0.0009 * (1 - 0.6 * t), { r: 0.6, dry: 0.7 });
  const grain = (x, y, a, s) => M.leaf(place(x, y, r.range(0, 0.003), a, 1, r.range(-0.4, 0.4)), { L: s, W: s * 0.2, shape: SHAPES.elliptic, nu: 2, nv: 4, fold: -0.5, curl: 0, r: r(), dry: r.range(0.45, 1), ao: r.range(0.6, 1) });
  if (dense) { for (let i = 0; i < 130; i++) { const t = i / 130, y = L * (0.3 + 0.68 * t), k = pow(sin(PI * (0.08 + 0.88 * t)), 0.5), a = r.range(-1, 1); grain(0.04 * L * pow(y / L, 2) + a * W * 0.28 * k, y, -a * 0.9 + r.gauss() * 0.15, 0.0085 * r.range(0.8, 1.2)); } return; }
  for (let b = 0; b < 12; b++) for (const s of [-1, 1]) {
    const t = (b + (s > 0 ? 0.5 : 0)) / 12, y0 = L * (0.25 + 0.7 * t), l = W * (0.5 - 0.38 * t) * r.range(0.6, 1.05), a = 0.75 + r.gauss() * 0.15, pts = [];
    for (let k = 0; k <= 5; k++) { const f = k / 5; pts.push([0.04 * L * pow(y0 / L, 2) + s * sin(a + f * 0.5) * l * f, y0 + cos(a + f * 0.6) * l * f * 1.6, 0]); }
    M.sweep(null, pts, () => 0.0003, { r: 0.6, dry: 0.7 });
    for (let k = 1; k <= 5; k++) for (let j = 0; j < 2; j++) grain(pts[k][0] + r.gauss() * 0.0015, pts[k][1] + r.gauss() * 0.002, -s * (a + r.gauss() * 0.4), 0.006 * r.range(0.8, 1.2));
  }
}

const LEAF_GLSL = /* glsl */`
float ln(float d,float w){ d/=w; return exp(-d*d); }
vec3 bump(vec3 n,float h){ vec3 dx=dFdx(vPos),dy=dFdy(vPos),r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1); return normalize(abs(d)*n-sign(d)*(dFdx(h)*r1+dFdy(h)*r2)); }
float relief(vec2 p,out float vein){ // height between the veins, vein = 1 on a vein
  float ax=abs(p.x), mid, lat=0., pil=0.;
  if(uVein.w>1.5){ // five main veins from the stalk, each with its own side veins
    mid=0.; float best=9., al=0.; for(int k=-2;k<=2;k++){ float g=float(k)*uVein.y; vec2 d=vec2(sin(g),cos(g)); float along=dot(p,d), off=abs(p.x*d.y-p.y*d.x); if(along<0.) off=length(p); mid=max(mid,ln(off,uLook.w*(1.1-along))); if(off<best){ best=off; al=along; } }
    float f=fract(al*uVein.x*1.6-best*uVein.x*1.3)-.5; lat=ln(f,.1)*(1.-smoothstep(.1,.4,best)); pil=smoothstep(0.,.42,abs(f))*smoothstep(0.,.12,best); }
  else { mid=ln(p.x,uLook.w*(1.25-p.y)); float s=uVein.w>.5?ax*uVein.x+.5:p.y*uVein.x-ax*uVein.y*(1.-.3*ax)+(p.x>0.?.37:0.); float f=fract(s)-.5;
    if(uVein.w>.5) f=fract(ax*uVein.x)-.5; lat=ln(f,.11)*(uVein.w>.5?1.:1.-ax*ax*.8); pil=smoothstep(0.,.42,abs(f)); }
  vein=max(mid,lat*.55); return pil*uVein.z-mid*1.1-lat*.35*uVein.z;
}
void bake(inout Bake b){
  vec2 p=vUv; float r=vColor.r, dry=vColor.g, e=vColor.b, v; vec2 q=vPos.xy; float se=floor(r*511.)*7.31;
  float big=vnoise(p*vec2(2.2,4.)+se), fine=vnoise(q*.45+se)*.6+vnoise(q*1.1+se)*.4, h=relief(p,v);
  vec3 c=mix(uA,uB,saturate(big*.55+r*.6-.1)); c=mix(c,uV,v*.75); c*=1.+uLook.x*(fine-.5); c*=1.-uLook.z*smoothstep(.72,1.,e);
  if(uWear.x>0.){ // broad leaves: lighter along the midrib, darker outside, then a yellow and a brown margin
    c*=mix(1.22,.8,smoothstep(.05,.95,e*.75+big*.35)); float rim=e+(vnoise(vec2(p.y*7.,sign(p.x)*3.)+se)-.5)*.5+smoothstep(.8,1.,p.y)*.35;
    c=mix(c,vec3(luma(c))*vec3(2.1,1.75,.45),smoothstep(.86,1.1,rim)*uWear.x*.6); c=mix(c,vec3(.13,.078,.036)*(.6+.8*fine),smoothstep(1.02,1.12,rim)*uWear.x);
    float cut=smoothstep(.62,.8,vnoise(vec2(p.y*uWear.z+3.,sign(p.x)*5.)+se*1.3))*uWear.y; if(e>1.-cut*(.75+.25*fine)||p.y>1.06-uWear.y*(.1+.1*vnoise(vec2(p.x*4.,se)))) b.alpha=0.; } // torn margins and tips
  float sp=vnoise(q*.09+se*1.7); float spot=smoothstep(.86,.93,sp)*uLook.y; c=mix(c,vec3(.085,.05,.022),spot*.85);
  if(uLook.y>.4&&vnoise(q*.05+se*2.9)>.965&&e>.35) b.alpha=0.; // bite marks
  vec3 brown=mix(vec3(.075,.045,.026),vec3(.19,.128,.072),fine*.6+big*.4); brown=mix(brown,brown*1.3,v*.6);
  float burn=smoothstep(1.02-dry*1.15,1.3-dry*1.15,.28+big*.35+e*.25+p.y*.18); c=mix(c,brown,dry>.01?burn:0.);
  if(r>.975){ c=mix(uT,dry>.3?vec3(.11,.06,.03):uT*1.5,fine); v=.7; } // twigs and stalks
  b.albedo=c; b.normal=bump(b.normal,h*uBump); b.extraB=saturate(1.-v*.55-spot*.4-burn*step(.01,dry)*.35); b.ao=vColor.a*(1.-.25*v);
}`;
const UNI = 'uniform vec3 uA,uB,uV,uT,uWear; uniform vec4 uVein,uLook; uniform float uBump;';
/** a, b: dark and light leaf green, v: vein colour (linear). vein: [count, forward slope, relief, kind 0 pinnate 1 parallel 2 palmate], look: [mottling, blemishes, dark edge, midrib width],
 * wear: [brown margin, depth of tears, tears along the leaf], first number > 0 switches the shading of broad leaves on */
export function leafSkin({ a, b, v, vein = [8, 2.2, 0.6, 0], look = [0.35, 0, 0.1, 0.05], twig = [0.05, 0.05, 0.02], bump = 1.5, wear = [0, 0, 4] }) {
  return bakeMaterial(LEAF_GLSL, { uniformsGLSL: UNI, uniforms: { uA: { value: new THREE.Vector3(...a) }, uB: { value: new THREE.Vector3(...b) }, uV: { value: new THREE.Vector3(...v) }, uT: { value: new THREE.Vector3(...twig) }, uVein: { value: new THREE.Vector4(...vein) }, uLook: { value: new THREE.Vector4(...look) }, uBump: { value: bump }, uWear: { value: new THREE.Vector3(...wear) } } });
}
/** Bark, canes and stalks: fibres along the stem, lenticels, optional scales. */
export function stemSkin({ a, b, fibre = 1, scale = 0, bump = 1.5 }) {
  return bakeMaterial(/* glsl */`
    vec3 bump(vec3 n,float h){ vec3 dx=dFdx(vPos),dy=dFdy(vPos),r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1); return normalize(abs(d)*n-sign(d)*(dFdx(h)*r1+dFdy(h)*r2)); }
    void bake(inout Bake b){ vec2 q=vPos.xy; float f=vnoise(q*vec2(.32,.018))*.5+vnoise(q*vec2(.75,.05))*.3+vnoise(q*vec2(1.3,.2))*.2, l=smoothstep(.8,.9,vnoise(q*vec2(.12,.3)+7.)), s=smoothstep(.45,.75,vnoise(q*vec2(.3,.12)+31.))*uK.y;
      float t=mix(.5,f,uK.x); b.albedo=mix(uA,uB,t)*(.8+.4*vnoise(q*.03)); b.albedo=mix(b.albedo,uB*1.35,l*.3*uK.x); b.albedo=mix(b.albedo,vec3(.13,.07,.03),s); b.normal=bump(b.normal,(f*uK.x+s*.8)*uBump*2.); b.extraB=.15; b.ao=.65+.35*f; }`,
  { uniformsGLSL: 'uniform vec3 uA,uB; uniform vec2 uK; uniform float uBump;', uniforms: { uA: { value: new THREE.Vector3(...a) }, uB: { value: new THREE.Vector3(...b) }, uK: { value: new THREE.Vector2(fibre, scale) }, uBump: { value: bump } } });
}
