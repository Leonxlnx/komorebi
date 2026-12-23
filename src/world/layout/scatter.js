// Plants, stones and dead wood. Trees come in two passes: hand-guided rows of trunks beside the lanes, then a
// variable-radius Poisson disc fill for the forest behind them.
import { clamp, rng, smoothstep } from '../../core/rng.js';
import { BUSH_WALLS, FERN_SPOTS, HALF, LOOKOUT, RUNOFF, TWIG_SPOTS, VIEWS, WORLD } from './design.js';
import { tileAt, tileFbm } from './noise.js';
import { beside } from './props.js';
import { SURFACE } from './roads.js';
import { BORDER } from './colliders.js';
import { COARSE, NC, NF } from './terrain.js';
import { softEllipse } from './zones.js';
import { dressMapleWay } from './mapleway.js';
import { plainSeed, plantDrifts } from './drifts.js';

export const SPECIES = ['cedar', 'maple', 'broadleaf', 'beech', 'bamboo', 'sapling'];
// Real sizes at scale 1 in metres. trunk is the radius at bumper height, crown the radius seen from above.
export const TREE_SPECS = {
  cedar: { trunk: 0.30, crown: 2.6, height: 24 }, maple: { trunk: 0.14, crown: 3.7, height: 8.5 }, broadleaf: { trunk: 0.19, crown: 4.6, height: 14 },
  beech: { trunk: 0.27, crown: 5.2, height: 18 }, bamboo: { trunk: 0.055, crown: 1.1, height: 13 }, sapling: { trunk: 0.025, crown: 1.2, height: 3.2 },
};
export const KINDS = {
  shrubs: ['aoki', 'wall', 'azalea', 'sasa'], ferns: ['shield', 'ostrich'], grass: ['tuft', 'tall', 'sedge'], rocks: ['pebble', 'stone', 'boulder', 'moss'],
  logs: ['fallen', 'cut'], stumps: ['sawn', 'broken'], roots: ['spread', 'arch'], branches: ['twig', 'branch', 'fork'],
};
// Radius of a modelled bamboo clump at bumper height, and the lengths of the modelled logs (the game takes model = seed % 5).
const CLUMP = 0.5, LOG_LENGTHS = [4.2, 6.4, 8.6, 4.4, 6.6];
const CEDAR = 0, MAPLE = 1, BROAD = 2, BEECH = 3, BAMBOO = 4, SAPLING = 5;

/** Growable struct of arrays. finish() returns exact-size typed arrays. */
function store(names, capacity) {
  let n = 0, cap = capacity;
  let a = names.map(() => new Float32Array(cap));
  return {
    get count() { return n; },
    push(...v) {
      if (n === cap) { cap *= 2; a = a.map(o => { const b = new Float32Array(cap); b.set(o); return b; }); }
      for (let i = 0; i < a.length; i++) a[i][n] = v[i];
      n++;
    },
    finish() { const o = { count: n }; names.forEach((k, i) => { o[k] = k === 'kind' || k === 'species' ? Uint8Array.from(a[i].subarray(0, n)) : k === 'seed' ? Uint16Array.from(a[i].subarray(0, n)) : a[i].slice(0, n); }); return o; },
  };
}

/** Dart throwing with a radius per point. Two points conflict when they are closer than the mean of their radii. */
class Discs {
  constructor(cell) { this.cell = cell; this.n = Math.ceil(WORLD / cell); this.head = new Int32Array(this.n * this.n).fill(-1); this.next = []; this.px = []; this.pz = []; this.pr = []; }
  free(x, z, r) {
    const { cell, n } = this, gx = Math.floor((x + HALF) / cell), gz = Math.floor((z + HALF) / cell), q = Math.ceil(r / cell);
    for (let j = Math.max(0, gz - q); j <= Math.min(n - 1, gz + q); j++) for (let i = Math.max(0, gx - q); i <= Math.min(n - 1, gx + q); i++)
      for (let k = this.head[j * n + i]; k >= 0; k = this.next[k]) { const m = (r + this.pr[k]) * 0.5; if ((this.px[k] - x) ** 2 + (this.pz[k] - z) ** 2 < m * m) return false; }
    return true;
  }
  add(x, z, r) {
    const { cell, n } = this, c = clamp(Math.floor((z + HALF) / cell), 0, n - 1) * n + clamp(Math.floor((x + HALF) / cell), 0, n - 1);
    this.next.push(this.head[c]); this.head[c] = this.px.length; this.px.push(x); this.pz.push(z); this.pr.push(r);
  }
}

