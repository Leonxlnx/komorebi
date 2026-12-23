// The plant atlas: 512 px layers, each divided into cells. A cell holds one modelled leaf, pinna, frond, twig tip or seed head.
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial } from '../../core/bake.js';
import { rng } from '../../core/rng.js';
import { Model, SHAPES, FERNS, pinna, frond, whorl, shoot, spray, sod, turf, seedHead, leafSkin, stemSkin, place } from './model.js';
import { drawUmbel } from './lily.js';
import { drawPlume, drawFarSusuki } from './susuki.js';

export const SIZE = 512;
const PAD = 5;
const { PI, cos, abs, pow, exp } = Math;
const bump1 = (a, c, w) => exp(-pow((a - c) / w, 2));

// Leaf greens are linear albedo. a dark side, b light side, v veins.
const SKIN = {
  shield: { a: [0.02, 0.046, 0.02], b: [0.046, 0.086, 0.027], v: [0.075, 0.1, 0.036], vein: [5, 1.6, 0.35, 0], look: [0.3, 0.12, 0.05, 0.09], twig: [0.075, 0.062, 0.022], bump: 1.4 },
  sword: { a: [0.017, 0.042, 0.016], b: [0.04, 0.075, 0.021], v: [0.065, 0.09, 0.03], vein: [26, 3.2, 0.4, 0], look: [0.25, 0.15, 0.08, 0.09], twig: [0.07, 0.055, 0.02], bump: 1.4 },
  lady: { a: [0.044, 0.082, 0.017], b: [0.08, 0.128, 0.027], v: [0.1, 0.14, 0.04], vein: [5, 1.6, 0.3, 0], look: [0.25, 0.1, 0.04, 0.09], twig: [0.09, 0.09, 0.03], bump: 1.3 },
  hosta: { a: [0.03, 0.062, 0.019], b: [0.064, 0.108, 0.027], v: [0.08, 0.12, 0.036], vein: [7, 0, 1, 1], look: [0.3, 0.5, 0.1, 0.05], bump: 5, wear: [0.55, 0, 3] },
  hostaOld: { a: [0.036, 0.062, 0.017], b: [0.08, 0.108, 0.025], v: [0.1, 0.12, 0.034], vein: [7, 0, 1, 1], look: [0.4, 0.75, 0.1, 0.05], bump: 5, wear: [1, 0.55, 4] },
  serrate: { a: [0.029, 0.058, 0.015], b: [0.068, 0.105, 0.023], v: [0.11, 0.135, 0.05], vein: [9, 3.4, 1, 0], look: [0.4, 0.55, 0.08, 0.05], bump: 4, wear: [0.5, 0, 3] },
  serrateOld: { a: [0.036, 0.058, 0.013], b: [0.085, 0.105, 0.021], v: [0.12, 0.13, 0.045], vein: [9, 3.4, 1, 0], look: [0.5, 0.8, 0.12, 0.05], bump: 4, wear: [1, 0.45, 5] },
  bramble: { a: [0.026, 0.052, 0.015], b: [0.06, 0.09, 0.021], v: [0.095, 0.11, 0.05], vein: [8, 2.8, 1, 0], look: [0.4, 0.6, 0.18, 0.045], twig: [0.075, 0.055, 0.025], bump: 3.5, wear: [0.6, 0.12, 4] },
  aucuba: { a: [0.014, 0.036, 0.012], b: [0.034, 0.066, 0.017], v: [0.06, 0.092, 0.028], vein: [7, 2.4, 0.5, 0], look: [0.3, 0.3, 0.06, 0.07], bump: 3 },
  sasa: { a: [0.028, 0.058, 0.016], b: [0.06, 0.096, 0.023], v: [0.08, 0.115, 0.033], vein: [6, 0, 0.6, 1], look: [0.25, 0.2, 0, 0.07], bump: 2 },
  ivy: { a: [0.015, 0.032, 0.009], b: [0.04, 0.064, 0.015], v: [0.15, 0.175, 0.085], vein: [5, 0.78, 0.6, 2], look: [0.5, 0.3, 0.1, 0.022], bump: 3 },
  azalea: { a: [0.02, 0.043, 0.012], b: [0.056, 0.084, 0.019], v: [0.075, 0.1, 0.035], vein: [5, 2, 0.4, 0], look: [0.3, 0.2, 0.05, 0.1], twig: [0.07, 0.05, 0.03], bump: 1.5 },
  viburnum: { a: [0.036, 0.072, 0.016], b: [0.084, 0.126, 0.025], v: [0.12, 0.15, 0.05], vein: [8, 2.6, 0.8, 0], look: [0.35, 0.4, 0.05, 0.05], twig: [0.07, 0.055, 0.03], bump: 2.2 },
  weed: { a: [0.04, 0.078, 0.016], b: [0.088, 0.135, 0.026], v: [0.13, 0.16, 0.055], vein: [6, 2.2, 0.6, 0], look: [0.35, 0.4, 0.05, 0.05], bump: 2.5 },
  plantain: { a: [0.04, 0.074, 0.017], b: [0.085, 0.125, 0.026], v: [0.12, 0.155, 0.05], vein: [2.5, 0, 0.9, 1], look: [0.35, 0.5, 0.05, 0.05], bump: 3 },
  cordate: { a: [0.03, 0.062, 0.016], b: [0.068, 0.108, 0.024], v: [0.12, 0.15, 0.06], vein: [5, 0.7, 0.8, 2], look: [0.4, 0.4, 0.08, 0.018], bump: 3 },
  bladeFresh: { a: [0.036, 0.072, 0.022], b: [0.08, 0.122, 0.04], v: [0.105, 0.142, 0.052], vein: [3, 0, 0.5, 1], look: [0.25, 0.1, 0, 0.12], bump: 2 },
  bladeYellow: { a: [0.066, 0.082, 0.03], b: [0.122, 0.13, 0.058], v: [0.155, 0.156, 0.08], vein: [3, 0, 0.5, 1], look: [0.35, 0.3, 0.05, 0.12], bump: 2 },
  bladeDry: { a: [0.14, 0.098, 0.043], b: [0.29, 0.215, 0.1], v: [0.33, 0.25, 0.13], vein: [3, 0, 0.6, 1], look: [0.6, 0.2, 0.1, 0.12], bump: 2 },
  bladeSedge: { a: [0.022, 0.046, 0.012], b: [0.052, 0.082, 0.02], v: [0.07, 0.1, 0.03], vein: [2, 0, 0.7, 1], look: [0.25, 0.1, 0.05, 0.12], bump: 2 },
  seed: { a: [0.105, 0.085, 0.045], b: [0.2, 0.168, 0.098], v: [0.24, 0.2, 0.125], look: [0.5, 0, 0.1, 0.1], twig: [0.15, 0.13, 0.05], bump: 1 },
  lily: { a: [0.15, 0.004, 0.006], b: [0.29, 0.009, 0.01], v: [0.33, 0.016, 0.014], vein: [2, 0, 0.3, 1], look: [0.25, 0, 0, 0.1], twig: [0.2, 0.006, 0.01], bump: 1.5 },
  plume: { a: [0.2, 0.18, 0.155], b: [0.37, 0.35, 0.325], v: [0.37, 0.35, 0.325], look: [0.3, 0, 0, 0.1], bump: 1 },
  susuki: { a: [0.075, 0.08, 0.026], b: [0.19, 0.165, 0.07], v: [0.22, 0.19, 0.09], vein: [1, 0, 0.3, 1], look: [0.3, 0, 0, 0.12], twig: [0.24, 0.225, 0.2], bump: 1.5 },
  moss: { a: [0.026, 0.044, 0.011], b: [0.078, 0.103, 0.024], v: [0.09, 0.115, 0.032], vein: [1, 0, 0, 0], look: [0.2, 0, 0, 0.2], twig: [0.05, 0.05, 0.015], bump: 0.6 },
};
const STEMS = {
  stemGreen: { a: [0.035, 0.06, 0.015], b: [0.075, 0.105, 0.028], fibre: 0.7 },
  stemTwig: { a: [0.035, 0.026, 0.018], b: [0.12, 0.092, 0.066], fibre: 1, bump: 2.5 },
  stemCane: { a: [0.05, 0.032, 0.02], b: [0.09, 0.075, 0.03], fibre: 0.8 },
  stipe: { a: [0.05, 0.042, 0.015], b: [0.1, 0.09, 0.03], fibre: 0.7, scale: 0.9 },
};

