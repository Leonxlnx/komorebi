// Test scenes for src/assets/plants, started by plants.js and plants.forest.js.
//   ?atlas=n             shows layer n of the atlas (colour, normal, height / occlusion / coverage), shots 0..n
//   ?solo=1              every variant alone on open ground; shots are the variant names, with +mid or +far for more distance
//   &lod=0.3 pulls the LOD distances in, &ao=0 switches the screen-space occlusion off, &n=60 frames per shot
//   default              a planted lane edge like the reference: ferns and herbs under trees, a grass island, leaf litter
//                        plants.html has stand-in trees and litter and depends on no other module, plants.forest.html has the real cedars and the real forest floor
//                        shots move0, move1, ... drive along the lane at 8 m/s with running history, three frames apart; shot push parks the car in the grass island
import * as THREE from 'three';
import { createLab, fail } from './lab.js';
import { buildPlants } from '../src/assets/plants/index.js';
import { PlantMesh, V, polar, frame, roll } from '../src/assets/plants/mesh.js';
import { plantMaterials } from '../src/assets/plants/material.js';
import { Pass } from '../src/core/pass.js';
import { G } from '../src/core/globals.js';
import { rng, fbm2, noise2 } from '../src/core/rng.js';

const q = new URLSearchParams(location.search), solo = !!q.get('solo'), flat = q.get('atlas');
export const ISLAND = { x: -4.9, z: 7, rx: 1.7, rz: 3.2 };

function showAtlas(lab, plants) {
  const p = new Pass('atlas', 'uniform highp sampler2DArray tC,tN; uniform float uL; uniform vec2 uA; void main(){ vec2 g=uv*uA; float k=floor(g.x); vec3 t=vec3(fract(g),uL); vec4 c=texture(tC,t), n=texture(tN,t); vec3 r=mix(vec3(.18),c.rgb*3.2,step(.5,c.a)); if(k>.5) r=vec3(n.rg,.8)*step(.5,c.a); if(k>1.5) r=n.bba*vec3(1.,1.,1.)*step(.5,c.a); o=vec4(pow(g.y>1.?vec3(0.):r,vec3(1./2.2)),1.); }',
    { tC: { value: plants.textures.atlas.color }, tN: { value: plants.textures.atlas.normal }, uL: { value: 0 }, uA: { value: new THREE.Vector2(3, 3 * innerHeight / innerWidth) } });
  window.__shot = async n => { p.u.uL.value = +n; p.render(lab.engine.renderer, null); }; window.__shot(flat); window.__ready = true;
}

/** list: [x, z, scale, yaw, seed]. Plants lean a little with the slope. */
function plant(lab, variant, list) {
  if (!list.length) return null; const a = [], e = 0.4;
  for (const [x, z, s, yaw, seed] of list) { const gx = (lab.H(x + e, z) - lab.H(x - e, z)) / (2 * e), gz = (lab.H(x, z + e) - lab.H(x, z - e)) / (2 * e); a.push(x, lab.H(x, z) - variant.sink * s, z, s, yaw, -gx * 0.7, -gz * 0.7, seed); }
  return lab.engine.scatter.add({ ...variant, instances: new Float32Array(a) });
}

/** Stand-in litter made of brown leaves from the atlas, so contact and colour can be judged. The real one belongs to the ground module. */
function litter(lab, plants) {
  const { cells } = plants.textures.atlas, leafy = plantMaterials(plants.textures.atlas), M = new PlantMesh(), r = rng(8), names = ['serrate0', 'serrate1', 'aucuba1', 'viburnum0'];
  for (let i = 0; i < 95; i++) { const c = cells[names[i % 3]], a = r() * 6.28, L = r.range(0.05, 0.1), d = polar(a, r.gauss() * 0.25), p = V(r.range(-0.55, 0.55), 0.008 + 0.012 * r(), r.range(-0.55, 0.55)); M.leaf(p, roll(frame(d), r.gauss() * 0.4), L, L * c.hw, c, { segs: 2, curl: r.gauss() * 0.9, tint: r(), ao: 0.55 + 0.45 * r() }); }
  const g = M.build(), mat = leafy({ name: 'litter', shade: [2.3, 0.95, 1.25], sun: [2.9, 1.15, 1.5], leafVar: 1.1, roughness: 0.75, trans: 0.3, shine: 0.4, wear: 0, hug: true, sway: 0, flutter: 0, shadow: false }), inst = [];
  for (let x = -14; x < 14; x += 0.8) for (let z = -10; z < 34; z += 0.8) { const X = x + r() * 0.5, Z = z + r() * 0.5; if (Math.abs(X) < 2.7 + noise2(Z * 0.4, 3, 1) * 0.9) continue; inst.push(X, lab.H(X, Z), Z, r.range(0.85, 1.15), r() * 6.28, 0, 0, r()); }
  lab.engine.scatter.add({ name: 'litter', instances: new Float32Array(inst), radius: 0.8, height: 0.06, lods: [{ parts: [{ geometry: g.geometry, material: mat }], dist: 45 }] });
}

