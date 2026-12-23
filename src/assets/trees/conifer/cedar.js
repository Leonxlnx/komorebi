// Tall conifers. A tree is described once (trunk axis, branch list) and then meshed at several levels of detail from that one skeleton,
// so every LOD keeps the same silhouette.
import { clamp, lerp, noise2, rng, smoothstep } from '../../../core/rng.js';
import { MeshWriter, card, lathe, limb, strip, tube } from './mesh.js';
import { add, along, cross, dot, mad, mul, norm, sub } from './vec.js';
import { BOUGH, BOUGHS, TWIG, TWIGS } from './sprays.js';
import { boughs, core, leader, sprays } from './foliage.js';
import { BARK, BARK_TILE } from './bark.js';

const TAU = Math.PI * 2, GOLD = 2.399963, TWIG_ASPECT = TWIG.w / TWIG.h, BOUGH_ASPECT = BOUGH.w / BOUGH.h;
/** Value noise that is periodic in the first argument (n cells around the trunk). */
const ringNoise = (a, n, y, seed) => { const u = (((a / TAU) % 1) + 1) % 1 * n, w = smoothstep(n - 1, n, u); return noise2(u, y, seed) * (1 - w) + (w ? noise2(u - n, y, seed) * w : 0); };

/**
 * Species habits. elevation, sag and lift are functions of the height in the crown, t = 0 (crown base) .. 1 (top): start angle of a branch, how much it sinks and how far its end rises again.
 *   tier: distance of the branch layers in metres. bare: part of a branch without foliage. wide: width of a frond. forks: side branches, sink: how far they bend down. curtain: length of the hanging shoots
 *   from, hang, droop, splay: single sprays, see foliage.js
 */
const HABIT = {
  sugi: { bark: BARK.sugi, tier: 0.62, elevation: t => lerp(-0.12, 0.95, t ** 1.3), sag: t => lerp(0.85, 0.35, t), lift: t => lerp(0.95, 0.5, t), bare: 0.2, wide: 0.92, forks: 2, sink: 0.42, curtain: 1.15, fold: [0.25, 0.6], from: 0.17, hang: 0.62, droop: 0.95, splay: 0.85 },
  hinoki: { bark: BARK.hinoki, tier: 0.55, elevation: t => lerp(0.0, 0.8, t ** 1.2), sag: t => lerp(0.75, 0.3, t), lift: t => lerp(0.25, 0.2, t), bare: 0.18, wide: 1.0, forks: 2, sink: 0.4, curtain: 1.0, fold: [0.12, 0.4], from: 0.16, hang: 0.42, droop: 0.8, splay: 0.95 },
  fir: { bark: BARK.hinoki, tier: 0.7, elevation: t => lerp(-0.18, 0.75, t ** 1.6), sag: t => lerp(0.5, 0.1, t), lift: t => lerp(0.6, 0.2, t), bare: 0.14, wide: 1.1, forks: 2, sink: 0.16, curtain: 0.85, fold: [0.1, 0.3], from: 0.14, hang: 0.2, droop: 0.5, splay: 1.0 },
};

