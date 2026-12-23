// Gates, stone lanterns, stone figures, stairway and the old shrine. Front is +z, origin on the ground.
import { shade } from './kit.js';
import { L, PART } from './layers.js';
import { footStones, leafTint } from './signs.js';

const RED = { layer: L.lacquer, tint: [0.58, 0.68, 0.55], age: 0.48, moss: 0.14 }, BLACK = { layer: L.lacquer, tint: [0.075, 0.13, 0.17], age: 0, moss: 0.22 };
const STONE = { layer: L.granite, tint: [0.90, 0.88, 0.84], age: 0, moss: 0.46 };
const ngon = (n, round = 0.965) => a => { const s = Math.PI / n, t = ((a + s) % (2 * s) + 2 * s) % (2 * s) - s; return Math.min(Math.cos(s) / Math.cos(t), round); };
const box = (x, y0, y1, z0, z1) => [[x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]]; // section for a loft along +x
const range = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (n > 1 ? i / (n - 1) : 0.5));
/** Smooth curve through points (Catmull-Rom), n pieces per span. */
const curve = (P, n) => P.slice(1).flatMap((b, i) => { const a = P[i], o = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 2)]; return range(0, 1, n + 1).slice(i ? 1 : 0).map(t => a.map((_, k) => 0.5 * (2 * a[k] + (b[k] - o[k]) * t + (2 * o[k] - 5 * a[k] + 4 * b[k] - c[k]) * t * t + (3 * a[k] - o[k] - 3 * b[k] + c[k]) * t ** 3))); });

/** Bundle of straw that hangs from y down, `drop` is about its length. */
export function tassel(k, x, y, z, drop) { k.at(x, y - drop * 0.42, z, 0, 0, 0, () => k.lathe([[0.004, -drop * 0.44], [0.034, -drop * 0.42], [0.03, -drop * 0.1], [0.012, drop * 0.2, 1], [0.019, drop * 0.24], [0.012, drop * 0.3], [0.012, drop * 0.44]], 9)); }
/** Zigzag strip of folded paper that hangs from a rope of radius R whose middle is at y. */
export function paperStrip(k, x, y, z, R, drop, yaw = 0, w = 0.075) {
  const h = drop * 0.3; let px = x - w * 0.8, py = y - R * 0.8;
  for (let i = 0; i < 4; i++) { const q = [[px, py], [px + w, py], [px + w, py - h], [px, py - h]].map(([a, b], j) => { const d = Math.max(0, (y - b) / drop); return k.vert(x + (a - x) * Math.cos(yaw), b, z + (a - x) * Math.sin(yaw) + (i & 1 ? 0.012 : -0.012) * (j > 1 ? 1 : -1), 0, 0, 1, a * 3, b * 3, Math.min(1, d * 0.7), 0.2, 0); }); k.quad(q[0], q[3], q[2], q[1]); k.quad(q[0], q[1], q[2], q[3]); px += w * 0.55; py -= h * 0.82; }
}

/** Sacred rope between two points with paper strips and straw tassels. */
export function sacredRope(k, x0, x1, y, sag, z, thick, { part = PART.plain, cloth = PART.cloth, strips = 4, drop = 0.34 } = {}) {
  const n = [64, 28, 8][k.lod], at = t => [x0 + (x1 - x0) * t, y - sag * 4 * t * (1 - t), z], R = t => thick * (0.42 + 0.58 * Math.sin(Math.PI * t) ** 0.8);
  k.with({ layer: L.straw, tint: [1.12, 1.04, 0.92], moss: 0, age: 0, part }, () => {
    k.tube(range(0, 1, n).map(at), (t, a) => R(t) * (k.lod === 2 ? 1 : 0.76 + 0.3 * Math.abs(Math.cos(1.5 * a))), 15, { end: L.straw, uvAround: 0.5, twist: k.lod === 2 ? 0 : 9.5 }); // three strands laid around each other
    if (k.lod < 2) for (const t of range(0.5 / strips, 1 - 0.5 / strips, strips)) { const [x, yy] = at(t); tassel(k, x, yy - R(t) * 0.6, z, drop); }
  });
  k.with({ layer: L.cloth, tint: [1.45, 1.43, 1.36], moss: 0, age: 0, part: cloth }, () => { for (const t of range(1 / strips, 1 - 1 / strips, strips - 1)) {
    const [x, yy] = at(t); paperStrip(k, x, yy, z, R(t), drop, k.r.range(-0.4, 0.4));
  } });
}

