// Foliage close up: every needle, scale leaf and bamboo leaf is a small mesh. The models are photographed into two texture arrays:
//   twigs   single sprays, about 0.6 x 0.8 m, used close to the camera
//   boughs  whole branches, 1 x 2 m with the stem along the picture: fronds seen from above and curtains that hang below a branch, seen from the side
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial } from '../../../core/bake.js';
import { lerp, noise2, rng, smoothstep } from '../../../core/rng.js';
import { MeshWriter, limb, tube } from './mesh.js';
import { add, along, cross, mad, mix, mul, norm, rotate, sideOf, sub } from './vec.js';
import { bakeOcclusion } from './occlusion.js';

export const TWIG = { w: 0.62, h: 0.8, size: 512 };
export const BOUGH = { w: 1.0, h: 2.0, size: 512 };
/** Where the stem of a curtain runs, measured from the lower edge of the picture. */
export const CURTAIN_STEM = 0.84;
/** Texture layers. Everything from DEAD on is dry and lets no light through. */
export const TWIGS = { sugi: [0, 1, 2, 3], hinoki: [4, 5], fir: [6, 7], bamboo: [8, 9, 10], litter: [11], strewn: [12] };
export const BOUGHS = { sugi: { frond: [0, 1], curtain: [2, 3] }, hinoki: { frond: [4, 5], curtain: [6] }, fir: { frond: [7, 8], curtain: [9] }, bamboo: { frond: [10, 11] }, core: [12], dead: [13] };
export const DEAD = { twigs: 11, boughs: 13 };
const Z = [0, 0, 1], T = [1, 0, 0, 1], GOLD = 2.399963;

const wood = (w, path, r0, r1, col, sides = 5) => tube(w, path, { radius: t => lerp(r0, r1, t), sides, color: () => [...col, 0.8] });
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/** Tapered, slightly curved needle: three triangles. */
function needle(w, p, dir, bend, side, length, width, c0, c1, ao) {
  const n0 = norm(cross(side, dir)), n = n0[2] < 0 ? mul(n0, -1) : n0, m = mad(p, dir, length * 0.55), tip = mad(m, norm(add(dir, bend)), length * 0.5), h = width * 0.5, cm = mix(c0, c1, 0.5);
  const a = w.vert(mad(p, side, -h), n, 0, 0, [...c0, ao], T), b = w.vert(mad(p, side, h), n, 1, 0, [...c0, ao], T), c = w.vert(mad(m, side, h * 0.85), n, 1, 0.5, [...cm, ao], T), d = w.vert(mad(m, side, -h * 0.85), n, 0, 0.5, [...cm, ao], T), e = w.vert(tip, n, 0.5, 1, [...c1, 1], T);
  w.quad(a, b, c, d); w.tri(d, c, e);
}
/** The same for pictures taken from further away: one triangle. */
function sliver(w, p, dir, side, length, width, c0, c1, ao) {
  const n0 = norm(cross(side, dir)), n = n0[2] < 0 ? mul(n0, -1) : n0, h = width * 0.6; w.tri(w.vert(mad(p, side, -h), n, 0, 0, [...c0, ao], T), w.vert(mad(p, side, h), n, 1, 0, [...c0, ao], T), w.vert(mad(p, dir, length), n, 0.5, 1, [...c1, 1], T));
}
/** Position and directions along a shoot. The directions are only taken at a few places, needles in between share them. */
const FRAMES = 6;
function frames(path) { return Array.from({ length: FRAMES }, (_, i) => { const t = (i + 0.5) / FRAMES, d = norm(sub(along(path, t + 0.08), along(path, t - 0.08))), s = sideOf(d); return { d, s, u: cross(s, d), z: norm(cross(d, Z)) }; }); }

