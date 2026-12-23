// Ground tiles: every layer is a pile of modelled things (leaves, needles, twigs, chips, stones, crumbs) on a displaced base,
// photographed from above. The camera sees a TILE wide square that wraps on all sides.
//   color  rgb albedo (sRGB), a height 0..1 inside the layer range     detail  rg normal xy (image right, up), b ambient occlusion, a gloss
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial, prepareForBake } from '../../core/bake.js';
import { Pass, rt } from '../../core/pass.js';
import { rng } from '../../core/rng.js';
import { LAYER_OF, LEAVES, PATTERN, TINTS } from './leaves.js';
import { blade, Builder, cedarSpray, chip, leafSheet, placeShape, stoneShape, tube, twigPath } from './shapes.js';

export const TILE = 1.28;
export const GROUND = { dirt: 0, litter: 1, oldLitter: 2, needles: 3, humus: 4, moss: 5, gravel: 6, grass: 7, stony: 8, asphalt: 9 };
const HALF = TILE / 2, CELLS = 160, K = (TILE / 1.6) ** 2; // recipes count things per 1.6 m square

/** A tile under construction. Keeps the current surface height so new things rest on what is already there. */
class Pile {
  constructor(seed) { this.R = rng(seed); this.leaves = new Builder(60000, 90000); this.solid = new Builder(90000, 160000); this.h = new Float32Array(CELLS * CELLS); }
  cell(x, z) { const m = CELLS; const i = ((Math.floor((x / TILE + 0.5) * m) % m) + m) % m, j = ((Math.floor((z / TILE + 0.5) * m) % m) + m) % m; return j * m + i; }
  at(x, z) { return this.h[this.cell(x, z)]; }
  spot() { return [(this.R() - 0.5) * TILE, (this.R() - 0.5) * TILE]; }
  /** Raises the stored surface inside an ellipse to the plane y + gx dx + gz dz. */
  raise(x, z, yaw, a, b, y, gx, gz) {
    const c = Math.cos(yaw), s = Math.sin(yaw), st = TILE / CELLS, r = Math.max(a, b);
    for (let dz = -r; dz <= r; dz += st) for (let dx = -r; dx <= r; dx += st) {
      const u = (dx * c - dz * s) / a, v = (dx * s + dz * c) / b; if (u * u + v * v > 1) continue;
      const k = this.cell(x + dx, z + dz), t = y + gx * dx + gz * dz; if (t > this.h[k]) this.h[k] = t;
    }
  }
  /** Copies whatever `make` adds across the tile borders it touches. */
  wrap(B, x, z, r, make) {
    const v0 = B.v, t0 = B.t; make(); const v1 = B.v, t1 = B.t;
    const ox = x + r > HALF ? -TILE : x - r < -HALF ? TILE : 0, oz = z + r > HALF ? -TILE : z - r < -HALF ? TILE : 0;
    if (ox) B.repeat(v0, t0, v1, t1, ox, 0); if (oz) B.repeat(v0, t0, v1, t1, 0, oz); if (ox && oz) B.repeat(v0, t0, v1, t1, ox, oz);
  }
  leaf(id, tint, { scale = 1, curl = 1, settle = 0.75, lift = 0, dim = 0.5, detail = 1 } = {}) {
    const R = this.R, l = LAYER_OF[id], size = LEAVES[l].size * scale * R.range(0.85, 1.6), [x, z] = this.spot(), yaw = R() * 6.283, r = size * 0.36, c = Math.cos(yaw), s = Math.sin(yaw);
    const p0 = this.at(x, z), a = this.at(x + s * r, z + c * r), b = this.at(x - s * r, z - c * r), d = this.at(x + c * r * 0.6, z - s * r * 0.6), e = this.at(x - c * r * 0.6, z + s * r * 0.6);
    const along = (a - b) / (2 * r) * settle + R.gauss() * 0.07, across = (d - e) / (1.2 * r) * settle + R.gauss() * 0.09, gx = s * along + c * across, gz = c * along - s * across;
    const mean = (p0 * 2 + a + b + d + e) / 6, top = Math.max(p0, a, b, d, e), y = mean + (top - mean) * 0.6 + 0.0015 + lift, spray = LEAVES[l].spray;
    const bend = R.gauss() * 0.75 * curl, half = LEAVES[l].half, roll = (R() < 0.72 ? 1 : -0.7) * Math.min(1.7, Math.abs(R.gauss()) * 0.42 * curl) / half, shade = 0.58 + 0.74 * R(), hue = R.range(-0.09, 0.09);
    const col = [tint[0] * shade * (1 + hue), tint[1] * shade, tint[2] * shade * (1 - hue), dim], sag = 1 - Math.cos(bend * 0.5);
    this.wrap(this.leaves, x, z, size * 0.75, () => leafSheet(this.leaves, { x: x - s * size * 0.08, y: y + sag * size * 0.1, z: z - c * size * 0.08, yaw, lx: -gx, lz: -gz, size, layer: l, curl: bend, half, roll: spray ? roll * 0.3 : roll, twist: R.gauss() * 0.35 * curl, wave: R() * 0.22 * curl, fold: spray ? 0 : Math.sign(roll) * R() * 0.6, crumple: spray ? 0 : 0.035 + 0.05 * R(), phase: R() * 6.283, tint: col, nu: detail ? 6 : 4, nv: detail ? 10 : 5 }));
    this.raise(x, z, yaw, size * 0.19, size * 0.36, y + 0.0022, gx, gz);
  }
  twig({ length, r, color, lift = 0, sides = 5, sink = 0.2, bend = 0.6, kind = 0.5, fork = 0.35 }) {
    const R = this.R, [x, z] = this.spot(), pts = twigPath(R, { x, z, yaw: R() * 6.283, length, r0: r, steps: Math.max(4, Math.round(length / 0.03)), bend });
    for (const p of pts) p[1] = this.at(p[0], p[2]);
    for (let k = 0; k < 2; k++) for (let i = 1; i < pts.length - 1; i++) pts[i][1] = Math.max(pts[i][1], (pts[i - 1][1] + pts[i + 1][1]) / 2);
    for (const p of pts) p[1] += p[3] * (1 - sink * 2) + lift;
    const t = R.range(0.75, 1.25), col = [color[0] * t, color[1] * t, color[2] * t, kind];
    this.wrap(this.solid, x, z, length, () => {
      tube(this.solid, pts, sides, col, { seed: R.int(1, 9999), ridge: 0.3 });
      if (length > 0.09 && R() < fork) { const i = R.int(1, pts.length - 3), p = pts[i], q = pts[i + 1], yaw = Math.atan2(q[0] - p[0], q[2] - p[2]) + R.sign() * R.range(0.5, 0.9); tube(this.solid, twigPath(R, { x: p[0], y: p[1], z: p[2], yaw, length: length * R.range(0.2, 0.45), r0: p[3] * 0.65, steps: 4, bend }), Math.max(3, sides - 1), col, { seed: 3, ridge: 0.3 }); }
    });
    for (const p of pts) this.raise(p[0], p[2], 0, 0.012, 0.012, p[1] + p[3], 0, 0);
  }
  stone(shape, size, color, { sink = 0.5, flat = 0.7, squash = 0.25, raise = true } = {}) {
    const R = this.R, [x, z] = this.spot(), sx = size * R.range(0.75, 1.25), sz = size * R.range(0.75, 1.25), sy = size * flat * R.range(1 - squash, 1 + squash), y = this.at(x, z) + sy * (1 - 2 * sink), t = R.range(0.68, 1.3), h = R.range(-0.08, 0.08);
    this.wrap(this.solid, x, z, size * 1.4, () => placeShape(this.solid, shape, x, y, z, sx, sy, sz, R() * 6.283, R.gauss() * 0.16, R.gauss() * 0.16, [color[0] * t * (1 + h), color[1] * t, color[2] * t * (1 - h), 0]));
    if (raise) this.raise(x, z, 0, sx * 0.8, sz * 0.8, y + sy * 0.6, 0, 0);
  }
  chip(length, width, color, kind = 0.75) {
    const R = this.R, [x, z] = this.spot(), t = R.range(0.7, 1.25);
    this.wrap(this.solid, x, z, length, () => chip(this.solid, R, { x, y: this.at(x, z) + 0.001, z, yaw: R() * 6.283, lx: R.gauss() * 0.12, lz: R.gauss() * 0.12, length, width, thick: 0.0012 + width * 0.12, cup: R.range(-0.3, 1), color: [color[0] * t, color[1] * t, color[2] * t, kind] }));
    this.raise(x, z, 0, width * 0.6, width * 0.6, this.at(x, z) + 0.003, 0, 0);
  }
  needle(length, color, w = 0.0008, lift = 0.05) {
    const R = this.R, [x, z] = this.spot(), a = R() * 6.283, y = this.at(x, z) + 0.0012, dx = Math.sin(a) * length, dz = Math.cos(a) * length, t = R.range(0.65, 1.3), c = [color[0] * t, color[1] * t, color[2] * t, 0.25];
    this.wrap(this.solid, x, z, length, () => blade(this.solid, x, y, z, dx, R() * length * lift, dz, dz / length * w, 0, -dx / length * w, c, c));
  }
  spray(length, color) {
    const R = this.R, [x, z] = this.spot(), t = R.range(0.65, 1.3);
    this.wrap(this.solid, x, z, length, () => cedarSpray(this.solid, R, { x, y: this.at(x, z) + 0.004, z, yaw: R() * 6.283, length, color: [color[0] * t, color[1] * t, color[2] * t], gap: 0.0019, needle: 0.0135, thick: 1.7, flat: 0.8 }));
    this.raise(x, z, 0, 0.02, 0.02, this.at(x, z) + 0.004, 0, 0);
  }
}

