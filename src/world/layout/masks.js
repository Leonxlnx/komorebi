// Ground textures as data. Texel (i, j) covers the point x = -512 + (i + 0.5) * cell, z = -512 + (j + 0.5) * cell.
import { clamp, smoothstep } from '../../core/rng.js';
import { HALF, WORLD } from './design.js';
import { tileFbm, tileNoise } from './noise.js';
import { rasterBand, SURFACE } from './roads.js';
import { NC, NF } from './terrain.js';

export const MASK = 2048, MCELL = WORLD / MASK, EXTRA = 1024;
// Channel A of the roadmap: metres to the nearest lane edge, negative on the lane. d = a / 255 * 32 - 8.
export const encodeEdge = e => clamp((e + 8) / 32) * 255 + 0.5;
export const decodeEdge = a => a / 255 * 32 - 8;

//                 litter moss  rock  wet     per zone
const GROUND = [[0.80, 0.34, 0.08, 0.26], [0.95, 0.20, 0.07, 0.18], [0.90, 0.16, 0.05, 0.22], [0.16, 0.95, 0.03, 0.12], [0.45, 0.62, 0.42, 0.62], [0.55, 0.74, 0.14, 0.30], [0.30, 0.72, 0.36, 0.05]];

export function buildMasks(roads, creek, terrain, zones, island, seed) {
  const N = MASK * MASK, roadmap = new Uint8Array(N * 4), groundmap = new Uint8Array(N * 4), extra = new Uint8Array(EXTRA * EXTRA * 4);
  const broad = tileFbm(512, 12, 3, seed + 21), patch = tileFbm(512, 64, 2, seed + 22), grain = tileNoise(512, 170, seed + 23);
  const base = zoneGround(zones, terrain.area);
  paintGround(groundmap, base, terrain.height, broad, patch, grain);

  for (let i = 0; i < N; i++) roadmap[i * 4 + 3] = 255;
  // First find the closest lane per texel, then paint: overlapping lanes in a junction must not draw edges into each other.
  const edge = new Float32Array(N).fill(99), owner = new Uint8Array(N);
  for (const r of roads.list) rasterBand(r, MCELL, MASK, -HALF + MCELL / 2, 28, (c, i, f, lat, d) => {
    const e = d - r.width[i] / 2;
    if (e < edge[c]) { edge[c] = e; owner[c] = r.index; roadmap[c * 4 + 3] = encodeEdge(e); }
  });
  for (const r of roads.list) {
    // Some lanes see less traffic, there grass survives between the wheel tracks.
    const strip = { zedernlane: 0.25, ahornweg: 0.35, bachweg: 0.6, schreinweg: 0.75 }[r.id] ?? 0.12;
    rasterBand(r, MCELL, MASK, -HALF + MCELL / 2, 8, (c, i, f, lat, d) => {
      if (owner[c] !== r.index) return;
      const e = d - r.width[i] / 2;
      const surf = r.surface[i];
      if (r.open[i]) return;
      const t = ((c >> 11 & 511) << 9) | (c & 511), rough = surf === SURFACE.asphalt ? 0.12 : 0.55;
      const en = e + patch[t] * rough + grain[t] * rough * 0.45, q = c * 4;
      const core = 1 - smoothstep(-0.55, 0.35, en);
      const rim = smoothstep(-1.3, -0.1, en) * (1 - smoothstep(0.5, 2.1, en + broad[t]));
      const at = r.s[i], wander = 0.3 * Math.sin(at / 21 + r.index) + 0.14 * Math.sin(at / 8.3) + r.curvature[i] * 9;
      const track = Math.abs(lat - wander) - 0.84, wear = 0.62 + 0.38 * Math.sin(at / 31 + r.index * 2) * Math.sin(at / 13);
      const rut = surf === SURFACE.dirt ? Math.exp(-((track / 0.32) ** 2)) * wear * core : 0;
      roadmap[q] = core * 255; roadmap[q + 1] = rim * 255; roadmap[q + 2] = rut * 255;
      // Leaves collect along the edges and in the calm middle, wheels sweep the tracks clean.
      const drift = Math.exp(-(((e - 0.7) / (e < 0.7 ? 2.3 : 1.5)) ** 2)), mid = Math.exp(-(((lat - wander) / 0.42) ** 2));
      const wash = r.fordIndex == null ? 0 : 1 - smoothstep(3.5, 9, Math.abs(i - r.fordIndex) * r.step + patch[t] * 3), onLane = core * (1 - wash); // the ford is washed gravel
      const litter = groundmap[q] / 255, moss = groundmap[q + 1] / 255;
      const laneLitter = clamp(0.1 + patch[t] * 0.5 + drift * 0.75 + mid * 0.16 - rut * 0.4), laneMoss = clamp(mid * strip * (0.7 + broad[t] * 1.2) - rut);
      groundmap[q] = clamp(litter * (1 - core) + laneLitter * onLane + drift * 0.3 * (1 - core)) * 255;
      groundmap[q + 1] = clamp(moss * (1 - core) * (1 - drift * 0.35) + laneMoss * onLane) * 255;
      groundmap[q + 2] = groundmap[q + 2] * (1 - core * 0.85) + core * wash * 110;
      groundmap[q + 3] = Math.max(groundmap[q + 3] * (1 - core * 0.55), rut * 70 * (1 + broad[t]), core * wash * 255);
    });
    rasterBand(r, 1, EXTRA, -HALF + 0.5, 9, (c, i, f, lat, d) => {
      const on = 1 - smoothstep(-0.4, 0.6, d - r.width[i] / 2);
      const crumbled = clamp(Math.round(i + patch[c & 0x3ffff] * 5), 0, r.n - 1); // the old asphalt ends in a ragged line
      if (r.surface[crumbled] === SURFACE.asphalt) extra[c * 4] = Math.max(extra[c * 4], on * 255);
    });
  }
  rasterBand(creek, MCELL, MASK, -HALF + MCELL / 2, 9, (c, i, f, lat, d) => {
    const e = d - creek.width[i] / 2, q = c * 4, near = 1 - smoothstep(-0.2, 3.2, e), bed = 1 - smoothstep(-0.3, 1.4, e);
    if (roadmap[q] > 128) return;
    groundmap[q] *= 1 - near * 0.8;
    groundmap[q + 1] = groundmap[q + 1] * (1 - bed) + bed * 40;
    groundmap[q + 2] = Math.max(groundmap[q + 2], near * 235);
    groundmap[q + 3] = Math.max(groundmap[q + 3], near * 255);
  });
  rasterBand(creek, 1, EXTRA, -HALF + 0.5, 6, (c, i, f, lat, d) => { extra[c * 4 + 2] = (1 - smoothstep(-0.5, 0.5, d - creek.width[i] / 2)) * 255; });
  // Bright grass on the island of the hero junction.
  const reach = island.r + 5, texel = v => Math.floor((v + HALF) / MCELL);
  for (let j = texel(island.z - reach); j <= texel(island.z + reach); j++) for (let i = texel(island.x - reach * 1.4); i <= texel(island.x + reach * 1.4); i++) {
    const q = (j * MASK + i) * 4, d = Math.hypot(((i + 0.5) * MCELL - HALF - island.x) / 1.4, (j + 0.5) * MCELL - HALF - island.z), t = ((j & 511) << 9) | (i & 511);
    const green = (1 - smoothstep(island.r * 0.75, reach, d - patch[t] * 1.5)) * (1 - roadmap[q] / 255);
    groundmap[q] *= 1 - green * 0.72;
    groundmap[q + 1] = Math.max(groundmap[q + 1], green * 245);
  }
  // Sandy apron of the hero junction.
  for (let z = -60; z < 60; z++) for (let x = -70; x < 70; x++) {
    const k = ((z + HALF) * EXTRA + x + HALF) * 4, t = ((z & 511) << 9) | (x & 511);
    extra[k + 3] = clamp((1 - smoothstep(26, 52, Math.hypot(x, z + 4))) * (0.85 + broad[t] * 0.6)) * 255;
  }
  return { size: MASK, cell: MCELL, roadmap, groundmap, extra, extraSize: EXTRA, grain, patch };
}