// ---- Japanese cedar: round shoots, awl-shaped needles in spirals that curve towards the tip ----
const FINE = { density: 360, needle: 1, tone: 1 }, COARSE = { density: 170, needle: 1.6, tone: 1, far: true }; // the coarse one is for boughs, which are photographed from further away
const SUGI = { root: [0.036, 0.055, 0.021], tip: [0.064, 0.096, 0.031], fresh: [0.125, 0.158, 0.040] };
function sugiShoot(w, r, path, length, young, { density, needle: size, tone, colors = SUGI, far = false } = FINE) {
  const n = Math.max(6, Math.round(length * density)), at = frames(path), hue = r.gauss() * 0.12; wood(w, path, 0.0016 * size, 0.0008 * size, [0.075, 0.07, 0.03], 3);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, p = along(path, t), { d, s, u } = at[Math.floor(t * FRAMES)], a = i * GOLD, rad = add(mul(s, Math.cos(a)), mul(u, Math.sin(a)));
    const L = r.range(0.0125, 0.0185) * size * (1 - 0.45 * smoothstep(0.75, 1, t)) * (0.75 + 0.25 * smoothstep(0, 0.15, t)), dir = norm(add(mul(d, 0.62), mul(rad, 0.78))), side = norm(cross(dir, add(rad, [0.01, 0.02, 0])));
    const g = smoothstep(0.35, 1, t) * young + r.range(-0.12, 0.12), k = (0.72 + 0.4 * r()) * (1 + hue) * tone, c0 = shade(colors.root, k), c1 = shade(mix(colors.tip, colors.fresh, g), k);
    const ao = 0.55 + 0.35 * (rad[2] * 0.5 + 0.5); if (far) sliver(w, p, dir, side, L, 0.0034 * size, c0, c1, ao); else needle(w, p, dir, mul(d, 0.75), side, L, 0.0034 * size, c0, c1, ao);
  }
}
function sugiSpray(w, r, o) {
  const H = TWIG.h, axis = limb([0, 0.004, 0], [r.gauss() * 0.06, 1, 0], H * o.reach, { segments: 10, wander: 0.13, rnd: r }), n = Math.round(o.laterals); wood(w, axis, 0.0046, 0.0014, [0.085, 0.066, 0.04]);
  for (let i = 0; i < n; i++) {
    const t = 0.05 + 0.93 * ((i + r() * 0.7) / n), p = along(axis, t), d = norm(sub(along(axis, t + 0.05), along(axis, t - 0.05))), sg = i % 2 ? 1 : -1;
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)), 0.7), L = o.spread * env * r.range(0.5, 1.15) + 0.04, ang = sg * r.range(0.5, 0.95) * (1 - t * 0.4), out = norm(add(rotate(d, Z, -ang), [0, 0, r.gauss() * 0.28]));
    const path = limb(p, out, L, { segments: 6, lift: 0.75, wander: 0.18, rnd: r }); sugiShoot(w, r, path, L, o.young);
    const m = Math.round(L / o.subStep); for (let j = 0; j < m; j++) {
      const q = 0.12 + 0.8 * ((j + r() * 0.6) / m), sp = along(path, q), sd = norm(sub(along(path, q + 0.05), along(path, q - 0.05))), sl = r.range(0.028, 0.075) * (1.15 - q * 0.5) * o.sub, sa = (j % 2 ? 1 : -1) * r.range(0.35, 0.75), so = norm(add(rotate(sd, Z, sa), [0, 0, r.gauss() * 0.35]));
      sugiShoot(w, r, limb(sp, so, sl, { segments: 4, lift: 0.5, wander: 0.15, rnd: r }), sl, o.young * 1.15);
    }
  }
  sugiShoot(w, r, axis.slice(-5), H * o.reach * 0.4, o.young);
}

