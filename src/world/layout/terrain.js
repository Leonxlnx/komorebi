// Height field: designed mountains, erosion, valley, then lanes graded into the slopes with shoulders, ditches and banks.
import { clamp, fbm2, hash2, smoothstep } from '../../core/rng.js';
import { HALF, HILLS, RIDGE, RIM, WORLD } from './design.js';
import { bankLevel } from './creek.js';
import { erode } from './erosion.js';
import { tileFbm } from './noise.js';
import { rasterBand } from './roads.js';

export const COARSE = 4, NC = WORLD / COARSE + 1, NF = WORLD + 1;
const BAND = 26;

/** Mountain shapes before erosion. */
function macro(x, z) {
  const wx = x + (fbm2(x / 150 + 9, z / 150, 3, 71) - 0.5) * 130, wz = z + (fbm2(x / 150, z / 150 + 5, 3, 72) - 0.5) * 130;
  let h = 11.5 + (z + 60) * -0.012;
  // Main ridge: a chain of capsules with height and reach of their own.
  let ridge = 0;
  for (let i = 0; i + 1 < RIDGE.length; i++) {
    const a = RIDGE[i], b = RIDGE[i + 1], ex = b[0] - a[0], ez = b[1] - a[1];
    const t = clamp(((wx - a[0]) * ex + (wz - a[1]) * ez) / (ex * ex + ez * ez));
    const dx = wx - a[0] - ex * t, dz = wz - a[1] - ez * t, south = dz > 0;
    const reach = south ? a[3] + (b[3] - a[3]) * t : a[4] + (b[4] - a[4]) * t;
    const d = Math.sqrt(dx * dx + dz * dz) / reach;
    if (d < 1.4) ridge = Math.max(ridge, (a[2] + (b[2] - a[2]) * t - 11) * Math.exp(-2.6 * d * d) * (1 - smoothstep(1.05, 1.4, d)));
  }
  h += ridge;
  for (const m of HILLS) { const d = ((wx - m.x) / m.rx) ** 2 + ((wz - m.z) / m.rz) ** 2; if (d < 4) h += m.h * Math.exp(-1.5 * d) * (1 - smoothstep(2.4, 4, d)); }
  // The world rises towards its border, that closes every view without a wall.
  const rim = Math.max(Math.abs(x), Math.abs(z));
  h += 26 * smoothstep(425, 540, rim);
  const relief = 0.35 + 0.65 * smoothstep(10, 45, h);
  const ridged = 1 - Math.abs(2 * fbm2(x / 95 + 3, z / 95, 3, 73) - 1) * 2;
  return h + (ridged - 0.35) * 9 * relief + (fbm2(x / 60, z / 60, 3, 74) - 0.5) * 12 * relief;
}

export function buildTerrain(roads, creek, pads, seed) {
  const coarse = new Float32Array(NC * NC), outlet = new Uint8Array(NC * NC);
  for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) coarse[j * NC + i] = macro(i * COARSE - HALF, j * COARSE - HALF);
  for (let i = 0; i < NC; i++) outlet[i] = outlet[(NC - 1) * NC + i] = outlet[i * NC] = outlet[i * NC + NC - 1] = 1;
  // Valley: the creek is the lowest line, its slopes open up like a V with a flat floor.
  rasterBand(creek, COARSE, NC, -HALF, 90, (c, i, f, lat, d) => {
    const cap = creek.y[i] + 0.5 + Math.max(0, d - 7) * 0.16 + (Math.max(0, d - 14) / 26) ** 2 * 3.2;
    const over = coarse[c] - cap;
    if (over > 0) coarse[c] = cap + over * smoothstep(20, 90, d);
    if (d < 3) { outlet[c] = 1; coarse[c] = creek.y[i] - 0.2; }
  });
  const wander = Float32Array.from({ length: NC * NC }, (_, i) => 0.45 + hash2(i % NC, Math.floor(i / NC), seed));
  const area = erode(coarse, NC, COARSE, outlet, wander);
  fitToLanes(coarse, roads);

  const fine = refine(coarse);
  const relief = addRelief(fine, seed);
  carveCreek(fine, creek);
  raiseRim(fine, creek, relief, seed);
  const lane = gradeLanes(fine, roads);
  const off = lane.edge; // pads and tracks end at the shoulder, they never touch a lane
  for (const p of pads.list) flatten(fine, p, off);
  for (const p of pads.ramps) ramp(fine, p, off);
  clearBridge(fine, roads);
  return { height: fine, area, lane, far: distanceField(lane.edge) };
}

