// Landmark of the hero junction: the grown-together foot of the old maple with its sacred rope, and the way stone below it.
// Crown and stems are maple0 of the forest, planted by layout/scatter.js on the same spot. This part wraps their lower three metres.
import { CODE } from '../../world/layout/mapleway.js';
import { rng } from '../../core/rng.js';
import { fbm3, shade } from './kit.js';
import { L, PART } from './layers.js';
import { paperStrip, tassel } from './shinto.js';
import { footStones } from './signs.js';

const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Axes of the three stems of maple0 at the scale of design.js OLD_MAPLE: [x, y, z] in m, then foot = radius they have grown to, thin = radius of the bare stem.
const STEMS = [
  { foot: 0.37, thin: 0.125, axis: [[0.21, -0.5, -0.22], [0.3, 0.18, -0.32], [0.37, 0.67, -0.41], [0.49, 1.46, -0.48], [0.53, 2.32, -0.47], [0.47, 3.17, -0.39], [0.38, 4.02, -0.25]] },
  { foot: 0.23, thin: 0.046, axis: [[0.04, -0.5, 0.31], [0.06, 0.19, 0.44], [0.063, 0.68, 0.51], [0.086, 1.48, 0.48], [0.15, 2.34, 0.38], [0.19, 3.19, 0.29], [0.12, 4.05, 0.3]] },
  { foot: 0.36, thin: 0.122, axis: [[-0.21, -0.5, 0.1], [-0.29, 0.2, 0.15], [-0.35, 0.69, 0.2], [-0.53, 1.48, 0.27], [-0.81, 2.29, 0.3], [-1.21, 3.05, 0.25], [-1.69, 3.76, 0.22]] },
];
const HIP = 1.15, SADDLE = 1.98; // between these heights the common trunk sinks into a saddle and leaves the outline to the stems
const axisAt = (s, y) => { const A = s.axis; let i = 0; while (i < A.length - 2 && A[i + 1][1] < y) i++; const t = (y - A[i][1]) / (A[i + 1][1] - A[i][1]); return [mix(A[i][0], A[i + 1][0], t), mix(A[i][2], A[i + 1][2], t)]; };
const middle = y => { const c = STEMS.map(s => axisAt(s, Math.max(y, 0))); return [0, 1].map(k => (c[0][k] + c[1][k] * 0.6 + c[2][k]) / 2.6); };

/** Radius of a swollen stem at height y: flared at the soil, as thin as the real stem at the top. */
const grown = (s, y) => mix(s.foot * (0.72 + 0.5 * Math.exp(-Math.max(y, -0.1) * 2.6)), s.thin + 0.008, step(0.8, 3.7, y));

/** Outline of the common trunk: soft union of three swollen stems, seen from its middle in direction a (0 = +z). */
function outline(a, y) {
  const [mx, mz] = middle(y), ux = Math.sin(a), uz = Math.cos(a); let sum = 0;
  for (const s of STEMS) {
    const [x, z] = axisAt(s, y), dx = x - mx, dz = z - mz, on = dx * ux + dz * uz, off = Math.abs(dx * uz - dz * ux), R = grown(s, y);
    sum += Math.exp(11 * (on + (off < R ? Math.sqrt(R * R - off * off) : (R - off) * 1.6)));
  }
  return Math.log(sum) / 11 - 0.03;
}

/** Leaves of the crown colour: mostly orange, some deep red, a few gold and brown. The cloth layer has an albedo of about .36. */
const FALLEN = [[0.98, 0.35, 0.085], [0.88, 0.25, 0.07], [0.78, 0.13, 0.055], [0.62, 0.085, 0.05], [1.08, 0.56, 0.12], [0.46, 0.21, 0.1]], SHARE = [0.32, 0.56, 0.75, 0.86, 0.95, 1];
const HAND = Array.from({ length: 15 }, (_, i) => { const lobe = i % 3 === 1, a = (i / 15) * TAU + 0.21, r = lobe ? [0.8, 1, 0.92, 0.7, 0.9][Math.floor(i / 3)] : 0.34; return [-Math.sin(a) * r, Math.cos(a) * r]; }); // five pointed lobes, wound so that they face up

