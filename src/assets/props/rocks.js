// Natural stones. A block is broken along random planes, the edges are weathered, cracks and steps follow the bedding.
import * as THREE from 'three';
import { rng, smoothstep } from '../../core/rng.js';
import { Kit, fbm3, noise3 } from './kit.js';
import { L } from './layers.js';

const DETAIL = [[11, 5, 2], [7, 3, 1], [3, 1, 0]]; // subdivision per size class and LOD
const sphere = new Map();
function icosphere(d) { if (!sphere.has(d)) sphere.set(d, new THREE.IcosahedronGeometry(1, d).attributes.position.array); return sphere.get(d); }

/**
 * Radius of a broken block for a direction: the nearest of many cutting planes, with rounded transitions.
 * Six planes belong to the natural joints of the rock (nearly square to each other), the others knock off corners.
 */
function breaker(r, { planes = 13, flat = 0.7, wear = 0.05, crack = 1, long = 1.25 }) {
  const cuts = [], sd = r.int(0, 999), add = (x, y, z, jitter, d) => { x += r.gauss() * jitter; y += r.gauss() * jitter; z += r.gauss() * jitter; const l = Math.hypot(x, y, z); cuts.push([x / l, y / l, z / l, d]); }, a0 = r() * 6.28;
  for (let i = 0; i < 4; i++) add(Math.cos(a0 + i * 1.571), r.range(-0.15, 0.4), Math.sin(a0 + i * 1.571), 0.17, r.range(0.56, 0.86)); add(0, 1, 0, 0.2, r.range(0.6, 0.8)); add(0, -1, 0, 0.1, 0.8);
  for (let i = 6; i < planes; i++) { const a = a0 + 0.785 + i * 1.571 + r.gauss() * 0.35, y = r.range(-0.2, 0.95), s = Math.sqrt(1 - y * y); add(Math.cos(a) * s, y, Math.sin(a) * s, 0.12, r.range(0.74, 0.96)); }
  const splits = Array.from({ length: 3 }, () => { const a = r() * 6.28, t = r.range(-0.5, 0.5); return [Math.cos(a), t, Math.sin(a), r.range(-0.25, 0.3)]; }), bed = [r.gauss() * 0.16, 1, r.gauss() * 0.16];
  return (x, y, z) => {
    let sum = 0, best = 9, second = 9; for (const c of cuts) { const q = x * c[0] + y * c[1] + z * c[2]; if (q > 0.12) { const d = c[3] / q; sum += Math.exp(-d / wear); if (d < best) { second = best; best = d; } else if (d < second) second = d; } }
    let R = Math.min(1.25, -Math.log(sum + 1e-9) * wear); const px = x * R, py = y * R, pz = z * R, edge = 1 - smoothstep(0, 0.16, second - best);
    R += 0.075 * fbm3(px * 1.7, py * 1.7, pz * 1.7, sd, 3) - edge * 0.055 * Math.max(0, noise3(px * 5, py * 5, pz * 5, sd + 4) + 0.35) + 0.018 * fbm3(px * 7, py * 7, pz * 7, sd + 9, 2);
    const b = (px * bed[0] + py * bed[1] + pz * bed[2]) * 7 + 0.8 * noise3(px * 1.4, py * 1.4, pz * 1.4, sd + 2), f = b - Math.floor(b); R += 0.028 * (smoothstep(0.0, 0.16, f) - f) * (1 - Math.abs(y));
    let cavity = 0; for (const s of splits) { const d = Math.abs(px * s[0] + py * s[1] + pz * s[2] - s[3] + 0.05 * noise3(px * 3, py * 3, pz * 3, sd + 7)), on = smoothstep(-0.1, 0.35, noise3(px * 1.3 + s[3] * 9, py * 1.3, pz * 1.3, sd + 5)); cavity = Math.max(cavity, (1 - smoothstep(0.008, 0.05, d)) * on * crack); }
    R -= cavity * 0.075; return [x * R * long, y * R * flat, z * R, edge * (1 - cavity), cavity];
  };
}
function addRock(k, seed, detail, opt, at = [0, 0, 0], scale = 1, yaw = 0) {
  const r = rng(seed), f = breaker(r, opt), P = icosphere(detail), m = k.mark(), c = Math.cos(yaw), s = Math.sin(yaw), tone = r.range(0.85, 1.1), sink = opt.sink ?? 0.3, tilt = r.gauss() * 0.12;
  for (let i = 0; i < P.length; i += 9) for (let j = 0; j < 9; j += 3) { const q = f(P[i + j], P[i + j + 1], P[i + j + 2]), y = q[1] + (opt.flat ?? 0.7) * (1 - 2 * sink) * 0.8 + q[0] * tilt; k.b.tint = [opt.moss ?? 0.62, tone, 1]; k.vert(at[0] + (q[0] * c + q[2] * s) * scale, at[1] + y * scale, at[2] + (q[2] * c - q[0] * s) * scale, 0, 1, 0, q[3], q[4]); }
  for (let i = m[0]; i < k.p.length / 3; i += 3) k.tri(i, i + 1, i + 2);
  k.smooth(m, detail > 3 ? 58 : 50);
}
/** Joins equal vertices and drops the attributes that only UV mapped props need. */
export function pack(k, keep = ['position', 'normal', 'uv', 'color']) {
  const g = k.build(), src = Object.fromEntries(keep.map(n => [n, g.attributes[n]])), idx = g.index.array, map = new Map(), out = [], order = [];
  for (const i of idx) { const key = keep.map(n => { const a = src[n], o = i * a.itemSize; let s = ''; for (let q = 0; q < a.itemSize; q++) s += (n === 'position' ? Math.round(a.array[o + q] * 1e4) : n === 'uv' ? Math.round(a.array[o + q] * 50) : Math.round(a.array[o + q] / 3)) + ','; return s; }).join(''); let v = map.get(key); if (v === undefined) { v = order.length; map.set(key, v); order.push(i); } out.push(v); }
  const h = new THREE.BufferGeometry(); for (const n of keep) { const a = src[n], b = new a.array.constructor(order.length * a.itemSize); order.forEach((i, q) => { for (let e = 0; e < a.itemSize; e++) b[q * a.itemSize + e] = a.array[i * a.itemSize + e]; }); h.setAttribute(n, new THREE.BufferAttribute(b, a.itemSize, a.normalized)); }
  h.setIndex(new THREE.BufferAttribute(new Uint16Array(out), 1)); return h;
}
const stone = lod => { const k = new Kit(1, lod); k.b = { ...k.b, layer: L.rock }; return k; };