/** Pulls the whole landscape towards the designed lane heights, wide first and then narrow, so cuts stay believable. */
function fitToLanes(h, roads) {
  for (const sigma of [34, 13]) {
    const sum = new Float32Array(h.length), wgt = new Float32Array(h.length), r = Math.ceil(sigma * 2.6 / COARSE), q = COARSE * COARSE / (2 * sigma * sigma);
    const g = new Float32Array(r + 2);
    for (const road of roads.list) for (let s = 0; s < road.n; s += 4) {
      const gx = (road.x[s] + HALF) / COARSE, gz = (road.z[s] + HALF) / COARSE, i = Math.round(gx), j = Math.round(gz);
      // Lanes lie a little sunken in some places and a little raised in others.
      const rest = Math.sin(road.s[s] / 41 + road.index * 2.4) * 0.9 + Math.sin(road.s[s] / 17 + road.index) * 0.35 + 0.25;
      const delta = road.y[s] + rest - sampleGrid(h, NC, gx, gz);
      for (let k = 0; k <= r + 1; k++) g[k] = Math.exp(-k * k * q);
      for (let b = Math.max(0, j - r); b <= Math.min(NC - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(NC - 1, i + r); a++) {
        const w = g[Math.abs(a - i)] * g[Math.abs(b - j)];
        sum[b * NC + a] += w * delta; wgt[b * NC + a] += w;
      }
    }
    const floor = 0.055 * sigma;
    for (let i = 0; i < h.length; i++) h[i] += sum[i] / (wgt[i] + floor * Math.exp(-wgt[i] * 0.8));
  }
}

const sampleGrid = (h, n, x, z) => {
  const i = clamp(Math.floor(x), 0, n - 2), j = clamp(Math.floor(z), 0, n - 2), fx = x - i, fz = z - j, k = j * n + i;
  return (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fz) + (h[k + n] * (1 - fx) + h[k + n + 1] * fx) * fz;
};

/** Cubic B-spline from 4 m to 1 m. It smooths a little, which removes the grid pattern of the erosion. */
function refine(c) {
  const w = [];
  for (let k = 0; k < COARSE; k++) { const t = k / COARSE, t2 = t * t, t3 = t2 * t; w.push([(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6]); }
  const mid = new Float32Array(NC * NF), out = new Float32Array(NF * NF);
  for (let j = 0; j < NC; j++) for (let i = 0; i < NF; i++) {
    const q = i >> 2, [a, b, d, e] = w[i & 3], r = j * NC;
    mid[j * NF + i] = a * c[r + Math.max(0, q - 1)] + b * c[r + q] + d * c[r + Math.min(NC - 1, q + 1)] + e * c[r + Math.min(NC - 1, q + 2)];
  }
  for (let j = 0; j < NF; j++) {
    const q = j >> 2, [a, b, d, e] = w[j & 3];
    const r0 = Math.max(0, q - 1) * NF, r1 = q * NF, r2 = Math.min(NC - 1, q + 1) * NF, r3 = Math.min(NC - 1, q + 2) * NF;
    for (let i = 0; i < NF; i++) out[j * NF + i] = a * mid[r0 + i] + b * mid[r1 + i] + d * mid[r2 + i] + e * mid[r3 + i];
  }
  return out;
}

/** Natural unevenness of a forest floor: hummocks, root plates and small steps on steep ground. */
function addRelief(h, seed) {
  const big = tileFbm(512, 22, 3, seed + 11), small = tileFbm(512, 110, 2, seed + 12);
  for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) {
    const k = j * NF + i, t = ((j & 511) << 9) | (i & 511);
    const slope = i > 0 && i < NF - 1 && j > 0 && j < NF - 1 ? Math.abs(h[k + 1] - h[k]) + Math.abs(h[Math.min(h.length - 1, k + NF)] - h[k]) : 0;
    h[k] += big[t] * (0.85 + slope * 0.9) + small[t] * (0.2 + slope * 0.28);
  }
  return { big, small };
}

/** The steep slope that closes the world. It wanders and changes height like a valley side, the creek passes through a narrow gorge. */
function raiseRim(h, creek, { big, small }, seed) {
  const wide = tileFbm(512, 6, 3, seed + 13), { from, east, south, rise, slope, wander } = RIM, first = (from - 24 - wander) / 1.1;
  const broad = blurred(h, 24);
  const gorge = new Float32Array(NF * NF).fill(1), src = h.slice();
  rasterBand(creek, 1, NF, -HALF, 14, (c, i, f, lat, d) => { gorge[c] = smoothstep(0.3, 11, d - creek.width[i] / 2); });
  for (let j = 0; j < NF; j++) for (let i = 0; i < NF; i++) {
    const X = i - HALF, Z = j - HALF, x = Math.abs(X), z = Math.abs(Z), far = Math.max(x, z);
    if (far < first) continue;
    const k = j * NF + i, t = ((j & 511) << 9) | (i & 511), near = Math.min(x, z) / far, n2 = near * near, n7 = n2 * n2 * n2 * near, round = far * Math.sqrt(Math.sqrt(Math.sqrt(1 + n7 * near))); // rounded corners
    const start = from + (east * X + south * Z) / far + wide[t] * wander + big[t] * 6, top = rise * (1 + 0.45 * wide[(t + 131328) & 0x3ffff]), out = round - start, s = clamp(out * slope / top);
    if (s <= 0) continue;
    const climb = top * s * (0.5 + s * (1.5 - s)); // soft foot and rounded edge
    // Measured from the ground at the foot as well: where the land falls away outside, the climb stays just as steep.
    const nx = x > z ? 1 : n7, nz = x > z ? n7 : 1, l = out / Math.sqrt(nx * nx + nz * nz);
    const fi = i - Math.sign(X) * nx * l, fj = j - Math.sign(Z) * nz * l, near0 = sampleGrid(src, NF, fi, fj);
    const foot = near0 + (sampleGrid(broad, NC, fi / COARSE, fj / COARSE) - near0) * smoothstep(3, 14, l), beyond = Math.max(0, out - top / slope);
    h[k] += (Math.max(src[k] + climb * 0.55, foot + climb - beyond * 0.5) + (small[t] * 1.1 + big[t] * 0.8) * s - src[k]) * gorge[k];
  }
}

/** The 1 m field averaged over squares of 2 r m, on the coarse grid. */
function blurred(h, r) {
  const a = new Float32Array(NC * NC), b = new Float32Array(NC * NC), q = r / COARSE;
  for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) a[j * NC + i] = h[j * COARSE * NF + i * COARSE];
  for (const [from, to, dx, dz] of [[a, b, 1, 0], [b, a, 0, 1]]) for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
    let sum = 0;
    for (let o = -q; o <= q; o++) sum += from[clamp(j + o * dz, 0, NC - 1) * NC + clamp(i + o * dx, 0, NC - 1)];
    to[j * NC + i] = sum / (2 * q + 1);
  }
  return a;
}

