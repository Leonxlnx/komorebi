// Wooden signs and small things at the side of the lane. Front is +z, origin on the ground.
import { rgb, shade } from './kit.js';
import { L, PART } from './layers.js';

const LEAVES = [rgb(150, 84, 40), rgb(172, 118, 58), rgb(120, 62, 34), rgb(160, 138, 66), rgb(96, 58, 36)].map(c => c.map(v => v / 0.36)); // the cloth layer has an albedo of about .36
export const leafTint = r => shade(LEAVES[Math.floor(r() * LEAVES.length)], 0.75 + r() * 0.5).map(v => Math.min(1.9, v));
const nail = (k, x, y, z, r = 0.006) => { if (k.lod) return; k.with({ layer: L.metal, tint: [0.42, 0.33, 0.27], part: PART.plain, moss: 0 }, () => k.at(x, y, z, Math.PI / 2, 0, 0, () => k.lathe([[r, 0], [r * 0.9, r * 0.35], [0, r * 0.55]], 7))); };
/** Stones packed around the foot of a post. */
export const footStones = (k, n, radius, size) => k.with({ layer: L.rock, moss: 0.55, age: 0 }, () => { for (let i = 0; i < n; i++) { const a = i / n * 6.28 + k.r() * 0.7, s = size * k.r.range(0.65, 1.3), d = radius * k.r.range(0.85, 1.2); k.at(Math.sin(a) * d, -s * 0.12, Math.cos(a) * d, k.r.gauss() * 0.2, k.r() * 6, k.r.gauss() * 0.2, () => k.block(s * 1.25, s * 0.75, s, { bevel: s * 0.3, sub: s * 0.4, chips: 0.8, amp: s * 0.12, freq: 1.6 / s })); } });

/** Roofed notice board of the hero junction: framed honey-brown boards, gabled roof, one post. */
export function signShelter(k) {
  const W = 0.92, D = 0.13, y0 = 1.06, y1 = 1.74, rise = 0.24, slope = rise / (W / 2), r = k.r, gable = x => y1 + rise - Math.abs(x) * slope;
  const honey = { layer: L.board, tint: [0.43, 0.40, 0.265], age: 0.24, moss: 0.1 };
  k.with({ ...honey, tint: [0.40, 0.36, 0.24], age: 0.35, moss: 0.35 }, () => k.at(0, 0.62, -0.005, -Math.PI / 2, 0, 0, () => k.beam(0.125, 0.125, 2.34, { bevel: 0.012, bend: 0.002, seg: 4 })));
  // panel: five upright boards, each cut to the gable line, front and back
  const n = 5, bw = (W - 0.09) / n, zf = D / 2 - 0.014;
  for (const side of [1, -1]) for (let i = 0; i < n; i++) {
    const a = -W / 2 + 0.045 + i * bw + 0.0014, b = a + bw - 0.0028, dy = r.range(-0.003, 0.003), pts = [[a, y0 + 0.02], [b, y0 + 0.02], [b, gable(b) + dy]]; if (a < 0 && b > 0) pts.push([0, gable(0) + dy]); pts.push([a, gable(a) + dy]);
    k.with({ ...honey, tint: shade(honey.tint, r.range(0.84, 1.1)) }, () => k.at(0, 0, side * zf + r.range(-0.0015, 0.0015), 0, side > 0 ? 0 : Math.PI, 0, () => k.plate(side > 0 ? pts : pts.map(([x, y]) => [-x, y]).reverse(), 0.02, { grain: 'y', bevel: 0.0035, label: side > 0 ? [-0.36, 1.27, 0.36, 1.63] : null })));
    for (const y of [y0 + 0.055, y1 - 0.04]) for (const x of [a + 0.03, b - 0.03]) nail(k, x, y, side * (zf + 0.0105), 0.0042);
  }
  // frame around the panel
  k.with({ ...honey, tint: [0.40, 0.37, 0.245] }, () => {
    for (const s of [-1, 1]) k.at(s * (W / 2 - 0.022), (y0 + y1) / 2 - 0.01, 0, -Math.PI / 2, 0, 0, () => k.beam(0.05, D + 0.02, y1 - y0 + 0.07, { bevel: 0.005 }));
    k.at(0, y0, 0, 0, Math.PI / 2, 0, () => k.beam(D + 0.026, 0.055, W + 0.03, { bevel: 0.006 }));
    for (const s of [-1, 1]) for (const z of [-1, 1]) k.timber([0, y1 + rise - 0.012, z * (D / 2 + 0.002)], [s * (W / 2 + 0.03), y1 - 0.028 - 0.03 * slope, z * (D / 2 + 0.002)], 0.022, 0.055, { bevel: 0.004, bend: 0 });
  });
  // roof: purlins, two layers of boards laid from eave to ridge, ridge cap
  const RW = 0.67, RD = 0.23, top = y1 + rise + 0.028, dir = Math.atan(slope), len = RW / Math.cos(dir);
  k.with({ ...honey, tint: [0.42, 0.37, 0.25], age: 0.3 }, () => { for (const x of [-0.42, -0.04, 0.04, 0.42]) k.at(x, gable(x) + 0.012 - (Math.abs(x) < 0.1 ? 0.012 : 0), 0, 0, 0, x < 0 ? dir : -dir, () => k.beam(0.045, 0.04, RD * 2 - 0.05, { bevel: 0.004 })); });
  k.with({ layer: L.board, tint: [0.95, 0.90, 0.84], age: 1, moss: 0.55 }, () => {
    for (const s of [-1, 1]) { const m = 4, w = RD * 2 / m; for (let i = 0; i < m; i++) { const z = -RD + (i + 0.5) * w, l = len + r.range(-0.012, 0.012), up = (i & 1) * 0.011; k.at(s * (l / 2 - 0.004) * Math.cos(dir), top - l / 2 * Math.sin(dir) + up + 0.008, z, 0, s * Math.PI / 2, 0, () => k.at(0, 0, 0, dir, 0, 0, () => k.beam(w + 0.02, 0.017, l, { bevel: 0.004, bend: 0.006, twist: 0.02, seg: 3 }))); } }
    for (const s of [-1, 1]) k.at(s * 0.036, top + 0.022, 0, 0, 0, -s * dir, () => k.beam(0.085, 0.014, RD * 2 + 0.04, { bevel: 0.004 }));
  });
  for (const s of [-1, 1]) { k.at(s * 0.4, top - 0.4 * slope + 0.027, 0, 0, 0, -s * dir, () => { for (let i = 0; i < 4; i++) k.cushion(r.range(-0.22, 0.24), 0, r.range(-0.2, 0.2), r.range(0.014, 0.04), r.range(0.006, 0.013)); for (let i = 0; i < 4; i++) k.leaf(r.range(-0.26, 0.24), 0.004, r.range(-0.2, 0.2), r.range(0.026, 0.042), leafTint(r)); }); }
  footStones(k, 6, 0.15, 0.12);
}

