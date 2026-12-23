// Test bench for the conifers.
//   (default)            a lane through a conifer forest, shots lane, edge, trunk, foot, moss, up, deep, far, sky
//   ?view=lods&sp=cedar  every variant with each LOD side by side at the same distance
//   ?view=atlas          the baked textures
import * as THREE from 'three';
import { createLab, fail } from './lab.js';
import { atlasView } from './conifer.atlas.js';
import { rng, fbm2, smoothstep } from '../src/core/rng.js';
import { bakeBark, bakeEpiphytes } from '../src/assets/trees/conifer/bark.js';
import { bakeSprays } from '../src/assets/trees/conifer/sprays.js';
import { buildConifers } from '../src/assets/trees/conifer.js';
const q = new URLSearchParams(location.search), view = q.get('view');

const addAll = (E, set, list) => { for (const [v, inst] of list) if (inst.length) E.scatter.add({ ...v, instances: new Float32Array(inst) }); };
const crownsOf = (list) => list.flatMap(([v, inst]) => { const o = []; for (let i = 0; i < inst.length; i += 8) { const s = inst[i + 3], c = v.crown; o.push(inst[i], inst[i + 2], c.centerH * s, c.radius * s, c.halfHeight * s, c.density, 0); } return o; });

async function forest() {
  const kind = q.get('grove') || 'mix';
  const lab = await createLab({ stubTrees: false }), shots = {
    lane: [[-2.6, 1.6, -6.4], [1.6, 1.1, 3], 48], edge: [[1.9, 1.35, -5], [-3.5, 1.55, 6], 50], trunk: [[-1.6, 1.5, -1.2], [-5.2, 1.5, 1.6], 48], foot: [[-2.8, 1.0, -0.4], [-5.2, 0.35, 1.6], 45], moss: [[-6.7, 1.45, 3.9], [-4.9, 1.0, 1.6], 50], up: [[0, 1.6, -4], [-5, 12, 8], 60], deep: [[0.5, 1.6, 0], [-22, 2.6, 9], 50], far: [[0, 2.2, -60], [0, 6, 20], 40], lane2: [[-2.6, 1.6, -5.2], [1.6, 1.1, 4.2], 48], sky: [[0, 9, -46], [-8, 13, 20], 40],
  }; lab.shots = shots;
  const E = lab.engine, H = lab.H, t0 = performance.now(), set = buildConifers(E); console.log('build ms', Math.round(performance.now() - t0));
  const r = rng(9), at = [], lists = new Map(), put = (v, x, z, s) => { if (!lists.has(v)) lists.set(v, []); lists.get(v).push(x, H(x, z) - 0.04, z, s, r() * 6.283, r.gauss() * 0.012, r.gauss() * 0.012, r()); at.push([x, z]); };
  const free = (x, z, d) => at.every(p => Math.hypot(p[0] - x, p[1] - z) > d), C = set.cedar, Y = set.cedarYoung, B = set.bamboo;
  if (kind !== 'bamboo') { put(C[0], -4.9, 1.6, 1); put(C[1], -6.6, 7.4, 1); put(C[2], 5.1, 5.2, 1.02); put(C[0], 4.6, 12.5, 0.96); }
  for (let i = 0; i < 9000; i++) { const x = r.range(-120, 120), z = r.range(-90, 124), d = Math.abs(x); if (d < 4.4) continue; const grove = kind === 'bamboo' || (kind === 'mix' && x > 6 && z > 22 && z < 60 && B.length);
    if (grove && B.length) { if (free(x, z, 1.9)) put(r.pick(B), x, z, r.range(0.85, 1.12)); continue; }
    if (!free(x, z, d < 14 ? 3.1 : 3.6)) continue; const edge = x > 0 && d < 9 && z > 14; put(edge && r() < 0.6 ? r.pick([C[3], C[4]]) : r() < 0.13 ? r.pick(Y) : r.pick(r() < 0.82 ? [C[0], C[1], C[2]] : [C[3], C[4]]), x, z, r.range(0.86, 1.08)); }
  const list = [...lists]; addAll(E, set, list); lab.setCrowns(crownsOf(list)); window.set = set; return lab;
}

async function lods() { // open ground, one row per variant
  const sp = q.get('sp') || 'cedar', dist = +(q.get('d') || 0);
  const lab = await createLab({ stubTrees: false, car: false, height: (x, z) => fbm2(x * 0.05, z * 0.05, 2, 1) * 0.2 * smoothstep(0, 5, Math.abs(x)) }); lab.shots = { all: [[0, 1.7, -46], [0, 12.5, 0], 40], near: [[0, 1.7, -14], [0, 5, 0], 50], crown: [[0, 16, -17], [0, 16.5, 0], 45], small: [[0, 2.2, -13], [0, 2.8, 0], 46], bam: [[0, 1.7, -24], [0, 6, 0], 44], half: [[0, 1.7, -90], [0, 9, 0], 20], wide: [[0, 1.7, -170], [0, 8, 0], 10] };
  const E = lab.engine, set = buildConifers(E), v = set[sp][+(q.get('v') || 0)], crowns = [], n = v.lods.length, gap = v.radius * 1.7; for (const s of set[sp]) console.log(s.name, s.lods.map(l => l.triangles).join(' '));
  lab.shots.close = [[gap * 1.5 - 0.4, 1.65, -3.4], [gap * 1.5, 1.7, 0], 50];                       // the finest level as seen from the car
  v.lods.forEach((l, i) => { const x = (i - (n - 1) / 2) * gap; E.scatter.add({ ...v, name: v.name + i, lods: [{ parts: l.parts, dist: 900 }], shadow: { lods: [0, 0, 0] }, probe: null, instances: new Float32Array([-x, 0, 0, 1, +(q.get('yaw') || 0), 0, 0, 0.5]) }); crowns.push(-x, 0, v.crown.centerH, v.crown.radius, v.crown.halfHeight, v.crown.density * 0.5, 0); });
  lab.setCrowns(crowns); window.set = set; return lab;
}

async function main() {
  if (view === 'atlas') atlasView(r => { const s = q.get('set') || 'bark,epi,sprays', o = {}; if (s.includes('bark')) o.bark = { ...bakeBark(r), aspect: 0.5 }; if (s.includes('epi')) o.epi = { ...bakeEpiphytes(r), rep: 2 }; if (s.includes('sprays')) { const t = bakeSprays(r); o.twig = { ...t.twigs, aspect: 0.775 }; o.bough = { ...t.boughs, aspect: 0.5 }; } if (s.includes('far')) o.far = { ...buildConifers({ renderer: r }).textures.impostors, aspect: 0.25 }; return o; });
  else { const lab = await (view === 'lods' ? lods() : forest()); 
    // own shot function: fewer frames than the lab default, optional step for motion checks: name~sideways~forwards in metres
    const cam = lab.camera, frames = +(q.get('n') || 26);
    window.__shot = async name => { const [k, dx = 0, dz = 0] = name.split('~'), [a, b, f] = lab.shots[k]; cam.fov = f || 50; cam.position.set(a[0], a[1] + lab.H(a[0], a[2]), a[2]); cam.lookAt(b[0], b[1] + lab.H(b[0], b[2]), b[2]); cam.translateX(+dx); cam.translateZ(-dz); cam.updateMatrixWorld(); lab.engine.post.reset = true; lab.draw(frames); };
    lab.draw(6); window.__ready = true; }
}
main().catch(fail); // not awaited at the top level: the page counts as loaded at once and the build may take its time
