// Triangle budget, open seams and CPU cost of the ground over the whole real map, without a GPU:  node dev/ground-budget.mjs
import fs from 'node:fs';
import * as THREE from 'three';
import { createLayout } from '../src/world/layout.js';
import { unpack } from '../src/world/baked.js';
import { Debris } from '../src/world/terrain/debris.js';
import { buildGround, groundSampler, maskSampler } from '../src/world/terrain/masks.js';
import { TerrainTree } from '../src/world/terrain/mesh.js';
import { groundChecks } from './ground.checks.js';

const file = process.argv[2], layout = createLayout(7, file ? unpack(new Uint8Array(fs.readFileSync(file))) : undefined), ground = buildGround(layout), heightAt = groundSampler(ground), half = layout.half;
const engine = { quality: { lod: 1 }, meshes: [], scene: new THREE.Scene(), addMesh() {} }, tex = new THREE.Texture(), tree = new TerrainTree(ground);
const debris = new Debris(engine, { heightAt, half, leaves: { color: tex, normal: tex }, maskAt: maskSampler(layout.masks, half) });
const terrain = { ground, heightAt, tree, debris, stats: { terrain: tree.stats, debris: debris.stats }, update(c) { tree.update(c, 1); debris.update(c); } };
const C = groundChecks({ lab: { engine }, terrain, layout }), b = C.budget(+process.argv[3] || 72);
for (const [name, k] of Object.entries(b.kinds)) console.log(name.padEnd(10), 'triangles', String(k.tris).padStart(4), ' most', String(k.most).padStart(5), ' of', k.cap, k.most >= k.cap ? ' FULL' : '');
console.log({ ...b, kinds: undefined, perLevel: b.perLevel.join(' ') }); console.log('stream ms', C.stream());
