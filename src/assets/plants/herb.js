// Herbs up to knee height: hosta, upright toothed herb, umbrella-leaved herb, bramble, seedlings in the litter, heart-leaved ground cover.
import { rng } from '../../core/rng.js';
import { PlantMesh, V, UP, polar, frame, roll, curve } from './mesh.js';
import { understory } from './fern.js';

const { sin, cos, min, max, PI, hypot } = Math;
const GOLD = 2.39996, clamp = x => min(1, max(0, x)), lerp = (a, b, t) => a + (b - a) * t;
export const pick = (cells, name, n) => Array.from({ length: n }, (_, i) => cells[name + i]);

/** Light inside a clump: dark near the soil and the middle. */
export const clumpAO = (q, R, H, floor = 0.3) => lerp(floor, 1, clamp((q.y / H) * 0.75 + (hypot(q.x, q.z) / R) * 0.4));

/** Lifts a leaf that would reach the soil: returns { el, curl } so that its tip stays above y. */
function lift(y0, el, curl, L, y = 0.015) {
  const tip = () => { let e = el, h = y0; for (let i = 0; i < 4; i++) { e -= (curl / 4) * (0.5 + i / 4); h += (sin(e) * L) / 4; } return h; };
  for (let i = 0; i < 12 && tip() < y; i++) { el += 0.09; curl *= 0.88; } return { el, curl };
}

/** Stem from a list of points with a radius that gets thinner. Far away a flat ribbon is enough. */
export function stem(M, pts, r0, r1, cell, { lod = 0, sides = 3, ao0 = 0.35, ao1 = 0.9, flex0 = 0, flex1 = 0.3, phase = 0, tint = 0.5 } = {}) {
  const n = pts.length - 1;
  if (lod === 0) { M.tube(pts.map((p, i) => ({ p, r: lerp(r0, r1, i / n), ao: lerp(ao0, ao1, i / n), flex: lerp(flex0, flex1, i / n) })), cell, { sides, phase, tint }); return; }
  const keep = lod === 1 && n > 2 ? pts.filter((_, i) => i % 2 === 0 || i === n) : [pts[0], pts[n]], m = keep.length - 1;
  M.ribbon(keep.map((p, i) => { const f = frame(keep[min(i + 1, m)].clone().sub(keep[max(i - 1, 0)]), V(0.7, 0.1, 0.7)); return { p, side: f.side, normal: f.normal, w: lerp(r0, r1, i / m) * 1.3, ao: lerp(ao0, ao1, i / m), flex: lerp(flex0, flex1, i / m) }; }), cell, { phase, tint });
}

function hosta(cells, seed) {
  const r = rng(seed), leaves = [], turn = r() * 6, n = 24, R = 0.42, H = 0.36;
  for (let i = 0; i < n; i++) { const age = (i + 0.5) / n, az = turn + i * GOLD + r.gauss() * 0.15; leaves.push({ az, rise: 1.4 - age * 0.95 + r.gauss() * 0.08, stalk: lerp(0.26, 0.17, age) * r.range(0.8, 1.15), L: r.range(0.18, 0.27) * (1 - 0.25 * (1 - age)), el: 0.5 - age * 0.75 + r.gauss() * 0.14, roll: r.gauss() * 0.3, curl: r.range(0.45, 1.15), k: age > 0.55 && r() < 0.6 ? 2 + (i % 2) : i % 2, tint: clamp(0.7 - age * 0.4 + r.gauss() * 0.12), ph: r() }); }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    leaves.forEach((l, i) => {
      if (lod === 2 && i % 2) return;
      const b = V(cos(l.az) * 0.02, -0.02, sin(l.az) * 0.02), a = b.clone().add(polar(l.az, l.rise, l.stalk * 0.6)), e = a.clone().add(polar(l.az, l.rise - 0.35, l.stalk * 0.4)), c = cells['hosta' + l.k], s = lod === 2 ? 1.3 : 1, { el, curl } = lift(e.y, l.el, l.curl, l.L * s);
      if (lod < 2) stem(M, [b, a, e], 0.0042, 0.003, cells.stemGreen, { lod, ao0: 0.3, ao1: clumpAO(e, R, H), flex1: 0.35, phase: l.ph });
      M.leaf(e, roll(frame(polar(l.az + l.roll * 0.4, el)), l.roll), l.L * s, l.L * s * c.hw, c, { segs: [4, 2, 2][lod], wide: [2, 2, 1][lod], fold: 0.28, curl, tint: l.tint, ao: clumpAO(e, R, H) * 0.85, ao1: 1, flex: 0.35, flex1: 0.7, phase: l.ph });
    });
    return M;
  });
}

