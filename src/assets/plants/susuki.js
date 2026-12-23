// Pampas grass (susuki, Miscanthus sinensis): a fountain of long arching blades and tall stalks with silky plumes that all lean the same way.
import { rng } from '../../core/rng.js';
import { PlantMesh, V, UP, polar, frame, roll } from './mesh.js';

const { sin, cos, min, max, pow, sqrt } = Math, TAU = Math.PI * 2, GOLD = 2.39996, clamp = x => min(1, max(0, x));

/** Plume for the atlas: slender fingers from a short axis, each one silky with fine hair, all falling to one side. */
export function drawPlume(M, r, { L, W }) {
  const n = 17;
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), y0 = L * (0.04 + 0.42 * f), l = L * (0.62 - 0.22 * f) * r.range(0.85, 1.05), s = (i % 2 ? 1 : -1) * r.range(0.25, 1), a0 = s * (0.42 - 0.2 * f), droop = 0.5 + r.range(0, 0.35), pts = [], tone = r.range(0.25, 0.9), z = r.range(0, 0.006);
    let x = 0.05 * L * f, y = y0;
    for (let k = 0; k <= 16; k++) { pts.push([Math.max(-W, min(W, x)), min(L * 0.985, y), z]); const g = a0 + droop * pow(k / 16, 1.6); x += (sin(g) * l) / 16 * 0.55; y += (cos(g) * l) / 16; }
    M.sweep(null, pts, t => 0.0007 * (1 - 0.6 * t), { r: tone * 0.5, ao: 0.6, ao1: 0.95 });
    for (let k = 1; k <= 15; k++) for (let q = 0; q < 5; q++) { // hair
      const p = pts[k], d = pts[k + 1] || p, a = Math.atan2(d[0] - pts[k - 1][0], d[1] - pts[k - 1][1]) + r.gauss() * 0.55, h = 0.013 * r.range(0.6, 1.2) * (1 - 0.4 * (k / 16)), u = r() * 0.9;
      const bx = p[0] + (d[0] - p[0]) * u, by = p[1] + (d[1] - p[1]) * u; M.sweep(null, [0, 0.5, 1].map(t => [bx + sin(a + t * 0.3) * h * t, by + cos(a + t * 0.3) * h * t, z + 0.001 + 0.001 * t]), t => 0.00042 * (1 - 0.75 * t), { r: clamp(tone + r.gauss() * 0.15) * 0.95, ao: r.range(0.7, 1) });
    }
  }
}
/** The whole clump from the side, for the distance. r above .975 selects the second colour of the skin: the plumes. */
export function drawFarSusuki(M, seed, { L, W }) {
  const r = rng(seed);
  for (let i = 0; i < 90; i++) { const a = r.gauss() * 0.42, l = L * r.range(0.4, 0.78), bend = Math.sign(a || 1) * r.range(0.3, 1.5), pts = []; let x = r.gauss() * 0.05, y = 0; for (let k = 0; k <= 9; k++) { pts.push([max(-W * 0.97, min(W * 0.97, x)), max(0, y), r.range(0, 0.001) + i * 0.0003]); const g = a + bend * pow(k / 9, 1.7); x += (sin(g) * l) / 9; y += (cos(g) * l) / 9; } M.sweep(null, pts, t => 0.0055 * pow(1 - pow(t, 2.2), 0.8) + 0.0004, { r: r.range(0.1, 0.9), ao: 0.35, ao1: 1 }); }
  for (let i = 0; i < 8; i++) {
    const a = (i / 7 - 0.5) * 0.5 + r.gauss() * 0.05, h = L * r.range(0.72, 0.84), x1 = sin(a) * h * 0.9, stalk = [0, 0.5, 1].map(t => [x1 * t, h * t, 0.03]); M.sweep(null, stalk, () => 0.003, { r: 0.6, ao: 0.6, ao1: 1 });
    for (let q = 0; q < 7; q++) { const s = r.gauss() * 0.16 + 0.12, l = L * r.range(0.12, 0.165); M.sweep(null, [0, 1, 2, 3, 4].map(k => { const t = k / 4; return [max(-W, min(W, x1 + sin(a + s * (0.5 + t)) * l * t)), min(L * 0.99, h - 0.05 + cos(a + s * t) * l * t), 0.04 + q * 0.001]; }), t => 0.0062 * pow(sin(Math.PI * (0.12 + 0.86 * t)), 0.7), { r: 0.99, ao: r.range(0.75, 1) }); }
  }
}

