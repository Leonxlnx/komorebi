// Clay model of the layout from the chase camera. Only for judging composition, sight and terrain, never used by the game.
import * as THREE from 'three';
import { createLayout } from '../src/world/layout.js';

const L = window.L = createLayout(7), W = innerWidth, H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setSize(W, H); document.body.append(renderer.domElement);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xc9d2d3); scene.fog = new THREE.Fog(0x9aa8a0, 30, 420);
scene.add(new THREE.HemisphereLight(0xdfe8ec, 0x4a3b28, 2.2)); const sun = new THREE.DirectionalLight(0xfff2dc, 1.6); sun.position.set(-0.5, 1, -0.4); scene.add(sun);
const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 1500), V = (r, g, b) => new THREE.Color(r / 255, g / 255, b / 255).convertSRGBToLinear();

function terrain(cx, cz, half, step) {
  const n = Math.round(2 * half / step) + 1, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6), M = L.masks, C = new THREE.Color();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = Math.min(511, Math.max(-511, cx - half + i * step)), z = Math.min(511, Math.max(-511, cz - half + j * step)), k = j * n + i, m = (Math.floor((z + 512) / M.cell) * M.size + Math.floor((x + 512) / M.cell)) * 4, e = (Math.floor(z + 512) * 1024 + Math.floor(x + 512)) * 4;
    pos[k * 3] = x; pos[k * 3 + 1] = L.terrainAt(x, z) + L.surfaceDetail(x, z); pos[k * 3 + 2] = z;
    const g = M.groundmap, r = M.roadmap; C.copy(V(74, 62, 48)).lerp(V(122, 84, 56), g[m] / 255 * 0.85).lerp(V(74, 92, 42), g[m + 1] / 255 * 0.7).lerp(V(110, 108, 100), g[m + 2] / 255 * 0.8).lerp(V(96, 84, 68), r[m] / 255).lerp(V(84, 86, 88), r[m] / 255 * M.extra[e] / 255);
    C.multiplyScalar((1 - r[m + 2] / 255 * 0.3) * (1 - g[m + 3] / 255 * 0.35)); C.toArray(col, k * 3);
  }
  for (let j = 0, q = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; idx[q++] = a; idx[q++] = a + n; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + n; idx[q++] = a + n + 1; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
}
const group = new THREE.Group(); scene.add(group);
const dummy = new THREE.Object3D(), tilt = new THREE.Quaternion(), axis = new THREE.Vector3(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
function scatter(geo, colour, items, place) {
  if (!items.length) return;
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), items.length), c = new THREE.Color();
  items.forEach((i, k) => { place(i); dummy.updateMatrix(); mesh.setMatrixAt(k, dummy.matrix); c.copy(colour(i)).multiplyScalar(0.75 + 0.5 * ((i * 0.618) % 1)); mesh.setColorAt(k, c); });
  mesh.frustumCulled = false; group.add(mesh);
}
const solid = (w, h, d, colour, x, y, z, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: colour })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); group.add(m); };