function upright(cells, seed, { stems = 9, h = 0.62, leafL = 0.15, spread = 0.24 }) {
  const r = rng(seed), S = [], R = 0.4;
  for (let i = 0; i < stems; i++) {
    const az = i * GOLD + r.gauss() * 0.3, d = spread * Math.sqrt((i + 0.4) / stems), H = h * r.range(0.7, 1.08), lean = polar(az, 0, H * r.range(0.15, 0.45)), p0 = V(cos(az) * d, -0.02, sin(az) * d), leaves = [], nodes = 5;
    const pts = [p0, p0.clone().addScaledVector(lean, 0.25).add(V(0, H * 0.45, 0)), p0.clone().addScaledVector(lean, 1).add(V(0, H, 0))];
    for (let k = 0; k < nodes; k++) for (const s of [0, PI]) { const f = (k + 0.8) / (nodes - 0.2); leaves.push({ f: min(f, 1), az: az + k * 1.65 + s + r.gauss() * 0.2, L: leafL * (0.6 + 0.62 * sin(PI * (0.12 + 0.68 * f))) * r.range(0.85, 1.12), el: lerp(-0.18, 0.5, f) + r.gauss() * 0.14, roll: r.gauss() * 0.2, curl: r.range(0.35, 0.9), tint: clamp(0.3 + 0.5 * f + r.gauss() * 0.13), c: r() < 0.32 - 0.25 * f ? r.int(2, 3) : r.int(0, 1), drop: r() < 0.08 }); }
    S.push({ pts: curve(pts, 4), leaves, ph: r(), H });
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    for (const s of S) {
      stem(M, s.pts, 0.0036, 0.002, cells.stemGreen, { lod, ao0: 0.25, flex1: 0.6, phase: s.ph });
      s.leaves.forEach((l, i) => {
        if (l.drop || (lod === 2 && (i % 3 !== 0 || i < 2))) return;
        const f = l.f * 4, a = min(3, f | 0), p = s.pts[a].clone().lerp(s.pts[a + 1], f - a), c = cells['serrate' + l.c], k = lod === 2 ? 1.5 : 1, { el, curl } = lift(p.y, l.el, l.curl, l.L * k), d = polar(l.az, el);
        M.leaf(p.addScaledVector(d, 0.012), roll(frame(d), l.roll), l.L * k, l.L * k * c.hw, c, { segs: lod ? 1 : 2, wide: lod ? 1 : 2, fold: 0.25, curl, tint: l.tint, ao: clumpAO(p, R, h) * 0.75, ao1: clumpAO(p, R, h), flex: 0.3 + 0.35 * l.f, flex1: 0.6 + 0.4 * l.f, phase: s.ph });
      });
    }
    return M;
  });
}

