// Lane network: centrelines, height profile, banking, spatial lookup and the three race routes.
import { clamp, noise2, smoothstep } from '../../core/rng.js';
import { centreline, pchip, smoothAlong } from './curve.js';
import { ASPHALT, BRIDGE, CRESTS, FORD, HALF, NODES, ROADS, ROUTES, WORLD } from './design.js';

export const SURFACE = { dirt: 0, asphalt: 1, bridge: 2, ford: 3 };
const CELL = 8, CELLS = WORLD / CELL;

const nearestIndex = (road, x, z) => {
  let best = 0, bd = Infinity;
  for (let i = 0; i < road.n; i++) { const d = (road.x[i] - x) ** 2 + (road.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
};
const directed = ([id, sign]) => {
  const n = NODES[id];
  return { id, x: n.x, z: n.z, dx: n.dx * sign, dz: n.dz * sign, y: n.y, grade: n.grade * sign, width: n.width, shared: n.shared };
};

function buildRoad(def, index, seed) {
  const a = directed(def.from), b = directed(def.to);
  const line = centreline(def.points, a, b), n = line.x.length, step = line.step;
  const f32 = () => new Float32Array(n);
  const road = {
    id: def.id, name: def.name, index, n, step, length: step * (n - 1), from: a.id, to: b.id,
    x: Float32Array.from(line.x), z: Float32Array.from(line.z), y: f32(), s: f32(), tx: f32(), tz: f32(),
    width: f32(), curvature: f32(), bank: f32(), surface: new Uint8Array(n), open: new Uint8Array(n), crown: f32(),
  };
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
    const dx = line.x[i1] - line.x[i0], dz = line.z[i1] - line.z[i0], l = Math.hypot(dx, dz);
    road.tx[i] = dx / l; road.tz[i] = dz / l; road.s[i] = i * step;
  }
  road.tx[0] = a.dx; road.tz[0] = a.dz; road.tx[n - 1] = b.dx; road.tz[n - 1] = b.dz;
  // Positive curvature turns towards +heading, which is the left side of the driver.
  const k = new Float64Array(n);
  for (let i = 1; i + 1 < n; i++) {
    const c = road.tz[i - 1] * road.tx[i + 1] - road.tx[i - 1] * road.tz[i + 1];
    k[i] = Math.asin(clamp(c, -1, 1)) / (2 * step);
  }
  k[0] = k[1]; k[n - 1] = k[n - 2];
  road.curvature.set(smoothAlong(k, step, 1.5));
  if (def.plane) { for (let i = 0; i < n; i++) road.y[i] = def.plane(road.x[i], road.z[i]); road.width.fill(def.width); road.crown.fill(0.05); road.crests = []; }
  else profile(road, def, line.way, a, b, seed);
  const lean = def.plane ? 1 : 2.8, tilt = Float64Array.from(road.curvature, c => clamp(c * lean, -0.07, 0.07));
  road.bank.set(smoothAlong(tilt, step, 7));
  if (road.bridgeIndex != null) for (let i = 0; i < n; i++) road.bank[i] *= smoothstep(11, 24, Math.abs(i - road.bridgeIndex) * step); // the planks lie level
  return road;
}

/** Designed heights at the way points, eased, plus gentle rolling and the crests. */
function profile(road, def, way, a, b, seed) {
  const { n, step } = road, L = road.length, s = [0], y = [a.y], ws = [0], wv = [a.width];
  const knot = (at, v) => { if (at > s[s.length - 1] + 14) { s.push(at); y.push(v); } };
  knot(a.shared, a.y + a.grade * a.shared);
  for (const p of way) {
    if (p[3] == null) continue;
    const at = nearestIndex(road, p[0], p[1]) * step;
    if (at < a.shared + 14 || at > L - b.shared - 14) continue;
    knot(at, p[3]);
    ws.push(at); wv.push(p[4] ?? def.width);
  }
  knot(L - b.shared, b.y - b.grade * b.shared);
  s.push(L); y.push(b.y); ws.push(L); wv.push(b.width);
  const fy = pchip(s, y, a.grade, b.grade), fw = pchip(ws, wv, 0, 0);
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) raw[i] = fy(i * step);
  const eased = smoothAlong(raw, step, 11);

  const mark = (spec, code, from, to) => {
    for (let i = Math.max(0, Math.floor(from)); i <= Math.min(n - 1, Math.ceil(to)); i++) road.surface[i] = code;
  };
  const calm = new Float32Array(n).fill(1);
  const quiet = (c, r) => { for (let i = 0; i < n; i++) calm[i] = Math.min(calm[i], smoothstep(r, r + 25, Math.abs(i - c) * step)); };
  if (ASPHALT.road === road.id) mark(ASPHALT, SURFACE.asphalt, nearestIndex(road, ...ASPHALT.from), nearestIndex(road, ...ASPHALT.to));
  if (BRIDGE.road === road.id) {
    const c = nearestIndex(road, BRIDGE.x, BRIDGE.z), h = BRIDGE.length / 2 / step;
    mark(BRIDGE, SURFACE.bridge, c - h, c + h); quiet(c, 14);
    // Ground carries the first planks on both banks, only the middle spans free. `sunk` keeps that ground below the deck.
    road.sunk = new Float32Array(n);
    for (let i = Math.ceil(c - h); i <= c + h; i++) {
      const inside = h - Math.abs(i - c);
      road.sunk[i] = 0.55 * smoothstep(0.4, 3.2, inside);
      if (inside >= 4) road.open[i] = 1;
    }
    road.bridgeIndex = c;
  }
  if (FORD.road === road.id) {
    const c = nearestIndex(road, FORD.x, FORD.z), h = FORD.length / 2 / step;
    mark(FORD, SURFACE.ford, c - h, c + h); quiet(c, 16);
    road.fordIndex = c;
  }
  const crests = CRESTS.filter(c => c.road === road.id).map(c => ({ ...c, s: nearestIndex(road, c.x, c.z) * step }));
  road.crests = crests;
  for (const c of crests) quiet(c.s / step, c.calm ?? 26);
  for (let i = 0; i < n; i++) {
    const at = i * step, ends = smoothstep(0, 42, Math.min(at - a.shared, L - b.shared - at));
    // The rolling gets weaker where the lane already climbs, so the sum stays below the grade limit.
    const grade = Math.abs(eased[Math.min(n - 1, i + 1)] - eased[Math.max(0, i - 1)]) / (2 * step), ease = 1 - 0.85 * smoothstep(0.045, 0.1, grade);
    const roll = ((noise2(at / 34, road.index * 7.3, seed + 5) - 0.5) * 1.1 + (noise2(at / 15, road.index * 3.1, seed + 6) - 0.5) * 0.2) * ease;
    let v = eased[i] + roll * ends * calm[i];
    for (const c of crests) v += c.h * Math.exp(-((at - c.s) ** 2) / (2 * (at < c.s ? c.sigma : c.fall ?? c.sigma) ** 2));
    if (road.bridgeIndex != null) v += 0.42 * Math.exp(-((i - road.bridgeIndex) ** 2) / 98); // the deck arches a little
    if (road.fordIndex != null) v += (FORD.y - v) * (1 - smoothstep(4, 20, Math.abs(i - road.fordIndex) * step));
    road.y[i] = v;
    road.width[i] = fw(at);
    // Cross section: centre a little higher than the edges, flat towards bridge and ford.
    const hard = Math.min(...[road.bridgeIndex, road.fordIndex].map(c => (c == null ? 99 : Math.abs(i - c) * step)));
    road.crown[i] = 0.05 * smoothstep(9, 18, hard);
  }
  if (road.bridgeIndex != null) narrow(road, road.bridgeIndex, 4.7, 13);
}