/** Fingerpost: up to three arms, each one its own part so that instances can hide them. */
export function signpost(k) {
  const r = k.r, wood = { layer: L.board, tint: [0.62, 0.55, 0.47], age: 0.8, moss: 0.4 };
  k.with(wood, () => { k.at(0, 0.82, 0, -Math.PI / 2, 0, 0, () => k.beam(0.115, 0.115, 2.36, { bevel: 0.014, seg: 4, twist: 0.02 })); for (const s of [0, 1, 2, 3]) k.at(0, 2.0, 0, 0, s * Math.PI / 2, 0, () => k.at(0, 0.018, 0.03, 0.62, 0, 0, () => k.beam(0.118, 0.012, 0.075, { bevel: 0.003, caps: false }))); });
  const arm = (part, slot, y, yaw, l, h, roll) => k.with({ ...wood, tint: [0.66, 0.61, 0.48], age: 0.62, moss: 0.22, part, slot }, () => k.at(0, y, 0, 0, yaw, roll, () => k.at(l * 0.36, 0, 0.072, 0, 0, 0, () => {
    const a = -l / 2, b = l / 2, q = h / 2, j = () => r.range(-0.004, 0.004); k.plate([[a, -q + j()], [b - h * 0.62, -q + j()], [b, j()], [b - h * 0.62, q + j()], [a, q + j()], [a + 0.012, 0.02], [a - 0.004, -0.03]], 0.028, { bevel: 0.005, label: [a + 0.02, -q, a + 0.02 + h * 8, q], labelBack: [b - h * 5.1, -q * 0.55, b - h * 0.75, q * 0.55] });
    for (const dy of [-0.03, 0.03]) nail(k, -l * 0.36 + 0.012, dy, 0.0145, 0.008);
  })));
  arm(PART.arm1, 0, 1.80, 0, 0.92, 0.155, 0.012); arm(PART.arm2, 1, 1.60, Math.PI, 0.86, 0.15, -0.016); arm(PART.arm3, 2, 1.41, 0.7, 0.72, 0.135, 0.02);
  k.cushion(0.02, 2.045, -0.01, 0.035, 0.012); footStones(k, 5, 0.13, 0.11);
}