// ---- Hinoki: flat fans of scale leaves, almost fern-like ----
function hinokiSpray(w, r, o) {
  const H = TWIG.h, scale = (path, L, wd, young) => { // flattened branchlet, a chain of small overlapping scales
    const n = Math.max(3, Math.round(L / 0.0034)); for (let i = 0; i < n; i++) { const t = (i + 0.3) / n, p = along(path, t), d = norm(sub(along(path, t + 0.08), along(path, t - 0.08))), s = norm(cross(d, Z)), k = 0.8 + 0.4 * r(), g = smoothstep(0.3, 1, t) * young; needle(w, mad(p, Z, (i % 2) * 0.0006), norm(add(d, mul(s, (i % 2 ? 1 : -1) * 0.38))), mul(d, 0.4), s, 0.0052, wd * (1 - 0.4 * t), shade([0.034, 0.056, 0.018], k), shade(mix([0.058, 0.088, 0.024], [0.115, 0.145, 0.034], g), k), 0.9); } };
  const branch = (p, d, L, order, z) => {
    const path = limb(p, d, L, { segments: 5, lift: order ? 0.2 : 0, wander: 0.08, rnd: r }); if (order < 2) wood(w, path, order ? 0.0013 : 0.0036, 0.0008, [0.085, 0.066, 0.036], 3); scale(path, L, order < 2 ? 0.0046 : 0.0038, order > 1 ? 1 : 0.5);
    if (order >= 3) return; const step = [0.035, 0.0135, 0.0072][order], n = Math.floor(L / step);
    for (let i = 1; i < n; i++) { const t = i / n, sd = norm(sub(along(path, t + 0.06), along(path, t - 0.06))), sg = i % 2 ? 1 : -1, env = order ? Math.sin(Math.PI * (0.2 + 0.8 * t)) ** 0.8 : Math.sin(Math.PI * (0.14 + 0.86 * t)) ** 0.75, sl = [o.spread, 0.066, 0.018][order] * env * r.range(0.7, 1.12); if (sl < 0.006) continue; branch(along(path, t), norm(add(rotate(sd, Z, -sg * r.range(0.72, 0.95)), [0, 0, z * 0.2 + r.gauss() * 0.1])), sl, order + 1, z); }
  };
  branch([0, 0.004, 0], norm([r.gauss() * 0.05, 1, 0]), H * o.reach, 0, 0);
}

// ---- Momi fir: stiff shoots with two ranks of flat needles ----
function firShoot(w, r, path, L, young, { density = 300, needle: size = 1, tone = 1, far = false } = {}) {
  wood(w, path, 0.0019 * size, 0.001 * size, [0.1, 0.075, 0.045], 3); const n = Math.round(L * density), at = frames(path);
  for (let i = 0; i < n; i++) for (const sg of [-1, 1]) {
    const t = (i + r()) / n, p = along(path, t), { d, z } = at[Math.min(FRAMES - 1, Math.floor(t * FRAMES))], s = mul(z, sg), lay = r(), dir = norm(add(add(mul(d, 0.55 + 0.3 * smoothstep(0.8, 1, t)), s), mul(Z, (lay - 0.35) * 0.75)));
    const L2 = r.range(0.017, 0.025) * size * (1 - 0.4 * smoothstep(0.86, 1, t)), k = (0.75 + 0.45 * r()) * tone, g = young * smoothstep(0.4, 1, t), side = norm(cross(dir, Z)), c0 = shade([0.030, 0.05, 0.022], k), c1 = shade(mix([0.044, 0.07, 0.029], [0.1, 0.13, 0.04], g), k), ao = 0.62 + 0.38 * lay; if (far) sliver(w, p, dir, side, L2, 0.0024 * size, c0, c1, ao); else needle(w, p, dir, mul(d, 0.25), side, L2, 0.0019 * size, c0, c1, ao);
  }
}
function firSpray(w, r, o) {
  const H = TWIG.h, axis = limb([0, 0.004, 0], [r.gauss() * 0.04, 1, 0], H * o.reach, { segments: 8, wander: 0.05, rnd: r }); wood(w, axis, 0.0045, 0.0018, [0.105, 0.085, 0.06]); firShoot(w, r, axis, H * o.reach, 1);
  const n = o.pairs; for (let i = 0; i < n; i++) for (const sg of [-1, 1]) { const t = 0.08 + 0.84 * ((i + 0.25 * r()) / n), L = o.spread * (1 - t * 0.72) * r.range(0.8, 1.1) + 0.03, d = norm(sub(along(axis, t + 0.05), along(axis, t - 0.05))), path = limb(along(axis, t), norm(add(rotate(d, Z, -sg * r.range(0.85, 1.05)), [0, 0, r.gauss() * 0.07])), L, { segments: 5, lift: 0.12, wander: 0.06, rnd: r }); firShoot(w, r, path, L, 1);
    const m = Math.floor(L / 0.085); for (let j = 1; j <= m; j++) for (const s2 of [-1, 1]) { if (r() < 0.15) continue; const q = j / (m + 1), sl = L * 0.42 * (1 - q * 0.6) * r.range(0.7, 1.1); if (sl < 0.02) continue; const sd = norm(sub(along(path, q + 0.05), along(path, q - 0.05))); firShoot(w, r, limb(along(path, q), norm(add(rotate(sd, Z, -s2 * r.range(0.75, 1)), [0, 0, r.gauss() * 0.08])), sl, { segments: 3, wander: 0.05, rnd: r }), sl, 1); } }
}