/** Layer plan: every entry is [cell name, skin, x, y, w, h, model options, draw(Model, rng)]. */
function plan() {
  const L = [], col = (names, w, f) => names.map((n, i) => f(n, i, i * w));
  L.push([...col(['bladeFresh', 'bladeYellow', 'bladeDry', 'bladeSedge'], 64, (n, i, x) => ({ name: n, skin: n, x, y: 0, w: 64, h: 512, strip: true })), ...col(['stemGreen', 'stemTwig', 'stemCane', 'stipe'], 64, (n, i, x) => ({ name: n, stem: n, x: 256 + x, y: 0, w: 64, h: 512, strip: true }))]);
  const fernPinna = (sp, name, x, w, dry = 0) => ({ name, skin: sp, x, y: 0, w, h: 512, L: 0.14, W: (0.14 * (w - 6)) / 1004, draw: (M, r) => pinna(M, null, { L: 0.138, W: (0.14 * (w - 10)) / 502 * (FERNS[sp].cut ? 0.97 : 0.8), pairs: FERNS[sp].pinnules, cut: FERNS[sp].cut, dry }, r) });
  L.push(col(['shield0', 'shield1', 'shield2', 'shield3'], 128, (n, i, x) => fernPinna('shield', n, x, 128)));
  L.push([fernPinna('lady', 'lady0', 0, 128), fernPinna('lady', 'lady1', 128, 128), ...col(['sword0', 'sword1', 'sword2', 'sword3'], 64, (n, i, x) => fernPinna('sword', n, 256 + x, 64))]);
  const frondCell = (sp, name, x, seed, dry = 0) => ({ name, skin: sp, x, y: 0, w: 128, h: 512, L: 1, W: 0.123, squeeze: 0.123 / (FERNS[sp].width * 1.02), draw: M => frond(M, FERNS[sp], seed, dry) });
  L.push([fernPinna('shield', 'shieldDry', 0, 128, 0.95), fernPinna('sword', 'swordDry', 128, 64, 0.95), frondCell('shield', 'frondDry', 256, 3, 0.95), frondCell('sword', 'frondSwordDry', 384, 4, 0.9)]);
  L.push([frondCell('shield', 'frondShield0', 0, 1), frondCell('shield', 'frondShield1', 128, 2), frondCell('lady', 'frondLady', 256, 3), frondCell('sword', 'frondSword', 384, 4)]);
  const leaf = (name, skin, x, y, w, h, o) => ({ name, skin, x, y, w, h, L: o.L, W: o.W * 1.05, draw: (M, r) => M.leaf(null, { ...o, L: o.L * 0.985, r: r.range(0.3, 0.7) }) });
  // two sound leaves and two worn ones of the big herbs
  for (const k of [0, 2]) L.push([0, 1].map(i => leaf('hosta' + (k + i), k ? 'hostaOld' : 'hosta', i * 256, 0, 256, 512, { L: 0.24, W: 0.056 - k * 0.003, shape: SHAPES.heart, nu: 12, nv: 48, wave: 0.3 + k * 0.1, waves: 2.3 + i + k * 0.4, fold: 0.35, curl: 0.05 })));
  for (const k of [0, 2]) L.push([0, 1].map(i => leaf('serrate' + (k + i), k ? 'serrateOld' : 'serrate', i * 256, 0, 256, 512, { L: 0.16, W: 0.038 - i * 0.004, shape: i ? SHAPES.elliptic : SHAPES.ovate, teeth: 26 - k * 2, tooth: 0.13, nu: 10, wave: 0.18 + k * 0.08, fold: 0.25, curl: 0.05 })));
  L.push([0, 1, 2, 3].map(i => leaf('bramble' + i, 'bramble', (i % 2) * 256, (i >> 1) * 256, 256, 256, { L: 0.075, W: 0.024 + i * 0.0015, shape: SHAPES.ovate, teeth: 15, tooth: 0.24, nu: 10, wave: 0.2, fold: 0.25, curl: 0.04, dry: i === 3 ? 0.45 : 0 })));
  L.push([0, 1, 2, 3].map(i => leaf('aucuba' + i, 'aucuba', (i % 2) * 256, (i >> 1) * 256, 256, 256, { L: 0.17, W: 0.029 + (i % 2) * 0.004, shape: i % 2 ? SHAPES.elliptic : SHAPES.lance, teeth: i === 2 ? 9 : 7, tooth: 0.13, nu: 10, wave: 0.1, fold: 0.3, curl: 0.03 })));
  L.push([0, 1, 2, 3].map(i => leaf('sasa' + i, 'sasa', i * 128, 0, 128, 512, { L: 0.22, W: 0.021 + (i % 2) * 0.004, shape: SHAPES.lance, nu: 10, nv: 40, wave: 0.12, fold: 0.15, curl: 0.03, dry: [0.28, 0.36, 0.3, 0.52][i] })));
  const ivyR = k => a => 0.42 + 0.56 * bump1(a, 0, 0.42) + (0.33 + 0.05 * k) * (bump1(a, 1.05, 0.34) + bump1(a, -1.05, 0.34)) + 0.12 * (bump1(a, 2.05, 0.4) + bump1(a, -2.05, 0.4)) - 0.3 * bump1(abs(a), PI, 0.35);
  const polar = (name, skin, x, y, s, o) => ({ name, skin, x, y, w: s, h: s, L: o.top + o.low, W: o.half, base: o.low, draw: (M, r) => M.polar(null, { r: r.range(0.3, 0.7), ...o }) });
  L.push([0, 1, 2, 3].map(i => polar('ivy' + i, 'ivy', (i % 2) * 256, (i >> 1) * 256, 256, { L: 0.05, R: ivyR(i), low: 0.018, top: 0.052, half: 0.034, cup: -0.06 })));
  const top = (name, skin, x, y, s, half, draw) => ({ name, skin, x, y, w: s, h: s, L: half * 2, W: half, base: half, draw });
  const small = { L: 0.046, W: 0.0098, shape: SHAPES.obovate, tilt: 0.55 };
  L.push([
    ...[0, 1].map(i => top('azalea' + i, 'azalea', i * 256, 0, 256, 0.052, (M, r) => shoot(M, r, { ...small, n: 11 + i * 2 }))),
    ...[0, 1].map(i => ({ name: 'azaleaSprig' + i, skin: 'azalea', x: i * 256, y: 256, w: 256, h: 256, L: 0.13, W: 0.0625, draw: (M, r) => spray(M, r, { L: 0.105, n: 9 + i * 2, leafL: 0.038, leafW: 0.0088, shape: SHAPES.obovate, ang: 1.05, zig: 0.03, twigW: 0.011, fan: 4 + i }) })),
  ]);
  L.push([0, 1, 2, 3].map(i => ({ name: 'sod' + i, skin: i === 1 ? 'bladeYellow' : i === 3 ? 'bladeSedge' : 'bladeFresh', x: (i % 2) * 256, y: (i >> 1) * 256, w: 256, h: 256, L: 0.12, W: 0.0625, draw: (M, r) => sod(M, r, { L: 0.118, W: 0.06, n: [74, 64, 60, 60][i], dead: [0.1, 0.25, 0.15, 0.12][i], w: 0.0016 }) })));
  L.push([0, 1, 2, 3].map(i => top('turf' + i, ['bladeFresh', 'bladeYellow', 'bladeFresh', 'bladeSedge'][i], (i % 2) * 256, (i >> 1) * 256, 256, 0.1, (M, r) => turf(M, r, { half: 0.1, n: [330, 290, 250, 300][i], w: 0.0011, dead: [0.12, 0.25, 0.3, 0.12][i] }))));
  const cloverR = a => 0.98 * pow(abs(cos(a * 1.5)), 0.32) * (1 - 0.13 * bump1(((a + PI * 3) % (PI * 2 / 3)) - PI / 3, 0, 0.12));
  L.push([
    polar('clover', 'weed', 0, 0, 256, { L: 0.012, R: cloverR, low: 0.0125, top: 0.0125, half: 0.0125, cup: 0.12 }),
    polar('cordate', 'cordate', 256, 0, 256, { L: 0.05, R: a => (0.98 - 0.12 * Math.cos(a * 2 + PI)) * (1 - 0.72 * bump1(abs(a), PI, 0.5)) * (1 + 0.02 * Math.cos(a * 34)) * (0.86 + 0.16 * bump1(a, 0, 0.35)), low: 0.036, top: 0.058, half: 0.048, cup: 0.12 }),
    leaf('plantain', 'plantain', 0, 256, 128, 256, { L: 0.11, W: 0.024, shape: t => (t < 0.22 ? 0.16 + 0.1 * t : SHAPES.elliptic((t - 0.2) / 0.8) + 0.16 * (1 - t)), nu: 8, nv: 30, fold: 0.3, wave: 0.2 }),
    leaf('dandelion', 'weed', 128, 256, 128, 256, { L: 0.13, W: 0.026, shape: t => (0.12 + 0.88 * pow(t, 0.8)) * pow(1 - pow(t, 5), 0.6) * (0.38 + 0.62 * abs(((t * 5.5 + 0.1) % 1) - 0.05)), nu: 6, nv: 70, fold: 0.2, wave: 0.15 }),
    leaf('seedling', 'weed', 256, 256, 128, 256, { L: 0.05, W: 0.0115, shape: SHAPES.elliptic, nu: 8, nv: 20, fold: 0.25 }),
    leaf('weedleaf', 'serrate', 384, 256, 128, 256, { L: 0.07, W: 0.0165, shape: SHAPES.ovate, teeth: 12, tooth: 0.22, nu: 8, fold: 0.25 }),
  ]);
  const star = { n: 9, L: 0.16, W: 0.034, shape: SHAPES.lance, tilt: 0.45, leaf: { teeth: 8, tooth: 0.13, nu: 8 } };
  L.push([
    top('aucubaTop0', 'aucuba', 0, 0, 256, 0.155, (M, r) => whorl(M, r, star)), top('aucubaTop1', 'aucuba', 256, 0, 256, 0.155, (M, r) => whorl(M, r, { ...star, n: 11 })),
    top('serrateTop', 'serrate', 0, 256, 256, 0.15, (M, r) => whorl(M, r, { n: 8, L: 0.15, W: 0.036, shape: SHAPES.ovate, spread: 1.95, tilt: 0.4, leaf: { teeth: 14, tooth: 0.15, nu: 8 } })),
    top('azaleaBush', 'azalea', 256, 256, 256, 0.11, (M, r) => { for (let i = 0; i < 9; i++) { const a = i * 2.4, d = 0.026 * Math.sqrt(i), S = new Model(); shoot(S, r, { n: 9, L: 0.046, W: 0.0098, shape: SHAPES.obovate }); M.append(S, place(cos(a) * d, Math.sin(a) * d, -0.012 * i + 0.05, a, 1, Math.sin(a) * -0.5, cos(a) * 0.5), 1 - i * 0.045); } }),
  ]);
  L.push([0, 1].map(i => ({ name: 'viburnum' + i, skin: 'viburnum', x: i * 256, y: 0, w: 256, h: 512, L: 0.36, W: 0.088, draw: (M, r) => spray(M, r, { L: 0.355, n: 8 + i, leafL: 0.093, leafW: 0.0205, shape: SHAPES.elliptic, ang: 1.02, leaf: { teeth: 14, tooth: 0.16, nu: 6 } }) })));
  L.push([
    ...[0, 1].map(i => ({ name: 'spike' + i, skin: 'seed', x: i * 64, y: 0, w: 64, h: 512, L: 0.16, W: 0.009, draw: (M, r) => seedHead(M, r, { L: 0.156, W: 0.017, dense: true }) })),
    ...[0, 1].map(i => ({ name: 'panicle' + i, skin: 'seed', x: 128 + i * 128, y: 0, w: 128, h: 512, L: 0.2, W: 0.024, draw: (M, r) => seedHead(M, r, { L: 0.195, W: 0.045, dense: false }) })),
    ...[0, 1].map(i => ({ name: 'mossRim' + i, skin: 'moss', x: 384, y: i * 256, w: 128, h: 256, L: 0.03, W: 0.0073, draw: (M, r) => mossShoots(M, r, 0.014, 0.027) })),
  ]);
  L.push([
    ...[0, 1].map(i => ({ name: 'lilySide' + i, skin: 'lily', x: i * 256, y: 0, w: 256, h: 256, L: 0.2, W: 0.103, base: 0.075, draw: M => drawUmbel(M, 5 + i * 8, false) })),
    top('lilyTop', 'lily', 0, 256, 256, 0.103, M => drawUmbel(M, 5, true)),
    ...[0, 1].map(i => leaf('lilyPetal' + i, 'lily', 256 + i * 64, 256, 64, 256, { L: 0.046, W: 0.0048, shape: SHAPES.lance, nu: 8, nv: 40, wave: 0.7, waves: 3.4 + i, fold: 0.2, curl: 0 })),
  ]);
  L.push([
    ...[0, 1].map(i => ({ name: 'plume' + i, skin: 'plume', x: i * 128, y: 0, w: 128, h: 512, L: 0.34, W: 0.042, draw: (M, r) => drawPlume(M, r, { L: 0.335, W: 0.041 }) })),
    { name: 'susukiFar', skin: 'susuki', x: 256, y: 0, w: 256, h: 512, L: 1.72, W: 0.43, draw: M => drawFarSusuki(M, 9, { L: 1.7, W: 0.42 }) },
  ]);
  return L;
}
/** Moss shoots from the side: stems with short pointed leaves all around, close together below, single tips above. */
function mossShoots(M, r, w, h) {
  for (let i = 0; i < 13; i++) {
    const x0 = (r() - 0.5) * w * 0.85, a = r.gauss() * 0.3, H = h * r.range(0.55, 1), n = 26, pts = [0, 1, 2, 3].map(k => [x0 + a * H * pow(k / 3, 1.5), (k / 3) * H * 0.95, i * 0.0002]);
    M.sweep(null, pts, () => 0.00025, { r: 0.99, ao: 0.4 });
    for (let k = 0; k < n; k++) { const t = k / n, s = k % 2 ? 1 : -1; M.leaf(place(x0 + a * H * pow(t, 1.5), t * H * 0.93, i * 0.0002, -s * r.range(0.35, 1.1) * (1 - t * 0.6), 1, r.range(-0.5, 0.5)), { L: 0.0052 * (1 - 0.35 * t), W: 0.0008, shape: SHAPES.lance, nu: 2, nv: 4, curl: 0, r: Math.min(0.95, Math.max(0, 0.2 + 0.6 * t + r.gauss() * 0.15)), ao: 0.35 + 0.65 * t }); }
  }
}

