// Single leaves, twigs with leaves, and the photo session that turns them into card textures.
// Card space: x right, y up (twig grows upwards from the bottom centre), z towards the light side.
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial } from '../../../core/bake.js';
import { rng, clamp, lerp, smoothstep } from '../../../core/rng.js';
import { add, cross, dot, mad, mul, norm, mix, reject, rotate, randDir, sub, dist } from './vec.js';

const TAU = 6.2831853, Z = [0, 0, 1];

// ---- leaf blades ----------------------------------------------------------------------------------------------------
/** Outline half width (0..1) along the blade for the leaf families. */
const OUTLINE = {
  oval: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.85) * (1 - 0.12 * t),                       // beech, shrub
  lance: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.74)), 0.95) * (1 - 0.3 * smoothstep(0.6, 1, t)),   // evergreen oak, drawn out tip
  lobe: t => (t < 0.5 ? lerp(0.6, 1, smoothstep(0.12, 0.5, t)) : Math.pow(Math.cos(((t - 0.5) / 0.5) * Math.PI * 0.5), 1.15)), // finger of a maple leaf
};
/** Appends one curved blade. leaf: { o, y (along), z (face), len, wide, kind, fold, curl, wave, rgb, ao } */
function blade(B, leaf, nx, ny) { // written out in numbers: hundreds of thousands of points go through here while the game loads
  const { o, y, z, len, wide, fold, curl, wave, ph, rgb } = leaf, x = cross(y, z), shape = OUTLINE[leaf.kind], teeth = leaf.teeth || 0, base = B.pos.length / 3, W = nx * 2 + 1, e = 0.02;
  const row = t => { const s = shape(clamp(t, 0.001, 0.999)) * wide; return [s, s * teeth * Math.sin(t * 58), len * (t - curl * 0.35 * t * t), curl * len * t * t, wave * wide * Math.sin(t * 9 + ph)]; }; // half width, teeth, along, sag, wave
  const X = (R, u) => u * (R[0] + R[1] * Math.abs(u)), Z = (R, u) => { const a = Math.abs(u); return fold * a * (R[0] + R[1] * a) - R[3] + R[4] * u * a; };
  for (let j = 0; j <= ny; j++) {
    const t = j / ny, R = row(t), M = row(clamp(t, 0.03, 0.97)), A = row(Math.max(t - e, 0)), E = row(Math.min(t + e, 1)), ao = Math.min(1, leaf.ao * lerp(0.72, 1.04, smoothstep(0, 0.5, t)));
    for (let i = 0; i < W; i++) {
      const u = (i - nx) / nx, u0 = Math.max(u - e, -1), u1 = Math.min(u + e, 1), px = X(R, u), pz = Z(R, u), a = X(M, u1) - X(M, u0), c = Z(M, u1) - Z(M, u0), d = X(E, u) - X(A, u), h = E[2] - A[2], f = Z(E, u) - Z(A, u);
      const nX = -c * h, nY = c * d - a * f, nZ = a * h, l = 1 / (Math.sqrt(nX * nX + nY * nY + nZ * nZ) || 1);
      B.pos.push(o[0] + x[0] * px + y[0] * R[2] + z[0] * pz, o[1] + x[1] * px + y[1] * R[2] + z[1] * pz, o[2] + x[2] * px + y[2] * R[2] + z[2] * pz);
      B.nrm.push((x[0] * nX + y[0] * nY + z[0] * nZ) * l, (x[1] * nX + y[1] * nY + z[1] * nZ) * l, (x[2] * nX + y[2] * nY + z[2] * nZ) * l); B.uv.push(u, t); B.col.push(rgb[0], rgb[1], rgb[2], ao);
      if (i && j) { const k = base + j * W + i; B.idx.push(k - W - 1, k - W, k - 1, k - W, k, k - 1); }
    }
  }
}
/** Thin twig tube through points. */
function tube(B, pts, r0, r1, rgb, ao = 0.6) {
  const base = B.pos.length / 3, S = 5;
  pts.forEach((p, k) => { const d = norm(sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)])), a = norm(cross(d, [0.3, 0.1, 1])), b = cross(d, a), r = lerp(r0, r1, k / (pts.length - 1));
    for (let s = 0; s < S; s++) { const c = Math.cos((s / S) * TAU), q = Math.sin((s / S) * TAU), n = add(mul(a, c), mul(b, q)); B.pos.push(...mad(p, n, r)); B.nrm.push(...n); B.uv.push(10, 0); B.col.push(...rgb, ao); if (k) { const i = base + k * S + s, j = base + k * S + ((s + 1) % S); B.idx.push(i - S, j - S, i, j - S, j, i); } } });
}

