// Stills from the real game. dev/game.html?play=free&q=high&w=overcast
//   shots: S01 S02 S03 S05 S07 S08  framing of the references
//          waldrunde@120  chase camera at metre 120 of a route, car at racing speed. Add ~0.4 for a drift angle in rad: bergkamm@800~0.4
//          any name can end with !family to leave a plant family out
//          at:x:z:deg:pitch:height  free camera without car near the lens
import '../src/main.js';
import * as THREE from 'three';
import { SHOTS } from './game.shots.js';
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); // timers are throttled in background tabs
const wait = c => new Promise(r => { const f = () => (c() ? r() : setTimeout(f, 50)); f(); }), D = Math.PI / 180, dt = 1 / 60, UP = new THREE.Vector3(0, 1, 0);
await wait(() => window.__ready || window.__error); window.__ready = false; window.__manual = true;
const g = window.__game, E = window.__engine, W = window.__world, car = window.__car, L = W.layout, st = g.vehicle.state, cam = g.cams.camera, q = new URLSearchParams(location.search);
document.getElementById('ui').style.display = q.has('hud') ? '' : 'none'; g.state.fade = g.state.fadeTo = 1; E.post.final.u.uFade.value = 1; g.state.mode = 'shot';

const n = {}, v = new THREE.Vector3(), Q = new THREE.Quaternion(), Y = new THREE.Quaternion();
/** Car on the ground at x, z: height and tilt from the four wheel contacts. */
function pose(x, z, h, speed, drift, steer) {
  const s = Math.sin(h), c = Math.cos(h), pt = (a, b) => [x + s * b + c * a, z + c * b - s * a], y = (a, b) => [-0.7, -0.35, 0, 0.35, 0.7].reduce((m, o) => m + L.heightAt(...pt(a, b + o)) / 5, 0), f = 1.325, w = 0.83, FL = y(w, f), FR = y(-w, f), RL = y(w, -f), RR = y(-w, -f);
  const fw = v.clone().set(s * 2 * f, (FL + FR - RL - RR) / 2, c * 2 * f).normalize(), lf = v.clone().set(c * 2 * w, (FL + RL - FR - RR) / 2, -s * 2 * w).normalize(), up = fw.clone().cross(lf).normalize(); lf.crossVectors(up, fw);
  Q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(lf, up, fw)); st.pos[0] = x; st.pos[1] = (FL + FR + RL + RR) / 4 - 0.012; st.pos[2] = z; st.quat[0] = Q.x; st.quat[1] = Q.y; st.quat[2] = Q.z; st.quat[3] = Q.w;
  const t = h - drift; st.vel[0] = Math.sin(t) * speed; st.vel[1] = 0; st.vel[2] = Math.cos(t) * speed; st.speed = speed * Math.cos(drift); st.driftAngle = drift; st.rpm = 5200; st.throttle = 0.7;
  st.wheels.forEach((wh, i) => { wh.steer = i < 2 ? steer : 0; wh.spin += (speed / 0.35) * dt * Math.cos(drift); wh.spinVel = speed / 0.35; const p = pt(i % 2 ? -w : w, i < 2 ? f : -f); wh.contact = true; wh.contactPoint[0] = p[0]; wh.contactPoint[2] = p[1]; wh.contactPoint[1] = L.heightAt(...p); L.normalAt(p[0], p[1], n); wh.contactNormal[0] = n.x; wh.contactNormal[1] = n.y; wh.contactNormal[2] = n.z; wh.load = 3800; wh.surface = L.surfaceAt(p[0], p[1]).type; wh.compression = 0; wh.slideSpeed = Math.abs(Math.sin(drift)) * speed + (i > 1 ? speed * 0.12 : 0); wh.slipping = Math.min(1, Math.abs(drift) * 2.2 + (i > 1 ? 0.2 : 0)); });
}
function draw() { car.update(st); const F = window.__fx; F?.update(dt, cam, st); W.update(cam, dt, g.state.time += dt); E.render(cam, dt); }
async function run(frames, step) { for (let i = 0; i < frames; i++) { step(i - frames + 1); draw(); if (i === frames - 1) window.__png = E.renderer.domElement.toDataURL('image/png').slice(22); if (i % 12 === 11) await breathe(); } E.gl.finish(); }

