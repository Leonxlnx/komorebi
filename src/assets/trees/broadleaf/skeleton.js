// Grows the branch skeleton of one tree.
//   1. stems: a random walk with a pull upwards, more than one stem for maples and shrubs, old trees fork into leaders, roots run out over the soil
//   2. pads: flat clouds of foliage spread over the crown envelope with gaps between them
//   3. limbs: every pad is reached by a curved limb that leaves the best placed older branch (so limbs fork from limbs)
//   4. sprays: space colonisation inside each pad, gives the fine twigs that carry the leaves
//   5. thickness: pipe model, solved so that the trunk gets the wanted radius
import { rng, clamp, lerp } from '../../../core/rng.js';
import { add, sub, mul, mad, dot, len, dist, norm, mix, reject, randDir, UP } from './vec.js';

const TAU = 6.2831853;

export function growSkeleton(sp, seed) {
  const r = rng(seed), nodes = [];
  const push = (p, parent, extra) => { nodes.push({ p, parent, pad: -1, leaf: false, keep: false, trunk: false, r: 0, flex: 0, ...extra }); return nodes.length - 1; };

  const { tops, roots } = growStems(sp, r, push, nodes), pads = placePads(sp, r, tops, nodes);
  const axis = nodes.filter(n => n.trunk);
  pads.forEach(p => { p.reach = Math.min(...axis.map(n => dist(n.p, p.c))); });
  pads.sort((a, b) => a.reach - b.reach);
  pads.forEach((pad, i) => growLimb(sp, r, push, nodes, pad, i));
  const area = pads.reduce((s, p) => s + p.R * p.R, 0);
  pads.forEach((pad, i) => growSpray(sp, r, push, nodes, pad, i, Math.max(6, Math.round((sp.cards * 1.05 * pad.R * pad.R) / area))));
  for (let k = 0; k < sp.deadLimbs; k++) growDeadLimb(sp, r, push, nodes);

  solveThickness(sp, nodes);
  return { nodes, pads, roots };
}

/** Random walk of one stem or leader up to the height `top`. -> { at: last node, d: direction } */
function walk(sp, r, push, nodes, at, d, top, collar = []) {
  let p = nodes[at].p, w = [0, 0, 0], k = 0; const stem = nodes[at].stem;
  while (p[1] < top) {
    const step = k < collar.length ? collar[k] : 0.32;
    if (k >= 3 || !collar.length) { w = mad(mul(w, 0.82), randDir(r), 0.42); d = norm(mad(mad(d, w, sp.wander), UP, sp.stemUp)); }
    p = mad(p, d, step); at = push(p, at, { trunk: true, stem, keep: k < collar.length }); k++;
  }
  return { at, d };
}

/** Stems from the ground; a stem with `forkAt` parts into two or three leaders there. -> { tops: end points, roots: per stem [{ a: angle, amp }] } */
function growStems(sp, r, push, nodes) {
  const phase = r() * TAU, tops = [], roots = [];
  for (let s = 0; s < sp.stems; s++) {
    const a = phase + (s / sp.stems) * TAU + r.range(-0.5, 0.5), out = [Math.cos(a), 0, Math.sin(a)];
    const off = sp.stems > 1 ? sp.stemGap * r.range(0.6, 1.2) : 0, top = sp.height * sp.leader * (s ? r.range(0.72, 0.95) : 1);
    const base = push(mad([0, -0.6, 0], out, off), -1, { trunk: true, keep: true, stem: s }), dir = norm(mad(UP, out, sp.stemLean * r.range(0.6, 1.3)));
    const forkY = sp.forkAt ? top * r.range(...sp.forkAt) : top, low = walk(sp, r, push, nodes, base, dir, forkY, COLLAR); // dense rings at the root collar, wide steps above
    if (!sp.forkAt) tops.push(nodes[low.at].p);
    else { const n = r() < sp.threeWay ? 3 : 2, turn = r() * TAU; for (let k = 0; k < n; k++) { const b = turn + (k / n) * TAU + r.range(-0.45, 0.45), lean = sp.forkLean * (k ? r.range(0.8, 1.35) : r.range(0.4, 0.8)); tops.push(nodes[walk(sp, r, push, nodes, low.at, norm(mad(low.d, [Math.cos(b), 0, Math.sin(b)], lean)), top * (k ? r.range(0.76, 0.96) : 1)).at].p); } }
    roots.push(growRoots(sp, r, push, nodes, base, a));
  }
  return { tops, roots };
}
const COLLAR = [0.52, 0.12, 0.12, 0.15, 0.22, 0.28];