// ---- twigs: lists of leaves and wood, so that they can be copied into bigger branches -----------------------------------
/** Every leaf has its own value and a small shift between blue-green and yellow-green. The value carries most of it: other hues look like confetti. */
const jitter = (r, c, a) => { const k = Math.exp(clamp(r.gauss(), -1.8, 1.8) * a), warm = clamp(r.gauss(), -1.4, 1.8) * a * 0.24; return [c[0] * k * (1 + warm), c[1] * k * (1 + warm * 0.25), c[2] * k * (1 - warm)]; };
function curve(from, dir, length, r, { bend = 0.25, lift = 0, n = 6 } = {}) { const pts = [from]; let d = norm(dir), p = from; const k = [r.range(-bend, bend), r.range(-bend, bend) * 0.4, 0]; for (let i = 0; i < n; i++) { d = norm(add(d, [k[0] / n * 2, k[1] / n * 2, lift / n])); p = mad(p, d, length / n); pts.push(p); } return pts; }
const along = (pts, t) => { const f = clamp(t, 0, 0.999) * (pts.length - 1), i = Math.floor(f); return { p: mix(pts[i], pts[i + 1], f - i), d: norm(sub(pts[i + 1], pts[i])) }; };

/** Evergreen oak: leathery leaves in a spiral, crowded towards the end of every shoot, the young ones at the tip small and light. */
function twigEvergreen(sp, r) {
  const t = { leaves: [], wood: [] }, main = curve([0, 0, 0], [r.range(-0.12, 0.12), 1, 0.05], 0.47, r, { lift: 0.25, bend: 0.4 }); t.wood.push({ pts: main, r0: 0.0042, r1: 0.002 });
  const shoots = [{ row: main, from: 0.62, size: 1 }], n = r.int(8, 10);
  for (let i = 0; i < n; i++) {
    const f = 0.06 + (0.8 * (i + r() * 0.7)) / n, q = along(main, f), a = (i % 2 ? 1 : -1) * r.range(0.6, 1.25), L = r.range(0.12, 0.27) * lerp(1.1, 0.75, f), row = curve(q.p, [Math.sin(a) + q.d[0], Math.cos(a) * 0.9, r.range(-0.3, 0.45)], L, r, { lift: 0.5, n: 5, bend: 0.6 });
    t.wood.push({ pts: row, r0: 0.0026, r1: 0.0014 }); shoots.push({ row, from: r.range(0.1, 0.3), size: r.range(0.8, 1.05) });
  }
  for (const { row, from, size } of shoots) {
    const k = r.int(8, 12), off = r() * TAU, young = r() < 0.16;
    for (let j = 0; j < k; j++) {
      const u = Math.pow(j / (k - 1), 0.75), q = along(row, lerp(from, 1, u)), phi = off + j * 2.399963 + r.range(-0.4, 0.4), open = lerp(1.25, 0.35, u * u) + r.range(-0.2, 0.2), side = perpTo(q.d), up = cross(q.d, side);
      const dir = norm(add(mul(q.d, Math.cos(open)), mul(add(mul(side, Math.cos(phi)), mul(up, Math.sin(phi) * 0.7)), Math.sin(open)))), tip = young && u > 0.55, len = r.range(0.075, 0.115) * size * (tip ? lerp(0.85, 0.5, u) : lerp(0.8, 1, Math.sin(Math.PI * Math.min(1, u + 0.2))));
      t.leaves.push({ o: mad(q.p, dir, 0.007), y: dir, z: leafFace(dir, r, 0.45), len, wide: len * r.range(0.16, 0.215), kind: 'lance', fold: r.range(0.08, 0.45), curl: r.range(0.05, 0.4), wave: r.range(0, 0.18), ph: r() * 6,
        rgb: jitter(r, tip ? mix(sp.leaf, sp.young, r.range(0.3, 0.85)) : mix(sp.leaf, sp.young, r() * r() * 0.2), 0.34) });
    }
  }
  return t;
}
const perpTo = d => norm(cross(d, Math.abs(d[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0]));
/** Beech and shrubs: alternate leaves lying flat along zigzag side twigs. */
function twigAlternate(sp, r) {
  const t = { leaves: [], wood: [] }, S = sp.sprayLength, main = curve([0, 0, 0], [r.range(-0.12, 0.12), 1, 0], S, r, { lift: 0.05, n: 9 }); t.wood.push({ pts: main, r0: 0.0036, r1: 0.0014 });
  const rows = [main]; const n = sp.sideTwigs;
  for (let i = 0; i < n; i++) { if (r() < 0.14) continue; const f = 0.05 + (0.8 * (i + r() * 0.8)) / n, q = along(main, f), s = i % 2 ? 1 : -1, a = s * r.range(0.55, 1.3), side = curve(q.p, [Math.sin(a), Math.cos(a), r.range(-0.4, 0.4)], S * lerp(0.6, 0.36, f) * r.range(0.45, 1.3), r, { bend: 0.55, lift: r.range(-0.5, 0.3), n: 6 }); t.wood.push({ pts: side, r0: 0.0022, r1: 0.001 }); rows.push(side); }
  rows.forEach((row, ri) => { const L = row.reduce((s, p, i) => s + (i ? dist(p, row[i - 1]) : 0), 0), k = Math.round(L / sp.leafGap);
    for (let j = ri ? 1 : 2; j <= k; j++) { if (r() < 0.1) continue; const q = along(row, j / k), s = j % 2 ? 1 : -1, last = j === k, a = last ? 0 : s * r.range(0.75, 1.15), dir = norm(add(rotate(q.d, Z, -a), [0, 0, r.range(-0.4, 0.22)])), len = r.range(...sp.leafLen) * lerp(1, 0.75, ri ? j / k : 0);
      t.leaves.push({ o: mad(add(q.p, [0, 0, r.range(-0.012, 0.014)]), dir, 0.006), y: dir, z: leafFace(dir, r, 0.42), len, wide: len * r.range(...sp.leafWide), kind: 'oval', fold: r.range(0.05, 0.3), curl: r.range(0.02, 0.24), wave: r.range(0.02, 0.14), ph: r() * 6, rgb: jitter(r, mix(sp.leaf, sp.young, r() ** 4 * 0.8), 0.33) }); } });
  return t;
}
/** Japanese maple: opposite pairs of palmate leaves on long stalks, blades hang like small hands. */
function twigMaple(sp, r) {
  const t = { leaves: [], wood: [] }, main = curve([0, 0, 0], [r.range(-0.15, 0.15), 1, 0], 0.46, r, { n: 8 }); t.wood.push({ pts: main, r0: 0.003, r1: 0.0012 }); const rows = [[main, 7]];
  for (let i = 0; i < 9; i++) { if (r() < 0.12) continue; const q = along(main, 0.05 + (0.8 * i) / 9 + r() * 0.08), s = i % 2 ? 1 : -1, a = s * r.range(0.6, 1), side = curve(q.p, [Math.sin(a), Math.cos(a), r.range(-0.2, 0.25)], r.range(0.1, 0.32) * (i > 6 ? 0.75 : 1), r, { n: 5, bend: 0.6, lift: r.range(-0.4, 0.3) }); t.wood.push({ pts: side, r0: 0.002, r1: 0.0009 }); rows.push([side, 4]); }
  for (const [row, k] of rows) for (let j = 1; j <= k; j++) for (const s of j === k ? [-1, 0, 1] : [-1, 1]) {
    const q = along(row, j / k), a = s * r.range(0.7, 1.2), stalk = norm(add(rotate(q.d, Z, -a), [0, 0, r.range(-0.3, 0.45)])), hub = mad(q.p, stalk, r.range(0.018, 0.04)), y = norm(add(stalk, [r.range(-0.3, 0.3), r.range(-0.2, 0.2), r.range(-0.55, 0.05)]));
    t.wood.push({ pts: [q.p, mix(q.p, hub, 0.5), hub], r0: 0.0008, r1: 0.0006, stalk: true });
    palmate(t, sp, r, hub, y, leafFace(y, r, 0.4), r.range(0.038, 0.056), jitter(r, mix(sp.leaf, sp.young, r() ** 4 * 0.8), 0.33));
  }
  return t;
}
/** Seven fingers around the hub. */
function palmate(t, sp, r, o, y, z, len, rgb) {
  const x = cross(y, z), ph = r() * 6, curl = r.range(0.05, 0.3), group = t.leaves.length;
  [[0, 1], [0.62, 0.92], [-0.62, 0.92], [1.22, 0.74], [-1.22, 0.74], [1.95, 0.42], [-1.95, 0.42]].forEach(([a, l], i) => { a += r.range(-0.06, 0.06); const d = add(mul(y, Math.cos(a)), mul(x, Math.sin(a)));
    t.leaves.push({ o: mad(o, z, i * 0.0002), y: d, z, len: len * l * r.range(0.93, 1.05), wide: len * l * 0.15, kind: 'lobe', fold: 0.12, curl, wave: 0.05, ph, rgb, group, teeth: 0.1 }); });
}
/** Face normal of a leaf: perpendicular to its axis, mostly turned to the light. */
const leafFace = (dir, r, spread) => reject(add(Z, mul(randDir(r), spread * 1.4)), dir);
const TWIGS = { evergreen: twigEvergreen, alternate: twigAlternate, maple: twigMaple };

/** Copies a finished twig into a bigger plant: at p, growing towards dir, turned out of the plane by yaw and pitch, `depth` metres above the plane. light: how much of the sky it still gets. */
function graft(t, twig, p, dir, { yaw = 0, pitch = 0, depth = 0, light = 1, scale = 1, stalks = true }) {
  const a = Math.atan2(dir[0], dir[1]), first = t.leaves.length, [ex, ey, ez] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(q => rotate(rotate(rotate(q, [1, 0, 0], pitch), [0, 1, 0], yaw), Z, -a)), turn = q => [ex[0] * q[0] + ey[0] * q[1] + ez[0] * q[2], ex[1] * q[0] + ey[1] * q[1] + ez[1] * q[2], ex[2] * q[0] + ey[2] * q[1] + ez[2] * q[2]], move = q => add(add(p, [0, 0, depth]), turn(mul(q, scale)));
  for (const l of twig.leaves) t.leaves.push({ ...l, o: move(l.o), y: turn(l.y), z: turn(l.z), len: l.len * scale, wide: l.wide * scale, light, group: l.group === undefined ? undefined : l.group + first });
  for (const w of twig.wood) if (!w.stalk || stalks) t.wood.push({ ...w, pts: w.pts.map(move) });
}
/** Leaves are drawn smaller than life size of the twig recipes: many fine leaves per card instead of a few big ones. */
const FINE = 0.64;
/** What one near card shows: a long shoot with fine side twigs of very different length in full light, and two darker ones below. Never a fan of equal fingers: its outline would read as one huge maple leaf. */
function spray(sp, r) {
  const t = { leaves: [], wood: [] }, S = sp.cardSize, put = (p, a, o) => graft(t, TWIGS[sp.twig](sp, r), p, [Math.sin(a), Math.cos(a), 0], { yaw: r.range(-0.25, 0.25), stalks: false, ...o });
  const stem = curve([0, 0, 0], [r.range(-0.14, 0.14), 1, 0], S * 0.74, r, { bend: 0.5 }), first = r() < 0.5 ? 1 : -1; t.wood.push({ pts: stem, r0: 0.0036, r1: 0.0017 });
  for (let i = 0; i < 7; i++) put(along(stem, 0.06 + (0.86 * (i + r.range(-0.3, 0.45))) / 7).p, first * (i % 2 ? -1 : 1) * r.range(0.6, 1.3), { scale: FINE * r.range(0.42, 0.98) * lerp(1, 0.72, i / 6), pitch: -0.12, depth: r.range(-0.02, 0.025), light: r.range(0.52, 1.12) });
  put(along(stem, 0.97).p, r.range(-0.25, 0.25), { scale: FINE * r.range(0.6, 0.8), pitch: -0.12, light: 1.05 });
  for (const s of [-1, 1]) put(along(stem, 0.35).p, s * r.range(0.25, 0.5), { scale: FINE * r.range(0.85, 1.05), pitch: r.range(-0.3, 0), depth: r.range(-0.09, -0.06), light: r.range(0.3, 0.45) });
  return t;
}
/** Loose branch, `scale` times as big as one twig card. Twigs hang at different depths, the lower ones lie in shade. */
function branch(sp, r, scale) {
  const S = sp.cardSize * scale, t = { leaves: [], wood: [] }, main = curve([0, 0, 0], [r.range(-0.1, 0.1), 1, 0], S * 0.7, r, { n: 10, bend: 0.35 }), limbs = Math.round(scale * 3.4); t.wood.push({ pts: main, r0: 0.004 * scale, r1: 0.002 });
  const put = (p, dir) => { const rank = r(); graft(t, TWIGS[sp.twig](sp, r), p, dir, { yaw: r.range(-0.75, 0.75), pitch: r.range(-0.5, 0.35), depth: (rank - 0.5) * 0.3, light: lerp(0.25, 1.08, rank) * r.range(0.88, 1.08), scale: FINE * r.range(0.9, 1.1), stalks: false }); };
  const rows = [[main, 1]];
  for (let i = 0; i < limbs; i++) { const f = 0.04 + (0.78 * (i + r() * 0.5)) / limbs, q = along(main, f), a = (i % 2 ? 1 : -1) * r.range(0.65, 1.2), side = curve(q.p, [Math.sin(a), Math.cos(a), r.range(-0.2, 0.2)], S * lerp(0.42, 0.2, f) * r.range(0.4, 1.3), r, { n: 6 }); t.wood.push({ pts: side, r0: 0.0025 * scale, r1: 0.002 }); rows.push([side, 0]); }
  for (const [row, isMain] of rows) { const L = row.reduce((s, p, i) => s + (i ? dist(p, row[i - 1]) : 0), 0), k = Math.max(1, Math.round(L / (sp.cardSize * 0.3)));
    for (let j = 1; j <= k; j++) { const q = along(row, j / k), a = j === k ? 0 : (j % 2 ? 1 : -1) * r.range(0.6, 1.15); put(q.p, rotate(q.d, Z, -a)); if (isMain && j < k) put(q.p, rotate(q.d, Z, a)); } }
  return t;
}

/** Leaves that lie below others get darker. The seven fingers of a maple leaf count as one round leaf: they do not shade each other, and it is fifty times less work. */
function shadeLeaves(leaves) {
  const disc = new Map(); leaves.forEach((l, i) => { if (l.group === undefined) disc.set(i, { p: mad(l.o, l.y, l.len * 0.5), len: l.len, weight: 0.8 }); else if (!disc.has(`g${l.group}`)) disc.set(`g${l.group}`, { p: mad(l.o, l.y, l.len * 0.35), len: l.len * 1.35, weight: 1.15 }); });
  const cell = 0.12, grid = new Map(), key = (x, y) => (Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512, all = [...disc.values()];
  for (const d of all) { const k = key(d.p[0], d.p[1]), l = grid.get(k); if (l) l.push(d); else grid.set(k, [d]); }
  for (const l of all) {
    let occ = 0; const p = l.p;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of grid.get(key(p[0] + a * cell, p[1] + b * cell)) || []) {
      const dz = m.p[2] - p[2]; if (dz < 0.002 || m === l) continue;
      const dx = m.p[0] - p[0], dy = m.p[1] - p[1], d2 = dx * dx + dy * dy, reach = (l.len + m.len) * 0.42; if (d2 < reach * reach) occ += (1 - Math.sqrt(d2) / reach) * Math.min(1, dz / 0.014) * m.weight;
    }
    l.open = 0.1 + 0.9 * Math.exp(-occ * 0.75);
  }
  leaves.forEach((l, i) => { l.ao = disc.get(l.group === undefined ? i : `g${l.group}`).open * (l.light ?? 1) * lerp(0.62, 1.05, dot(l.z, Z) ** 2); }); // a blade on edge catches little light, painted in because the mips flatten the normals
}

/** Convex polygons with 4 to 7 corners around the plant in card space (u from -0.5 to 0.5, v from 0 to 1), so that cards have no empty corners that cost pixels.
 *  Starts with the outline seen from 28 directions (single leaf tips that stick out may be cut) and drops the side that adds the least area until few are left. */
function trimmed(pos, s, at) {
  const N = 28, sides = Array.from({ length: N }, (_, k) => { const a = (k / N) * TAU, c = Math.cos(a), q = Math.sin(a), d = new Float32Array(Math.ceil(pos.length / 9)); for (let i = 0, k = 0; i < pos.length; i += 9) d[k++] = (pos[i] * s + at.x) * c + (pos[i + 1] * s + at.y) * q; d.sort(); return [c, q, d[Math.floor((d.length - 1) * 0.996)]]; });
  const meet = (a, b) => { const k = a[0] * b[1] - a[1] * b[0]; return [(a[2] * b[1] - b[2] * a[1]) / k, (a[0] * b[2] - b[0] * a[2]) / k]; }, turn = (a, b) => a[0] * b[1] - a[1] * b[0], out = {};
  while (sides.length > 4) {
    let best = -1, least = 1e9; const n = sides.length;
    for (let i = 0; i < n; i++) { const a = sides[(i + n - 1) % n], b = sides[i], c = sides[(i + 1) % n]; if (turn(a, c) < 0.1) continue; const p = meet(a, b), q = meet(b, c), o = meet(a, c), add = Math.max(0, turn([o[0] - p[0], o[1] - p[1]], [q[0] - p[0], q[1] - p[1]])); if (add < least) { least = add; best = i; } }
    if (best < 0) break; sides.splice(best, 1); if (sides.length <= 7) out[sides.length] = sides.map((e, i) => meet(sides[(i + sides.length - 1) % sides.length], e)); // counted against the clock
  }
  return out;
}

/** Mesh fitted into the unit card, extent = real size of that card in metres. fine: subdivision of the blades. */
function clusterMesh(sp, t, fine, material) {
  shadeLeaves(t.leaves); const B = { pos: [], nrm: [], uv: [], col: [], idx: [] };
  for (const w of t.wood) tube(B, w.pts, w.r0, w.r1, (w.stalk && sp.stalk) || sp.twigColor);
  for (const l of t.leaves) blade(B, l, 1, l.kind === 'lobe' ? (fine ? 4 : 2) : fine ? 6 : 4);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 4)); g.setIndex(B.idx);
  g.computeBoundingBox(); const b = g.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y, s = 0.985 / Math.max(w, h), mesh = new THREE.Mesh(g, material);
  mesh.scale.setScalar(s); mesh.position.set(-(b.min.x + b.max.x) * 0.5 * s, -b.min.y * s + 0.0075, 0); mesh.frustumCulled = false; return { mesh, extent: 1 / s, outline: trimmed(B.pos, s, mesh.position) };
}

