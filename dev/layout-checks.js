// Design rules of the world. Runs in node (dev/layout-test.mjs) and in the browser (dev/layout.html?test=1).
import { ZONES } from '../src/world/layout/design.js';
import { decodeEdge } from '../src/world/layout.js';

export function runChecks(L) {
  const out = [], check = (name, ok, value) => out.push({ name, ok: !!ok, value: String(value) });
  const between = (v, a, b) => v >= a && v <= b, pct = v => `${(v * 100).toFixed(1)} %`, o = {}, hit = {};
  const roads = L.roads, total = roads.reduce((a, r) => a + r.length, 0);
  const each = fn => { for (const r of roads) for (let i = 0; i < r.n; i++) fn(r, i); };

  // ---- lanes ----
  check('network length 4 to 5 km', between(total, 4000, 5000), `${total.toFixed(0)} m`);
  let wMin = 9, wMax = 0, kMax = 0, kAt = '', gMax = 0, gAt = '', sMax = 0, sAt = '';
  each((r, i) => {
    wMin = Math.min(wMin, r.width[i]); wMax = Math.max(wMax, r.width[i]);
    const k = Math.abs(r.curvature[i]); if (k > kMax) { kMax = k; kAt = `${r.id} s=${r.s[i].toFixed(0)}`; }
    if (i) {
      const g = Math.abs(r.y[i] - r.y[i - 1]) / r.step; if (g > gMax) { gMax = g; gAt = `${r.id} s=${r.s[i].toFixed(0)}`; }
      const h = Math.abs(L.heightAt(r.x[i], r.z[i]) - L.heightAt(r.x[i - 1], r.z[i - 1])) / r.step; if (h > sMax) { sMax = h; sAt = `${r.id} s=${r.s[i].toFixed(0)}`; }
    }
  });
  check('lane width 4.5 to 7 m', wMin >= 4.49 && wMax <= 7.01, `${wMin.toFixed(2)} to ${wMax.toFixed(2)} m`);
  check('smallest radius at least 12 m', 1 / kMax >= 12, `${(1 / kMax).toFixed(1)} m at ${kAt}`);
  check('grade of the profile below 14 %', gMax < 0.14, `${pct(gMax)} at ${gAt}`);
  check('grade of the ground on the lane below 16 %', sMax < 0.16, `${pct(sMax)} at ${sAt}`);
  let step = 0, stepAt = '';
  for (const r of roads) for (let s = 0.25, a = L.heightAt(r.x[0], r.z[0]); s < r.length - 1; s += 0.25) {
    const i = Math.floor(s / r.step), f = s / r.step - i, h = L.heightAt(r.x[i] + (r.x[i + 1] - r.x[i]) * f, r.z[i] + (r.z[i + 1] - r.z[i]) * f);
    if (Math.abs(h - a) > step) { step = Math.abs(h - a); stepAt = `${r.id} s=${s.toFixed(0)}`; }
    a = h;
  }
  check('no step in the surface along the lanes', step < 0.06, `${(step * 100).toFixed(1)} cm per 25 cm at ${stepAt}`);
  // The same on every route, across the nodes, on five tracks over the full width: kinks along and steps across, per half metre.
  let bend = 0, bendAt = '', across = 0, acrossAt = '', wide = 0, wideAt = '';
  for (const { line: l, name } of L.routes) for (let i = 0; i < l.n; i++) {
    const j = (i + 1) % l.n, k = (i + 2) % l.n, at = `${name} ${l.x[i].toFixed(0)},${l.z[i].toFixed(0)}`, dw = Math.abs(l.width[j] - l.width[i]);
    if (dw > wide) { wide = dw; wideAt = at; }
    let last = null;
    for (let q = -2; q <= 2; q++) {
      const p = (a, b, t) => { const e = q * 0.225 * l.width[a]; return L.heightAt(l.x[a] + (l.x[b] - l.x[a]) * t + l.tz[a] * e, l.z[a] + (l.z[b] - l.z[a]) * t - l.tx[a] * e); };
      const h0 = p(i, j, 0), h1 = p(i, j, 0.5), h2 = p(j, k, 0), d = Math.abs(h0 + h2 - 2 * h1), side = last === null ? 0 : Math.abs(h0 - last) / (0.225 * l.width[i]) * 0.5;
      if (d > bend) { bend = d; bendAt = at; }
      if (side > across) { across = side; acrossAt = at; }
      last = h0;
    }
  }
  check('no kink in the surface of a route, nodes included', bend < 0.06, `${(bend * 100).toFixed(1)} cm per 50 cm at ${bendAt}`);
  check('no step across a lane', across < 0.1, `${(across * 100).toFixed(1)} cm per 50 cm at ${acrossAt}`);
  check('lane width changes gently, nodes included', wide < 0.15, `${(wide * 100).toFixed(0)} cm per m at ${wideAt}`);

  let overlap = 0, tight = 1e9, tightAt = '';
  for (const a of roads) for (let i = 0; i < a.n; i += 2) {
    const endA = { [a.from]: a.s[i], [a.to]: a.length - a.s[i] };
    for (const b of roads) {
      if (b.index < a.index) continue;
      for (let j = 0; j < b.n; j += 2) {
        const same = a === b;
        if (same && Math.abs(a.s[i] - b.s[j]) < 70) continue;
        const gap = Math.hypot(a.x[i] - b.x[j], a.z[i] - b.z[j]) - (a.width[i] + b.width[j]) / 2;
        if (gap > 30) { j += Math.floor((gap - 28) / 2) * 1; continue; }
        const endB = { [b.from]: b.s[j], [b.to]: b.length - b.s[j] };
        const joined = !same && [a.from, a.to].some(n => (b.from === n || b.to === n) && endA[n] < 62 && endB[n] < 62);
        if (joined) continue;
        if (gap < tight) { tight = gap; tightAt = `${a.id}/${b.id} at ${a.x[i].toFixed(0)},${a.z[i].toFixed(0)}`; }
        if (gap < 6) overlap++;
      }
    }
  }
  check('no lane overlaps another outside of junctions', overlap === 0, `smallest gap ${tight.toFixed(1)} m, ${tightAt}`);
  let wild = 0, relief = [1e9, -1e9];
  for (let z = -440; z <= 440; z += 8) for (let x = -440; x <= 440; x += 8) {
    const h = L.terrainAt(x, z); relief[0] = Math.min(relief[0], h); relief[1] = Math.max(relief[1], h);
    const n = L.nearestRoad(x, z, o); let d2 = 1e9;
    if ((x + z) % 48 === 0) { each((r, i) => { const d = (r.x[i] - x) ** 2 + (r.z[i] - z) ** 2; if (d < d2) d2 = d; }); if (Math.abs(Math.sqrt(d2) - n.dist) > 0.6) wild++; }
  }
  check('nearestRoad equals brute force', wild === 0, `${wild} differences`);
  check('relief about 70 m', between(relief[1] - relief[0], 62, 90), `${relief[0].toFixed(1)} to ${relief[1].toFixed(1)} m`);

  // ---- routes ----
  check('three routes with the agreed names', L.routes.map(r => r.name).join() === 'Waldrunde,Schreinpfad,Bergkamm', L.routes.map(r => r.name).join());
  for (const r of L.routes) {
    const l = r.line; let kink = 0, gap = 0, solid = 0, hitAt = '';
    for (let i = 0; i < l.n; i++) {
      const j = (i + 1) % l.n; kink = Math.max(kink, Math.acos(Math.min(1, l.tx[i] * l.tx[j] + l.tz[i] * l.tz[j]))); gap = Math.max(gap, Math.hypot(l.x[i] - l.x[j], l.z[i] - l.z[j]));
      for (const q of [-1, 0, 1]) { const e = q * (l.width[i] / 2 - 1), c = L.collide(l.x[i] + l.tz[i] * e, l.z[i] - l.tx[i] * e, 1.05, hit); if (c) { solid++; hitAt = `${c.type} at ${l.x[i].toFixed(0)},${l.z[i].toFixed(0)}`; } }
    }
    check(`${r.name}: length 1.2 to 2.4 km`, between(r.lengthM, 1200, 2400), `${r.lengthM.toFixed(0)} m`);
    check(`${r.name}: closed loop without kinks`, gap < 1.6 && kink < 0.09, `largest gap ${gap.toFixed(2)} m, largest turn ${(kink * 57.3).toFixed(1)} deg per m`);
    check(`${r.name}: free of obstacles over the full width`, solid === 0, `${solid} contacts ${hitAt}`);
    const v = Array.from(l.speed, s => s * 3.6), slow = v.filter(s => s < 60).length / v.length;
    check(`${r.name}: speed range`, Math.min(...v) > 44 && Math.max(...v) > 125 && slow < 0.13, `${Math.min(...v).toFixed(0)} to ${Math.max(...v).toFixed(0)} km/h, average ${(r.lengthM / r.lapSeconds * 3.6).toFixed(0)}, below 60 on ${pct(slow)}, lap about ${r.lapSeconds.toFixed(1)} s`);
    const cp = r.checkpoints; check(`${r.name}: checkpoints in order`, cp.length >= 8 && cp.every((c, i) => i === 0 || (c.s - cp[i - 1].s > 70 && c.s - cp[i - 1].s < 200)), `${cp.length} gates`);
    // The game hangs a banner on two posts beside every gate, 2.25 m outside the lane edge.
    let posts = 0; for (const g of cp) for (const s of [-1, 1]) { const e = s * (g.width / 2 + 0.75), x = g.x + Math.cos(g.heading) * e, z = g.z - Math.sin(g.heading) * e; if (L.collide(x, z, 0.3, hit) || L.nearestRoad(x, z, o).edge < 1.2) posts++; }
    check(`${r.name}: room for the banners of every gate`, posts === 0, `${posts} posts blocked`);
    // Sight: eye of the driver to the lane surface ahead, over the ground and past every dense bush.
    let hill = 0, leaf = 0, trunk = 0;
    for (let i = 0; i < l.n; i += 2) {
      const look = Math.min(60, Math.max(16, l.speed[i] * 1.2)), j = (i + Math.round(look / l.step)) % l.n, y0 = l.y[i] + 1.5, y1 = l.y[j] + 0.7, dx = l.x[j] - l.x[i], dz = l.z[j] - l.z[i];
      let a = 0, b = 0;
      for (let q = 3; q < look - 3; q += 1) { const t = q / look, x = l.x[i] + dx * t, z = l.z[i] + dz * t; if (L.heightAt(x, z) > y0 + (y1 - y0) * t) a = 1; if (near(L.wallGrid, x, z)) b = 1; if (L.collide(x, z, 0.02, hit)?.type === 'tree') trunk++; }
      hill += a; leaf += b;
    }
    check(`${r.name}: sight lines`, hill / (l.n / 2) < 0.08 && leaf / (l.n / 2) < 0.04, `ground hides the lane ahead on ${pct(hill / (l.n / 2))}, bushes on ${pct(leaf / (l.n / 2))}, trunk crossings ${trunk}`);
  }
  // Behind the jump the lane stays straight and clear until the car has settled.
  const K = L.road.kammweg, crest = K.crests[0], land = i => K.s[i] > crest.s - 5 && K.s[i] < crest.s + 75; let turn = 0, room = 9;
  for (let i = 0; i < K.n; i++) if (land(i)) { turn = Math.max(turn, Math.abs(K.curvature[i])); for (const s of [-1, 1]) for (let e = 0; e < room; e += 0.25) { const w = s * (K.width[i] / 2 + e); if (L.collide(K.x[i] + K.tz[i] * w, K.z[i] - K.tx[i] * w, 0.1, hit)) { room = e; break; } } }
  check('jump: straight landing with room beside it', turn < 1 / 300 && room >= 4, `radius ${(1 / turn).toFixed(0)} m, ${room.toFixed(1)} m free on both sides`);
  // ---- zones and water ----
  const share = new Array(ZONES.length).fill(0), z = {};
  each((r, i) => { share[L.zoneAt(r.x[i], r.z[i], z).id] += r.step; });
  check('lanes visit every zone', share.every(s => s > 25), ZONES.map((n, i) => `${n} ${share[i].toFixed(0)} m`).join(', '));
  const c = L.creek; let up = 0, dry = 0, wetBank = 0;
  for (let i = 1; i < c.n; i++) if (c.y[i] > c.y[i - 1] + 1e-4) up++;
  for (let i = 4; i < c.n - 4; i += 2) { if (Math.max(Math.abs(c.x[i]), Math.abs(c.z[i])) > 505) continue; if (L.terrainAt(c.x[i], c.z[i]) > c.y[i] - 0.05) dry++; for (const s of [-1, 1]) { const e = s * (c.width[i] / 2 + 2.2); const x = c.x[i] + c.tz[i] * e, w = c.z[i] - c.tx[i] * e; if (L.terrainAt(x, w) < c.y[i] - 0.03 && L.nearestRoad(x, w, o).edge > 1.5) wetBank++; } }
  check('creek runs downhill and stays in its bed', up === 0 && dry === 0 && wetBank === 0, `uphill ${up}, dry ${dry}, low banks ${wetBank}`);
  const b = L.road.bachweg, f = b.fordIndex, n = nearestOn(c, b.x[f], b.z[f]), depth = c.y[n] - L.heightAt(b.x[f], b.z[f]);
  check('ford is shallow', between(depth, 0.06, 0.24), `${(depth * 100).toFixed(0)} cm`);
  check('bridge clears the water', L.bridge.y - L.bridge.water > 2.5 && Math.abs(L.heightAt(L.bridge.x, L.bridge.z) - L.bridge.y) < 0.02, `${(L.bridge.y - L.bridge.water).toFixed(1)} m above the water`);

  // ---- plants ----
  const T = L.trees, count = {}; let onLane = 1e9;
  for (let i = 0; i < T.count; i++) { const s = T.names[T.species[i]]; count[s] = (count[s] || 0) + 1; const e = L.nearestRoad(T.x[i], T.z[i], o).edge - T.specs[s].trunk * T.scale[i]; if (e < onLane) onLane = e; }
  check('14k to 20k trees', between(T.count, 14000, 20000), `${T.count}: ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  check('no trunk on a lane', onLane >= 0.55, `closest bark ${onLane.toFixed(2)} m from a lane edge`);
  const small = { shrubs: 0.3, ferns: 0.3, grass: 0.05, rocks: 0.2, logs: 0.8, stumps: 0.8, branches: -0.5 };
  for (const k in small) { let m = 1e9; const l = L[k]; for (let i = 0; i < l.count; i++) m = Math.min(m, L.nearestRoad(l.x[i], l.z[i], o).edge); check(`${k} keep off the lanes`, m >= small[k], `${l.count}, closest ${m.toFixed(2)} m`); }
  // No two trunks inside each other, and one collider for everything solid the game draws.
  const grid = new Map(), cell = (x, z) => Math.floor(x / 2) * 4096 + Math.floor(z / 2), trunkOf = i => L.trees.specs[T.names[T.species[i]]].trunk * T.scale[i]; let inside = 0, ghosts = 0, culm = 0;
  for (let i = 0; i < T.count; i++) {
    const name = T.names[T.species[i]];
    if (name === 'bamboo' && culm++ % 3) continue; // three entries make one clump, the first is its centre
    if (name !== 'sapling' && Math.max(Math.abs(T.x[i]), Math.abs(T.z[i])) < L.border - 1 && L.collide(T.x[i], T.z[i], 0.01, hit)?.type !== (name === 'bamboo' ? 'bamboo' : 'tree')) ghosts++;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(cell(T.x[i] + a * 2, T.z[i] + b * 2)) || []) if (Math.hypot(T.x[i] - T.x[j], T.z[i] - T.z[j]) < trunkOf(i) + trunkOf(j) + 0.1) inside++;
    const c0 = cell(T.x[i], T.z[i]); if (!grid.has(c0)) grid.set(c0, []); grid.get(c0).push(i);
  }
  for (const k of ['logs', 'stumps']) for (let i = 0; i < L[k].count; i++) if (!L.collide(L[k].x[i], L[k].z[i], 0.01, hit)) ghosts++;
  for (const l of L.lanterns) if (!L.collide(l.x, l.z, 0.01, hit)) ghosts++;
  check('no trunks inside each other', inside === 0, `${inside} pairs`);
  check('everything solid has a collider', ghosts === 0, `${ghosts} missing`);
  let rows = 0, spots = 0, roof = 0, lit = 0; const M = L.masks;
  const trunks = new Map(); for (let i = 0; i < T.count; i++) { if (T.species[i] === 5) continue; const e = L.nearestRoad(T.x[i], T.z[i], o); if (e.edge > 0.9 && e.edge < 5) { const key = `${o.road.index},${o.side},${Math.floor(o.s / 10)}`; trunks.set(key, 1); } }
  each((r, i) => {
    const zone = L.zoneAt(r.x[i], r.z[i], z).name;
    if (i % 10 === 0 && !['clearing', 'ridge'].includes(zone)) for (const s of [-1, 1]) { spots++; if (trunks.has(`${r.index},${s},${Math.floor(r.s[i] / 10)}`)) rows++; }
    const g = M.extra[(Math.floor(r.z[i] + 512) * M.extraSize + Math.floor(r.x[i] + 512)) * 4 + 1]; lit++; if (g > 90) roof++;
  });
  check('trunks 1 to 5 m beside the forest lanes', rows / spots > 0.6, `on ${pct(rows / spots)} of all 10 m sections and sides`);
  check('canopy closes over the lane in places', between(roof / lit, 0.18, 0.7), `on ${pct(roof / lit)} of the lane length`);

  // ---- props, lanterns, physics ----
  const types = new Set(L.props.map(p => p.type));
  check('all prop types exist', ['signShelter', 'signpost', 'torii', 'lantern', 'shrine', 'bridge', 'fence', 'jizo', 'milestone', 'bench', 'stairs', 'guardrail', 'mailbox', 'teahouse'].every(t => types.has(t)), [...types].join(', '));
  const bad = L.props.filter(p => !['bridge', 'torii'].includes(p.type) && L.nearestRoad(p.x, p.z, o).edge < 0.3); check('props stand beside the lanes', bad.length === 0, bad.map(p => p.type).join() || 'ok');
  const air = L.props.filter(p => !['bridge', 'torii', 'fence', 'guardrail'].includes(p.type) && Math.abs(p.y - L.terrainAt(p.x, p.z)) > 0.06); check('props stand on the ground', air.length === 0, air.map(p => p.type).join() || 'ok');
  const lost = [];
  for (const l of L.lanterns) {
    const p = L.nearestRoad(l.x, l.z, {}), r = p.road, i = p.index, d = Math.hypot(l.x - r.x[i], l.z - r.z[i]); let steep = 0, block = null;
    for (let q = 0; q <= d - 2; q += 0.5) { const x = r.x[i] + (l.x - r.x[i]) * q / d, w = r.z[i] + (l.z - r.z[i]) * q / d; block = block || L.collide(x, w, 1.0, hit)?.type; if (q > 0) steep = Math.max(steep, Math.abs(L.heightAt(x, w) - L.heightAt(x - (l.x - r.x[i]) / d, w - (l.z - r.z[i]) / d))); }
    if (block || steep > 0.62 || p.edge < 0.8) lost.push(`${l.name} (${block || ''} slope ${steep.toFixed(2)} edge ${p.edge.toFixed(1)})`);
  }
  check('12 lanterns, all reachable by car', L.lanterns.length === 12 && lost.length === 0, lost.join('; ') || L.lanterns.map(l => l.distance.toFixed(0)).join(', ') + ' m from the lane');
  const wall = border(L); check('the border is closed by slopes', wall.reached === 0, `${wall.reached} border cells reachable below a slope of 0.7, ${(wall.area / 1e4).toFixed(0)} ha to drive in`);
  const t0 = L.collide(T.x[100], T.z[100] + 0.5, 1), edge = L.collide(480, 0, 1), len = t0 && Math.hypot(t0.nx, t0.nz);
  check('collide returns unit normals and knows the border', t0 && Math.abs(len - 1) < 1e-6 && edge.type === 'border' && edge.nx === -1, `${t0?.type} ${t0?.depth.toFixed(2)}, ${edge?.type}`);
  let nErr = 0; const nv = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 400; i++) { const x = (i * 37.7) % 800 - 400, w = (i * 91.3) % 800 - 400, e = 0.01; L.normalAt(x, w, nv); const dx = (L.heightAt(x + e, w) - L.heightAt(x - e, w)) / (2 * e); nErr = Math.max(nErr, Math.abs(-nv.x / nv.y - dx)); }
  check('normals match the surface', nErr < 0.02, nErr.toExponential(1));
  const kinds = {}; each((r, i) => { const t = L.surfaceAt(r.x[i], r.z[i], o).type; kinds[t] = (kinds[t] || 0) + 1; });
  check('surface below the lanes', kinds.dirt > 4000 && kinds.asphalt > 120 && kinds.wood > 15 && kinds.water > 3 && !kinds.litter && !kinds.grass, JSON.stringify(kinds));
  let off = 0; each((r, i) => { const k = (Math.floor((r.z[i] + 512) / M.cell) * M.size + Math.floor((r.x[i] + 512) / M.cell)) * 4; if (decodeEdge(M.roadmap[k + 3]) > -1.8) off++; });
  check('signed distance is negative on every lane', off === 0, `${off} wrong samples`);
  return out;
}

/** Flood fill on the 1 m grid from the lanes over everything a car can climb and that is free of colliders. */
function border(L, slope = 0.7) {
  const N = 1024, seen = new Uint8Array(N * N), stack = [], n = {}, hit = {}; let reached = 0, area = 0;
  for (const r of L.roads) for (let i = 0; i < r.n; i += 3) stack.push(Math.round(r.z[i] + 512) * N + Math.round(r.x[i] + 512));
  while (stack.length) {
    const k = stack.pop(); if (seen[k]) continue;
    const x = k % N - 512, z = Math.floor(k / N) - 512, c = L.collide(x, z, 0.95, hit); seen[k] = 1;
    if (c?.type === 'border') { reached++; continue; }
    if (c) continue;
    const y = L.normalAt(x, z, n).y; if (Math.sqrt(1 - y * y) / y > slope) continue;
    area++; stack.push(k + 1, k - 1, k + N, k - N);
  }
  return { reached, area };
}

const nearestOn = (l, x, z) => { let b = 0, d2 = 1e9; for (let i = 0; i < l.n; i++) { const d = (l.x[i] - x) ** 2 + (l.z[i] - z) ** 2; if (d < d2) { d2 = d; b = i; } } return b; };
const near = (grid, x, z) => (grid.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) || []).some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r);

/** Tall bushes in a small hash, only needed for the sight test. */
export function prepare(L) {
  const g = new Map(), s = L.shrubs;
  for (let i = 0; i < s.count; i++) if (s.kind[i] === 1) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const k = `${Math.floor(s.x[i] / 4) + a},${Math.floor(s.z[i] / 4) + b}`; if (!g.has(k)) g.set(k, []); g.get(k).push([s.x[i], s.z[i], 1.1 * s.scale[i]]); }
  L.wallGrid = g;
  return L;
}

/** Fingerprint for the determinism test. */
export function fingerprint(L) {
  let h = 2166136261;
  for (const a of [L.height, L.trees.x, L.trees.scale, L.ferns.x, L.grass.z, L.masks.roadmap, L.masks.groundmap]) { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < u.length; i += 7) h = Math.imul(h ^ u[i], 16777619); }
  return (h >>> 0).toString(16);
}