/** Long stalks that carry an umbrella of leaflets (Eleutherococcus, Aralia seedlings). */
function umbrella(cells, seed) {
  const r = rng(seed), S = [], R = 0.46, H = 0.62;
  for (let i = 0; i < 13; i++) {
    const az = i * GOLD + r.gauss() * 0.25, out = 0.08 + 0.32 * Math.sqrt((i + 0.3) / 13), h = H * lerp(1, 0.42, i / 13) * r.range(0.85, 1.1), n = r.int(5, 7), tilt = V(cos(az) * 0.35 + r.gauss() * 0.12, 1, sin(az) * 0.35 + r.gauss() * 0.12).normalize(), leaves = [], a0 = r() * 6;
    for (let k = 0; k < n; k++) leaves.push({ a: a0 + (k / n) * 6.283 + r.gauss() * 0.07, L: r.range(0.12, 0.16) * (n === 5 ? 1.12 : 1), el: -r.range(0.02, 0.35), curl: r.range(0.3, 0.75), roll: r.gauss() * 0.12, tint: clamp(0.5 + r.gauss() * 0.2), c: r() < 0.18 ? 3 : 1 });
    S.push({ pts: curve([V(cos(az) * 0.03, -0.02, sin(az) * 0.03), V(cos(az) * out * 0.35, h * 0.55, sin(az) * out * 0.35), V(cos(az) * out, h, sin(az) * out)], 4), leaves, tilt, ph: r() });
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    for (const s of S) {
      const top = s.pts[4], f = frame(V(1, 0, 0.2), s.tilt), t1 = f.side, t2 = f.dir, ao = clumpAO(top, R, H, 0.45);
      stem(M, s.pts, 0.0035, 0.0018, cells.stemGreen, { lod, ao0: 0.25, flex1: 0.7, phase: s.ph });
      if (lod === 2) { M.cap(top, f, 0.17, cells.serrateTop, { lift: 0.22, tint: 0.5, ao, flex: 0.8, phase: s.ph }); continue; }
      for (const l of s.leaves) {
        const d = V().copy(t1).multiplyScalar(cos(l.a) * cos(l.el)).addScaledVector(t2, sin(l.a) * cos(l.el)).addScaledVector(s.tilt, sin(l.el)), c = cells['serrate' + l.c];
        M.leaf(top.clone().addScaledVector(d, 0.006), roll(frame(d, s.tilt), l.roll), l.L, l.L * c.hw * 0.86, c, { segs: lod ? 1 : 2, wide: lod ? 1 : 2, fold: 0.22, curl: l.curl, tint: l.tint, ao: ao * 0.7, ao1: ao, flex: 0.7, flex1: 1, phase: s.ph });
      }
    }
    return M;
  });
}

function bramble(cells, seed) {
  const r = rng(seed), canes = [], leaf = pick(cells, 'bramble', 4);
  for (let i = 0; i < 7; i++) {
    const az = i * 0.9 + r.gauss() * 0.25, L = r.range(0.6, 0.95), h = r.range(0.32, 0.55), b = V(r.gauss() * 0.06, -0.02, r.gauss() * 0.06), side = r.gauss() * 0.25, at = (d, y, s) => b.clone().add(V(cos(az + s) * d, y, sin(az + s) * d));
    const pts = curve([b, at(L * 0.22, h * 0.8, 0), at(L * 0.52, h, side * 0.5), at(L * 0.82, h * 0.6, side), at(L, r.range(0.05, 0.2), side * 1.3)], 7), leaves = [];
    for (let k = 0; k < 11; k++) { const f = 0.14 + 0.84 * (k / 10); leaves.push({ f, s: k % 2 ? 1 : -1, stalk: r.range(0.035, 0.065), size: 0.085 * (0.75 + 0.4 * sin(PI * f)) * r.range(0.85, 1.15), up: r.range(0.15, 0.8), n: r() < 0.25 ? 5 : 3, tint: clamp(0.35 + 0.4 * f + r.gauss() * 0.15), c: r() < 0.12 ? 3 : r.int(0, 2), droop: r.range(0.1, 0.5) }); }
    canes.push({ pts, leaves, ph: r() });
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    for (const c of canes) {
      stem(M, c.pts, 0.0036, 0.0014, cells.stemCane, { lod, flex1: 0.7, phase: c.ph });
      c.leaves.forEach((l, i) => {
        if (lod === 2 && i % 2) return; if (lod === 1 && i % 4 === 3) return;
        const f = l.f * 7, a = min(6, f | 0), p = c.pts[a].clone().lerp(c.pts[a + 1], f - a), t = c.pts[a + 1].clone().sub(c.pts[a]).normalize(), sd = V().crossVectors(t, UP).normalize();
        const d = t.clone().multiplyScalar(0.45).addScaledVector(sd, l.s).addScaledVector(UP, l.up).normalize(), e = p.clone().addScaledVector(d, l.stalk), ao = clumpAO(e, 0.7, 0.5, 0.4), hd = V(d.x, -l.droop * 0.6, d.z).normalize(), fr = frame(hd);
        if (!lod) M.ribbon([{ p, side: fr.side, normal: fr.normal, w: 0.0013, ao, flex: 0.5 * l.f }, { p: e, side: fr.side, normal: fr.normal, w: 0.001, ao, flex: 0.6 * l.f }], cells.stemCane, { phase: c.ph });
        for (const g of lod === 2 ? [0] : l.n === 5 && !lod ? [0, -1.05, 1.05, -2, 2] : [0, -1.25, 1.25]) {
          const cell = leaf[l.c], dd = hd.clone().multiplyScalar(cos(g)).addScaledVector(fr.side, sin(g)), s = l.size * (g ? 0.84 : 1) * (lod === 2 ? 2 : 1);
          M.leaf(e.clone().addScaledVector(hd, g ? 0 : 0.008), roll(frame(dd), g * 0.12), s, s * cell.hw, cell, { segs: lod ? 1 : 2, wide: 1, curl: 0.45, tint: l.tint, ao: ao * 0.85, ao1: ao, flex: 0.35 + 0.5 * l.f, flex1: 0.5 + 0.5 * l.f, phase: c.ph });
        }
      });
    }
    return M;
  });
}

