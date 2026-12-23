// Vehicle physics test: node dev/physics-test.mjs [filter]
// Every line is one measured number with the band it has to stay in. Exit code 1 if any band is missed.
import { runInNewContext } from 'node:vm';
import { setFlagsFromString } from 'node:v8';
import * as P from './physics.scenarios.js';
const { run, makeWorld, KMH, DEG, FRAME } = P;

const only = process.argv[2], rows = [];
let group = '';
const check = (name, value, low, high, unit = '', digits = 2) => rows.push({ group, name, value, low, high, unit, digits, ok: value >= low && value <= high });
const scenario = (name, fn) => { if (only && !name.startsWith(only)) return; group = name; fn(); };
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; }; // own CPU time, other programs do not count
setFlagsFromString('--expose-gc'); const gc = runInNewContext('gc'); // for the memory check
const max = (list, f) => list.reduce((m, q) => Math.max(m, f(q)), -Infinity);
const mean = (list, f) => list.reduce((s, q) => s + f(q), 0) / list.length;
const after = (trace, a, b = 1e9) => trace.filter(q => q.t >= a && q.t < b);
const world = {}; for (const s of Object.keys(P.SURFACES)) world[s] = makeWorld({ surface: s });
const idle = () => {};
const cruise = (i, s, v) => { i.throttle = s.speed < v ? 0.35 : 0; };
const moved = (trace, a, b) => { const p = after(trace, a), q = p[0], r = p[Math.min(p.length - 1, Math.round((b - a) / FRAME))]; return Math.hypot(r.x - q.x, r.z - q.z); };

// Has to run first: once several worlds have been used, V8 boxes the numbers that go into the world functions, and that hides the step's own share.
scenario('memory', () => {
  const plain = { heightAt: () => 0, normalAt: (x, z, out) => { out[0] = 0; out[1] = 1; out[2] = 0; }, surfaceAt: () => P.SURFACES.dirt, collide: () => null };
  const vehicle = P.createVehicle({ spec: P.CAR, world: plain }), i = P.pedals();
  const batch = n => { for (let k = 0; k < n; k++) { i.throttle = k % 300 < 200 ? 1 : 0; i.brake = k % 300 > 250 ? 1 : 0; i.steer = k % 90 < 20 ? 1 : 0; vehicle.step(FRAME, i); } };
  batch(25000); gc(); const heap = process.memoryUsage().heapUsed; batch(10000);
  check('memory made by the step per 60 Hz frame', (process.memoryUsage().heapUsed - heap) / 10000, -100, 64, 'bytes', 0);
});

scenario('rest', () => {
  const { trace } = run({ world: world.dirt, seconds: 10, drive: idle });
  check('creep on the flat, 8 s', moved(trace, 2, 10) * 1000, 0, 3, 'mm');
  check('vertical jitter', max(after(trace, 3), q => Math.abs(q.vy)) * 1000, 0, 2, 'mm/s');
  for (const [name, heading] of [['uphill', 0], ['across', Math.PI / 2]]) {
    const r = run({ world: makeWorld({ height: (x, z) => 0.16 * z }), heading, seconds: 10, drive: idle });
    check(`creep on a 16 % slope, ${name}`, moved(r.trace, 2, 10) * 1000, 0, 30, 'mm');
  }
});

scenario('acceleration', () => {
  for (const [surface, a, b] of [['asphalt', [3.0, 4.2], [7.8, 10.2]], ['dirt', [4.2, 6.0], [9.5, 13]]]) {
    const { trace } = run({ world: world[surface], seconds: 14, drive: (t, i) => { i.throttle = 1; } }), at = v => trace.find(q => q.speed * KMH >= v)?.t ?? 99;
    check(`0-100 km/h on ${surface}`, at(100), ...a, 's'); check(`0-200 km/h on ${surface}`, at(200), ...b, 's');
    check(`wander at full throttle, ${surface}`, max(trace, q => Math.abs(q.x)), 0, 4, 'm');
    if (surface === 'asphalt') check('gear changes to 200 km/h', trace.filter((q, k) => k && q.gear !== trace[k - 1].gear && q.speed * KMH < 200).length, 3, 5, '', 0);
  }
  const { state } = run({ world: world.asphalt, seconds: 55, drive: (t, i) => { i.throttle = 1; } });
  check('top speed', state.speed * KMH, 300, 350, 'km/h', 0);
});