/** Vermilion gate. Nominal clear width 6.8 m (post to post), height 4.5 m. */
export function torii(k) {
  const X = 3.4, r = k.r;
  for (const s of [-1, 1]) {
    const lean = 0.1, P = range(-0.35, 4.17 /* up to the swept lintel */, k.lod === 0 ? 12 : 4).map(y => [s * (X - lean * y / 4), y, 0]);
    k.with(RED, () => k.tube(P, t => 0.192 - 0.026 * t + 0.004 * Math.sin(t * 9), 20, { ends: [false, true], end: L.lacquer, uvAround: 0.75, crease: 80 }));
    k.at(s * X, 0, 0, 0, r() * 6, 0, () => { k.with(BLACK, () => k.lathe([[0.206, -0.05], [0.207, 0.40], [0.214, 0.405], [0.214, 0.435, 1], [0.196, 0.44]], 22)); k.with(STONE, () => { k.lathe([[0.40, -0.25], [0.395, 0.05], [0.37, 0.095], [0.28, 0.13], [0.2, 0.14]], 22, { shape: a => 1 + 0.03 * Math.sin(a * 3 + s) }); }); });
    for (let i = 0; i < 4; i++) { const a = r() * 6.28; k.cushion(s * X + Math.cos(a) * 0.3, 0.115, Math.sin(a) * 0.3, r.range(0.05, 0.1), 0.025); }
  }
  k.with(RED, () => {
    k.at(0, 3.45, 0, 0, Math.PI / 2, 0, () => k.beam(0.135, 0.25, 7.86, { bevel: 0.012, bend: 0, twist: 0, seg: 6 }));
    for (const s of [-1, 1]) for (const q of [-1, 1]) k.at(s * (X - 0.085) + q * 0.205, 3.595, 0, 0, 0, q * 0.12, () => k.beam(0.07, 0.05, 0.34, { bevel: 0.006 }));
    k.at(0, 3.80, 0, -Math.PI / 2, 0, 0, () => k.beam(0.17, 0.15, 0.5, { bevel: 0.012, bend: 0 }));
  });
  const N = k.lod === 0 ? 22 : k.lod === 1 ? 10 : 6, up = x => 0.26 * Math.abs(x / 4.3) ** 2.7, xs = h => s => (s * 2 - 1) * h;
  k.with(RED, () => k.loft(N, s => { const x = xs(4.02)(s), y = 4.02 + up(x); return box(x, y, y + 0.19, -0.125, 0.125); }, { wear: 0.4 }));
  k.with(BLACK, () => k.loft(N, s => { const h = s * 2 - 1, x = h * 4.24, y = 4.213 + up(h * 4.1), e = Math.abs(h) === 1 ? h : 0; return [[x, y, 0.185], [x, y, -0.185], [x + e * 0.03, y + 0.105, -0.2], [x + e * 0.045, y + 0.165, 0], [x + e * 0.03, y + 0.105, 0.2]]; }, { wear: 0.5 }));
  if (k.lod < 2) { // name plate between the beams
    k.at(0, 3.81, 0.105, 0.1, 0, 0, () => { k.with(BLACK, () => { for (const s of [-1, 1]) { k.at(s * 0.155, 0, 0, Math.PI / 2, 0, 0, () => k.beam(0.035, 0.05, 0.56, { bevel: 0.006 })); k.at(0, s * 0.27, 0, 0, Math.PI / 2, 0, () => k.beam(0.05, 0.035, 0.37, { bevel: 0.006 })); } }); k.with({ layer: L.board, tint: [0.8, 0.68, 0.5], age: 0.5, moss: 0, slot: 0 }, () => k.at(0, 0, 0, 0, 0, Math.PI / 2, () => k.plate([[-0.255, -0.14], [0.255, -0.14], [0.255, 0.14], [-0.255, 0.14]], 0.025, { label: [-0.58, -0.053, 0.275, 0.053] }))); });
  }
  sacredRope(k, -3.22, 3.22, 3.42, 0.34, 0.16, 0.085, { part: PART.rope, cloth: PART.ropeCloth, strips: 5, drop: 0.42 });
  for (let i = 0; i < 7; i++) { const x = r.range(-4, 4); k.cushion(x, 4.36 + up(x), r.range(-0.12, 0.12), r.range(0.05, 0.13), 0.028); }
}