/** Carpet below the crown: dense at the roots, thin where the lanes begin. Every LOD keeps the same places. */
function carpet(k) {
  const r = rng(4711), count = [1700, 1700, 640][k.lod];
  k.with({ layer: L.cloth, moss: 0, age: 0, part: PART.plain, rough: null }, () => {
    for (let i = 0; i < count; i++) {
      const a = r() * TAU, d = 0.7 + 6 * r() ** 1.15, x = Math.sin(a) * d * 1.12, z = Math.cos(a) * d, pick = r(), tint = shade(FALLEN[SHARE.findIndex(s => pick < s)], 0.7 + r() * 0.55), size = r.range(0.042, 0.075) * (k.lod === 2 ? 1.7 : 1), yaw = r() * TAU, tx = r.gauss() * 0.16, tz = r.gauss() * 0.16, curl = r.range(0.1, 0.5) * size, lift = r() * 0.03;
      k.with({ tint }, () => k.at(x, 0.014 + lift, z, tx, yaw, tz, () => {
        const pts = k.lod ? [[-0.75, -0.5], [0.75, -0.5], [0.6, 0.8], [-0.6, 0.8]] : HAND, m = k.vert(0, 0, 0, 0, 1, 0, 0, 0), ids = pts.map(([p, q]) => k.vert(p * size, curl * (p * p + q * q * 0.5), q * size, 0, 1, 0, p, q));
        ids.forEach((v, j) => k.tri(m, ids[(j + 1) % ids.length], v)); // seen from above only
      }));
    }
  });
}

// Seed that puts the tree into full autumn colour: orange in the light, red in the shade of the crown (code of world/layout/mapleway.js).
const SEED = (31 + 0.9925) / CODE.full;

/** Dresses the forest maple that stands on the prop for autumn. The forest has to be planted before. */
export function turnRed(scatter, p) {
  const sp = scatter.species.find(s => s.name === 'maple0'); if (!sp) return;
  for (let i = 0; i < sp.n; i++) if (Math.hypot(sp.data[i * 8] - p.x, sp.data[i * 8 + 2] - p.z) < 0.05) { sp.data[i * 8 + 7] = SEED; return; }
}