function build(cx, cz, far = 260) {
  group.clear(); group.add(terrain(cx, cz, 110, 0.5)); const big = terrain(cx, cz, 420, 4); big.position.y = -0.8; group.add(big);
  const T = L.trees, pick = (l, r, f = () => true) => { const o = []; for (let i = 0; i < l.count; i++) if ((l.x[i] - cx) ** 2 + (l.z[i] - cz) ** 2 < r * r && f(i)) o.push(i); return o; };
  const lean = i => { axis.set(Math.cos(T.leanDir[i]), 0, -Math.sin(T.leanDir[i])); tilt.setFromAxisAngle(axis, T.lean[i]); spin.setFromAxisAngle(up, T.rot[i]); dummy.quaternion.copy(tilt).multiply(spin); };
  const bark = [V(92, 70, 56), V(70, 60, 50), V(66, 58, 48), V(108, 104, 94), V(112, 128, 62), V(70, 60, 50)], leaf = [V(34, 52, 34), V(116, 124, 48), V(52, 72, 34), V(84, 102, 44), V(112, 136, 62), V(118, 134, 52)];
  const stem = new THREE.CylinderGeometry(0.55, 1, 1, 7).translate(0, 0.5, 0), blob = new THREE.IcosahedronGeometry(1, 1), cone = new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0);
  T.names.forEach((name, sp) => {
    const s = T.specs[name], all = pick(T, far, i => T.species[i] === sp);
    scatter(stem, () => bark[sp], all, i => { lean(i); dummy.position.set(T.x[i], T.y[i] - 0.1, T.z[i]); dummy.scale.set(s.trunk * T.scale[i], s.height * T.scale[i] * 0.86, s.trunk * T.scale[i]); });
    if (sp === 0) scatter(cone, () => leaf[sp], all, i => { lean(i); dummy.position.set(T.x[i], T.y[i] + s.height * T.scale[i] * 0.42, T.z[i]); dummy.scale.set(s.crown * T.scale[i], s.height * T.scale[i] * 0.6, s.crown * T.scale[i]); });
    else for (const [h, r, o] of [[0.62, 0.72, 0.35], [0.8, 0.8, -0.25], [0.95, 0.5, 0]]) scatter(blob, () => leaf[sp], all, i => {
      lean(i); const y = s.height * T.scale[i] * h, q = Math.sin(T.lean[i]) * y, a = T.rot[i] + h * 9, c = s.crown * T.scale[i];
      dummy.position.set(T.x[i] + Math.sin(T.leanDir[i]) * q + Math.cos(a) * c * o, T.y[i] + y, T.z[i] + Math.cos(T.leanDir[i]) * q + Math.sin(a) * c * o); dummy.scale.set(c * r, c * r * 0.62, c * r);
    });
  });
  const free = l => i => { dummy.rotation.set(0, l.rot[i], 0); dummy.position.set(l.x[i], l.y[i], l.z[i]); };
  const S = L.shrubs, sizes = [[0.75, 0.55], [1.25, 1.35], [0.6, 0.45], [0.6, 0.35]], tones = [V(48, 76, 38), V(30, 50, 30), V(96, 104, 44), V(92, 116, 58)];
  scatter(blob, i => tones[S.kind[i]], pick(S, 150), i => { free(S)(i); const [r, h] = sizes[S.kind[i]]; dummy.position.y += h * S.scale[i] * 0.7; dummy.scale.set(r * S.scale[i], h * S.scale[i], r * S.scale[i]); });
  scatter(cone, () => V(78, 112, 48), pick(L.ferns, 110), i => { free(L.ferns)(i); dummy.position.y += 0.55 * L.ferns.scale[i]; dummy.rotation.x = Math.PI; dummy.scale.set(0.55 * L.ferns.scale[i], 0.6 * L.ferns.scale[i], 0.55 * L.ferns.scale[i]); });
  scatter(cone, () => V(128, 142, 56), pick(L.grass, 90), i => { free(L.grass)(i); dummy.scale.set(0.14 * L.grass.scale[i], 0.45 * L.grass.scale[i], 0.14 * L.grass.scale[i]); });
  scatter(blob, () => V(116, 114, 106), pick(L.rocks, 120), i => { free(L.rocks)(i); const q = L.rocks.scale[i]; dummy.scale.set(q * 0.75, q * 0.5, q * 0.6); });
  scatter(stem, () => V(94, 76, 58), pick(L.logs, 150), i => { free(L.logs)(i); dummy.rotation.set(Math.PI / 2, L.logs.rot[i], 0, 'YXZ'); dummy.position.x -= Math.sin(L.logs.rot[i]) * L.logs.length[i] / 2; dummy.position.z -= Math.cos(L.logs.rot[i]) * L.logs.length[i] / 2; dummy.position.y += 0.15; dummy.scale.set(0.2, L.logs.length[i], 0.2); });
  scatter(stem, () => V(120, 100, 74), pick(L.branches, 60), i => { free(L.branches)(i); dummy.rotation.set(Math.PI / 2, L.branches.rot[i], 0, 'YXZ'); dummy.position.y += 0.03; dummy.scale.set(0.025, L.branches.scale[i] * 1.2, 0.025); });
  for (const p of L.props) {
    if (Math.hypot(p.x - cx, p.z - cz) > 240) continue;
    const c = Math.cos(p.rot), s = Math.sin(p.rot), side = d => [p.x + c * d, p.z - s * d];
    if (p.type === 'torii') { for (const q of [-1, 1]) { const [x, z] = side(q * p.w / 2); solid(0.36, p.h, 0.36, 0xb8321c, x, p.y + p.h / 2, z, p.rot); } solid(p.w + 1.6, 0.4, 0.45, 0xb8321c, p.x, p.y + p.h, p.z, p.rot); solid(p.w + 0.2, 0.26, 0.3, 0xb8321c, p.x, p.y + p.h - 0.9, p.z, p.rot); }
    else if (p.type === 'signShelter') { solid(0.16, 1.3, 0.16, 0x7a5a36, p.x, p.y + 0.6, p.z, p.rot); solid(1.05, 0.8, 0.12, 0xa8783c, p.x, p.y + 1.5, p.z, p.rot); solid(1.4, 0.08, 0.7, 0x4a3826, p.x, p.y + 2, p.z, p.rot); }
    else if (p.type === 'signpost') { solid(0.14, 1.6, 0.14, 0x6a5238, p.x, p.y + 0.8, p.z, p.rot); solid(0.9, 0.2, 0.05, 0x8a6c46, p.x, p.y + 1.45, p.z, p.rot); }
    else if (p.type === 'bridge') { solid(p.w + 0.5, 0.3, p.length + 0.8, 0x7a5836, p.x, p.y - 0.17, p.z, p.rot); for (const q of [-1, 1]) { const [x, z] = side(q * (p.w / 2 + 0.2)); solid(0.12, 0.12, p.length, 0x9a3a22, x, p.y + 0.95, z, p.rot); } }
    else if (p.type === 'stairs') solid(p.w, 0.2, Math.hypot(p.length, p.rise), 0x8c8a82, p.x + s * p.length / 2, p.y + p.rise / 2, p.z + c * p.length / 2, p.rot, -Math.atan2(p.rise, p.length));
    else if (p.type === 'fence' || p.type === 'guardrail') { const m = p.type === 'fence'; solid(m ? 0.09 : 0.06, m ? 0.12 : 0.3, p.length, m ? 0x7a6040 : 0xc8ccca, p.x, p.y + (m ? 0.85 : 0.6), p.z, p.rot, -p.pitch); }
    else if (p.type === 'shrine' || p.type === 'teahouse') { solid(p.w, p.h * 0.55, p.d, 0x8a5a3c, p.x, p.y + p.h * 0.28, p.z, p.rot); solid(p.w + 1.8, 0.5, p.d + 1.8, 0x33302e, p.x, p.y + p.h * 0.66, p.z, p.rot); }
    else solid(0.35, 0.8, 0.35, 0x9a9a92, p.x, p.y + 0.4, p.z, p.rot);
  }
  for (const l of L.lanterns) if (Math.hypot(l.x - cx, l.z - cz) < 200) solid(0.5, 1, 0.5, 0xffb347, l.x, l.y + 0.5, l.z);
  const water = [], ids = [], C = L.creek; for (let i = 0; i < C.n; i++) { for (const q of [-1, 1]) water.push(C.x[i] + C.tz[i] * q * C.width[i] * 0.6, C.y[i], C.z[i] - C.tx[i] * q * C.width[i] * 0.6); if (i) ids.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(water, 3)); wg.setIndex(ids); wg.computeVertexNormals(); group.add(new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: 0x4f7a80, side: THREE.DoubleSide })));
}