/** Surface roots: leave the collar on their own way, run out over the soil and dive. Their thickness is not part of the pipe model. */
function growRoots(sp, r, push, nodes, base, away) {
  const out = [], n = sp.roots, R = sp.trunkRadius; let foot = base; while (nodes[foot + 1]?.p[1] < R * 0.55) foot++;
  const free = sp.stems > 1 ? 3.6 : TAU; // stems of a clump root away from each other
  for (let k = 0; k < n; k++) {
    let a = away + ((k + 0.5) / n - 0.5) * free + r.range(-0.3, 0.3); const amp = r.range(0.45, 1), reach = sp.rootReach * lerp(0.6, 1.1, amp) * r.range(0.8, 1.2), c = nodes[foot].p, r0 = R * lerp(0.3, 0.46, amp), steps = Math.max(4, Math.ceil(reach / 0.13)); out.push({ a, amp });
    let at = foot, p = c; for (let i = 1; i <= steps; i++) {
      const t = i / steps, d = R * 0.55 + (reach - R * 0.55) * t, rad = r0 * Math.pow(1 - t * 0.86, 0.8); if (i > 2) a += r.range(-0.13, 0.13);
      const y = lerp(r0 * 0.95, -rad * 1.5 - 0.03, Math.pow(t, 0.5)) + r.range(-0.12, 0.12) * rad; // the back of the root stays above the soil at first, then sinks
      p = i < 3 ? [c[0] + Math.cos(a) * d, y, c[2] + Math.sin(a) * d] : mad([p[0], y, p[2]], [Math.cos(a), 0, Math.sin(a)], (reach - R * 0.55) / steps); at = push(p, at, { root: true, stem: nodes[base].stem, r: rad });
    }
  }
  return out;
}

/** Pads sit near the surface of the crown envelope. Best candidate sampling with stretched vertical distance keeps layers and gaps. Every stem ends in a pad.
 *  The envelope follows the trunk and has a few big bulges and dents, so no crown is a clean dome. */
function placePads(sp, r, tops, nodes) {
  const pads = tops.map(p => ({ c: mad(p, UP, 0.15), R: sp.padRadius[0] * 1.15, t: 1 })), y0 = sp.height * sp.crownBase, y1 = sp.height * 0.97, Rmax = sp.crownRadius;
  const lop = r() * TAU, trunk = nodes.filter(n => n.trunk), bumps = Array.from({ length: 6 }, (_, k) => ({ a: lop + k * 2.4 + r.range(-0.4, 0.4), t: r.range(0.12, 0.85), k: (k % 2 ? -0.55 : 1) * sp.bulge * r.range(0.6, 1.2) }));
  const axis = y => { let x = 0, z = 0, w = 0; for (const n of trunk) { const k = Math.exp(-((n.p[1] - y) ** 2) * 1.5) + 1e-9; x += n.p[0] * k; z += n.p[2] * k; w += k; } return [x / w, z / w]; };
  const reach = (a, t) => { let k = 1 + sp.lopsided * Math.cos(a - lop); for (const b of bumps) { const da = Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a)); k += b.k * Math.exp(-(da * da) / 0.5 - ((t - b.t) ** 2) / 0.035); } return sp.envelope(t) * Rmax * Math.max(0.35, k); };
  for (let i = pads.length; i < sp.pads; i++) {
    let best = null, bestScore = -1;
    for (let k = 0; k < 14; k++) {
      const t = clamp((i + r()) / sp.pads), a = r() * TAU, e = reach(a, t);
      const far = r() < sp.reachOut ? r.range(1.06, 1.2) : 1, R = r.range(...sp.padRadius) * lerp(1, 0.72, t) * (far > 1 ? 0.7 : 1), inner = r() < sp.innerPads ? Math.sqrt(r()) * 0.6 : 1 - 0.28 * r() * r(), y = lerp(y0, y1, t) - R * sp.padFlat;
      const rad = Math.max(0, e * (far > 1 ? far : inner) - R * 0.45), [ax, az] = axis(y), c = [ax + Math.cos(a) * rad, y, az + Math.sin(a) * rad];
      let near = 1e9; for (const q of pads) near = Math.min(near, Math.hypot(q.c[0] - c[0], (q.c[1] - c[1]) * sp.layering, q.c[2] - c[2]) - (q.R + R) * 0.5);
      const score = near === 1e9 ? 1 : near; if (score > bestScore || !best) { bestScore = score; best = { c, R, t }; }
    }
    pads.push(best);
  }
  for (const p of pads) { const [ax, az] = axis(p.c[1]); p.tint = r(); p.out = norm([p.c[0] - ax + r.range(-0.2, 0.2), 0, p.c[2] - az + r.range(-0.2, 0.2)]); }
  return pads;
}