/** Six-sided garden lantern of granite, 1.85 m. The fire box is open to the front and back. */
export function lantern(k) {
  const hex = ngon(6), r = k.r, lodS = k.lod === 0 ? 36 : 24;
  k.with({ ...STONE, rough: [0.0045, 9] }, () => {
    k.lathe([[0.42, -0.25], [0.42, 0.045], [0.40, 0.075, 1], [0.335, 0.078], [0.33, 0.15], [0.31, 0.175], [0.245, 0.215], [0.16, 0.245, 1], [0.135, 0.25]], lodS, { shape: hex });
    k.lathe([[0.125, 0.245], [0.112, 0.275], [0.099, 0.31], [0.093, 0.55], [0.098, 0.575], [0.116, 0.59], [0.12, 0.61], [0.116, 0.63], [0.098, 0.645], [0.092, 0.67], [0.096, 0.92], [0.108, 0.955], [0.128, 0.975]], 22);
    k.lathe([[0.12, 0.965], [0.17, 0.99], [0.25, 1.045], [0.285, 1.07, 1], [0.287, 1.135, 1], [0.262, 1.14], [0.255, 1.165, 1], [0.1, 1.17]], lodS, { shape: hex });
    k.lathe([[0.1, 1.165], [0.216, 1.166, 1], [0.216, 1.195, 1], [0.12, 1.2]], lodS, { shape: hex }); k.lathe([[0.12, 1.43], [0.216, 1.432, 1], [0.216, 1.47, 1], [0.1, 1.47]], lodS, { shape: hex });
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3; k.at(Math.sin(a) * 0.186, 1.315, Math.cos(a) * 0.186, 0, a, 0, () => k.block(0.052, 0.25, 0.046, { bevel: 0.007, sub: 0.1, chips: 0.3, amp: 0.002 })); }
    for (let i = 0; i < 6; i++) if (i % 3) { const a = i * Math.PI / 3; k.at(Math.sin(a) * 0.158, 1.315, Math.cos(a) * 0.158, 0, a, 0, () => { k.block(0.17, 0.25, 0.026, { bevel: 0.004, sub: 0.12, amp: 0.002, chips: 0.1, skip: 'z-y+y-x+x-' }); if (k.lod === 0) k.at(0, 0.0, 0.011, Math.PI / 2, 0, 0, () => k.lathe([[0.056, 0], [0.056, 0.012, 1], [0.044, 0.013, 1], [0.04, 0.004], [0, 0.004]], 18)); }); }
    // roof with swept-up corners
    const curl = (a, rad) => { const c = ngon(6, 1)(a), t = Math.max(0, (c - 0.866) / 0.134); return t ** 2.2 * 0.07 * Math.max(0, (rad - 0.1) / 0.33) ** 2.2; };
    k.lathe([[0.17, 1.468], [0.28, 1.462], [0.395, 1.478], [0.418, 1.492, 1], [0.425, 1.535], [0.40, 1.556], [0.30, 1.585], [0.20, 1.635], [0.13, 1.695], [0.105, 1.735, 1], [0.098, 1.74]], lodS, { shape: ngon(6, 1), lift: curl, crease: 45 });
    if (k.lod < 2) for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3; k.at(Math.sin(a) * 0.392, 1.598, Math.cos(a) * 0.392, 0, a - Math.PI / 2, 0, () => k.tube(range(0, 1, k.lod ? 5 : 9).map(t => { const q = -0.6 + t * 4.9, R = 0.036 * (1 - 0.55 * t); return [-Math.cos(q) * R * 0.2 + Math.sin(q) * R, Math.cos(q) * -R + 0.016, 0]; }), t => 0.021 - 0.007 * t, 7, { end: L.granite })); }
    k.lathe([[0.1, 1.735], [0.118, 1.752], [0.125, 1.775], [0.105, 1.79], [0.066, 1.80], [0.07, 1.815], [0.098, 1.845], [0.104, 1.88], [0.09, 1.92], [0.055, 1.955], [0.02, 1.985], [0, 1.995]], 18);
  });
  for (const s of [0, Math.PI]) k.at(0, 1.315, 0, 0, s, 0, () => {
    k.with({ layer: L.cloth, tint: [1.2, 1.1, 0.9], moss: 0, part: PART.fire }, () => k.at(0, 0, 0.128, 0, 0, 0, () => k.plate([[-0.079, -0.116], [0.079, -0.116], [0.079, 0.116], [-0.079, 0.116]], 0.004, { bevel: 0, label: [-0.079, -0.116, 0.079, 0.116] })));
    k.with({ layer: L.board, tint: [0.3, 0.25, 0.2], moss: 0, part: PART.inner }, () => { if (k.lod < 2) { for (const x of [-0.027, 0.027]) k.at(x, 0, 0.134, Math.PI / 2, 0, 0, () => k.beam(0.007, 0.007, 0.232, { simple: true })); for (const y of [-0.058, 0, 0.058]) k.at(0, y, 0.134, 0, Math.PI / 2, 0, () => k.beam(0.007, 0.007, 0.158, { simple: true })); } });
    k.with({ ...STONE, moss: 0, part: PART.inner }, () => { for (const q of [-1, 1]) { k.at(q * 0.083, 0, 0.152, 0, 0, 0, () => k.block(0.012, 0.236, 0.05, { bevel: 0.002, sub: 0.3, chips: 0, amp: 0 })); k.at(0, q * 0.119, 0.152, 0, 0, 0, () => k.block(0.17, 0.01, 0.05, { bevel: 0.002, sub: 0.3, chips: 0, amp: 0 })); } });
  });
  for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = r.range(0.16, 0.33), h = 1.60 - (d - 0.16) * 0.42 + 0.03; k.cushion(Math.sin(a) * d, h, Math.cos(a) * d, r.range(0.03, 0.075), 0.02); }
  for (let i = 0; i < 5; i++) { const a = r() * 6.28; k.cushion(Math.sin(a) * 0.36, 0.073, Math.cos(a) * 0.36, r.range(0.04, 0.08), 0.022); }
  for (let i = 0; i < 3; i++) { const a = r() * 6.28; k.leaf(Math.sin(a) * 0.3, 1.59, Math.cos(a) * 0.3, 0.035, leafTint(r)); }
  footStones(k, 5, 0.44, 0.13);
}