/** Leaf surface: midrib, side veins, slightly bumpy blade, pale underside. */
const LEAF_BAKE = /* glsl */`
void bake(inout Bake b){
  b.ao=vColor.a; vec3 c=vColor.rgb; vec3 n=normalize(vNrm);
  if(vUv.x<5.){
    float u=abs(vUv.x),t=vUv.y; float mid=1.-smoothstep(.02,.1,u);
    float w=abs(fract((t-u*uVein.x)*uVein.y)-.5)*2.; float side=smoothstep(.7,1.,w)*(1.-smoothstep(.75,1.,u))*smoothstep(.03,.12,t)*(1.-smoothstep(.85,1.,t));
    c*=1.+uVein.z*(mid*.7+side*.32); c*=mix(.86,1.06,smoothstep(.05,.6,u));
    float h=(-mid*.7-side*.5)*uVein.w; vec3 dx=dFdx(vPos),dy=dFdy(vPos); float hx=dFdx(h),hy=dFdy(h); vec3 r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1); n=normalize(abs(d)*n-sign(d)*(hx*r1+hy*r2));
    if(!gl_FrontFacing) c=mix(c,vec3(luma(c))*vec3(1.,1.1,.72),.35)*1.3;
  }
  b.albedo=c; b.normal=n;
}`;