/** Granite pillar with the distance in old numerals. */
export function milestone(k) {
  k.with({ layer: L.granite, moss: 0.62, age: 0, tint: [0.92, 0.91, 0.88] }, () => { k.at(0, 0.2, 0, 0.02, 0, -0.025, () => { k.block(0.2, 0.86, 0.17, { bevel: 0.018, sub: 0.07, amp: 0.005, taper: 0.93 }); k.at(0, 0.43, 0, 0, 0, 0, () => k.lathe([[0.13, -0.012], [0.09, 0.02], [0, 0.036]], 16, { shape: a => Math.min(0.94, 0.76 / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)))) })); }); });
  k.with({ layer: L.granite, tint: [1, 0.99, 0.96], moss: 0, age: 0, part: PART.text }, () => k.at(0, 0.3, 0.0835, 0.02 - 0.014, 0, -0.025, () => k.at(0, 0, 0, 0, 0, Math.PI / 2, () => k.plate([[-0.2, -0.062], [0.2, -0.062], [0.2, 0.062], [-0.2, 0.062]], 0.007, { bevel: 0.0035, label: [-0.59, -0.05, 0.21, 0.05] }))));
  k.cushion(0.03, 0.648, -0.02, 0.05, 0.016); footStones(k, 5, 0.17, 0.1);
}

/** Cast iron pillar box, vermilion paint, small plate, sheltering cap. */
export function mailbox(k) {
  const paint = { layer: L.metal, tint: [0.50, 0.082, 0.052], age: 0, moss: 0.2 };
  k.with({ layer: L.granite, moss: 0.6, age: 0, tint: [0.85, 0.85, 0.82] }, () => k.at(0, 0.03, 0, 0, 0, 0, () => k.block(0.56, 0.16, 0.56, { bevel: 0.02 })));
  k.with(paint, () => {
    k.lathe([[0.215, 0.10], [0.215, 0.16, 1], [0.205, 0.17], [0.19, 0.185], [0.182, 0.21, 1], [0.182, 0.95], [0.182, 1.06, 1], [0.2, 1.07], [0.206, 1.085], [0.2, 1.10, 1], [0.186, 1.105], [0.186, 1.18, 1], [0.225, 1.185], [0.232, 1.2], [0.225, 1.215, 1], [0.2, 1.24], [0.15, 1.275], [0.08, 1.295], [0.035, 1.30, 1], [0.035, 1.315], [0.022, 1.335], [0, 1.34]], 30, { crease: 35 });
    k.at(0, 0.99, 0.182, 0, 0, 0, () => { k.block(0.2, 0.035, 0.035, { bevel: 0.006, sub: 0.1, chips: 0.1, amp: 0.001 }); });
    k.at(0, 0.66, 0.175, 0, 0, 0, () => k.block(0.21, 0.3, 0.025, { bevel: 0.006, sub: 0.12, chips: 0.1, amp: 0.001 }));
    k.at(0.075, 0.66, 0.192, Math.PI / 2, 0, 0, () => k.with({ part: PART.metal, layer: L.metal }, () => k.lathe([[0.012, 0], [0.012, 0.008], [0, 0.011]], 10)));
  });
  k.with({ layer: L.cloth, tint: [0.03, 0.03, 0.03], age: 0, moss: 0 }, () => k.at(0, 0.962, 0.185, 0, 0, 0, () => k.block(0.15, 0.016, 0.02, { bevel: 0.002, chips: 0, amp: 0 })));
  k.with({ layer: L.metal, tint: [1.15, 1.12, 1.02], age: 0, moss: 0 }, () => k.at(0, 0.82, 0.181, 0, 0, 0, () => k.block(0.12, 0.06, 0.012, { bevel: 0.003, chips: 0, amp: 0 })));
  k.cushion(-0.06, 1.262, 0.03, 0.05, 0.012);
}

/** Two-plank bench on cut stones. */
export function bench(k) {
  const r = k.r, wood = { layer: L.board, tint: [0.86, 0.78, 0.68], age: 0.85, moss: 0.3 };
  for (const s of [-1, 1]) k.with({ layer: L.granite, moss: 0.6, age: 0, tint: [0.88, 0.87, 0.84] }, () => k.at(s * 0.55, 0.15, 0, 0, s * 0.04, 0, () => k.block(0.2, 0.46, 0.38, { bevel: 0.025, amp: 0.007 })));
  k.with(wood, () => { for (const [z, w] of [[-0.115, 0.2], [0.105, 0.21]]) k.at(0, 0.41, z, 0, Math.PI / 2, r.gauss() * 0.01, () => k.beam(w, 0.062, 1.7 + r.range(-0.02, 0.02), { bevel: 0.01, seg: 4 })); for (const s of [-1, 1]) k.at(s * 0.55, 0.365, 0, 0, 0, 0, () => k.beam(0.09, 0.05, 0.4, { bevel: 0.006 })); });
  for (const x of [-0.55, 0.55]) for (const z of [-0.12, 0.1]) nail(k, x, 0.441, z, 0.009);
  for (let i = 0; i < 5; i++) k.leaf(r.range(-0.75, 0.75), 0.443, r.range(-0.17, 0.17), r.range(0.028, 0.045), leafTint(r)); for (let i = 0; i < 3; i++) k.cushion(r.range(-0.8, 0.8), 0.441, r.sign() * 0.19, r.range(0.02, 0.05), 0.01);
}