function carveCreek(h, creek) {
  rasterBand(creek, 1, NF, -HALF, 24, (c, i, f, lat, d) => {
    const half = creek.width[i] / 2, e = d - half, level = bankLevel(creek, i, lat);
    if (e <= 0) { const t = d / half; h[c] = level - 0.12 - 0.42 * (1 - t * t); return; }
    // The outer bank of a bend is steep, the inner bank is a shallow gravel bar.
    const outer = clamp(0.5 - creek.curvature[i] * Math.sign(lat) * 14, 0.12, 1);
    const lo = level + 0.05 + Math.min(0.5, e * 0.16), hi = level + 0.1 + e * (0.22 + 0.75 * outer) + e * e * 0.02;
    h[c] = clamp(h[c], lo, Math.max(lo, hi));
  });
}

/**
 * Writes the lanes into the height field. Outside the shoulder the terrain may only differ as far as a soil bank allows,
 * so natural ground stays untouched wherever it already fits.
 */
function gradeLanes(h, roads) {
  const N = NF * NF, edge = new Float32Array(N).fill(99), sum = new Float32Array(N), wgt = new Float32Array(N), owner = new Uint8Array(N).fill(255);
  for (const r of roads.list) {
    // Beyond a node the lane continues straight on with the same grade, so lanes that meet there add up to one even surface.
    const last = r.n - 1, grade0 = (r.y[1] - r.y[0]) / r.step, grade1 = (r.y[last] - r.y[last - 1]) / r.step;
    rasterBand(r, 1, NF, -HALF, BAND, (c, i, f, lat, d, past) => {
      const half = r.width[i] / 2, e = d - half;
      if (e < edge[c]) { edge[c] = e; owner[c] = r.index; }
      if (r.open[i]) return;
      const j = f >= 0 ? Math.min(r.n - 1, i + 1) : Math.max(0, i - 1), t = Math.abs(f);
      const y = r.y[i] + (r.y[j] - r.y[i]) * t + past * (past < 0 ? grade0 : grade1), bank = r.bank[i] + (r.bank[j] - r.bank[i]) * t;
      const l = clamp(lat, -half - 1.2, half + 1.2), crown = r.crown[i] * (1 - (l / half) ** 2) - (r.sunk ? r.sunk[i] : 0);
      const o = Math.max(0, d - half * 0.5), w = 1 / (0.5 + o * o * o * o);
      sum[c] += (y - bank * l + crown) * w; wgt[c] += w;
    });
  }
  for (let c = 0; c < N; c++) {
    if (wgt[c] === 0) continue;
    const y = sum[c] / wgt[c], e = edge[c];
    if (e <= 0.3) { h[c] = y; continue; }
    const out = e - 0.3, diff = h[c] - y;
    // Uphill side: shoulder, shallow ditch, then a bank. Downhill side: shoulder, then a rounded fill slope.
    const far = Math.max(0, out - 1), room = 0.03 + 0.05 * out + 0.5 * far * Math.sqrt(Math.sqrt(far));
    const soft = limit(diff, room);
    const ditch = diff > 0.25 ? -0.14 * Math.exp(-(((out - 1.4) / 0.85) ** 2)) * smoothstep(0.25, 1.2, diff) : 0;
    h[c] = y - 0.035 * Math.min(out, 1.5) * (1 - smoothstep(2, 8, out)) + soft + ditch;
  }
  softenBanks(h, edge);
  return { edge, owner };
}