export function scatterAll({ roads, creek, terrain, zones, props, ground, seed }) {
  const { edge } = terrain.lane, far = terrain.far, h = terrain.height, Z = zones.id;
  const clumpA = tileFbm(512, 10, 3, seed + 61), clumpB = tileFbm(512, 26, 2, seed + 62), clumpC = tileFbm(512, 14, 3, seed + 63);
  const clump = (t, x, z) => tileAt(t, 512, (x + HALF) * 0.5, (z + HALF) * 0.5); // period 1024 m, never repeats inside the world

  // Fast lookups for points inside the world: nearest grid point of the 1 m and of the 4 m grid.
  const coarse = (x, z) => ((z + HALF + COARSE / 2) / COARSE | 0) * NC + ((x + HALF + COARSE / 2) / COARSE | 0);
  const edgeAt = (x, z) => {
    const e = edge[((z + HALF + 0.5) | 0) * NF + ((x + HALF + 0.5) | 0)];
    return e < 22 ? e : far[coarse(x, z)];
  };
  const exact = {}, trueEdge = (x, z) => { const e = edgeAt(x, z); return e < 9 ? roads.nearestRoad(x, z, exact).edge : e; };
  const slopeAt = (x, z) => { const k = clamp(Math.round(z + HALF), 1, WORLD - 1) * NF + clamp(Math.round(x + HALF), 1, WORLD - 1); const a = h[k + 1] - h[k - 1], b = h[k + NF] - h[k - NF]; return Math.sqrt(a * a + b * b) / 2; };
  const water = new Float32Array(NC * NC).fill(99), creekEdge = (x, z) => {
    // Coarse test first, exact distance only near the water.
    if (water[coarse(x, z)] > 30) return 99;
    let d2 = 1e9, w = 0;
    for (let i = 0; i < creek.n; i += 2) { const d = (creek.x[i] - x) ** 2 + (creek.z[i] - z) ** 2; if (d < d2) { d2 = d; w = creek.width[i]; } }
    return Math.sqrt(d2) - w / 2;
  };
  for (let i = 0; i < creek.n; i += 4) { const a = Math.round((creek.x[i] + HALF) / COARSE), b = Math.round((creek.z[i] + HALF) / COARSE); for (let j = -8; j <= 8; j++) for (let k = -8; k <= 8; k++) { const q = clamp(b + j, 0, NC - 1) * NC + clamp(a + k, 0, NC - 1); water[q] = Math.min(water[q], Math.hypot(j, k) * COARSE); } }
  const kept = []; // keep-outs per 8 m tile
  for (const k of props.keep) { const [x0, z0, x1, z1, r] = k; for (let j = Math.floor((Math.min(z0, z1) - r - 4 + HALF) / 8); j <= Math.floor((Math.max(z0, z1) + r + 4 + HALF) / 8); j++) for (let i = Math.floor((Math.min(x0, x1) - r - 4 + HALF) / 8); i <= Math.floor((Math.max(x0, x1) + r + 4 + HALF) / 8); i++) (kept[clamp(j, 0, 127) * 128 + clamp(i, 0, 127)] ??= []).push(k); }
  const open = (x, z, pad) => {
    const near = kept[clamp(Math.floor((z + HALF) / 8), 0, 127) * 128 + clamp(Math.floor((x + HALF) / 8), 0, 127)];
    if (near) for (const [x0, z0, x1, z1, r] of near) {
      if (r + pad <= 0) continue;
      const ex = x1 - x0, ez = z1 - z0, l2 = ex * ex + ez * ez, t = l2 ? clamp(((x - x0) * ex + (z - z0) * ez) / l2) : 0;
      if ((x - x0 - ex * t) ** 2 + (z - z0 - ez * t) ** 2 < (r + pad) ** 2) return false;
    }
    return true;
  };
  // Run-off zones as one flag per sample of a lane.
  const runoff = new Map(RUNOFF.map(([id, x0, z0, x1, z1, room]) => { const r = roads.byId[id], a = nearest(r, x0, z0), b = nearest(r, x1, z1); return [r, { from: Math.min(a, b), to: Math.max(a, b), room }]; }));
  const safe = (x, z) => { if (edgeAt(x, z) > 8) return true; const e = roads.nearestRoad(x, z, exact), q = runoff.get(e.road); return !q || e.edge > q.room || e.index < q.from || e.index > q.to; };
  const views = VIEWS.map(v => softEllipse(v, 0.75, 1.15)), viewAt = (x, z) => { let v = 0; for (const f of views) { const a = f(x, z); if (a > v) v = a; } return v; };
  const w = new Float32Array(zones.names.length), readZones = (x, z) => { for (let q = 0; q < w.length; q++) w[q] = zones.weight(q, x, z); return w; };

  // ---- trees ----
  const R = rng(seed + 1000), trees = store(['species', 'x', 'y', 'z', 'scale', 'rot', 'seed', 'lean', 'leanDir'], 24000), discs = new Discs(4);
  const stems = new Discs(4), clear = (x, z, r) => stems.free(x, z, 2 * r); // real trunk radii, so nothing small grows inside a trunk
  const TRUNK = SPECIES.map(s => TREE_SPECS[s].trunk);
  // Trunks at the lane reach for the light above it: lean in radians towards the heading leanDir.
  const LEAN = [0.012, 0.13, 0.12, 0.09, 0.2, 0.16];
  const grow = (sp, x, z, scale) => {
    const e = edgeAt(x, z), light = 1 - smoothstep(2, 9, e), away = e < 9 ? roads.nearestRoad(x, z, exact) : null;
    const dir = light > 0.02 ? Math.atan2(away.road.x[away.index] - x, away.road.z[away.index] - z) + (R() - 0.5) * 0.9 : R() * 6.2832;
    const sink = 0.04 + Math.min(0.4, slopeAt(x, z) * TRUNK[sp] * scale * 1.4); // the downhill side of the trunk must not float
    trees.push(sp, x, ground(x, z) - sink, z, scale, R() * 6.2832, (R() * 65535) | 0, LEAN[sp] * (0.22 * R() + light * (0.45 + 0.55 * R())), dir);
  };
  const plant = (sp, x, z, scale, r) => { grow(sp, x, z, scale); discs.add(x, z, r); stems.add(x, z, 2 * (sp === BAMBOO ? CLUMP : TRUNK[sp]) * scale); };
  /** Three entries per clump: the centre, then two culms that lean out of it. */
  const clumpOf = (x, z, r) => {
    const scale = sized(BAMBOO, x, z), a = R() * 6.2832;
    plant(BAMBOO, x, z, scale, r);
    for (const q of [0, 2.4]) { const d = CLUMP * scale * (0.6 + R() * 0.3); grow(BAMBOO, x + Math.cos(a + q) * d, z + Math.sin(a + q) * d, scale * (0.85 + R() * 0.15)); }
  };
  const pick = (x, z) => {
    readZones(x, z);
    const c = clump(clumpB, x, z), t = R();
    if (w[Z.shrine] > 0.45) return t < 0.62 ? CEDAR : t < 0.78 ? MAPLE : t < 0.9 ? BEECH : BROAD;
    if (w[Z.ridge] > 0.45) return t < 0.42 ? BEECH : t < 0.68 ? MAPLE : t < 0.86 ? BROAD : CEDAR;
    if (w[Z.creek] > 0.45) return t < 0.3 ? MAPLE : t < 0.66 ? BROAD : t < 0.84 ? BEECH : CEDAR;
    if (w[Z.clearing] > 0.45) return t < 0.4 ? MAPLE : t < 0.75 ? BEECH : BROAD;
    const cedar = clamp(w[Z.cedar] * 1.25 - w[Z.mixed] * 0.35 + c * 0.35);
    if (t < cedar * 0.94) return CEDAR;
    const u = R() + c * 0.3;
    return u < 0.32 ? MAPLE : u < 0.72 ? BROAD : BEECH;
  };
  const SIZE = [[0.82, 1.25], [0.75, 1.3], [0.75, 1.25], [0.8, 1.25], [0.8, 1.2], [0.6, 1.35]];
  const sized = (sp, x, z) => { const [a, b] = SIZE[sp]; let s = a + (b - a) * (R() * 0.6 + R() * 0.4); if (sp === CEDAR && zones.weight(Z.shrine, x, z) > 0.4) s *= 1.28; return s; };

  // Pass 1: trunks close to the lane edge, in groups with gaps, never inside the sight triangle of a bend.
  for (const r of roads.list) for (const side of [-1, 1]) {
    for (let s = 6 + R() * 5; s < r.length - 6;) {
      // `roof` is the same for both sides: there old broadleaf trees stand close and shut the canopy above the lane.
      const i = Math.round(s / r.step), k = r.curvature[i] * side, group = clump(clumpC, r.x[i] + side * 60, r.z[i]), roof = clump(clumpB, r.z[i], r.x[i]) > -0.07 && r.length > 100;
      s += (roof ? 2.2 + R() * 4 : 2.6 + R() * 5.2) + (group < -0.12 && !roof ? 7 : 0) + (r.length < 100 ? 3 : 0);
      if (r.surface[i] === SURFACE.bridge || r.surface[i] === SURFACE.ford) continue;
      const inside = k > 0.004 ? clearance(k, r.width[i]) : 0, outside = k < -0.02 ? 1.6 : 0; // room to run wide in a hairpin
      const off = Math.max(1.25 + (roof ? 1.6 : 3.6) * R() ** 1.6, inside, 1.25 + outside);
      const p = beside(r, i, side, off);
      readZones(p.x, p.z);
      const v = viewAt(p.x, p.z);
      if (w[Z.clearing] > 0.4 || w[Z.bamboo] > 0.35 || (w[Z.ridge] > 0.4 && R() < 0.72) || R() < v * 0.97) continue;
      const old = roof && w[Z.shrine] < 0.4 && w[Z.cedar] < 0.62 && R() < 0.88, sp = old ? (R() < 0.5 ? BEECH : R() < 0.75 ? BROAD : MAPLE) : pick(p.x, p.z);
      const scale = sized(sp, p.x, p.z) * (old ? 1.24 : 1), e = trueEdge(p.x, p.z);
      if (e < 1.05 + TRUNK[sp] * scale || !open(p.x, p.z, 0.6) || creekEdge(p.x, p.z) < 0.8 || !discs.free(p.x, p.z, 2.5) || !safe(p.x, p.z)) continue;
      plant(sp, p.x, p.z, scale, 2.6 + (sp === CEDAR ? 0 : 0.8));
    }
  }
  const lanesideTrees = trees.count;

  // Pass 2: everything else.
  const SPACING = [4.7, 5.1, 2.3, 17, 6.3, 6.4, 10.5];
  const lookout = softEllipse(LOOKOUT);
  const spacing = (x, z, e) => {
    readZones(x, z);
    let r = 0;
    for (let q = 0; q < w.length; q++) if (q !== Z.bamboo) r += w[q] * SPACING[q];
    r /= Math.max(0.05, 1 - w[Z.bamboo]);
    return r * (1 + 0.95 * smoothstep(26, 100, e) * (1 - 0.6 * lookout(x, z))) * (1 - clump(clumpA, x, z) * 0.75) * (1 + 1.6 * viewAt(x, z));
  };
  const tiles = 128 * 128;
  for (let n = 0; n < tiles; n++) {
    const t = (n * 7919) % tiles, tx = (t & 127) * 8 - HALF, tz = (t >> 7) * 8 - HALF, mx = tx + 4, mz = tz + 4;
    if (Math.max(Math.abs(mx), Math.abs(mz)) > 506) continue;
    const e0 = edgeAt(mx, mz);
    const grove = zones.weight(Z.bamboo, mx, mz) > 0.3;
    const r0 = grove ? SPACING[Z.bamboo] * 1.05 : spacing(mx, mz, e0), tries = Math.min(170, Math.ceil(300 / (r0 * r0)));
    for (let q = 0; q < tries; q++) {
      const x = tx + R() * 8, z = tz + R() * 8, e = edgeAt(x, z);
      if (e < 0.6 || !discs.free(x, z, 1.85)) continue; // most darts end here, before the expensive questions
      const bamboo = grove && zones.weight(Z.bamboo, x, z) > 0.42 + clump(clumpB, x, z) * 0.3;
      if (bamboo) {
        if (e < 1.4 || (e < 9 && trueEdge(x, z) < 1.5 + R() * 0.8) || !open(x, z, 0.8)) continue;
        const r = 1.85 + Math.min(3, e * 0.055) + Math.max(0, clump(clumpC, x * 2, z * 2)) * 1.8;
        if (discs.free(x, z, r)) clumpOf(x, z, r);
        continue;
      }
      let r = spacing(x, z, e);
      if (e < 7) { if (trueEdge(x, z) < 1.5 || blind(x, z) || !safe(x, z)) continue; }
      if (R() < viewAt(x, z) * 0.93 || !open(x, z, 0.8) || slopeAt(x, z) > 1.5) continue;
      const wet = creekEdge(x, z);
      if (wet < 1.2) continue;
      const sp = pick(x, z);
      r = Math.max(2.2, r * (sp === MAPLE ? 0.85 : sp === BEECH ? 1.12 : 1));
      if (discs.free(x, z, r)) plant(sp, x, z, sized(sp, x, z), r);
    }
  }
  const tall = trees.count;

  /** Inside of a bend: how far from the lane edge anything high has to stay so that the driver sees the exit. */
  function clearance(k, width) { const radius = 1 / k, look = clamp(radius * 1.15, 18, 62); return Math.min(6.2, look * look / (8 * radius)) - width / 2 + 0.6; }
  function blind(x, z) {
    const r = exact.road, i = exact.index, k = r.curvature[i] * exact.side;
    return k > 0.004 && exact.edge < clearance(k, r.width[i]);
  }

  // Pass 3: young trees as the bright layer below the canopy, mostly along the light of the lane.
  const young = new Discs(4);
  for (let n = 0; n < 26000; n++) {
    const x = R.range(-470, 470), z = R.range(-470, 470), e = edgeAt(x, z);
    if (e > 42 || e < 1.2) continue;
    readZones(x, z);
    const p = (w[Z.mixed] * 0.9 + w[Z.creek] * 0.8 + w[Z.cedar] * 0.07 + w[Z.ridge] * 0.45 + w[Z.shrine] * 0.25 + w[Z.clearing] * 0.12) * (1 - smoothstep(10, 42, e) * 0.8) * (0.7 + clump(clumpB, x, z) * 2);
    if (R() > p * (1 - viewAt(x, z)) || !young.free(x, z, 3.1) || !clear(x, z, 0.35) || !open(x, z, 0.4) || creekEdge(x, z) < 0.6) continue;
    if (e < 9 && (trueEdge(x, z) < 1.3 || blind(x, z))) continue;
    young.add(x, z, 3.1);
    grow(SAPLING, x, z, sized(SAPLING, x, z));
  }

  // ---- undergrowth ----
  const FIELDS = ['kind', 'x', 'y', 'z', 'scale', 'rot', 'seed'], list = cap => store(FIELDS, cap);
  const put = (s, kind, x, z, scale, rot = R() * 6.2832) => s.push(kind, x, ground(x, z), z, scale, rot, (R() * 65535) | 0);
  const shrubs = list(12000), ferns = list(26000), grass = list(48000), rocks = list(6000), logs = store([...FIELDS, 'length'], 800), stumps = list(800), roots = list(3000), branches = list(8000);
  const bush = new Discs(4);

  // Dark walls of tall broadleaf bushes, planted in offset rows.
  for (const [id, x0, z0, x1, z1, depth] of BUSH_WALLS) {
    const r = roads.byId[id], a = nearest(r, x0, z0), b = nearest(r, x1, z1), side = (x0 - r.x[a]) * r.tz[a] - (z0 - r.z[a]) * r.tx[a] >= 0 ? 1 : -1;
    for (let row = 0; row * 1.7 < depth; row++) for (let i = Math.min(a, b) + (row & 1); i <= Math.max(a, b); i += 2) {
      const p = beside(r, i, side, 2.3 + row * 1.7 + (R() - 0.5) * 1.1), x = p.x + (R() - 0.5) * 1.1, z = p.z + (R() - 0.5) * 1.1, scale = 0.8 + row * 0.13 + R() * 0.35;
      if (trueEdge(x, z) < 1.75 * scale || !clear(x, z, 0.35) || !open(x, z, 0.6) || creekEdge(x, z) < 1 || !bush.free(x, z, 1.45)) continue;
      bush.add(x, z, 1.5); put(shrubs, 1, x, z, scale);
    }
  }

  // One pass over the band beside the lanes. Density falls with distance because the camera never leaves the lanes far.
  const fernDiscs = new Discs(4), stone = new Discs(4), fernSpots = FERN_SPOTS.map(s => softEllipse(s)), twigSpots = TWIG_SPOTS.map(s => softEllipse(s));
  const accent = (spots, x, z) => { let v = 1; for (const f of spots) v += f(x, z); return v; };
  // Fallen boulders block the gorges where the creek enters and leaves the world.
  for (let i = 0, row = 0; i < creek.n; i++) {
    const far = Math.max(Math.abs(creek.x[i]), Math.abs(creek.z[i]));
    if (far < 455 || far > 468 || i % 4) continue;
    row++;
    for (let l = -10 + (row & 1); l <= 10; l += 1.9) {
      const x = creek.x[i] + creek.tz[i] * l + (R() - 0.5) * 0.5, z = creek.z[i] - creek.tx[i] * l + (R() - 0.5) * 0.9, scale = 1.35 + R() * 0.5;
      stone.add(x, z, scale * 1.5); put(rocks, 2, x, z, scale);
    }
  }
  for (let n = 0; n < tiles; n++) {
    const tx = (n & 127) * 8 - HALF, tz = (n >> 7) * 8 - HALF, e0 = edgeAt(tx + 4, tz + 4);
    if (Math.max(Math.abs(tx + 4), Math.abs(tz + 4)) > BORDER + 8 || e0 > 95) continue;
    const close = 1 - smoothstep(9, 48, e0), rim = 1 - smoothstep(3, 16, e0);
    readZones(tx + 4, tz + 4);
    const zw = w.slice(), wetTile = water[coarse(tx + 4, tz + 4)];
    const lushFern = accent(fernSpots, tx + 4, tz + 4);
    const each = (count, fn) => { const c = Math.floor(count + R()); for (let q = 0; q < c; q++) { const x = tx + R() * 8, z = tz + R() * 8; fn(x, z, edgeAt(x, z)); } };

    // Shrubs: low undergrowth in the shade, round azaleas in the light, dwarf bamboo on the slopes.
    each((zw[Z.mixed] * 6 + zw[Z.creek] * 5 + zw[Z.cedar] * 2.4 + zw[Z.shrine] * 3.6 + zw[Z.ridge] * 3.6 + zw[Z.clearing] * 1 + zw[Z.bamboo] * 0.8) * (0.1 + 0.9 * close), (x, z, e) => {
      const c = clump(clumpB, x, z);
      if (e < 1 || R() > 0.55 + c * 1.6) return;
      const t = R(), kind = zw[Z.ridge] + zw[Z.clearing] > 0.5 ? (t < 0.55 ? 2 : 3) : t < 0.6 ? 0 : t < 0.74 ? 2 : t < 0.92 || zw[Z.cedar] > 0.5 ? 3 : 1, scale = kind === 1 ? 0.65 + R() * 0.45 : 0.7 + R() * 0.7;
      const size = [0.75, 1.25, 0.6, 0.6][kind] * scale, real = trueEdge(x, z);
      if (real < size + 0.35 || (kind === 1 && (real < 3.4 || viewAt(x, z) > 0.2 || (real < 8 && blind(x, z)))) || !open(x, z, size * 0.5) || creekEdge(x, z) < 0.4 || !clear(x, z, 0.25) || !bush.free(x, z, size * 1.7)) return;
      bush.add(x, z, size * 1.7); put(shrubs, kind, x, z, scale);
    });
    // Ferns grow in colonies, thickest below conifers and along the water.
    each((zw[Z.cedar] * 13 + zw[Z.creek] * 10 + zw[Z.shrine] * 8 + zw[Z.mixed] * 3.6 + zw[Z.bamboo] * 1.4 + zw[Z.ridge] * 0.8) * (0.06 + 0.94 * close) * lushFern, (x, z, e) => {
      const c = clump(clumpC, x * 1.7, z * 1.7);
      if (e < 0.6 || R() > 0.42 + c * 2.1 + (lushFern - 1) * 0.12) return;
      const scale = 0.65 + R() * 0.75;
      if (trueEdge(x, z) < 0.55 + scale * 0.35 || !open(x, z, 0.1) || creekEdge(x, z) < 0.3 || !clear(x, z, 0.12) || !fernDiscs.free(x, z, 0.72 * scale)) return;
      fernDiscs.add(x, z, 0.72 * scale); put(ferns, R() < 0.7 ? 0 : 1, x, z, scale);
    });
    // Grass: meadow, ridge, creek banks and the light strip beside every lane.
    each(((zw[Z.clearing] * 58 + zw[Z.ridge] * 34) * (0.22 + 0.78 * close) + zw[Z.creek] * 8 * close + (zw[Z.mixed] * 6 + zw[Z.cedar] * 4 + zw[Z.shrine] * 8 + zw[Z.bamboo] * 2) * rim), (x, z, e) => {
      const c = clump(clumpA, x * 3, z * 3);
      if (e < -0.1 || R() > 0.62 + c * 1.5 || trueEdge(x, z) < 0.12 || creekEdge(x, z) < 0.1 || !open(x, z, -1.4)) return;
      const lush = zw[Z.clearing] + zw[Z.ridge] * 0.5;
      put(grass, creekEdge(x, z) < 5 ? 2 : R() < lush * 0.45 && e > 3 ? 1 : 0, x, z, 0.6 + R() * 0.8);
    });
    // Stones: gravel edges, creek bed, steep ground.
    const steep = smoothstep(0.35, 0.9, slopeAt(tx + 4, tz + 4)), wetBand = wetTile < 12 ? 1 : 0;
    each((0.7 + zw[Z.ridge] * 3 + steep * 3 + zw[Z.shrine]) * (0.12 + 0.88 * close) + wetBand * 16, (x, z, e) => {
      const ce = creekEdge(x, z), t = R() ** (ce < 2 ? 1.6 : 3), scale = 0.12 + t * (ce < 2.5 ? 1.15 : 0.95 + zw[Z.ridge] * 0.9);
      if (ce > 4 && wetBand && R() < 0.85) return;
      if (trueEdge(x, z) < scale * 0.8 + 0.25 || !open(x, z, scale) || !clear(x, z, scale * 0.6) || !stone.free(x, z, scale * 1.5) || (scale > 0.5 && !safe(x, z))) return;
      stone.add(x, z, scale * 1.5); put(rocks, scale < 0.25 ? 0 : scale > 0.8 ? 2 : ce < 6 || zw[Z.shrine] > 0.4 ? 3 : 1, x, z, scale);
    });
    // Dead wood.
    const forest = zw[Z.cedar] + zw[Z.mixed] + zw[Z.creek] * 0.7 + zw[Z.shrine] * 0.6;
    each(forest * 0.075 * (0.25 + 0.75 * close), (x, z, e) => {
      const model = Math.floor(R() * 5), scale = 0.75 + R() * 0.4, length = LOG_LENGTHS[model] * scale, rot = R() * 6.2832;
      for (const f of [-0.5, 0, 0.5]) { const px = x + Math.sin(rot) * length * f, pz = z + Math.cos(rot) * length * f; if (trueEdge(px, pz) < 1.2 || !open(px, pz, 0.6) || !safe(px, pz)) return; }
      if (creekEdge(x, z) < 0.5 || !discs.free(x, z, 1.4)) return;
      logs.push(model < 3 ? 0 : 1, x, ground(x, z), z, scale, rot, Math.floor(R() * 13100) * 5 + model, length);
    });
    each(forest * 0.1 * (0.3 + 0.7 * close), (x, z) => { if (trueEdge(x, z) > 1.3 && open(x, z, 0.5) && safe(x, z) && creekEdge(x, z) > 1 && discs.free(x, z, 1.6)) put(stumps, R() < 0.6 ? 0 : 1, x, z, 0.7 + R() * 0.6); });
    each((forest * 3.2 * rim + forest * 0.5 * close) * accent(twigSpots, tx + 4, tz + 4), (x, z) => { if (trueEdge(x, z) > -0.35 && creekEdge(x, z) > 0.2 && open(x, z, -1)) { const t = R(); put(branches, t < 0.55 ? 0 : t < 0.85 ? 1 : 2, x, z, 0.6 + R() * 0.9); } });
  }
  // A closed belt of ferns and low bushes runs along the lanes, knee to hip high, with irregular gaps and changing depth. It frames the lane the way the reference does.
  for (const r of roads.list) for (const side of [-1, 1]) {
    for (let i = 3; i < r.n - 3; i++) {
      if (r.surface[i] === SURFACE.bridge || r.surface[i] === SURFACE.ford) continue;
      const m = clump(clumpA, r.x[i] * 1.3 + side * 90, r.z[i] * 1.3) + clump(clumpC, r.z[i], r.x[i] + side * 40) * 0.6, body = smoothstep(-0.19, 0.03, m);
      if (body <= 0.02) continue;
      const depth = 0.8 + 3.4 * body, c = Math.floor(r.step * depth * 1.35 + R());
      for (let q = 0; q < c; q++) {
        const off = 0.55 + R() ** 1.25 * depth, p = beside(r, i, side, off), x = p.x + (R() - 0.5) * 0.8, z = p.z + (R() - 0.5) * 0.8, e = trueEdge(x, z);
        readZones(x, z);
        if (e < 0.55 || w[Z.clearing] > 0.45 || w[Z.bamboo] > 0.5 || (w[Z.ridge] > 0.55 && R() < 0.6) || creekEdge(x, z) < 0.4 || !open(x, z, 0.15) || !clear(x, z, 0.15)) continue;
        const v = viewAt(x, z);
        if (R() < 0.17 && e > 1.3 && v < 0.5) { const kind = R() < 0.62 ? 0 : R() < 0.5 ? 2 : 3, scale = 0.6 + R() * 0.5, size = [0.75, 1.25, 0.6, 0.6][kind] * scale; if (e > size + 0.3 && bush.free(x, z, size * 1.35) && fernDiscs.free(x, z, size * 0.7)) { bush.add(x, z, size * 1.35); fernDiscs.add(x, z, size * 0.7); put(shrubs, kind, x, z, scale); } continue; }
        const scale = (0.62 + R() * 0.72) * (0.8 + 0.2 * Math.min(1, e / 1.6)) * (v > 0.5 ? 0.75 : 1);
        if (e < 0.35 + scale * 0.4 || !fernDiscs.free(x, z, 0.56 * scale) || !bush.free(x, z, 0.5 * scale)) continue;
        fernDiscs.add(x, z, 0.56 * scale); put(ferns, R() < 0.72 ? 0 : 1, x, z, scale);
      }
    }
  }
  // The island of the hero junction: the old maple stands upright, because the props around its foot fit its stems. Short grass grows along
  // the rim, the ground below the tree belongs to moss and fallen leaves, and nothing hides the stones.
  const isl = props.island, old = props.maple;
  trees.push(MAPLE, old.x, ground(old.x, old.z), old.z, old.scale, 0, old.seed, 0, 0);
  for (let q = 0; q < 420; q++) {
    const a = R() * 6.2832, d = Math.sqrt(R()) * (isl.r + 2.5), x = isl.x + Math.cos(a) * d * 1.25, z = isl.z + Math.sin(a) * d, root = Math.hypot(x - old.x, z - old.z);
    if (trueEdge(x, z) < 0.35 + R() * 0.7 || root < 1.7 + R() * 2.2 || props.stones.some(p => Math.abs(x - p.x) < 0.75 && z > p.z - 0.5 && z < p.z + 2.2)) continue;
    put(grass, 0, x, z, 0.4 + R() * 0.4);
  }
  // Tall grasses, spider lilies and pampas grass share one list, the seed says which one it is.
  const put1 = (variant, x, z, scale) => grass.push(1, x, ground(x, z), z, scale, R() * 6.2832, Math.floor(R() * 8190) * 8 + variant);
  const meadow = grass.count;
  plantDrifts({ roads, zones, island: isl, maple: old, stones: props.stones, edge: trueEdge, blocked: (x, z, pad) => !open(x, z, pad) || !clear(x, z, 0.1) || creekEdge(x, z) < 0.4, hidesBend: (x, z) => trueEdge(x, z) < 9 && blind(x, z) }, seed, put1);
  // Roots belong to real trunks that stand near a lane.
  const T = trees.finish();
  dressMapleWay(T, { cedar: CEDAR, maple: MAPLE, bamboo: BAMBOO, sapling: SAPLING }, seed);
  for (let i = 0; i < tall; i++) {
    const sp = T.species[i];
    if (sp === BAMBOO) continue;
    const e = edgeAt(T.x[i], T.z[i]);
    if (e < 7 && R() < 0.62) put(roots, sp === CEDAR ? 0 : R() < 0.75 ? 0 : 1, T.x[i], T.z[i], T.scale[i] * (0.8 + TRUNK[sp] * 1.6));
  }
  const understory = Object.fromEntries(Object.entries({ shrubs, ferns, grass, rocks, logs, stumps, roots, branches }).map(([k, s]) => { const f = s.finish(); f.kinds = KINDS[k]; if (k === 'grass') for (let i = 0; i < meadow; i++) if (f.kind[i] === 1) f.seed[i] = plainSeed(f.seed[i]); return [k, f]; }));
  return { trees: Object.assign(T, { names: SPECIES, specs: TREE_SPECS, lanesideTrees }), ...understory };
}

