// Places twig cards along the sprays and merges them into bigger branch cards for the far LODs.
// Cards are cut to the outline of their leaves: near ones are shallow domes with 6 corners, far ones warped polygons with 5.
import * as THREE from 'three';
import { clamp, smoothstep } from '../../../core/rng.js';
import { add, sub, mul, mad, dot, cross, dist, norm, mix, reject, randDir, UP } from './vec.js';

/** One card per twig node. p = twig base, t = twig direction, n = side that faces the light, right = cross(t, n). */
export function placeCards(sp, skel, r) {
  const twigs = skel.nodes.filter(n => n.leaf), cards = [], per = sp.cards / Math.max(1, twigs.length); let owed = 0;
  for (const q of twigs) {
    owed += per; const pad = skel.pads[q.pad], rel = sub(q.p, pad.c), rim = norm([rel[0], rel[1] * 1.5 + pad.R * 0.12, rel[2]]), side = norm([q.p[0] + pad.out[0], 0, q.p[2] + pad.out[2]]);
    for (; owed >= 1; owed--) {
      const n = norm(add(add(mul(UP, sp.faceUp), mul(rim, sp.faceRim)), add(mul(side, sp.faceOut), mul(randDir(r), sp.faceRandom))));
      let t = norm(add(add(q.dir, mul(rim, 0.3)), add([0, -sp.droop, 0], mul(randDir(r), 0.8)))); t = reject(t, n);
      const size = sp.cardSize * sp.cardScale * r.range(0.7, 1.22);
      cards.push(card(mad(q.p, t, -0.1 * size), t, n, size, { layer: r.int(0, 63), tint: clamp(pad.tint * 0.55 + r() * 0.45), flex: q.flex, phase: r(), pad: q.pad, dome: r.range(0.1, 0.22), curl: r.range(0.02, 0.16), warp: r.range(-0.08, 0.08) }));
    }
  }
  return cards;
}
/** Leaves deep inside a crown get no light and are never seen, but every one of them costs pixels. Drops the `share` that lies deepest. */
export function hollow(cards, light, r, share) {
  const depth = cards.map(c => light.sample(centre(c)).ao * (0.75 + 0.5 * r())), limit = [...depth].sort((a, b) => a - b)[Math.floor(cards.length * share)];
  return cards.filter((c, i) => depth[i] >= limit);
}
const card = (p, t, n, size, rest) => ({ p, t, n, right: cross(t, n), size, ...rest });
const centre = c => mad(c.p, c.t, c.size * 0.5);

/** Poisson disc picking on a hash grid. near(i, fn) visits the picked points around point i. */
function pickSpaced(mid, order, R) {
  const cells = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512), at = p => [Math.floor(p[0] / R), Math.floor(p[1] / R), Math.floor(p[2] / R)], picked = [];
  const near = (i, fn) => { const [x, y, z] = at(mid[i]); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = cells.get(key(x + a, y + b, z + c)); if (l) for (const j of l) if (fn(j)) return true; } return false; };
  for (const i of order) if (!near(i, j => dist(mid[i], mid[picked[j]]) < R)) { const k = key(...at(mid[i])); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(picked.length); picked.push(i); }
  return { picked, near };
}

/** Greedy clustering into about `count` bigger cards. gain < 1 because the cards of a group overlap and cover less than the sum of their areas.
 *  limit: biggest card, otherwise the leaves on it would look too large. */