/** o: { species, seed, height, girth (radius at 1.3 m), crownBase, crownR, branches, stubs, sweep, bend, profile } */
export function growConifer(o) {
  const r = rng(o.seed), habit = HABIT[o.species], H = o.height, dirB = r() * TAU, dirS = r() * TAU;
  // trunk axis: a slight sweep near the ground (slope growth) and a slow wander higher up
  const axis = h => { const s = o.sweep * (1 - Math.exp(-Math.max(h, 0) / 1.6)) - o.sweep * 0.35 * smoothstep(1.5, 9, h), b = o.bend * Math.sin((h / H) * 4.2 + 0.4) * smoothstep(0, 6, h); return [Math.cos(dirS) * s + Math.cos(dirB) * b, h, Math.sin(dirS) * s + Math.sin(dirB) * b]; };
  const nRoots = r.int(5, 7), roots = Array.from({ length: nRoots }, (_, i) => ({ a: (i / nRoots) * TAU + r.gauss() * 0.22, w: r.range(0.13, 0.27), k: r.range(0.3, 1.45), f: r.range(0.14, 0.5) }));
  // the strongest ones run out over the ground and dive into it
  const runners = roots.slice().sort((a, b) => b.k - a.k).slice(0, o.young ? 0 : 4).map((q, i) => { const rr = r.fork(700 + i), L = r.range(0.4, 0.8) * (0.6 + o.girth * 2), R = o.girth * r.range(0.2, 0.32), out = [Math.cos(q.a), 0, Math.sin(q.a)], bend = rr.gauss() * 0.5; return { R, path: Array.from({ length: 7 }, (_, k) => { const t = k / 6, a = q.a + bend * t * t, d = o.girth * 0.95 + L * t; return [out[0] * o.girth * 0.3 * (1 - t) + Math.cos(a) * d * (0.7 + 0.3 * t), lerp(R * 1.5, -R * 0.9, t ** 0.75), out[2] * o.girth * 0.3 * (1 - t) + Math.sin(a) * d * (0.7 + 0.3 * t)]; }) }; });
  const flutes = [[2, 0.03], [3, 0.032], [5, 0.022], [8, 0.012]].map(([f, m]) => [f, r() * TAU, m * r.range(0.6, 1.3)]);
  const taper = h => o.girth * (h < 1.3 ? 1 + (1.3 - Math.max(h, -0.6)) * 0.035 : Math.pow(clamp((H - h) / (H - 1.3)), 0.82)) + 0.008;
  const body = (h, a) => { // smooth radius: taper, fluting, root flare
    const g = Math.max(h, 0), under = Math.max(0, -h); let lobe = 0;
    for (const q of roots) { const d = Math.abs(((a - q.a) % TAU + TAU * 1.5) % TAU - Math.PI); lobe += q.k * Math.exp(-((d / (q.w * (1 + 0.9 * Math.min(g, 1)))) ** 2)) * (Math.exp(-g / q.f) + under * 2.4); }
    let k = 1; for (const [f, p, m] of flutes) k += m * Math.cos(a * f + p) * (0.35 + 0.65 * Math.exp(-g / 3.5)) * 1.3;
    return taper(h) * k + o.girth * (0.17 * Math.exp(-g / 0.5) + 0.72 * lobe + under * 0.4);
  };
  const cells = Math.round((TAU * o.girth) / 0.07);
  const relief = (h, a) => { // plates and furrows of the bark that are large enough for the silhouette
    const n = ringNoise(a, cells, h * 1.7, o.seed), m = ringNoise(a, Math.round(cells / 2.6), h * 0.9 + 40, o.seed + 5), q = ringNoise(a, cells * 2, h * 3.1, o.seed + 9);
    return (Math.pow(1 - Math.abs(2 * n - 1), 1.5) - 0.45) * 0.03 + (m - 0.5) * 0.034 + (q - 0.5) * 0.011;
  };
  const span = H * 0.992 - o.crownBase, envelope = t => o.crownR * (o.profile ? o.profile(t) : Math.pow(Math.max(1 - t, 0), 0.72) * (0.55 + 0.45 * smoothstep(0, 0.22, t)) + 0.1 * (1 - t));
  const branches = [], tiers = Math.round(span / (habit.tier * (o.young ? 0.62 : 1))); // branches stand in loose layers with gaps between them, that is what makes the bright and dark bands of a crown
  for (let i = 0; i < o.branches; i++) {
    const u = clamp(Math.pow((i + r()) / o.branches, 0.94)) * tiers, t = clamp((Math.floor(u) + 0.5 + (r() - 0.5) * 0.55) / tiers), h = o.crownBase + span * t, az = i * GOLD + r.gauss() * 0.35, L = Math.max(0.35, envelope(t) * r.range(0.68, 1.14) * (r() < 0.12 ? 0.6 : 1)), el = habit.elevation(t) + r.gauss() * 0.13, base = axis(h);
    const d = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], rb = r.fork(i); branches.push({ t, h, L, az, seed: o.seed * 1000 + i, radius: 0.007 + 0.0085 * L, path: limb(mad(base, d, taper(h) * 0.5), d, L, { segments: 6, gravity: habit.sag(t), lift: habit.lift(t), wander: 0.16, rnd: rb }) });
  }
  const stubs = [];
  for (let i = 0; i < o.stubs; i++) { const h = lerp(o.stubFrom ?? 2.2, o.crownBase + span * 0.12, ((i + r()) / o.stubs) ** 0.85), az = i * GOLD * 1.7 + r() * 1.5, el = r.range(-0.55, 0.2), long = r() < 0.34, L = long ? r.range(0.6, 1.9) : r.range(0.06, 0.34); const d = [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)], a = az; stubs.push({ h, long, L, radius: long ? r.range(0.008, 0.017) : r.range(0.009, 0.022), path: limb(mad(axis(h), d, body(h, a) * 0.86), d, L + 0.03, { segments: long ? 5 : 2, gravity: long ? 0.45 : 0.1, lift: long ? 0.3 : 0, wander: long ? 0.3 : 0.12, rnd: r.fork(500 + i) }) }); }
  const cy = o.crownBase + span * 0.42, hy = span * 0.62;
  /** Shading normal and occlusion inside the crown. A branch keeps most of its own direction, so its upper side is bright and the gap below it stays dark. */
  const crown = {
    normal: (p, n) => { const a = axis(p[1]), q = norm([(p[0] - a[0]) / o.crownR, 0.35 + ((p[1] - cy) / hy) * 0.4, (p[2] - a[2]) / o.crownR]); return norm(add(mul(q, 0.35), mul(dot(n, q) + n[1] * 0.8 < 0 ? mul(n, -1) : n, 0.75))); },
    ao: p => { const a = axis(p[1]), t = clamp((p[1] - o.crownBase) / span), R = Math.max(envelope(t), 0.4), d = Math.hypot(p[0] - a[0], p[2] - a[2]) / R; return clamp(lerp(0.14, 1, smoothstep(0.08, 0.95, d)) * lerp(0.78, 1, smoothstep(-0.05, 0.4, t)) + 0.25 * smoothstep(0.85, 1, t)); },
  };
  return { ...o, habit, axis, taper, body, relief, runners, branches, stubs, crown, span, envelope, rnd: seed => rng(o.seed * 77 + seed) };
}