/** Small guardian figure in a red bib and a knitted cap, 65 cm. */
export function jizo(k) {
  const fine = k.lod === 0, g = (v, a, w) => Math.exp(-((v - a) ** 2) / (w * w)), r = k.r;
  k.with({ ...STONE, tint: [0.96, 0.96, 0.93], moss: 0.5 }, () => {
    k.at(0, 0.02, 0, 0, 0.1, 0, () => k.block(0.36, 0.15, 0.31, { bevel: 0.03, amp: 0.008 }));
    k.lathe([[0.135, 0.09], [0.138, 0.105], [0.118, 0.125, 1], [0.112, 0.127], [0.116, 0.15], [0.112, 0.25], [0.107, 0.33], [0.103, 0.39], [0.088, 0.43], [0.058, 0.455], [0.038, 0.47], [0.036, 0.49]], fine ? 44 : 20, { crease: 60, shape: (a, y) => (y < 0.126 ? 1 : (1 + 0.10 * Math.sin(a) ** 2) * (1 + (y < 0.42 ? 0.028 * Math.cos(a * 11 + y * 9) * g(y, 0.2, 0.14) : 0)) * (1 + 0.05 * Math.cos(a) * g(y, 0.3, 0.08))) });
    for (const s of [-1, 1]) k.tube(curve([[s * 0.066, 0.425, -0.004], [s * 0.098, 0.398, 0.008], [s * 0.126, 0.345, 0.03], [s * 0.116, 0.275, 0.08], [s * 0.06, 0.262, 0.125], [s * 0.012, 0.272, 0.142]], fine ? 3 : 1), t => (0.036 - 0.004 * t + 0.012 * g(t, 0.62, 0.2)) * Math.min(1, 0.45 + t * 4), 10, { end: L.granite, crease: 80 });
    k.at(0, 0.292, 0.144, 0.18, 0, 0, () => k.block(0.036, 0.07, 0.034, { bevel: 0.012, sub: 0.03, chips: 0, amp: 0.002 }));
    // head: a slightly long sphere with brow, closed lids, nose, mouth and long ears
    const face = (x, y) => 0.0085 * g(x, 0, 0.011) * g(y, -0.004, 0.02) * (y > 0.02 ? 0.4 : 1) + 0.0035 * g(Math.abs(x), 0.031, 0.016) * g(y, 0.018, 0.007) - 0.0055 * g(Math.abs(x), 0.03, 0.013) * g(y - 0.10 * Math.abs(Math.abs(x) - 0.03), 0.003, 0.0035) - 0.0045 * g(y - 1.4 * x * x * 6, -0.037, 0.0032) * g(x, 0, 0.015) + 0.003 * g(x, 0, 0.012) * g(y, -0.045, 0.006) + 0.003 * g(Math.abs(x), 0.038, 0.02) * g(y, -0.022, 0.018);
    k.at(0, 0.548, 0.004, 0.10, 0, 0, () => { k.grid(fine ? [0, 0.08, 0.16, 0.22, 0.27, 0.31, 0.34, 0.36, 0.38, 0.395, 0.41, 0.425, 0.44, 0.455, 0.47, 0.485, 0.5, 0.515, 0.53, 0.545, 0.56, 0.575, 0.59, 0.605, 0.62, 0.64, 0.66, 0.69, 0.73, 0.78, 0.84, 0.92, 1] : 14, fine ? [0, 0.12, 0.2, 0.26, 0.31, 0.335, 0.35, 0.362, 0.374, 0.39, 0.41, 0.43, 0.455, 0.475, 0.49, 0.502, 0.514, 0.526, 0.54, 0.555, 0.575, 0.6, 0.65, 0.75, 0.87, 1] : 9, (u, v) => { const a = u * 2 * Math.PI + Math.PI, e = (v - 0.5) * Math.PI, c = Math.cos(e), x = Math.sin(a) * c * 0.076, y = Math.sin(e) * 0.089, f = Math.cos(a) * c > 0.2 && k.lod < 2 ? face(x, y) * 1.6 : 0, q = 1 + f / 0.08; return [x * q, y * q, Math.cos(a) * c * 0.08 * q]; }, (u, v) => [u * 0.6, v * 0.35], { crease: 80 }); if (k.lod < 2) for (const s of [-1, 1]) k.at(s * 0.075, -0.014, 0, 0, 0, s * 0.08, () => k.block(0.016, 0.066, 0.026, { bevel: 0.007, sub: 0.05, chips: 0, amp: 0.001 })); });
  });
  const knit = (tint, fn) => k.with({ layer: L.cloth, tint, moss: 0.05, age: 0 }, fn), red = [0.30, 0.044, 0.032];
  knit(red, () => { // bib hangs from the neck over the folded hands
    const bib = o => (u, v) => { const w = (u - 0.5) * 2, y = 0.454 - v * (0.132 - 0.062 * w * w), a = w * (0.62 + 0.50 * Math.sqrt(v)), R = 0.064 + 0.075 * Math.min(1, v * 2.4) ** 0.8 + 0.016 * g(v, 0.75, 0.2) * (1 - w * w) + o + 0.005 * Math.sin(w * 9 + v * 2) * v; return [Math.sin(a) * R * 1.08, y, Math.cos(a) * R]; }, uv = (u, v) => [u * 1.1, v]; const n = fine ? 16 : 6, m = fine ? 9 : 3;
    k.grid(n, m, (u, v) => bib(0.004)(u, 1 - v), uv, { crease: 80, wear: (u, v) => (v < 0.12 ? 1 : 0) }); k.grid(n, m, (u, v) => bib(-0.001)(1 - u, 1 - v), uv, { crease: 80 });
    k.at(0, 0.462, 0, 0.12, 0, 0, () => k.tube(range(0, 1, fine ? 20 : 9).map(t => [Math.sin(t * 6.283) * 0.052, 0.006 * Math.cos(t * 6.283), Math.cos(t * 6.283) * 0.054]), () => 0.0085, 6, { ends: [false, false] }));
  });
  k.at(0, 0.548, 0.004, 0.10 - 0.28, 0, 0, () => knit(red, () => { // cap with a rolled brim
    k.lathe([[0.083, 0.030], [0.0885, 0.033], [0.0915, 0.040], [0.0915, 0.048], [0.0885, 0.055], [0.0845, 0.058, 1], [0.0845, 0.064], [0.081, 0.074], [0.073, 0.084], [0.060, 0.094], [0.042, 0.101], [0.02, 0.105], [0, 0.106]], fine ? 34 : 16, { crease: 60 }); k.at(0, 0.112, 0, 0, 0, 0, () => k.lathe([[0.004, -0.01], [0.014, -0.004], [0.016, 0.005], [0.01, 0.014], [0, 0.017]], 10));
  }));
  k.cushion(0.12, 0.09, 0.08, 0.05, 0.014); k.cushion(-0.1, 0.088, 0.11, 0.035, 0.01); k.cushion(-0.085, 0.418, -0.02, 0.03, 0.008); footStones(k, 4, 0.22, 0.07);
}