/** Zone mixture and drainage on the coarse grid. */
function zoneGround(zones, area) {
  const out = new Float32Array(NC * NC * 4);
  for (let k = 0; k < NC * NC; k++) {
    for (let q = 0; q < GROUND.length; q++) { const w = zones.weights[q][k]; for (let c = 0; c < 4; c++) out[k * 4 + c] += GROUND[q][c] * w; }
    const gully = smoothstep(3.6, 6.8, Math.log(area[k]));
    out[k * 4 + 1] += gully * 0.22; out[k * 4 + 3] += gully * 0.5; out[k * 4] -= gully * 0.15;
  }
  return out;
}

function paintGround(map, base, height, broad, patch, grain) {
  const ratio = MASK / (NC - 1), line = new Float32Array(NC * 4);
  for (let j = 0; j < MASK; j++) {
    const gz = (j + 0.5) / ratio, r = Math.floor(gz), fz = gz - r;
    for (let k = 0; k < NC * 4; k++) line[k] = base[r * NC * 4 + k] * (1 - fz) + base[(r + 1) * NC * 4 + k] * fz;
    const hz = (j >> 1) * NF;
    for (let i = 0; i < MASK; i++) {
      const gx = (i + 0.5) / ratio, c = Math.floor(gx), f = gx - c, p = c * 4, q = (j * MASK + i) * 4;
      const t = ((j & 511) << 9) | (i & 511), t2 = ((j >> 2 & 511) << 9) | (i >> 2 & 511);
      const h = hz + (i >> 1), slope = Math.abs(height[h + 1] - height[h]) + Math.abs(height[h + NF] - height[h]);
      const n = patch[t], b = broad[t2], g = grain[t];
      const steep = slope <= 0.55 ? 0 : slope >= 1.25 ? 1 : (slope - 0.55) / 0.7;
      const litter = line[p] + (line[p + 4] - line[p]) * f + n * 0.3 + b * 0.35 + g * 0.1 - steep * 0.45;
      const moss = line[p + 1] + (line[p + 5] - line[p + 1]) * f - n * 0.35 + b * 0.4 + g * 0.12;
      const rock = line[p + 2] + (line[p + 6] - line[p + 2]) * f + steep * 0.75 + n * 0.12 - 0.06;
      const wet = line[p + 3] + (line[p + 7] - line[p + 3]) * f + b * 0.12;
      map[q] = litter <= 0 ? 0 : litter >= 1 ? 255 : litter * 255;
      map[q + 1] = moss <= 0 ? 0 : moss >= 1 ? 255 : moss * 255;
      map[q + 2] = rock <= 0 ? 0 : rock >= 1 ? 255 : rock * 255;
      map[q + 3] = wet <= 0 ? 0 : wet >= 1 ? 255 : wet * 255;
    }
  }
}