/** One binomial blur over the banks. Without it the 1 m grid shows small teeth where a steep bank runs diagonally. */
function softenBanks(h, edge) {
  const src = h.slice();
  for (let z = 1; z < NF - 1; z++) for (let x = 1; x < NF - 1; x++) {
    const c = z * NF + x, e = edge[c];
    if (e < 0.5 || e > 9) continue;
    const blur = (4 * src[c] + 2 * (src[c - 1] + src[c + 1] + src[c - NF] + src[c + NF]) + src[c - NF - 1] + src[c - NF + 1] + src[c + NF - 1] + src[c + NF + 1]) / 16;
    h[c] += (blur - src[c]) * smoothstep(0.5, 1.3, e) * (1 - smoothstep(6, 9, e));
  }
}

/** Identity up to half of the room, then eases into the limit. */
function limit(v, room) {
  const r = Math.abs(v) / room;
  return r <= 0.5 ? v : Math.sign(v) * room * (0.5 + 0.5 * Math.tanh((r - 0.5) / 0.5));
}

/** Level building ground: { x, z, r, soft, y or lift }. Without y the height at the centre counts. */
function flatten(h, p, edge) {
  const R = p.r + p.soft;
  p.y ??= sampleHeight(h, p.x, p.z) + (p.lift ?? 0);
  for (let z = Math.ceil(p.z - R); z <= p.z + R; z++) for (let x = Math.ceil(p.x - R); x <= p.x + R; x++) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < R) { const k = (z + HALF) * NF + x + HALF; h[k] += (p.y - h[k]) * (1 - smoothstep(p.r, R, d)) * smoothstep(0.3, 1.6, edge[k]); }
  }
}

/** Even slope between two points, used below the stairway and for the tracks to the lanterns. */
function ramp(h, p, edge) {
  const dx = p.x1 - p.x0, dz = p.z1 - p.z0, l2 = dx * dx + dz * dz, R = p.half + p.soft, rise = (p.limit ?? 1) * Math.sqrt(l2);
  const y0 = sampleHeight(h, p.x0, p.z0), y1 = clamp(sampleHeight(h, p.x1, p.z1), y0 - rise, y0 + rise);
  for (let z = Math.ceil(Math.min(p.z0, p.z1) - R); z <= Math.max(p.z0, p.z1) + R; z++) for (let x = Math.ceil(Math.min(p.x0, p.x1) - R); x <= Math.max(p.x0, p.x1) + R; x++) {
    const t = ((x - p.x0) * dx + (z - p.z0) * dz) / l2;
    // Beyond both ends the track fades out as a round place.
    const d = t > 1 ? Math.hypot(x - p.x1, z - p.z1) : t < 0 ? Math.hypot(x - p.x0, z - p.z0) : Math.abs((x - p.x0) * dz - (z - p.z0) * dx) / Math.sqrt(l2), k = (z + HALF) * NF + x + HALF;
    // At its lower end the track follows the grade of the lane, so it leaves the shoulder without a step.
    const along = p.grade ? p.grade * ((x - p.x0) * p.tx + (z - p.z0) * p.tz) * (1 - smoothstep(1, 8, t * Math.sqrt(l2))) : 0;
    h[k] += (y0 + along + (y1 - y0) * clamp(t) - h[k]) * (1 - smoothstep(p.half, R, d)) * smoothstep(0.3, 2, edge[k]);
  }
}

