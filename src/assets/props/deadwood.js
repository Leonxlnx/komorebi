// Fallen logs, stumps, dry branches and surface roots. All of them follow the ground in the vertex shader.
import { clamp } from '../../core/rng.js';
import { noise3 } from './kit.js';
import { L } from './layers.js';
import { leafTint } from './signs.js';

const BARK = { layer: L.bark, tint: [0.78, 0.76, 0.74], age: 0, moss: 0.62 }, span = (n, f) => Array.from({ length: n }, (_, i) => f(n > 1 ? i / (n - 1) : 0.5));
const pickN = (k, a, b, c) => [a, b, c][k.lod];

/** Bracket fungi on an upright side. dir: angle of the outward direction. */
function brackets(k, x, y, z, dir, n) {
  if (k.lod > 1) return; const r = k.r; for (let i = 0; i < n; i++) { const s = r.range(0.028, 0.075), yy = y + r.range(-0.07, 0.08), zz = z + r.range(-0.16, 0.16); k.at(x - Math.sin(dir) * 0.012, yy, zz, 0, dir, 0, () => k.at(0, 0, 0, r.range(-0.1, 0.12), 0, r.gauss() * 0.1, () => {
    const seg = k.lod ? 5 : 9, ring = (q0, q1, h0, h1, tint, flip) => k.with({ layer: L.cloth, tint, moss: 0, age: 0 }, () => k.grid(seg, 1, (u, v) => { const a = (flip ? 1 - u : u) * Math.PI - Math.PI / 2, q = q0 + (q1 - q0) * v, w = 1 + 0.07 * Math.sin(a * 5 + i); return [Math.sin(a) * s * q * w * 1.15, (h0 + (h1 - h0) * v) * s, Math.cos(a) * s * q * w]; }, (u, v) => [u * 0.5, v * 0.2], { crease: 60 }));
    ring(1, 0.95, 0.0, 0.08, [0.92, 0.80, 0.62]); ring(0.95, 0.6, 0.08, 0.24, [0.62, 0.40, 0.24]); ring(0.6, 0, 0.24, 0.36, [0.36, 0.23, 0.15]); ring(0, 1, -0.18, 0.0, [0.95, 0.85, 0.68], false);
  })); }
}
/** Torn wood: long splinters around a broken end. axis along +z. */
function splinters(k, radius, n, long) {
  const r = k.r; k.with({ layer: L.board, tint: [0.56, 0.47, 0.38], age: 0.95, moss: 0.18 }, () => { for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r.range(-0.3, 0.3), d = radius * Math.sqrt(r.range(0.1, 0.86)), l = long * r.range(0.18, 1) ** 1.5 * (d > radius * 0.6 ? 1.15 : 0.7), w = radius * r.range(0.2, 0.42); k.at(Math.cos(a) * d, Math.sin(a) * d, 0, r.gauss() * 0.10, r.gauss() * 0.10, a, () => { const m = k.mark(), t = r.range(-0.4, 0.4), P = [[-w * 0.35, -w, -0.10], [w * 0.35, -w * 0.9, -0.10], [w * 0.35, w * 0.9, -0.10], [-w * 0.35, w, -0.10]], tip = [w * 0.1, w * t, l]; for (let j = 0; j < 4; j++) { const p = P[j], q = P[(j + 1) % 4], u0 = r.int(0, 7) / 8 + 0.02; k.tri(k.vert(...p, 0, 0, 1, u0, 0, 0.6), k.vert(...q, 0, 0, 1, u0 + 0.05, 0, 0.6), k.vert(...tip, 0, 0, 1, u0 + 0.025, l / 1.6, 1)); } k.smooth(m, 30); }); } });
}
const ragged = (seed, amp) => (t, a) => 1 + amp * noise3(Math.cos(a) * 1.7 + t * 6, Math.sin(a) * 1.7, t * 11, seed) + amp * 0.6 * noise3(Math.cos(a) * 4, Math.sin(a) * 4, t * 26, seed + 3);

