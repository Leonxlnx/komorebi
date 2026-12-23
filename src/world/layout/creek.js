// The creek as a smooth ribbon that always runs downhill.
import { clamp, smoothstep } from '../../core/rng.js';
import { CREEK } from './design.js';
import { pchip, resample, smoothAlong } from './curve.js';

/** Same field names as a road, so the band rasteriser can be shared. y is the water level. fall: { lip, foot (samples), drop, x, z, tx, tz, top, pool } */
export function buildCreek() {
  const poly = [];
  for (let i = 0; i + 1 < CREEK.length; i++) {
    // Catmull-Rom through the hand-placed points gives calm meanders.
    const p = CREEK[Math.max(0, i - 1)], a = CREEK[i], b = CREEK[i + 1], q = CREEK[Math.min(CREEK.length - 1, i + 2)];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      for (let c = 0; c < 2; c++) poly.push(0.5 * (2 * a[c] + (b[c] - p[c]) * t + (2 * p[c] - 5 * a[c] + 4 * b[c] - q[c]) * t2 + (3 * a[c] - p[c] - 3 * b[c] + q[c]) * t3));
    }
  }
  poly.push(CREEK[CREEK.length - 1][0], CREEK[CREEK.length - 1][1]);
  const line = resample(poly, 1), n = line.x.length, step = line.step;
  const f32 = () => new Float32Array(n);
  const creek = { n, step, length: step * (n - 1), x: Float32Array.from(line.x), z: Float32Array.from(line.z), y: f32(), s: f32(), tx: f32(), tz: f32(), width: f32(), curvature: f32() };
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), dx = line.x[i1] - line.x[i0], dz = line.z[i1] - line.z[i0], l = Math.hypot(dx, dz);
    creek.tx[i] = dx / l; creek.tz[i] = dz / l; creek.s[i] = i * step;
  }
  const k = new Float64Array(n);
  for (let i = 1; i + 1 < n; i++) k[i] = Math.asin(clamp(creek.tz[i - 1] * creek.tx[i + 1] - creek.tx[i - 1] * creek.tz[i + 1], -1, 1)) / (2 * step);
  creek.curvature.set(smoothAlong(k, step, 2));
  const s = [], level = [], width = [];
  let at = 0, fall = null;
  for (const p of CREEK) {
    let best = at, d2 = Infinity;
    for (let i = at; i < n; i++) { const d = (line.x[i] - p[0]) ** 2 + (line.z[i] - p[1]) ** 2; if (d < d2) { d2 = d; best = i; } }
    s.push(best * step + (s.length && best === at ? 0.1 : 0)); level.push(p[2]); width.push(p[3]); at = best;
    if (p[4]) fall = { foot: best - 3, lip: best - 6, drop: p[4] };
  }
  // The profile is smooth without the fall, the step is put on top of it afterwards.
  if (fall) for (let i = 0; i < s.length; i++) if (s[i] < fall.lip * step) level[i] -= fall.drop;
  const fy = pchip(s, level), fw = pchip(s, width, 0, 0);
  for (let i = 0; i < n; i++) {
    // Pools and riffles: the level falls in small steps instead of one even ramp.
    creek.y[i] = fy(i * step); creek.width[i] = fw(i * step) * (1 + 0.16 * Math.sin(i * step * 0.21) * Math.sin(i * step * 0.057 + 1));
  }
  if (fall) {
    for (let i = 0; i <= fall.lip; i++) creek.y[i] += fall.drop;
    for (let i = fall.lip + 1; i < fall.foot; i++) creek.y[i] = creek.y[fall.foot]; // the rock face of cascade.js stands in front of this step
    Object.assign(fall, { x: creek.x[fall.lip], z: creek.z[fall.lip], tx: creek.tx[fall.lip], tz: creek.tz[fall.lip], top: creek.y[fall.lip], pool: creek.y[fall.foot] });
    creek.fall = fall;
  }
  return creek;
}

/**
 * Water level that shapes the ground at a distance d from the creek. Away from the water the step of the fall runs out into a slope
 * and bends downstream, so the banks close around the pool.
 */
export function bankLevel(creek, i, lat) {
  const f = creek.fall;
  if (!f || Math.abs(i - f.lip) > 26) return creek.y[i];
  const d = Math.max(0, Math.abs(lat) - 2.6), at = (i - f.lip) * creek.step - 0.5 - Math.min(5.5, d * d * 0.09) - 0.7 * Math.sin(lat * 0.9) * clamp(d), soft = 0.5 + d * 0.22;
  const base = creek.y[i] - (i <= f.lip ? f.drop : 0);
  return base + f.drop * (1 - smoothstep(-soft, soft, at));
}