scenario('braking', () => {
  for (const [surface, a, b] of [['asphalt', 31, 39], ['dirt', 40, 54], ['litter', 46, 64]]) {
    let z0; const r = run({ world: world[surface], speed: 100 / KMH, seconds: 8, drive: (t, i, s) => { z0 ??= s.pos[2]; i.brake = 1; return s.speed > 0.1; } });
    check(`100-0 km/h on ${surface}`, r.state.pos[2] - z0, a, b, 'm', 1);
    if (surface === 'dirt') { check('dive while braking', -Math.min(...r.trace.map(q => q.pitch)) * DEG, 1.2, 3.5, 'deg'); check('heading kept while braking', max(r.trace, q => Math.abs(q.heading)) * DEG, 0, 1.5, 'deg'); }
  }
  const r = run({ world: world.dirt, speed: 90 / KMH, seconds: 4, drive: (t, i, s) => { i.brake = 1; i.steer = t > 0.4 ? 1 : 0; return s.speed > 1; } });
  check('drift angle braking into a bend', max(r.trace, q => Math.abs(q.drift)) * DEG, 0, 16, 'deg', 1);
});

scenario('cornering', () => {
  for (const [surface, a, b, rollA, rollB] of [['asphalt', 1.0, 1.25, 2.6, 5], ['dirt', 0.72, 0.92, 2, 4.2]]) {
    const v = 80 / KMH, { trace } = run({ world: world[surface], speed: v, seconds: 5, drive: (t, i, s) => { cruise(i, s, v); i.steer = t > 0.3 ? 1 : 0; } });
    check(`steady cornering on ${surface}`, mean(after(trace, 2.5), q => q.lat), a, b, 'g');
    check(`body roll on ${surface}`, mean(after(trace, 2.5), q => q.roll) * DEG, rollA, rollB, 'deg');
    check(`drift angle at a steady speed, ${surface}`, max(trace, q => Math.abs(q.drift)) * DEG, 0, 13, 'deg', 1);
  }
});

scenario('steering', () => {
  for (const [kmh, a, b] of [[60, 1.0, 2.6], [100, 0.7, 1.9], [160, 0.4, 1.4]]) {
    const v = kmh / KMH, tap = run({ world: world.dirt, speed: v, seconds: 2, drive: (t, i, s) => { cruise(i, s, v); i.steer = t >= 0.5 && t < 0.6 ? 1 : 0; } }).trace;
    check(`turn from a 0.1 s key tap at ${kmh} km/h`, (tap.at(-1).heading - tap[20].heading) * DEG, a, b, 'deg');
    const step = run({ world: world.dirt, speed: v, seconds: 4.5, drive: (t, i, s) => { cruise(i, s, v); i.steer = t >= 0.5 && t < 2.5 ? 1 : 0; } }).trace;
    const full = mean(after(step, 1.7, 2.5), q => q.lat), t90 = step.find(q => q.t > 0.5 && q.lat > 0.9 * full).t - 0.5;
    check(`90 % side force after key press at ${kmh} km/h`, t90, 0.2, 0.6, 's');
    check(`straight again after release at ${kmh} km/h`, [...step].reverse().find(q => Math.abs(q.lat) > 0.08).t - 2.5, 0.2, 0.85, 's');
  }
});

scenario('slalom', () => {
  for (const [kmh, period] of [[70, 1.7], [110, 2.0]]) {
    const v = kmh / KMH, { trace } = run({ world: world.dirt, speed: v, seconds: 10, drive: (t, i, s) => { i.throttle = s.speed < v ? 1 : 0; i.steer = t < period / 4 ? 1 : Math.sign(Math.sin((t + period / 4) * 2 * Math.PI / period)) || 0; } });
    check(`largest drift angle, ${kmh} km/h`, max(trace, q => Math.abs(q.drift)) * DEG, 2, 24, 'deg', 1);
    check(`side force peak, ${kmh} km/h`, max(trace, q => Math.abs(q.lat)), 0.55, 1.1, 'g');
    const course = trace.map(q => q.heading), mid = mean(after(trace, 2), q => q.heading);
    check(`swing of the nose, ${kmh} km/h`, (Math.max(...course) - Math.min(...course)) * DEG / 2, 4, 40, 'deg', 1);
    check(`course kept, ${kmh} km/h`, Math.abs(mid) * DEG, 0, 14, 'deg', 1);
  }
});

