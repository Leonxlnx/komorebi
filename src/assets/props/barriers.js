// Fences and guard rails in pieces along local z, nominal length 3 m. The lane is on the +x side.
// The post at +z belongs to the last piece only (PART.endpost).
import { noise3 } from './kit.js';
import { L, PART } from './layers.js';
import { footStones, leafTint } from './signs.js';

const Z = 1.5, span = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
const lash = (k, x, y, z, r, turns = 3) => k.with({ layer: L.straw, tint: [0.16, 0.14, 0.12], moss: 0 }, () => { for (let i = 0; i < (k.lod ? 1 : turns); i++) k.at(x, y + (i - (turns - 1) / 2) * 0.009, z, 0.2 * (i & 1 ? 1 : -1), 0, 0.3, () => k.tube(span(k.lod ? 5 : 7, t => [Math.cos(t * 6.283) * r, 0, Math.sin(t * 6.283) * r]), () => turns > 1 ? 0.0055 : 0.0085, 4, { ends: [false, false] })); });

/** Low rail fence: round chestnut posts, two peeled rails, tied with tarred rope. */
export function fence(k) {
  const r = k.r, wood = { layer: L.pole, tint: [0.62, 0.55, 0.47], age: 0.8, moss: 0.34 };
  const post = z => { const lx = r.gauss() * 0.012, lz = r.gauss() * 0.012; k.with(wood, () => k.at(0, 0, z, lz, r() * 6, lx, () => { k.lathe([[0.06, -0.4], [0.06, 0.2], [0.056, 0.7], [0.054, 0.9]], 12, { shape: a => 1 + 0.05 * noise3(Math.sin(a) * 1.5, Math.cos(a) * 1.5, z) }); k.with({ layer: L.end }, () => { const m = k.mark(), n = k.lod ? 7 : 12, c = k.vert(0, 0.925, 0, 0, 1, 0, 0.5, 0.5, 0.3), ids = span(n + 1, t => { const a = t * 6.2832; return k.vert(Math.sin(a) * 0.055, 0.898 + 0.02 * Math.sin(a), Math.cos(a) * 0.055, 0, 1, 0, 0.5 + Math.sin(a) * 0.17, 0.5 + Math.cos(a) * 0.17, 1); }); for (let i = 0; i < n; i++) k.tri(c, ids[i], ids[i + 1]); k.smooth(m, 80); }); })); k.cushion(0, 0.915, z, 0.045, 0.014); k.at(0, 0, z, 0, 0, 0, () => footStones(k, 3, 0.09, 0.075)); };
  post(-Z); k.with({ part: PART.endpost }, () => post(Z));
  for (const y of [0.36, 0.7]) {
    const b = r.gauss() * 0.02, c = r.gauss() * 0.015, ph = r() * 9; k.with(wood, () => k.tube(span(k.lod === 0 ? 10 : 4, t => [0.066 + b * Math.sin(t * 3.1), y + c * Math.sin(t * 3.1 + 0.6), -Z - 0.06 + t * (2 * Z + 0.12)]), (t, a) => 0.041 + 0.004 * Math.sin(t * 7 + ph) + 0.003 * noise3(t * 9, Math.sin(a), ph), 10, {}));
    lash(k, 0.03, y, -Z, 0.082); k.with({ part: PART.endpost }, () => lash(k, 0.03, y, Z, 0.082));
  }
  for (let i = 0; i < 3; i++) k.cushion(0.066, 0.738, r.range(-1.3, 1.3), 0.034, 0.012, { squash: 2.4 });
}

