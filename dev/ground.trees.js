// Bare trunks and light-blocking crowns at the places the real layout gives its trees, so the ground is judged in the right light.
import * as THREE from 'three';
import { createMaterial } from '../src/core/material.js';

const SPEC = { cedar: [0.3, 2.5, 24, 0.62, 0.3], maple: [0.14, 3.3, 8.5, 0.62, 0.36], broadleaf: [0.19, 3.9, 14, 0.62, 0.34], beech: [0.27, 4.5, 18, 0.62, 0.34], bamboo: [0.055, 1.1, 13, 0.7, 0.28], sapling: [0.025, 1.2, 3.2, 0.6, 0.35] };
export function placeTrunks(engine, layout, crowns) {
  const t = layout.trees, inst = [], names = t.names;
  for (let i = 0; i < t.count; i++) { const [r, crown, h, mid, half] = SPEC[names[t.species[i]]], s = t.scale[i]; crowns.push(t.x[i], t.z[i], h * mid * s, crown * s, h * half * s, 0.5, 0); if (r > 0.1) inst.push(t.x[i], layout.heightAt(t.x[i], t.z[i]) - 0.2, t.z[i], s, i, 0, 0, (i * 0.618) % 1); }
  const trunk = new THREE.CylinderGeometry(0.1, 0.24, 16, 9).translate(0, 8, 0), mat = createMaterial({ name: 'trunk', scatter: true, surface: 'void surface(inout Surface s){ s.albedo=vec3(.09,.075,.06)*(.7+.6*vnoise(vec2(vWP.x*9.+vWP.z*9.,vWP.y*2.))); s.roughness=.9; }' });
  engine.scatter.add({ name: 'trunks', instances: new Float32Array(inst), radius: 1, height: 17, lods: [{ parts: [{ geometry: trunk, material: mat }], dist: 170 }], shadow: { lods: [0, 0, 0] }, probe: { lod: 0, dist: 40 }, cap: [9000] });
}
