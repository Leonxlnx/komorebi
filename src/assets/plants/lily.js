// Red spider lily (higanbana, Lycoris radiata): a bare stem, a wheel of six to eight flowers, narrow petals rolled back, stamens that reach far out and curve up.
// Near: every petal and stamen is geometry. Farther away the same umbel stands on photographed cards.
import { rng } from '../../core/rng.js';
import { PlantMesh, V, UP, polar, frame, curve } from './mesh.js';
import { stem } from './herb.js';

const { sin, cos, PI, pow } = Math, TAU = PI * 2, GOLD = 2.39996;

/** One umbel around the origin (the tip of the stem) as lines in space: petals [{ pts, side, r }] and stamens [{ pts, r }]. The card pictures use the same lines. */
export function umbel(r, segs = 3) {
  const petals = [], stamens = [], n = r.int(6, 8), turn = r() * TAU;
  for (let k = 0; k < n; k++) {
    const F = polar(turn + (k / n) * TAU + r.gauss() * 0.1, r.range(0.05, 0.5)), S = V().crossVectors(F, UP).normalize(), U = V().crossVectors(S, F), c = F.clone().multiplyScalar(0.02).addScaledVector(UP, 0.006), size = r.range(0.88, 1.12);
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * TAU + 0.5 + r.gauss() * 0.12, R = S.clone().multiplyScalar(cos(a)).addScaledVector(U, sin(a)), L = 0.046 * size * r.range(0.9, 1.1), roll = r.range(2.3, 3.3), p = c.clone(), pts = [p.clone()], sub = 5;
      for (let i = 0; i < segs * sub; i++) { const t = (i + 0.5) / (segs * sub), g = 0.55 + roll * pow(t, 1.35); p.addScaledVector(F, (cos(g) * L) / (segs * sub)).addScaledVector(R, (sin(g) * L) / (segs * sub)); if (i % sub === sub - 1) pts.push(p.clone()); }
      petals.push({ pts, side: V().crossVectors(R, F).normalize(), r: r.range(0.1, 0.9) });
    }
    for (let j = 0; j < 7; j++) {
      const a = (j / 7) * TAU + r.gauss() * 0.2, L = (j ? 0.074 : 0.086) * size * r.range(0.92, 1.08), d = F.clone().addScaledVector(S, cos(a) * 0.34).addScaledVector(U, sin(a) * 0.2 - 0.08);
      stamens.push({ pts: Array.from({ length: segs + 1 }, (_, i) => { const t = i / segs; return c.clone().addScaledVector(d, L * t * (1 - 0.18 * t)).addScaledVector(UP, L * 0.46 * t * t); }), r: r() });
    }
  }
  return { petals, stamens };
}

/** Picture of an umbel for the atlas. top: seen from above instead of from the side. */
export function drawUmbel(M, seed, top) {
  const r = rng(seed), u = umbel(r, 9), at = p => (top ? [p.x, -p.z, p.y] : [p.x, p.y, p.z]), depth = p => 0.6 + 0.4 * Math.min(1, Math.max(0, (top ? p.y + 0.02 : p.z + 0.08) / (top ? 0.06 : 0.14)));
  for (const q of u.petals) M.sweep(null, q.pts.map(at), t => 0.0034 * pow(sin(PI * (0.1 + 0.88 * t)), 0.6), { r: q.r, ao: 0.55 * depth(q.pts[4]), ao1: depth(q.pts[9]), roof: 0.3 });
  for (const q of u.stamens) M.sweep(null, q.pts.map(at), t => (t > 0.94 ? 0.0011 : 0.00062), { r: 0.99, ao: depth(q.pts[9]) });
}