const pickBy = (R, table) => { let s = 0; for (const t of table) s += t[1]; let k = R() * s; for (const t of table) if ((k -= t[1]) <= 0) return t[0]; return table[0][0]; };
const FRESH = [['konara', 7], ['buna', 1.2], ['momiji', 2.6], ['sakura', 3.4], ['kuri', 6], ['hoo', 0.4], ['katsura', 0.25], ['konaraOld', 6], ['bunaOld', 1.2], ['momijiOld', 1.8], ['sakuraOld', 2.8], ['piece', 0.8], ['lace', 0.12]];
const OLD = [['konaraOld', 4], ['bunaOld', 2], ['sakuraOld', 3], ['momijiOld', 1.4], ['piece', 3.5], ['lace', 0.25], ['kuri', 3.5]];
const WARM = [[TINTS.tan, 4.6], [TINTS.orange, 2.2], [TINTS.rust, 4.6], [TINTS.brown, 5], [TINTS.pale, 1.0], [TINTS.ochre, 0.5], [TINTS.grey, 0.7], [TINTS.dark, 1.8]];
const DULL = [[TINTS.brown, 4.5], [TINTS.dark, 4.5], [TINTS.grey, 1.2], [TINTS.black, 1.4], [TINTS.rust, 2.6], [TINTS.tan, 1.2]];
const BARK = [0.108, 0.084, 0.065], STRAW = [0.36, 0.275, 0.185], WOOD = [0.32, 0.225, 0.150], CEDAR = [0.168, 0.116, 0.084], STONE = [0.215, 0.198, 0.176];

