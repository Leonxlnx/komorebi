// Puts foliage on the branches of a tree skeleton. Shared by the conifers and the bamboo.
//   boughs()  pictures of whole branches that lie exactly on the branch paths. All levels of detail draw the same random numbers, so a branch keeps its shape
//   sprays()  single twigs, close to the camera only
import { clamp, lerp, rng, smoothstep } from '../../../core/rng.js';
import { card, strip } from './mesh.js';
import { add, along, cross, mad, mul, norm, sub, UP } from './vec.js';
import { BOUGH, BOUGHS, CURTAIN_STEM } from './sprays.js';

const ASPECT = BOUGH.w / BOUGH.h;
const roll = (v, axis, a) => norm(add(mul(v, Math.cos(a)), mul(cross(axis, v), Math.sin(a)))); // v is perpendicular to axis

/**
 * Per branch: one frond along it, some that fork off, and a curtain that hangs below. From the side this gives thin layers with dark gaps between them, as in a real crown.
 * cfg: { layers: BOUGHS entry, rows, cols, forks (how many), forkRows, forkCols, curtain (rows, 0 = none), every (curtain on every n-th branch), keep(i, b) }
 */
export function boughs(w, T, cfg) {
  const H = T.habit, C = T.crown;
  T.branches.forEach((b, i) => {
    if (cfg.keep && !cfg.keep(i, b)) return; const r = rng(b.seed * 13 + 5), L = b.L, from = H.bare * smoothstep(0.7, 2.4, L), tint = clamp(0.32 + r.gauss() * 0.11 + b.t * 0.18), flex = t => clamp(0.08 + (0.5 * Math.min(1, L / 2.5)) * t * t);
    const cut = (a, e, rows) => Array.from({ length: rows + 1 }, (_, k) => { const s = lerp(a, e, k / rows); return s <= 1 ? along(b.path, s) : mad(along(b.path, 1), norm(sub(along(b.path, 1), along(b.path, 0.9))), (s - 1) * L); });
    const d = norm(sub(along(b.path, 1), along(b.path, from))), sd = norm(cross(d, UP)), len = L * (1.08 - from), wide = r.range(0.92, 1.2) * lerp(1.25, 1, smoothstep(0.8, 2.2, L)), lean = r.gauss() * 0.4;
    strip(w, { path: cut(from, 1.08, cfg.rows), side: roll(sd, d, lean), width: len * ASPECT * H.wide * wide, layer: r.pick(cfg.layers.frond), fold: r.range(...H.fold), cols: cfg.cols, mirror: r() < 0.5, tint: tint + 0.08, normal: C.normal, flex, ao: (p, t) => C.ao(p) * lerp(0.5, 1, smoothstep(0, 0.6, t)) });
    for (let k = 0; k < H.forks; k++) { // side branches, alternately left and right
      const s0 = lerp(0.18, 0.6, (k + r() * 0.8) / H.forks), sg = (k + i) % 2 ? 1 : -1, ang = r.range(0.45, 0.95), l = L * r.range(0.55, 0.8) * (1.12 - 0.45 * s0), sink = H.sink * r.range(0.5, 1.4) * (1 - 0.6 * b.t), tilt = r.gauss() * 0.4 + sg * 0.4, layer = r.pick(cfg.layers.frond), flip = r() < 0.5, k2 = r.gauss() * 0.08, fold = r.range(...H.fold); if (k >= cfg.forks || l < 0.3) continue;
      const base = along(b.path, s0), e = norm(sub(along(b.path, s0 + 0.1), along(b.path, s0 - 0.1))), out = norm(add(mul(e, Math.cos(ang)), mul(sd, sg * Math.sin(ang)))), path = Array.from({ length: cfg.forkRows + 1 }, (_, j) => { const t = j / cfg.forkRows; return add(mad(base, out, l * t), [0, -sink * l * t * t, 0]); });
      strip(w, { path, side: roll(norm(cross(out, UP)), out, tilt), width: l * ASPECT * H.wide * 1.15, layer, fold, cols: cfg.forkCols, mirror: flip, tint: tint + k2, normal: C.normal, flex: t => flex(lerp(s0, 1, t)), ao: (p, t) => C.ao(p) * lerp(0.45, 0.95, smoothstep(0, 0.6, t)) });
    }
    if (H.curtain && cfg.curtain && i % (cfg.every ?? 1) === 0) {
      const up = norm(cross(sd, d)), layer = cfg.layers.curtain[b.seed % cfg.layers.curtain.length], low = len * ASPECT * H.curtain * (1 - 0.55 * b.t);
      strip(w, { path: cut(from * 0.8, 1.02, cfg.curtain), side: roll(up, d, Math.sin(b.seed * 7.1) * 0.35), width: low, layer, stem: CURTAIN_STEM, cols: 1, tint: tint - 0.12, normal: C.normal, flex, ao: (p, t, q) => C.ao(p) * lerp(0.45, 1, smoothstep(0, 0.5, t)) * (q < 0 ? 0.62 : 1) });
    }
  });
}

