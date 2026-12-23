// Ferns: rosettes of arching pinnate fronds. Near: every pinna is its own leaf. Middle and far: bent ribbons with the baked frond.
// Each plant brings its own lower layer (young fronds, seedlings, dead fronds), so it never stands alone on bare soil.
import { rng } from '../../core/rng.js';
import { PlantMesh, V, UP, polar, frame } from './mesh.js';
import { FERNS, frondLayout } from './model.js';

const { sin, cos, pow, PI, max, min, hypot, sqrt } = Math;
const lerp = (a, b, t) => a + (b - a) * t, clamp = x => min(1, max(0, x));

/** Centre line of a frond: rises from the crown, arches over and lets the tip hang. Returns samples { p, dir, side, normal }. */
function frondPath({ base, az, rise, arch, tip, L, sweep, twist }, n) {
  const out = [], p = base.clone(), step = L / n, M = 6;
  for (let i = 0; i <= n; i++) {
    const s = i / n, at = q => { const e = rise - arch * pow(q, 1.15) - tip * pow(q, 4), a = az + sweep * q * q; return V(cos(a) * cos(e), sin(e), sin(a) * cos(e)); };
    const dir = at(s), side = V().crossVectors(dir, UP).normalize(), nn = V().crossVectors(side, dir), t = twist * s, c = cos(t), k = sin(t);
    const s2 = side.clone().multiplyScalar(c).addScaledVector(nn, k);
    out.push({ p: p.clone(), dir, side: s2, normal: V().crossVectors(s2, dir) });
    if (i < n) for (let j = 0; j < M; j++) { p.addScaledVector(at(s + (j + 0.5) / (n * M)), step / M); p.y = max(p.y, 0.012); } // tips rest on the ground
  }
  return out;
}
const sample = (path, t) => { const f = min(0.9999, max(0, t)) * (path.length - 1), i = f | 0, k = f - i, a = path[i], b = path[i + 1]; return { p: a.p.clone().lerp(b.p, k), dir: a.dir.clone().lerp(b.dir, k).normalize(), side: a.side.clone().lerp(b.side, k).normalize(), normal: a.normal.clone().lerp(b.normal, k).normalize() }; };

/** Light inside a rosette: dark at the crown and low down, where neighbours close the gaps, open at the top of the arch. */
const rosetteAO = (q, R) => lerp(0.1, 1, pow(min(1, hypot(q.x, q.z) / (R * 0.75) * 0.22 + max(0, q.y) / (R * 0.6) * 0.9), 1.45));

/** Frond made of single pinnae. */
function nearFrond(M, stipe, sp, cells, dryCell, f, R) {
  const path = frondPath(f, 10), layout = frondLayout(sp), n = V(), w = V(), d = V(), tipN = V(), q = V();
  M.ribbon([0, 0.2, 0.5, 0.78, 0.97].map(t => { const s = sample(path, t); return { ...s, w: f.L * 0.0056 * (1 - 0.72 * t), ao: rosetteAO(s.p, R), flex: t * t }; }), stipe, { puff: 0.7, tint: 0.5, phase: f.phase, v1: 0.8 });
  for (const e of layout) {
    if (f.skip && e.k === 3 && e.side > 0 && e.t > 0.4) continue; // old fronds have lost a pinna and carry a few brown ones
    const s = sample(path, e.t), droop = f.droop * (0.5 + e.r) + 0.14 * (1 - e.t);
    d.copy(s.dir).multiplyScalar(cos(e.ang)).addScaledVector(s.side, e.side * sin(e.ang)); n.copy(s.normal);
    d.multiplyScalar(cos(droop)).addScaledVector(n, -sin(droop)); n.copy(s.normal).multiplyScalar(cos(droop)).addScaledVector(s.side, e.side * sin(droop) * sin(e.ang)).addScaledVector(s.dir, 0.22 + 0.75 * (e.r - 0.5)).normalize(); // turned like louvres, each a little different, so only some of them catch the sky
    w.crossVectors(d, n).normalize(); n.crossVectors(w, d);
    const c = dryCell && f.skip && e.r > 0.78 ? dryCell : cells[e.k % cells.length], L = e.len * f.L, hw = f.L * e.w * 0.54, k = { tint: clamp(f.tint + (e.r - 0.5) * 0.35), ao: rosetteAO(s.p, R) * 0.72, flex: e.t * e.t, phase: f.phase };
    tipN.copy(n).addScaledVector(d, 0.35).normalize(); q.copy(s.p).addScaledVector(d, L);
    const k1 = { ...k, ao: rosetteAO(q, R), flex: min(1, k.flex + 0.06) }, put = (base, x, nn, v, kk) => M.vert(V().copy(base).addScaledVector(w, x * hw), nn, w, x < 0 ? c.u0 : c.u1, v, c.layer, kk);
    M.quad(put(s.p, -1, n, c.v0, k), put(s.p, 1, n, c.v0, k), put(q, 1, tipN, c.v1, k1), put(q, -1, tipN, c.v1, k1));
  }
}
/** Frond as a bent ribbon. */
function farFrond(M, cell, f, R, segs, wide) {
  const path = frondPath(f, segs); path.forEach((s, i) => { const t = i / segs; s.w = f.L * cell.hw; s.ao = f.ao ?? rosetteAO(s.p, R) * 0.9; s.flex = t * t; });
  M.ribbon(path, cell, { wide, fold: -f.droop * 1.1, puff: 0.1, tint: f.tint, phase: f.phase });
}