window.__shot = async full => {
  const [name, ...hide] = full.split('!'); for (const sp of E.scatter.species) { const off = hide.some(h => sp.name.startsWith(h)); sp.cells0 ||= sp.cells; sp.around = null; sp.cells = off ? [] : sp.cells0; } // S05!cedar!log leaves out these families
  E.post.reset = true; E.shadows.force = true; E.probe.warm = 0; window.__fx?.reset?.(); car.uniforms.uBrake.value = 0; car.driver.visible = true;
  const s = SHOTS[name];
  if (s) {
    const h = s.car[2] * D, dr = (s.drift || 0) * D, sp = s.speed ?? 14, c = s.cam; if (s.w) g.setConditions(s.w);
    await run(s.frames || 70, k => { const x = s.car[0] + Math.sin(h - dr) * sp * k * dt, z = s.car[1] + Math.cos(h - dr) * sp * k * dt; pose(x, z, h, sp, dr, (s.steer ?? -(s.drift || 0) * 0.8) * D);
      const a = h + c.az * D, cp = Math.cos(c.el * D), pan = (c.pan || 0) * k * dt; v.set(x, st.pos[1] + 0.6 + (c.up || 0), z); cam.position.set(v.x + Math.sin(a + pan) * cp * c.dist, v.y + Math.sin(c.el * D) * c.dist, v.z + Math.cos(a + pan) * cp * c.dist); cam.up.copy(UP); cam.lookAt(v); cam.rotateY((c.dx || 0) * D); cam.rotateX((c.dy || 0) * D); cam.rotateZ((c.roll || 0) * D); cam.fov = c.fov || 47; });
  } else if (name.startsWith('at:')) {
    const [, x, z, deg = 0, pitch = 0, up = 1.6, fov = 50] = name.split(':').map(Number); pose(x + 200, z + 200, 0, 0, 0, 0); st.pos[1] -= 50;
    await run(50, () => { cam.position.set(x, L.heightAt(x, z) + up, z); cam.up.copy(UP); cam.rotation.set(pitch * D, deg * D + Math.PI, 0, 'YXZ'); cam.fov = fov; });
  } else {
    const [id, rest] = name.split('@'), [m, d = 0] = (rest || '0').split('~').map(Number), R = L.routes.find(r => r.id === id), l = R.line, N = l.n, i0 = Math.round(m / l.step), sp = l.speed[i0 % N] * (d ? 0.75 : 1); let back = 0; g.cams.set(q.get('view') || 'chase');
    const at = k => { const f = ((m + sp * k * dt) / l.step + N * 4) % N, i = Math.floor(f), j = (i + 1) % N, t = f - i; return [l.x[i] + (l.x[j] - l.x[i]) * t, l.z[i] + (l.z[j] - l.z[i]) * t, Math.atan2(l.tx[i], l.tz[i])]; };
    await run(80, k => { const [x, z, h] = at(k); pose(x, z, h + d, sp, d, -d * 0.8); car.update(st); g.cams.drive(dt, st, car.root, g.input.look, false); });
  }
};
window.bench = async (s, k = 40) => { if (s) await window.__shot(s); E.timing = true; for (const x in E.timers) delete E.timers[x]; for (let i = 0; i < k; i++) { draw(); E.gl.flush(); await new Promise(f => setTimeout(f, 6)); } await new Promise(f => setTimeout(f, 200)); E._collect(); const o = {}; for (const x in E.timers) o[x] = +E.timers[x].toFixed(2); return { gpu: +E.gpuMs.toFixed(1), ...o, trisAll: E.renderer.info.render.triangles, trisMain: Math.round(E.scatter.stats.tris), inst: E.scatter.stats.instances, calls: E.renderer.info.render.calls, res: [E.w, E.h] }; };
/** triangles per species in the last frame, main view */
window.census = () => E.scatter.species.map(s => ({ name: s.name, n: s.n, t: Math.round(s.lists.reduce((a, l) => a + l.n * l.meshes.reduce((b, m) => b + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0), 0)), lod: s.lists.map(l => l.n).join('/') })).sort((a, b) => b.t - a.t).slice(0, 24);
/** The last frame of a shot straight from the canvas: does not need the compositor, which starves on a busy machine. */
window.__grab = () => window.__png;
window.__ready = true;
