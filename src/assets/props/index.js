// Entry of the prop area: man-made objects (buildProps) and natural stone and dead wood (buildRocks).
import * as THREE from 'three';
import { clamp, hashString } from '../../core/rng.js';
import * as barriers from './barriers.js';
import * as dead from './deadwood.js';
import { oldMaple, turnRed, waystone } from './oldmaple.js';
import { GlowPools } from './glow.js';
import { Kit, triangles } from './kit.js';
import { PART } from './layers.js';
import { PropMaterials } from './material.js';
import { bakeOcclusion } from './occlusion.js';
import { ROCKS, pebbleGeometry, rockGeometry } from './rocks.js';
import * as shinto from './shinto.js';
import * as signs from './signs.js';
import * as structures from './structures.js';
import { SignText } from './text.js';
import { bakePropTextures } from './textures.js';

// make(kit, options), base: nominal [w, h, length] that instances stretch, dist: end of each LOD in m, reach: height of soil splashes, ground: false = no floor for the occlusion, conform: 1 = every point follows the ground below it
const TYPES = {
  signShelter: { make: signs.signShelter, dist: [18, 48, 280] },
  signpost: { make: signs.signpost, dist: [13, 38, 170] },
  milestone: { make: signs.milestone, dist: [10, 28, 110], reach: 0.12 },
  mailbox: { make: signs.mailbox, dist: [12, 34, 160] },
  bench: { make: signs.bench, dist: [13, 36, 150] },
  torii: { make: shinto.torii, base: [6.8, 4.5, 0], dist: [24, 60, 320] },
  lantern: { make: shinto.lantern, dist: [11, 32, 180], reach: 0.12 },
  jizo: { make: shinto.jizo, dist: [8, 24, 110], reach: 0.07 },
  oldMaple: { make: oldMaple, dist: [24, 70, 340], reach: 0.1, conform: 1 },
  waystone: { make: waystone, dist: [16, 44, 240], reach: 0.16 },
  stairs: { make: shinto.stairs, dist: [34, 70, 260], reach: 0.02 },
  shrine: { make: shinto.shrine, dist: [26, 60, 320], reach: 0.12 },
  bridge: { make: structures.bridge, dist: [30, 65, 300], ground: false },
  teahouse: { make: structures.teahouse, dist: [30, 70, 340], reach: 0.12 },
  fence: { make: barriers.fence, base: [0, 0, 3], dist: [12, 32, 140] },
  bambooFence: { make: barriers.bambooFence, base: [0, 0, 3], dist: [10, 28, 100] },
  guardrail: { make: barriers.guardrail, base: [0, 0, 3], dist: [16, 45, 200] },
};
const shared = new WeakMap();
/** Textures and materials are shared by props and stones of one engine. */
export function propKit(engine) { if (!shared.has(engine)) { const tex = bakePropTextures(engine); shared.set(engine, { tex, mats: new PropMaterials(tex) }); } return shared.get(engine); }
const bit = part => 1 << (part - PART.endpost);

/** Barriers are modelled with the lane on +x: pieces on the left side of a lane are turned around. */
function faceLane(p) { if (!(p.side > 0)) return p; const e = p.ends || 0; return { ...p, rot: p.rot + Math.PI, pitch: -(p.pitch || 0), ends: ((e & 1) << 1) | (e >> 1) }; }