scenario('drift', () => {
  const target = 28 / DEG; let sum = 0;
  const held = run({ world: world.dirt, speed: 70 / KMH, seconds: 12, drive: (t, i, s) => {
    // Steering into the bend, the throttle holds the angle: more gas, more angle.
    const e = target - s.driftAngle; sum = Math.max(-0.4, Math.min(0.4, sum + 0.4 * e * FRAME));
    i.steer = t < 0.3 ? 0 : Math.max(-1, Math.min(1, 0.7 + e)); i.throttle = t < 0.3 ? 0 : Math.max(0, Math.min(1, 0.7 + 2 * e + sum));
  } }).trace, part = after(held, 4), m = mean(part, q => q.drift);
  check('held with a simple controller, mean', m * DEG, 23, 33, 'deg', 1);
  check('held with a simple controller, spread', Math.sqrt(mean(part, q => (q.drift - m) ** 2)) * DEG, 0, 4, 'deg');
  check('speed in that drift', mean(part, q => q.v) * KMH, 45, 125, 'km/h', 0);
  for (const kmh of [50, 80, 120]) {
    const { trace } = run({ world: world.dirt, speed: kmh / KMH, seconds: 7.5, drive: (t, i) => { i.throttle = 1; i.steer = t > 0.3 && t < 5 ? 1 : 0; } });
    check(`keys only, left + gas from ${kmh} km/h, largest angle`, max(trace, q => q.drift) * DEG, 28, 50, 'deg', 1);
    check(`  angle after 0.7 s (progressive)`, trace.find(q => q.t > 1).drift * DEG, 4, 18, 'deg', 1);
    check(`  time to straight after release`, [...trace].reverse().find(q => Math.abs(q.drift) > 5 / DEG).t - 5, 0.3, 1.5, 's');
    check(`  swing to the other side`, -Math.min(...after(trace, 5).map(q => q.drift)) * DEG, -5, 6, 'deg', 1);
  }
  const lift = run({ world: world.dirt, speed: 80 / KMH, seconds: 5, drive: (t, i) => { i.steer = t > 0.3 ? 1 : 0; i.throttle = t < 2.2 ? 1 : 0; } }).trace;
  check('lifting off in a slide, angle 1.2 s later', Math.abs(lift.find(q => q.t > 3.4).drift) * DEG, 0, 18, 'deg', 1);
});

scenario('handbrake', () => {
  const { trace } = run({ world: world.dirt, speed: 65 / KMH, seconds: 5, drive: (t, i) => { i.steer = t < 1.9 ? 1 : 0; i.handbrake = t > 0.25 && t < 1.9 ? 1 : 0; i.throttle = t > 2 ? 1 : 0; } });
  const turn = trace.map(q => q.heading).reduce((a, h, k, l) => a + (k ? Math.atan2(Math.sin(h - l[k - 1]), Math.cos(h - l[k - 1])) : 0), 0);
  check('turn from 1.6 s of handbrake', turn * DEG, 80, 190, 'deg', 0);
  check('drift angle 1 s after release', Math.abs(trace.find(q => q.t > 3.2).drift) * DEG, 0, 15, 'deg', 1);
  check('speed 3 s after release', trace.at(-1).speed * KMH, 35, 90, 'km/h', 0);
});

scenario('jump', () => {
  const crest = makeWorld({ height: (x, z) => 1.65 * Math.exp(-((z - 150) ** 2) / (2 * 10.5 ** 2)) }), kicker = makeWorld({ height: (x, z) => (z > 150 && z < 162 ? (z - 150) * 0.12 : 0) });
  for (const [name, w, end] of [['crest at 100 km/h', crest, 260], ['kicker at 100 km/h', kicker, 280]]) {
    const { trace } = run({ world: w, seconds: 20, drive: (t, i, s) => { i.throttle = s.speed < 100 / KMH ? 1 : 0; return s.pos[2] < end; } });
    const air = trace.filter(q => q.air), land = air.at(-1).t;
    check(`${name}: time in the air`, air.length * FRAME, 0.3, 1.2, 's');
    check(`${name}: tilt at landing`, Math.max(Math.abs(air.at(-1).pitch), Math.abs(air.at(-1).roll)) * DEG, 0, 7, 'deg', 1);
    check(`${name}: calm after`, ([...trace].reverse().find(q => Math.abs(q.vy) > 0.25)?.t ?? land) - land, 0, 0.9, 's');
    check(`${name}: heading kept`, max(trace, q => Math.abs(q.heading)) * DEG, 0, 4, 'deg');
  }
});