/** Log along local z. Radius about 20 cm at scale 1. */
export function log(k, { length, cut, seed, bare = 0 }) {
  const r = k.r, H = length / 2, bow = r.gauss() * 0.10, bow2 = r.gauss() * 0.05, R = t => 0.215 - 0.05 * t, rough = ragged(seed, 0.09), y0 = 0.135, n = pickN(k, Math.round(length * 3.2), Math.round(length * 1.1), 5), at = t => [bow * Math.sin(t * Math.PI) + bow2 * Math.sin(t * 7), y0 - 0.02 * t, -H + t * length], sides = 18;
  const skin = bare ? { layer: L.pole, tint: [0.66, 0.60, 0.53], age: 0.9, moss: 0.62 } : BARK;
  k.with(skin, () => k.tube(span(n, at), (t, a) => R(t) * rough(t, a) * (cut ? 1 : 1 - 0.10 * Math.max(0, 1 - Math.min(t, 1 - t) * 14)), sides, { ends: [cut, cut], crease: 75, uvAround: 1 }));
  if (!cut) for (const s of [0, 1]) { const p = at(s); k.at(p[0], p[1], p[2], 0, s ? 0 : Math.PI, 0, () => { splinters(k, R(s) * 0.88, pickN(k, 17, 8, 4), 0.42); k.with({ layer: L.end, tint: [0.6, 0.5, 0.4], moss: 0.2 }, () => { const m = k.mark(), q = pickN(k, 14, 8, 6), c = k.vert(0, 0, -0.07, 0, 0, 1, 0.5, 0.5), ids = span(q + 1, t => { const a = t * 6.2832; return k.vert(Math.cos(a) * R(s) * 0.94, Math.sin(a) * R(s) * 0.94, -0.012, 0, 0, 1, 0.5 + Math.cos(a) * 0.38, 0.5 + Math.sin(a) * 0.38); }); for (let i = 0; i < q; i++) k.tri(c, ids[i], ids[i + 1]); k.smooth(m, 80); }); }); }
  if (k.lod < 2) { // stubs of old branches, fungi, moss, leaves
    for (let i = 0; i < (cut ? 2 : 5); i++) { const t = r.range(0.2, 0.92), a = r.range(-0.3, 3.4), p = at(t), d = [Math.cos(a), Math.sin(a)], l = r.range(0.07, cut ? 0.12 : 0.34), q = R(t); k.with(BARK, () => k.tube([[p[0] + d[0] * q * 0.7, p[1] + d[1] * q * 0.7, p[2]], [p[0] + d[0] * (q + l * 0.5), p[1] + d[1] * (q + l * 0.5), p[2] + 0.02], [p[0] + d[0] * (q + l), p[1] + d[1] * (q + l), p[2] + r.range(0.02, 0.09)]], (tt, b) => (0.042 - 0.016 * tt) * (1 + 0.12 * Math.sin(b * 3)), 8, { uvAround: 0.25 })); }
    for (let i = 0; i < (cut ? 1 : 3); i++) { const t = r.range(0.15, 0.85), s = r.sign(), p = at(t); brackets(k, p[0] + s * R(t) * 0.94, p[1] + 0.04, p[2], s * Math.PI / 2, 6); }
    const m = Math.round(length * 1.5); for (let i = 0; i < m; i++) { const t = r.range(0.03, 0.97), p = at(t), a = r.gauss() * 0.5, q = R(t); k.at(p[0] + Math.sin(a) * q * 0.96, p[1] + Math.cos(a) * q * 0.96, p[2], 0, 0, -a, () => k.cushion(0, 0, 0, r.range(0.05, 0.14), r.range(0.010, 0.024), { squash: 1.7 })); }
  }
  for (let i = 0; i < length * 1.6; i++) { const t = r(), p = at(t), a = r.gauss() * 0.4; k.leaf(p[0] + Math.sin(a) * R(t), p[1] + Math.cos(a) * R(t) + 0.012, p[2], r.range(0.03, 0.05), leafTint(r)); }
}

