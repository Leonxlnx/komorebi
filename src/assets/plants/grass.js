// Grass: loose tufts and low uneven patches. Near: single tapered blades over a mat of small photographed sods. Far: sods only, so the cover stays dense and soft.
import { rng, noise2 } from '../../core/rng.js';
import { PlantMesh, V, UP, polar, frame, roll } from './mesh.js';

const { sin, cos, min, max, sqrt, hypot, pow } = Math;
const GOLD = 2.39996, clamp = x => min(1, max(0, x)), lerp = (a, b, t) => a + (b - a) * t;
const BLADES = { fresh: 'bladeFresh', yellow: 'bladeYellow', dry: 'bladeDry', sedge: 'bladeSedge' }, SOD = { fresh: 0, yellow: 1, mixed: 2, sedge: 3 };

/** One blade: rises steeply, then hangs over. Near, long blades get seven triangles and short ones three, then three, then one. */
function blade(M, cells, b, lod, widen) {
  const n = lod ? 3 - lod : b.long ? 4 : 2, path = [], p = b.p.clone(), sub = 4;
  for (let i = 0; i <= n; i++) {
    const t = i / n, el = q => b.rise - b.arch * pow(q, 1.4), d = polar(b.az, el(t)), side = V(-sin(b.az), 0, cos(b.az)).multiplyScalar(cos(b.twist * t)).addScaledVector(UP, sin(b.twist * t) * 0.5).normalize(), normal = V().crossVectors(side, d).normalize();
    if (normal.y < 0) { normal.negate(); side.negate(); }
    path.push({ p: p.clone(), side, normal: normal.addScaledVector(UP, 0.35).normalize(), w: b.w * widen * (n === 1 ? 1.2 : 1 - 0.25 * t), ao: lerp(b.ao, 1, pow(t, 0.7)), flex: t * t * b.L * 2.2 });
    if (i < n) for (let k = 0; k < sub; k++) { p.addScaledVector(polar(b.az, el(t + (k + 0.5) / (n * sub))), b.L / (n * sub)); p.y = max(p.y, 0.004); }
  }
  M.ribbon(path, cells[b.kind], { tip: true, puff: 0.55, tint: b.tint, phase: b.ph, v0: 0.03, v1: 0.98 });
}
const makeBlade = (r, o) => {
  const a = r() * 6.283, d = o.R * sqrt(r()), out = clamp(d / o.R), mix = o.mix[Math.floor(r() * o.mix.length)], old = mix === 'dry' ? 1 : 0, long = r() < 0.3; // dead blades hang low
  return { p: V(cos(a) * d, -0.015, sin(a) * d), az: a + r.gauss() * o.mess, long, rise: lerp(1.5, o.low, out) + r.gauss() * 0.14 - old * 0.4, arch: r.range(0.35, 1) * o.arch + old * 0.5, L: o.h * (long ? r.range(0.7, 1.1) : r.range(0.3, 0.72)) * lerp(1.05, 0.8, out) * (1 - old * 0.15), w: o.w * r.range(0.7, 1.2), twist: r.gauss() * 0.9, ao: 0.28 + 0.12 * out, kind: BLADES[mix], tint: clamp(0.5 + r.gauss() * 0.24), ph: r() };
};

/** Card with a small tuft, leaning outwards. */
const makeSod = (r, x, z, h, kinds) => ({ p: V(x, -0.012, z), az: r() * 6.283, tilt: r.range(0.9, 1.45), h: h * r.range(0.7, 1.3), k: SOD[r.pick(kinds)], tint: clamp(0.5 + r.gauss() * 0.22), roll: r.gauss() * 0.15, ph: r() });
function sodCard(M, cells, s, lod) {
  const c = cells['sod' + s.k], f = roll(frame(polar(s.az, s.tilt)), s.roll), L = s.h * [1, 1.15, 1.35][lod]; f.normal.lerp(UP, 0.65).normalize(); // lit like the ground it covers
  if (f.normal.y < 0) f.normal.negate();
  M.leaf(s.p, f, L, L * c.hw * [1, 1.25, 1.6][lod], c, { segs: 1, curl: 0.3, tint: s.tint, ao: 0.55, ao1: 1, flex: 0, flex1: s.h * 2, phase: s.ph, puff: 0.1 });
}