let stones; // shared unit shapes: [tiny, small, medium]
const shapes = () => (stones ??= { tiny: [0, 1, 2, 3].map(i => stoneShape(20 + i, 0, 0.4)), small: [0, 1, 2, 3, 4, 5, 6, 7].map(i => stoneShape(40 + i, 1, 0.1)), round: [0, 1, 2, 3, 4].map(i => stoneShape(60 + i, 2, 0.75)), rough: [0, 1, 2, 3, 4, 5, 6, 7].map(i => stoneShape(80 + i, 2, 0.04)) });

// base: low relief, crumbs, grain in metres; colours of the soil; range: height span in metres that the 0..1 channel covers
const RECIPES = [
  { name: 'dirt', grade: [1.0, 0.34, 0.86], range: [-0.012, 0.024], base: { low: 0.0055, crumb: 0.0034, grain: 0.0010, a: [0.215, 0.172, 0.131], b: [0.140, 0.109, 0.082], sand: 0.4, loose: 1 }, fill(p, R, S) {
    const earth = [[[0.200, 0.162, 0.125], 5], [[0.150, 0.120, 0.093], 4], [[0.235, 0.200, 0.160], 2], [[0.115, 0.094, 0.076], 2]];
    for (let i = 0; i < 4200 * K; i++) p.stone(R.pick(S.tiny), 0.0012 + 0.0042 * R() ** 2, pickBy(R, earth), { sink: 0.45, raise: false });
    for (let i = 0; i < 760 * K; i++) p.stone(R.pick(S.small), 0.0030 + 0.0115 * R() ** 2.6, pickBy(R, [...earth, [STONE, 4]]), { sink: R.range(0.25, 0.6) });
    for (let i = 0; i < 26 * K; i++) p.stone(R.pick(S.rough), R.range(0.010, 0.023), R() < 0.5 ? STONE : [0.205, 0.172, 0.138], { sink: R.range(0.35, 0.6) });
    for (let i = 0; i < 260 * K; i++) p.needle(R.range(0.008, 0.026), [0.155, 0.098, 0.060], 0.0007);
    for (let i = 0; i < 40 * K; i++) p.chip(R.range(0.01, 0.03), R.range(0.002, 0.005), R() < 0.35 ? WOOD : BARK);
    for (let i = 0; i < 60 * K; i++) p.leaf('piece', pickBy(R, R() < 0.4 ? WARM : DULL), { scale: R.range(0.22, 0.5), curl: 0.5 });
  } },
  { name: 'litter', grade: [1.16, 0.36, 0.66], range: [-0.012, 0.098], base: { low: 0.012, crumb: 0.004, grain: 0.001, a: [0.040, 0.029, 0.022], b: [0.020, 0.015, 0.012], sand: 0 }, fill(p, R) {
    for (let i = 0; i < 1100 * K; i++) p.leaf(pickBy(R, OLD), pickBy(R, DULL), { curl: 0.6, scale: 1.1, detail: 0, dim: 0.3 });
    for (let i = 0; i < 260 * K; i++) p.leaf('piece', pickBy(R, DULL), { curl: 1, scale: R.range(0.4, 0.8), detail: 0 });
    for (let i = 0; i < 26 * K; i++) p.twig({ length: R.range(0.06, 0.24), r: R.range(0.0014, 0.0032), color: BARK });
    for (let i = 0; i < 560 * K; i++) p.leaf(pickBy(R, FRESH), pickBy(R, R() < 0.3 ? DULL : WARM), { curl: 1.6, scale: 1.12 });
    for (let i = 0; i < 26 * K; i++) p.twig({ length: R.range(0.07, 0.3), r: R.range(0.0012, 0.0034), color: R() < 0.3 ? WOOD : BARK });
    for (let i = 0; i < 280 * K; i++) p.leaf(pickBy(R, FRESH), pickBy(R, WARM), { curl: 2.5, scale: 1.25, lift: 0.004 });
    for (let i = 0; i < 180 * K; i++) p.needle(R.range(0.03, 0.13), R() < 0.4 ? STRAW : WOOD, R.range(0.0009, 0.0016), 0.16);
    for (let i = 0; i < 30 * K; i++) p.twig({ length: R.range(0.1, 0.34), r: R.range(0.0014, 0.0032), color: R() < 0.4 ? WOOD : BARK });
  } },
  { name: 'oldLitter', grade: [1.10, 0.34, 0.64], range: [-0.012, 0.062], base: { low: 0.010, crumb: 0.0055, grain: 0.0016, a: [0.050, 0.037, 0.028], b: [0.024, 0.018, 0.014], sand: 0 }, fill(p, R) {
    for (let i = 0; i < 1700 * K; i++) p.leaf(pickBy(R, OLD), pickBy(R, DULL), { curl: 0.55, scale: 0.8, detail: 0, dim: 0.3 });
    for (let i = 0; i < 90 * K; i++) p.spray(R.range(0.05, 0.14), CEDAR);
    for (let i = 0; i < 90 * K; i++) p.twig({ length: R.range(0.05, 0.26), r: R.range(0.0010, 0.0036), color: R() < 0.35 ? [0.2, 0.155, 0.115] : BARK, sides: 4 });
    for (let i = 0; i < 700 * K; i++) p.leaf(R() < 0.4 ? 'piece' : pickBy(R, OLD), pickBy(R, R() < 0.4 ? WARM : DULL), { curl: 1.3, scale: 0.85 });
    for (let i = 0; i < 230 * K; i++) p.chip(R.range(0.012, 0.055), R.range(0.003, 0.011), R() < 0.45 ? WOOD : BARK);
    for (let i = 0; i < 1100 * K; i++) p.needle(R.range(0.012, 0.075), R() < 0.2 ? STRAW : [0.21, 0.135, 0.085], 0.0008, 0.12);
  } },
  { name: 'needles', grade: [1.02, 0.36, 0.82], range: [-0.012, 0.045], base: { low: 0.011, crumb: 0.004, grain: 0.0014, a: [0.062, 0.042, 0.030], b: [0.030, 0.021, 0.016], sand: 0 }, fill(p, R) {
    for (let i = 0; i < 9000 * K; i++) p.needle(R.range(0.008, 0.02), CEDAR, 0.0011, 0.2);
    for (let i = 0; i < 1000 * K; i++) p.spray(R.range(0.05, 0.16), [CEDAR[0] * 0.6, CEDAR[1] * 0.64, CEDAR[2] * 0.7]);
    for (let i = 0; i < 80 * K; i++) p.twig({ length: R.range(0.06, 0.32), r: R.range(0.0012, 0.0042), color: BARK });
    for (let i = 0; i < 120 * K; i++) p.chip(R.range(0.015, 0.075), R.range(0.004, 0.012), R() < 0.4 ? [0.24, 0.135, 0.085] : BARK);
    for (let i = 0; i < 520 * K; i++) p.spray(R.range(0.06, 0.19), R() < 0.25 ? [0.27, 0.21, 0.155] : CEDAR);
    for (let i = 0; i < 110 * K; i++) p.leaf(R.pick(['sugiA', 'sugiB', 'sugiC']), [0.25, 0.170, 0.120], { curl: 0.5 });
    for (let i = 0; i < 46 * K; i++) p.leaf(pickBy(R, OLD), pickBy(R, WARM), { curl: 0.9 });
  } },
  { name: 'humus', grade: [1.18, 0.12, 0.80], range: [-0.016, 0.034], base: { low: 0.013, crumb: 0.0085, grain: 0.0022, a: [0.066, 0.049, 0.037], b: [0.030, 0.022, 0.017], sand: 0.1 }, fill(p, R, S) {
    for (let i = 0; i < 2600 * K; i++) p.stone(R.pick(S.tiny), 0.0018 + 0.0062 * R() ** 2, R() < 0.86 ? [0.050, 0.034, 0.024] : [0.13, 0.10, 0.075], { sink: 0.4, raise: false });
    for (let i = 0; i < 900 * K; i++) p.needle(R.range(0.01, 0.05), R() < 0.5 ? [0.15, 0.085, 0.045] : [0.09, 0.06, 0.04]);
    for (let i = 0; i < 60 * K; i++) p.twig({ length: R.range(0.05, 0.22), r: R.range(0.0008, 0.0026), color: R() < 0.4 ? [0.17, 0.125, 0.09] : BARK, sides: 4, sink: 0.6 });
    for (let i = 0; i < 90 * K; i++) p.leaf(R() < 0.7 ? 'piece' : pickBy(R, OLD), pickBy(R, DULL), { curl: 0.5, scale: 0.8 });
    for (let i = 0; i < 70 * K; i++) p.stone(R.pick(S.small), R.range(0.004, 0.013), STONE, { sink: 0.7 });
  } },
  { name: 'moss', range: [-0.03, 0.045], base: { low: 0.030, crumb: 0.004, grain: 0.002, a: [0.040, 0.044, 0.016], b: [0.022, 0.024, 0.011], sand: 0, cushion: 1 }, fill(p, R) {
    const greens = [[0.150, 0.165, 0.050], [0.118, 0.138, 0.042], [0.195, 0.195, 0.068], [0.100, 0.115, 0.038]];
    for (let i = 0; i < 26000 * K; i++) { // little stars of a moss shoot seen from above
      const [x, z] = p.spot(), y = p.at(x, z) + R() * 0.003, g = R.pick(greens), t = R.range(0.6, 1.35), a0 = R() * 6.283, r = R.range(0.0028, 0.0062), dark = [g[0] * t * 0.55, g[1] * t * 0.55, g[2] * t * 0.55, 0.9], tip = [g[0] * t, g[1] * t, g[2] * t, 0.9];
      p.wrap(p.solid, x, z, r, () => { for (let k = 0; k < 5; k++) { const a = a0 + k * 1.257, dx = Math.sin(a) * r, dz = Math.cos(a) * r; blade(p.solid, x, y, z, dx, r * R.range(-0.2, 0.75), dz, dz * 0.24, 0, -dx * 0.24, dark, tip); } });
    }
    for (let i = 0; i < 500 * K; i++) p.needle(R.range(0.01, 0.03), CEDAR);
    for (let i = 0; i < 26 * K; i++) p.leaf(pickBy(R, FRESH), pickBy(R, WARM), { curl: 0.8, scale: 0.8 });
    for (let i = 0; i < 16 * K; i++) p.twig({ length: R.range(0.05, 0.2), r: 0.0018, color: BARK, sides: 4 });
  } },
  { name: 'gravel', grade: [1.0, 0.10, 0.85], range: [-0.014, 0.04], base: { low: 0.004, crumb: 0.003, grain: 0.0012, a: [0.128, 0.105, 0.082], b: [0.070, 0.056, 0.044], sand: 0.6 }, fill(p, R, S) {
    const tone = () => pickBy(R, [[[0.205, 0.180, 0.150], 4], [[0.155, 0.136, 0.115], 4], [[0.250, 0.208, 0.160], 2], [[0.110, 0.099, 0.088], 1.5], [[0.190, 0.142, 0.105], 1.4]]);
    for (let i = 0; i < 3600 * K; i++) p.stone(R.pick(S.tiny), R.range(0.0018, 0.005), tone(), { sink: 0.45, raise: false });
    for (let i = 0; i < 1500 * K; i++) p.stone(R.pick(S.small), 0.004 + 0.013 * R() ** 2.4, tone(), { sink: R.range(0.25, 0.6) });
    for (let i = 0; i < 90 * K; i++) p.stone(R.pick(S.rough), R.range(0.013, 0.026), tone(), { sink: R.range(0.35, 0.6) });
    for (let i = 0; i < 300 * K; i++) p.needle(R.range(0.01, 0.03), [0.18, 0.11, 0.06]);
    for (let i = 0; i < 34 * K; i++) p.leaf(pickBy(R, OLD), pickBy(R, WARM), { curl: 0.7, scale: 0.8 });
  } },
  { name: 'grass', grade: [1.18, 0.20, 0.88], range: [-0.012, 0.055], base: { low: 0.014, crumb: 0.006, grain: 0.0016, a: [0.062, 0.050, 0.030], b: [0.034, 0.028, 0.017], sand: 0.1 }, fill(p, R) {
    const lay = (n, len, w, c, rise) => { for (let i = 0; i < n * K; i++) { const [x, z] = p.spot(), a = R() * 6.283, l = R.range(len[0], len[1]), dx = Math.sin(a) * l, dz = Math.cos(a) * l, t = R.range(0.65, 1.35), g = R.pick(c), c0 = [g[0] * t * 0.6, g[1] * t * 0.6, g[2] * t * 0.6, 0.9], c1 = [g[0] * t, g[1] * t, g[2] * t, 0.9]; p.wrap(p.solid, x, z, l, () => blade(p.solid, x, p.at(x, z) + 0.001, z, dx, l * rise * R(), dz, dz / l * w, w * 0.3, -dx / l * w, c0, c1)); } };
    lay(4200, [0.02, 0.09], 0.0011, [[0.27, 0.21, 0.115], [0.20, 0.155, 0.085], [0.145, 0.12, 0.06]], 0.12);
    for (let i = 0; i < 60 * K; i++) p.leaf(pickBy(R, FRESH), pickBy(R, WARM), { curl: 0.8, scale: 0.8 });
    lay(9000, [0.018, 0.075], 0.0013, [[0.126, 0.166, 0.052], [0.166, 0.188, 0.068], [0.090, 0.128, 0.040], [0.212, 0.210, 0.092]], 0.6);
  } },
  { name: 'stony', grade: [1.0, 0.10, 0.62], range: [-0.03, 0.085], base: { low: 0.02, crumb: 0.008, grain: 0.002, a: [0.072, 0.054, 0.039], b: [0.036, 0.026, 0.019], sand: 0.25 }, fill(p, R, S) {
    const tone = () => pickBy(R, [[[0.172, 0.153, 0.130], 4], [[0.122, 0.112, 0.100], 3], [[0.210, 0.175, 0.138], 2.4], [[0.104, 0.100, 0.076], 1.2]]);
    for (let i = 0; i < 1500 * K; i++) p.stone(R.pick(S.small), 0.004 + 0.012 * R() ** 2, tone(), { sink: 0.45 });
    for (let i = 0; i < 120 * K; i++) p.stone(R.pick(S.rough), 0.018 + 0.090 * R() ** 2.6, tone(), { sink: R.range(0.3, 0.52), flat: 0.72, squash: 0.35 });
    for (let i = 0; i < 700 * K; i++) p.stone(R.pick(S.small), R.range(0.005, 0.02), tone(), { sink: 0.3 });
    for (let i = 0; i < 130 * K; i++) p.leaf(pickBy(R, OLD), pickBy(R, R() < 0.5 ? WARM : DULL), { curl: 0.8, scale: 0.85 });
    for (let i = 0; i < 600 * K; i++) p.needle(R.range(0.012, 0.05), [0.17, 0.10, 0.055]);
  } },
  { name: 'asphalt', range: [-0.012, 0.012], base: { low: 0.0018, crumb: 0.0012, grain: 0.0010, a: [0.052, 0.050, 0.048], b: [0.034, 0.033, 0.032], sand: 0.2, crack: 1 }, fill(p, R, S) {
    const tone = () => pickBy(R, [[[0.115, 0.11, 0.104], 4], [[0.085, 0.083, 0.08], 4], [[0.17, 0.16, 0.145], 1.4], [[0.12, 0.098, 0.082], 1]]);
    for (let i = 0; i < 9000 * K; i++) p.stone(R.pick(S.tiny), R.range(0.0022, 0.0055), tone(), { sink: R.range(0.72, 0.9), flat: 0.8, raise: false });
    for (let i = 0; i < 120 * K; i++) p.needle(R.range(0.01, 0.03), [0.17, 0.10, 0.055]);
  } },
];
/** Metres covered by the height channel of each layer. */
export const LAYER_DEPTH = RECIPES.map(r => r.range[1] - r.range[0]);