export function buildProps(engine) {
  const { tex, mats } = propKit(engine), U = mats.uniforms, text = new SignText(), params = [], stats = {}, pools = new GlowPools(engine), lanterns = [];
  let paramTex = null;
  /** Writes three texels per instance and returns the seed that carries its number. */
  const param = (a, b, c) => { params.push(...a, ...b, ...c); return (params.length / 12 - 0.5) / 4096; };

  /**
   * list: items { type, x, y, z, rot, scale, seed, ...type specific } as in layout.props.
   * world (the layout, optional): lanterns = the twelve to collect, heightAt / terrainAt shape the bridge.
   */
  function place(list, world = {}) {
    const groups = new Map(), jobs = [], push = (type, p) => { if (!groups.has(type)) groups.set(type, []); groups.get(type).push(p); };
    let run = 0;
    for (const p of list) {
      if (p.type === 'fence') { if ((p.ends || 0) & 1) run++; push(p.style === 'bamboo' || (!p.style && run % 2 === 0) ? 'bambooFence' : 'fence', faceLane(p)); }
      else if (TYPES[p.type]) push(p.type, p.type === 'guardrail' ? faceLane(p) : p);
    }
    for (const l of world.lanterns || []) push('lantern', { ...l, type: 'lantern', rot: l.rot ?? l.id * 1.3, scale: l.scale ?? 1, collect: l.id });
    const species = [...groups].map(([type, items]) => {
      const T = TYPES[type], options = type === 'bridge' ? bridgeOptions(items[0], world) : items[0], lods = [0, 1, 2].map(lod => { const k = new Kit(hashString(type), lod); T.make(k, options); return k.build(); });
      jobs.push(...lods.map(geometry => ({ geometry, ground: T.ground === false ? null : 0 }))); stats[type] = lods.map(triangles); return { type, T, items, lods };
    });
    bakeOcclusion(engine.renderer, jobs); species.forEach(add); pools.build();
    for (const p of groups.get('oldMaple') || []) turnRed(engine.scatter, p); // the forest has to be planted before
    U.tText.value = text.texture();
    const rows = Math.ceil(params.length / 384), d = new Float32Array(rows * 384); d.set(params); paramTex = U.tParam.value = new THREE.DataTexture(d, 96, rows, THREE.RGBAFormat, THREE.FloatType); paramTex.needsUpdate = true;
  }
  function add({ type, T, items, lods }) {
    const data = new Float32Array(items.length * 8), material = mats.prop({ name: type, base: T.base, perInstance: true, reach: T.reach, conform: T.conform }); lods[0].computeBoundingBox(); const box = lods[0].boundingBox;
    let stretch = 1;
    items.forEach((p, i) => {
      const labels = Array.isArray(p.text) ? p.text.slice(0, 3) : [], rows = [-1, -1, -1, -1], s = p.scale ?? 1; labels.forEach((q, j) => { rows[j] = text.row(q); });
      if (type === 'signShelter') rows[0] = 1000; else if (type === 'milestone') rows[0] = text.row(p.number ?? 1); else if (type === 'torii') rows[0] = text.row('|狐森神社'); else if (type === 'waystone') rows[0] = text.row('|木の葉辻');
      let flags = labels.reduce((f, _, j) => f | bit(PART.arm1 + j), 0); if ((p.ends || 0) & 2) flags |= bit(PART.endpost); if (type === 'torii' && (p.rope ?? p.order === 0)) flags |= bit(PART.rope);
      const lit = p.collect == null && p.lit ? 1 : 0, id = params.length / 12, seed = param([p.w || T.base?.[0] || 0, p.h || T.base?.[1] || 0, p.length || T.base?.[2] || 0, Math.tan(p.pitch || 0)], [lit, 0, 0, flags], rows);
      data.set([p.x, p.y, p.z, s, p.rot || 0, 0, 0, seed], i * 8); if (T.base?.[0]) stretch = Math.max(stretch, (p.w || 0) / T.base[0], (p.h || 0) / T.base[1]); if (T.base?.[2]) stretch = Math.max(stretch, (p.length || 0) / T.base[2]);
      const rot = p.rot || 0, ahead = (z, o) => pools.add({ x: p.x + Math.sin(rot) * z * s, y: p.y + o.h * s, z: p.z + Math.cos(rot) * z * s, rot, ...o });
      if (type === 'lantern') { const pool = ahead(0, { h: 1.3, r: 5.5, core: 0.42, power: lit }); if (p.collect != null) lanterns[p.collect] = { id, pool, lit: 0 }; }
      if (type === 'teahouse') ahead(1.45, { h: 1.5, r: 8, half: 2.8, windows: true, power: 0.55 });
      if (type === 'shrine') ahead(1.05, { h: 2.1, r: 6, half: 1.05, windows: true, power: 0.4 }); // two paper lanterns
    });
    const radius = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * 1.05 * stretch;
    engine.scatter.add({ name: `prop:${type}`, instances: data, radius, height: box.max.y * stretch, lods: lods.map((geometry, i) => ({ parts: [{ geometry, material }], dist: T.dist[i] })), fade: 0.12, shadow: { lods: [0, 1, 2] }, probe: { lod: 1, dist: 45 }, lodScale: false });
  }
  /** Fire of a collectable lantern, 0 = cold, 1 = burning; values between fade in. */
  function setLantern(index, lit) { const l = lanterns[index]; if (!l) return; l.lit = clamp(lit); paramTex.image.data[l.id * 12 + 4] = l.lit; paramTex.needsUpdate = true; pools.set(l.pool, l.lit); }
  let nightSet = null;
  /** 0..1, replaces the value of the weather preset. */
  function setNight(v) { nightSet = v == null ? null : +v; }
  /** Night (state.night, setNight or the weather preset) drives windows and light pools. */
  function update(dt, state = {}) { const night = state.night ?? nightSet ?? engine.sky.preset?.night ?? 0; U.uFire.value.x += dt; U.uFire.value.y = 0.35 + 0.65 * night; U.uNight.value = night; pools.update(dt, night); }
  return { place, update, setLantern, setNight, lanterns, stats, textureBytes: tex.bytes };
}