/** Patch of short grass seen from above, a hand's breadth across. It closes the ground between the standing sods and hides their feet. */
const makeTurf = (r, x, z, size, kinds, ao = 0.8) => ({ p: V(x, r.range(0.002, 0.012), z), a: r() * 6.283, n: V(r.gauss() * 0.1, 1, r.gauss() * 0.1).normalize(), size: size * r.range(0.75, 1.25), k: SOD[r.pick(kinds)], tint: clamp(0.5 + r.gauss() * 0.22), ph: r(), ao });
function turfCard(M, cells, s, lod) { const h = V(cos(s.a), 0, sin(s.a)); M.cap(s.p, frame(h.addScaledVector(s.n, -h.dot(s.n)), s.n), s.size * [1, 1.1, 1.35][lod], cells['turf' + s.k], { lift: 0.16, tint: s.tint, ao: s.ao, flex: 0, phase: s.ph, puff: 0.25 }); }

/** Flower stalk: hair-thin, green below, straw above, nodding a little, the head follows its last direction. */
const makeStalk = (r, o) => ({ p: polar(r() * 6.28, 0, o.R * 0.5 * r()).setY(-0.01), az: r() * 6.28, h: o.stalk * r.range(0.75, 1.2), nod: r.range(0.25, 0.75), face: r() * 6.28, head: r.range(0.065, 0.1) * (o.panicle ? 1.5 : 1), cell: (o.panicle ? 'panicle' : 'spike') + r.int(0, 1), tint: clamp(0.35 + r.gauss() * 0.2), ph: r() });
function stalk(M, cells, s, lod) {
  const n = 3 - min(lod, 1), pts = [], p = s.p.clone(), el = t => 1.5 - s.nod * t * t, side = V(-sin(s.face), 0, cos(s.face)), normal = V(cos(s.face), 0.4, sin(s.face)).normalize();
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push({ p: p.clone(), side, normal, w: lerp(0.0008, 0.00042, t), ao: 0.4 + 0.6 * t, flex: 0.5 * t * t }); for (let k = 0; k < 4 && i < n; k++) p.addScaledVector(polar(s.az, el(t + (k + 0.5) / (n * 4))), s.h / (n * 4)); }
  M.ribbon(pts.slice(0, n), cells.bladeFresh, { tint: 0.7, phase: s.ph }); M.ribbon(pts.slice(n - 1), cells.bladeDry, { tint: s.tint, phase: s.ph });
  const c = cells[s.cell], d = polar(s.az, el(1)), v0 = 0.24, L = s.head * (1 - v0); // the cell starts with bare stem, the card starts at the first grains
  M.leaf(pts[n].p.clone().addScaledVector(d, -L * 0.2), frame(d, normal), L, s.head * c.hw * (lod ? 1.15 : 1), c, { segs: lod ? 1 : 2, curl: 0.35, tint: s.tint, ao: 0.85, ao1: 1, flex: 0.5, flex1: 0.7, phase: s.ph, v0 });
}

function tuft(cells, seed, o) {
  const r = rng(seed), B = Array.from({ length: o.n }, () => makeBlade(r, o)), S = Array.from({ length: o.stalks || 0 }, () => makeStalk(r, o)), D = Array.from({ length: o.sods }, (_, i) => { const a = i * GOLD + r() * 0.5, d = o.R * 1.1 * sqrt((i + 0.3) / o.sods); return makeSod(r, cos(a) * d, sin(a) * d, o.h * 0.5, o.sod); });
  const G = Array.from({ length: o.turf ?? 3 }, (_, i) => { const a = i * GOLD + 1, d = o.R * 0.9 * sqrt((i + 0.2) / (o.turf ?? 3)); return makeTurf(r, cos(a) * d, sin(a) * d, max(0.075, o.R * 0.62), o.sod); });
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh(), step = [1, 2.6, 7][lod], wide = [1, 1.25, 1.8][lod];
    for (let i = 0; i < B.length; i += step) blade(M, cells, B[i | 0], lod, wide); D.forEach((s, i) => { if (lod < 2 || i % 2 === 0) sodCard(M, cells, s, lod); }); G.forEach(s => turfCard(M, cells, s, lod)); S.forEach((s, i) => { if (lod < 2) stalk(M, cells, s, lod); });
    return M;
  });
}

