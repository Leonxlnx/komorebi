// Cameras: chase, far chase, bonnet, cockpit, free orbit for menu, garage and photo mode.
import * as THREE from 'three';
import { fbm2 } from '../core/rng.js';
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const VIEWS = ['chase', 'far', 'bonnet', 'cockpit'];
const ROUGH = { asphalt: 0.05, wood: 0.35, dirt: 0.3, gravel: 0.5, litter: 0.5, grass: 0.45, mud: 0.45, rock: 0.9, water: 0.5 };
const RIG = { chase: { dist: 5.3, height: 1.90, look: 0.95, fov: 50 }, far: { dist: 8.0, height: 2.75, look: 1.1, fov: 50 } };

export function createCameras(world) {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.08, 1400), q = new THREE.Quaternion(), v = new THREE.Vector3(), f = new THREE.Vector3(), tgt = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), e = new THREE.Euler();
  const s = { view: 'chase', yaw: 0, orbit: 0, pitch: 0, dist: 5.35, fov: 50, roll: 0, shake: 0, kick: 0, lift: 0, ground: 0, init: false, t: 0, pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const orbit = { yaw: 0.6, pitch: 0.12, dist: 6, fov: 42, target: new THREE.Vector3(0, 0.62, 0), auto: 0.05, roll: 0, vYaw: 0, vPitch: 0 };
  const floor = (x, z) => world.heightAt(x, z);
  return {
    camera: cam, state: s, orbit, distanceScale: 1,
    next() { s.view = VIEWS[(VIEWS.indexOf(s.view) + 1) % VIEWS.length]; s.init = false; return s.view; },
    set(view) { s.view = view; s.init = false; },
    snap() { s.init = false; },
    addShake(a) { s.kick = Math.min(1.2, s.kick + a); },
    /** driving cameras. st = vehicle state, root = car object, look = input.look */
    drive(dt, st, root, look, lookBack) {
      s.t += dt; look.zoom = 0; const speed = Math.abs(st.speed); root.getWorldQuaternion(q); f.set(0, 0, 1).applyQuaternion(q); const heading = Math.atan2(f.x, f.z);
      if (s.view === 'chase' || s.view === 'far') {
        const r = RIG[s.view]; // the camera follows a mix of nose and travel direction, so drifts show the flank of the car
        const travel = speed > 4 && st.speed > 0 ? Math.atan2(st.vel[0], st.vel[2]) : heading, slip = THREE.MathUtils.clamp(wrap(travel - heading), -0.75, 0.75), want = heading + slip * 0.62 * Math.min(1, speed / 14);
        if (!s.init) { s.yaw = want; s.dist = r.dist; s.fov = r.fov; s.lift = 0; }
        s.yaw += wrap(want - s.yaw) * (1 - Math.exp(-(3.2 + Math.min(4.5, speed * 0.14)) * dt));
        s.orbit += look.x; look.x = 0; s.pitch = THREE.MathUtils.clamp(s.pitch + look.y, -0.18, 0.85); look.y = 0;
        if (look.idle > 1.6 && speed > 3) { s.orbit = damp(wrap(s.orbit), 0, 2.4, dt); s.pitch = damp(s.pitch, 0, 2.4, dt); }
        const gx = st.accelG ? st.accelG[1] : 0; s.dist = damp(s.dist, (r.dist + THREE.MathUtils.clamp(gx, -1, 1) * 0.42 + Math.min(0.55, speed * 0.008)) * this.distanceScale, 4, dt);
        const yaw = s.yaw + s.orbit + (lookBack ? Math.PI : 0), cp = Math.cos(s.pitch), h = r.height * (0.55 + 0.45 * this.distanceScale) - r.look; root.getWorldPosition(tgt); tgt.y += r.look;
        s.lift = s.init ? damp(s.lift, tgt.y, 9, dt) : tgt.y; tgt.y = THREE.MathUtils.lerp(tgt.y, s.lift, 0.7); // swallows the bumps of the car
        v.set(tgt.x - Math.sin(yaw) * s.dist * cp, tgt.y + h * cp + Math.sin(s.pitch) * s.dist, tgt.z - Math.cos(yaw) * s.dist * cp);
        const hit = world.collideCamera?.(tgt, v) ?? 1; s.free = s.init ? damp(s.free, hit, hit < s.free ? 9 : 2.5, dt) : hit; if (s.free < 0.999) v.lerp(tgt, 1 - s.free); // gliding, so passing trunks never make the view jump
        const g = Math.max(floor(v.x, v.z), floor((v.x + tgt.x) / 2, (v.z + tgt.z) / 2) - 0.2) + 0.42; s.ground = s.init ? Math.max(g, damp(s.ground, g, 6, dt)) : g; if (v.y < s.ground) v.y = s.ground;
        cam.position.copy(v); s.fov = damp(s.fov, r.fov + Math.min(15, Math.pow(speed / 60, 1.25) * 17), 3, dt); s.near = 0.1;
        tgt.x += Math.sin(yaw) * 0.6; tgt.z += Math.cos(yaw) * 0.6; tgt.y += 0.10; cam.up.copy(up); cam.lookAt(tgt); s.roll = damp(s.roll, THREE.MathUtils.clamp((st.accelG ? st.accelG[0] : 0) * -0.010, -0.02, 0.02), 4, dt); cam.rotateZ(s.roll);
      } else {
        const inside = s.view === 'cockpit'; s.orbit = THREE.MathUtils.clamp(s.orbit + look.x, -1.9, 1.9); look.x = 0; s.pitch = THREE.MathUtils.clamp(s.pitch + look.y, -0.5, 0.6); look.y = 0; if (look.idle > 1.2) { s.orbit = damp(s.orbit, 0, 4, dt); s.pitch = damp(s.pitch, 0, 4, dt); }
        const steer = st.wheels[0].steer || 0; v.set(inside ? 0.37 : 0, inside ? 1.02 : 0.98, inside ? -0.30 : 0.55); if (inside && st.accelG) { v.z -= THREE.MathUtils.clamp(st.accelG[1], -1, 1) * 0.02; v.x -= THREE.MathUtils.clamp(st.accelG[0], -1, 1) * 0.018; }
        cam.position.copy(v).applyQuaternion(q).add(root.position); e.set((inside ? -0.075 : -0.02) + s.pitch, Math.PI + (inside ? steer * 0.35 : 0) - s.orbit + (lookBack ? Math.PI : 0), 0, 'YXZ'); cam.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(e)); s.fov = damp(s.init ? s.fov : 62, 62 + Math.min(12, speed * 0.16), 3, dt);
      }
      // road shake: tiny, only what the suspension does not swallow
      let rough = 0; for (const w of st.wheels) rough += w.contact ? (ROUGH[w.surface] ?? 0.3) : 0; rough = (rough / 4) * Math.min(1, speed / 32); s.kick = damp(s.kick, 0, 5, dt); const a = rough * 0.0042 + s.kick * 0.03, n = (k, w) => fbm2(s.t * w + k * 17.3, k * 3.1, 2, k) * 2 - 1;
      cam.rotateX(n(1, 11) * a); cam.rotateY(n(2, 9) * a * 0.7); cam.rotateZ(n(3, 7) * a * 0.6);
      cam.fov = s.fov; s.init = true; cam.updateMatrixWorld(); return cam;
    },
    /** free orbit around the car */
    show(dt, root, look, { min = 2.6, max = 14 } = {}) {
      const o = orbit; if (look) { const k = 1 - Math.exp(-7 * dt); o.vYaw += (-look.x * 1.4 - o.vYaw) * k; o.vPitch += (look.y * 1.4 - o.vPitch) * k; /* the same turn at every frame rate */ if (look.x || look.y) o.hold = 3; look.x = look.y = 0; o.dist = THREE.MathUtils.clamp(o.dist * (1 + look.zoom * 0.07), min, max); look.zoom = 0; }
      o.hold = Math.max(0, (o.hold || 0) - dt); o.yaw += o.vYaw + (o.hold ? 0 : o.auto * dt); o.pitch = THREE.MathUtils.clamp(o.pitch + o.vPitch, -0.06, 1.3);
      root.getWorldPosition(tgt); tgt.add(o.target); const cp = Math.cos(o.pitch); v.set(tgt.x + Math.sin(o.yaw) * cp * o.dist, tgt.y + Math.sin(o.pitch) * o.dist, tgt.z + Math.cos(o.yaw) * cp * o.dist);
      // shift moves the car out of the middle to make room for text. Afterwards trunks pull the camera in and slopes lift it.
      const sx = Math.cos(o.yaw) * (o.shift || 0), sz = -Math.sin(o.yaw) * (o.shift || 0); v.x += sx; v.z += sz; tgt.x += sx; tgt.z += sz; const free = world.collideCamera?.(tgt, v) ?? 1; if (free < 1) v.lerp(tgt, 1 - free);
      const g = Math.max(floor(v.x, v.z) + 0.32, floor((v.x + tgt.x) / 2, (v.z + tgt.z) / 2) + 0.12); o.lift = Math.max(g - v.y, damp(o.lift || 0, Math.max(0, g - v.y), 4, dt)); v.y += Math.max(0, o.lift); cam.position.copy(v); cam.up.copy(up); cam.lookAt(tgt); cam.rotateZ(o.roll); cam.fov = damp(cam.fov, o.fov, 5, dt); cam.updateMatrixWorld(); return cam;
    },
  };
}
