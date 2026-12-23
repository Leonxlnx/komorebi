// Everything that grows below two metres. One atlas, one shader, one draw call per variant and level of detail (moss: two when near).
//   buildPlants(engine) -> { fern, herb, shrub, grass, meadow, moss, ivy }, each a list of variants:
//   { name, lods: [{ parts: [{ geometry, material }], dist }], radius, height, shadow: { lods }, probe: null, fade, cap, sink, tris }
// Usage: engine.scatter.add({ ...variant, instances }). Instances stand on the ground, `sink` says how deep (metres at scale 1).
import { buildAtlas, buildMossTile } from './atlas.js';
import { plantMaterials } from './material.js';
import { buildFerns } from './fern.js';
import { buildHerbs } from './herb.js';
import { buildShrubs } from './shrub.js';
import { buildGrass } from './grass.js';
import { buildMoss, mossMaterial } from './moss.js';
import { buildIvy } from './ivy.js';
import { buildLilies } from './lily.js';
import { buildSusuki } from './susuki.js';

export function buildPlants(engine) {
  const atlas = buildAtlas(engine.renderer), tile = buildMossTile(engine.renderer), leafy = plantMaterials(atlas), mossy = mossMaterial(tile);
  const variant = d => {
    const last = d.meshes.length - 1, sizes = [], tris = [];
    const lods = d.meshes.map((m, i) => {
      const o = { name: `${d.name}-${i}`, last: i === last }, extra = d.extra?.[i], built = [m, extra].filter(Boolean).map(x => x.build());
      sizes.push(...built); tris.push(built.reduce((a, b) => a + b.triangles, 0));
      return { dist: d.dists[i], parts: built.map((b, k) => ({ geometry: b.geometry, material: d.moss && k === 0 ? mossy(o) : leafy({ ...d.mat, ...(k ? d.extraMat : null), ...o }) })) };
    });
    const reach = Math.max(...sizes.map(b => b.radius)), height = Math.max(...sizes.map(b => b.height));
    return { name: d.name, lods, radius: reach, height, shadow: { lods: d.shadow || [1, 2, null] }, probe: null, fade: d.fade ?? 0.16, cap: d.cap || [300, 1000, 3200], sink: d.sink ?? 0.02, tris };
  };
  const { grass, meadow } = buildGrass(atlas), out = { fern: buildFerns(atlas), herb: buildHerbs(atlas), shrub: buildShrubs(atlas), grass, meadow: [...meadow, ...buildLilies(atlas), ...buildSusuki(atlas)] /* order: see TALL in world/layout/drifts.js */, moss: buildMoss(atlas), ivy: buildIvy(atlas) };
  for (const k in out) out[k] = out[k].map(variant);
  return Object.defineProperty(out, 'textures', { value: { atlas, tile }, enumerable: false }); // for the test page
}