scenario('rough', () => {
  const { trace } = run({ world: makeWorld({ surface: 'grass', height: P.roughHeight }), seconds: 40, drive: (t, i, s) => { const k = Math.sin(t * 0.7); i.throttle = s.speed < 60 / KMH ? 1 : 0; i.steer = k > 0.6 ? 1 : k < -0.6 ? -1 : 0; } });
  check('largest body angle', max(trace, q => Math.max(Math.abs(q.roll), Math.abs(q.pitch))) * DEG, 5, 24, 'deg', 1);
  check('wheels on the ground', mean(trace, q => q.load.filter(l => l > 0).length / 4) * 100, 85, 100, '%', 0);
  check('mean speed', mean(after(trace, 8), q => q.v) * KMH, 45, 66, 'km/h', 0);
  check('largest drift angle', max(trace, q => Math.abs(q.drift)) * DEG, 0, 50, 'deg', 0);
});

scenario('tree', () => {
  for (const kmh of [100, 250]) for (const offset of [0, 0.7]) {
    let deepest = Infinity, hit = 0, end = 0, back = 0, stuck = false;
    const z = kmh > 200 ? 1100 : 160, tree = { x: offset, z, r: 0.22 };
    run({ world: makeWorld({ surface: 'asphalt', obstacles: [tree] }), seconds: 60, drive: (t, i, s, vehicle) => {
      hit = Math.max(hit, s.impact); if (!hit) end = t;
      deepest = Math.min(deepest, outlineGap(s, tree));
      i.throttle = hit ? (t < end + 6 ? 1 : 0) : s.speed < kmh / KMH ? 1 : 0;
      i.brake = t > end + 6 ? 1 : 0;
      if (hit && t < end + 6) stuck ||= vehicle.isStuck;
      if (t < end + 4) back = Math.hypot(s.pos[0] - tree.x, s.pos[2] - tree.z);
      return t < end + 8;
    } });
    check(`${kmh} km/h, ${offset} m off centre: overlap`, Math.max(0, -deepest) * 1000, 0, 40, 'mm', 0);
    check(`  impact`, hit * KMH, kmh * 0.3, kmh * 1.25, 'km/h', 0);
    // A car that glances off drives on past the tree, one that keeps pushing has to report it.
    if (!offset) check('  drives free or reports isStuck', stuck || back > 8 ? 1 : 0, 1, 1, '', 0);
  }
  // Drive away backwards, and recover() to a free spot of the driven track.
  let far = 0, hitAt = 0; const tree = { x: 0, z: 60, r: 0.22 };
  const r = run({ world: makeWorld({ obstacles: [tree] }), seconds: 14, drive: (t, i, s) => { if (s.impact && !hitAt) hitAt = t; i.throttle = !hitAt || t < hitAt + 1 ? 1 : 0; i.brake = hitAt && t > hitAt + 1 ? 1 : 0; far = Math.hypot(s.pos[0], s.pos[2] - 60); return !hitAt || t < hitAt + 4; } });
  check('distance gained in 3 s of reverse', far - 2.6, 4, 30, 'm', 1);
  r.vehicle.recover(); check('recover(): distance to the tree', Math.hypot(r.state.pos[0], r.state.pos[2] - 60), 5, 60, 'm', 1);
});