/** Everything close to the ground follows it, so a trunk stands on a slope without a gap or a cut. */
const HUG = h => 1 - smoothstep(0.02, 0.7, h);
function trunk(w, T, { sides, rows, relief = 0, fade = null }) {
  const circ = Math.max(1, Math.round((TAU * T.girth) / BARK_TILE.w)), kind = T.habit.bark === BARK.sugi ? 1 : -1, start = w.count;
  const R = (h, a) => T.body(h, a) + (relief ? T.relief(h, a) * (fade ? fade(h) : 1) : 0);
  lathe(w, { rows: rows.length, sides, uTiles: circ, v: i => rows[i] / BARK_TILE.h, hug: i => HUG(rows[i]), at: (i, a) => { const h = rows[i], c = T.axis(h), q = R(h, a); return [c[0] + Math.cos(a) * q, h, c[2] + Math.sin(a) * q]; },
    color: (i, a) => { const h = rows[i], near = fade ? fade(h) : 1, cav = relief ? lerp(0.86, lerp(0.6, 1, smoothstep(-0.02, 0.014, T.relief(h, a))), near) : 0.86, inCrown = smoothstep(T.crownBase - 2, T.crownBase + 2.5, h); return [cav * lerp(1, 0.4, inCrown) * lerp(0.55, 1, smoothstep(-0.1, 0.35, h)), 0, 0.3, 0]; } });
  w.mark(start, kind);
}
function roots(w, T, { sides, step }) {
  const kind = T.habit.bark === BARK.sugi ? 1 : -1, start = w.count;
  for (const q of T.runners) tube(w, q.path.filter((_, i) => i % step === 0), { sides, radius: t => q.R * (1 - 0.72 * t), uTiles: 0.3, vScale: 0.5, v0: q.R * 30, hug: 1, color: t => [lerp(0.8, 0.6, t), 0, 0.55, 0] });
  w.mark(start, kind);
}
/** Needles, sprigs and strips of bark that pile up against the foot. */
function litter(w, T) {
  const r = T.rnd(17), n = 9, up = () => [0, 1, 0];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r.gauss() * 0.15, o = [Math.cos(a), 0, Math.sin(a)], r0 = T.body(0.03, a), L = r.range(0.4, 0.62), h = r.range(0.03, 0.09);
    strip(w, { path: [[o[0] * (r0 - 0.03), h, o[2] * (r0 - 0.03)], [o[0] * (r0 + L * 0.3), h * 0.35 + 0.02, o[2] * (r0 + L * 0.3)], [o[0] * (r0 + L), 0.012, o[2] * (r0 + L)]], side: [o[2], 0, -o[0]], width: r.range(0.5, 0.72), layer: TWIGS.litter[0], cols: 2, mirror: r() < 0.5, normal: up, ao: (p, t) => lerp(0.55, 1, t), flex: () => 0, tint: r(), hug: 1 });
  }
}
/** Loose strips of bark that stand off the trunk: they break up the outline. */
function peelings(w, T, count, top) {
  const r = T.rnd(3), kind = T.habit.bark === BARK.sugi ? 1 : -1, circ = Math.max(1, Math.round((TAU * T.girth) / BARK_TILE.w));
  for (let i = 0; i < count; i++) {
    const a0 = r() * TAU, h0 = 0.3 + (top - 0.4) * r() ** 1.15, L = r.range(0.14, 0.6), wd = r.range(0.010, 0.030), up = r() < 0.4, lift = r.range(0.006, 0.030), lean = r.gauss() * 0.05, rows = 4, at = w.count;
    for (let j = 0; j <= rows; j++) { const s = j / rows, free = up ? s : 1 - s, h = h0 + s * L, q = T.body(h, a0) + T.relief(h, a0) + 0.003 + lift * free * free, half = (wd * 0.5 * (0.45 + 0.55 * Math.sin(Math.PI * (0.12 + 0.76 * s)))) / q;
      for (const e of [-1, 1]) { const a = a0 - e * half + lean * s, c = T.axis(h), o = [Math.cos(a), 0, Math.sin(a)]; w.vert([c[0] + o[0] * q, h, c[2] + o[2] * q], norm(add(o, [e * o[2] * 0.35, (up ? -1 : 1) * free * lift * 6, -e * o[0] * 0.35])), (1 - a / TAU) * circ + 0.21, (h + i * 0.37) / BARK_TILE.h, [0.9, 0, 0, 0.12], [o[2], 0, -o[0], kind]); } }
    for (let j = 0; j < rows; j++) { const b = at + j * 2; w.quad(b, b + 1, b + 3, b + 2); }
  }
}
function wood(w, T, { sides, segments, minL = 0, stubSides, stubMin = 0 }) {
  const kind = T.habit.bark === BARK.sugi ? 1 : -1, start = w.count;
  for (const b of T.branches) { if (b.L < minL) continue; const path = Array.from({ length: segments + 1 }, (_, i) => along(b.path, i / segments)); tube(w, path, { sides, radius: t => b.radius * (1 - 0.82 * t), uTiles: 0.12, vScale: 0.5, v0: b.seed % 7, color: t => { const p = along(b.path, t); return [T.crown.ao(p) * 0.8, 0.1 + 0.55 * t * t * Math.min(1, b.L / 2.5), 0.2, 0.35]; } }); }
  for (const b of T.stubs) { if (b.L < stubMin) continue; const n = b.path.length - 1, pts = stubSides > 3 ? [...b.path, mad(b.path[n], norm(sub(b.path[n], b.path[n - 1])), b.radius * 0.8)] : b.path, m = pts.length - 1; tube(w, pts, { sides: stubSides, radius: t => (t > 0.999 ? 0.0004 : b.radius * (1.25 - (b.long ? 0.95 : 0.5) * ((t * m) / n))), uTiles: 0.12, vScale: 0.5, v0: b.h, color: t => [0.92, b.long ? 0.12 * t * t : 0, b.long ? 0.15 : 0.5, 1] }); }
  w.mark(start, kind);
}