/** Stairway of split granite with kerbs. Local +z climbs. */
export function stairs(k, { w = 2.8, length = 23, rise = 6.3, steps = 37 } = {}) {
  const r = k.r, run = length / steps, up = rise / steps, half = w / 2, coarse = k.lod === 2 ? 2 : 1;
  k.with({ ...STONE, moss: 0.6, tint: [0.84, 0.84, 0.81] }, () => {
    for (let i = 0; i < steps; i += coarse) {
      const n = k.lod ? 1 : r.int(2, 3), cuts = [-half]; for (let j = 1; j < n; j++) cuts.push(-half + w * (j / n + r.range(-0.1, 0.1))); cuts.push(half);
      for (let j = 0; j < n; j++) { const a = cuts[j], b = cuts[j + 1], h = up * coarse + 0.10, d = run * coarse + 0.08; k.with({ tint: shade([0.84, 0.84, 0.81], r.range(0.84, 1.1)) }, () => k.at((a + b) / 2, up * (i + coarse) - h / 2 + r.gauss() * 0.007, run * (i + coarse / 2) + r.gauss() * 0.014, r.gauss() * 0.009, r.gauss() * 0.012, r.gauss() * 0.008, () => k.block(b - a - 0.012, h, d, { bevel: 0.028, sub: 0.5, amp: 0.012, freq: 3.2, chips: 0.9, skip: 'y-z+' }))); }
    }
    for (const s of [-1, 1]) for (let z = -0.25; z < length;) { const l = r.range(0.7, 1.15) * (k.lod === 2 ? 2 : 1), y = (z + l / 2) * rise / length; k.at(s * (half + 0.17), y + 0.03, z + l / 2, -Math.atan(rise / length), s * r.gauss() * 0.02, r.gauss() * 0.02, () => k.block(0.32, 0.46, l - 0.02, { bevel: 0.04, sub: 0.45, amp: 0.02, freq: 2.6, chips: 1, skip: 'y-' })); z += l; }
  });
  if (k.lod < 2) for (let i = 0; i < steps * 1.1; i++) { const s = r.int(0, steps - 1), e = r.sign(); k.cushion(e * half * r.range(0.72, 1), up * (s + 1), run * (s + r.range(0.35, 0.9)), r.range(0.05, 0.16), 0.02); }
  if (k.lod === 0) for (let i = 0; i < 64; i++) { const s = r.int(0, steps - 1); k.leaf(r.sign() * half * r() ** 0.5, up * (s + 1) + 0.006, run * (s + r.range(0.1, 0.95)), r.range(0.03, 0.05), leafTint(r)); }
}