/** All fronds of one plant. crowns: [{ x, z, n, L, rise }]. bent: { az, k } pulls every frond towards one side, as wind, slope or a neighbour does. */
function rosettes(r, crowns, o) {
  const green = [], dry = [], bent = o.bent || { az: 0, k: 0 };
  for (const c of crowns) {
    const turn = r() * 6.28;
    for (let i = 0; i < c.n; i++) { // golden angle, young upright fronds inside, old flat ones outside
      const age = (i + 0.5) / c.n, a0 = turn + i * 2.39996 + r.gauss() * 0.2, away = cos(a0 - bent.az), az = a0 - bent.k * sin(a0 - bent.az), L = c.L * (0.7 + 0.36 * sin(PI * (0.2 + 0.6 * age))) * r.range(0.78, 1.14) * (1 + bent.k * 0.3 * away);
      green.push({ base: V(c.x + cos(az) * 0.025, -0.015, c.z + sin(az) * 0.025), az, rise: c.rise - age * o.open - bent.k * 0.25 * away + r.gauss() * 0.1, arch: o.arch * r.range(0.72, 1.22), tip: o.tip * r.range(0.4, 1.5), L, sweep: r.gauss() * 0.3, twist: r.gauss() * 0.34, droop: o.droop * r.range(0.4, 1.5), tint: clamp(0.72 - age * 0.5 + r.gauss() * 0.17), phase: r(), skip: age > 0.75 });
    }
    for (let i = 0; i < c.dry; i++) { // last year's fronds lie on the ground around the crown
      const az = turn + 1 + i * 2.1 + r.gauss() * 0.4; dry.push({ base: V(c.x, 0.03, c.z), az, rise: r.range(0.25, 0.6), arch: r.range(0.9, 1.25), tip: -r.range(0.45, 0.75), L: c.L * r.range(0.62, 0.86), sweep: r.gauss() * 0.4, twist: r.gauss() * 0.5, droop: r.range(0.35, 0.8), tint: r(), phase: r() });
    }
  }
  return { green, dry };
}

