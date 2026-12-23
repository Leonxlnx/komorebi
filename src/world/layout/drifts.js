// Flowers and tall grass in drifts: red spider lilies (higanbana) where people have been, pampas grass (susuki) where the sky is open.
// Both belong to the tall grasses of the plant set. The game picks variant seed % TALL.count, so the seed of an instance decides what grows there.
import { rng } from '../../core/rng.js';
import { beside } from './props.js';

/** Order of the tall variants in world.js: two seeding grasses, three meadow patches, then the ones of this file. */
export const TALL = { count: 8, plain: 5, lily: [5, 6], susuki: 7 };
/** Seed of a plain tall grass: any variant but the ones above. */
export const plainSeed = s => { const q = s - (s % TALL.count); return q + (s % TALL.plain); };

// [road, x, z on the wanted side, metres beyond the lane edge, length and depth of the drift in m, stems]. Without a road x, z is the middle.
const LILIES = [
  ['bachweg', -376, 126, 1.7, 6.5, 1.5, 46], ['bachweg', -376, 146, 2.4, 3.6, 1.6, 26], ['bachweg', -376, 175, 1.2, 4.5, 1.1, 34], ['bachweg', -374, 193, 2.3, 7.5, 1.9, 58],
  ['bachweg', -212, 206, 1.7, 5.5, 1.5, 42], ['bachweg', -184, 240, 1.4, 4, 1.2, 28],
  ['schreinweg', 334, 107, 2.5, 5, 1.6, 44], ['schreinweg', 319, 102, 2.1, 3, 1.3, 24], ['schreinweg', 303, 119, 2.8, 6.5, 1.8, 56], ['schreinweg', 284, 115, 2.2, 4.5, 1.4, 36], ['schreinweg', 274, 130, 2.6, 3.4, 1.7, 26],
  [null, -342, 206, 0, 5.5, 2.2, 54], [null, -364, 204, 0, 3.6, 1.8, 28], [null, -339, 221, 0, 3.2, 2, 24],
];
const STEMS = 4; // mean number of stems of one modelled clump

/** site: { roads, zones, island, maple, stones, edge(x, z), blocked(x, z, pad), hidesBend(x, z) }. put(variant, x, z, scale) plants one instance. */
export function plantDrifts(site, seed, put) {
  const r = rng(seed + 5200), { roads, zones } = site, Z = zones.id;
  const nearest = (q, x, z) => { let b = 0, bd = Infinity; for (let i = 0; i < q.n; i++) { const d = (q.x[i] - x) ** 2 + (q.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  /** A few loose knots instead of one even cloud: every knot has its own size, single flowers stand apart. */
  const drift = (x, z, dx, dz, length, depth, count, gap, room, plant) => {
    const knots = Array.from({ length: Math.max(2, Math.round(length / 1.7)) }, () => [(r() - 0.5) * length, (r() - 0.5) * depth, r.range(0.25, 0.7)]), done = [];
    for (let k = 0, tries = 0; k < count && tries < count * 40; tries++) {
      const q = knots[Math.floor(r() ** 1.5 * knots.length)], far = r() < 0.12 ? 2.6 : 1, a = q[0] + r.gauss() * q[2] * far, b = q[1] + r.gauss() * q[2] * 0.7 * far, px = x + dx * a - dz * b, pz = z + dz * a + dx * b;
      if (site.edge(px, pz) < room || site.blocked(px, pz, 0.12) || done.some(d => (d[0] - px) ** 2 + (d[1] - pz) ** 2 < gap * gap)) continue;
      done.push([px, pz]); plant(px, pz); k++;
    }
    return done.length;
  };
  const lily = (x, z) => put(TALL.lily[r() < 0.5 ? 0 : 1], x, z, r.range(0.84, 1.16));
  let lilies = 0, susuki = 0;
  for (const [id, x, z, off, length, depth, stems] of LILIES) {
    const q = id && roads.byId[id]; let p = { x, z }, dx = Math.cos(x), dz = Math.sin(x);
    if (q) { const i = nearest(q, x, z), side = (x - q.x[i]) * q.tz[i] - (z - q.z[i]) * q.tx[i] >= 0 ? 1 : -1; p = beside(q, i, side, off); dx = q.tx[i]; dz = q.tz[i]; }
    lilies += drift(p.x, p.z, dx, dz, length, depth, Math.round(stems / STEMS), 0.24, 0.4, lily);
  }
  // Hero junction: a handful in the grass on the western rim of the island, clear of the stones and the roots of the old maple.
  const { island: I, maple: M, stones: S } = site;
  for (let k = 0, n = 0; k < 200 && n < 5; k++) { const x = I.x - I.r * 0.62 + r.gauss() * 0.7, z = I.z + 1.1 + r.gauss() * 0.55; if (site.edge(x, z) < 0.6 || Math.hypot(x - M.x, z - M.z) < 2 || S.some(s => Math.hypot(x - s.x, z - s.z) < 1)) continue; lily(x, z); n++; lilies++; }

  // Pampas grass: along the ridge lane where the sky is open, and in the clearing away from the lane.
  const grass = (x, z) => { if (!site.hidesBend(x, z)) { put(TALL.susuki, x, z, r.range(0.8, 1.18)); susuki++; } };
  const K = roads.byId.kammweg;
  for (let s = 30; s < K.length - 30; s += r.range(16, 58)) {
    const i = Math.round(s / K.step), side = r() < 0.5 ? -1 : 1, p = beside(K, i, side, r.range(1.5, 5.5)); if (zones.weight(Z.ridge, p.x, p.z) < 0.35) continue;
    drift(p.x, p.z, K.tx[i], K.tz[i], r.range(2.5, 8), r.range(1.2, 3), r.int(2, 7), 0.75, 1.1, grass);
  }
  for (let k = 0, n = 0; k < 400 && n < 11; k++) {
    const x = r.range(-410, -300), z = r.range(95, 240), a = r() * 6.283; if (zones.weight(Z.clearing, x, z) < 0.6 || site.edge(x, z) < 2.5 || site.edge(x, z) > 34) continue;
    n++; drift(x, z, Math.cos(a), Math.sin(a), r.range(2.5, 7), r.range(1.5, 3.5), r.int(3, 9), 0.8, 1.6, grass);
  }
  return { lilies, susuki };
}
