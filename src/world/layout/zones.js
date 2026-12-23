// Forest zones as smooth weights on the coarse grid.
import { clamp, fbm2, smoothstep } from '../../core/rng.js';
import { HALF, ZONES, ZONE_SHAPES } from './design.js';
import { rasterBand } from './roads.js';
import { COARSE, NC } from './terrain.js';

/** Turns [x, z, rx, rz, angle, strength] into a function (x, z) -> weight with a soft rim between `inner` and `outer`. */
export function softEllipse([cx, cz, rx, rz, angle, strength = 1], inner = 0.72, outer = 1.28) {
  const c = Math.cos(angle), s = Math.sin(angle), reach = Math.max(rx, rz) * outer;
  return (x, z) => {
    const dx = x - cx, dz = z - cz;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) return 0;
    const a = (dx * c + dz * s) / rx, b = (dz * c - dx * s) / rz;
    return strength * (1 - smoothstep(inner, outer, Math.sqrt(a * a + b * b)));
  };
}

export function buildZones(creek, seed, weights = null) {
  const N = NC * NC, w = weights || ZONES.map(() => new Float32Array(N)), id = Object.fromEntries(ZONES.map((n, i) => [n, i]));
  const shapes = Object.entries(ZONE_SHAPES).flatMap(([name, list]) => list.map(e => ({ w: w[id[name]], at: softEllipse(e) })));
  if (!weights) for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
    const x = i * COARSE - HALF, z = j * COARSE - HALF, k = j * NC + i;
    // Wobbly borders, so no zone shows its ellipse.
    const wx = x + (fbm2(x / 38, z / 38, 2, seed + 40) - 0.5) * 34, wz = z + (fbm2(x / 38, z / 38, 2, seed + 41) - 0.5) * 34;
    const drift = fbm2(x / 105, z / 105, 2, seed + 42);
    w[id.cedar][k] = 0.25 + 1.5 * smoothstep(0.42, 0.62, drift);
    w[id.mixed][k] = 0.25 + 1.5 * (1 - smoothstep(0.38, 0.58, drift));
    for (const e of shapes) e.w[k] += e.at(wx, wz);
  }
  if (!weights) rasterBand(creek, COARSE, NC, -HALF, 40, (c, i, f, lat, d) => { w[id.creek][c] = 5 * (1 - smoothstep(7, 30, d)); });
  if (!weights) for (let k = 0; k < N; k++) {
    let sum = 0;
    for (const a of w) { a[k] *= a[k]; sum += a[k]; }
    for (const a of w) a[k] /= sum;
  }
  /** Bilinear weight of one zone. */
  const weight = (zone, x, z) => {
    const a = w[zone], gx = clamp((x + HALF) / COARSE, 0, NC - 1.001), gz = clamp((z + HALF) / COARSE, 0, NC - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * NC + i;
    return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fz) + (a[k + NC] * (1 - fx) + a[k + NC + 1] * fx) * fz;
  };
  /** zoneAt(x, z, out) -> { id, name, weight, weights } of the strongest zone. */
  const at = (x, z, out = {}) => {
    out.weights ??= new Float32Array(ZONES.length);
    let best = 0;
    for (let q = 0; q < ZONES.length; q++) { out.weights[q] = weight(q, x, z); if (out.weights[q] > out.weights[best]) best = q; }
    out.id = best; out.name = ZONES[best]; out.weight = out.weights[best];
    return out;
  };
  // Two RGBA textures for shaders: A = cedar, mixed, bamboo, clearing. B = creek, shrine, ridge, unused.
  const mapA = new Uint8Array(N * 4), mapB = new Uint8Array(N * 4);
  for (let k = 0; k < N; k++) for (let q = 0; q < ZONES.length; q++) (q < 4 ? mapA : mapB)[k * 4 + (q & 3)] = w[q][k] * 255 + 0.5;
  return { names: ZONES, id, size: NC, cell: COARSE, weights: w, weight, at, mapA, mapB };
}
