// All numbers that make a species. Lengths in metres, colours linear albedo.
import { smoothstep } from '../../../core/rng.js';

/** Leaf families: one set of card textures each. vein: slant, count, contrast, relief. */
export const LEAVES = {
  evergreen: { twig: 'evergreen', cardSize: 0.62, nearCards: 4, leaf: [0.035, 0.049, 0.0235], young: [0.078, 0.103, 0.047], twigColor: [0.055, 0.045, 0.03], vein: [0.3, 9, 0.35, 0.0012] },
  maple: { twig: 'maple', cardSize: 0.58, nearCards: 4, leaf: [0.076, 0.098, 0.043], young: [0.118, 0.146, 0.062], twigColor: [0.045, 0.03, 0.022], stalk: [0.13, 0.06, 0.035], vein: [0.5, 11, 0.28, 0.0006] },
  beech: { twig: 'alternate', cardSize: 0.7, nearCards: 3, leaf: [0.060, 0.078, 0.036], young: [0.100, 0.126, 0.054], twigColor: [0.055, 0.045, 0.034], vein: [0.42, 9, 0.4, 0.0014], sprayLength: 0.56, sideTwigs: 11, leafGap: 0.03, leafLen: [0.06, 0.088], leafWide: [0.28, 0.33] },
  shrub: { twig: 'alternate', cardSize: 0.5, nearCards: 3, leaf: [0.043, 0.055, 0.0285], young: [0.084, 0.106, 0.050], twigColor: [0.05, 0.04, 0.028], vein: [0.35, 7, 0.3, 0.001], sprayLength: 0.4, sideTwigs: 12, leafGap: 0.023, leafLen: [0.052, 0.082], leafWide: [0.2, 0.26] },
};

const dome = (peak, open = 0.35) => t => (t < peak ? open + (1 - open) * smoothstep(0, peak, t) : Math.sqrt(Math.max(0, 1 - ((t - peak) / (1.02 - peak)) ** 2)));

// Skeleton: stems + stemGap/stemLean/stemUp/wander (how the stems walk), leader (stem height), forkAt/forkLean/threeWay (where a stem parts into leaders), roots/rootReach,
//   pads + padRadius/padFlat/tufts/umbrella (foliage clouds), envelope + crownBase/innerPads/layering/lopsided/bulge (where they sit),
//   slope/slopeCare/rise/arrive/limbBend/limbWiggle/firstFork/sideShoots (limbs), tipRadius/taper/trunkRadius (pipe model)
//   reachOut (share of pads that stand out of the envelope), whips (share of pads with one long spray)
// Leaves: cards (twigs in LOD0 before the crown is made hollow), hollow (share of them left out in the dark middle), mid and far (share left in LOD1 and LOD2),
//   face* (what a card looks at), droop (below 0 the twigs rise), gloss (roughness), shine (f0), tint* (same hue range for all species, so the forest is one green)
// Bark: moss, lichen, streaks (strength)      Budget: tris (wood per LOD), dist (end of each LOD)
const COMMON = { stems: 1, stemGap: 0, stemLean: 0.05, stemUp: 0.045, wander: 0.075, leader: 0.7, innerPads: 0.16, layering: 1.6, reachOut: 0.14, whips: 0.4, lopsided: 0.22, bulge: 0.26, firstFork: 0.12, slope: 0.7, slopeCare: 1.6, rise: 0.12, arrive: 0.1, limbBend: 0.05, limbWiggle: 0.02, sideShoots: 0.42, umbrella: 0.28, twigStep: 0.19, deadLimbs: 0, tufts: 5, tipRadius: 0.003, taper: 0.0016, trunkTaper: 0.007, cardScale: 1, flare: 0.55, roots: 5, rootReach: 0.9, fluting: 0.035, moss: 0.85, lichen: 0.5, streaks: 0.7,
  faceUp: 0.8, faceRim: 0.25, faceOut: 0.7, faceRandom: 0.45, droop: 0.3, shine: 0.03, tris: [3200, 760, 130], cards: 1500, hollow: 0.17, mid: 0.49, far: 0.125, dist: [13, 32, 70, 600], supple: 1 };