/** Patch of more than a metre that follows the ground: a ragged mat of short grass with holes, clover, plantain, dandelion, small weeds. */
function meadow(cells, seed, o) {
  const r = rng(seed), B = [], W = [], D = [], G = [], R = o.R, rim = (x, z) => clamp(1.25 - hypot(x, z) / R);
  const grow = (n, put) => { for (let i = 0, k = 0; i < n && k < 9999; k++) { const a = k * GOLD, d = R * sqrt(r()), x = cos(a) * d, z = sin(a) * d, thick = noise2(x * 3.2 + seed, z * 3.2, seed) + 0.25 * rim(x, z) - 0.2; if (thick < o.bare) continue; put(x, z, clamp((thick - o.bare) * 2.2)); i++; } }; // holes and thick spots
  grow(o.turf, (x, z, t) => G.push(makeTurf(r, x * 0.86, z * 0.86, lerp(0.075, 0.13, t), o.sod, lerp(0.42, 0.85, t)))); // the thin border lies in its own shade, so a patch grows out of the soil
  grow(o.sods, (x, z, t) => D.push(makeSod(r, x, z, o.h * lerp(0.45, 1.05, t), o.sod)));
  grow(o.blades, (x, z, t) => { const b = makeBlade(r, { ...o, R: 0.04 }); b.p.x += x; b.p.z += z; b.L *= lerp(0.5, 1.1, t); B.push(b); });
  for (let i = 0; i < o.weeds; i++) {
    const a = r() * 6.28, d = R * sqrt(r()), p = V(cos(a) * d, 0, sin(a) * d), k = r(), ph = r(), tint = clamp(0.5 + r.gauss() * 0.2);
    if (k < 0.62) for (let j = 0; j < 5; j++) W.push({ clover: true, p: p.clone().add(V(r.gauss() * 0.05, r.range(0.025, 0.075), r.gauss() * 0.05)), a: r() * 6.28, size: r.range(0.013, 0.021), n: V(r.gauss() * 0.25, 1, r.gauss() * 0.25).normalize(), ph, tint: clamp(tint + r.gauss() * 0.1) });
    else { const cell = k < 0.78 ? 'plantain' : k < 0.9 ? 'dandelion' : 'weedleaf', n = r.int(5, 7); for (let j = 0; j < n; j++) W.push({ cell, p, a: j * GOLD + a, el: r.range(0.15, 0.75), L: r.range(0.08, 0.14) * (cell === 'weedleaf' ? 0.7 : 1), curl: r.range(0.5, 1.1), ph, tint }); }
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh(), step = [1, 4, 0][lod], c = cells.clover;
    D.forEach((s, i) => { if (i % [1, 2, 4][lod] === 0) sodCard(M, cells, s, lod); });
    G.forEach((s, i) => { if (lod < 2 || i % 3 === 0) turfCard(M, cells, lod === 2 ? { ...s, size: s.size * 1.25 } : s, lod); });
    if (step) for (let i = 0; i < B.length; i += step) blade(M, cells, B[i], lod, 1 + lod * 0.4);
    W.forEach((w, i) => {
      if ((lod === 1 && i % 3) || (lod === 2 && i % 9)) return; const k = [1, 1.6, 2.4][lod];
      if (w.clover) { const f = frame(V(cos(w.a), 0, sin(w.a)), w.n), s = w.size * k; M.leaf(w.p.clone().addScaledVector(f.dir, -s), f, s * 2, s, c, { segs: 1, tint: w.tint, ao: 0.75, flex: 0.1, phase: w.ph }); }
      else { const l = cells[w.cell], d = polar(w.a, w.el), L = w.L * (lod === 2 ? 1.5 : 1); M.leaf(w.p, frame(d), L, L * l.hw * (lod ? 1.3 : 1), l, { segs: lod ? 1 : 2, curl: w.curl, tint: w.tint, ao: 0.5, ao1: 0.95, flex: 0.02, flex1: 0.2, phase: w.ph }); }
    });
    return M;
  });
}