/** Lower layer in the shade of the big plants: young fronds, low leafy shoots, seedlings, dead fronds flat on the ground. Returns draw(mesh, lod). */
export function understory(r, cells, { fronds = 0, shoots = 0, sprouts = 0, dead = 0, R, size, ao = [0.45, 0.85] }) {
  const F = [], T = [], S = [], small = [cells.frondLady, cells.frondShield1, cells.frondLady, cells.frondSword], at = (i, n, k = 1) => { const a = i * 2.39996 + r.gauss() * 0.4, d = R * k * sqrt((i + 0.4) / n); return { a, x: cos(a) * d, z: sin(a) * d }; };
  const front = (q, o) => F.push({ base: V(q.x, -0.01, q.z), az: q.a + r.gauss() * 0.9, sweep: r.gauss() * 0.3, twist: r.gauss() * 0.4, droop: 0.2, tint: r.range(0.35, 0.95), phase: r(), ao: r.range(...ao), ...o });
  for (let i = 0; i < fronds; i++) front(at(i, fronds), { cell: small[i % 4], rise: r.range(0.55, 1.2), arch: r.range(0.9, 1.4), tip: r.range(0.1, 0.5), L: size * r.range(0.65, 1.25) });
  for (let i = 0; i < dead; i++) front(at(i + 1, dead + 1), { cell: cells.frondDry, rise: r.range(0.15, 0.35), arch: r.range(0.5, 0.8), tip: -0.4, L: size * r.range(1, 1.7), base: V(r.gauss() * R * 0.4, 0.02, r.gauss() * R * 0.4) });
  for (let i = 0; i < shoots; i++) { const q = at(i, shoots, 1.05), n = V(cos(q.a) * 0.3 + r.gauss() * 0.22, 1, sin(q.a) * 0.3 + r.gauss() * 0.22).normalize(), t = r() * 6.28, h = V(cos(t), 0, sin(t)); T.push({ p: V(q.x, size * r.range(0.14, 0.5), q.z), f: frame(h.addScaledVector(n, -h.dot(n)), n), s: size * r.range(0.26, 0.42), cell: r() < 0.6 ? cells.serrateTop : cells.azaleaBush, tint: r.range(0.3, 0.95), ph: r(), ao: r.range(...ao) }); }
  for (let i = 0; i < sprouts; i++) { const q = at(i, sprouts, 1.1), p = V(q.x, r.range(0.02, 0.07), q.z); for (let k = 0; k < 3; k++) S.push({ p, d: polar(q.a + (k / 3) * 6.28 + r.gauss() * 0.3, r.range(-0.1, 0.5)), L: size * r.range(0.16, 0.27), c: r() < 0.5 ? cells.seedling : cells.weedleaf, tint: r.range(0.3, 0.8), ph: r(), ao: r.range(...ao) }); }
  return (M, lod) => {
    F.forEach((f, i) => { if (lod < 2 || i % 2 === 0) farFrond(M, f.cell, lod === 2 ? { ...f, L: f.L * 1.25 } : f, R, 3 - lod, 1); });
    T.forEach((t, i) => { if (lod === 0 || i % (lod + 1) === 0) M.cap(t.p, t.f, t.s * [1, 1.3, 1.6][lod], t.cell, { lift: 0.25, tint: t.tint, ao: t.ao, flex: 0.2, phase: t.ph }); });
    if (!lod) for (const s of S) M.leaf(s.p, frame(s.d), s.L, s.L * s.c.hw, s.c, { segs: 1, tint: s.tint, ao: s.ao * 0.7, ao1: s.ao, flex: 0.1, flex1: 0.3, phase: s.ph });
  };
}