const EVERGREEN = { ...COMMON, leaves: 'evergreen', bark: 'evergreen', barkTint: [0.98, 0.86, 0.77], padRadius: [0.8, 1.45], padFlat: 0.24, tufts: 6, cardScale: 1.28, leader: 0.78, forkAt: [0.38, 0.58], forkLean: 0.5, threeWay: 0.35, droop: 0.16, tintLo: [0.80, 0.82, 0.84], tintHi: [1.36, 1.35, 1.10], trans: [0.5, 0.55, 0.42], gloss: 0.52, shine: 0.034, farWood: [0.055, 0.046, 0.035] };
const MAPLE = { ...COMMON, leaves: 'maple', bark: 'maple', barkTint: [0.9, 0.76, 0.66], stemLean: 0.22, stemGap: 0.13, wander: 0.14, stemUp: 0.085, leader: 0.82, trunkTaper: 0.004, cardScale: 1.24, padRadius: [0.6, 1.3], padFlat: 0.24, tufts: 5, layering: 1.75, umbrella: 0.1, slope: 0.42, rise: 0, arrive: -0.05, limbBend: 0.07, limbWiggle: 0.03, flare: 0.45, roots: 3, rootReach: 0.5, fluting: 0.05, deadLimbs: 2, faceUp: 0.9, faceRim: 0.2, faceOut: 0.6, faceRandom: 0.5, droop: 0.32, tintLo: [0.80, 0.82, 0.84], tintHi: [1.52, 1.47, 1.14], autumn: [0.24, 0.10, 0.025], trans: [1.12, 1.24, 0.92], gloss: 0.8, farWood: [0.045, 0.036, 0.028] };
const BEECH = { ...COMMON, leaves: 'beech', bark: 'beech', barkTint: [0.95, 0.85, 0.76], padRadius: [0.95, 1.75], padFlat: 0.24, tufts: 6, umbrella: 0.2, slope: 0.95, leader: 0.82, forkAt: [0.42, 0.62], forkLean: 0.36, threeWay: 0.45, cardScale: 1.36, wander: 0.07, trunkTaper: 0.0105, flare: 0.6, roots: 6, rootReach: 1.15, fluting: 0.045, deadLimbs: 2, droop: 0.28, tintLo: [0.80, 0.82, 0.84], tintHi: [1.52, 1.47, 1.14], trans: [1.0, 1.1, 0.82], gloss: 0.72, farWood: [0.058, 0.05, 0.04], lichen: 0.8 };
const SMALL = { tipRadius: 0.002, taper: 0.0016, trunkTaper: 0.0028, flare: 0.5, roots: 3, rootReach: 0.14, fluting: 0.02, moss: 0, lichen: 0.3, streaks: 0.4, twigStep: 0.15, supple: 1.6 };
const SAPLING = { ...COMMON, ...SMALL, pads: 18, padRadius: [0.24, 0.5], padFlat: 0.22, layering: 1.9, wander: 0.2, stemUp: 0.11, leader: 0.9, slope: 0.5, umbrella: 0.2, crownBase: 0.13, innerPads: 0.12, tris: [1100, 340, 60], far: 0.3, dist: [10, 26, 60, 260], firstFork: 0.1, envelope: dome(0.45, 0.42), droop: 0.12, sideShoots: 0.6, hollow: 0.05 };
/** Young trees at the forest edge: bare stems as thick as an arm, the crown starts above head height. */
const SLIM = { crownBase: 0.36, cards: 480, pads: 30, padRadius: [0.35, 0.7], wander: 0.12, stemUp: 0.08, trunkTaper: 0.005, roots: 4, rootReach: 0.25, tris: [1700, 460, 80], supple: 1.2 };
const BUSH = { ...COMMON, ...SMALL, roots: 0, stemLean: 0.42, stemGap: 0.22, wander: 0.14, leader: 0.7, padRadius: [0.42, 0.85], padFlat: 0.26, layering: 1.5, slope: 0.9, innerPads: 0.16, crownBase: 0.14, bulge: 0.42, lopsided: 0.3, firstFork: 0.05, umbrella: 0.2, tris: [1300, 420, 60], cards: 780, mid: 0.52, far: 0.16, dist: [10, 26, 66, 420], envelope: dome(0.45, 0.62), bark: 'evergreen', barkTint: [0.8, 0.73, 0.66], farWood: [0.03, 0.025, 0.02] };