/** Bare twigs on the long dead branches. */
function deadTwigs(w, T) {
  T.stubs.filter(b => b.long).forEach((b, i) => {
    const r = T.rnd(210 + i); for (let j = 0; j < 2; j++) { const s = 0.35 + 0.5 * j + r() * 0.1, p = along(b.path, s), d = norm(sub(along(b.path, s + 0.1), along(b.path, s - 0.1))), dir = norm(add(d, [r.gauss() * 0.4, -0.25, r.gauss() * 0.4])), L = clamp(b.L * 0.75, 0.35, 1.1); card(w, { base: p, dir, side: norm(cross(dir, norm([r.gauss(), 1, r.gauss()]))), length: L, width: L * BOUGH_ASPECT, layer: BOUGHS.dead[0], droop: 0.3, fold: 0.25, rows: 2, cols: 1, normal: (q, n) => (n[1] < 0 ? mul(n, -1) : n), ao: () => 0.8, flex: t => 0.12 + 0.2 * t }); }
  });
}

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/** Bough settings per level: rows and columns of the cards. The branches themselves are the same in all of them. */
const BOUGH_LOD = [
  { rows: 4, cols: 2, forks: 2, forkRows: 2, forkCols: 2, curtain: 3 },
  { rows: 3, cols: 1, forks: 2, forkRows: 2, forkCols: 1, curtain: 2 },
  { rows: 2, cols: 1, forks: 2, forkRows: 1, forkCols: 1, curtain: 1 },
];

