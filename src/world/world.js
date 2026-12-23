// Puts the world together: layout data, ground, plants, props, canopy light.
import * as THREE from 'three';
import { rng } from '../core/rng.js';
import { createLayout } from './layout.js';
import { TREE_SPECS, SPECIES } from './layout/scatter.js';
import { createTerrain, prepareTerrain, buildConifers, buildBroadleaf, buildPlants, buildProps, buildRocks } from './parts.js';
import { createGates } from './gates.js';
import { createCascade } from './cascade.js';
import { createWater } from './water.js';
import { loadBaked } from './baked.js';

/** 0.5 m heights from the 1 m grid, same cubic as layout.heightAt, so wheels and ground agree. */
function refineHeights(h, n) {
  const m = (n - 1) * 2 + 1, a = new Float32Array(m * n), o = new Float32Array(m * m), c = (i, k) => Math.min(k - 1, Math.max(0, i));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = j * n; a[j * m + i * 2] = h[r + i]; if (i < n - 1) a[j * m + i * 2 + 1] = (-h[r + c(i - 1, n)] + 9 * h[r + i] + 9 * h[r + i + 1] - h[r + c(i + 2, n)]) / 16; }
  for (let j = 0; j < n; j++) { const r0 = c(j - 1, n) * m, r1 = j * m, r2 = c(j + 1, n) * m, r3 = c(j + 2, n) * m, d = j * 2 * m; for (let i = 0; i < m; i++) { o[d + i] = a[r1 + i]; if (j < n - 1) o[d + m + i] = (-a[r0 + i] + 9 * a[r1 + i] + 9 * a[r2 + i] - a[r3 + i]) / 16; } }
  return { data: o, n: m };
}

/** The middle of the lane closest to a place, looking along the lane in the direction closest to `heading`. */
function onLane(layout, x, z, heading) { const n = layout.nearestRoad(x, z), r = n.road, h = Math.atan2(r.tx[n.index], r.tz[n.index]); return { x: r.x[n.index], z: r.z[n.index], heading: Math.cos(h - heading) >= 0 ? h : h + Math.PI }; }

/** Distance to the lane edge at half the size of the road map. The closest texel of four wins, so no lane gets lost. */
function laneEdges({ roadmap, size }) { const n = size / 2, o = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = (j * 2 * size + i * 2) * 4 + 3, b = a + size * 4; o[j * n + i] = Math.min(roadmap[a], roadmap[a + 4], roadmap[b], roadmap[b + 4]); } return [o, n]; }

/** Herbs, seedlings, moss cushions and ivy beside the lanes, where the player sees single plants. */
function forestFloor(L) {
  const r = rng(91), kinds = ['herb', 'moss', 'ivy'], o = { count: 0, kinds, kind: [], x: [], y: [], z: [], scale: [], rot: [], seed: [] }, near = {}, spot = {};
  for (const R of L.roads) for (let i = 2; i < R.n - 2; i++) for (const side of [-1, 1]) {
    const n = r() < 0.62 ? 1 + (r() < 0.35) : 0;
    for (let k = 0; k < n; k++) {
      const off = R.width[i] / 2 + 0.35 + 7.5 * r() * r(), along = r.range(-0.6, 0.6), x = R.x[i] + R.tz[i] * off * side + R.tx[i] * along, z = R.z[i] - R.tx[i] * off * side + R.tz[i] * along;
      const e = L.nearestRoad(x, z, near); if (e && e.edge < 0.25) continue; const s = L.surfaceAt(x, z, spot); if (['water', 'asphalt', 'wood', 'rock'].includes(s.type)) continue;
      const m = r(), kind = m < 0.80 ? 0 : m < 0.93 ? 1 : 2; o.kind.push(kind); o.x.push(x); o.y.push(L.terrainAt(x, z)); o.z.push(z); o.scale.push(r.range(0.7, 1.35)); o.rot.push(r() * 6.283); o.seed.push(Math.floor(r() * 65535)); o.count++;
    }
  }
  return o;
}

/** Distributes a list of placements over the variants of a species. fn(i) may return null to skip. */
function spread(list, count, variants, fn) {
  const out = variants.map(() => []); for (let i = 0; i < count; i++) { const p = fn(i); if (!p) continue; const v = p.v ?? ((list.seed ? list.seed[i] : i) % variants.length); out[v].push(p.x, p.y, p.z, p.s, p.r, p.lx || 0, p.lz || 0, p.seed); }
  return out.map(a => new Float32Array(a));
}