// ---- Bamboo: hair-thin twigs, each ends in a small hand of lance-shaped leaves ----
export function bambooLeaf(w, p, dir, nrm, L, wd, col, seed, curl) {
  const n = 7, side = norm(cross(dir, nrm)); let c = p, d = dir; const rows = [];
  for (let i = 0; i <= n; i++) { const t = i / n, half = wd * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + Math.pow(t, 0.72) * 0.94)), 0.85) * (i === n ? 0 : 1), nn = norm(cross(side, d)), k = 0.86 + 0.28 * Math.sin(seed + t * 3); const cc = shade(mix(col, [0.17, 0.165, 0.07], smoothstep(0.86, 1, t) * 0.6), k);
    rows.push([-1, 0, 1].map(x => w.vert(add(mad(c, side, x * half), mul(nn, Math.abs(x) * half * 0.35)), norm(add(nn, mul(side, -x * 0.35))), x * 0.5 + 0.5, t, [...(x ? cc : shade(cc, 1.3)), 1], T))); c = mad(c, d, L / n); d = norm(add(d, mul(nrm, -curl / n))); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) w.quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
}
function bambooSpray(w, r, o) {
  const H = TWIG.h, axis = limb([0, 0.004, 0], [r.gauss() * 0.1, 1, 0], H * 0.74, { segments: 9, wander: 0.16, rnd: r }); wood(w, axis, 0.0024, 0.0008, [0.11, 0.115, 0.045], 4);
  const hand = (p, d, count) => { for (let k = 0; k < count; k++) { const a = (k - (count - 1) / 2) * r.range(0.36, 0.52) + r.gauss() * 0.12, dir = norm(add(rotate(d, Z, a), [0, 0, r.range(-0.4, 0.4)])), nz = norm([r.gauss() * 0.4, r.gauss() * 0.4, 1]), n0 = norm(sub(nz, mul(dir, nz[0] * dir[0] + nz[1] * dir[1] + nz[2] * dir[2]))); const dry = r() < 0.05, g = r(), col = dry ? [0.23, 0.17, 0.085] : mix([0.052, 0.084, 0.024], [0.098, 0.132, 0.034], g); bambooLeaf(w, mad(p, dir, 0.006), dir, n0, r.range(0.075, 0.135) * o.leaf, r.range(0.0125, 0.0185) * o.leaf, col, r() * 6, r.range(-0.2, 0.7)); } };
  for (let i = 0; i < o.twigs; i++) { const t = 0.1 + 0.88 * ((i + r() * 0.5) / o.twigs), sg = i % 2 ? 1 : -1, d = norm(sub(along(axis, t + 0.05), along(axis, t - 0.05))), L = r.range(0.07, 0.24) * (1.15 - 0.55 * t), out = norm(add(rotate(d, Z, -sg * r.range(0.5, 1.05)), [0, 0, r.gauss() * 0.3])), path = limb(along(axis, t), out, L, { segments: 4, lift: 0.2, wander: 0.2, rnd: r }); wood(w, path, 0.0012, 0.0006, [0.11, 0.115, 0.045], 3);
    hand(path[path.length - 1], norm(sub(path[4], path[3])), r.int(3, 5)); if (L > 0.12) hand(path[2], norm(add(rotate(d, Z, -sg * 1.2), [0, 0, r.gauss() * 0.3])), r.int(1, 3)); }
  hand(axis[axis.length - 1], [0, 1, 0], 4);
}

