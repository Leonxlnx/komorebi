// Shrubs from 0.7 to 1.9 m: azalea mound, aucuba, layered viburnum, dwarf bamboo. Stems are modelled, leaves sit where stems end.
import { rng, noise2 } from '../../core/rng.js';
import { PlantMesh, V, UP, polar, frame, roll, curve } from './mesh.js';
import { stem, clumpAO, pick } from './herb.js';

const { sin, cos, min, max, PI } = Math;
const GOLD = 2.39996, clamp = x => min(1, max(0, x)), lerp = (a, b, t) => a + (b - a) * t;

/** Dense mound: leafy sprigs that point outwards between whorls seen from above, every outer shoot on its own twig, a darker inner layer behind. */
function azalea(cells, seed) {
  const r = rng(seed), R = 0.62, H = 0.82, limbs = [], tips = [], tip = pick(cells, 'azalea', 2), sprig = pick(cells, 'azaleaSprig', 2), kinds = { sprig: [], whorl: [], inner: [] };
  for (let i = 0; i < 8; i++) { const az = i * GOLD + r.gauss() * 0.3, el = lerp(1.35, 0.5, i / 7) + r.gauss() * 0.08, L = lerp(0.62, 0.52, i / 7) * r.range(0.85, 1.12), b = polar(az, 0, 0.05).add(V(0, -0.03, 0)), e = b.clone().add(polar(az, el, L)); limbs.push(curve([b, b.clone().lerp(e, 0.45).add(V(r.gauss() * 0.04, 0.05, r.gauss() * 0.04)), e], 5)); }
  const N = 268; for (let i = 0; i < N; i++) { // golden spiral over a lumpy dome
    const y = 1 - (i + 0.5) / N * 1.25, a = i * GOLD, inner = i % 7 === 5, lump = 0.78 + 0.4 * noise2(cos(a) * 1.7 + 5, sin(a) * 1.7 + y * 2.4 + 9, seed), k = (inner ? 0.62 : r() < 0.25 ? r.range(0.74, 0.92) : 1) * lump * r.range(0.93, 1.1), q = Math.sqrt(max(0, 1 - y * y));
    const p = V(cos(a) * q * R * k, max(0.06, H * (0.3 + 0.62 * y * k + 0.08 * k)), sin(a) * q * R * k), out = V(p.x / R, (p.y - H * 0.35) / H * 1.1, p.z / R).normalize();
    let best = 1e9, from = null; for (const l of limbs) for (let j = 2; j < l.length; j++) { const d = l[j].distanceTo(p); if (d < best) { best = d; from = l[j]; } }
    const kind = inner ? 'inner' : r() < 0.66 ? 'sprig' : 'whorl', dir = out.clone().multiplyScalar(kind === 'sprig' ? 1 : 0.8).addScaledVector(UP, kind === 'sprig' ? 0.35 : 0.5).add(V(r.gauss() * 0.42, r.gauss() * 0.34, r.gauss() * 0.42)).normalize();
    const t = { p, out, from, dir, size: (kind === 'sprig' ? 0.155 : 0.058) * r.range(0.7, 1.35), turn: r() * 6.28, roll: r.gauss() * 0.6, c: r.int(0, 1), tint: clamp(0.5 + 0.3 * y + r.gauss() * 0.2), ph: r(), ao: inner ? 0.4 : clumpAO(p, R, H, 0.32) * r.range(0.8, 1) }; tips.push(t); kinds[kind].push(t);
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh(), soft = t => t.out;
    limbs.forEach((l, i) => { if (lod < 2 || i % 2 === 0) stem(M, l, 0.009, 0.003, cells.stemTwig, { lod, ao0: 0.4, ao1: 0.45, flex1: 0.3, phase: i / 7 }); });
    const cap = (t, cell, size, lift) => { const h = V(cos(t.turn), 0, sin(t.turn)); M.cap(t.p, frame(h.addScaledVector(t.dir, -h.dot(t.dir)), t.dir), size, cell, { lift, tint: t.tint, ao: t.ao, flex: 0.75, phase: t.ph, soft: soft(t) }); };
    const twig = t => M.ribbon([{ p: t.from, w: 0.002, ao: 0.35, flex: 0.25 }, { p: t.p, w: 0.0011, ao: 0.55, flex: 0.6 }].map(q => ({ ...q, side: V().crossVectors(t.out, UP).normalize(), normal: t.out })), cells.stemTwig, { phase: t.ph });
    kinds.sprig.forEach((t, i) => { if (i % [1, 2, 5][lod]) return; const c = sprig[t.c], L = t.size * [1, 1.45, 2.3][lod]; if (!lod) twig(t); M.leaf(t.p.clone().addScaledVector(t.dir, -L * 0.3), roll(frame(t.dir), t.roll), L, L * c.hw, c, { segs: lod ? 1 : 2, curl: 0.5, tint: t.tint, ao: t.ao * 0.6, ao1: t.ao, flex: 0.6, flex1: 0.85, phase: t.ph, soft: soft(t) }); });
    kinds.whorl.forEach((t, i) => { if (i % [1, 3, 5][lod]) return; if (!lod) twig(t); cap(t, lod ? cells.azaleaBush : tip[t.c], lod ? [0, 0.12, 0.21][lod] : t.size, 0.34); });
    kinds.inner.forEach((t, i) => { if (i % [1, 2, 3][lod]) return; cap(t, cells.azaleaBush, [0.12, 0.16, 0.24][lod], 0.3); });
    return M;
  });
}