/** Distance to the nearest lane edge for the whole world on the coarse grid (chamfer transform). */
function distanceField(edge) {
  const d = new Float32Array(NC * NC), a = COARSE, b = COARSE * 1.4142;
  for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) { const e = edge[j * COARSE * NF + i * COARSE]; d[j * NC + i] = e < BAND - 4 ? e : 1e4; }
  for (let j = 1; j < NC; j++) for (let i = 1; i < NC - 1; i++) { const k = j * NC + i; d[k] = Math.min(d[k], d[k - 1] + a, d[k - NC] + a, d[k - NC - 1] + b, d[k - NC + 1] + b); }
  for (let j = NC - 2; j >= 0; j--) for (let i = NC - 2; i > 0; i--) { const k = j * NC + i; d[k] = Math.min(d[k], d[k + 1] + a, d[k + NC] + a, d[k + NC + 1] + b, d[k + NC - 1] + b); }
  for (let j = 0; j < NC; j++) { d[j * NC] = d[j * NC + 1]; d[j * NC + NC - 1] = d[j * NC + NC - 2]; }
  for (let i = 0; i < NC; i++) d[i] = d[NC + i];
  return d;
}

/** Ground below the bridge deck must stay clearly under the planks. */
function clearBridge(h, roads) {
  for (const r of roads.list) if (r.bridgeIndex != null) rasterBand(r, 1, NF, -HALF, 4.5, (c, i) => {
    if (r.open[i]) h[c] = Math.min(h[c], r.y[i] - 0.85);
  });
}

/** Catmull-Rom surface through the 1 m grid. out receives { h, dx, dz } when given, else only the height is returned. */
export function sampleHeight(h, x, z, out) {
  const gx = clamp(x + HALF, 0, WORLD - 0.0001), gz = clamp(z + HALF, 0, WORLD - 0.0001), i = Math.floor(gx), j = Math.floor(gz), t = gx - i, u = gz - j;
  const i0 = i > 0 ? i - 1 : 0, i2 = i + 1, i3 = i + 2 < NF ? i + 2 : NF - 1, jm = (j > 0 ? j - 1 : 0) * NF, j0 = j * NF, j1 = j0 + NF, j2 = (j + 2 < NF ? j + 2 : NF - 1) * NF;
  const t2 = t * t, t3 = t2 * t, u2 = u * u, u3 = u2 * u;
  const a0 = (-t3 + 2 * t2 - t) / 2, a1 = (3 * t3 - 5 * t2 + 2) / 2, a2 = (-3 * t3 + 4 * t2 + t) / 2, a3 = (t3 - t2) / 2;
  const b0 = (-u3 + 2 * u2 - u) / 2, b1 = (3 * u3 - 5 * u2 + 2) / 2, b2 = (-3 * u3 + 4 * u2 + u) / 2, b3 = (u3 - u2) / 2;
  const r0 = a0 * h[jm + i0] + a1 * h[jm + i] + a2 * h[jm + i2] + a3 * h[jm + i3];
  const r1 = a0 * h[j0 + i0] + a1 * h[j0 + i] + a2 * h[j0 + i2] + a3 * h[j0 + i3];
  const r2 = a0 * h[j1 + i0] + a1 * h[j1 + i] + a2 * h[j1 + i2] + a3 * h[j1 + i3];
  const r3 = a0 * h[j2 + i0] + a1 * h[j2 + i] + a2 * h[j2 + i2] + a3 * h[j2 + i3];
  const y = b0 * r0 + b1 * r1 + b2 * r2 + b3 * r3;
  if (!out) return y;
  const d0 = (-3 * t2 + 4 * t - 1) / 2, d1 = (9 * t2 - 10 * t) / 2, d2 = (-9 * t2 + 8 * t + 1) / 2, d3 = (3 * t2 - 2 * t) / 2;
  const e0 = (-3 * u2 + 4 * u - 1) / 2, e1 = (9 * u2 - 10 * u) / 2, e2 = (-9 * u2 + 8 * u + 1) / 2, e3 = (3 * u2 - 2 * u) / 2;
  out.h = y;
  out.dx = b0 * (d0 * h[jm + i0] + d1 * h[jm + i] + d2 * h[jm + i2] + d3 * h[jm + i3]) + b1 * (d0 * h[j0 + i0] + d1 * h[j0 + i] + d2 * h[j0 + i2] + d3 * h[j0 + i3])
    + b2 * (d0 * h[j1 + i0] + d1 * h[j1 + i] + d2 * h[j1 + i2] + d3 * h[j1 + i3]) + b3 * (d0 * h[j2 + i0] + d1 * h[j2 + i] + d2 * h[j2 + i2] + d3 * h[j2 + i3]);
  out.dz = e0 * r0 + e1 * r1 + e2 * r2 + e3 * r3;
  return y;
}