// Periodic noise, so the base wraps with the tile.
const PNOISE = /* glsl */`
uniform vec4 uAmp; uniform vec4 uMix; uniform vec3 uColA,uColB; uniform vec2 uRange;
float ph(vec2 i,float per){ return hash12(mod(i,per)+per*.37); }
float pn(vec2 p,float per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(ph(i,per),ph(i+vec2(1,0),per),f.x),mix(ph(i+vec2(0,1),per),ph(i+vec2(1,1),per),f.x),f.y); }
float pf(vec2 p,float c,int oct){ float s=0.,a=.5; for(int i=0;i<oct;i++){ s+=a*pn(p*c+float(i)*vec2(0.),c); c*=2.; a*=.5; } return s; }
vec3 pv(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=i+vec2(x,y); vec2 o=vec2(x,y)+hash22(mod(g,per)+per*.71)-f; float d=dot(o,o); if(d<a){ b=a; a=d; id=ph(g+3.,per); } else b=min(b,d); } return vec3(sqrt(a),sqrt(b),id); }
float lowH(vec2 p){ float s=(pf(p,3.,4)-.47)*2.*uAmp.x; if(uMix.y>.5){ vec3 c=pv(p*13.+(pf(p,6.,3)-.5)*1.2,13.); s=uAmp.x*(.75*sqrt(max(0.,1.-c.x*c.x*1.5))-.35+(c.z-.5)*.35); } return s; }
`;
const SOIL = /* glsl */`
float cracks(vec2 p){ vec2 w=p+(vec2(pf(p,9.,4),pf(p+.37,9.,4))-.5)*.09; vec3 a=pv(w*4.,4.); vec3 b=pv(w*11.+3.,11.); return max(1.-smoothstep(.0,.028,a.y-a.x),(1.-smoothstep(.0,.03,b.y-b.x))*step(.62,pf(p,3.,2)*1.35)); }
void bake(inout Bake b){
  vec2 p=vPos.xz/${TILE.toFixed(2)}+.5; float lo=vPos.y;
  vec3 c1=pv(p*64.,64.),c2=pv(p*170.,170.); float gr=pn(p*520.,520.), clod=pf(p,24.,4), crumb=mix(1.,smoothstep(.40,.62,pf(p+.61,5.,4)),uMix.w); // trodden plates between loose crumbs
  float cr=max(0.,1.-c1.x*1.25)*step(.35,c1.z)*smoothstep(.35,.62,clod)+.55*max(0.,1.-c2.x*1.2)*step(.3,c2.z);
  cr*=mix(.15,1.,crumb); float h=lo+uAmp.y*(cr*.8+(clod-.5)*1.2*mix(.55,1.,crumb))+uAmp.z*(gr-.5+(1.-c2.x)*.6)*mix(.4,1.,crumb);
  float ck=uMix.z>.5?cracks(p):0.; h-=ck*.007;
  vec2 g=vec2(dFdx(h)/dFdx(vPos.x),dFdy(h)/dFdy(vPos.z));
  vec3 c=mix(uColB,uColA,saturate(.15+cr*.5+(clod-.45)*1.6+(h-lo)*40.));
  float s=pn(p*690.+11.,690.),s2=pn(p*345.+5.,345.); c*=mix(1.,.72+.75*s*s2*1.6,uMix.x); c=mix(c,vec3(.27,.225,.175)*(.5+s2),uMix.x*step(.84,s)*step(.55,s2)*.6*crumb); c*=mix(1.,mix(.86,1.08,crumb),uMix.w);
  c*=.8+.42*pf(p+.21,5.,4); c=mix(c,vec3(.012),ck*.85);
  b.albedo=c; b.normal=normalize(vec3(-g.x,1.,-g.y)); b.extraB=saturate((h-uRange.x)/(uRange.y-uRange.x)); b.ao=mix(.12,.05,uMix.x);
}`;
const LEAF = /* glsl */`
uniform sampler2DArray tLeafC,tLeafN;
void bake(inout Bake b){
  float layer=floor(vUv.x); vec2 q=vec2(fract(vUv.x),vUv.y); vec4 t=texture(tLeafC,vec3(q,layer)); vec4 m=texture(tLeafN,vec3(q,layer)); b.alpha=t.a;
  vec3 N=normalize(vNrm); vec3 dx=dFdx(vPos),dy=dFdy(vPos); vec2 ux=dFdx(vUv),uy=dFdy(vUv); vec3 T=normalize(dx*uy.y-dy*ux.y),Bn=normalize(dy*ux.x-dx*uy.x); if(dot(cross(T,Bn),N)<0.) T=-T; T*=sign(ux.x*uy.y-uy.x*ux.y); Bn*=sign(ux.x*uy.y-uy.x*ux.y);
  if(N.y<0.) N=-N; vec2 n=m.xy*2.-1.; b.normal=normalize(N+T*n.x*.9+Bn*n.y*.9); b.albedo=t.rgb*vColor.rgb/${PATTERN}; b.ao=.42*vColor.a+.1;
}`;
const SOLID = /* glsl */`
void bake(inout Bake b){
  vec3 c=vColor.rgb; vec3 q=vPos*900.; float n=vnoise3(q),m=vnoise3(q*.31),k=vColor.a;
  if(k<.1){ c*=.62+.5*n+.3*m; c=mix(c,c*vec3(1.35,1.22,1.05),step(.78,n)*.5); b.ao=.22; }                                  // stone
  else if(k>.4&&k<.8){ float g=vnoise(vec2(vUv.x*9.+vUv.y*7.,vUv.y*70.)); c*=.55+.75*g+.25*m; c=mix(c,vec3(.19,.20,.155),smoothstep(.70,.85,m)*.4); b.ao=.14; } // bark and wood
  else b.ao=k>.8?.28:.2;
  b.albedo=c;
}`;