// ---- Bare twigs with a few rusty leftovers ----
function deadSpray(w, r, H, thick) {
  const grow = (p, d, L, rad, order) => {
    const path = limb(p, d, L, { segments: 6, wander: 0.24, rnd: r, lift: 0.1 }); wood(w, path, rad, rad * 0.4, shade([0.062, 0.050, 0.039], 0.7 + 0.6 * r()), 5); if (order > 2) return; const n = [15, 6, 3][order];
    for (let i = 0; i < n; i++) { const t = 0.14 + 0.84 * ((i + r()) / n), sg = i % 2 ? 1 : -1, sd = norm(sub(along(path, t + 0.05), along(path, t - 0.05))), sl = L * (order ? 0.42 : 0.4) * (1.1 - 0.7 * t) * r.range(0.45, 1.1); grow(along(path, t), norm(add(rotate(sd, Z, -sg * r.range(0.6, 1.1)), [0, 0, r.gauss() * 0.3])), sl, rad * 0.5, order + 1); if (order === 2 && r() < 0.22) needle(w, along(path, t), norm(add(sd, [r.gauss() * 0.5, r.gauss() * 0.5, 0.2])), [0, 0, 0], sideOf(sd), 0.011 * thick, 0.0018 * thick, [0.06, 0.032, 0.018], [0.1, 0.055, 0.028], 1); }
  };
  grow([0, 0.002, 0], [0.03, 1, 0], H * 0.93, 0.0052 * thick, 0);
}

// ---- What falls down and piles up around a trunk: brown sprays, needles, bark fibres. The lower edge of the picture touches the trunk ----
const RUST = { root: [0.050, 0.026, 0.014], tip: [0.105, 0.056, 0.028], fresh: [0.165, 0.098, 0.050] };
function litterPile(w, r) {
  for (let i = 0; i < 900; i++) {
    const y = TWIG.h * r() ** 1.7 * 0.94, x = (r() - 0.5) * TWIG.w * (0.98 - 0.5 * smoothstep(0.3, 1, y / TWIG.h)), a = r() * 6.283, L = r.range(0.03, 0.15), d = [Math.cos(a), Math.sin(a), r.gauss() * 0.06], z = r() * 0.02, kind = r();
    if (i > 420) { needle(w, [x, y, z], d, [0, 0, 0], norm(cross(d, Z)), r.range(0.012, 0.024), 0.0022, shade(RUST.root, r.range(0.8, 2)), shade(RUST.tip, r.range(0.7, 1.6)), 0.9); continue; } // single needles
    const path = limb([x - d[0] * L * 0.5, y - d[1] * L * 0.5, z], d, L, { segments: 4, wander: 0.35, rnd: r });
    if (kind < 0.62) sugiShoot(w, r, path, L, r(), { density: 260, needle: 1.25, tone: r.range(0.55, 1.35), colors: RUST });
    else if (kind < 0.8) wood(w, path, r.range(0.0014, 0.003), 0.001, shade([0.075, 0.055, 0.04], r.range(0.5, 1.3)), 4);
    else needle(w, path[0], d, [0, 0, 0.1], norm(cross(d, Z)), L, r.range(0.003, 0.008), shade([0.10, 0.062, 0.042], r.range(0.5, 1.2)), shade([0.12, 0.08, 0.055], r.range(0.5, 1.2)), 0.9); // strip of bark
  }
}

/** Dry bamboo leaves and torn sheaths, the same kind of picture. */
function strewnLeaves(w, r) {
  for (let i = 0; i < 330; i++) { const y = TWIG.h * r() ** 1.4 * 0.93, x = (r() - 0.5) * TWIG.w * (0.94 - 0.4 * smoothstep(0.3, 1, y / TWIG.h)), a = r() * 6.283, dir = [Math.cos(a), Math.sin(a), 0], sheath = r() < 0.06, L = sheath ? r.range(0.1, 0.16) : r.range(0.06, 0.12), t = r(); bambooLeaf(w, [x - dir[0] * L * 0.5, y - dir[1] * L * 0.5, 0.004 + r() * 0.02], dir, norm([r.gauss() * 0.35, r.gauss() * 0.35, 1]), L, sheath ? r.range(0.035, 0.05) : r.range(0.009, 0.014), shade(mix([0.085, 0.060, 0.036], [0.215, 0.165, 0.095], t * t), r.range(0.6, 1.1)), r() * 6, r.range(-0.5, 0.7)); }
}

