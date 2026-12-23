// Moving effects: dust, clods, whirled leaves, tyre tracks, rain, mist, fireflies, exhaust flames.
//   const fx = createFx(engine, layout, { pipes });
//   fx.update(dt, camera, vehicleState)   once per frame before engine.render(camera, dt), after the car was moved
//   fx.setWeather('bedeckt' | 'golden' | 'nebel' | 'regen' | 'nacht')
//   fx.setCar(object3D)                   takes the body shape for rain splashes and leaves on the car, and the ends of its tail pipes
//   fx.reset()                            clears everything in the air (done on its own when the car jumps);  fx.dispose()
// Shared with other materials:
//   engine.trackTex, engine.trackRect     tyre tracks, read them with TRACK_GLSL
//   engine.rippleTex, engine.rain         rain rings for water and puddles, read them with RIPPLE_GLSL
//   engine.late                           draws the see-through effects into the finished picture, see fx/late.js
import * as THREE from 'three';
import { CAR } from '../assets/car/spec.js';
import { G } from '../core/globals.js';
import { rng } from '../core/rng.js';
import { AirLife } from './fx/air.js';
import { CarShape } from './fx/carshape.js';
import { v } from './fx/common.js';
import { Exhaust, findPipes } from './fx/exhaust.js';
import { Grains } from './fx/grains.js';
import { LateLayer } from './fx/late.js';
import { Leaves } from './fx/leaves.js';
import { Mist } from './fx/mist.js';
import { bakePuffs } from './fx/puffbake.js';
import { Puffs } from './fx/puffs.js';
import { Rain } from './fx/rain.js';
import { Tracks } from './fx/tracks.js';
import { WheelFx } from './fx/wheels.js';
import { createWorldMap } from './fx/worldmap.js';

export { TRACK_GLSL } from './fx/tracks.js';
export { RIPPLE_GLSL } from './fx/rain.js';

// rain amount | mist in hollows | dust in the light | midges | fireflies | how many leaves come down | breath of the exhaust
const WEATHER = {
  bedeckt: { rain: 0, mist: 0, dust: 0.5, midges: 0, flies: 0, fall: 1.0, vapour: 0 },
  sonne: { rain: 0, mist: 0.05, dust: 2.6, midges: 0.6, flies: 0, fall: 1.4, vapour: 0 },
  golden: { rain: 0, mist: 0.12, dust: 4.0, midges: 1, flies: 0, fall: 1.0, vapour: 0 },
  nebel: { rain: 0, mist: 1.0, dust: 0.25, midges: 0, flies: 0, fall: 0.6, vapour: 1 },
  regen: { rain: 1, mist: 0.22, dust: 0, midges: 0, flies: 0, fall: 0.9, vapour: 0.7 },
  nacht: { rain: 0, mist: 0.18, dust: 0, midges: 0, flies: 1, fall: 0.5, vapour: 0.45 },
};
const PIPES = [[0.738, 0.325, -2.165], [0.600, 0.325, -2.255], [-0.600, 0.325, -2.255], [-0.738, 0.325, -2.165]]; // open ends of the tail pipes in car space, until setCar() finds the real ones
const BREATH = [0.90, 0.93, 0.97];
const DRY_LEAVES = 1, WET_LEAVES = 0.75; // share of the loose leaves that is drawn: soaked litter sticks to the ground, which leaves room for the rain

