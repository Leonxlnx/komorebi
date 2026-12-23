// The scene of plants.js with the real forest floor and real cedars. Needs the modules of the other areas.
import { start, ISLAND } from './plants.scene.js';
import { standInLayout } from './ground.layout.js';
import { createTerrain, prepareTerrain } from '../src/world/terrain.js';
import { buildConifers } from '../src/assets/trees/conifer.js';
import { rng, smoothstep } from '../src/core/rng.js';

/** The real forest floor and real cedars around the lane, so plants are judged in the company they get in the game. */
async function build(lab, layout) {
  const E = lab.engine, { groundmap, roadmap, size: n } = layout.masks;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { // green ground below the island
    const x = -layout.half + (i + 0.5) / 2, z = -layout.half + (j + 0.5) / 2, d = Math.hypot((x - ISLAND.x) / ISLAND.rx, (z - ISLAND.z) / ISLAND.rz), k = (j * n + i) * 4; if (d > 1.3) continue;
    const g = 1 - smoothstep(0.7, 1.3, d); groundmap[k] *= 1 - 0.6 * g; groundmap[k + 1] = Math.max(groundmap[k + 1], 200 * g); roadmap[k] *= 1 - g;
  }
  const terrain = createTerrain(E, layout, await prepareTerrain(E)), set = buildConifers(E), r = rng(9), at = [], lists = new Map(), crowns = [], C = set.cedar;
  for (let i = 0; i < 5200; i++) { const x = r.range(-90, 90), z = r.range(-60, 110); if (Math.abs(x) < 6.4 || Math.hypot(x - ISLAND.x, z - ISLAND.z) < 8 || at.some(p => Math.hypot(p[0] - x, p[1] - z) < 4.4)) continue; at.push([x, z]);
    const v = r() < 0.1 ? r.pick(set.cedarYoung) : r.pick(C), s = r.range(0.86, 1.08); if (!lists.has(v)) lists.set(v, []); lists.get(v).push(x, lab.H(x, z) - 0.04, z, s, r() * 6.283, r.gauss() * 0.012, r.gauss() * 0.012, r()); crowns.push(x, z, v.crown.centerH * s, v.crown.radius * s, v.crown.halfHeight * s, v.crown.density, 0); }
  for (const [v, a] of lists) E.scatter.add({ ...v, instances: new Float32Array(a) });
  lab.setCrowns(crowns); const draw = lab.draw; lab.draw = (k, dt) => { for (let i = 0; i < k; i++) { terrain.update(lab.camera); draw(1, dt); } };
}

start({ layout: standInLayout(), build });