export function twigModel(layer) {
  const w = new MeshWriter(), r = rng(500 + layer * 31);
  if (layer < 4) sugiSpray(w, r, [{ reach: 0.84, laterals: 22, spread: 0.31, subStep: 0.021, sub: 1, young: 0.8 }, { reach: 0.8, laterals: 20, spread: 0.33, subStep: 0.022, sub: 1.1, young: 1 }, { reach: 0.84, laterals: 24, spread: 0.28, subStep: 0.02, sub: 1, young: 0.55 }, { reach: 0.86, laterals: 18, spread: 0.27, subStep: 0.022, sub: 1.1, young: 0.7 }][layer]);
  else if (layer < 6) hinokiSpray(w, r, { reach: 0.9, spread: layer === 4 ? 0.27 : 0.23 });
  else if (layer < 8) firSpray(w, r, { reach: 0.88, spread: layer === 6 ? 0.28 : 0.25, pairs: layer === 6 ? 6 : 7 });
  else if (layer < 11) bambooSpray(w, r, { twigs: [17, 14, 20][layer - 8], leaf: [1, 1.12, 0.92][layer - 8] });
  else if (layer === 11) litterPile(w, r);
  else strewnLeaves(w, r);
  return w;
}

/** Colour variation of foliage: tint 0 = old and bluish, 1 = fresh and yellowish. */
export const TINT_GLSL = /* glsl */`
vec3 leafTint(vec3 c,float t){ return c*mix(vec3(.72,.82,.98),vec3(1.34,1.2,.8),t); }`;

// ---- Whole branches ----
const dirAt = (path, t, e = 0.05) => norm(sub(along(path, t + e), along(path, t - e)));
/** Outline of a frond: narrow at the base, widest at a third, long thin tip. */
const lance = t => smoothstep(-0.08, 0.3, t) * Math.pow(Math.max(1 - t, 0), 0.62) * 1.28;

