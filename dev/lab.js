// Shared test bench: engine, a lane through stand-in forest, weather, cameras, screenshots, GPU timing.
//   const lab = await createLab({ shots: { name: [[camera xyz],[target xyz], fov?] }, stubTrees: true, car: true });
//   lab.engine, lab.H(x,z) ground height, lab.lane = 5 (half width), lab.sun; finish with lab.ready('firstShot')
// URL: ?w=bedeckt|golden|nebel|regen|nacht  &q=low|medium|high|ultra  &live=1 (free running, drag to orbit)
import * as THREE from 'three';
import { Engine } from '../src/core/engine.js';
import { createMaterial, applyMaterial } from '../src/core/material.js';
import { rng, fbm2, smoothstep } from '../src/core/rng.js';
import { G } from '../src/core/globals.js';

export async function createLab({ shots = {}, stubTrees = true, car = true, ground = true, height = null, crowns = [], density = 0.035, fov = 50 } = {}) {
  const q = new URLSearchParams(location.search), canvas = document.getElementById('c');
  const E = new Engine(canvas, { quality: q.get('q') || 'high' }); window.E = E; E.resize(innerWidth, innerHeight);
  const H = height || ((x, z) => fbm2(x * 0.02 + 9, z * 0.02 + 5, 4, 3) * 9 * smoothstep(3, 34, Math.abs(x)) + fbm2(x * 0.4, z * 0.4, 2, 8) * 0.12);
  const n = 513, size = 256, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = H((i / (n - 1) - 0.5) * size, (j / (n - 1) - 0.5) * size);
  E.setGround({ data: h, n, x0: -size / 2, z0: -size / 2, size });
  const lab = { engine: E, H, lane: 3, q };
  if (ground) { const g = new THREE.PlaneGeometry(size, size, n - 1, n - 1).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h[i]); g.computeVertexNormals();
    E.add(g, createMaterial({ name: 'labground', defines: { POROUS: 1, RECEIVE_CAR_AO: 1 }, surface: 'void surface(inout Surface s){ float a=fbm(vWP.xz*3.); float l=smoothstep(2.4,3.6,abs(vWP.x)+a*.8); s.albedo=mix(vec3(.075,.058,.043),mix(vec3(.05,.032,.02),vec3(.15,.085,.045),fbm(vWP.xz*9.)),l); s.roughness=.92; }' })); }
  if (stubTrees) { // simple crowns that throw the right kind of shade; replace them with your own trees where you can
    const r = rng(4), trunk = new THREE.CylinderGeometry(0.12, 0.25, 16, 10).translate(0, 8, 0), pts = [], nr = [], inst = [], c = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), nn = new THREE.Vector3(), q2 = new THREE.Vector3();
    for (let k = 0; k < 420; k++) { const a = r() * 6.28, y = r(), rad = 3.6 * Math.sqrt(Math.max(0, 1 - (y * 2 - 1) ** 2)) * Math.sqrt(r()); c.set(Math.cos(a) * rad, 6 + y * 12, Math.sin(a) * rad); t.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); b.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(t).normalize(); nn.crossVectors(t, b); if (nn.y < 0) nn.negate(); nn.lerp(q2.copy(c).sub(new THREE.Vector3(0, 10, 0)).normalize(), 0.6).normalize(); for (const [x, w] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { q2.copy(c).addScaledVector(t, x * 0.42).addScaledVector(b, w * 0.42); pts.push(q2.x, q2.y, q2.z); nr.push(nn.x, nn.y, nn.z); } }
    const leaves = new THREE.BufferGeometry(); leaves.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3));
    const cnt = Math.round(240 * 240 * density); for (let k = 0; k < cnt; k++) { const x = r.range(-120, 120), z = r.range(-120, 120); if (Math.abs(x) < 5) continue; const s = r.range(0.7, 1.3); inst.push(x, H(x, z) - 0.2, z, s, r() * 6.28, r.gauss() * 0.03, r.gauss() * 0.03, r()); crowns.push(x, z, 12 * s, 3.6 * s, 6 * s, 0.5, 0); }
    const mT = createMaterial({ name: 'stubtrunk', scatter: true, surface: 'void surface(inout Surface s){ s.albedo=vec3(.09,.075,.06)*(.7+.6*vnoise(vec2(vWP.x*9.+vWP.z*9.,vWP.y*2.))); s.roughness=.9; }' }), mL = createMaterial({ name: 'stubleaf', scatter: true, side: 'double', surface: 'void surface(inout Surface s){ s.albedo=mix(vec3(.04,.075,.02),vec3(.08,.11,.02),vSeed); s.trans=s.albedo; s.roughness=.55; }' });
    lab.stub = E.scatter.add({ name: 'stub', instances: new Float32Array(inst), radius: 4, height: 18, lods: [{ parts: [{ geometry: trunk, material: mT }, { geometry: leaves, material: mL }], dist: 130 }], shadow: { lods: [0, 0, 0] }, probe: { lod: 0, dist: 40 } });
  }
  if (car) { const g = new THREE.SphereGeometry(1, 48, 24).scale(0.95, 0.5, 2.25).translate(0, 0.62, 0), m = new THREE.Mesh(g); applyMaterial(m, createMaterial({ name: 'stubcar', dynamic: true, uniforms: { uEnv: E.probe.uEnv }, defines: { CLEARCOAT: 1, ENV_IS_PROBE: 1 }, surface: 'void surface(inout Surface s){ s.albedo=vec3(.02,.028,.03); s.metallic=.7; s.roughness=.4; s.clearcoat=1.; s.ccRough=.02; }' }), { probe: false }); E.addMesh(m); G.uCarOn.value = 1; lab.car = m; m.position.y = H(0, 0); m.updateMatrixWorld(); G.uCarInv.value.copy(m.matrixWorld).invert(); }
  lab.setCrowns = c => E.bakeVisibility(new Float32Array(c)); lab.setCrowns(crowns);
  E.setWeather(q.get('w') || 'bedeckt');
  const cam = lab.camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.08, 900); E.probe.pos.set(0, H(0, 0) + 0.9, 0); E.timing = true;
  const all = { road: [[-2.4, 1.6, -6.2], [0.4, 0.9, 2]], low: [[-1.6, 0.55, -3.5], [-3.5, 0.2, 2]], side: [[2.2, 1.5, 0], [-12, 2.2, 5]], far: [[0, 2.4, -30], [0, 4, 10]], down: [[-3.6, 1.6, -1], [-4.4, 0, 0.6]], ...shots };
  lab.draw = (k = 1, dt = 1 / 60) => { for (let i = 0; i < k; i++) E.render(cam, dt); };
  window.__shot = async s => { const [a, b, f] = all[s]; cam.fov = f || fov; cam.position.set(...a); cam.position.y += H(a[0], a[2]); cam.lookAt(b[0], b[1] + H(b[0], b[2]), b[2]); cam.updateMatrixWorld(); E.post.reset = true; lab.draw(48); };
  window.bench = async (s, k = 60) => { if (s) await window.__shot(s); for (let i = 0; i < k; i++) { lab.draw(1); await new Promise(f => setTimeout(f, 4)); } const o = {}; for (const x in E.timers) o[x] = +E.timers[x].toFixed(2); return { gpuTotalMs: +E.gpuMs.toFixed(2), ...o, trisAllPasses: E.renderer.info.render.triangles, trisMain: Math.round(E.scatter.stats.tris), calls: E.renderer.info.render.calls, res: [E.w, E.h] }; };
  lab.ready = async first => { await window.__shot(first || Object.keys(all)[0]); window.__ready = true;
    if (q.get('live')) { let yaw = 0, pit = 0.15, dist = 7; addEventListener('pointermove', e => { if (e.buttons) { yaw -= e.movementX * 0.005; pit = Math.min(1.4, Math.max(-0.1, pit + e.movementY * 0.005)); } }); addEventListener('wheel', e => { dist *= 1 + e.deltaY * 0.001; }); const loop = () => { cam.position.set(Math.sin(yaw) * Math.cos(pit) * dist, 0.6 + Math.sin(pit) * dist + H(0, 0), Math.cos(yaw) * Math.cos(pit) * dist); cam.lookAt(0, 0.7 + H(0, 0), 0); lab.draw(1); requestAnimationFrame(loop); }; loop(); } };
  return lab;
}
export function fail(e) { console.error(e.stack || e); window.__error = String(e.stack || e); }