/** Deck profile and creek bed along the bridge, relative to its origin. */
function bridgeOptions(p, { heightAt, terrainAt }) {
  if (!heightAt) return p; const s = Math.sin(p.rot), c = Math.cos(p.rot), H = p.length / 2 - 0.05, at = (f, z) => f(p.x + s * z, p.z + c * z) - p.y;
  const deck = z => { const q = clamp(z, -H, H), e = q < 0 ? 0.4 : -0.4; return at(heightAt, q) + (z - q) * (at(heightAt, q) - at(heightAt, q + e)) / -e; };
  return { ...p, water: p.water - p.y, deck, bed: z => (terrainAt ? at(terrainAt, z) : p.water - p.y - 0.8) };
}

const LOGS = [{ kind: 'fallen', length: 4.2, seed: 3 }, { kind: 'fallen', length: 6.4, seed: 8 }, { kind: 'fallen', length: 8.6, seed: 13, bare: 1 }, { kind: 'cut', length: 4.4, seed: 21, cut: true }, { kind: 'cut', length: 6.6, seed: 27, cut: true }];
const STUMPS = [{ kind: 'sawn', sawn: true, seed: 4 }, { kind: 'broken', sawn: false, seed: 9, h: 0.62 }, { kind: 'sawn', sawn: true, seed: 15, h: 0.34 }];
const BRANCHES = [{ kind: 'twig', seed: 5 }, { kind: 'twig', seed: 17 }, { kind: 'branch', seed: 6 }, { kind: 'branch', seed: 28 }, { kind: 'fork', seed: 7 }], ROOTS = [{ kind: 'spread', seed: 2 }, { kind: 'spread', seed: 12 }, { kind: 'arch', arch: true, seed: 3 }];

/**
 * Scatter variants: { rock, boulder, pebbleGroup, log, stump, branch, root }, each a list of
 * { kind, length?, lods: [{ parts, dist }], radius, height, shadow, probe, fade, cap } ready for engine.scatter.add.
 */
export function buildRocks(engine) {
  const { mats } = propKit(engine), jobs = [], out = {}, stone = mats.stone({ name: 'rock' }), pebble = mats.stone({ name: 'pebble', conform: 1, scale: 0.5 }), wood = mats.prop({ name: 'deadwood', conform: 1, reach: 0.05 });
  const variant = (geos, material, dist, extra) => { for (const geometry of geos) jobs.push({ geometry, ground: 0 }); geos[0].computeBoundingBox(); const b = geos[0].boundingBox; return { lods: geos.map((geometry, i) => ({ parts: [{ geometry, material }], dist: dist[i] })), radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z), height: b.max.y, fade: 0.16, tris: geos.map(triangles), ...extra }; };
  const L3 = [0, 1, 2], made = (make, o) => L3.map(lod => { const k = new Kit(700 + o.seed, lod); make(k, o); return k.build(); });
  out.rock = ROCKS.rock.map((_, i) => variant(L3.map(l => rockGeometry('rock', i, l)), stone, [9, 26, 95], { kind: 'stone', shadow: { lods: [1, 2, 2] }, probe: { lod: 2, dist: 25 } }));
  out.boulder = ROCKS.boulder.map((_, i) => variant(L3.map(l => rockGeometry('boulder', i, l)), stone, [14, 42, 170], { kind: 'boulder', shadow: { lods: [1, 1, 2] }, probe: { lod: 2, dist: 45 } }));
  out.pebbleGroup = L3.map(i => variant(L3.map(l => pebbleGeometry(i, l)), pebble, [6, 15, 38], { kind: 'pebble', shadow: { lods: [1, null, null] }, probe: null }));
  out.log = LOGS.map(o => variant(made(dead.log, o), wood, [11, 32, 120], { kind: o.kind, length: o.length, shadow: { lods: [1, 1, 2] }, probe: { lod: 2, dist: 40 } }));
  out.stump = STUMPS.map(o => variant(made(dead.stump, o), wood, [9, 26, 90], { kind: o.kind, shadow: { lods: [1, 1, 2] }, probe: { lod: 2, dist: 30 } }));
  out.branch = BRANCHES.map(o => variant(made(dead.branch, o), wood, o.kind === 'twig' ? [5, 13, 32] : [8, 20, 55], { kind: o.kind, shadow: { lods: [1, 2, null] }, probe: null }));
  out.root = ROOTS.map(o => variant(made(dead.root, o), wood, [8, 20, 55], { kind: o.kind, shadow: { lods: [1, 2, null] }, probe: null }));
  bakeOcclusion(engine.renderer, jobs); return out;
}