/** Meshes one level of detail. -> { wood, boughs, sprays: geometries (sprays only when close), triangles } */
export function meshConifer(T, level) {
  const w = new MeshWriter(), f = new MeshWriter(), g = new MeshWriter(), H = T.height, sp = T.species, layers = BOUGHS[sp], young = T.young;
  if (level === 0) {
    if (young) { trunk(w, T, { sides: 12, rows: [-0.4, 0, 0.15, 0.4, 0.9, ...range(1.6, H - 0.02, 8)] }); wood(w, T, { sides: 3, segments: 4, stubSides: 4 }); }
    else {
      const near = [-0.5, -0.2, -0.06, 0.02, 0.08, 0.14, 0.21, 0.29, 0.38, 0.49, 0.62, 0.77, ...range(0.93, 4.6, 24)];
      trunk(w, T, { sides: 42, rows: near, relief: 1, fade: h => smoothstep(4.6, 3.6, h) }); trunk(w, T, { sides: 14, rows: [4.45, ...range(6, H - 0.03, 8)] }); roots(w, T, { sides: 6, step: 1 });
      peelings(w, T, 70, 4.6); wood(w, T, { sides: 3, segments: 2, stubSides: 4 }); deadTwigs(f, T); litter(g, T);
    }
    if (young) { boughs(f, T, { ...BOUGH_LOD[0], rows: 3, layers }); leader(f, T, { layers: layers.frond, size: 0.8, aspect: BOUGH_ASPECT, rows: 2, cols: 2, count: 4 }); core(f, T, { count: 2, rows: 1 });
      sprays(g, T, { salt: 1, step: 0.62, size: 0.62, layers: TWIGS[sp], aspect: TWIG_ASPECT, rows: 2, cols: 2 }); }
    else { boughs(f, T, { ...BOUGH_LOD[0], layers }); leader(f, T, { layers: layers.frond, size: 1.5, aspect: BOUGH_ASPECT, rows: 3, cols: 2, count: 5 }); core(f, T, { count: 5, rows: 2 });
      sprays(g, T, { salt: 1, step: 0.55, size: 1.05, layers: TWIGS[sp], aspect: TWIG_ASPECT, rows: 2, cols: 2, tips: false, keep: (i, b) => b.h < 11 && b.L > 1 }); } // the lower branches of edge trees come close to the lane
  } else if (level === 1) {
    trunk(w, T, { sides: young ? 6 : 14, rows: young ? [-0.4, 0, 0.3, 1.2, H * 0.5, H - 0.02] : [-0.5, 0.02, 0.14, 0.32, 0.6, 1.1, 2.4, 5, ...range(9, H - 0.03, 4)] });
    if (!young) roots(w, T, { sides: 3, step: 3 }); wood(w, T, { sides: 3, segments: 2, minL: T.crownR * 0.72, stubSides: 3, stubMin: 0.6 }); if (!young) deadTwigs(f, T);
    boughs(f, T, { ...BOUGH_LOD[1], layers }); leader(f, T, { layers: layers.frond, size: young ? 0.8 : 1.5, aspect: BOUGH_ASPECT, rows: 2, cols: 1, count: 4 }); core(f, T, { count: young ? 2 : 5, rows: 1 });
  } else {
    trunk(w, T, { sides: young ? 4 : 7, rows: young ? [-0.3, 0.3, H * 0.6, H - 0.1] : [-0.4, 0.06, 0.32, 1, 3, 9, H * 0.7, H - 0.2] });
    boughs(f, T, { ...BOUGH_LOD[2], every: young ? 2 : 1, layers }); leader(f, T, { layers: layers.frond, size: young ? 0.8 : 1.5, aspect: BOUGH_ASPECT, rows: 1, cols: 1, count: 2 }); core(f, T, { count: young ? 1 : 3, rows: 1 });
  }
  return { wood: w.build(), boughs: f.count ? f.build() : null, sprays: g.count ? g.build() : null, triangles: w.triangles + f.triangles + g.triangles };
}