/** Size of a branch card in twig cards. */
export const BRANCH_SCALE = 2.4;

/** -> { near, far, layers: { type: { near: [..], far: [..] } } } : texture arrays { color, normal, size, across, extents, outlines } of twigs and whole branches. across: leaves side by side. extents: size of the plant in each layer relative to the nominal card, keeps leaves equally big. outlines: per layer the trimmed polygons of the card, see trimmed(). */
export function bakeLeafCards(renderer, types) {
  const jobs = { near: [], far: [] }, layers = {}, extents = { near: [], far: [] }, outlines = { near: [], far: [] };
  for (const [name, sp] of Object.entries(types)) {
    layers[name] = { near: [], far: [] };
    for (let k = 0; k < sp.nearCards; k++) { layers[name].near.push(jobs.near.length); jobs.near.push([sp, name, k, 1]); }
    for (let k = 0; k < 4; k++) { layers[name].far.push(jobs.far.length); jobs.far.push([sp, name, k, BRANCH_SCALE]); }
  }
  const shoot = (kind, size, ss) => {
    const list = jobs[kind], trash = []; const tex = bakeArray(renderer, { width: size, height: size, layers: list.length, ss, bleed: 26, layer: i => {
      const [sp, name, k, scale] = list[i], r = rng(`${name}-${scale}-${k}`), twig = scale === 1 ? spray(sp, r) : branch(sp, r, scale);
      const m = bakeMaterial(LEAF_BAKE, { uniforms: { uVein: { value: new THREE.Vector4(...sp.vein) } }, uniformsGLSL: 'uniform vec4 uVein;' }), { mesh, extent, outline } = clusterMesh(sp, twig, scale === 1, m); outlines[kind][i] = outline; extents[kind][i] = extent / (sp.cardSize * scale); trash.push(m, mesh.geometry);
      return { object: mesh, camera: bakeCamera(1, 1, { near: -0.5, far: 0.5, y: 0.5 }) };
    } }); trash.forEach(x => x.dispose()); return { ...tex, size, across: kind === 'near' ? 13 : 13 * BRANCH_SCALE, layers: list.length, extents: extents[kind], outlines: outlines[kind] };
  };
  return { near: shoot('near', 512, 3), far: shoot('far', 256, 4), layers };
}