/** Loose group of seedlings and small weeds that come up between the dead leaves. */
function sprouts(cells, seed, { n = 9, R = 0.3, big = 1 }) {
  const r = rng(seed), P = [];
  for (let i = 0; i < n; i++) { const a = i * GOLD + r.gauss() * 0.5, d = R * Math.sqrt((i + 0.5) / n) * r.range(0.6, 1.15), kind = r(), leaves = [], m = kind < 0.45 ? r.int(4, 6) : r.int(5, 8), h = (kind < 0.45 ? r.range(0.03, 0.08) : r.range(0.05, 0.13)) * big;
    for (let k = 0; k < m; k++) leaves.push({ a: k * (kind < 0.45 ? 1.65 : GOLD) + r.gauss() * 0.25, f: kind < 0.45 ? 1 - 0.3 * (k >> 1) : 0.45 + 0.55 * (k / m), el: r.range(-0.05, 0.6), L: r.range(0.035, 0.06) * big * (kind < 0.45 ? 0.9 : 1.15), tint: clamp(0.55 + r.gauss() * 0.2) });
    P.push({ p: V(cos(a) * d, -0.01, sin(a) * d), h, lean: V(r.gauss() * 0.02, h, r.gauss() * 0.02), leaves, cell: kind < 0.45 ? 'seedling' : 'weedleaf', ph: r() }); }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    P.forEach((s, j) => {
      if (lod === 2 && j % 3 === 2) return; const top = s.p.clone().add(s.lean), c = cells[s.cell];
      if (!lod) stem(M, [s.p, top], 0.0014, 0.001, cells.stemGreen, { ao0: 0.4, flex1: 0.3, phase: s.ph });
      s.leaves.forEach((l, i) => { if (lod === 2 && i % 3) return; const d = polar(l.a, l.el), k = lod === 2 ? 2 : 1, q = s.p.clone().lerp(top, l.f); M.leaf(q.addScaledVector(d, 0.004), frame(d), l.L * k, l.L * k * c.hw, c, { segs: lod ? 1 : 2, wide: 1, curl: 0.6, tint: l.tint, ao: 0.6, ao1: 0.95, flex: 0.25, flex1: 0.5, phase: s.ph }); });
    });
    return M;
  });
}