scenario('forest', () => {
  const random = P.rng(7), trees = []; for (let k = 0; k < 3000; k++) trees.push({ x: random.range(-150, 150), z: random.range(20, 900), r: random.range(0.1, 0.5) });
  let deepest = 0, hits = 0;
  for (let k = 0; k < 6; k++) run({ world: makeWorld({ surface: 'asphalt', obstacles: trees }), x: k * 9 - 25, z: -700, seconds: 24, drive: (t, i, s) => {
    i.throttle = 1; i.steer = s.pos[2] > 0 ? Math.sign(Math.sin(t * 3 + k)) : 0; hits += s.impact > 0.5;
    for (const o of trees) if (Math.abs(o.z - s.pos[2]) < 3 && Math.abs(o.x - s.pos[0]) < 3) deepest = Math.max(deepest, -outlineGap(s, o));
  } });
  check('hits', hits, 10, 1e5, '', 0);
  check('deepest overlap with any trunk', deepest * 1000, 0, 120, 'mm', 0);
});

scenario('wall', () => {
  let edge = Infinity; // the wall appears 5 m beside the car after the run-up
  const wall = (x, z, r, out) => { const d = x + r - edge; if (!(d > 0)) return null; out.nx = -1; out.nz = 0; out.depth = d; return out; };
  for (const kmh of [70, 130]) {
    let touch = 0, v0 = 0, v1 = 0, deepest = -1, free = 0; edge = Infinity;
    run({ world: makeWorld({ collide: wall }), speed: kmh / KMH, heading: 0.16, seconds: 12, drive: (t, i, s) => {
      if (!t) edge = s.pos[0] + 5;
      if (!touch && s.impact > 0) { touch = t; v0 = kmh / KMH; }
      i.throttle = touch && t > touch + 1 ? 1 : 0; i.steer = touch && t > touch + 1 ? -1 : 0;
      if (touch && t < touch + 1) v1 = s.speed;
      deepest = Math.max(deepest, s.pos[0] + 0.99 - edge);
      if (touch && !free && s.pos[0] < edge - 3) free = t - touch - 1;
      return !free;
    } });
    check(`speed kept after 1 s of sliding, ${kmh} km/h`, v1 / v0 * 100, 60, 98, '%', 0);
    check('  leaves the wall after steering away', free, 0.2, 2.6, 's');
    check('  overlap', deepest * 1000, -1000, 60, 'mm', 0);
  }
});

scenario('reverse', () => {
  let stop = 0; const { trace } = run({ world: world.dirt, speed: 50 / KMH, seconds: 9, drive: (t, i, s) => { if (!stop && s.speed < 0.1) stop = t; i.brake = t < 5.5 ? 1 : 0; i.throttle = t < 5.5 ? 0 : 1; } });
  check('rolls backwards 0.8 s after the stop', -(trace.find(q => q.t > stop + 0.8).speed) * KMH, 2, 20, 'km/h', 1);
  check('largest reverse speed', -Math.min(...trace.map(q => q.speed)) * KMH, 20, 75, 'km/h', 0);
  check('drives forward again', trace.at(-1).speed * KMH, 8, 90, 'km/h', 0);
});

scenario('lane', () => {
  const lane = P.FOREST_LANE;
  for (const [grip, delay] of [[0.5, 0.15], [0.6, 0.18]]) {
    const d = P.keyboardDriver(lane, { grip, delay }), { trace } = run({ world: makeWorld({ height: P.laneHeight }), heading: lane[0].dir, seconds: 120, drive: d.drive });
    check(`keyboard driver, ${delay * 1000} ms reaction: finished`, d.result.done ? 1 : 0, 1, 1, '', 0);
    check('  mean distance to the lane centre', d.result.sum / d.result.n, 0, 1.3, 'm');
    check('  largest distance', d.result.worst, 0, 4, 'm');
    check('  mean speed', mean(trace, q => q.v) * KMH, 50, 90, 'km/h', 0);
  }
});

scenario('frames', () => {
  const end = [30, 60, 144].map(fps => { const { state, trace } = run({ world: makeWorld({ height: P.laneHeight }), frame: 1 / fps, speed: 0, seconds: 8, drive: (t, i) => { i.throttle = 1; i.steer = t > 4 && t < 5 ? 1 : 0; } }); return { x: state.pos[0], z: state.pos[2], trace }; });
  check('path difference 30 against 144 fps', Math.hypot(end[0].x - end[2].x, end[0].z - end[2].z), 0, 2.5, 'm');
  const t = end[2].trace.slice(-140), steps = t.slice(1).map((q, k) => Math.hypot(q.x - t[k].x, q.z - t[k].z) * 144), jerk = max(steps.slice(1).map((v, k) => Math.abs(v - steps[k])), v => v);
  check('frame to frame speed jump at 144 fps', jerk, 0, 0.35, 'm/s');
});