export function oldMaple(k) {
  const r = k.r, fine = k.lod === 0, U = [112, 44, 20][k.lod], V = [30, 13, 7][k.lod], bark = { layer: L.bark, tint: [0.74, 1.12, 1.32], moss: 0.7, age: 0 };
  const skin = (x, y, z) => 0.055 * fbm3(x * 2.6, y * 0.9, z * 2.6, 5) + (fine ? 0.02 * fbm3(x * 11, y * 2.4, z * 11, 9, 2) : 0);
  k.with(bark, () => {
    k.grid(U, V, (u, v) => {
      const y = mix(-0.4, SADDLE, v ** 1.15), a = u * TAU, [mx, mz] = middle(y), top = Math.max(0, (y - HIP) / (SADDLE - HIP)), R0 = outline(a, Math.min(y, HIP)), px = Math.sin(a), pz = Math.cos(a), R = (R0 + skin(px * R0, y, pz * R0)) * Math.sqrt(Math.max(0, 1 - top * top * 0.999));
      return [mx + px * R, y, mz + pz * R];
    }, (u, v) => [u * 5, mix(-0.4, SADDLE, v ** 1.15) * 1.3], { crease: 80 });
    // the stems leave the common trunk and taper to the size of the real ones
    for (const s of STEMS) {
      const n = [18, 8, 5][k.lod], y0 = 0.45, y1 = 3.75, P = Array.from({ length: n + 1 }, (_, i) => { const y = mix(y0, y1, i / n), [x, z] = axisAt(s, y); return [x, y, z]; });
      k.tube(P, (t, a) => grown(s, mix(y0, y1, t)) * (1 + 0.06 * Math.sin(a * 3 + t * 6) * (1 - t)) - 0.012 * (1 - t), 18, { ends: [false, false], uvAround: Math.max(1, Math.round(s.foot * 6)), vScale: 1.3, crease: 80 });
    }
    // roots run out over the soil and dive
    const roots = 9;
    for (let i = 0; i < roots; i++) {
      let a = (i + r.range(-0.25, 0.25)) / roots * TAU, [x, z] = middle(0); const R = outline(a, 0.12), len = r.range(0.75, 1.5), thick = r.range(0.085, 0.15), n = [9, 5, 3][k.lod], P = []; x += Math.sin(a) * (R - 0.2); z += Math.cos(a) * (R - 0.2);
      for (let j = 0; j <= n; j++) { const t = j / n; P.push([x, mix(0.2, -0.11, t ** 0.62) + 0.02 * Math.sin(t * 9 + i), z]); a += r.range(-0.2, 0.2) * (9 / n) ** 0.5; x += Math.sin(a) * len / n; z += Math.cos(a) * len / n; }
      k.tube(P, t => thick * (1 - 0.72 * t), 10, { ends: [false, false], uvAround: 0.75, crease: 80 });
    }
  });
  // cushions of moss on root tops and in the saddle
  for (let i = 0; i < 16; i++) { const a = r() * TAU, [mx, mz] = middle(0), R = outline(a, 0.05) + r.range(-0.02, 0.3); k.cushion(mx + Math.sin(a) * R, r.range(0.05, 0.13), mz + Math.cos(a) * R, r.range(0.07, 0.17), r.range(0.03, 0.06)); }

  // Sacred rope: pulled tight, so it follows the convex hull of the trunk and does not dip into the grooves.
  const Y = 1.3, thick = 0.078, N = 72, dirs = Array.from({ length: N }, (_, i) => (i / N) * TAU), [mx, mz] = middle(Y), radii = dirs.map(a => outline(a, Y) + 0.03), far = dirs.map(q => Math.max(...dirs.map((a, i) => radii[i] * Math.cos(a - q))));
  const hull = a => Math.min(...dirs.map((q, i) => { const c = Math.cos(q - a); return c > 0.2 ? far[i] / c : 9; })), path = a => { const R = hull(a) + thick * 0.62; return [mx + Math.sin(a) * R, Y - 0.075 * Math.cos(a) + 0.02 * Math.sin(a * 2), mz + Math.cos(a) * R]; };
  k.with({ layer: L.straw, tint: [1.16, 1.06, 0.9], moss: 0, age: 0 }, () => {
    const n = [96, 40, 16][k.lod]; k.tube(Array.from({ length: n + 1 }, (_, i) => path(Math.PI + (i / n) * TAU)), (t, a) => thick * (k.lod === 2 ? 1 : 0.76 + 0.3 * Math.abs(Math.cos(1.5 * a))), 15, { ends: [false, false], uvAround: 0.5, twist: k.lod === 2 ? 0 : 9.5 });
  });
  const hang = 7;
  for (let i = 0; i < hang; i++) for (const [o, paper] of [[0, true], [0.5, false]]) {
    const a = ((i + o) / hang) * TAU + 0.12, [x, y, z] = path(a);
    if (paper) k.with({ layer: L.cloth, tint: [1.5, 1.48, 1.42], moss: 0, age: 0, part: PART.cloth }, () => k.at(x + Math.sin(a) * thick * 0.8, 0, z + Math.cos(a) * thick * 0.8, 0, a, 0, () => paperStrip(k, 0, y, 0, thick, 0.5, 0, 0.1)));
    else if (k.lod < 2) k.with({ layer: L.straw, tint: [1.12, 1.04, 0.92], moss: 0, age: 0 }, () => tassel(k, x + Math.sin(a) * 0.05, y - thick * 0.5, z + Math.cos(a) * 0.05, 0.36));
  }
  carpet(k);
}

/** Rough standing stone with a dressed panel: the name of the junction in deep letters, moss on its shoulders. */
export function waystone(k) {
  const r = k.r, tilt = -0.03;
  k.at(0, 0.56, 0, tilt, 0, 0.02, () => {
    k.with({ layer: L.granite, tint: [0.86, 0.85, 0.8], moss: 0.66, age: 0 }, () => k.block(0.64, 1.6, 0.36, { bevel: 0.1, sub: 0.07, chips: 0.12, amp: 0.03, freq: 2.3, taper: 0.7 }));
    k.with({ layer: L.granite, tint: [0.98, 0.96, 0.9], moss: 0.1, age: 0, part: PART.text }, () => k.at(0, 0.13, 0.156, -0.034, 0, 0, () => k.at(0, 0, 0, 0, 0, Math.PI / 2, () => k.plate([[-0.42, -0.105], [0.40, -0.112], [0.435, -0.06], [0.44, 0.05], [0.40, 0.108], [-0.42, 0.11]], 0.03, { bevel: 0.008, label: [-1.16, -0.1, 0.42, 0.1] }))));
  });
  for (let i = 0; i < 7; i++) k.cushion(r.range(-0.18, 0.18), 1.335 + r.range(-0.01, 0.015), r.range(-0.1, 0.08), r.range(0.05, 0.11), r.range(0.02, 0.04));
  k.leaf(0.09, 1.372, 0.04, 0.05, FALLEN[1]); k.leaf(-0.12, 1.366, -0.02, 0.045, FALLEN[2]);
  footStones(k, 8, 0.36, 0.17);
}