// Occlusion from the height channel, several radii, wraps with the tile. Packs everything into two arrays.
const PACK = /* glsl */`
uniform sampler2DArray tC,tN; uniform float uDepth,uKind; uniform vec3 uGrade;
void main(){
  vec3 p=vec3(uv,0.); vec4 c=texture(tC,p),n=texture(tN,p);
  // Grade before the mip maps are made, so near and far keep the same mean: gain, contrast around the mean, saturation.
  if(uKind<.5){ float l=dot(c.rgb,vec3(.2126,.7152,.0722)); vec3 g=mix(l*vec3(1.05,.99,.95),c.rgb,uGrade.z)*uGrade.x*pow(max(l,1e-3)/.10,uGrade.y); o=vec4(g/(1.+max(g-.12,0.)*1.5),n.b); return; } // bleached leaves stay below paper white
  // Share of the sky dome above the bent surface that is open, slice by slice (both horizons of a slice in closed form).
  float h0=n.b*uDepth, sum=0.; vec2 m=n.xy*2.-1.; float up=sqrt(max(0.,1.-dot(m,m))); const int D=9;
  for(int i=0;i<D;i++){ float a=(float(i)+.5)/float(D)*PI; vec2 d=vec2(cos(a),sin(a)), hz=vec2(-.6);
    for(int k=0;k<10;k++){ float r=.0022*pow(1.5,float(k)), lod=max(0.,float(k)*.5-.7), f=1.-float(k)/15.;
      vec2 s=vec2(textureLod(tN,vec3(uv+d*r/${TILE.toFixed(2)},0.),lod).b,textureLod(tN,vec3(uv-d*r/${TILE.toFixed(2)},0.),lod).b)*uDepth-h0; hz=max(hz,s/r*f); }
    float g=atan(dot(m,d),up), len=length(vec2(dot(m,d),up)); vec2 t=vec2(PI*.5)-atan(hz); t=vec2(g+min(t.x-g,PI*.5),g+max(-t.y-g,-PI*.5));
    vec2 arc=.25*(-cos(2.*t-g)+cos(g)+2.*t*sin(g)); sum+=len*(arc.x+arc.y); }
  o=vec4(n.xy,pow(saturate(sum/float(D)*1.04),1.5),n.a);
}`;