export function createFx(engine, layout, { pipes = PIPES } = {}) {
  const renderer = engine.renderer, r = rng('fx'), map = createWorldMap(layout), puffs = bakePuffs(renderer), shape = new CarShape(renderer, CAR), late = engine.late = new LateLayer(engine);
  const carMat = v(new THREE.Matrix4());

  const leaves = new Leaves(engine, map), sim = leaves.sim, tracks = new Tracks(engine), rain = new Rain(engine, late, { size: shape.size, map: shape.map, matrix: carMat }), air = new AirLife(late, map), mist = new Mist(late, map);
  const dust = new Puffs(late, puffs, 600), clods = new Grains(engine, { name: 'clods', count: 280, fine: false }), crumbs = new Grains(engine, { name: 'crumbs', count: 780, fine: true }), exhaust = new Exhaust(late, carMat, pipes);
  const wheels = new WheelFx(CAR), out = { puffs: dust, clods, crumbs, wheelP: sim.u.uWheelP.value, wheelV: sim.u.uWheelV.value };
  sim.u.uCarMat = carMat; sim.u.uCarSize = shape.size; sim.u.tCar = shape.map;
  engine.rippleTex = rain.ripples; engine.rain = rain.amount;

  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), tmp = new THREE.Vector3();
  let look = WEATHER.bedeckt, breath = 0, lastX = 0, lastZ = 0;

  /** Warm breath of the pipes in cold air: many thin puffs that leave the bumper with some push. */
  function vapour(dt, now, s) {
    const strength = look.vapour * (1 - Math.min(1, Math.abs(s.speed) / 16)); if (strength <= 0.02) return;
    const gas = Math.max(0, s.throttle || 0); breath += dt * (56 + 40 * gas);
    while (breath >= 1) {
      breath -= 1; const p = tmp.copy(exhaust.pipes.value[Math.floor(r() * 4)]).applyMatrix4(carMat.value), x = p.x, y = p.y, z = p.z, push = 1.5 + 0.9 * r() + 2.6 * gas, back = tmp.set((r() - 0.5) * 0.25, 0.02, -1).transformDirection(carMat.value);
      dust.add(x + back.x * 0.05, y, z + back.z * 0.05, back.x * push + s.vel[0] * 0.7, 0.10 + 0.22 * r(), back.z * push + s.vel[2] * 0.7, now - dt * r(), 0.8 + 0.9 * r(), 0.036, 0.26 + 0.30 * r(), strength * (0.05 + 0.07 * r()), r(), BREATH, 2.1);
    }
  }

  const fx = {
    update(dt, camera, s) {
      const now = engine.time + dt; // the time the coming picture will show
      camera.updateMatrixWorld(); pos.setFromMatrixPosition(camera.matrixWorld); late.update(camera, pos, dt);
      const c = sim.u.uCenter.value, near = s && Math.hypot(s.pos[0] - pos.x, s.pos[2] - pos.z) < 40; c.x = near ? s.pos[0] : pos.x; c.y = near ? s.pos[1] : pos.y; c.z = near ? s.pos[2] : pos.z;
      if (near) { const lead = 5 / Math.max(14, Math.hypot(s.vel[0], s.vel[2])); c.x += s.vel[0] * lead; c.z += s.vel[2] * lead; } // look a bit ahead
      if (s) {
        if (Math.abs(s.pos[0] - lastX) + Math.abs(s.pos[2] - lastZ) > 14) fx.reset(); // the car was put somewhere else
        lastX = s.pos[0]; lastZ = s.pos[2];
        carMat.value.compose(pos.set(s.pos[0], s.pos[1], s.pos[2]), quat.set(s.quat[0], s.quat[1], s.quat[2], s.quat[3]), one); sim.u.uCarVel.value.set(s.vel[0], s.vel[1], s.vel[2]);
        const pace = Math.hypot(s.vel[0], s.vel[2]); sim.u.uTurn.value = pace > 3 && s.angVel ? Math.max(-0.05, Math.min(0.05, s.angVel[1] / pace)) : 0;
        wheels.update(dt, now, s, engine.rain.value > 0.3 ? 1 : G.uWet.value * 0.6, r, out);
        if (dt > 0) { tracks.update(dt, s.pos[0], s.pos[2], s.wheels, wheels.half); exhaust.update(dt, now, s, r); vapour(dt, now, s); }
      }
      if (dt > 0) { sim.u.uNow.value = now; sim.step(dt); rain.update(now); }
      const pixel = 2 * Math.tan(camera.fov * Math.PI / 360) / engine.h; dust.update(now); clods.update(now, pixel); crumbs.update(now, pixel);
    },
    setWeather(name) {
      look = WEATHER[name] || WEATHER.bedeckt; rain.show(look.rain); air.show(look); mist.show(look.mist); sim.u.uFall.value = look.fall; leaves.draw(look.rain ? WET_LEAVES : DRY_LEAVES);
    },
    setCar(object) { object.updateMatrixWorld(true); shape.capture(object); const ends = findPipes(object); if (ends) exhaust.setPipes(ends); },
    setPipes(list) { exhaust.setPipes(list); },
    reset() { sim.reset(); tracks.clear(); wheels.reset(); for (const p of [dust, clods, crumbs]) p.ring.clear(); late.reset(); },
    /** Triangles sent to the main pass right now, per system. */
    stats() {
      const n = m => (m.visible ? m.geometry.index ? m.geometry.index.count / 3 * m.geometry.instanceCount : m.geometry.attributes.position.count / 3 * m.geometry.instanceCount : 0);
      return { leaves: n(leaves.mesh), clods: n(clods.mesh), crumbs: n(crumbs.mesh), puffs: n(dust.mesh), rain: n(rain.drops), splashes: n(rain.splashes), mist: n(mist.mesh), specks: n(air.specks), flames: n(exhaust.mesh) };
    },
    dispose() {
      const own = [leaves.mesh, clods.mesh, crumbs.mesh]; for (const m of own) m.removeFromParent(); engine.meshes = engine.meshes.filter(m => !own.includes(m)); if (engine.late === late) engine.late = null;
      for (const x of [leaves, clods, crumbs, rain, tracks, shape, map, puffs, late]) x.dispose();
    },
    leaves, tracks, dust, exhaust,
  };
  fx.setWeather('bedeckt'); late.warm();
  return fx;
}