export function buildSusuki({ cells }) {
  const r = rng(73), B = [], S = [], wind = 0.6; // every plume nods towards the same side
  for (let i = 0; i < 66; i++) { const f = (i + 0.5) / 66, a = i * GOLD + r.gauss() * 0.3; B.push({ a, d: 0.13 * sqrt(f), rise: 1.5 - 0.5 * f + r.gauss() * 0.08, arch: r.range(0.7, 1.75), L: r.range(0.75, 1.25) * (1 - 0.18 * f), w: r.range(0.0042, 0.0075), twist: r.gauss() * 0.6, cell: ['bladeYellow', 'bladeDry', 'bladeYellow', 'bladeFresh'][r.int(0, 3)], tint: clamp(0.5 + r.gauss() * 0.22), ph: r() }); }
  for (let i = 0; i < 9; i++) { const f = (i + 0.5) / 9, a = i * GOLD + 0.4; S.push({ a, d: 0.09 * sqrt(f), lean: 0.05 + 0.22 * f + r.gauss() * 0.03, h: r.range(1.08, 1.4) * (1 - 0.08 * f), L: r.range(0.36, 0.46), face: r() * TAU, k: i % 2, tint: clamp(0.5 + r.gauss() * 0.2), ph: r() }); }
  const nod = V(cos(wind), 0, sin(wind)), meshes = [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    if (lod === 2) { const c = cells.susukiFar, L = 1.72; for (const a of [0.3, 0.3 + Math.PI / 2]) M.leaf(V(0, -0.02, 0), { dir: UP.clone(), side: V(cos(a), 0, sin(a)), normal: V(-sin(a), 0, cos(a)).addScaledVector(UP, 0.8).normalize() }, L, L * c.hw, c, { segs: 1, curl: 0, tint: 0.5, ao: 0.6, ao1: 1, flex: 0, flex1: 0.9, phase: 0.4, puff: 0.3 }); return M; }
    const n = [5, 3][lod], wide = [1, 1.9][lod];
    B.forEach((b, i) => {
      if (lod && i % 2) return; const path = [], p = V(cos(b.a) * b.d, -0.015, sin(b.a) * b.d);
      for (let k = 0; k <= n; k++) { const t = k / n, d = polar(b.a, b.rise - b.arch * pow(t, 1.5)), side = V(-sin(b.a), 0, cos(b.a)).multiplyScalar(cos(b.twist * t)).addScaledVector(UP, sin(b.twist * t) * 0.5).normalize(), normal = V().crossVectors(side, d).normalize(); if (normal.y < 0) { normal.negate(); side.negate(); }
        path.push({ p: p.clone(), side, normal: normal.addScaledVector(UP, 0.3).normalize(), w: b.w * wide * (1 - 0.35 * t), ao: 0.4 + 0.6 * pow(t, 0.6), flex: t * t * 0.8 }); for (let q = 0; q < 4 && k < n; q++) { p.addScaledVector(polar(b.a, b.rise - b.arch * pow((k + (q + 0.5) / 4) / n, 1.5)), b.L / (n * 4)); p.y = max(p.y, 0.01); } }
      M.ribbon(path, cells[b.cell], { tip: true, puff: 0.5, tint: b.tint, phase: b.ph, v0: 0.03, v1: 0.98 });
    });
    for (const s of S) {
      const foot = V(cos(s.a) * s.d, -0.01, sin(s.a) * s.d), dir = polar(s.a, Math.PI / 2 - s.lean), side = V(-sin(s.face), 0, cos(s.face)), normal = V(cos(s.face), 0.4, sin(s.face)).normalize(), top = foot.clone().addScaledVector(dir, s.h), m = [3, 1][lod];
      M.ribbon(Array.from({ length: m + 1 }, (_, k) => { const t = k / m; return { p: foot.clone().addScaledVector(dir, s.h * t), side, normal, w: 0.0022 - 0.001 * t, ao: 0.45 + 0.55 * t, flex: 0.85 * t * t }; }), cells.bladeDry, { tint: s.tint, phase: s.ph });
      const c = cells['plume' + s.k], up = dir.clone().addScaledVector(nod, 0.22).normalize(), f = frame(up, nod.clone().multiplyScalar(-1)); if (f.normal.dot(nod) > 0) { f.normal.negate(); f.side.negate(); }
      for (const q of lod ? [0.7] : [0, Math.PI / 2]) M.leaf(top.clone().addScaledVector(dir, -0.02), roll(f, q), s.L, s.L * c.hw * (lod ? 1.15 : 1), c, { segs: lod ? 1 : 3, curl: lod ? -0.2 : (q ? 0 : -0.75), tint: s.tint, ao: 0.9, ao1: 1, flex: 0.85, flex1: 1, phase: s.ph, puff: 0.4 });
    }
    return M;
  });
  return [{ name: 'susuki', meshes, dists: [13, 34, 130], shadow: [1, null, null], cap: [70, 180, 420], sink: 0.01, mat: { shade: [1.15, 1.08, 1.02], sun: [1.4, 1.32, 1.3], leafVar: 0.4, plantVar: 0.3, roughness: 0.5, trans: 1.35, floor: 0.6, solid: 0.12, wear: 0, shine: 0.7, sway: 0.17, flutter: 0.014 } }];
}