/** Bakes the ground layers one by one; yields the share that is done, returns { color, detail, names, dispose() }. leaves: atlas from bakeLeaves. */
export function* tileSteps(renderer, leaves, size = 1024) {
  const solid = bakeMaterial(SOLID), leaf = bakeMaterial(LEAF, { uniforms: { tLeafC: { value: leaves.color }, tLeafN: { value: leaves.normal } } }), S = shapes(), n = RECIPES.length, val = (...a) => ({ value: a.length > 3 ? new THREE.Vector4(...a) : new THREE.Vector3(...a) });
  const plane = prepareForBake(new THREE.PlaneGeometry(TILE, TILE, 220, 220).rotateX(-Math.PI / 2));
  // The relief of the base is made on the GPU; read it back coarsely, so the things in the pile rest on it.
  const probe = rt(CELLS, CELLS, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), buf = new Float32Array(CELLS * CELLS * 4), relief = new Pass('groundRelief', `${PNOISE} void main(){ o=vec4(lowH(uv)); }`, {});
  const target = srgb => { const t = new THREE.WebGLArrayRenderTarget(size, size, n, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }), x = t.texture; x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = srgb ? 4 : 2; return t; };
  const color = target(true), detail = target(false), pack = new Pass('groundPack', PACK, { tC: { value: null }, tN: { value: null }, uDepth: { value: 1 }, uKind: { value: 0 }, uGrade: { value: new THREE.Vector3() } });
  for (let i = 0; i < n; i++) {
    const r = RECIPES[i], p = new Pile(500 + i * 13), b = r.base;
    const uniforms = { uAmp: val(b.low, b.crumb, b.grain, 0), uMix: val(b.sand, b.cushion || 0, b.crack || 0, b.loose || 0), uColA: val(...b.a), uColB: val(...b.b), uRange: { value: new THREE.Vector2(...r.range) } };
    const soil = bakeMaterial(SOIL, { uniformsGLSL: PNOISE, vertex: `void displace(inout vec3 p,inout vec3 n){ p.y=lowH(p.xz/${TILE.toFixed(2)}+.5); }`, uniforms });
    Object.assign(relief.u, uniforms); relief.render(renderer, probe); renderer.readRenderTargetPixels(probe, 0, 0, CELLS, CELLS, buf); for (let k = 0; k < p.h.length; k++) p.h[k] = buf[k * 4];
    r.fill(p, p.R, S);
    const object = new THREE.Group(), gs = p.solid.geometry(), gl = p.leaves.geometry(); object.add(new THREE.Mesh(plane, soil), new THREE.Mesh(gs, solid), new THREE.Mesh(gl, leaf)); object.children.forEach(m => { m.frustumCulled = false; });
    const raw = bakeArray(renderer, { width: size, height: size, layers: 1, ss: 2, bleed: 0, wrap: true, layer: () => ({ object, camera: bakeCamera(TILE, TILE, { down: true, near: r.range[0], far: r.range[1] }) }) });
    pack.u.tC.value = raw.color; pack.u.tN.value = raw.normal; pack.u.uDepth.value = LAYER_DEPTH[i]; pack.u.uGrade.value.set(...(r.grade || [1, 0, 1]));
    [color, detail].forEach((t, k) => { t.texture.generateMipmaps = i === n - 1; pack.u.uKind.value = k; pack.render(renderer, t, i); }); renderer.setRenderTarget(null);
    gs.dispose(); gl.dispose(); soil.dispose(); yield (i + 1) / n;
  }
  [solid, leaf, plane, pack.material, relief.material, probe].forEach(t => t.dispose());
  return { color: color.texture, detail: detail.texture, names: RECIPES.map(r => r.name), dispose() { color.dispose(); detail.dispose(); } }; // array textures are only freed through their target
}