export async function createWorld(engine, progress = () => {}) {
  const step = async (p, label) => { progress(p, label); await new Promise(r => setTimeout(r, 0)); };
  await step(0.04, 'Hills and lanes');
  const layout = createLayout(7, await loadBaked());
  await step(0.16, 'Ground');
  const fine = refineHeights(layout.height, layout.heightSize); engine.setGround({ data: fine.data, n: fine.n, x0: -layout.half, z0: -layout.half, size: layout.size });
  engine.setLanes(...laneEdges(layout.masks));
  const terrain = createTerrain(engine, layout, await prepareTerrain(engine, k => progress(0.16 + 0.18 * k, 'Ground')));
  await step(0.34, 'Cedars and bamboo'); const con = buildConifers(engine);
  await step(0.50, 'Maples and oaks'); const bro = buildBroadleaf(engine);
  await step(0.64, 'Ferns and grasses'); const pl = buildPlants(engine);
  await step(0.76, 'Stones and old timber'); const rocks = buildRocks(engine), props = buildProps(engine);

  const species = { cedar: con.cedar, bamboo: con.bamboo, maple: bro.maple, broadleaf: bro.broadleaf, beech: bro.beech, sapling: bro.sapling }, crowns = [], S = 65535;
  const add = (name, variants, arrays) => variants.forEach((v, k) => { if (arrays[k].length) engine.scatter.add({ name: `${name}${k}`, ...v, instances: arrays[k] }); });
  const T = layout.trees; engine.scatter.collect();
  for (const [si, name] of SPECIES.entries()) {
    const vs = species[name]; if (!vs?.length) continue; const spec = TREE_SPECS[name]; let nth = 0;
    const arrays = spread(T, T.count, vs, i => {
      if (T.species[i] !== si) return null; if (name === 'bamboo' && nth++ % 3) return null; const v = T.seed[i] % vs.length, k = vs[v], s = T.scale[i] * Math.min(1.25, Math.max(0.75, name === 'bamboo' ? 1 : spec.height / k.height)), seed = ((T.seed[i] * 7919) % S) / S, lean = Math.tan(T.lean[i]);
      if (k.crown) crowns.push(T.x[i], T.z[i], k.crown.centerH * s, k.crown.radius * s, k.crown.halfHeight * s, k.crown.density, 0);
      return { v, x: T.x[i], y: T.y[i], z: T.z[i], s, r: T.rot[i], lx: lean * Math.sin(T.leanDir[i]), lz: lean * Math.cos(T.leanDir[i]), seed };
    });
    add(name, vs, arrays);
  }
  // low growth and debris: kinds of the layout mapped to asset families
  const fam = (label, L, pick) => { const by = new Map(); for (let i = 0; i < L.count; i++) { const f = pick(L.kinds[L.kind[i]], i); if (!f?.length) continue; const sd = L.seed ? L.seed[i] : i, v = f[sd % f.length]; if (!by.has(v)) by.set(v, []); const seed = ((sd * 7919) % S) / S; by.get(v).push(L.x[i], L.y[i] - (v.sink || 0) * L.scale[i], L.z[i], L.scale[i], L.rot[i], (seed - 0.5) * 0.12, (((seed * 53) % 1) - 0.5) * 0.12, seed); if (v.crown) crowns.push(L.x[i], L.z[i], v.crown.centerH * L.scale[i], v.crown.radius * L.scale[i], v.crown.halfHeight * L.scale[i], v.crown.density, 0); } let k = 0; for (const [v, a] of by) engine.scatter.add({ name: `${label}${k++}`, ...v, instances: new Float32Array(a) }); };
  await step(0.86, 'Everything in its place');
  const by = (list, ...names) => list.filter(v => names.some(n => v.name.startsWith(n)));
  const shrub = { wall: bro.bushwall, aoki: by(pl.shrub, 'shrub-aucuba', 'shrub-viburnum'), azalea: by(pl.shrub, 'shrub-azalea'), sasa: by(pl.shrub, 'shrub-sasa') }, fern = { shield: by(pl.fern, 'fern-shield'), ostrich: by(pl.fern, 'fern-lady', 'fern-sword') }, blade = { tuft: by(pl.grass, 'grass-lush', 'grass-dry', 'grass-sedge'), tall: [...by(pl.grass, 'grass-panicle', 'grass-seed'), ...pl.meadow], sedge: by(pl.grass, 'grass-sedge') };
  // The tall bushes close every view like a hedge when they stand in rows, so most of them give way to low shrubs or a gap to look through.
  fam('shrub', layout.shrubs, (k, i) => (k !== 'wall' ? shrub[k] : i % 6 === 0 ? shrub.wall : i % 2 ? shrub.aoki : null)); fam('fern', layout.ferns, k => fern[k]); fam('grass', layout.grass, k => blade[k]); fam('herb', forestFloor(layout), k => (k === 'moss' ? pl.moss : k === 'ivy' ? pl.ivy : pl.herb));
  fam('rock', layout.rocks, k => (k === 'boulder' ? rocks.boulder : k === 'pebble' ? rocks.pebbleGroup : rocks.rock)); const kinds = list => Object.groupBy(list, v => v.kind), stump = kinds(rocks.stump), root = kinds(rocks.root), branch = kinds(rocks.branch);
  fam('log', layout.logs, () => rocks.log); fam('stump', layout.stumps, k => stump[k]); fam('root', layout.roots, k => root[k]); fam('branch', layout.branches, k => branch[k]); engine.scatter.settle();
  props.place(layout.props, layout); createWater(engine, layout); createCascade(engine, layout, rocks.boulder);
  const gates = createGates(engine, layout), C = layout.creek, brook = { near: 0, x: 0, z: 0 };
  await step(0.93, 'Light between the leaves'); engine.bakeVisibility(new Float32Array(crowns));

  // where the car waits in the menu: on the start lane, looking at the junction with the notice board
  const home = { x: 2.2, z: 40, heading: Math.PI }, world = {
    layout, terrain, props, gates, home, freeStart: onLane(layout, 5, 92, Math.PI),
    medals: Object.fromEntries(layout.routes.map(r => [r.id, medals(r)])),
    update(camera, dt, t) { terrain.update(camera, dt); props.update?.(dt, { time: t, camera }); },
    setNight(v) { props.setNight?.(v); },
    /** fraction of the way from a to b that is free of ground and trunks */
    collideCamera: (() => { const o = {}; return (a, b) => { const n = 5; for (let i = 2; i <= n; i++) { const k = i / n, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, h = layout.collide(x, z, 0.16, o); if (h && h.depth > 0 && layout.terrainAt(x, z) + 5 > a.y) return Math.max(0.42, k - 0.24); } return 1; }; })(),
    /** Closeness of the creek 0..1 and where it is, for the sound. */
    creekNear(x, z) { let b = 1e9, k = 0; for (let i = 0; i < C.n; i += 4) { const d = (C.x[i] - x) ** 2 + (C.z[i] - z) ** 2; if (d < b) { b = d; k = i; } } brook.near = Math.max(0, 1 - Math.sqrt(b) / 46) ** 2; brook.x = C.x[k]; brook.z = C.z[k]; if (C.fall) { const f = Math.max(0, 1 - Math.hypot(C.fall.x - x, C.fall.z - z) / 85) ** 1.4; if (f > brook.near * 0.5) { brook.near = Math.max(f, brook.near); brook.x = C.fall.x; brook.z = C.fall.z; } } return brook; }, // the waterfall carries farther than the creek
    forestAt: (x, z) => { const zn = layout.zoneAt(x, z); return zn === 'clearing' || zn?.name === 'clearing' ? 0.3 : 0.85; },
    placeName: (x, z) => { const r = layout.nearestRoad(x, z); return r && (r.dist ?? r.edge ?? 0) < 12 ? r.road?.name?.replace(/^Gabelung.*/, 'Old Fork') : null; },
  };
  return world;
}
/** Goals. lapSeconds is the time of a perfect run, a careful keyboard driver (or the test bot) needs about 1.37 times as long. */
function medals(r) { const t = r.lapSeconds, k = v => Math.round(r.lengthM * v / 1000) * 1000; return { time: { gold: Math.round(t * 1.34), silver: Math.round(t * 1.52), bronze: Math.round(t * 1.85) }, drift: { gold: k(22), silver: k(13), bronze: k(6) } }; }