/** Mesh builders, one per variant: (lod) -> geometry. Size at scale 1: rocks and boulders about 1.6 m wide, pebble groups 1 m. */
export const ROCKS = {
  rock: [{ seed: 11, flat: 0.62, planes: 11, long: 1.2 }, { seed: 23, flat: 0.8, planes: 10, long: 1.1, wear: 0.03 }, { seed: 37, flat: 0.5, planes: 14, long: 1.35, wear: 0.07 }, { seed: 58, flat: 0.68, planes: 8, long: 1.1, wear: 0.03, crack: 0.6 }],
  boulder: [{ seed: 71, flat: 0.86, planes: 15, long: 1.12, moss: 0.72, sink: 0.24 }, { seed: 86, flat: 0.72, planes: 12, long: 1.35, wear: 0.045, moss: 0.66, sink: 0.26 }, { seed: 95, flat: 1.0, planes: 10, long: 1.0, wear: 0.04, moss: 0.6, sink: 0.24 }],
};
export function rockGeometry(kind, i, lod) { const o = ROCKS[kind][i], k = stone(lod), big = kind === 'boulder'; addRock(k, o.seed, DETAIL[0][lod] + (big && lod === 0 ? 3 : 0), o, [0, 0, 0], 0.8, 0); if (big && lod < 2) { const r = rng(o.seed + 5); for (let j = 0; j < 4; j++) { const a = r() * 6.28, s = r.range(0.08, 0.2); addRock(k, o.seed + 20 + j, DETAIL[2][lod], { flat: 0.7, planes: 9, wear: 0.05, moss: 0.4 }, [Math.cos(a) * 0.92, -0.01, Math.sin(a) * 0.86], s, r() * 6); } } return pack(k); }
export function pebbleGeometry(i, lod) {
  const r = rng(300 + i * 7), k = stone(lod), n = [20, 13, 7][lod]; for (let j = 0; j < n; j++) { const a = r() * 6.28, d = 0.5 * r() ** 0.6, s = 0.028 + 0.085 * r() ** 2.6 + (j < 2 ? 0.045 : 0); addRock(k, 900 + i * 40 + j, lod === 0 ? (s > 0.07 ? 3 : 1) : lod === 1 ? 1 : 0, { flat: r.range(0.45, 0.8), planes: 9, wear: r.range(0.08, 0.2), crack: 0, sink: 0.36, moss: j % 3 ? 0.1 : 0.42, long: r.range(1, 1.5) }, [Math.cos(a) * d, 0, Math.sin(a) * d], s, r() * 6); }
  return pack(k);
}