/** Upright green stems with whorls of big glossy leaves. */
function aucuba(cells, seed) {
  const r = rng(seed), stems = [], heads = [], R = 0.66, H = 1.35, leaf = pick(cells, 'aucuba', 4);
  for (let i = 0; i < 8; i++) {
    const az = i * GOLD + r.gauss() * 0.25, h = H * lerp(1, 0.5, i / 8) * r.range(0.9, 1.08), out = lerp(0.08, 0.42, Math.sqrt(i / 8)), b = polar(az, 0, 0.04 + 0.05 * (i / 8)).add(V(0, -0.03, 0)), e = V(cos(az) * out, h, sin(az) * out), fork = b.clone().lerp(e, 0.55).add(V(r.gauss() * 0.03, 0.04, r.gauss() * 0.03));
    const main = curve([b, fork, e], 5); stems.push({ pts: main, r: 0.0085, ph: i / 8 });
    const ends = [{ p: e, d: V(cos(az) * 0.3, 1, sin(az) * 0.3) }, { p: main[3], d: V(cos(az) * 0.4, 1, sin(az) * 0.4), low: true }, { p: main[2], d: V(cos(az + 1.5) * 0.7, 1, sin(az + 1.5) * 0.7), low: true }];
    for (const s of [-1, 1]) if (r() < 0.7) { const a = az + s * r.range(0.8, 1.4), q = fork.clone().add(polar(a, r.range(0.5, 0.9), h * r.range(0.24, 0.36))); stems.push({ pts: curve([fork, fork.clone().lerp(q, 0.5).add(V(0, -0.015, 0)), q], 3), r: 0.0055, ph: i / 8 }); ends.push({ p: q, d: V(cos(a) * 0.55, 1, sin(a) * 0.55) }); }
    for (const q of ends) { const n = q.low ? 4 : r.int(7, 9), leaves = []; for (let k = 0; k < n + 3; k++) { const low = k >= n, f = low ? 1 : k / (n - 1); leaves.push({ a: k * GOLD + r.gauss() * 0.15, el: low ? -r.range(0.05, 0.4) : lerp(1.05, -0.02, f) + r.gauss() * 0.1, L: r.range(0.14, 0.2) * lerp(0.6, 1, min(1, f * 1.6)), back: low ? r.range(0.05, 0.13) : 0.012 * f, curl: r.range(0.35, 0.95), c: r.int(0, 3), roll: r.gauss() * 0.2, tint: clamp(0.75 - 0.4 * f + r.gauss() * 0.13) }); } heads.push({ ...q, d: q.d.normalize(), leaves, ph: i / 8 + r() * 0.1, turn: r() * 6 }); }
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    stems.forEach((s, i) => { if (lod < 2 || i % 3 === 0) stem(M, s.pts, s.r, s.r * 0.6, cells.stemGreen, { lod, ao0: 0.3, ao1: 0.7, flex1: 0.5, phase: s.ph }); });
    heads.forEach((h, hi) => {
      if (lod === 2 && h.low) return;
      const f = frame(V(cos(h.turn), 0, sin(h.turn)), h.d), ao = clumpAO(h.p, R, H, 0.35);
      if (lod) M.cap(h.p.clone().addScaledVector(h.d, 0.02), f, lod === 1 ? 0.165 : 0.23, cells['aucubaTop' + (hi % 2)], { lift: 0.3, tint: 0.55, ao, flex: 0.7, phase: h.ph });
      h.leaves.forEach((l, i) => {
        if ((lod === 1 && i % 3 !== 2) || (lod === 2 && i % 6 !== 5)) return;
        const d = V().copy(f.dir).multiplyScalar(cos(l.a) * cos(l.el)).addScaledVector(f.side, sin(l.a) * cos(l.el)).addScaledVector(h.d, sin(l.el)).normalize(), c = leaf[l.c], k = lod === 2 ? 1.7 : 1, w = lod === 2 ? 1.1 : 1, q = h.p.clone().addScaledVector(h.d, -l.back);
        M.leaf(q.addScaledVector(d, 0.008), roll(frame(d), l.roll), l.L * k, l.L * k * c.hw * w, c, { segs: lod ? 1 : 2, wide: 1, curl: l.curl, tint: l.tint, ao: ao * (l.back > 0.03 ? 0.55 : 0.75), ao1: ao, flex: 0.6, flex1: 0.9, phase: h.ph });
      });
    });
    return M;
  });
}

