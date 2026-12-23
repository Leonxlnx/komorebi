// The Maple Lane in autumn: a tunnel of Japanese maples that turns from gold at the junction over orange and red to wine red at the western fork.
// Tree and ground read the same place, trees carry it in their seed: near crowns, far crowns and impostors all know the seed, so they agree for free.
import { clamp, rng, smoothstep } from '../../core/rng.js';

/** The lane as z over x, one knot every `step` metres from x = east to the west. The lane never turns back, so this is enough. */
export const WAY = { east: -30, step: 20, from: -42, to: -262, z: [-6.9, -3.3, 1.4, 2.9, -1.4, -12.7, -30.3, -40.5, -44.9, -44.9, -44.4, -44, -44] };

/** Codes in the seed of a maple (0..1): FULL marks a tree in full colour, HUE holds the colour, 0 gold, 1/3 orange, 2/3 red, 1 wine. */
export const CODE = { full: 917.3, above: 0.985, hue: 11.9 };

/** Metres from the middle of the lane and the way along it (0 at the junction, 1 at the fork), or null far away. */
export function mapleWay(x, z) {
  const g = (WAY.east - x) / WAY.step; if (g < 0 || g >= WAY.z.length - 1) return null;
  const i = Math.floor(g), a = WAY.z[i], b = WAY.z[i + 1], off = Math.abs(z - a - (b - a) * (g - i)) * WAY.step / Math.hypot(WAY.step, b - a);
  return off > 40 ? null : { off, along: clamp((WAY.from - x) / (WAY.from - WAY.to)) };
}
const HUES = [0.02, 0.3, 0.58, 0.72, 0.95], hueAt = t => { const g = Math.min(3.999, t * 4), i = Math.floor(g); return HUES[i] + (HUES[i + 1] - HUES[i]) * (g - i); };

/** All seeds that show full colour, with their hue. world.js turns the 16 bit seed of a tree into the 0..1 of the shader the same way. */
function colourSeeds() {
  const out = [], fr = v => v - Math.floor(v);
  for (let s = 0; s < 65535; s++) { const f = ((s * 7919) % 65535) / 65535, q = fr(f * CODE.full); if (q > CODE.above + 0.002 && q < 0.998) out.push([s, fr(f * CODE.hue)]); }
  return out;
}

/** Turns the trees beside the lane into maples. Every tree keeps its place, none is added. T: finished tree arrays, sp: numbers of the species. */
export function dressMapleWay(T, sp, seed) {
  const r = rng(seed + 4100), all = colourSeeds(), young = all.filter(([s]) => s % 4 === 1); // sapling number 1 is the young maple
  const seedFor = (list, hue) => { let best = list[0][0], d = 9; for (let k = 0; k < 400; k++) { const [s, h] = list[Math.floor(r() * list.length)], e = Math.abs(h - hue); if (e < d) { d = e; best = s; } if (e < 0.03) break; } return best; };
  let n = 0;
  for (let i = 0; i < T.count; i++) {
    const s = T.species[i]; if (s === sp.bamboo) continue;
    const w = mapleWay(T.x[i], T.z[i]); if (!w || T.x[i] > WAY.from + 6) continue;
    const near = 1 - smoothstep(16, 22, w.off), hue = clamp(hueAt(w.along) + r.gauss() * 0.075, 0.01, 0.97), t = r(); if (r() > near) continue;
    if (s === sp.sapling) { if (T.seed[i] % 2 && t < 0.8) T.seed[i] = seedFor(young, hue); continue; }
    if (t < 0.05 || (s === sp.cedar && w.off > 11 && t < 0.45)) continue; // dark trunks and a little green between the colours
    T.species[i] = sp.maple; n++;
    T.scale[i] = w.off < 8.5 ? r.range(1.16, 1.4) : r.range(0.92, 1.28); // the front row is old and meets above the lane
    if (w.off < 9) T.lean[i] = r.range(0.06, 0.15);
    if (t > 0.13) T.seed[i] = seedFor(all, hue);
  }
  return n;
}