function drawLayer(cells, skins, seed) {
  const root = new THREE.Group();
  for (const c of cells) {
    if (c.strip) { // opaque strip: a flat board with a surface shader
      const g = new THREE.PlaneGeometry(c.w, c.h).translate(c.x + c.w / 2, c.h / 2, 0), n = g.attributes.position.count, k = new Float32Array(n * 4); for (let i = 0; i < n; i++) { g.attributes.uv.setX(i, (g.attributes.uv.getX(i) * 2 - 1) * 1.02); k.set([0.5, 0, 0, 1], i * 4); }
      g.setAttribute('color', new THREE.BufferAttribute(k, 4)); root.add(new THREE.Mesh(g, c.stem ? stemSkin(STEMS[c.stem]) : skins(c.skin))); continue;
    }
    const M = new Model(), px = (c.h - PAD * 2) / c.L; c.draw(M, rng(seed + c.x * 7 + c.y * 13 + 1));
    const m = new THREE.Mesh(M.geometry(), skins(c.skin)); m.scale.set(px * (c.squeeze || 1), px, px); m.position.set(c.x + c.w / 2, c.y + PAD + (c.base || 0) * px, 0); root.add(m);
  }
  return root;
}

/** Bakes the atlas. Returns { color, normal, cells, layers }. A cell knows its uv box, its layer and hw = half card width per card length. */
export function buildAtlas(renderer) {
  const layers = plan(), cells = {}, cache = {}, skins = n => (cache[n] ||= leafSkin(SKIN[n])), made = [];
  layers.forEach((list, layer) => list.forEach(c => {
    const px = c.strip ? 1 : (c.h - PAD * 2) / c.L, half = c.strip ? c.w / 2 - 3 : Math.min(c.w / 2 - 1, c.W * px + 2), cx = c.x + c.w / 2, y0 = c.y + (c.strip ? 3 : PAD - 1), y1 = c.y + c.h - (c.strip ? 3 : PAD - 1);
    cells[c.name] = { layer, u0: (cx - half) / SIZE, u1: (cx + half) / SIZE, v0: y0 / SIZE, v1: y1 / SIZE, hw: half / (c.h - PAD * 2) / (c.squeeze || 1), base: (c.base || 0) / (c.L || 1) };
  }));
  const t = bakeArray(renderer, { width: SIZE, height: SIZE, layers: layers.length, ss: 3, bleed: 36, layer: i => { const object = drawLayer(layers[i], skins, 100 + i * 31); made.push(object); return { object, camera: bakeCamera(SIZE, SIZE, { near: -90, far: 90, x: SIZE / 2, y: SIZE / 2 }) }; } });
  for (const o of made) o.traverse(m => m.isMesh && m.geometry.dispose()); for (const k in cache) cache[k].dispose();
  return { ...t, cells, layers: layers.length };
}