/** Understory shrub with flat tiers of leafy twigs, the layered look at the forest edge. */
function viburnum(cells, seed) {
  const r = rng(seed), stems = [], twigs = [], H = 1.65, R = 0.95;
  for (let i = 0; i < 4; i++) {
    const az = i * GOLD + r.gauss() * 0.2, h = H * lerp(1, 0.6, i / 4) * r.range(0.92, 1.06), out = 0.12 + 0.3 * (i / 4), b = polar(az, 0, 0.05).add(V(0, -0.03, 0)), e = V(cos(az) * out, h, sin(az) * out), pts = curve([b, b.clone().lerp(e, 0.5).add(V(r.gauss() * 0.05, 0, r.gauss() * 0.05)), e], 6);
    stems.push({ pts, r0: 0.012, r1: 0.004, ph: i / 4 });
    const tiers = 5;
    for (let t = 0; t < tiers; t++) { const f = lerp(0.36, 1, t / (tiers - 1)), k = min(5, f * 6 | 0), p = pts[k].clone().lerp(pts[k + 1], f * 6 - k), n = t === tiers - 1 ? 4 : 3;
      for (let j = 0; j < n; j++) { const a = az + t * 1.1 + (j / n) * 6.283 + r.gauss() * 0.25, L = lerp(0.42, 0.2, f) * r.range(0.8, 1.15) * (0.75 + 0.25 * cos(a - az)), el = lerp(0.1, 0.5, f) + r.gauss() * 0.08, q = p.clone().add(polar(a, el, L)); stems.push({ pts: [p, p.clone().lerp(q, 0.5).add(V(0, 0.012, 0)), q], r0: 0.005, r1: 0.0025, ph: i / 4 });
        for (const s of [0, -0.75, 0.75]) { if (s && r() < 0.12) continue; const from = s ? p.clone().lerp(q, 0.45) : q; twigs.push({ p: from, a: a + s + r.gauss() * 0.1, el: r.gauss() * 0.24 - 0.02, L: r.range(0.28, 0.42) * (s ? 0.82 : 1), roll: r.gauss() * 0.3, curl: r.range(0.15, 0.75), c: r.int(0, 1), tint: clamp(0.35 + 0.4 * f + r.gauss() * 0.13), ph: i / 4 + r() * 0.15 }); } } }
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    stems.forEach((s, i) => { if (lod < 2 || s.pts.length > 3) stem(M, lod === 1 && s.pts.length === 3 ? [s.pts[0], s.pts[2]] : s.pts, s.r0, s.r1, cells.stemTwig, { lod: lod === 0 && s.pts.length === 3 ? 1 : lod, sides: 4, ao0: 0.4, ao1: 0.7, flex1: 0.35, phase: s.ph }); });
    twigs.forEach((t, i) => {
      if ((lod === 1 && i % 3 === 2) || (lod === 2 && i % 3)) return;
      const c = cells['viburnum' + t.c], k = [1, 1.08, 1.32][lod], d = polar(t.a, t.el), ao = clumpAO(t.p, R, H, 0.35);
      M.leaf(t.p, roll(frame(d), t.roll), t.L * k, t.L * k * c.hw * [1, 1.06, 1.15][lod], c, { segs: lod ? 1 : 2, wide: 1, puff: -0.2, curl: t.curl, tint: t.tint, ao: ao * 0.8, ao1: ao, flex: 0.45, flex1: 1, phase: t.ph });
    });
    return M;
  });
}