function clump(cells, seed, { stems, R }) {
  const r = rng(seed), S = [];
  for (let i = 0; i < stems; i++) {
    const a = i * GOLD + r.gauss() * 0.4, d = R * Math.sqrt((i + 0.3) / stems) * r.range(0.7, 1.2), h = r.range(0.35, 0.5), foot = V(cos(a) * d, -0.02, sin(a) * d), lean = polar(a + r.gauss() * 0.8, 0, h * r.range(0.02, 0.16));
    const tip = foot.clone().add(lean).add(V(0, h, 0)); S.push({ pts: curve([foot, foot.clone().addScaledVector(lean, 0.3).add(V(0, h * 0.5, 0)), tip], 4), tip, u: umbel(r), turn: r() * TAU, size: r.range(0.9, 1.1), tint: r.range(0.3, 0.7), ph: r(), k: r.int(0, 1) });
  }
  const threads = new PlantMesh(), meshes = [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    for (const s of S) {
      stem(M, s.pts, 0.0034, 0.0026, cells.stemGreen, { lod, ao0: 0.45, ao1: 0.9, flex1: 0.55, phase: s.ph });
      const place = p => p.clone().multiplyScalar(s.size).add(s.tip), flex = p => 0.55 + 2 * p.length();
      if (!lod) {
        for (const q of s.u.petals) {
          const n = q.pts.length - 1;
          M.ribbon(q.pts.map((p, i) => { const d = q.pts[Math.min(n, i + 1)].clone().sub(q.pts[Math.max(0, i - 1)]).normalize(); return { p: place(p), side: q.side, normal: V().crossVectors(q.side, d).normalize(), w: 0.0036 * s.size, ao: 0.62 + 0.38 * (i / n), flex: flex(p) }; }), cells['lilyPetal' + (q.r > 0.5 ? 1 : 0)], { tint: 0.25 + q.r * 0.5, phase: s.ph, puff: 0.3 });
        }
        for (const q of s.u.stamens) {
          const d = q.pts[3].clone().sub(q.pts[0]).normalize(), f = frame(d);
          threads.ribbon(q.pts.map((p, i) => ({ p: place(p), side: f.side, normal: f.normal, w: [0.0006, 0.0005, 0.00045, 0.0009][i] * s.size, ao: 0.95, flex: flex(p) })), cells.bladeDry, { tint: 0.3 + q.r * 0.4, phase: s.ph });
        }
        continue;
      }
      const c = cells['lilySide' + s.k], L = 0.2 * s.size * (lod === 2 ? 1.1 : 1), base = s.tip.clone().addScaledVector(UP, -L * c.base);
      for (const q of [0, PI / 2]) { const a = s.turn + q, side = V(cos(a), 0, sin(a)); M.leaf(base, { dir: UP.clone(), side, normal: V(-sin(a), 0, cos(a)).addScaledVector(UP, 0.7).normalize() }, L, L * c.hw, c, { segs: 1, curl: 0, tint: s.tint, ao: 0.95, flex: 0.5, flex1: 0.8, phase: s.ph, puff: 0.35 }); }
      if (lod === 1) M.cap(s.tip.clone().addScaledVector(UP, 0.014), frame(V(cos(s.turn), 0, sin(s.turn))), 0.1 * s.size, cells.lilyTop, { lift: 0.1, tint: s.tint, ao: 0.95, flex: 0.65, phase: s.ph });
    }
    return M;
  });
  return { meshes, extra: [threads, null, null] };
}

export function buildLilies({ cells }) {
  const red = { shade: [1.05, 1, 1], sun: [1.2, 1, 1], leafVar: 0.3, plantVar: 0.16, roughness: 0.46, trans: 0.9, floor: 0.6, solid: 0.3, wear: 0, shine: 0.7, sway: 0.05, flutter: 0.006 };
  const one = (name, seed, o) => ({ name, ...clump(cells, seed, o), dists: [7, 20, 75], shadow: [1, null, null], cap: [120, 260, 600], mat: red, extraMat: { shade: [1.25, 0.05, 0.1], sun: [1.4, 0.055, 0.11] } }); // the threads borrow the strip of dry grass
  return [one('lily-close', 61, { stems: 5, R: 0.13 }), one('lily-loose', 67, { stems: 3, R: 0.17 })];
}
