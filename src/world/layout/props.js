// Everything built by hand of man: signs, gates, shrine, bridge, fences. Positions follow the lanes, facing is local +z.
import { clamp, rng } from '../../core/rng.js';
import { BRIDGE, FENCES, FORD, LANTERNS, OLD_MAPLE, SHRINE, TEAHOUSE, TORII } from './design.js';

const near = (road, x, z) => {
  let best = 0, bd = Infinity;
  for (let i = 0; i < road.n; i++) { const d = (road.x[i] - x) ** 2 + (road.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
};

/** Point beside a lane: sample index, side (+1 left) and metres outside the lane edge. */
export const beside = (r, i, side, off) => {
  const l = side * (r.width[i] / 2 + off);
  return { x: r.x[i] + r.tz[i] * l, z: r.z[i] - r.tx[i] * l };
};
const sideOf = (r, i, x, z) => ((x - r.x[i]) * r.tz[i] - (z - r.z[i]) * r.tx[i] >= 0 ? 1 : -1);
const heading = (r, i) => Math.atan2(r.tx[i], r.tz[i]);

/** The island between the three lanes of the hero junction: the enclosed point farthest from every lane edge. */
function findIsland(roads) {
  const { gabelwest, gabelnord, gabelost } = roads.byId, ring = [], o = {};
  for (let i = 0; i < gabelwest.n; i++) ring.push([gabelwest.x[i], gabelwest.z[i]]);
  for (let i = 0; i < gabelnord.n; i++) ring.push([gabelnord.x[i], gabelnord.z[i]]);
  for (let i = gabelost.n - 1; i > 0; i--) ring.push([gabelost.x[i], gabelost.z[i]]);
  const inside = (x, z) => ring.reduce((c, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !c : c; }, false);
  let best = { r: -1 };
  const scan = (x0, x1, z0, z1, step) => { for (let z = z0; z <= z1; z += step) for (let x = x0; x <= x1; x += step) if (inside(x, z)) { const r = roads.nearestRoad(x, z, o).edge; if (r > best.r) best = { x, z, r }; } };
  scan(-30, 30, -20, 30, 2.5);
  scan(best.x - 2.5, best.x + 2.5, best.z - 2.5, best.z + 2.5, 0.5);
  return best;
}

/** Ground that has to be level before the terrain is finished. y null keeps the height found at the centre. */
export function buildPads(roads) {
  const island = findIsland(roads), r = roads.byId.schreinweg, i = near(r, SHRINE.x + 9, SHRINE.z + 30);
  // The stairway meets the lane at a right angle and climbs a straight ramp to the shrine yard.
  const foot = beside(r, i, sideOf(r, i, SHRINE.x, SHRINE.z), 2.4), l = Math.hypot(SHRINE.x - foot.x, SHRINE.z - foot.z);
  const dir = Math.atan2(SHRINE.x - foot.x, SHRINE.z - foot.z), run = l - SHRINE.r + 1.2;
  const stairs = { x: foot.x, z: foot.z, dir, run };
  // Every lantern gets a narrow track from the lane edge that a car can climb.
  const tracks = LANTERNS.map(([x, z]) => {
    const n = roads.nearestRoad(x, z), q = n.road, j = clamp(n.index, 1, q.n - 2), p = beside(q, n.index, n.side, 0.6);
    return { x0: p.x, z0: p.z, x1: x, z1: z, half: 1.5, soft: 3.2, limit: 0.34, tx: q.tx[j], tz: q.tz[j], grade: (q.y[j + 1] - q.y[j - 1]) / (2 * q.step) };
  });
  return {
    island, stairs,
    ramps: [{ x0: foot.x, z0: foot.z, x1: foot.x + Math.sin(dir) * run, z1: foot.z + Math.cos(dir) * run, half: 1.9, soft: 3 }, ...tracks],
    list: [
      { id: 'island', x: island.x, z: island.z, r: 0.5, soft: island.r + 0.3, lift: 0.2 },
      { id: 'shrine', x: SHRINE.x, z: SHRINE.z, r: SHRINE.r, soft: SHRINE.soft, y: r.y[i] + SHRINE.rise },
      { id: 'teahouse', x: TEAHOUSE.x, z: TEAHOUSE.z, r: TEAHOUSE.r, soft: 5 },
    ],
  };
}

export function buildProps(roads, routes, creek, pads, ground, seed) {
  const list = [], rnd = rng(seed + 900), keep = [];
  const add = (type, x, z, rot, extra = {}) => { const p = { type, x, y: extra.y ?? ground(x, z), z, rot, scale: 1, ...extra }; list.push(p); return p; };
  const clear = (x, z, r, x1 = x, z1 = z) => keep.push([x, z, x1, z1, r]);
  const by = (id, x, z, off, face = 'lane') => {
    const r = roads.byId[id], i = near(r, x, z), side = sideOf(r, i, x, z), p = beside(r, i, side, off), h = heading(r, i);
    return { ...p, r, i, side, h, rot: face === 'lane' ? h - side * Math.PI / 2 : face === 'along' ? h : h + Math.PI };
  };

  // Hero junction: the old maple on the grass island. Way stone and stone figures below it look at the drivers who arrive from the south.
  const isl = pads.island, maple = { x: isl.x + 0.1, z: isl.z - 0.5, ...OLD_MAPLE };
  add('oldMaple', maple.x, maple.z, 0);
  const stones = [add('waystone', isl.x + 1.15, isl.z + 1.5, 0.14)];
  for (const [x, z, scale] of [[-0.35, 1.75, 1.3], [-0.95, 1.5, 1.05], [-1.45, 1.2, 0.88]]) stones.push(add('jizo', isl.x + x, isl.z + z, -0.06 + x * 0.12, { scale }));
  clear(isl.x, isl.z, isl.r + 4.5); // the whole island, only its own grass grows there
  const arms = [['zedernlane', 7, 52, ['Cedar Lane', 'Leaf Fork']], ['ahornweg', -58, 8, ['Maple Lane', 'Old Bridge']], ['hangweg', 60, -18, ['Hill Lane', 'Shrine']]];
  for (const [id, x, z, text] of arms) { const p = by(id, x, z, 1.1, 'back'); add('signpost', p.x, p.z, p.h + Math.PI * (id === 'zedernlane' ? 1 : 0), { text }); }
  for (const [x, z, rot, text] of [[4, 340, Math.PI, ['Ford', 'Bamboo Grove']], [-262, -44, Math.PI / 2, ['Ridge Road', 'Old Bridge']], [270, -82, -Math.PI / 2, ['High Ridge', 'Shrine']]]) {
    // The posts stand in the tip of each fork, on the first spot that is clear of both lanes.
    const dx = Math.sin(rot + Math.PI), dz = Math.cos(rot + Math.PI);
    let q = 0;
    while (q < 60 && roads.nearestRoad(x + dx * q, z + dz * q).edge < 1.6) q += 0.5;
    add('signpost', x + dx * q, z + dz * q, rot, { text });
  }

  // Row of red gates: the lane runs through them. The first gate is the tallest.
  const sr = roads.byId.schreinweg, t0 = near(sr, ...TORII.from), t1 = near(sr, ...TORII.to), gates = Math.floor((t1 - t0) * sr.step / TORII.spacing) + 1;
  for (let g = 0; g < gates; g++) {
    const i = Math.min(sr.n - 1, Math.round(t0 + g * TORII.spacing / sr.step)), first = g === 0 || g === gates - 1;
    add('torii', sr.x[i], sr.z[i], heading(sr, i), { y: sr.y[i], w: sr.width[i] + (first ? 2.2 : 1.5), h: first ? 5.4 : 4.5, order: g });
  }

  // Shrine hill with its stairway.
  const foot = pads.stairs, { dir, run } = foot, sy = ground(SHRINE.x, SHRINE.z), fy = ground(foot.x, foot.z);
  const stairs = add('stairs', foot.x, foot.z, dir, { y: fy, w: 2.8, length: run, rise: sy - fy, steps: Math.round((sy - fy) / 0.17) });
  add('shrine', SHRINE.x + Math.sin(dir) * 3.2, SHRINE.z + Math.cos(dir) * 3.2, dir + Math.PI, { y: sy, w: 5.2, d: 4.4, h: 5.6 });
  clear(SHRINE.x, SHRINE.z, SHRINE.r - 0.5); clear(foot.x, foot.z, 3.2, SHRINE.x, SHRINE.z);
  for (const f of [0, 1]) for (const s of [-1, 1]) {
    const x = foot.x + Math.sin(dir) * (f ? run + 1 : -0.6) + Math.cos(dir) * s * 2.3, z = foot.z + Math.cos(dir) * (f ? run + 1 : -0.6) - Math.sin(dir) * s * 2.3;
    add('lantern', x, z, dir + Math.PI, { scale: f ? 0.95 : 1.1, lit: true });
  }
  for (const g of [1, 4, 7, 10]) { // stone lanterns between the gates, alternating sides
    const i = Math.min(sr.n - 1, Math.round(t0 + (g + 0.5) * TORII.spacing / sr.step)), side = g % 2 ? 1 : -1, p = beside(sr, i, side, 1.5);
    if (Math.hypot(p.x - foot.x, p.z - foot.z) > 5) add('lantern', p.x, p.z, heading(sr, i) - side * Math.PI / 2, { scale: 0.9, lit: g % 3 === 1 });
  }

  // Bridge, its deck follows the lane profile.
  const br = roads.byId.bachweg, b = br.bridgeIndex;
  const bridge = add('bridge', br.x[b], br.z[b], heading(br, b), { y: br.y[b], w: br.width[b], length: BRIDGE.length, water: creek.y[near(creek, br.x[b], br.z[b])] });
  clear(br.x[b], br.z[b], 6);

  // Tea house at the edge of the meadow with bench and mailbox.
  const th = TEAHOUSE, look = Math.atan2(20, -60);
  add('teahouse', th.x, th.z, look, { w: 7.2, d: 5.4, h: 4.1 });
  clear(th.x, th.z, 7.5);
  { const p = by('bachweg', -368, 236, 1.2); add('mailbox', p.x, p.z, p.rot); const c = by('bachweg', -362, 240, 1.4); add('lantern', c.x, c.z, c.rot, { lit: true }); }
  add('bench', -346.5, 204, look); add('bench', -372, 176, 1.75);
  { const p = by('bachweg', -372, 231, 1.5); add('signShelter', p.x, p.z, p.rot, { h: 2.15 }); } // roofed map of the forest

  // Viewpoint on the ridge.
  for (const [x, z] of [[92, -352], [80, -353]]) { const p = by('kammweg', x, z, 4.2); add('bench', p.x, p.z, p.rot + Math.PI); clear(p.x, p.z, 4); }
  { const p = by('kammweg', 60, -360, 1.3); add('mailbox', p.x, p.z, p.rot); }
  { const p = by('kammweg', 110, -350, 1.6); add('signpost', p.x, p.z, p.h, { text: ['Lookout', 'Ridge Road'] }); }
  { const p = by('zedernlane', 24, 128, 2.6); add('bench', p.x, p.z, p.rot); clear(p.x, p.z, 1.5); }

  // Small stone figures in rows of three to six where the lane bends.
  for (const [id, x, z, count, off] of [['bachweg', -236, 340, 6, 1.7], ['kammweg', -366, -170, 3, 1.6], ['schreinweg', 196, 196, 5, 1.6], ['hangweg', 140, -72, 3, 1.5]]) {
    const r = roads.byId[id], c = near(r, x, z), side = sideOf(r, c, x, z);
    for (let k = 0; k < count; k++) { const i = clamp(c + k * 1 - (count >> 1), 0, r.n - 1), p = beside(r, i, side, off); add('jizo', p.x, p.z, heading(r, i) - side * Math.PI / 2 + (rnd() - 0.5) * 0.2, { scale: 0.85 + rnd() * 0.35 }); }
  }

  // Milestones count the distance along every long lane.
  for (const r of roads.list) for (let m = 1; m * 250 < r.length - 60 && r.length > 150; m++) {
    const i = Math.round(m * 250 / r.step), side = m % 2 ? -1 : 1, p = beside(r, i, side, 0.9);
    if (r.surface[i] === 2 || r.surface[i] === 3) continue;
    add('milestone', p.x, p.z, heading(r, i) - side * Math.PI / 2, { number: m });
  }

  // Fences and guard rails in pieces of about 3 m, local z runs along the piece, pitch follows the ground.
  for (const [id, x0, z0, x1, z1, off, type] of FENCES) {
    const r = roads.byId[id], a = near(r, x0, z0), c = near(r, x1, z1), side = sideOf(r, a, x0, z0), from = Math.min(a, c), to = Math.max(a, c);
    const pieces = Math.max(1, Math.round((to - from) * r.step / 3.1));
    for (let k = 0; k < pieces; k++) {
      const p = beside(r, Math.round(from + (to - from) * k / pieces), side, off), q = beside(r, Math.round(from + (to - from) * (k + 1) / pieces), side, off);
      const l = Math.hypot(q.x - p.x, q.z - p.z), y0 = ground(p.x, p.z), y1 = ground(q.x, q.z);
      add(type, (p.x + q.x) / 2, (p.z + q.z) / 2, Math.atan2(q.x - p.x, q.z - p.z), { y: (y0 + y1) / 2, length: l, pitch: Math.atan2(y1 - y0, l), ends: (k === 0 ? 1 : 0) | (k === pieces - 1 ? 2 : 0), side });
    }
  }
  {
    // Two marker posts on each bank show the way through the ford.
    const f = br.fordIndex, half = Math.round(FORD.length / 2 / br.step) + 2;
    for (const o of [-half, half]) for (const side of [-1, 1]) { const p = beside(br, f + o, side, 0.7); add('signpost', p.x, p.z, heading(br, f), { text: ['Ford'], scale: 0.6, small: true }); }
  }

  // Nothing may grow into the things that stand here, nor where the game puts its two banners at a checkpoint.
  for (const p of list) {
    if (p.type === 'fence' || p.type === 'guardrail') { const c = Math.sin(p.rot) * p.length / 2, s = Math.cos(p.rot) * p.length / 2; clear(p.x - c, p.z - s, 0.2, p.x + c, p.z + s); }
    else if (p.type === 'torii') for (const s of [-1, 1]) clear(p.x + Math.cos(p.rot) * s * p.w / 2, p.z - Math.sin(p.rot) * s * p.w / 2, 0.4);
    else if (p.type !== 'bridge') clear(p.x, p.z, 0.4);
  }
  for (const r of routes) for (const c of r.checkpoints) for (const s of [-1, 1]) { const d = s * (c.width / 2 + 1); clear(c.x + Math.cos(c.heading) * d, c.z - Math.sin(c.heading) * d, 0.8); }

  const lanterns = LANTERNS.map(([x, z, name, hint], id) => {
    // A free corridor from the lane keeps every lantern reachable by car.
    const n = roads.nearestRoad(x, z), r = n.road;
    clear(x, z, 2.6, r.x[n.index], r.z[n.index]);
    return { id, x, y: ground(x, z), z, name, hint, road: r.id, distance: n.edge };
  });
  return { list, keep, bridge, stairs, lanterns, island: isl, maple, stones };
}

/** Solid parts of all props. */
export function addPropColliders(props, col) {
  const across = (p, d) => [p.x + Math.cos(p.rot) * d, p.z - Math.sin(p.rot) * d];
  const along = (p, d) => [p.x + Math.sin(p.rot) * d, p.z + Math.cos(p.rot) * d];
  for (const l of props.lanterns) col.circle('stone', l.x, l.z, 0.36);
  for (const p of props.list) {
    if (p.type === 'signShelter') col.circle('post', p.x, p.z, 0.12);
    else if (p.type === 'oldMaple') col.circle('tree', p.x, p.z, 0.8);
    else if (p.type === 'waystone') col.box('stone', p.x, p.z, 0.28, 0.16, p.rot);
    else if (p.type === 'signpost') col.circle('post', p.x, p.z, p.small ? 0.06 : 0.09);
    else if (p.type === 'torii') for (const s of [-1, 1]) col.circle('post', ...across(p, s * p.w / 2), 0.19);
    else if (p.type === 'lantern') col.circle('stone', p.x, p.z, 0.36 * p.scale);
    else if (p.type === 'jizo') col.circle('stone', p.x, p.z, 0.2 * p.scale);
    else if (p.type === 'milestone') col.circle('stone', p.x, p.z, 0.16);
    else if (p.type === 'mailbox') col.circle('post', p.x, p.z, 0.22);
    else if (p.type === 'bench') col.box('fence', p.x, p.z, 0.85, 0.25, p.rot);
    else if (p.type === 'shrine' || p.type === 'teahouse') col.box('building', p.x, p.z, p.w / 2, p.d / 2, p.rot);
    else if (p.type === 'fence' || p.type === 'guardrail') col.capsule(p.type === 'fence' ? 'fence' : 'rail', ...along(p, -p.length / 2), ...along(p, p.length / 2), 0.09);
    else if (p.type === 'bridge') for (const s of [-1, 1]) {
      const [ax, az] = across(p, s * (p.w / 2 + 0.2)), dx = Math.sin(p.rot) * p.length / 2, dz = Math.cos(p.rot) * p.length / 2;
      col.capsule('rail', ax - dx, az - dz, ax + dx, az + dz, 0.08);
    }
  }
}