scenario('random', () => {
  const random = P.rng(99), trees = []; for (let k = 0; k < 4000; k++) trees.push({ x: random.range(-400, 400), z: random.range(-400, 400), r: random.range(0.08, 0.6), top: random() < 0.2 ? 0 : undefined });
  const w = makeWorld({ height: P.roughHeight, obstacles: trees, surface: (x, z) => ['dirt', 'litter', 'grass', 'gravel', 'asphalt', 'wood'][Math.floor(P.noise2(x / 9, z / 9, 3) * 5.99)] });
  let bad = 0, recovered = 0, fastest = 0, until = 0; const now = P.pedals();
  run({ world: w, seconds: 600, drive: (t, i, s, vehicle) => {
    if (t >= until) { until = t + random.range(0.05, 2.5); now.throttle = random() < 0.7 ? random() < 0.6 ? 1 : random() : 0; now.brake = random() < 0.2 ? random() : 0; now.steer = random() < 0.3 ? 0 : random() < 0.6 ? random.sign() : random.range(-1, 1); now.handbrake = random() < 0.12 ? 1 : 0; now.gearUp = random() < 0.1; now.gearDown = random() < 0.1; now.autoGears = random() < 0.85; }
    Object.assign(i, now);
    if (![...s.pos, ...s.quat, ...s.vel, s.rpm, ...s.wheels.flatMap(q => [q.compression, q.spin, q.load, q.slipLong])].every(Number.isFinite)) bad++;
    fastest = Math.max(fastest, s.speed);
    if (vehicle.isStuck || Math.abs(s.pos[0]) > 390 || Math.abs(s.pos[2]) > 390) { recovered++; if (vehicle.isStuck) vehicle.recover(); else { vehicle.clearTrail(); vehicle.reset(0, 0, random.range(-3, 3)); } }
  } });
  check('frames with invalid numbers in 10 minutes', bad, 0, 0, '', 0);
  check('resets needed', recovered, 0, 60, '', 0);
  check('fastest', fastest * KMH, 30, 330, 'km/h', 0);
});

scenario('cost', () => {
  const trees = Array.from({ length: 20000 }, (_, k) => ({ x: (k % 141) * 7 - 490, z: Math.floor(k / 141) * 7 - 486, r: 0.2 }));
  for (const [name, w] of [['open ground', makeWorld({})], ['dense trees', makeWorld({ obstacles: trees })]]) {
    const vehicle = P.createVehicle({ spec: P.CAR, world: w }), i = P.pedals(); i.throttle = 1;
    const batch = n => { for (let k = 0; k < n; k++) { i.steer = k % 90 < 20 ? 1 : 0; vehicle.step(FRAME, i); } };
    // Windows counts CPU time in ticks of 16 ms, so only a long run gives a real number.
    batch(6000); const n = 40000, t = cpu(); batch(n);
    check(`CPU time per 60 Hz frame, ${name}`, (cpu() - t) / n, 0.0005, 0.05, 'ms', 4);
  }
});

// Distance between a trunk and the rounded outline of the car, negative = overlap.
function outlineGap(s, o) {
  const h = P.headingOf(s), dx = o.x - s.pos[0], dz = o.z - s.pos[2], u = dx * Math.cos(h) - dz * Math.sin(h), v = dx * Math.sin(h) + dz * Math.cos(h), c = 0.55;
  const qu = Math.max(-0.99 + c, Math.min(0.99 - c, u)), qv = Math.max(-2.3 + c, Math.min(2.36 - c, v));
  return Math.hypot(u - qu, v - qv) - c - o.r;
}

let last = '';
for (const r of rows) {
  if (r.group !== last) { console.log(`\n${last = r.group}`); }
  const n = v => (Math.abs(v) >= 1e4 ? '-' : v.toFixed(r.digits));
  console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.name.padEnd(58)} ${n(r.value).padStart(8)} ${r.unit.padEnd(5)} [${n(r.low)} .. ${n(r.high)}]`);
}
const failed = rows.filter(r => !r.ok).length;
console.log(`\n${rows.length - failed} of ${rows.length} inside their band`);
process.exit(failed ? 1 : 0);