/** Triangles of the plants in the last picture, main view and all shadow cascades, per family. */
function count(E, plants) {
  const out = {}, lod = [0, 0, 0], casc = [0, 0, 0], K = a => a.map(x => Math.round(x / 1e3)).join('+'); let main = 0, shadow = 0; const of = L => L ? L.meshes.reduce((s, m) => s + (L.n * m.geometry.index.count) / 3, 0) : 0;
  for (const k in plants) { let a = 0, b = 0; for (const sp of E.scatter.species) if (plants[k].some(v => v.name === sp.name)) { sp.lists.forEach((L, i) => { a += of(L); lod[i] += of(L); }); (sp.shadowLists || []).forEach((L, i) => { b += of(L); casc[i] += of(L); }); } out[k] = `${Math.round(a / 1e3)}/${Math.round(b / 1e3)}`; main += a; shadow += b; }
  return `${Math.round(main / 1e3)}k main (LOD ${K(lod)}), ${Math.round(shadow / 1e3)}k shadow (cascades ${K(casc)})  ${JSON.stringify(out)}`;
}

/** Lane edge: groups of ferns, herbs in front, shrubs behind, seedlings in the litter, a bright island of grass. */
function forest(lab, plants) {
  const r = rng(31), buckets = new Map(), taken = [], island = (x, z) => Math.hypot((x - ISLAND.x) / ISLAND.rx, (z - ISLAND.z) / ISLAND.rz) < 1.15;
  const put = (kind, i, x, z, s, gap = 0) => { if (gap) { for (const t of taken) if (Math.hypot(t[0] - x, t[1] - z) < (t[2] + gap) * 0.5) return false; taken.push([x, z, gap]); } const v = plants[kind][i % plants[kind].length]; if (!buckets.has(v)) buckets.set(v, []); buckets.get(v).push([x, z, s, r() * 6.28, r()]); return true; };
  const field = (n, x0, x1, z0, z1, f) => { for (let i = 0; i < n; i++) f(r.range(x0, x1), r.range(z0, z1)); };
  const edge = z => 3.5 + noise2(z * 0.25, 1, 4) * 1.2, group = (x, z, k) => noise2(x * 0.16 + k * 9, z * 0.16, 12 + k);
  field(900, -22, 22, -14, 60, (x, z) => { const a = Math.abs(x); if (a < 7) return; if (group(x, z, 3) > 0.56) put('shrub', x > 0 ? r.pick([0, 1, 2, 2]) : r.pick([1, 1, 2, 3]), x, z, r.range(0.8, 1.2), 1.5); });
  field(8000, -20, 20, -14, 60, (x, z) => { const a = Math.abs(x), e = edge(z); if (a < e + 0.55 || island(x, z)) return; const g = group(x, z, 0); if (g > 0.45) put('fern', g > 0.6 ? r.pick([0, 0, 1, 2, 3]) : r.pick([0, 1, 2, 3, 4, 5]), x, z, 0.5 + 0.85 * r() ** 1.3, 0.5); if (g > 0.4) put('herb', r.pick([7, 7, 8]), x, z, r.range(0.7, 1.4), 0.38); });
  field(6500, -14, 14, -14, 50, (x, z) => { const a = Math.abs(x), e = edge(z); if (a < e || island(x, z)) return; const g = group(x, z, 1); if (g > 0.5) put('herb', g > 0.62 ? r.pick([1, 2, 1, 3]) : r.pick([0, 2, 6, 3]), x, z, r.range(0.65, 1.25), 0.45); if (g > 0.44) put('herb', r.pick([7, 8, 8]), x, z, r.range(0.7, 1.4), 0.36); });
  field(1500, -12, 12, -10, 40, (x, z) => { const a = Math.abs(x); if (a < 2.9 || island(x, z)) return; const g = group(x, z, 5); if (g > 0.5) put('herb', r.pick([4, 4, 5]), x, z, r.range(0.7, 1.3), 0.3); });
  field(500, -12, 12, -10, 40, (x, z) => { if (Math.abs(x) > edge(z) + 0.2 && group(x, z, 6) > 0.56) put('ivy', r.int(0, 2), x, z, r.range(0.8, 1.2), 0.35); });
  field(1100, -9, 9, -10, 40, (x, z) => { const a = Math.abs(x); if (a > 2.9 && a < 6 && group(x, z, 7) > 0.5) put('grass', r.pick([2, 2, 0, 3]), x, z, r.range(0.6, 1), 0.25); });
  // the island: low patches with holes, a few taller tufts, hardly any stalks
  for (let i = 0; i < 900; i++) { const a = r() * 6.28, d = Math.sqrt(r()), x = ISLAND.x + Math.cos(a) * d * ISLAND.rx, z = ISLAND.z + Math.sin(a) * d * ISLAND.rz, n = noise2(x * 1.1 + 5, z * 1.1, 3); if (n < 0.3 + 0.32 * d * d) continue; if (i < 200) put('meadow', r.pick([0, 0, 1, 2]), x, z, r.range(0.7, 1.15), 0.5); else if (i < 520) put('grass', r.pick([0, 0, 1, 3, 0, 4]), x, z, r.range(0.5, 1.15), 0.16); }
  for (const [v, list] of buckets) plant(lab, v, list);
}