/** Seamless moss tile seen from above, 16 cm wide: thousands of small shoots, every one a star of pointed leaves. */
export function buildMossTile(renderer) {
  const N = 512, S = 0.16, r = rng(77), M = new Model(), shoots = [];
  for (let i = 0; i < 1250; i++) shoots.push([r() * S, r() * S, r(), r()]);
  for (const [x, y, a, k] of shoots) for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    const X = x + ox, Y = y + oy; if (X < -0.008 || Y < -0.008 || X > S + 0.008 || Y > S + 0.008) continue;
    const z = k * 0.006; for (let j = 0; j < 7; j++) { const f = j / 6, an = a * 6.28 + j * 2.4; M.leaf(place(X, Y, z + f * 0.0015, an, 1, 0.25 + 0.85 * f), { L: 0.005 * (1 - 0.35 * f), W: 0.0012, shape: SHAPES.lance, nu: 2, nv: 3, curl: 0.15, r: Math.min(0.95, 0.2 + 0.4 * k + 0.3 * f), dry: a > 0.95 ? 0.6 : 0, ao: (0.5 + 0.5 * f) * (0.65 + 0.35 * k) }); }
  }
  const g = new THREE.Group(), base = new THREE.PlaneGeometry(S * 1.2, S * 1.2).translate(S / 2, S / 2, -0.004), mesh = new THREE.Mesh(M.geometry(), leafSkin(SKIN.moss)), floor = new THREE.Mesh(base, bakeMaterial('void bake(inout Bake b){ b.albedo=vec3(.03,.043,.013); b.ao=.5; }'));
  base.setAttribute('color', new THREE.BufferAttribute(new Float32Array(16).fill(1), 4)); g.add(mesh, floor); g.scale.setScalar(N / S);
  const t = bakeArray(renderer, { width: N, height: N, layers: 1, ss: 3, bleed: 0, wrap: true, layer: () => ({ object: g, camera: bakeCamera(N, N, { near: -30, far: 40, x: N / 2, y: N / 2 }) }) });
  mesh.geometry.dispose(); base.dispose(); return { ...t, size: S };
}
