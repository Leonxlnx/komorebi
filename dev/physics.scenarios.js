// Driving scenarios for the vehicle physics. Used by the node test (dev/physics-test.mjs) and by the plot page (dev/physics.html).
import { createVehicle, createObstacles, SURFACES } from '../src/game/vehicle.js';
import { CAR } from '../src/assets/car/spec.js';
import { noise2, rng } from '../src/core/rng.js';

export const KMH = 3.6, DEG = 180 / Math.PI, FRAME = 1 / 60;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// World from a height function and one ground type (or a function of x, z).
export function makeWorld({ height = () => 0, surface = 'dirt', obstacles = null, collide = null } = {}) {
  const pick = typeof surface === 'function' ? surface : () => surface;
  return {
    heightAt: height,
    normalAt(x, z, out) {
      const e = 0.15, dx = (height(x - e, z) - height(x + e, z)) / (2 * e), dz = (height(x, z - e) - height(x, z + e)) / (2 * e), l = 1 / Math.hypot(dx, 1, dz);
      out[0] = dx * l; out[1] = l; out[2] = dz * l;
    },
    surfaceAt: (x, z) => SURFACES[pick(x, z)],
    collide: collide || (obstacles ? createObstacles(obstacles).collide : () => null),
  };
}

export const pedals = () => ({ throttle: 0, brake: 0, handbrake: 0, steer: 0, gearUp: false, gearDown: false, autoGears: true });

// Runs a vehicle and records a trace. drive(t, input, state, vehicle) fills the input, a return value of false ends the run.
export function run({ world, x = 0, z = 0, heading = 0, speed = 0, seconds = 10, frame = FRAME, aids = {}, drive }) {
  const vehicle = createVehicle({ spec: CAR, world });
  Object.assign(vehicle.aids, aids);
  vehicle.reset(x, z, heading);
  const input = pedals(), trace = [], s = vehicle.state;
  if (speed) reach(vehicle, input, speed);
  for (let t = 0; t < seconds; t += frame) {
    if (drive(t, input, s, vehicle) === false) break;
    vehicle.step(frame, input);
    trace.push(sample(t, s, input));
  }
  return { vehicle, trace, state: s };
}

const sample = (t, s, i) => ({
  t, x: s.pos[0], y: s.pos[1], z: s.pos[2], heading: headingOf(s), pitch: pitchOf(s), roll: rollOf(s), speed: s.speed, v: Math.hypot(s.vel[0], s.vel[2]), vy: s.vel[1],
  yaw: s.angVel[1], drift: s.driftAngle, lat: s.accelG[0], long: s.accelG[1], steer: s.steer, input: i.steer, throttle: i.throttle, brake: i.brake,
  rpm: s.rpm, gear: s.gear, impact: s.impact, air: s.airborne, rear: s.wheels[2].slipping, load: s.wheels.map(w => w.load), comp: s.wheels.map(w => w.compression),
});
export const headingOf = s => { const [x, y, z, w] = s.quat; return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); };
const pitchOf = s => { const [x, y, z, w] = s.quat; return Math.asin(clamp(2 * (y * z - w * x), -1, 1)); };  // + = nose up
const rollOf = s => { const [x, y, z, w] = s.quat; return Math.asin(clamp(2 * (x * y + w * z), -1, 1)); };   // + = left side up

// Straight run-up to a speed. The scenario starts wherever that ends.
function reach(vehicle, input, speed) {
  const s = vehicle.state;
  for (let i = 0; i < 60 * 60 && s.speed < speed; i++) { input.throttle = 1; vehicle.step(FRAME, input); }
  input.throttle = 0;
}

// ---------- Tracks for the closed-loop driver ----------

// Lane from way points with round corners, sampled every metre: { x, z, dir, curve }.
export function makeLane(points, step = 1) {
  const out = [];
  let [px, pz] = points[0];
  const push = (x, z) => { const l = out[out.length - 1]; if (!l || Math.hypot(x - l.x, z - l.z) >= 0.98 * step) out.push({ x, z }); };
  for (let i = 1; i < points.length; i++) {
    const [x, z, r = 0] = points[i], next = points[i + 1];
    let ex = x, ez = z;
    if (next && r) {
      const a = Math.atan2(x - px, z - pz), b = Math.atan2(next[0] - x, next[1] - z);
      const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a)), cut = r * Math.tan(Math.abs(turn) / 2);
      ex = x - Math.sin(a) * cut; ez = z - Math.cos(a) * cut;
      line(ex, ez);
      const side = Math.sign(turn), cx = ex + Math.cos(a) * r * side, cz = ez - Math.sin(a) * r * side, n = Math.floor(Math.abs(turn) * r / step) || 1;
      for (let k = 1; k <= n; k++) { const h = a + turn * k / n; push(cx - Math.cos(h) * r * side, cz + Math.sin(h) * r * side); }
      px = x + Math.sin(b) * cut; pz = z + Math.cos(b) * cut;
    } else line(ex, ez);
  }
  function line(x, z) { const l = Math.hypot(x - px, z - pz), n = Math.max(1, Math.floor(l / step)); for (let k = 0; k <= n; k++) push(px + (x - px) * k / n, pz + (z - pz) * k / n); px = x; pz = z; }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)];
    out[i].dir = Math.atan2(b.x - a.x, b.z - a.z);
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 3)], b = out[Math.min(out.length - 1, i + 3)], d = Math.atan2(Math.sin(b.dir - a.dir), Math.cos(b.dir - a.dir));
    out[i].curve = d / Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
  }
  return out;
}