/** Smooth path from the cheapest older branch to the pad. Cheap means: short and rising with the slope the species likes. */
function growLimb(sp, r, push, nodes, pad, id) {
  let from = -1, best = 1e9;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]; if (n.p[1] < sp.height * sp.firstFork || n.leaf || n.root) continue;
    const d = sub(pad.c, n.p), l = len(d), h = Math.hypot(d[0], d[2]);
    const pref = norm([d[0], h * sp.slope, d[2]]), c = l * (1 + sp.slopeCare * (1 - dot(d, pref) / (l || 1)));
    if (c < best) { best = c; from = i; }
  }
  const n0 = nodes[from], L = dist(n0.p, pad.c), along = n0.parent >= 0 ? norm(sub(n0.p, nodes[n0.parent].p)) : UP, to = norm(sub(pad.c, n0.p));
  // limbs leave the trunk sideways, otherwise they creep along it before they part
  const h = Math.hypot(to[0], to[2]), start = n0.trunk && h > 0.25 ? [to[0] / h, clamp(to[1] * 0.8, -0.1, 0.8) + sp.rise, to[2] / h] : mad(mix(along, to, 0.62), UP, sp.rise);
  const m0 = mul(norm(start), L * (n0.trunk ? 0.15 + 0.4 * h : 0.6)), /* a short handle, otherwise the limb leaves the trunk in a hook */ m1 = mul(norm(mad(add(mul(pad.out, 0.6), to), UP, sp.arrive)), L * 0.8);
  const steps = Math.max(1, Math.ceil(L / 0.3)); let at = from, w = [0, 0, 0]; const bend = mul(randDir(r), L * sp.limbBend);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, t2 = t * t, t3 = t2 * t; w = mad(mul(w, 0.6), randDir(r), sp.limbWiggle);
    let p = add(add(mul(n0.p, 2 * t3 - 3 * t2 + 1), mul(m0, t3 - 2 * t2 + t)), add(mul(pad.c, -2 * t3 + 3 * t2), mul(m1, t3 - t2)));
    p = add(mad(p, bend, Math.sin(Math.PI * t) * Math.sin(Math.PI * t * 1.7)), mul(w, Math.sin(Math.PI * t)));
    at = push(p, at, { pad: id });
    if (t > 0.3 && t < 0.92 && r() < sp.sideShoots) growShoot(sp, r, push, nodes, at, norm(sub(p, n0.p)), id);
  }
}

/** Short leafy twig on the bare part of a limb. */
function growShoot(sp, r, push, nodes, at, along, id) {
  let d = norm(mad(mad(along, reject(randDir(r), along), 1.3), UP, 0.35)), p = nodes[at].p; const n = r.int(2, 4);
  for (let k = 0; k < n; k++) { d = norm(mad(d, randDir(r), 0.3)); p = mad(p, d, sp.twigStep * r.range(0.7, 1.05)); at = push(p, at, { pad: id, leaf: true }); }
}

/** Space colonisation inside one pad. */
function growSpray(sp, r, push, nodes, pad, id, count) {
  // a pad is a handful of smaller tufts at slightly different heights, so its outline is ragged and it has holes
  const tufts = Array.from({ length: sp.tufts }, (_, k) => { const a = (k + r()) / sp.tufts * TAU, q = k ? r.range(0.35, 0.78) : 0.1; return { x: Math.cos(a) * q, y: r.range(-1, 1) * sp.padFlat * 0.6 - sp.umbrella * q * q, z: Math.sin(a) * q, R: r.range(0.3, 0.5) }; });
  const A = []; for (let k = 0; k < count; k++) {
    const t = r.pick(tufts), a = r() * TAU, q = Math.pow(r(), 0.6) * t.R, y = t.y + (r() * 2 - 1) * sp.padFlat * t.R * 1.4 - sp.umbrella * q * q;
    A.push({ p: [pad.c[0] + (t.x + Math.cos(a) * q) * pad.R, pad.c[1] + y * pad.R, pad.c[2] + (t.z + Math.sin(a) * q) * pad.R], n: -1, d: 1e9 });
  }
  if (r() < sp.whips) for (let k = 0; k < 6; k++) { const q = 0.75 + k * 0.17; A.push({ p: mad(add(mad(pad.c, pad.out, pad.R * q), mul(randDir(r), 0.05)), UP, -pad.R * 0.22 * q * q), n: -1, d: 1e9 }); } // a long spray leaves the pad and hangs over
  let fresh = nodes.map((n, i) => i).filter(i => nodes[i].pad === id && dist(nodes[i].p, pad.c) < pad.R * 1.2), alive = A; const D = sp.twigStep, kill = D * 1.05;
  for (let it = 0; it < 60 && alive.length && fresh.length; it++) {
    for (const i of fresh) { const [x, y, z] = nodes[i].p; for (const a of alive) { const q = a.p, u = q[0] - x, v = q[1] - y, w = q[2] - z, d = u * u + v * v + w * w; if (d < a.d * a.d) { a.d = Math.sqrt(d); a.n = i; } } }
    alive = alive.filter(a => a.d > kill); const pull = new Map();
    for (const a of alive) { const s = pull.get(a.n) || [0, 0, 0]; pull.set(a.n, add(s, norm(sub(a.p, nodes[a.n].p)))); }
    fresh = [];
    for (const [i, s] of pull) {
      const n = nodes[i], pd = n.parent >= 0 ? norm(sub(n.p, nodes[n.parent].p)) : UP;
      const d = norm(add(mad(norm(s), pd, 0.45), mul(randDir(r), 0.28))); fresh.push(push(mad(n.p, d, D * r.range(0.8, 1.15)), i, { pad: id, leaf: true }));
    }
    if (nodes.length > 9000) break;
  }
}