/** Stump with root flare. sawn: flat cut with a felling step, broken: a crown of torn wood. */
export function stump(k, { sawn, seed, h = 0.46 }) {
  const r = k.r, seg = pickN(k, 40, 18, 9), flare = (a, y) => { const f = Math.exp(-Math.max(0, y + 0.02) * 7.5), lobes = Math.max(0, Math.cos(a * 2.5 + seed) * 0.6 + Math.cos(a * 4 + seed * 2.3) * 0.5); return 1 + f * (0.30 + 0.75 * lobes); }, rough = ragged(seed, 0.085), R = 0.25;
  const top = a => (sawn ? h + (Math.cos(a) > 0.28 ? 0 : 0.035) + 0.05 * Math.sin(a) : h * (0.62 + 0.9 * Math.abs(noise3(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 2, seed)) + 0.22 * Math.abs(noise3(Math.cos(a) * 7, Math.sin(a) * 7, 5, seed)))), rows = pickN(k, 13, 6, 4);
  const cut = (a, q) => h + (Math.cos(a) > 0.28 ? 0 : 0.035) + 0.05 * Math.sin(a) * q; // height of the sawn face at q of the radius
  const pt = (a, v) => { const y = -0.14 + (top(a) + 0.14) * v, q = R * (1 - 0.08 * v) * rough(v * 0.4, a) * flare(a, y); return [Math.sin(a) * q, y, Math.cos(a) * q]; };
  k.with(BARK, () => k.grid(seg, rows, (u, v) => pt((u % 1) * 2 * Math.PI, v), (u, v) => [u * 2, v * (h + 0.14)], { crease: 75, wear: (u, v) => (v > 0.98 ? 1 : 0) }));
  if (sawn) k.with({ layer: L.end, tint: [0.74, 0.62, 0.49], age: 0.55, moss: 0.34 }, () => { const m = k.mark(), rings = pickN(k, 4, 2, 1); for (const half of [0, 1]) { const c = k.vert(0, h + (half ? 0.035 : 0), 0, 0, 1, 0, 0.5, 0.5); let prev = null; for (let j = 1; j <= rings; j++) { const q = j / rings, ids = []; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, p = pt(a % 6.2832, 1), step = half ? 0.035 : 0; ids.push(k.vert(p[0] * q * 0.985, h + step + 0.05 * Math.sin(a) * q + 0.004 * noise3(p[0] * q * 30, p[2] * q * 30, 1), p[2] * q * 0.985, 0, 1, 0, 0.5 + Math.sin(a) * q * 0.47, 0.5 + Math.cos(a) * q * 0.47, q)); } for (let i = 0; i < seg; i++) { const a = (i + 0.5) / seg * 6.2832; if ((Math.cos(a) > 0.28) === !!half) continue; prev ? k.quad(prev[i], ids[i], ids[i + 1], prev[i + 1]) : k.tri(c, ids[i], ids[i + 1]); } prev = ids; } } k.smooth(m, 40); });
  else { k.with({ layer: L.board, tint: [0.46, 0.38, 0.31], age: 0.9, moss: 0.3 }, () => k.grid(seg, rows, (u, v) => { const a = ((1 - u) % 1) * 2 * Math.PI, p = pt(a, 1), q = 0.86 * v + 0.05; return [p[0] * q, 0.10 + (top(a) - 0.11) * v ** 1.6, p[2] * q]; }, (u, v) => [(Math.floor(u * 8) + 0.1 + 0.8 * ((u * 8) % 1)) / 8, v * 0.3], { crease: 45 })); if (k.lod < 2) k.at(0, h * 0.74, 0, -Math.PI / 2, 0, 0, () => splinters(k, R * 0.80, pickN(k, 30, 11, 0), h * 0.62)); }
  if (k.lod < 2) { brackets(k, 0.22, h * 0.6, 0.02, Math.PI / 2, 5); brackets(k, -0.2, h * 0.45, -0.08, -Math.PI / 2 - 0.4, 4); if (sawn) for (let i = 0; i < 4; i++) { const a = r() * 6.28; k.cushion(Math.sin(a) * R * 0.78, cut(a, 0.78), Math.cos(a) * R * 0.78, r.range(0.03, 0.07), 0.012); } }
  for (let i = 0; i < 4; i++) { const a = r() * 6.28; k.leaf(Math.sin(a) * 0.12, sawn ? cut(a, 0.48) : 0.14, Math.cos(a) * 0.12, 0.04, leafTint(r)); }
}