/** Old village shrine of bare cypress: stone base, veranda, lattice doors, swept shingle roof with crossed finials. */
export function shrine(k) {
  k.coarse = true;
  const r = k.r, fine = k.lod === 0, wood = { layer: L.board, tint: [0.55, 0.48, 0.41], age: 0.85, moss: 0.12 }, dark = { ...wood, tint: [0.38, 0.32, 0.27], age: 0.7 }, F = 1.0; // F floor height
  k.with({ ...STONE, moss: 0.40 }, () => { // stone base
    const X = 3.05, Z = 2.6, h = 0.36; for (const s of [-1, 1]) { for (let x = -X, n = fine ? 4 : 2, w = 2 * X / n; x < X - 0.1; x += w) k.at(x + w / 2, h / 2 - 0.09, s * (Z - 0.17), 0, 0, r.gauss() * 0.004, () => k.block(w - 0.014, h + 0.18, 0.36, { bevel: 0.026, sub: 0.4, amp: 0.012, freq: 3, skip: 'y-' })); for (let z = -Z + 0.35, n = fine ? 3 : 2, w = (2 * Z - 0.7) / n; z < Z - 0.4; z += w) k.at(s * (X - 0.17), h / 2 - 0.09, z + w / 2, 0, 0, 0, () => k.block(0.36, h + 0.18, w - 0.014, { bevel: 0.026, sub: 0.4, amp: 0.012, freq: 3, skip: 'y-' })); }
    k.at(0, h / 2 - 0.02, 0, 0, 0, 0, () => k.block(2 * X - 0.6, h, 2 * Z - 0.6, { bevel: 0.01, sub: 0.7, amp: 0.012, freq: 2, skip: 'y-x+x-z+z-' })); k.at(0, 0.09, Z + 0.2, 0, 0, 0, () => k.block(1.9, 0.22, 0.44, { bevel: 0.03, sub: 0.4, amp: 0.01, skip: 'y-' }));
  });
  const post = (x, z, y0, y1, rad, b = wood) => k.with({ ...b, layer: L.pole }, () => k.at(x, 0, z, 0, r() * 6, 0, () => k.lathe([[rad, y0], [rad * 1.01, (y0 + y1) / 2], [rad * 0.97, y1]], 12)));
  const bx = 1.62, bz0 = -1.5, bz1 = 0.72, VX = 2.35, VZ = 1.55, top = 3.02;
  for (const x of [-VX + 0.12, -bx, 0, bx, VX - 0.12]) for (const z of [bz0, bz1, VZ - 0.12]) { k.with(STONE, () => k.at(x, 0.36, z, 0, 0, 0, () => k.lathe([[0.17, -0.05], [0.16, 0.04], [0.11, 0.06]], 9))); post(x, z, 0.4, F - 0.12, 0.075, dark); }
  k.with(wood, () => { // floor: joists, boards of the veranda
    for (const z of [bz0 - 0.2, bz1, VZ - 0.1]) k.at(0, F - 0.13, z, 0, Math.PI / 2, 0, () => k.beam(0.12, 0.14, VX * 2 - 0.02, { bevel: 0.01 }));
    const n = fine ? 19 : 6, w = VX * 2 / n; for (let i = 0; i < n; i++) k.at(-VX + (i + 0.5) * w, F - 0.03 + r.gauss() * 0.002, (bz0 - 0.32 + VZ) / 2, 0, 0, 0, () => k.beam(w - 0.002, 0.045, VZ - bz0 + 0.32 + r.range(-0.012, 0.012), { bevel: 0.005 }));
  });
  for (const x of [-bx, bx]) for (const z of [bz0, bz1]) post(x, z, F - 0.05, top + 0.1, 0.105);
  for (const x of [-0.72, 0.72]) post(x, bz1, F - 0.05, top - 0.1, 0.075);
  k.with({ ...wood, tint: [0.56, 0.48, 0.40], age: 0.75 }, () => { // wall boards
    const wall = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / (fine ? 0.21 : 0.8))), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.at(x0 + (x1 - x0) * t, (F + top) / 2, z0 + (z1 - z0) * t, -Math.PI / 2, 0, 0, () => k.at(0, 0, 0, 0, 0, yaw, () => k.beam(l / n - 0.004, 0.035, top - F, { bevel: 0.004, bend: 0 }))); } };
    wall(-bx, bz0, bx, bz0); wall(-bx, bz0, -bx, bz1); wall(bx, bz0, bx, bz1); wall(-bx, bz1, -0.75, bz1); wall(0.75, bz1, bx, bz1); });
  k.with(dark, () => { // doors: dark lining behind a lattice
    k.at(0, (F + top) / 2 - 0.12, bz1 - 0.05, 0, 0, 0, () => k.with({ tint: [0.07, 0.055, 0.045] }, () => k.plate([[-0.7, -0.92], [0.7, -0.92], [0.7, 0.92], [-0.7, 0.92]], 0.02, { bevel: 0, grain: 'y' })));
    for (const s of [-1, 1]) k.at(s * 0.345, F + 0.93, bz1 + 0.01, 0, 0, 0, () => { for (const q of [-1, 1]) { k.at(q * 0.305, 0, 0, Math.PI / 2, 0, 0, () => k.beam(0.065, 0.045, 1.84, { bevel: 0.005 })); } for (const y of [-0.88, -0.32, 0.88]) k.at(0, y, 0, 0, Math.PI / 2, 0, () => k.beam(0.045, 0.075, 0.55, { bevel: 0.005 })); k.at(0, -0.6, -0.004, 0, 0, 0, () => k.plate([[-0.28, -0.26], [0.28, -0.26], [0.28, 0.26], [-0.28, 0.26]], 0.018, { grain: 'x' }));
      const nx = fine ? 6 : 3, ny = fine ? 12 : 4; for (let i = 1; i < nx; i++) k.at(-0.275 + 0.55 * i / nx, 0.28, 0.006, Math.PI / 2, 0, 0, () => k.beam(0.017, 0.02, 1.14, { simple: true })); for (let i = 1; i < ny; i++) k.at(0, -0.29 + 1.14 * i / ny, 0.002, 0, Math.PI / 2, 0, () => k.beam(0.02, 0.017, 0.55, { simple: true })); k.with({ layer: L.metal, part: PART.metal }, () => k.at(-s * 0.3, -0.1, 0.026, Math.PI / 2, 0, 0, () => k.lathe([[0.032, 0], [0.03, 0.006], [0.012, 0.01], [0, 0.012]], 12))); });
  });
  k.with(wood, () => { // tie beams and porch
    for (const [y, h, d, e] of [[F + 1.92, 0.13, 0.2, 0.16], [top + 0.08, 0.2, 0.17, 0.42]]) { for (const z of [bz0, bz1]) k.at(0, y, z, 0, Math.PI / 2, 0, () => k.beam(d, h, bx * 2 + e * 2, { bevel: 0.012, bend: 0 })); for (const x of [-bx, bx]) k.at(x, y, (bz0 + bz1) / 2, 0, 0, 0, () => k.beam(d, h * 0.96, bz1 - bz0 + e * 1.4, { bevel: 0.012, bend: 0 })); }
    for (const s of [-1, 1]) { k.at(s * 1.25, 1.55, 2.32, -Math.PI / 2, 0, 0, () => k.beam(0.16, 0.16, 2.4, { bevel: 0.022, bend: 0 })); k.loft(fine ? 10 : 4, t => { const z = 2.36 - t * 1.62, y = 2.62 + 0.24 * Math.sin(t * Math.PI) ** 0.9 + t * 0.2; return [[s * 1.25 - 0.06, y, z], [s * 1.25 + 0.06, y, z], [s * 1.25 + 0.06, y + 0.19 - 0.04 * t, z], [s * 1.25 - 0.06, y + 0.19 - 0.04 * t, z]]; }); }
    k.loft(fine ? 16 : 6, t => { const x = (t * 2 - 1) * 1.72, y = 2.62 + 0.09 * (1 - (x / 1.72) ** 2); return box(x, y, y + 0.2, 2.25, 2.39); }); k.at(0, 2.94, 2.32, 0, Math.PI / 2, 0, () => k.beam(0.15, 0.13, 3.7, { bevel: 0.012, bend: 0 })); k.at(0, 2.84, 2.32, -Math.PI / 2, 0, 0, () => k.beam(0.34, 0.09, 0.2, { bevel: 0.02 }));
  });
  for (const s of [-1, 1]) k.with(STONE, () => k.at(s * 1.25, 0.34, 2.32, 0, 0, 0, () => k.block(0.34, 0.16, 0.34, { bevel: 0.02, sub: 0.2 })));
  k.with(wood, () => { // steps
    for (let i = 0; i < 4; i++) k.at(0, 0.36 + (i + 0.6) * 0.15, VZ + 0.78 - i * 0.2, 0, Math.PI / 2, 0, () => k.beam(0.25, 0.055, 1.66, { bevel: 0.008, seg: 2 })); for (const s of [-1, 1]) k.timber([s * 0.86, 0.40, VZ + 0.92], [s * 0.86, F + 0.02, VZ + 0.02], 0.05, 0.22, { bevel: 0.008, bend: 0 }); });
  // railing in faded vermilion with bronze caps
  k.with({ ...RED, tint: [0.52, 0.55, 0.46], age: 0.6 }, () => { const rail = (a, b) => { for (const [y, h] of [[0.12, 0.05], [0.33, 0.045], [0.55, 0.06]]) k.timber([a[0], F + y, a[1]], [b[0], F + y, b[1]], 0.05, h, { bevel: 0.008, bend: 0 }); const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.75); for (let i = 1; i < n; i++) k.at(a[0] + (b[0] - a[0]) * i / n, F + 0.28, a[1] + (b[1] - a[1]) * i / n, -Math.PI / 2, 0, 0, () => k.beam(0.045, 0.045, 0.52, { bevel: 0.006 })); }, e = VX - 0.07, f = VZ - 0.07; rail([-e, bz0 - 0.2], [-e, f]); rail([e, bz0 - 0.2], [e, f]); rail([-e, f], [-0.92, f]); rail([0.92, f], [e, f]);
    for (const [x, z] of [[-e, f], [e, f], [-0.92, f], [0.92, f]]) { k.at(x, 0, z, 0, 0, 0, () => k.lathe([[0.052, F - 0.02], [0.052, F + 0.68]], 14)); k.with({ layer: L.metal, part: PART.metal, tint: [1, 1, 1], moss: 0 }, () => k.at(x, F + 0.67, z, 0, 0, 0, () => k.lathe([[0.056, 0], [0.056, 0.05, 1], [0.036, 0.055], [0.034, 0.075], [0.055, 0.105], [0.057, 0.135], [0.04, 0.165], [0.012, 0.19], [0, 0.2]], 14))); } });
  // roof: long curve to the front, short one to the back
  const RX = 3.05, ry = 4.86, zr = -0.42, front = v => { const t = 1 - v; return [ry - 1.98 * (1 - Math.max(0, v) ** 1.75), zr + 3.62 * t]; }, back = v => { const t = 1 - v; return [ry - 1.42 * (1 - Math.max(0, v) ** 1.6), zr - 2.28 * t]; }, lift = (u, v) => 0.17 * Math.abs(u * 2 - 1) ** 3.5 * (1 - v * 0.55);
  k.with({ layer: L.shingle, tint: [0.66, 0.60, 0.55], moss: 0.40, age: 0.8 }, () => {
    const nu = fine ? 18 : 8, nv = fine ? 14 : 6; k.sheet(nu, nv, (u, v) => { const [y, z] = front(v); return [(u * 2 - 1) * RX, y + lift(u, v), z]; }, 0.17, { uvTop: (u, v) => [u * 2 * RX / 0.9, v * 4.35 / 0.9], layerEdge: L.straw, layerUnder: L.board }); k.sheet(nu, nv, (u, v) => { const [y, z] = back(v); return [(1 - u * 2) * RX, y + lift(u, v), z]; }, 0.17, { uvTop: (u, v) => [u * 2 * RX / 0.9, v * 2.75 / 0.9], layerEdge: L.straw, layerUnder: L.board }); });
  k.with(wood, () => { // rafters, barge boards, ridge, finials
    const nr = fine ? 23 : k.lod === 1 ? 9 : 0; for (let i = 0; i < nr; i++) { const x = -RX + 0.2 + (2 * RX - 0.4) * i / (nr - 1), u = (x / RX + 1) / 2; for (const f of [front, back]) { const [y0, z0] = f(0.015), [y1, z1] = f(0.42); k.timber([x, y0 - 0.215 + lift(u, 0), z0], [x, y1 - 0.30 + lift(u, 0.42), z1], 0.05, 0.065, { simple: true, bend: 0, twist: 0 }); } }
    for (const s of [-1, 1]) for (const f of [front, back]) k.loft(fine ? 12 : 5, t => { const [y, z] = f(t), Y = y + 0.17 - 0.12, x = s * (RX - 0.09), h = 0.2 + 0.05 * (1 - t); const q = [[x - 0.028, Y - h - 0.05, z], [x + 0.028, Y - h - 0.05, z], [x + 0.028, Y - 0.10, z], [x - 0.028, Y - 0.10, z]]; return f === front ? q.reverse().map((_, i, a) => a[(i + 3) % 4]) : q; }, { wear: 0.5 });
    k.at(0, ry + 0.07, zr, 0, Math.PI / 2, 0, () => k.beam(0.34, 0.26, RX * 2 + 0.1, { bevel: 0.015, bend: 0 })); k.at(0, ry + 0.225, zr, 0, Math.PI / 2, 0, () => k.beam(0.46, 0.055, RX * 2 + 0.26, { bevel: 0.012, bend: 0 }));
    for (const s of [-1, 1]) { for (const q of [-1, 1]) k.at(s * (RX - 0.12), ry + 0.42, zr, q * 0.72, 0, 0, () => k.at(0, 0, 0, Math.PI / 2, 0, 0, () => k.beam(0.075, 0.15, 1.5, { bevel: 0.01, bend: 0 }))); k.at(s * (RX - 0.09), ry - 0.36, zr, 0, Math.PI / 2, 0, () => k.plate([[-0.12, 0.16], [-0.17, 0.02], [-0.08, -0.06], [-0.05, -0.2], [0, -0.27], [0.05, -0.2], [0.08, -0.06], [0.17, 0.02], [0.12, 0.16]], 0.05, { grain: 'y' })); }
  });
  for (const x of [-1.5, -0.5, 0.5, 1.5]) k.with({ ...wood, layer: L.pole }, () => k.at(x, ry + 0.30, zr, Math.PI / 2, 0, 0, () => k.lathe([[0.001, -0.42], [0.07, -0.419, 1], [0.088, -0.36], [0.1, 0], [0.088, 0.36], [0.07, 0.419, 1], [0.001, 0.42]], 14)));
  for (let i = 0; i < 40; i++) { const u = r(), v = r() ** 1.5, f = i % 3 ? front : back, [y, z] = f(v), [y2, z2] = f(v + 0.01), a = Math.atan2(y2 - y, Math.abs(z2 - z)); k.at((u * 2 - 1) * RX * 0.97, y + lift(f === front ? u : 1 - u, v) + 0.004, z, f === front ? a : -a, 0, 0, () => (i % 4 ? k.cushion(0, 0, 0, r.range(0.06, 0.19), r.range(0.02, 0.045)) : k.leaf(0, 0.012, 0, r.range(0.04, 0.06), leafTint(r)))); }
  // offering box, bell with rope, sacred rope, paper lamps
  k.at(0, F, 1.16, 0, 0, 0, () => k.with({ ...wood, tint: [0.58, 0.49, 0.38], age: 0.6 }, () => { for (const s of [-1, 1]) { k.at(0, 0.2, s * 0.17, 0, 0, 0, () => k.plate([[-0.4, -0.16], [0.4, -0.16], [0.4, 0.16], [-0.4, 0.16]], 0.03, {})); k.at(s * 0.38, 0.2, 0, 0, Math.PI / 2, 0, () => k.plate([[-0.16, -0.16], [0.16, -0.16], [0.16, 0.16], [-0.16, 0.16]], 0.03, {})); } for (let i = 0; i < 6; i++) k.at(-0.31 + i * 0.124, 0.352, 0, 0, 0, Math.PI / 4, () => k.beam(0.035, 0.035, 0.33, { bevel: 0.003 })); k.at(0, 0.02, 0, 0, Math.PI / 2, 0, () => k.beam(0.38, 0.05, 0.9, { bevel: 0.006 })); }));
  k.with({ layer: L.metal, part: PART.metal }, () => k.at(0, 2.58, 1.55, 0, 0, 0, () => k.lathe([[0, -0.1], [0.05, -0.09], [0.088, -0.04], [0.095, 0], [0.105, 0.005], [0.095, 0.012], [0.086, 0.05], [0.045, 0.09], [0, 0.098]], 18)));
  for (const [q, tint] of [[0, [1.3, 1.24, 1.1]], [2.1, [0.95, 0.12, 0.09]], [4.2, [1.3, 1.24, 1.1]]]) k.with({ layer: L.cloth, tint, moss: 0 }, () => k.tube(range(0, 1, fine ? 26 : 6).map(t => [Math.cos(t * 22 + q) * 0.021, 2.5 - t * 1.05, 1.55 + Math.sin(t * 22 + q) * 0.021]), t => 0.02 + (t > 0.93 ? 0.012 : 0), 7, { end: L.cloth }));
  sacredRope(k, -1.2, 1.2, 2.62, 0.16, 2.46, 0.07, { strips: 4, drop: 0.36 });
  for (const s of [-1, 1]) k.at(s * 1.05, 2.12, 0.98, 0, 0, 0, () => { k.with({ layer: L.cloth, tint: [1.35, 1.25, 1.02], moss: 0, part: PART.window }, () => { k.lathe([[0.075, -0.2], [0.115, -0.17], [0.14, -0.08], [0.146, 0], [0.14, 0.08], [0.115, 0.17], [0.075, 0.2]], 20, { shape: (a, y) => 1 + 0.02 * Math.cos(y * 160) }); }); k.with(dark, () => { for (const y of [-0.215, 0.215]) k.at(0, y, 0, 0, 0, 0, () => k.lathe([[0.001, -0.018], [0.08, -0.018, 1], [0.08, 0.018, 1], [0.001, 0.018]], 16)); k.at(0, 0.42, 0, Math.PI / 2, 0, 0, () => k.beam(0.012, 0.012, 0.4, { simple: true })); }); });
  if (fine) for (let i = 0; i < 26; i++) k.leaf(r.range(-2.9, 2.9), 0.345, r.sign() * r.range(1.7, 2.5), r.range(0.03, 0.05), leafTint(r));
}