/** surroundings: optional { layout, build(lab, layout) }, replaces the stand-in trees, ground and litter. */
export async function start(surroundings = null) { try {
  const wild = (x, z) => fbm2(x * 0.5, z * 0.5, 3, 8) * 0.1, spots = {}; // specimens stand 5 m apart
  const shots = { edge: [[1.6, 1.45, -4.5], [-5, 0.55, 3.2], 55], left: [[-0.8, 1.45, -4], [5.4, 0.5, 3], 55], low: [[-2.2, 0.7, -1.5], [-5, 0.25, 1.6], 50], island: [[-1.2, 1.3, 2.4], [-4.9, 0.2, 7], 50], lane: [[-0.8, 1.6, -9], [0.4, 0.9, 6], 58], down: [[3.4, 1.3, 0.2], [4.3, 0, 1.4], 50], push: [[-1.4, 1.7, 3.2], [-4.4, 0.3, 7], 50] };
  const real = !solo && !flat && surroundings, layout = real?.layout, lab = await createLab({ car: !solo && !flat, stubTrees: !solo && !flat && !real, ground: !real, height: solo ? wild : real ? layout.heightAt : null, density: 0.028 }), E = lab.engine;
  if (real) await real.build(lab, layout);
  const look = (a, b, f) => { const c = lab.camera; c.fov = f || 50; c.position.set(a[0], a[1] + lab.H(a[0], a[2]), a[2]); c.lookAt(b[0], b[1] + lab.H(b[0], b[2]), b[2]); c.updateMatrixWorld(); };
  const specimen = s => { const [n, d] = s.split('+'), p = spots[n], k = Math.max(p.r, p.h * 0.75) * 2.3 + 0.12, m = d === 'far' ? 14 : d === 'mid' ? 5 : 1; return [[p.x + 0.35 * k * m, 0.62 * k * (m > 1 ? 0.45 * m : 1), p.z - 0.85 * k * m], [p.x, p.h * 0.4, p.z], m > 1 ? 60 / m : 46]; };
  const drive = z => look([-1.4, 1.3, z], [-3.6, 0.5, z + 6], 55), still = +(q.get('n') || 28); let driven = -10;
  window.__shot = async (s, k = still) => { // fewer frames than the lab default, the machine is shared
    if (/^move[1-9]/.test(s)) { for (let i = 0; i < 3; i++) { drive(driven += 8 / 60); lab.draw(1); } return; }
    if (lab.car) { const c = lab.car, x = s === 'push' ? -4.4 : 0, z = s === 'push' ? 7 : 0; c.position.set(x, lab.H(x, z), z); c.updateMatrixWorld(); G.uCarInv.value.copy(c.matrixWorld).invert(); }
    if (s === 'move0') drive(driven = -10); else look(...(shots[s] || specimen(s)));
    E.post.reset = true; lab.draw(k); if (!solo) console.log(s, count(E, plants));
  };
  if (q.get('lod')) E.quality.lod = +q.get('lod');
  if (q.get('ao')) G.uAOStrength.value = +q.get('ao');
  const t0 = performance.now(), plants = buildPlants(E); E.gl.finish(); console.log('plants built in', Math.round(performance.now() - t0), 'ms');
  for (const k in plants) console.log(plants[k].map(v => `${v.name} ${v.tris.join('/')} r${v.radius.toFixed(2)} h${v.height.toFixed(2)}`).join(' | '));
  if (flat) showAtlas(lab, plants);
  else {
    if (solo) { let i = 0; for (const k in plants) for (const v of plants[k]) { const x = (i % 6 - 2.5) * 5, z = Math.floor(i / 6) * 5; spots[v.name] = { x, z, r: v.radius, h: v.height }; plant(lab, v, [[x, z, 1, i * 1.3, (i * 0.37) % 1]]); i++; } }
    else { if (!real) litter(lab, plants); forest(lab, plants); }
    await window.__shot(solo ? 'fern-shield' : 'edge', 2); window.__ready = true;
  }
} catch (e) { fail(e); } }