/** Bare broken branch below the crown. */
function growDeadLimb(sp, r, push, nodes) {
  const c = nodes.map((n, i) => i).filter(i => nodes[i].trunk && nodes[i].p[1] > sp.height * 0.12 && nodes[i].p[1] < sp.height * Math.max(sp.crownBase, 0.3)); if (!c.length) return;
  const from = r.pick(c), a = r() * TAU; let d = norm([Math.cos(a), r.range(-0.1, 0.5), Math.sin(a)]), at = from, p = nodes[from].p; const n = r.int(3, 7);
  for (let k = 0; k < n; k++) { d = norm(mad(mad(d, randDir(r), 0.28), UP, -0.05)); p = mad(p, d, r.range(0.14, 0.26)); at = push(p, at, { dead: true }); if (k > 1 && r() < 0.4) push(mad(p, norm(mad(d, randDir(r), 0.8)), 0.22), at, { dead: true }); }
}

function solveThickness(sp, nodes) {
  const n = nodes.length, seg = nodes.map((q, i) => (q.parent < 0 ? 0 : dist(q.p, nodes[q.parent].p))), stems = nodes.map((q, i) => i).filter(i => nodes[i].parent < 0);
  const run = e => {
    const acc = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      const q = nodes[i]; if (q.root) continue; q.r = (acc[i] > 0 ? Math.pow(acc[i], 1 / e) : sp.tipRadius * (q.dead ? 2.2 : 1)) + seg[i] * (q.trunk ? sp.trunkTaper : sp.taper);
      if (q.parent >= 0) acc[q.parent] += Math.pow(q.r, e);
    }
    return Math.max(...stems.map(i => nodes[i].r));
  };
  let lo = 1.15, hi = 5; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (run(m) > sp.trunkRadius) lo = m; else hi = m; } run(hi);
  // how far a point can swing: grows along thin wood
  for (let i = 0; i < n; i++) { const q = nodes[i]; if (q.parent >= 0 && !q.root) q.flex = clamp(nodes[q.parent].flex + seg[i] * clamp(0.022 / q.r, 0, 1) * 0.32); q.dir = q.parent < 0 ? UP : norm(sub(q.p, nodes[q.parent].p)); }
}

/** Splits the skeleton into chains: the thickest child continues, the others start new chains in the parent node. */
export function chainsOf(nodes) {
  const kids = nodes.map(() => []); nodes.forEach((n, i) => { if (n.parent >= 0) kids[n.parent].push(i); });
  const out = [], stack = nodes.map((n, i) => i).filter(i => nodes[i].parent < 0).map(i => [i, -1]);
  while (stack.length) {
    const [start, from] = stack.pop(), c = { from, ids: [] }; let i = start;
    while (i >= 0) { c.ids.push(i); const k = kids[i]; if (!k.length) break; const own = k.filter(j => !nodes[j].root || nodes[i].root); let m = own[0]; for (const j of own) if (nodes[j].r > nodes[m].r || (nodes[j].trunk && !nodes[m].trunk && nodes[j].r > nodes[m].r * 0.7)) m = j; for (const j of k) if (j !== m) stack.push([j, i]); i = m ?? -1; }
    out.push(c);
  }
  return out;
}