export function buildGrass({ cells }) {
  const D = [13, 30, 80], shadow = [1, null, null], cap = [900, 2600, 7000], base = { shade: [1.22, 1.34, 1.5], sun: [1.08, 1.2, 1.4], roughness: 0.42, floor: 0.38, sway: 0.085, flutter: 0.012, leafVar: 0.6, plantVar: 0.4, trans: 0.36, solid: 0.2, wear: 0.4, shine: 0.7 };
  const T = (name, seed, o, mat = {}) => ({ name, meshes: tuft(cells, seed, o), dists: D, shadow, cap, mat: { ...base, ...mat } });
  const mead = (name, seed, o) => ({ name, meshes: meadow(cells, seed, o), dists: D, shadow, cap: [260, 900, 3200], mat: { ...base, hug: true, sway: 0.07, floor: 0.42, wear: 0.45, sun: [0.98, 1.1, 1.35], leafVar: 0.8 }, sink: 0.005 });
  const f = 'fresh', y = 'yellow', d = 'dry', s = 'sedge', m = 'mixed';
  return {
    grass: [
      T('grass-lush', 4, { n: 58, sods: 12, sod: [f, f, m], R: 0.1, h: 0.29, w: 0.0026, low: 0.75, arch: 1.6, mess: 0.8, mix: [f, f, f, f, y, y, f, d] }),
      T('grass-seed', 7, { n: 50, sods: 20, sod: [f, f, m, y], R: 0.2, h: 0.21, w: 0.0024, low: 0.7, arch: 1.5, mess: 1.2, mix: [f, f, y, y, f, d], stalks: 2, stalk: 0.3 }),
      T('grass-sedge', 11, { n: 60, sods: 8, sod: [s], R: 0.07, h: 0.4, w: 0.0025, low: 0.6, arch: 1.95, mess: 0.5, mix: [s, s, s, s, s, f, d] }, { roughness: 0.36, sun: [1.2, 1.3, 1.4] }),
      T('grass-dry', 15, { n: 54, sods: 12, sod: [y, y, m], R: 0.12, h: 0.24, w: 0.0021, low: 0.5, arch: 1.7, mess: 1.2, mix: [d, d, y, y, f, f], stalks: 1, stalk: 0.3, panicle: true }, { sun: [1.3, 1.3, 1.3] }),
      T('grass-panicle', 19, { n: 50, sods: 20, sod: [f, f, y, m], R: 0.17, h: 0.24, w: 0.0027, low: 0.75, arch: 1.6, mess: 1, mix: [f, f, f, y, y], stalks: 2, stalk: 0.36, panicle: true }),
    ],
    meadow: [
      mead('meadow-lush', 22, { R: 0.68, bare: 0.24, blades: 130, sods: 135, turf: 26, sod: [f, f, m, y], weeds: 12, h: 0.2, w: 0.0026, low: 0.8, arch: 1.4, mess: 1, mix: [f, f, f, y, y, f, d] }),
      mead('meadow-weeds', 26, { R: 0.64, bare: 0.3, blades: 80, sods: 95, turf: 22, sod: [f, y, m], weeds: 28, h: 0.14, w: 0.0024, low: 0.75, arch: 1.4, mess: 1.2, mix: [f, y, y, d, f] }),
      mead('meadow-thin', 31, { R: 0.66, bare: 0.36, blades: 75, sods: 70, turf: 14, sod: [y, m, f], weeds: 9, h: 0.13, w: 0.0022, low: 0.65, arch: 1.5, mess: 1.4, mix: [y, y, d, f, f] }),
    ],
  };
}
