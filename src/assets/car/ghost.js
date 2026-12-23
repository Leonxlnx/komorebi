// Best-run ghost: the same body as a pale, dithered silhouette without collision.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMaterial, applyMaterial } from '../../core/material.js';
export function createGhost(engine, set) {
  const mat = createMaterial({ name: 'ghost', dynamic: true, shadow: false, probe: false, alpha: 'float alphaAt(){ vec3 v=normalize(uCam-vWP); float rim=pow(1.-abs(dot(normalize(vN),v)),1.6); return .37+rim*.42; }', surface: 'void surface(inout Surface s){ s.albedo=vec3(.5,.55,.55); s.roughness=.6; s.emissive=vec3(.35,.42,.42); }' });
  const pick = [...set.body.filter(p => ['paint', 'carbon', 'blackPlastic'].includes(p.material)).map(p => p.geometry), ...set.wheels.flatMap(w => w.spin.filter(p => ['rubber', 'rimFace', 'rimDark'].includes(p.material)).map(p => p.geometry.clone().translate(...w.position)))].map(g => { const o = new THREE.BufferGeometry(); const n = g.index ? g.toNonIndexed() : g; o.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(n.attributes.position.array), 3)); o.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n.attributes.normal.array), 3)); return o; });
  const root = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(pick, false)); applyMaterial(m, mat, { shadow: false, probe: false }); m.frustumCulled = false; root.add(m); engine.addMesh(root); root.visible = false;
  const n = { x: 0, y: 1, z: 0 }, up = new THREE.Vector3(), q = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0);
  return { root, pose(p, layout) { layout.normalAt(p.x, p.z, n); up.set(n.x, n.y, n.z); root.position.set(p.x, layout.heightAt(p.x, p.z), p.z); root.quaternion.setFromUnitVectors(y, up).multiply(q.setFromAxisAngle(y, p.heading)); root.updateMatrixWorld(true); } };
}