const pointed = t => Math.pow(1 - t, 0.85) * (0.6 + 0.4 * smoothstep(0, 0.12, t)) + 0.06;
/** The trees of this forest. Interior trees carry a high crown, edge trees keep green branches much lower. */
export const CEDARS = [
  { species: 'sugi', seed: 3, height: 27.5, girth: 0.215, crownBase: 14.5, crownR: 2.7, branches: 78, stubs: 30, sweep: 0.12, bend: 0.12 },
  { species: 'sugi', seed: 8, height: 30, girth: 0.265, crownBase: 12.2, crownR: 3.1, branches: 80, stubs: 32, sweep: 0.2, bend: 0.16 },
  { species: 'hinoki', seed: 15, height: 24, girth: 0.18, crownBase: 11.2, crownR: 2.6, branches: 80, stubs: 30, sweep: 0.08, bend: 0.14 },
  { species: 'sugi', seed: 21, height: 25.5, girth: 0.24, crownBase: 5.2, crownR: 3.2, branches: 82, stubs: 14, sweep: 0.05, bend: 0.1, profile: pointed },
  { species: 'fir', seed: 34, height: 26, girth: 0.225, crownBase: 4.4, crownR: 3.7, branches: 80, stubs: 12, sweep: 0.06, bend: 0.08, profile: pointed },
];
export const YOUNG = [
  { species: 'sugi', young: true, seed: 41, height: 6.4, girth: 0.055, crownBase: 0.45, crownR: 1.3, branches: 104, stubs: 0, sweep: 0.05, bend: 0.06, profile: t => Math.pow(1 - t, 0.8) * (0.7 + 0.3 * smoothstep(0, 0.15, t)) + 0.08 },
  { species: 'fir', young: true, seed: 47, height: 4.6, girth: 0.05, crownBase: 0.3, crownR: 1.5, branches: 92, stubs: 0, sweep: 0.04, bend: 0.04, profile: t => Math.pow(1 - t, 0.9) * (0.75 + 0.25 * smoothstep(0, 0.1, t)) + 0.07 },
];
