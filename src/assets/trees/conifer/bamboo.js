// Bamboo clumps: a handful of culms with real nodes, thin branches from the upper nodes, hanging leaf sprays.
import { clamp, lerp, rng, smoothstep } from '../../../core/rng.js';
import { MeshWriter, limb, strip, tube } from './mesh.js';
import { boughs } from './foliage.js';
import { add, along, cross, dot, mad, mix, mul, norm, sideOf, sub } from './vec.js';
import { BOUGHS, TWIGS } from './sprays.js';

const TAU = Math.PI * 2, GOLD = 2.399963;
const SUNK = 0.75; // culms start this far below the ground, so a clump can stand on a slope
export const CLUMPS = [
  { seed: 5, culms: 7, height: 12.5, spread: 0.85, girth: 0.043 },
  { seed: 12, culms: 9, height: 11, spread: 1.05, girth: 0.036 },
  { seed: 23, culms: 5, height: 13.5, spread: 0.6, girth: 0.05 },
];

/** Culm: arc length based path, list of node positions (0..1), colour. Young culms are green, old ones yellowish, one is dead: tan, shorter and without leaves. */
function growCulm(o, r, i) {
  const a = i * GOLD + r.gauss() * 0.3, d = o.spread * Math.sqrt((i + 0.4) / o.culms), dead = i === o.culms - 1, H = o.height * r.range(0.8, 1.06) * (dead ? 0.74 : 1), lean = 0.03 + 0.09 * (d / o.spread) * r.range(0.4, 1.3), az = a + r.gauss() * 0.5;
  const base = [Math.cos(a) * d, -SUNK, Math.sin(a) * d], out = [Math.cos(az), 0, Math.sin(az)], seg = 22, pts = [base]; let dir = norm([out[0] * lean, 1, out[2] * lean]); const L = H * 1.06 + SUNK;
  for (let k = 0; k < seg; k++) { const t = (k + 0.5) / seg, bow = 0.16 * smoothstep(0.35, 1, t) ** 1.6 * o.height / 12 * (dead ? 0.3 : 1); dir = norm(add(dir, [out[0] * bow + r.gauss() * 0.004, -bow * 0.55, out[2] * bow + r.gauss() * 0.004])); pts.push(mad(pts[k], dir, L / seg)); }
  const nodes = []; let s = 0.12 + r() * 0.08, step = 0.12; while (s < L * 0.985) { nodes.push(s / L); s += step; step = s < 2.6 + SUNK ? Math.min(step + 0.028, 0.33) : s > L * 0.7 ? Math.max(step - 0.012, 0.2) : step; }
  const R = o.girth * r.range(0.65, 1.32), shade = lerp(0.56, 1, clamp(d / o.spread)) * r.range(0.72, 1.08), // culms inside a clump stand in the shade of the others
     radius = t => R * (t < 0.55 ? 1 - 0.22 * (t / 0.55) : lerp(0.78, 0.17, ((t - 0.55) / 0.45) ** 0.9));
  return { pts, nodes, L, radius, age: dead ? 1 : clamp(r() * 0.62), shade, dead, height: H, foot: along(pts, SUNK / L) };
}