const narrow = (road, c, width, half) => {
  for (let i = 0; i < road.n; i++) {
    const t = smoothstep(half, half + 16, Math.abs(i - c) * road.step);
    road.width[i] = width + (road.width[i] - width) * t;
  }
};

/** Uniform grid over all lane samples for exact nearest queries. */
function buildIndex(roads) {
  const total = roads.reduce((a, r) => a + r.n, 0), start = new Uint32Array(CELLS * CELLS + 1);
  const cellOf = (x, z) => clamp(Math.floor((z + HALF) / CELL), 0, CELLS - 1) * CELLS + clamp(Math.floor((x + HALF) / CELL), 0, CELLS - 1);
  for (const r of roads) for (let i = 0; i < r.n; i++) start[cellOf(r.x[i], r.z[i]) + 1]++;
  for (let c = 0; c < CELLS * CELLS; c++) start[c + 1] += start[c];
  const fill = start.slice(), road = new Uint8Array(total), sample = new Uint16Array(total);
  for (const r of roads) for (let i = 0; i < r.n; i++) { const k = fill[cellOf(r.x[i], r.z[i])]++; road[k] = r.index; sample[k] = i; }
  return { start, road, sample };
}

export function buildRoads(seed) {
  const list = ROADS.map((d, i) => buildRoad(d, i, seed));
  const byId = Object.fromEntries(list.map(r => [r.id, r]));
  const index = buildIndex(list);
  const hit = { road: 0, i: 0, d2: 0 };

  /** Closest sample of any lane, searched in growing rings of cells. */
  function closest(x, z) {
    const cx = clamp(Math.floor((x + HALF) / CELL), 0, CELLS - 1), cz = clamp(Math.floor((z + HALF) / CELL), 0, CELLS - 1);
    hit.d2 = Infinity;
    for (let ring = 0; ring < CELLS; ring++) {
      const safe = (ring - 1) * CELL;
      if (safe > 0 && hit.d2 < safe * safe) break;
      for (let j = cz - ring; j <= cz + ring; j++) {
        if (j < 0 || j >= CELLS) continue;
        const inner = j > cz - ring && j < cz + ring, stride = inner ? Math.max(1, 2 * ring) : 1;
        for (let i = cx - ring; i <= cx + ring; i += stride) {
          if (i < 0 || i >= CELLS) continue;
          const c = j * CELLS + i;
          for (let k = index.start[c]; k < index.start[c + 1]; k++) {
            const r = list[index.road[k]], q = index.sample[k], d = (r.x[q] - x) ** 2 + (r.z[q] - z) ** 2;
            if (d < hit.d2) { hit.d2 = d; hit.road = index.road[k]; hit.i = q; }
          }
        }
      }
    }
    return hit;
  }

  /** nearestRoad(x, z, out) -> { road, s, dist, side, heading, width, edge, y, index }. side > 0 is left of the driving direction. */
  function nearestRoad(x, z, out = {}) {
    const h = closest(x, z), r = list[h.road], i = h.i;
    const dx = x - r.x[i], dz = z - r.z[i], along = clamp(dx * r.tx[i] + dz * r.tz[i], -r.step, r.step);
    const j = clamp(i + Math.sign(along), 0, r.n - 1), f = j === i ? 0 : Math.abs(along) / r.step;
    const px = r.x[i] + (r.x[j] - r.x[i]) * f, pz = r.z[i] + (r.z[j] - r.z[i]) * f;
    const tx = r.tx[i] + (r.tx[j] - r.tx[i]) * f, tz = r.tz[i] + (r.tz[j] - r.tz[i]) * f;
    out.road = r; out.index = i;
    out.s = clamp(r.s[i] + along, 0, r.length);
    out.dist = Math.hypot(x - px, z - pz);
    out.side = (x - px) * tz - (z - pz) * tx >= 0 ? 1 : -1;
    out.heading = Math.atan2(tx, tz);
    out.width = r.width[i] + (r.width[j] - r.width[i]) * f;
    out.edge = out.dist - out.width / 2;
    out.y = r.y[i] + (r.y[j] - r.y[i]) * f;
    return out;
  }
  return { list, byId, closest, nearestRoad };
}

