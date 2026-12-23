// Broadleaf trees of the forest: evergreen oak, Japanese maple, beech, saplings and the bushes that close the forest edge.
import { rng } from '../../core/rng.js';
import { SPECIES, LEAVES } from './broadleaf/species.js';
import { growSkeleton } from './broadleaf/skeleton.js';
import { CrownLight } from './broadleaf/occlusion.js';
import { placeCards, hollow, mergeCards, cardGeometry, join } from './broadleaf/foliage.js';
import { woodGeometry } from './broadleaf/wood.js';
import { bakeLeafCards, BRANCH_SCALE } from './broadleaf/leaves.js';
import { bakeBark, BARK, BARK_TILE } from './broadleaf/bark.js';
import { barkMaterial, leafMaterial, impostorMaterial } from './broadleaf/materials.js';
import { bakeBook, impostorQuad } from './broadleaf/impostor.js';

const COVERAGE = [1.2, 0.95]; // area of the merged cards of LOD1 and LOD2, measured against LOD0
const WOOD = [
  { minR: 0.007, sides: [22, 8, 5, 3], tol: 0.1, soft: 0.1, flare: 1, thin: 0, roots: true, keepCollar: true },
  { minR: 0.014, sides: [10, 5, 3, 3], tol: 0.24, soft: 0.16, flare: 1, thin: 0.013, roots: true, keepCollar: true },
  { minR: 0.03, sides: [5, 3, 3, 3], tol: 0.4, soft: 0.3, flare: 0.25, thin: 0.024, keepCollar: false },
];

function growTree(sp, seed) {
  const skel = growSkeleton(sp, seed), r = rng(seed + 77), all = placeCards(sp, skel, r), rough = Math.max(...all.map(c => Math.hypot(c.p[0], c.p[2]))) + sp.cardSize, near = hollow(all, new CrownLight(all, sp.height * 1.25, rough), r, sp.hollow), radius = Math.max(...near.map(c => Math.hypot(c.p[0], c.p[2]))) + sp.cardSize * 0.6;
  const height = Math.max(...near.map(c => c.p[1])) + sp.cardSize * 0.5, light = new CrownLight(near, height, radius), leaf = sp.cardSize * sp.cardScale;
  return { skel, near, light, radius, height, mid: mergeCards(near, Math.round(sp.cards * sp.mid), r, COVERAGE[0], leaf * 1.3), far: mergeCards(near, Math.round(sp.cards * sp.far), r, COVERAGE[1], leaf * BRANCH_SCALE * 1.35) };
}

/** Extinction of the crown per metre for the sky visibility volume: leaf area over crown volume, clumping lets more light through. */
function crownOf(t) {
  const base = Math.min(...t.near.map(c => c.p[1])), half = (t.height - base) / 2, spread = t.near.map(c => Math.hypot(c.p[0], c.p[2])).sort((a, b) => a - b), r = spread[Math.floor(spread.length * 0.95)] + 0.3, /* single long sprays do not count */ area = t.near.reduce((s, c) => s + c.size * c.size * 0.6, 0);
  return { centerH: base + half, radius: r, halfHeight: half, density: Math.min(0.62, Math.max(0.16, (0.5 * 0.62 * area) / (4.19 * r * r * half))) };
}

/**
 * buildBroadleaf(engine, { only: ['maple', ...] }?) -> { broadleaf: [4], maple: [3], beech: [3], sapling: [4], bushwall: [4], info }
 * variant = { lods: [{ parts: [{ geometry, material }], dist }], radius, height, trunkRadius, crown: { centerH, radius, halfHeight, density }, shadow, probe, fade, cap }
 * Feed it to engine.scatter.add({ name, instances, ...variant }). The seed of an instance picks hue, brightness and (maple) autumn colour.
 */
export function buildBroadleaf(engine, { only = null } = {}) {
  const names = Object.keys(SPECIES).filter(n => !only || only.includes(n)), used = new Set(names.flatMap(n => SPECIES[n].map(s => s.leaves)));
  const cards = bakeLeafCards(engine.renderer, Object.fromEntries(Object.entries(LEAVES).filter(([k]) => used.has(k)))), bark = bakeBark(engine.renderer);

  const trees = names.flatMap(name => SPECIES[name].map((base, i) => {
    const sp = { ...base, cardSize: LEAVES[base.leaves].cardSize }, seed = rng(`${name}${i}`)() * 1e9 >>> 0, t = growTree(sp, seed), L = cards.layers[sp.leaves], r = rng(seed + 5);
    const wood = WOOD.map((o, k) => woodGeometry(sp, t.skel, t.light, { ...o, ...(k === 0 && sp.crownRadius < 2.2 ? { sides: [8, 8, 6, 4] } : {}), minR: o.minR * (sp.crownRadius < 2.2 ? 0.45 : 1), budget: sp.tris[k], tile: BARK_TILE, layer: k === 2 ? -1 : BARK[sp.bark] }, r));
    const leaf = [cardGeometry(t.near, t.light, L.near, cards.near), cardGeometry(t.mid, t.light, L.near, cards.near, { dome: false, corners: 5 }), cardGeometry(t.far, t.light, L.far, cards.far, { dome: false, corners: 5 })];
    return { name, id: `${name}${i}`, sp, ...t, wood, leaf };
  }));

  const book = bakeBook(engine.renderer, trees.map(t => ({ ...t, leaf: t.leaf[2], wood: t.wood[1], cards: cards.far, bark }))), quad = impostorQuad(), out = {}, tris = g => g.index.count / 3;
  trees.forEach((t, i) => {
    const { sp, id, wood, leaf } = t, mBark = barkMaterial(`${id}:bark`, sp, bark), mNear = leafMaterial(`${id}:leaf`, sp, cards.near), mFar = leafMaterial(`${id}:spray`, sp, cards.far), far = join(leaf[2], wood[2]);
    const variant = {
      lods: [
        { parts: [{ geometry: wood[0], material: mBark }, { geometry: leaf[0], material: mNear }], dist: sp.dist[0] },
        { parts: [{ geometry: wood[1], material: mBark }, { geometry: leaf[1], material: mNear }], dist: sp.dist[1] },
        { parts: [{ geometry: far, material: mFar }], dist: sp.dist[2] },
        { parts: [{ geometry: quad, material: impostorMaterial(`${id}:book`, sp, book, book.pages[i]) }], dist: sp.dist[3] },
      ],
      radius: t.radius, height: t.height, trunkRadius: sp.trunkRadius, crown: crownOf(t),
      shadow: { lods: sp.crownRadius > 2.2 ? [null, 2, 2] : [null, 2, null] }, probe: { lod: 2, dist: sp.crownRadius > 2.2 ? 45 : 22 }, fade: 0.16, cap: [96, 384, 1600, 12000],
      tris: [tris(wood[0]) + tris(leaf[0]), tris(wood[1]) + tris(leaf[1]), tris(far), 2],
    };
    (out[t.name] ||= []).push(variant);
  });
  const mb = (w, h, n) => (w * h * n * 4 * 2 * 1.333) / 1048576;
  out.info = { textureMB: { cards: mb(cards.near.size, cards.near.size, cards.near.layers), sprays: mb(cards.far.size, cards.far.size, cards.far.layers), bark: mb(512, 512, 3), book: mb(book.width, book.height, book.layers) }, cards, bark, book };
  return out;
}