export function growBamboo(o) {
  const r = rng(o.seed), culms = Array.from({ length: o.culms }, (_, i) => growCulm(o, r.fork(i), i)), branches = [];
  culms.forEach((c, ci) => { if (c.dead) return; const rb = r.fork(100 + ci); c.nodes.forEach((t, k) => {
    if (t < 0.36 + rb() * 0.08) return; const p = along(c.pts, t), d = norm(sub(along(c.pts, t + 0.02), along(c.pts, t - 0.02))), s = sideOf(d), u = cross(s, d), a = k * Math.PI + ci * 1.3 + rb.gauss() * 0.35;
    for (let j = 0; j < 2; j++) { const az = a + (j ? 0.7 : 0), out = add(mul(s, Math.cos(az)), mul(u, Math.sin(az))), env = 0.55 + 0.75 * Math.sin(Math.PI * clamp((t - 0.3) / 0.78)), L = (j ? 0.62 : 1.18) * env * rb.range(0.75, 1.2) * (o.height / 12), dir = norm(add(mul(out, 0.78), mul(d, 0.62)));
      branches.push({ t: clamp((t - 0.36) / 0.64), h: p[1], L, major: !j, seed: o.seed * 9000 + ci * 200 + k * 2 + j, radius: 0.0032 + 0.0022 * L, path: limb(mad(p, out, c.radius(t) * 0.8), dir, L, { segments: 5, gravity: 1.0, lift: 0, wander: 0.14, rnd: rb }) }); }
  }); });
  const top = Math.max(...culms.map(c => Math.max(...c.pts.map(p => p[1])))), reach = Math.max(...branches.map(b => Math.hypot(b.path[5][0], b.path[5][2])));
  const cy = o.height * 0.7, hy = o.height * 0.4;
  const crown = { normal: (p, n) => { const q = norm([p[0] / reach, 0.22 + ((p[1] - cy) / hy) * 0.5, p[2] / reach]); return norm(add(mul(q, 0.6), mul(dot(n, q) < 0 ? mul(n, -1) : n, 0.48))); },
    ao: p => clamp(lerp(0.34, 1, smoothstep(0.05, 0.85, Math.hypot(p[0], p[2]) / reach)) * lerp(0.8, 1, smoothstep(cy - hy, cy + hy * 0.4, p[1])) + 0.3 * smoothstep(cy, cy + hy, p[1])) };
  return { ...o, culms, branches, crown, top, reach, habit: { bare: 0.12, wide: 0.95, forks: 0, sink: 0, curtain: 0, fold: [0.1, 0.5] } };
}