const nearest = (r, x, z) => { let b = 0, bd = Infinity; for (let i = 0; i < r.n; i++) { const d = (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };

/** Canopy cover from above, 0..255, written into channel G of the extra mask. */
export function paintCanopy(extra, size, trees) {
  const cover = new Float32Array(size * size).fill(1), density = [0.8, 0.66, 0.8, 0.8, 0.3, 0.3];
  for (let i = 0; i < trees.count; i++) {
    const sp = trees.species[i], spec = TREE_SPECS[SPECIES[sp]], r = spec.crown * trees.scale[i], a = density[sp];
    const shift = Math.sin(trees.lean[i]) * spec.height * trees.scale[i] * 0.72, x = trees.x[i] + HALF + Math.sin(trees.leanDir[i]) * shift, z = trees.z[i] + HALF + Math.cos(trees.leanDir[i]) * shift;
    for (let j = Math.max(0, Math.floor(z - r)); j < Math.min(size, z + r); j++) for (let k = Math.max(0, Math.floor(x - r)); k < Math.min(size, x + r); k++) {
      const dx = k + 0.5 - x, dz = j + 0.5 - z, d2 = (dx * dx + dz * dz) / (r * r);
      if (d2 < 1) cover[j * size + k] *= 1 - a * (1 - d2);
    }
  }
  for (let i = 0; i < cover.length; i++) extra[i * 4 + 1] = (1 - cover[i]) * 255 + 0.5;
}

export function addPlantColliders(p, col) {
  const { trees, rocks, logs, stumps } = p, r = SPECIES.map(s => TREE_SPECS[s].trunk);
  for (let i = 0, culm = 0; i < trees.count; i++) {
    const s = trees.species[i];
    if (s === BAMBOO) { if (culm++ % 3 === 0) col.circle('bamboo', trees.x[i], trees.z[i], CLUMP * trees.scale[i]); }
    else if (s !== SAPLING) col.circle('tree', trees.x[i], trees.z[i], r[s] * trees.scale[i]);
  }
  for (let i = 0; i < rocks.count; i++) if (rocks.scale[i] > 0.55) col.circle('rock', rocks.x[i], rocks.z[i], rocks.scale[i] * 0.72);
  for (let i = 0; i < stumps.count; i++) col.circle('log', stumps.x[i], stumps.z[i], 0.27 * stumps.scale[i]);
  for (let i = 0; i < logs.count; i++) { const l = logs.length[i] / 2 - 0.1, dx = Math.sin(logs.rot[i]) * l, dz = Math.cos(logs.rot[i]) * l; col.capsule('log', logs.x[i] - dx, logs.z[i] - dz, logs.x[i] + dx, logs.z[i] + dz, 0.2 * logs.scale[i]); }
}