function heartLeaves(cells, seed) {
  const r = rng(seed), P = [], c = cells.cordate, R = 0.34;
  for (let i = 0; i < 30; i++) { const a = i * GOLD + r.gauss() * 0.3, d = R * Math.sqrt((i + 0.5) / 30), h = lerp(0.14, 0.055, d / R) * r.range(0.6, 1.2), L = r.range(0.055, 0.1); P.push({ p: V(cos(a) * d * 0.8, -0.01, sin(a) * d * 0.8), q: V(cos(a) * d, h, sin(a) * d), d: polar(a + r.gauss() * 0.7, -r.range(0.05, 0.5)), L, roll: r.gauss() * 0.25, tint: clamp(0.5 + r.gauss() * 0.2), ph: r() }); }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    P.forEach((l, i) => {
      if (lod === 2 && i % 3) return; const k = lod === 2 ? 1.7 : 1, L = l.L * k, ao = clumpAO(l.q, R, 0.13, 0.45);
      if (!lod) stem(M, [l.p, l.q], 0.0014, 0.001, cells.stemGreen, { ao0: 0.35, flex1: 0.3, phase: l.ph });
      M.leaf(l.q.clone().addScaledVector(l.d, -L * c.base), roll(frame(l.d), l.roll), L, L * c.hw, c, { segs: lod ? 1 : 2, wide: lod ? 1 : 2, fold: 0.22, curl: 0.4, tint: l.tint, ao: ao * 0.8, ao1: ao, flex: 0.3, flex1: 0.45, phase: l.ph });
    });
    return M;
  });
}

/** Cheap low growth that closes the ground between bigger plants. */
function floorCover(cells, seed, o) { const draw = understory(rng(seed), cells, o); return [0, 1, 2].map(lod => { const M = new PlantMesh(); draw(M, lod); return M; }); }

export function buildHerbs({ cells }) {
  const D = [10, 28, 80], small = [9, 20, 44], low = { roughness: 0.46, sway: 0.03, hug: true, solid: 0.1, odd: 0.1, floor: 0.4 };
  return [
    { name: 'herb-hosta', meshes: hosta(cells, 5), dists: D, mat: { shade: [0.98, 1.1, 1.24], sun: [1.28, 1.18, 1.02], roughness: 0.4, sway: 0.03 } },
    { name: 'herb-upright', meshes: upright(cells, 8, {}), dists: D, mat: { shade: [0.95, 1.1, 1.3], sun: [1.34, 1.22, 0.99], roughness: 0.42, sway: 0.05, odd: 0.1 } },
    { name: 'herb-umbrella', meshes: umbrella(cells, 12), dists: D, mat: { shade: [0.93, 1.11, 1.36], sun: [1.28, 1.21, 1.04], roughness: 0.4, sway: 0.05, odd: 0.08 } },
    { name: 'herb-bramble', meshes: bramble(cells, 17), dists: D, shadow: [1, 2, null], mat: { shade: [1.04, 1.11, 1.24], sun: [1.39, 1.19, 1.03], roughness: 0.42, sway: 0.05, odd: 0.08 } },
    { name: 'herb-sprouts', meshes: sprouts(cells, 21, {}), dists: small, shadow: [1, null, null], mat: { shade: [1.04, 1.11, 1.24], sun: [1.28, 1.18, 1.05], roughness: 0.55, sway: 0.02, hug: true } },
    { name: 'herb-sprouts-big', meshes: sprouts(cells, 29, { n: 7, R: 0.26, big: 1.7 }), dists: [12, 27, 60], shadow: [1, null, null], mat: { shade: [1.04, 1.11, 1.24], sun: [1.32, 1.18, 1.05], roughness: 0.52, sway: 0.03, hug: true } },
    { name: 'herb-heart', meshes: heartLeaves(cells, 33), dists: [12, 27, 60], shadow: [1, null, null], mat: { shade: [0.98, 1.1, 1.24], sun: [1.24, 1.16, 1.07], roughness: 0.4, sway: 0.02, hug: true } },
    // lower layer, meant to be scattered densely below ferns, herbs and shrubs
    { name: 'herb-floor-fern', meshes: floorCover(cells, 41, { fronds: 12, shoots: 3, sprouts: 2, dead: 2, R: 0.4, size: 0.36 }), dists: [12, 27, 60], shadow: [1, null, null], cap: [700, 2200, 6000], mat: { ...low, shade: [1.1, 1.21, 1.61], sun: [1.46, 1.32, 1.18] } },
    { name: 'herb-floor-leaf', meshes: floorCover(cells, 47, { fronds: 4, shoots: 13, sprouts: 5, dead: 1, R: 0.42, size: 0.33 }), dists: [12, 27, 60], shadow: [1, null, null], cap: [700, 2200, 6000], mat: { ...low, shade: [1, 1.11, 1.3], sun: [1.37, 1.23, 1.05] } },
  ];
}