/** Hangs single sprays on the branches; cfg: { step (m between them), size (length), layers, aspect, rows, cols, keep(i, b), tips } */
export function sprays(w, T, cfg) {
  const H = T.habit;
  T.branches.forEach((b, i) => {
    if (cfg.keep && !cfg.keep(i, b)) return; const r = rng(b.seed * 13 + cfg.salt), L = b.L, from = H.from * Math.min(1, L / 1.6), usable = L * (1 - from), n = Math.max(1, Math.round(usable / cfg.step)), scale = cfg.size * lerp(0.62, 1, smoothstep(0.4, 2.2, L)) * r.range(0.9, 1.1);
    const put = (s, sg, tip) => {
      const p = along(b.path, s), d = norm(sub(along(b.path, s + 0.08), along(b.path, s - 0.08))), sd = norm(cross(d, UP)), out = mul(sd, sg), ang = tip ? 0 : H.splay * r.range(0.7, 1.2) * (1 - 0.35 * s), hang = H.hang * (tip ? 0.35 : r.range(0.55, 1.35)) * lerp(1, 0.35, b.t);
      const dir = norm(add(add(mul(d, Math.cos(ang)), mul(out, Math.sin(ang))), [0, -hang + (tip ? 0.1 : 0), 0])), side = roll(norm(cross(dir, UP)), dir, r.gauss() * 0.5 + sg * 0.35);
      const size = scale * (tip ? 1 : r.range(0.78, 1.12)) * (1 - 0.18 * s), flex = 0.1 + 0.55 * s * s * Math.min(1, L / 2.5);
      card(w, { base: p, dir, side, length: size, width: size * cfg.aspect * r.range(0.95, 1.2), layer: r.pick(cfg.layers), droop: H.droop * r.range(0.6, 1.25) * lerp(1, 0.5, b.t), fold: r.range(...H.fold), rows: cfg.rows, cols: cfg.cols, mirror: r() < 0.5, tint: clamp(0.2 + 0.5 * s + r.gauss() * 0.2 + b.t * 0.15), normal: T.crown.normal, ao: (q, t) => T.crown.ao(q) * lerp(0.58, 1, smoothstep(0, 0.75, t)), flex: t => clamp(flex + 0.35 * t * t) });
    };
    for (let j = 0; j < n; j++) put(from + (1 - from) * ((j + r.range(0.15, 0.85)) / n), (j + i) % 2 ? 1 : -1, false);
    if (cfg.tips !== false) put(0.93, r.sign(), true);
  });
}

/** The upright tip of a conifer: one straight shoot, seen from two sides, and a few short ones that lean away from it. */
export function leader(w, T, { layers, size, aspect, rows, cols, count }) {
  const r = T.rnd(8), base = { layer: layers[0], rows, cols, normal: T.crown.normal, ao: () => 1, flex: t => 0.3 + 0.3 * t, tint: 0.7 }, at = T.axis(T.height - size * 0.72);
  for (const a of [0.4, 0.4 + Math.PI / 2]) card(w, { ...base, base: at, dir: UP, side: [Math.cos(a), 0, Math.sin(a)], length: size, width: size * aspect * 0.62, droop: 0, fold: 0 });
  // side shoots: short ones near the tip, longer ones below
  for (let j = 0; j < count; j++) { const a = j * 2.399963 + 1, low = j / count, out = lerp(0.95, 0.5, low), d = norm([Math.cos(a) * out, 1, Math.sin(a) * out]), s = size * lerp(0.62, 0.3, low); card(w, { ...base, base: T.axis(T.height - size * lerp(1.15, 0.45, low)), dir: d, side: norm(cross(d, UP)), length: s, width: s * aspect, layer: r.pick(layers), droop: 0.35, fold: 0.3 }); }
}

/** Dark, dense pictures around the stem. They end the view into the crown, otherwise the sky glitters through hundreds of tiny gaps. */
export function core(w, T, { count, rows }) {
  const r = T.rnd(31), len = Math.min(4, T.span * 0.36), top = T.crownBase + T.span * 0.72 - len, low = T.crownBase + T.span * 0.06;
  for (let j = 0; j < count; j++) { const t = count > 1 ? j / (count - 1) : 0.4, h = lerp(low, top, t), a = j * 1.9 + r() * 0.6, W = T.crownR * lerp(0.6, 0.34, t); card(w, { base: T.axis(h), dir: UP, side: [Math.cos(a), 0, Math.sin(a)], length: len, width: W, layer: BOUGHS.core[0], droop: 0, fold: 0, rows, cols: 1, normal: (p, n) => T.crown.normal(p, n), ao: () => 0.5, flex: () => 0.03, tint: 0.35 }); }
}