/** Variants per species, every one with its own crown shape. The order is part of the public interface: see buildBroadleaf. */
export const SPECIES = {
  broadleaf: [
    { ...EVERGREEN, height: 11.5, crownRadius: 4.5, crownBase: 0.26, trunkRadius: 0.21, pads: 50, envelope: dome(0.34, 0.75) }, // broad and low
    { ...EVERGREEN, height: 14.5, crownRadius: 3.3, crownBase: 0.24, trunkRadius: 0.23, pads: 52, padRadius: [0.7, 1.2], layering: 2.1, envelope: dome(0.4, 0.6), bulge: 0.4, deadLimbs: 2 }, // tall column of separate layers
    { ...EVERGREEN, height: 9, crownRadius: 3.9, crownBase: 0.3, trunkRadius: 0.13, pads: 44, stems: 3, stemLean: 0.3, stemGap: 0.2, roots: 4, rootReach: 0.65, lopsided: 0.4, envelope: dome(0.55, 0.6), cards: 1300 }, // leaning clump
    { ...EVERGREEN, height: 12.8, crownRadius: 4.3, crownBase: 0.46, trunkRadius: 0.2, pads: 42, envelope: dome(0.6, 0.62), wander: 0.11, forkAt: [0.42, 0.6], deadLimbs: 3, cards: 1350 }, // high umbrella on a bare trunk
  ],
  maple: [
    { ...MAPLE, height: 8.6, crownRadius: 4.3, crownBase: 0.36, trunkRadius: 0.1, cards: 1350, pads: 48, stems: 3, envelope: dome(0.55, 0.55) },
    { ...MAPLE, height: 10.4, crownRadius: 3.7, crownBase: 0.36, trunkRadius: 0.115, cards: 1350, pads: 50, stems: 2, stemLean: 0.16, layering: 2.1, forkAt: [0.35, 0.5], forkLean: 0.4, threeWay: 0, envelope: dome(0.55, 0.5) },
    { ...MAPLE, height: 6.8, crownRadius: 3.5, crownBase: 0.36, trunkRadius: 0.07, pads: 38, stems: 4, stemLean: 0.34, lopsided: 0.4, envelope: dome(0.68, 0.6), cards: 1080 },
  ],
  beech: [
    { ...BEECH, height: 19, crownRadius: 5.1, crownBase: 0.27, trunkRadius: 0.29, pads: 66, envelope: dome(0.4, 0.5) },
    { ...BEECH, height: 21.5, crownRadius: 4.8, crownBase: 0.4, trunkRadius: 0.33, pads: 62, envelope: dome(0.5, 0.45) },
    { ...BEECH, height: 15.5, crownRadius: 4.4, crownBase: 0.26, trunkRadius: 0.2, pads: 58, envelope: dome(0.34, 0.6), wander: 0.1, rootReach: 0.8, forkAt: [0.3, 0.5] },
  ],
  sapling: [
    { ...SAPLING, ...look(BEECH), height: 3.6, crownRadius: 1.35, trunkRadius: 0.026, cards: 230, stems: 2, stemGap: 0.07, stemLean: 0.12 },
    { ...SAPLING, ...SLIM, ...look(MAPLE), height: 7.2, crownRadius: 2.0, trunkRadius: 0.062, stems: 2, stemGap: 0.12, stemLean: 0.13 },
    { ...SAPLING, ...look(EVERGREEN), height: 2.7, crownRadius: 1.2, trunkRadius: 0.024, cards: 200, pads: 14 },
    { ...SAPLING, ...SLIM, ...look(EVERGREEN), height: 7.8, crownRadius: 1.6, trunkRadius: 0.07, envelope: dome(0.4, 0.55), layering: 2.2 },
  ],
  bushwall: [
    { ...BUSH, ...look(EVERGREEN), height: 3.4, crownRadius: 1.8, trunkRadius: 0.04, pads: 28, stems: 5 },
    { ...BUSH, ...look(EVERGREEN), leaves: 'shrub', height: 2.5, crownRadius: 1.7, trunkRadius: 0.028, pads: 26, stems: 6, cards: 820, gloss: 0.55 },
    { ...BUSH, ...look(EVERGREEN), height: 4.9, crownRadius: 2.0, trunkRadius: 0.06, pads: 34, stems: 3, cards: 900, crownBase: 0.24 },
    { ...BUSH, ...look(BEECH), leaves: 'shrub', height: 3.0, crownRadius: 1.8, trunkRadius: 0.03, pads: 26, stems: 6, cards: 780, tintLo: [1.0, 1.03, 1.03], tintHi: [1.5, 1.5, 1.28] },
  ],
};
/** Takes over only what the eye sees of the leaves. */
function look({ leaves, bark, barkTint, tintLo, tintHi, trans, gloss, shine, farWood, autumn }) { return { leaves, bark, barkTint, tintLo, tintHi, trans, gloss, shine, farWood, autumn }; }