/** Dwarf bamboo: thin culms, long leaves with dry pale margins that fan out near the top. */
function sasa(cells, seed) {
  const r = rng(seed), culms = [], R = 0.6, H = 0.8, leaf = pick(cells, 'sasa', 4);
  for (let i = 0; i < 48; i++) {
    const a = i * GOLD + r.gauss() * 0.3, d = R * 0.8 * Math.sqrt((i + 0.5) / 48), h = H * r.range(0.45, 1.05), b = V(cos(a) * d, -0.02, sin(a) * d), lean = polar(a + r.gauss() * 0.9, 0, h * r.range(0.08, 0.38)), top = b.clone().add(lean).add(V(0, h, 0)), leaves = [], n = r.int(5, 6), a0 = r() * 6;
    for (let k = 0; k < n; k++) leaves.push({ a: a0 + k * (PI + 0.5) + r.gauss() * 0.3, el: lerp(-0.1, 0.95, k / (n - 1)) + r.gauss() * 0.15, L: r.range(0.17, 0.27) * (k === n - 1 ? 0.8 : 1), back: (1 - k / (n - 1)) ** 1.4 * h * r.range(0.3, 0.75), curl: r.range(0.5, 1.3), roll: r.gauss() * 0.3, c: r() < 0.15 ? 3 : r.int(0, 2), tint: clamp(0.5 + r.gauss() * 0.18) });
    culms.push({ b, mid: b.clone().lerp(top, 0.55).add(V(0, h * 0.05, 0)), top, leaves, ph: r() });
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    culms.forEach((c, ci) => {
      if (lod === 2 && ci % 2) return;
      if (!lod || (lod === 1 && ci % 2)) stem(M, [c.b, c.mid, c.top], 0.0028, 0.0018, cells.stemGreen, { lod: lod + 1, ao0: 0.25, flex1: 0.6, phase: c.ph });
      c.leaves.forEach((l, i) => {
        if ((lod === 1 && i % 2) || (lod === 2 && i % 2 === 0)) return;
        const d = polar(l.a, l.el), p = c.top.clone().lerp(c.b, l.back / H), cell = leaf[l.c], k = [1, 1.15, 1.35][lod], ao = clumpAO(p, R, H, 0.3);
        M.leaf(p, roll(frame(d), l.roll), l.L * k, l.L * k * cell.hw * [0.95, 1.15, 1.45][lod], cell, { segs: lod ? 1 : 3, wide: 1, curl: l.curl, tint: l.tint, ao: ao * 0.8, ao1: min(1, ao * 1.1), flex: 0.6, flex1: 1, phase: c.ph });
      });
    });
    return M;
  });
}

export function buildShrubs({ cells }) {
  const D = [13, 34, 140], shadow = [1, 2, 2], cap = [160, 700, 5200];
  return [
    { name: 'shrub-azalea', meshes: azalea(cells, 3), dists: D, shadow, cap, mat: { shade: [1.01, 1.09, 1.2], sun: [1.34, 1.17, 1.01], roughness: 0.48, sway: 0.03, soft: true, solid: 0.14, shine: 0.8 } },
    { name: 'shrub-aucuba', meshes: aucuba(cells, 6), dists: D, shadow, cap, mat: { shade: [0.98, 1.11, 1.3], sun: [1.27, 1.19, 1.03], roughness: 0.32, sway: 0.045, trans: 0.75, shine: 1.1 } },
    { name: 'shrub-viburnum', meshes: viburnum(cells, 9), dists: D, shadow, cap, mat: { shade: [0.94, 1.08, 1.22], sun: [1.32, 1.2, 0.96], roughness: 0.5, sway: 0.07, trans: 1.15, solid: 0.11, shine: 0.7 } },
    { name: 'shrub-sasa', meshes: sasa(cells, 14), dists: D, shadow, cap, mat: { shade: [0.98, 1.08, 1.2], sun: [1.27, 1.16, 1.01], roughness: 0.42, sway: 0.06 } },
  ];
}