export function mergeCards(cards, count, r, gain, limit) {
  const mid = cards.map(centre), order = cards.map((c, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const guess = Math.sqrt(cards.reduce((s, c) => s + c.size * c.size, 0) / count);
  let lo = guess * 0.05, hi = guess * 0.95, set; for (let k = 0; k < 7; k++) { const R = (lo + hi) / 2; set = pickSpaced(mid, order, R); if (set.picked.length > count) lo = R; else hi = R; }
  const seeds = set.picked, groups = seeds.map(() => []); // every card has a seed closer than R, so the neighbour cells are enough
  for (let i = 0; i < cards.length; i++) { let b = 0, bd = 1e9; set.near(i, s => { const d = dist(mid[i], mid[seeds[s]]) * (cards[i].pad === cards[seeds[s]].pad ? 1 : 1.35); if (d < bd) { bd = d; b = s; } return false; }); groups[b].push(i); }
  const top = Math.max(...cards.map(c => c.p[1]));
  return groups.map((g, s) => {
    let m = [0, 0, 0], n = [0, 0, 0], t = [0, 0, 0], area = 0, tint = 0, flex = 0;
    for (const i of g) { const c = cards[i], a = c.size * c.size; m = mad(m, mid[i], a); n = mad(n, c.n, a); t = mad(t, c.t, a); area += a; tint += c.tint * a; flex += c.flex * a; }
    const seed = cards[seeds[s]]; n = norm(mad(n, seed.n, area * 0.25)); m = mul(m, 1 / area); t = mad(t, seed.t, area * 0.35); const size = Math.min(limit, Math.sqrt(area * gain));
    if (m[1] + size * 0.45 > top) n = norm(mad(n, UP, 0.35));
    t = reject([t[0], Math.min(t[1], area * 0.3), t[2]], n);
    m[1] = Math.min(m[1], top - size * 0.45 * (Math.abs(t[1]) + Math.abs(cross(t, n)[1]))); // big cards sink into the crown top: standing out they are spikes, laid flat they vanish at eye level
    return card(mad(m, t, -size * 0.5), t, n, size, { layer: r.int(0, 63), tint: tint / area, flex: flex / area, phase: seed.phase, pad: seed.pad, dome: r.range(0.12, 0.24), curl: r.range(0.04, 0.16), warp: r.range(-0.1, 0.1) });
  });
}

/** How much each card sees of the light above it: the ones that lie under others in the same pad go dark, which separates the layers. */
export function stackShade(cards) {
  const cell = 0.6, grid = new Map(), mid = cards.map(centre), id = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512), at = p => p.map(v => Math.floor(v / cell));
  mid.forEach((p, i) => { const k = id(...at(p)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  return mid.map((p, i) => {
    const [x, y, z] = at(p), up = norm(mad(cards[i].n, UP, 0.8)); let occ = 0;
    for (let a = -1; a <= 1; a++) for (let b = 0; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of grid.get(id(x + a, y + b, z + c)) || []) {
      if (j === i) continue; const d = sub(mid[j], p), h = dot(d, up); if (h < 0.02 || h > 0.5) continue;
      const reach = (cards[i].size + cards[j].size) * 0.4; occ += Math.max(0, 1 - Math.sqrt(Math.max(0, dot(d, d) - h * h)) / reach) * Math.min(1, h / 0.1);
    }
    return 0.6 + 0.4 * Math.exp(-occ * 0.55);
  });
}

/** Geometry of all cards. tex: baked cards { extents, outlines }, corners: sides of the trimmed card, dome: raised middle, otherwise a flat fan.
 *  attributes: position, normal (soft shading normal), uv, color (tint, ao, flex, phase), tangent (card right, w = texture layer). */
export function cardGeometry(cards, light, layers, tex, { bent = 0.55, dome = true, corners = 6 } = {}) {
  const per = corners + (dome ? 1 : 0), tris = dome ? corners : corners - 2, n = cards.length * per, shade = stackShade(cards), open = cards.map(c => light.sample(mad(centre(c), c.n, 0.12)).ao), rank = [...open].sort((a, b) => a - b), sunny = [0.78, 0.96].map(k => rank[Math.floor(k * (rank.length - 1))]);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 4), T = new Float32Array(n * 4), I = new (n > 65535 ? Uint32Array : Uint16Array)(cards.length * tris * 3); let v = 0, e = 0;
  cards.forEach((c, i) => {
    const layer = layers[c.layer % layers.length], size = c.size * tex.extents[layer], rim = tex.outlines[layer][corners], points = dome ? [...rim, rim.reduce((s, q) => [s[0] + q[0] / corners, s[1] + q[1] / corners], [0, 0])] : rim;
    points.forEach(([x, y], k) => {
      const z = k === corners ? c.dome : -0.02 - c.curl * y * y + c.warp * 2 * x * (y - 0.35), p = mad(mad(mad(c.p, c.right, x * size), c.t, y * size), c.n, z * size), l = light.sample(mad(p, c.n, 0.12)), s = norm(mix(c.n, l.bent, bent)), tint = 0.22 * c.tint + 0.8 * smoothstep(sunny[0], sunny[1] + 1e-3, l.ao); // light leaves grow where the sun is: on the outer and upper skin of the crown. Per corner, otherwise a whole card stands out as one patch of colour
      P.set(p, v * 3); N.set(s, v * 3); U.set([x + 0.5, y], v * 2); C.set([tint, crease(l.ao) * shade[i], c.flex, c.phase], v * 4); T.set([...c.right, layer], v * 4); v++;
    });
    const b = v - per; for (let k = 0; k < tris; k++) { I[e++] = b + (dome ? corners : 0); I[e++] = b + (dome ? k : k + 1); I[e++] = b + (dome ? (k + 1) % corners : k + 2); }
  });
  return geometry({ position: [P, 3], normal: [N, 3], uv: [U, 2], color: [C, 4], tangent: [T, 4] }, I);
}

/** More contrast between the outer skin and the depth between the pads. The floor keeps about a fifth of the light: the engine darkens the inside of the forest as well. */
const crease = ao => 0.2 + 0.8 * smoothstep(0.2, 0.74, ao);

export function geometry(attrs, index) {
  const g = new THREE.BufferGeometry(); for (const k in attrs) g.setAttribute(k, new THREE.BufferAttribute(attrs[k][0], attrs[k][1])); g.setIndex(new THREE.BufferAttribute(index, 1)); return g;
}
/** Joins two geometries with the same attributes. */
export function join(a, b) {
  const attrs = {}, na = a.attributes.position.count, nb = b.attributes.position.count;
  for (const k in a.attributes) { const A = a.attributes[k], B = b.attributes[k], o = new Float32Array((na + nb) * A.itemSize); o.set(A.array); o.set(B.array, na * A.itemSize); attrs[k] = [o, A.itemSize]; }
  const I = na + nb > 65535 ? Uint32Array : Uint16Array, idx = new I(a.index.count + b.index.count); idx.set(a.index.array); for (let i = 0; i < b.index.count; i++) idx[a.index.count + i] = b.index.array[i] + na;
  return geometry(attrs, idx);
}
