// The world as pure data. createLayout() builds terrain, lanes, zones, masks, plants, props and colliders, nothing here renders.
//
// Angles: every rot and heading turns +z to (sin a, 0, cos a), the same as three.js rotation.y. Left of a heading is (cos a, 0, -sin a).
// height      Float32Array 1025 x 1025, index = (z + 512) * 1025 + (x + 512). Terrain only, the bridge deck is separate.
// heightAt    drivable surface (terrain or bridge deck), terrainAt = terrain only, normalAt(x, z, out), surfaceDetail(x, z) = ruts and bumps in m.
// roads[]     { id, name, n, step, length, x, y, z, tx, tz, s, width, curvature (+ = left), bank, crown, surface (see SURFACE), open, from, to }
// routes[]    { id, name, lengthM, lapSeconds, legs, start { x, y, z, heading }, checkpoints[{ x, y, z, heading, width, s, index }],
//               line { n, step, x, y, z, tx, tz, s, width, curvature, speed (m/s) }, project(x, z, hint, out) -> { index, s, lateral } }
// masks       roadmap and groundmap 2048 x 2048 RGBA (0.5 m), extra 1024 x 1024 RGBA (1 m), row 0 lies at z = -512.
//               roadmap   R lane core, G edge and gravel shoulder, B wheel ruts, A metres to the lane edge: a / 255 * 32 - 8, negative on the lane
//               groundmap R leaf litter, G moss and grass, B rock, A wetness
//               extra     R asphalt, G canopy cover, B creek water, A sandy apron of the hero junction
//               patch, grain: tiling 512 x 512 noise used by surfaceDetail, one texel = 0.5 m
// trees       { count, names, specs, species, x, y, z, scale, rot, seed, lean, leanDir }, species indexes names. lean tilts the trunk (rad) towards leanDir.
//               Bamboo comes in groups of three entries in a row: the first is the centre of a clump, only that one has a (wide) collider.
// shrubs, ferns, grass, rocks, logs (+ length in m, scale included), stumps, roots, branches: { count, kinds, kind, x, y, z, scale, rot, seed }
// props[]     { type, x, y, z, rot, scale, ... }, lanterns[] { id, x, y, z, name, hint, road, distance }
// zones       { names, id, size 257, cell 4, weights[zone], mapA, mapB }, zoneAt(x, z, out), creek { x, y (water level), z, width, tx, tz, s }
import { clamp } from '../core/rng.js';
import { HALF, SCENES, WORLD } from './layout/design.js';
import { addPropColliders, buildPads, buildProps } from './layout/props.js';
import { addPlantColliders, paintCanopy, scatterAll } from './layout/scatter.js';
import { BORDER, createColliders } from './layout/colliders.js';
import { buildCreek } from './layout/creek.js';
import { buildMasks, decodeEdge } from './layout/masks.js';
import { buildRoads, buildRoutes, SURFACE } from './layout/roads.js';
import { buildTerrain, sampleHeight } from './layout/terrain.js';
import { buildZones } from './layout/zones.js';
import { tileAt } from './layout/noise.js';

export { decodeEdge };

// What the tyres feel. grip multiplies the tyre friction, roughness is the shake in 0..1, drag is a rolling resistance factor.
export const SURFACES = {
  asphalt: { grip: 1.12, roughness: 0.08, drag: 0.012 }, dirt: { grip: 0.94, roughness: 0.3, drag: 0.02 }, gravel: { grip: 0.8, roughness: 0.55, drag: 0.04 },
  litter: { grip: 0.7, roughness: 0.5, drag: 0.06 }, grass: { grip: 0.72, roughness: 0.42, drag: 0.055 }, mud: { grip: 0.58, roughness: 0.45, drag: 0.09 },
  rock: { grip: 0.85, roughness: 0.9, drag: 0.05 }, wood: { grip: 0.88, roughness: 0.38, drag: 0.016 }, water: { grip: 0.55, roughness: 0.5, drag: 0.16 },
};