/**
 * Visits every grid point (spacing `cell`, `size` points per row, first point at `origin`) within `band` metres of a lane.
 * visit(gridIndex, sampleIndex, fraction, lateral, distance, past). Lateral is positive on the left side, `past` is how far (in m)
 * the point lies beyond the last sample (positive) or before the first one (negative), 0 in between.
 */
export function rasterBand(road, cell, size, origin, band, visit) {
  const TILE = 8, tiles = WORLD / TILE, nearest = new Int32Array(tiles * tiles).fill(-1), dist = new Float32Array(tiles * tiles).fill(1e9);
  const reach = band + TILE;
  for (let i = 0; i < road.n; i += 2) {
    const x = road.x[i] + HALF, z = road.z[i] + HALF;
    const i0 = Math.max(0, Math.floor((x - reach) / TILE)), i1 = Math.min(tiles - 1, Math.floor((x + reach) / TILE));
    const j0 = Math.max(0, Math.floor((z - reach) / TILE)), j1 = Math.min(tiles - 1, Math.floor((z + reach) / TILE));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      const d = ((k + 0.5) * TILE - x) ** 2 + ((j + 0.5) * TILE - z) ** 2, t = j * tiles + k;
      if (d < dist[t]) { dist[t] = d; nearest[t] = i; }
    }
  }
  const { x: X, z: Z, tx: TX, tz: TZ, curvature: K, n, step } = road, last = n - 1, far = (band + TILE * 0.71) ** 2;
  for (let t = 0; t < nearest.length; t++) {
    if (nearest[t] < 0 || dist[t] > far) continue;
    const wx = (t % tiles) * TILE - HALF, wz = Math.floor(t / tiles) * TILE - HALF;
    const a0 = Math.max(0, Math.ceil((wx - origin) / cell)), a1 = Math.min(size - 1, Math.ceil((wx + TILE - origin) / cell) - 1);
    const b0 = Math.max(0, Math.ceil((wz - origin) / cell)), b1 = Math.min(size - 1, Math.ceil((wz + TILE - origin) / cell) - 1);
    for (let b = b0; b <= b1; b++) {
      let i = nearest[t];
      const pz = origin + b * cell;
      for (let a = a0; a <= a1; a++) {
        const px = origin + a * cell;
        let along = 0, lat = 0;
        for (let it = 0; ; it++) {
          const dx = px - X[i], dz = pz - Z[i];
          along = dx * TX[i] + dz * TZ[i]; lat = dx * TZ[i] - dz * TX[i];
          const mv = Math.round(along / (Math.max(0.35, 1 - K[i] * lat) * step));
          if (mv === 0 || it === 4) break; // halfway between two samples it could swing forever
          const q = Math.min(last, Math.max(0, i + (mv > 7 ? 7 : mv < -7 ? -7 : mv)));
          if (q === i) break;
          i = q;
        }
        const beyond = (i === 0 && along < 0) || (i === last && along > 0);
        const d = beyond ? Math.hypot(along, lat) : Math.abs(lat);
        if (d <= band) visit(b * size + a, i, beyond ? 0 : along / step, lat, d, beyond ? along : 0);
      }
    }
  }
}