/** Side shoots of a branch that are thickly set with foliage. shoot(path, length, tone) draws one of them. */
function plume(w, r, path, L, o, tone, shoot) {
  wood(w, path, 0.0034, 0.001, [0.08, 0.062, 0.036], 3); shoot(path.slice(1), L * 0.8, tone);
  const m = Math.floor(L / o.step); for (let j = 0; j < m; j++) {
    const q = o.bare + (0.97 - o.bare) * ((j + r() * 0.6) / m), l = r.range(...o.sub) * (1.15 - 0.65 * q), d = norm(add(rotate(dirAt(path, q), Z, (j % 2 ? 1 : -1) * r.range(...o.angle)), [0, 0, r.gauss() * 0.25]));
    shoot(limb(along(path, q), d, l, { segments: 4, lift: o.curl, wander: 0.14, rnd: r }), l, tone * r.range(0.7, 1.3));
  }
}
/** A branch seen from above: side shoots in two ranks, uneven in length and with gaps, so that light falls through between them. */
function frond(w, r, o, shoot) {
  const axis = limb([0, 0, 0], [r.gauss() * 0.05, 1, 0], BOUGH.h * 0.93, { segments: 10, wander: o.wander, rnd: r }); wood(w, axis, 0.011, 0.0028, [0.06, 0.045, 0.031]);
  for (let i = 0; i < o.shoots; i++) {
    const t = 0.05 + 0.92 * ((i + r() * 0.7) / o.shoots), L = o.reach * lance(t) * r.range(0.45, 1.12) + 0.05; if (r() < o.gap) continue;
    const z = r.range(-0.38, 0.12), dir = norm(add(rotate(dirAt(axis, t), Z, (i % 2 ? 1 : -1) * lerp(o.spread[0], o.spread[1], t) * r.range(0.85, 1.15)), [0, 0, z]));
    plume(w, r, limb(along(axis, t), dir, L, { segments: 6, lift: o.sweep, wander: 0.13, rnd: r }), L, o, 1.05 + z * 1.5 + r.gauss() * 0.1, shoot);
  }
  shoot(axis.slice(-4), BOUGH.h * 0.28, 1.05);
}
/** The same branch from the side: shoots that hang down in uneven tassels and turn up at their tips, and a few short ones on top. */
function curtain(w, r, o, shoot) {
  const x0 = (CURTAIN_STEM - 0.5) * BOUGH.w, axis = limb([x0, 0, 0], [0, 1, 0], BOUGH.h * 0.93, { segments: 10, wander: 0.05, rnd: r }), seed = r.int(0, 999); wood(w, axis, 0.010, 0.0028, [0.06, 0.045, 0.031]);
  for (let i = 0; i < o.tassels; i++) {
    const t = 0.04 + 0.94 * ((i + r()) / o.tassels), group = noise2(t * 9, 3.5, seed), L = o.hang * (0.4 + 0.6 * smoothstep(0.25, 0.75, group)) * (0.55 + 0.45 * lance(t)) * r.range(0.6, 1.15) + 0.04, top = r() < 0.2;
    const dir = norm([top ? 0.5 : -1, r.range(-0.1, 0.5), r.gauss() * 0.4]), l = top ? r.range(0.05, 0.15) : L, path = limb(along(axis, t), dir, l, { segments: 6, lift: 0.3, wander: 0.14, rnd: r });
    plume(w, r, path, l, o, 0.5 + 0.7 * r() + (top ? 0.3 : 0), shoot);
  }
  shoot(axis.slice(-4), BOUGH.h * 0.28, 1);
}
const PLUMES = {
  sugi: { shoots: 56, reach: 0.58, gap: 0.12, spread: [1.0, 0.5], sweep: 0.5, wander: 0.09, step: 0.033, bare: 0.12, sub: [0.05, 0.13], angle: [0.4, 0.85], curl: 0.5, tassels: 74, hang: 0.72 },
  hinoki: { shoots: 50, reach: 0.56, gap: 0.14, spread: [1.0, 0.5], sweep: 0.36, wander: 0.09, step: 0.021, bare: 0.1, sub: [0.04, 0.12], angle: [0.5, 0.9], curl: 0.3, tassels: 66, hang: 0.68 },
  fir: { shoots: 30, reach: 0.54, gap: 0.07, spread: [1.05, 0.8], sweep: 0.12, wander: 0.04, step: 0.05, bare: 0.1, sub: [0.07, 0.19], angle: [0.75, 1.05], curl: 0.08, tassels: 50, hang: 0.55 },
};
/** Foliage of one shoot per species, coarse enough for a picture of a whole branch. */
const SHOOT = {
  sugi: (w, r) => (path, L, tone) => sugiShoot(w, r, path, L, 0.85, { ...COARSE, tone }),
  fir: (w, r) => (path, L, tone) => firShoot(w, r, path, L, 1, { density: 170, needle: 1.35, tone, far: true }),
  hinoki: (w, r) => (path, L, tone) => { // flat branchlets: a chain of overlapping scales with a rank of short ones on both sides
    const n = Math.max(3, Math.round(L / 0.0085)), at = frames(path); for (let i = 0; i < n; i++) { const t = (i + 0.3) / n, p = along(path, t), { d } = at[Math.floor(t * FRAMES)], k = tone * (0.8 + 0.4 * r()), g = smoothstep(0.35, 1, t); for (const sg of [-1, 0, 1]) { const l = sg ? r.range(0.010, 0.020) * (1 - 0.5 * t) : 0.011, dir = sg ? norm(add(rotate(d, Z, -sg * 0.75), [0, 0, r.gauss() * 0.15])) : d; sliver(w, p, dir, norm(cross(dir, Z)), l, 0.0042, shade([0.030, 0.046, 0.017], k), shade(mix([0.050, 0.073, 0.023], [0.100, 0.125, 0.034], g), k), 0.9); } }
  },
};
/** Bamboo branch. Its leaves are larger than in the twig pictures, because this one is used at two thirds of its size. */
function bambooFrond(w, r) {
  const axis = limb([0, 0, 0], [r.gauss() * 0.08, 1, 0], BOUGH.h * 0.84, { segments: 9, wander: 0.13, rnd: r }), N = 15; wood(w, axis, 0.006, 0.002, [0.075, 0.08, 0.035], 4);
  const hand = (p, d, count) => { for (let k = 0; k < count; k++) { const dir = norm(add(rotate(d, Z, (k - (count - 1) / 2) * r.range(0.3, 0.5) + r.gauss() * 0.14), [0, 0, r.range(-0.45, 0.4)])), nz = norm([r.gauss() * 0.45, r.gauss() * 0.45, 1]), n0 = norm(sub(nz, mul(dir, nz[0] * dir[0] + nz[1] * dir[1] + nz[2] * dir[2]))), k2 = r.range(0.7, 1.1); bambooLeaf(w, mad(p, dir, 0.012), dir, n0, r.range(0.17, 0.29), r.range(0.024, 0.036), r() < 0.03 ? [0.13, 0.105, 0.055] : shade(mix([0.050, 0.080, 0.024], [0.098, 0.130, 0.036], r()), k2), r() * 6, r.range(-0.2, 0.7)); } };
  for (let i = 0; i < N; i++) { const t = 0.08 + 0.9 * ((i + r() * 0.6) / N), sg = i % 2 ? 1 : -1, L = r.range(0.14, 0.5) * (1.1 - 0.6 * t), path = limb(along(axis, t), norm(add(rotate(dirAt(axis, t), Z, -sg * r.range(0.5, 1.05)), [0, 0, r.gauss() * 0.3])), L, { segments: 4, lift: 0.2, wander: 0.2, rnd: r }); wood(w, path, 0.003, 0.0014, [0.075, 0.08, 0.035], 3); hand(path[4], norm(sub(path[4], path[3])), r.int(3, 5)); if (L > 0.22) hand(path[2], rotate(dirAt(axis, t), Z, -sg * 1.2), r.int(1, 3)); }
  hand(axis[axis.length - 1], [0, 1, 0], 4);
}
/** The inside of a crown: a tangle of bare twigs and old needles without light. It closes the crown behind the outer branches. */
function coreMass(w, r) {
  const dark = { root: [0.024, 0.032, 0.014], tip: [0.046, 0.062, 0.024], fresh: [0.066, 0.076, 0.028] };
  for (let i = 0; i < 520; i++) { const y = r(), a = r.gauss() * 1.0, x = (r() - 0.5) * 0.84 * (0.55 + 0.45 * Math.sin(Math.PI * y)), L = r.range(0.16, 0.4), d = [Math.sin(a), Math.cos(a) * 0.7, r.gauss() * 0.3]; sugiShoot(w, r, limb([x - d[0] * L * 0.5, 0.12 + y * (BOUGH.h - 0.34), r.gauss() * 0.15], d, L, { segments: 4, wander: 0.2, rnd: r }), L, 0.4, { density: 90, needle: 2.7, tone: r.range(0.45, 1.3), colors: dark, far: true }); }
}
export function boughModel(layer) {
  const w = new MeshWriter(), r = rng(900 + layer * 17);
  if (BOUGHS.dead.includes(layer)) deadSpray(w, r, BOUGH.h, 2);
  else if (BOUGHS.core.includes(layer)) coreMass(w, r);
  else if (BOUGHS.bamboo.frond.includes(layer)) bambooFrond(w, r);
  else { const sp = ['sugi', 'hinoki', 'fir'].find(k => Object.values(BOUGHS[k]).flat().includes(layer)); (BOUGHS[sp].frond.includes(layer) ? frond : curtain)(w, r, PLUMES[sp], SHOOT[sp](w, r)); }
  return w;
}