/** Open bamboo lattice (yotsume): three rails, uprights in front and behind, black knots. */
export function bambooFence(k) {
  const r = k.r, far = k.lod === 2 ? 1.8 : 1 /* canes thinner than a pixel would flicker */, cane = () => { const v = r.range(0.8, 1.15); return { layer: L.pole, tint: [1.02 * v, 0.98 * v, 0.70 * v], age: 0.5, moss: 0.12 }; };
  const stick = (a, b, rad) => k.with(cane(), () => { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), nodes = Math.max(2, Math.round(l / 0.24)), P = [], R = [], cut = k.lod === 0; for (let i = 0; i < (cut ? nodes : 1); i++) for (const [t, q] of cut ? [[0.05, 0.96], [0.5, 0.94], [0.96, 1.12]] : [[0, 1]]) { P.push((i + t) / (cut ? nodes : 1)); R.push(q); } P.push(1); R.push(1); k.tube(P.map(t => a.map((v, i) => v + (b[i] - v) * t)), (t, x, j) => rad * (R[j] ?? 1), 7, { uvAround: 0.06, crease: 80, end: L.end }); });
  const post = z => k.with({ layer: L.pole, tint: [0.45, 0.40, 0.35], age: 0.6, moss: 0.4 }, () => { k.at(0, 0, z, 0, r() * 6, 0, () => k.lathe([[0.05, -0.4], [0.047, 0.86, 1], [0.03, 0.885], [0, 0.89]], 12)); k.at(0, 0, z, 0, 0, 0, () => footStones(k, 3, 0.08, 0.07)); });
  post(-Z); k.with({ part: PART.endpost }, () => post(Z));
  for (const y of [0.17, 0.45, 0.73]) stick([0, y, -Z], [0, y + r.gauss() * 0.006, Z], 0.0155 * far);
  const n = k.lod === 2 ? 6 : 11; for (let i = 0; i < n; i++) { const z = -Z + 3 * (i + 0.5) / n, x = i & 1 ? 0.03 : -0.03, tilt = r.gauss() * 0.012; stick([x, -0.15, z - tilt], [x, 0.80 + r.range(-0.015, 0.02), z + tilt], 0.0135 * far); if (k.lod === 0) for (const y of [0.17, 0.45, 0.73]) lash(k, x / 2, y, z, 0.031, 1); }
}

/** Old steel guard rail: rolled W profile on pipe posts, bolts, dents, faded reflectors. */
export function guardrail(k) {
  const r = k.r, steel = { layer: L.metal, tint: [0.78, 0.79, 0.78], age: 0, moss: 0.16 }, prof = [[0.0, 0.155], [0.022, 0.150], [0.076, 0.105], [0.080, 0.080], [0.076, 0.055], [0.024, 0.014], [0.018, 0], [0.024, -0.014], [0.076, -0.055], [0.080, -0.080], [0.076, -0.105], [0.022, -0.150], [0.0, -0.155]], P = k.lod === 2 ? prof.filter((_, i) => i % 2 === 0) : prof;
  k.with(steel, () => k.loft(k.lod === 0 ? 10 : k.lod === 1 ? 3 : 1, s => { const z = -Z - 0.02 + s * (2 * Z + 0.04), d = 0.018 * noise3(s * 4, 1, 3) * Math.sin(s * Math.PI), front = P.map(([x, y]) => [0.085 + x + d * (1 + y * 4), 0.66 + y + d * 0.3, z]); return [...front, ...P.map(([x, y]) => [0.081 + x + d * (1 + y * 4), 0.66 + y + d * 0.3, z]).reverse()]; }, { smooth: true, wear: 0.2 }));
  const post = z => { k.with({ ...steel, tint: [0.70, 0.71, 0.70] }, () => { k.at(0, 0, z, r.gauss() * 0.012, 0, r.gauss() * 0.02, () => { k.lathe([[0.057, -0.5], [0.057, 0.84, 1], [0.05, 0.868], [0, 0.875]], 16); }); k.at(0.066, 0.66, z, 0, 0, 0, () => k.block(0.045, 0.27, 0.07, { bevel: 0.006, sub: 0.2, chips: 0, amp: 0 })); });
    if (k.lod < 2) k.with({ ...steel, tint: [0.5, 0.42, 0.36] }, () => { for (const [y, x] of [[0.66, 0.103]]) k.at(x, y, z + 0.0, 0, 0, -Math.PI / 2, () => k.lathe([[0.018, 0], [0.018, 0.006], [0.012, 0.014], [0, 0.017]], 8)); });
    k.at(0, 0.02, z, 0, 0, 0, () => { k.cushion(0.06, -0.01, 0.02, 0.07, 0.02); }); };
  post(-Z); k.with({ part: PART.endpost }, () => { post(Z); });
  k.with({ layer: L.cloth, tint: [1.0, 0.42, 0.08], moss: 0, age: 0 }, () => k.at(0.108, 0.66, 0, 0, 0, 0, () => k.block(0.012, 0.045, 0.075, { bevel: 0.003, sub: 0.2, chips: 0, amp: 0 })));
  if (k.lod === 0) for (let i = 0; i < 3; i++) k.leaf(r.range(-0.05, 0.2), 0.012, r.range(-1.4, 1.4), 0.04, leafTint(r));
}