/** Chase camera on a route: `at` is a point on the map, the closest line sample is used. */
function chase(route, x, z, back = 5.2, height = 1.6, car = true) {
  const l = L.routes.find(r => r.id === route).line; let b = 0, bd = 1e9;
  for (let i = 0; i < l.n; i++) { const d = (l.x[i] - x) ** 2 + (l.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
  build(l.x[b], l.z[b]);
  const a = (b - Math.round(back) + l.n) % l.n, f = (b + 9) % l.n;
  if (car) solid(1.98, 0.75, 4.66, 0x16191a, l.x[b], L.heightAt(l.x[b], l.z[b]) + 0.55, l.z[b], Math.atan2(l.tx[b], l.tz[b]));
  camera.fov = 48; camera.position.set(l.x[a], L.heightAt(l.x[a], l.z[a]) + height, l.z[a]); camera.lookAt(l.x[f], L.heightAt(l.x[f], l.z[f]) + 0.9, l.z[f]); camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}
const SHOTS = {
  start: ['waldrunde', 6, 86], junction: ['waldrunde', 1, 34], junction2: ['bergkamm', -46, -4], maple: ['waldrunde', -130, -10], bridge: ['waldrunde', -322, -26], meadow: ['waldrunde', -390, 110], ford: ['waldrunde', -150, 372], cedar: ['waldrunde', -5, 200],
  torii: ['schreinpfad', 352, 90], stairs: ['schreinpfad', 316, 108], bamboo: ['schreinpfad', 310, 302], hairpin: ['schreinpfad', 330, 262], climb: ['bergkamm', 372, -170], kehre: ['bergkamm', 276, -223], ridge: ['bergkamm', 250, -382], view: ['bergkamm', 110, -374], jump: ['bergkamm', -118, -378], descent: ['bergkamm', -330, -262], south: ['schreinpfad', 20, 346],
};
window.__shot = async n => chase(...SHOTS[n]);
await window.__shot('start');
window.__ready = true;