const LEAF_BAKE = 'void bake(inout Bake b){ b.albedo=vColor.rgb*(.88+.24*vnoise(vPos.xy*420.)); b.ao=vColor.a; }';
/** -> { twigs: { color, normal }, boughs: { color, normal } } */
export function bakeSprays(renderer) {
  const mat = bakeMaterial(LEAF_BAKE), count = Math.max(...Object.values(TWIGS).flat()) + 1, countB = BOUGHS.dead[0] + 1;
  const shoot = (size, n, model, depth, ss) => { const camera = bakeCamera(size.w, size.h, { near: -depth, far: depth, y: size.h / 2 }); return bakeArray(renderer, { width: size.size, height: size.size, layers: n, ss, bleed: 26, layer: i => ({ object: new THREE.Mesh(model(i).build(), mat), camera }) }); };
  const twigs = bakeOcclusion(renderer, shoot(TWIG, count, twigModel, 0.1, 3), { radius: 0.05, gain: 0.2 / (0.05 * TWIG.h), floor: 0 });
  const boughs = bakeOcclusion(renderer, shoot(BOUGH, countB, boughModel, 0.35, 3), { radius: 0.045, gain: 0.7 / (0.045 * BOUGH.h) * 0.8, floor: 0 });
  mat.dispose(); return { twigs, boughs };
}