/** baked: slow parts from an earlier run (see baked.js), anything missing is computed. */
export function createLayout(seed = 7, baked = null) {
  const timings = {}, t0 = performance.now();
  let t = t0;
  const lap = name => { const now = performance.now(); timings[name] = Math.round(now - t); t = now; };

  const roads = buildRoads(seed), routes = buildRoutes(roads), creek = buildCreek(), pads = buildPads(roads); lap('lanes');
  const terrain = baked?.terrain || buildTerrain(roads, creek, pads, seed), height = terrain.height; lap('terrain');
  const zones = buildZones(creek, seed, baked?.zones); lap('zones');
  const masks = baked?.masks || buildMasks(roads, creek, terrain, zones, pads.island, seed); lap('masks');
  const terrainAt = (x, z) => sampleHeight(height, x, z);
  const props = buildProps(roads, routes, creek, pads, terrainAt, seed); lap('props');
  const plants = baked?.plants || scatterAll({ roads, creek, terrain, zones, props, ground: terrainAt, seed }); lap('plants');
  if (!baked?.masks) paintCanopy(masks.extra, masks.extraSize, plants.trees); lap('canopy');
  const colliders = createColliders();
  addPropColliders(props, colliders); addPlantColliders(plants, colliders); colliders.build(); lap('colliders');

  // The bridge deck is not part of the height field, it lies above it as a strip that follows the lane profile.
  const bridge = props.bridge, deckRoad = roads.byId.bachweg, sinB = Math.sin(bridge.rot), cosB = Math.cos(bridge.rot);
  const deckAt = (x, z) => {
    const dx = x - bridge.x, dz = z - bridge.z;
    if (dx * dx + dz * dz > 170) return -Infinity;
    const along = dx * sinB + dz * cosB, across = dx * cosB - dz * sinB;
    if (Math.abs(along) > bridge.length / 2 + 0.4 || Math.abs(across) > bridge.w / 2 + 0.25) return -Infinity;
    const g = clamp(deckRoad.bridgeIndex + along / deckRoad.step, 0, deckRoad.n - 1.001), i = Math.floor(g), f = g - i, y = deckRoad.y;
    // Quadratic B-spline would shift the ends, a cubic through four samples keeps the joint to the ground exact.
    const a = y[Math.max(0, i - 1)], b = y[i], c = y[i + 1], d = y[Math.min(deckRoad.n - 1, i + 2)];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  };
  const heightAt = (x, z) => { const h = sampleHeight(height, x, z), d = deckAt(x, z); return d > h ? d : h; };

  const g = { h: 0, dx: 0, dz: 0 };
  /** Unit surface normal at a point, analytic from the same surface as heightAt. */
  const normalAt = (x, z, out = { x: 0, y: 1, z: 0 }) => {
    let dx, dz;
    if (deckAt(x, z) > sampleHeight(height, x, z, g)) { const e = 0.25; dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e); dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e); }
    else { dx = g.dx; dz = g.dz; }
    const l = 1 / Math.hypot(dx, 1, dz);
    out.x = -dx * l; out.y = l; out.z = -dz * l;
    return out;
  };

  const texel = v => clamp(Math.floor((v + HALF) / masks.cell), 0, masks.size - 1);
  const { roadmap, groundmap, extra, extraSize } = masks;
  /** Fine relief below the 1 m grid in metres: wheel ruts and small bumps. In a shader: -0.05 * ruts + patch * 0.035 + grain * 0.012. */
  const surfaceDetail = (x, z) => {
    const gx = (x + HALF) / masks.cell - 0.5, gz = (z + HALF) / masks.cell - 0.5, i = clamp(Math.floor(gx), 0, masks.size - 2), j = clamp(Math.floor(gz), 0, masks.size - 2), fx = clamp(gx - i), fz = clamp(gz - j);
    const k = (j * masks.size + i) * 4 + 2, row = masks.size * 4;
    const rut = ((roadmap[k] * (1 - fx) + roadmap[k + 4] * fx) * (1 - fz) + (roadmap[k + row] * (1 - fx) + roadmap[k + row + 4] * fx) * fz) / 255;
    if (deckAt(x, z) > -Infinity) return 0;
    const paved = extra[(clamp(Math.floor(z + HALF), 0, extraSize - 1) * extraSize + clamp(Math.floor(x + HALF), 0, extraSize - 1)) * 4] / 255;
    return -0.05 * rut + tileAt(masks.patch, 512, gx, gz) * 0.035 * (1 - paved * 0.8) + tileAt(masks.grain, 512, gx, gz) * 0.012 * (1 - paved * 0.8);
  };

  const names = Object.keys(SURFACES);
  /** surfaceAt(x, z, out) -> { type, grip, roughness, drag, wet }. */
  const surfaceAt = (x, z, out = {}) => {
    const k = (texel(z) * masks.size + texel(x)) * 4, e = (clamp(Math.floor(z + HALF), 0, extraSize - 1) * extraSize + clamp(Math.floor(x + HALF), 0, extraSize - 1)) * 4;
    let type;
    if (deckAt(x, z) > -Infinity) type = 'wood';
    else if (extra[e + 2] > 127) type = 'water';
    else if (roadmap[k] > 110) type = extra[e] > 127 ? 'asphalt' : groundmap[k + 3] > 170 ? 'mud' : 'dirt';
    else if (roadmap[k + 1] > 90) type = 'gravel';
    else if (groundmap[k + 2] > 140) type = 'rock';
    else if (groundmap[k + 3] > 175) type = 'mud';
    else type = groundmap[k + 1] > groundmap[k] ? 'grass' : 'litter';
    const s = SURFACES[type];
    out.type = type; out.grip = s.grip; out.roughness = s.roughness; out.drag = s.drag; out.wet = groundmap[k + 3] / 255;
    return out;
  };
  const scenes = SCENES.map(([id, route, x, z]) => {
    const r = routes.find(q => q.id === route), l = r.line, i = r.project(x, z).index;
    return { id, route, x: l.x[i], y: l.y[i], z: l.z[i], heading: Math.atan2(l.tx[i], l.tz[i]) };
  });
  timings.total = Math.round(performance.now() - t0);

  return {
    parts: { terrain, zones, masks, plants }, // for baked.js
    seed, size: WORLD, half: HALF, border: BORDER, timings, scenes,
    height, heightSize: WORLD + 1, heightAt, terrainAt, normalAt, surfaceDetail, deckAt,
    roads: roads.list, road: roads.byId, nearestRoad: roads.nearestRoad, SURFACE, routes,
    zones, zoneAt: zones.at, creek, bridge, island: props.island, stairs: props.stairs, masks,
    ...plants, props: props.list, keep: props.keep, lanterns: props.lanterns,
    colliders, collide: colliders.collide, surfaceAt, surfaceTypes: names,
  };
}