/** Crooked limb that lies on the ground; side twigs fork twice. */
function limb(k, start, yaw, length, r0, depth, rise = 0) {
  const r = k.r, n = Math.max(3, Math.round(pickN(k, 9, 5, 4) * Math.min(1, 0.45 + length * 0.5))), P = [start.slice()]; let a = yaw, y = start[1], x = start[0], z = start[2], up = rise;
  for (let i = 1; i < n; i++) { a += r.gauss() * 0.20; up = up * 0.62 + r.gauss() * 0.05 - (y - r0) * 0.5; const s = length / (n - 1); x += Math.sin(a) * s; z += Math.cos(a) * s; y = clamp(y + up * s, r0 * 0.5, 0.5); P.push([x, y, z]); }
  const seg = depth === 0 ? 8 : 5; k.with({ ...BARK, layer: r0 > 0.02 ? L.bark : L.pole, tint: r0 > 0.02 ? [0.80, 0.76, 0.72] : [0.52, 0.46, 0.41], moss: depth ? 0.06 : 0.3, age: 0.7 }, () => k.tube(P, (t, b) => Math.max(0.0016, r0 * (1 - 0.72 * t)) * (1 + 0.09 * Math.sin(b * 2 + t * 19) + 0.05 * Math.sin(t * 41)), seg, { uvAround: Math.max(0.08, Math.round(r0 * 40) / 8), ends: [depth === 0, false], crease: 80 }));
  if (depth >= pickN(k, 2, 1, 1)) return; const twigs = Math.round((depth ? 2.4 : 5.5) * Math.min(1.4, length)); for (let i = 0; i < twigs; i++) { const t = r.range(0.25, 0.95), q = Math.min(P.length - 2, Math.floor(t * (P.length - 1))), f = t * (P.length - 1) - q, p = P[q].map((v, e) => v + (P[q + 1][e] - v) * f), dir = Math.atan2(P[q + 1][0] - P[q][0], P[q + 1][2] - P[q][2]); limb(k, p, dir + (i & 1 ? 1 : -1) * r.range(0.5, 1.0), length * r.range(0.22, 0.42) * (1.2 - t * 0.5), r0 * (1 - 0.7 * t) * r.range(0.45, 0.65), depth + 1, r.range(-0.1, 0.5)); }
}
export function branch(k, { kind }) {
  if (kind === 'twig') limb(k, [0, 0.012, -0.5], 0, 1.0, 0.0115, 0); else if (kind === 'branch') limb(k, [0, 0.03, -0.95], 0, 1.95, 0.030, 0);
  else { limb(k, [0, 0.032, -0.85], 0.05, 1.75, 0.034, 0); limb(k, [0.015, 0.032, -0.25], 0.62, 1.15, 0.024, 0); }
  for (let i = 0; i < 4; i++) k.leaf(k.r.range(-0.3, 0.3), 0.012, k.r.range(-0.6, 0.7), k.r.range(0.03, 0.05), leafTint(k.r));
}

/** Surface roots that start inside a trunk at the origin. */
export function root(k, { arch }) {
  const r = k.r, n = arch ? 5 : 8, bark = { ...BARK, tint: [0.70, 0.66, 0.62], moss: 0.46 };
  const run = (x, z, a, len, r0, fork) => { const m = pickN(k, 11, 6, 4), P = [], amp = r.range(0.6, 1.3), ph = r() * 6, hump = arch && !fork ? r.range(0.05, 0.11) : 0; let px = x, pz = z, b = a; for (let i = 0; i < m; i++) { const t = i / (m - 1); P.push([px, r0 * (0.55 - 0.95 * t * t) + 0.09 * Math.exp(-t * 9) * (fork ? 0 : 1) + hump * Math.sin(t * Math.PI) - (fork ? 0.006 : 0) + 0.014 * Math.sin(t * 9 + ph) * (1 - t), pz]); b += (amp * Math.sin(t * 7 + ph) * 0.24 + r.gauss() * 0.09) * (12 / m); px += Math.sin(b) * len / m; pz += Math.cos(b) * len / m; }
    k.with(bark, () => k.tube(P, (t, q) => Math.max(0.004, r0 * (1 - 0.8 * t)) * (1 + 0.14 * Math.sin(q * 3 + t * 8) + 0.07 * Math.sin(t * 23 + ph)), 9, { uvAround: 0.25, ends: [false, false], crease: 80 }));
    if (!fork && k.lod < 2) for (const t of [0.3, 0.52]) { const i = Math.floor(t * (m - 1)); if (r() < 0.75) run(P[i][0], P[i][2], a + r.sign() * r.range(0.4, 0.8), len * r.range(0.35, 0.55), r0 * 0.5, true); } };
  for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r.range(-0.25, 0.25), len = r.range(0.7, 1.35); run(Math.sin(a) * 0.13, Math.cos(a) * 0.13, a, len, r.range(0.034, 0.062), false); }
  if (k.lod < 2) for (let i = 0; i < 7; i++) { const a = r() * 6.28, d = r.range(0.3, 0.6); k.cushion(Math.sin(a) * d, 0.012, Math.cos(a) * d, r.range(0.05, 0.1), 0.014); }
}