/** Speed a skilled driver reaches with this car: corner limit, then a backward braking and a forward drive pass. */
export function speedProfile(curvature, step, { grip = 9.6, brake = 8.2, power = 420, traction = 6.2, vmax = 48 } = {}) {
  const n = curvature.length, v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.min(vmax, Math.sqrt(grip / Math.max(1e-4, Math.abs(curvature[i]))));
  for (let i = 2 * n - 1; i >= 0; i--) { const a = i % n, b = (i + 1) % n; v[a] = Math.min(v[a], Math.sqrt(v[b] * v[b] + 2 * brake * step)); }
  for (let i = 0; i < 2 * n; i++) {
    const a = i % n, b = (i + 1) % n, acc = Math.min(traction, power / Math.max(v[a], 5)) - 0.0004 * v[a] * v[a] - 0.25;
    v[b] = Math.min(v[b], Math.sqrt(Math.max(1, v[a] * v[a] + 2 * acc * step)));
  }
  return v;
}

export function buildRoutes(roads) {
  return ROUTES.map(def => {
    const X = [], Y = [], Z = [], TX = [], TZ = [], W = [], K = [], legs = [];
    for (const leg of def.legs) {
      const back = leg[0] === '-', r = roads.byId[back ? leg.slice(1) : leg], sg = back ? -1 : 1;
      legs.push({ road: r.id, reverse: back, from: X.length });
      for (let q = 0; q + 1 < r.n; q++) {
        const i = back ? r.n - 1 - q : q;
        X.push(r.x[i]); Y.push(r.y[i]); Z.push(r.z[i]); TX.push(r.tx[i] * sg); TZ.push(r.tz[i] * sg); W.push(r.width[i]); K.push(r.curvature[i] * sg);
      }
    }
    // Rotate the loop so that it begins at the start line.
    const n = X.length;
    let s0 = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const d = (X[i] - def.startAt[0]) ** 2 + (Z[i] - def.startAt[1]) ** 2; if (d < bd) { bd = d; s0 = i; } }
    const roll = a => Float32Array.from({ length: n }, (_, i) => a[(i + s0) % n]);
    const line = { n, x: roll(X), y: roll(Y), z: roll(Z), tx: roll(TX), tz: roll(TZ), width: roll(W), curvature: roll(K), s: new Float32Array(n) };
    let len = 0;
    for (let i = 0; i < n; i++) { line.s[i] = len; const j = (i + 1) % n; len += Math.hypot(line.x[j] - line.x[i], line.z[j] - line.z[i]); }
    line.step = len / n;
    line.speed = speedProfile(line.curvature, line.step);
    const route = { id: def.id, name: def.name, lengthM: len, legs, line, checkpoints: checkpoints(line, len, roads.nearestRoad) };
    route.start = { x: line.x[0], y: line.y[0], z: line.z[0], heading: Math.atan2(line.tx[0], line.tz[0]) };
    route.lapSeconds = line.speed.reduce((a, v) => a + line.step / v, 0);
    /** Progress on the loop near a hint index. Returns { index, s, lateral } and never jumps to another leg. */
    route.project = (x, z, hint = -1, out = {}) => {
      const from = hint < 0 ? 0 : hint - 40, count = hint < 0 ? n : 81;
      let best = 0, d2 = Infinity;
      for (let q = 0; q < count; q++) { const i = ((from + q) % n + n) % n, d = (line.x[i] - x) ** 2 + (line.z[i] - z) ** 2; if (d < d2) { d2 = d; best = i; } }
      const dx = x - line.x[best], dz = z - line.z[best];
      out.index = best; out.s = line.s[best] + dx * line.tx[best] + dz * line.tz[best]; out.lateral = dx * line.tz[best] - dz * line.tx[best];
      return out;
    };
    return route;
  });
}

/** Gates every 110 to 160 m, moved to calm places so that nobody meets one in the middle of a hairpin or on a second lane. */
function checkpoints(line, len, nearestRoad) {
  const count = Math.round(len / 135), out = [], o = {};
  // The two banners stand 2.3 m outside the lane. In a fork that spot may already belong to the other lane.
  const blocked = i => [-1, 1].some(s => { const d = s * (line.width[i] / 2 + 2.3); return nearestRoad(line.x[i] + line.tz[i] * d, line.z[i] - line.tx[i] * d, o).edge < 1.6; });
  for (let c = 0; c < count; c++) {
    const mid = Math.round(c * line.n / count);
    let best = mid, cost = Infinity;
    for (let shift = -22; shift <= 22 && c > 0; shift++) {
      const i = (mid + shift + line.n) % line.n, k = Math.abs(line.curvature[i]) * 60 + Math.abs(shift) * 0.012 + (blocked(i) ? 10 : 0);
      if (k < cost) { cost = k; best = i; }
    }
    out.push({ x: line.x[best], y: line.y[best], z: line.z[best], heading: Math.atan2(line.tx[best], line.tz[best]), width: line.width[best] + 3, s: line.s[best], index: best });
  }
  return out;
}
