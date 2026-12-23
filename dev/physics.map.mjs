// Drives every lane of the real forest map with the keyboard driver and prints a table: node dev/physics.map.mjs [lane id ...]
// Building the map takes about half a minute.
import { createLayout } from '../src/world/layout.js';
import { DEG, FRAME, KMH, createVehicle, CAR, keyboardDriver, pedals } from './physics.scenarios.js';

const layout = createLayout(), normal = { x: 0, y: 1, z: 0 }, ground = {};
const world = {
  heightAt: layout.heightAt,
  normalAt(x, z, out) { layout.normalAt(x, z, normal); out[0] = normal.x; out[1] = normal.y; out[2] = normal.z; },
  surfaceAt: (x, z) => layout.surfaceAt(x, z, ground),
  collide: layout.collide,
};

// Lane samples as the driver wants them: about one per metre with direction and curvature.
function laneOf(road) {
  const lane = [];
  for (let i = 0; i < road.n; i++) lane.push({ x: road.x[i], z: road.z[i], dir: Math.atan2(road.tx[i], road.tz[i]) });
  lane.forEach((p, i) => {
    const a = lane[Math.max(0, i - 4)], b = lane[Math.min(lane.length - 1, i + 4)], turn = Math.atan2(Math.sin(b.dir - a.dir), Math.cos(b.dir - a.dir));
    p.curve = turn / Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
  });
  return lane;
}

const vehicle = createVehicle({ spec: CAR, world }), s = vehicle.state, only = process.argv.slice(2);
console.log('lane            reaction  length  time    mean      top       off centre: mean, worst   drift   hits  recovered  CPU per frame');
for (const road of layout.roads) {
  if (only.length ? !only.includes(road.id) : road.length < 200) continue;
  const lane = laneOf(road);
  for (const delay of [0.12, 0.15, 0.18]) {
    const { drive, result } = keyboardDriver(lane, { delay }), input = pedals();
    let time = 0, top = 0, drift = 0, hits = 0, recovered = 0, cpu = 0, frames = 0;
    vehicle.clearTrail(); vehicle.reset(lane[0].x, lane[0].z, lane[0].dir);
    for (; time < 300 && drive(time, input, s) !== false; time += FRAME, frames++) {
      const before = process.cpuUsage(); vehicle.step(FRAME, input); const used = process.cpuUsage(before); cpu += used.user + used.system;
      top = Math.max(top, s.speed); drift = Math.max(drift, Math.abs(s.driftAngle)); hits += s.impactKind === 'solid' && s.impact > 1;
      if (vehicle.isStuck) { vehicle.recover(); recovered++; }
    }
    console.log(`${road.id.padEnd(16)}${delay.toFixed(2)} s  ${road.length.toFixed(0).padStart(6)} m  ${time.toFixed(1).padStart(5)} s ${(road.length / time * KMH).toFixed(0).padStart(4)} km/h ${(top * KMH).toFixed(0).padStart(4)} km/h`
      + `${(result.sum / result.n).toFixed(2).padStart(14)} m ${result.worst.toFixed(2).padStart(5)} m ${(drift * DEG).toFixed(0).padStart(10)} deg ${String(hits).padStart(4)} ${String(recovered).padStart(8)} ${(cpu / frames / 1000).toFixed(3).padStart(12)} ms${result.done ? '' : '  not finished'}`);
  }
}