const SHIELD = { sp: 'shield', far: ['frondShield0', 'frondShield1'], dryCell: 'frondDry', dryPinna: 'shieldDry', near: ['shield0', 'shield1', 'shield2', 'shield3'] };
const SPECIES = [
  // broad shield fern, the dominant fern of the reference: a full rosette, two crowns grown together, a flat one pressed down by rain, a tall one that leans to the light
  { name: 'fern-shield', ...SHIELD, seed: 11, open: 0.62, arch: 1.36, tip: 0.6, droop: 0.24, crowns: [{ x: 0, z: 0, n: 14, L: 1.08, rise: 1.44, dry: 3 }], mat: { shade: [1.27, 1.33, 2], sun: [1.8, 1.49, 1.24], roughness: 0.38 } },
  { name: 'fern-shield-pair', ...SHIELD, seed: 23, open: 0.6, arch: 1.36, tip: 0.55, droop: 0.3, crowns: [{ x: -0.2, z: 0.06, n: 8, L: 1.12, rise: 1.3, dry: 2 }, { x: 0.24, z: -0.1, n: 7, L: 0.82, rise: 1.34, dry: 1 }], mat: { shade: [1.21, 1.27, 1.96], sun: [1.7, 1.44, 1.29], roughness: 0.38 } },
  { name: 'fern-shield-flat', ...SHIELD, seed: 52, open: 0.5, arch: 1.12, tip: 0.3, droop: 0.34, bent: { az: 0.6, k: 0.45 }, crowns: [{ x: -0.12, z: 0, n: 12, L: 1.0, rise: 0.95, dry: 4 }], mat: { shade: [1.16, 1.24, 2.1], sun: [1.62, 1.4, 1.33], roughness: 0.4 } },
  { name: 'fern-shield-tall', ...SHIELD, seed: 67, open: 0.55, arch: 1.12, tip: 0.7, droop: 0.2, bent: { az: 3.8, k: 0.35 }, crowns: [{ x: 0, z: 0, n: 13, L: 1.24, rise: 1.52, dry: 3 }], mat: { shade: [1.35, 1.35, 1.79], sun: [1.94, 1.53, 1.13], roughness: 0.38 } },
  // evergreen sword fern, stiff and glossy
  { name: 'fern-sword', sp: 'sword', near: ['sword0', 'sword1', 'sword2', 'sword3'], far: ['frondSword'], dryCell: 'frondSwordDry', dryPinna: 'swordDry', seed: 37, open: 0.72, arch: 1.24, tip: 0.45, droop: 0.12, crowns: [{ x: 0, z: 0, n: 14, L: 0.86, rise: 1.44, dry: 3 }], mat: { shade: [1.27, 1.31, 1.9], sun: [1.54, 1.35, 1.29], roughness: 0.36 } },
  // small soft lady fern, fresh green
  { name: 'fern-lady', sp: 'lady', near: ['lady0', 'lady1'], far: ['frondLady'], dryCell: 'frondDry', seed: 41, open: 0.58, arch: 1.16, tip: 0.55, droop: 0.2, crowns: [{ x: 0, z: 0, n: 13, L: 0.62, rise: 1.4, dry: 2 }], mat: { shade: [1.04, 1.12, 1.46], sun: [1.39, 1.23, 1.11], roughness: 0.5, trans: 1.15 } },
];

export function buildFerns({ cells }) {
  return SPECIES.map(o => {
    const r = rng(o.seed), sp = FERNS[o.sp], { green, dry } = rosettes(r, o.crowns, o), R = max(...o.crowns.map(c => c.L)), near = o.near.map(n => cells[n]), far = o.far.map(n => cells[n]), c = cells[o.dryCell];
    const M = [new PlantMesh(), new PlantMesh(), new PlantMesh()], under = understory(rng(o.seed + 100), cells, { fronds: 6, shoots: 5, R: R * 0.62, size: 0.34 });
    green.forEach((f, i) => {
      nearFrond(M[0], cells.stipe, sp, near, cells[o.dryPinna], f, R); farFrond(M[1], far[i % far.length], f, R, 5, 2);
      if (i % 5 !== 4) farFrond(M[2], far[i % far.length], { ...f, L: f.L * 1.04, droop: 0.1 }, R, 3, 1);
    });
    dry.forEach((f, i) => { farFrond(M[0], c, f, R, 5, 1); if (i % 2 === 0) { farFrond(M[1], c, f, R, 3, 1); farFrond(M[2], c, f, R, 2, 1); } });
    M.forEach((m, lod) => under(m, lod));
    return { name: o.name, meshes: M, dists: [10, 27, 80], mat: { sway: 0.055, flutter: 0.01, solid: 0.05, trans: 0.75, odd: 0.13, wear: 0.7, shine: 1.9, ...o.mat }, shadow: [2, 2, null], fade: 0.16, cap: [260, 900, 2600] };
  });
}