// A person on a keyboard: sees the lane ahead, reacts late, and only knows full left, nothing or full right.
export function keyboardDriver(lane, { grip = 0.6, delay = 0.15, top = 45, tap = 0.2, brakeG = 0.45 } = {}) {
  let at = 0; const queue = [], result = { worst: 0, sum: 0, n: 0, done: false, taps: 0 };
  let key = 0;
  const drive = (t, input, s) => {
    const x = s.pos[0], z = s.pos[2], v = Math.max(1, s.speed);
    let best = Infinity;
    for (let i = at; i < Math.min(lane.length, at + 40); i++) { const d = (lane[i].x - x) ** 2 + (lane[i].z - z) ** 2; if (d < best) { best = d; at = i; } }
    // Far from the expected place means the car was put back: look for it on the whole lane.
    if (best > 144) for (let i = 0; i < lane.length; i++) { const d = (lane[i].x - x) ** 2 + (lane[i].z - z) ** 2; if (d < best) { best = d; at = i; } }
    result.worst = Math.max(result.worst, Math.sqrt(best)); result.sum += Math.sqrt(best); result.n++; result.at = at;
    if (at > lane.length - 6) { result.done = true; return false; }
    const target = lane[Math.min(lane.length - 1, at + Math.round(6 + v * 0.55))];
    // The player compares the arc to the target with the arc the car is on, and presses a key when they differ clearly.
    const course = Math.atan2(s.vel[0], s.vel[2]), bearing = Math.atan2(target.x - x, target.z - z);
    const off = v < 3 ? 0 : Math.atan2(Math.sin(bearing - course), Math.cos(bearing - course));
    const arc = 2 * v * Math.sin(off) / Math.hypot(target.x - x, target.z - z), turning = 0.5 * (s.angVel[1] + s.accelG[0] * 9.81 / Math.max(v, 5));
    const wanted = v < 3 ? 0 : arc - turning;
    let allowed = top;
    for (let i = at; i < Math.min(lane.length, at + 90); i++) {
      const c = Math.abs(lane[i].curve); if (c < 1e-3) continue;
      allowed = Math.min(allowed, Math.sqrt(grip * 9.81 / c + 2 * brakeG * 9.81 * Math.max(0, i - at - 4)));
    }
    const wide = v > 8 && (Math.abs(off) > 0.35 || Math.abs(s.driftAngle) > 0.45);
    queue.push({ t, steer: wanted > tap ? 1 : wanted < -tap ? -1 : wanted * key > 0.2 * tap ? key : 0, gas: v < allowed && !wide ? 1 : 0, brake: v > allowed + 1.5 ? 1 : 0 });
    if (queue[queue.length - 1].steer !== key) { result.taps++; key = queue[queue.length - 1].steer; }
    while (queue.length > 1 && queue[1].t <= t - delay) queue.shift();
    input.steer = queue[0].steer; input.throttle = queue[0].gas; input.brake = queue[0].brake;
    return true;
  };
  return { drive, result };
}

// A forest lane with the corner sizes of the real map: fast bends, a hairpin pair and a tight esses section.
export const FOREST_LANE = makeLane([[0, 0], [0, 90, 80], [40, 170, 60], [20, 260, 46], [90, 320, 40], [90, 400, 32], [30, 440, 27], [60, 500, 30], [150, 500, 34], [190, 440, 19], [160, 380, 19], [230, 330, 48], [330, 340, 90], [420, 300]]);
// A graded lane: long slopes, gentle waves, small ruts. And ground beside the lanes, much rougher.
export const laneHeight = (x, z) => 11 * noise2(x / 95, z / 95, 5) + 0.30 * noise2(x / 15, z / 15, 6) + 0.05 * noise2(x / 2.9, z / 2.9, 7);
export const roughHeight = (x, z) => 9 * noise2(x / 70, z / 70, 5) + 1.5 * noise2(x / 17, z / 17, 6) + 0.16 * noise2(x / 2.6, z / 2.6, 7);

export { createVehicle, createObstacles, SURFACES, CAR, rng, noise2 };