/** Vertex colour of culms: r occlusion, g flex, b age, a unused. uv.y counts the nodes, so the shader knows where it is between two of them. */
function culmMesh(w, T, c, { sides, detail }) {
  const at = t => { const n = c.nodes; if (t <= n[0]) return t / n[0] - 1; for (let i = 1; i < n.length; i++) if (t <= n[i]) return i - 1 + (t - n[i - 1]) / (n[i] - n[i - 1]); return n.length - 1 + (t - n[n.length - 1]) * 30; };
  const flexAt = p => 0.12 * smoothstep(T.height * 0.4, T.height, p[1]);
  const ring = (rows, sd) => { // rows: [t, radius factor]
    let side = [1, 0, 0]; const base = w.count;
    rows.forEach(([t, k], i) => { const p = along(c.pts, t), d = norm(sub(along(c.pts, t + 0.01), along(c.pts, t - 0.01))); side = norm(sub(side, mul(d, dot(side, d)))); const up = cross(d, side), rad = c.radius(t) * k, slope = i && i < rows.length - 1 ? (rows[i + 1][1] - rows[i - 1][1]) * c.radius(t) / Math.max((rows[i + 1][0] - rows[i - 1][0]) * c.L, 1e-3) : 0;
      for (let s = 0; s <= sd; s++) { const a = (s / sd) * TAU, o = add(mul(side, Math.cos(a)), mul(up, Math.sin(a))); w.vert(mad(p, o, rad), norm(sub(o, mul(d, slope))), s / sd, at(t), [(T.crown.ao(p) * 0.55 + 0.45) * c.shade, flexAt(p), c.age, 0], [...sub(mul(up, Math.cos(a)), mul(side, Math.sin(a))), 1]); } });
    for (let i = 0; i < rows.length - 1; i++) for (let s = 0; s < sd; s++) { const a = base + i * (sd + 1) + s, b = a + 1, e = a + sd + 1, f = e + 1; w.tri(a, b, e); w.tri(b, f, e); }
  };
  if (!detail) { ring(Array.from({ length: detail === 0 ? 5 : 8 }, (_, i, n = detail === 0 ? 4 : 7) => [(i / n) * 0.985, 1]), sides); return; }
  const low = c.nodes.filter(t => t * c.L > SUNK - 0.3 && t * c.L < 2.6 + SUNK), rows = [[0, 1]], e = 1 / c.L;
  for (const t of low) rows.push([t - 0.014 * e, 1], [t, 1.09], [t + 0.02 * e, 1]);
  ring(rows, sides); const rest = c.nodes.filter(t => t * c.L >= 2.6 + SUNK); ring([[low[low.length - 1] + 0.018 * e, 1], ...rest.filter((_, i) => i % 2 === 0).map(t => [t, 1.02]), [0.995, 1]], sides - 2);
}
/** Dry papery sheaths that still hold on to the lowest nodes. */
function sheaths(w, T, r) {
  for (const c of T.culms) { const first = c.nodes.findIndex(t => t * c.L > SUNK - 0.12); for (let k = first; k < first + 4; k++) { if (r() < 0.1 + 0.24 * (k - first) || !c.nodes[k + 1]) continue; const t0 = c.nodes[k], a0 = r() * TAU, len = Math.min(0.24, (c.nodes[k + 1] - t0) * c.L * r.range(0.6, 1.05)), rows = 3, cols = 3, at = w.count, wrap = r.range(2.4, 4.4), open = r.range(0.003, 0.018);
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const s = i / rows, x = j / cols - 0.5, a = a0 - x * wrap * (1 - 0.7 * s * s), p = along(c.pts, t0 + (s * len) / c.L), rad = c.radius(t0) * 1.06 + open * s * s, o = [Math.cos(a), 0, Math.sin(a)]; w.vert(mad(p, o, rad), o, j / cols, 0.3 + s * 0.4, [0.8 * c.shade, 0, 1, 1], [o[2], 0, -o[0], 1]); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const b = at + i * (cols + 1) + j; w.quad(b, b + 1, b + cols + 2, b + cols + 1); } } }
}
/** Dry leaves that collect around every culm. */
function collars(w, T, r) {
  for (const c of T.culms) for (let j = 0; j < 2; j++) { const a = r() * TAU, o = [Math.cos(a), 0, Math.sin(a)], L = r.range(0.34, 0.6), f = [c.foot[0], 0, c.foot[2]], at = (d, h) => add(mad(f, o, d), [0, h, 0]); strip(w, { path: [at(-0.14, 0.016), at(0.02, r.range(0.05, 0.085)), at(L, 0.008)], side: [o[2], 0, -o[0]], width: r.range(0.42, 0.62), layer: TWIGS.strewn[0], mirror: r() < 0.5, normal: () => [0, 1, 0], ao: (p, t) => lerp(0.6, 1, t), flex: () => 0, tint: r(), hug: 1 }); }
}

const LEAVES = [{ rows: 2, cols: 2 }, { rows: 2, cols: 1, keep: (i, b) => b.major || i % 4 === 1 }, { rows: 1, cols: 1, keep: (i, b) => b.major }]; // per level of detail
export function meshBamboo(T, level) {
  const w = new MeshWriter(), f = new MeshWriter(), g = new MeshWriter(), r = rng(T.seed + 60), leaves = LEAVES[level];
  for (const c of T.culms) culmMesh(w, T, c, [{ sides: T.culms.length > 7 ? 5 : 6, detail: 1 }, { sides: 5 }, { sides: 3, detail: 0 }][level]);
  if (level === 0) { sheaths(w, T, r); collars(g, T, r); }
  if (level < 2) T.branches.forEach((b, i) => { if (leaves.keep && !leaves.keep(i, b)) return; tube(w, (level || !b.major ? [0, 0.8] : [0, 0.5, 1]).map(t => along(b.path, t)), { sides: level ? 2 : 3, radius: t => b.radius * (1 - 0.7 * t), color: t => [T.crown.ao(along(b.path, t)) * 0.8, 0.12 * smoothstep(T.height * 0.4, T.height, b.h) + 0.5 * t * t, 0.35, 0.5] }); });
  boughs(f, T, { ...leaves, layers: BOUGHS.bamboo, forks: 0, curtain: 0 });
  return { wood: w.build(), boughs: f.build(), sprays: g.count ? g.build() : null, triangles: w.triangles + f.triangles + g.triangles };
}
