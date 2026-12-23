// Shape of the rear corner: the wall below the tail edge and the blend that joins it to the deck and the haunches.
// Across the deck the edge is crisp, round the corner it opens into a full radius, at the wheel opening both sides run on as one surface.
import { sub, mul, mad, dot, norm, mix, step, curve1 } from './math.js';
import { Line } from './surface.js';
import { raw, swell } from './skin.js';
import { evenSpline, blend, wall, outward } from './blend.js';

const LOW = .165;
// Rear face under the deck: a crown that looks up into the sky and stands upright where the carbon band sits, tucked in below.
const face = curve1([[0, 0], [.05, .0060], [.10, .0145], [.15, .0205], [.20, .0238], [.25, .0245], [.30, .0225], [.36, .016], [.44, .001], [.54, -.026], [.64, -.068]]);
const slot = h => -.0125 * step(0, .022, h) * step(.085, .034, h); // set back for the light line, runs out towards the corner
const HS = [...Array(19)].map((_, i) => i * .036); // depths at which the flank is sampled

export function rearShape(line) { // line: tail edge drawn on the skin without arch swell, from the centre to the wheel opening
  const n = line.p.length - 1, total = line.length, sg = dot(line.m[0], [0, 0, 1]) > 0 ? 1 : -1, odd = [true, false, false];
  const E = evenSpline(line.p.map((p, i) => [...p, ...mul(line.m[i], sg), ...line.n[i]]), [...odd, ...odd, ...odd]);
  const P = t => E(t).slice(0, 3), O = outward(P, -1), own = t => step(.62, 1.08, t * total); // own: share of the flank's own shape
  // Outward reach of the wall, sampled from the profile above and from the flank, kept as splines in both directions.
  const N = 110, rows = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = P(t), o = O(t), k = own(t); let e = HS.map(face);
    if (k > 0) {
      const at = h => dot(sub(raw.project([p[0], Math.max(p[1] - h, .19), p[2]], o).p, p), o), e0 = at(0), lo = at(p[1] - .19), slope = (lo - at(p[1] - .22)) / .03;
      e = e.map((v, j) => mix(v, (p[1] - HS[j] < .19 ? lo + slope * (.19 - p[1] + HS[j]) : at(HS[j])) - e0, k));
    }
    const d = HS.map((_, j) => second(HS, e, j)); rows.push([...e, ...d]);
  }
  const R = evenSpline(rows, rows[0].map(() => false)), dh = HS[1];
  const reach = (t, h) => { const r = R(t), j = Math.min(Math.max(Math.floor(h / dh), 0), HS.length - 2), c = h / dh - j, a = 1 - c, m = HS.length; return a * r[j] + c * r[j + 1] + ((a * a * a - a) * r[m + j] + (c * c * c - c) * r[m + j + 1]) * dh * dh / 6; };
  const open = t => step(.46, .90, t * total), width = t => [mix(.012, .085, open(t)), mix(.009, .078, open(t))];
  const W = wall(P, O, (t, h) => reach(t, h) + slot(h) * step(.70, .44, t * total), t => width(t)[1], LOW), inset = (t, r) => { const e = E(t); return raw.project(mad(e.slice(0, 3), e.slice(3, 6), r), norm(e.slice(6))); };
  const F = blend((t, r) => inset(t, r).p, W.at, width);
  // The arch swell is put on last, so that the blend never sees the tight lip.
  for (const S of [W, F]) { const fn = S.fn; S.fn = (t, v) => { const q = fn(t, v); q[0] += swell(q); return q; }; }
  if (W.frame(.02, .5).n[2] > 0) W.flip = true; if (F.frame(.02, .5).n[1] < 0) F.flip = true;
  // Where the deck has to be trimmed.
  const trim = new Line([...Array(221)].map((_, i) => { const q = inset(i / 220, width(i / 220)[0]); q.p = [q.p[0] + swell(q.p), q.p[1], q.p[2]]; return q; }));
  // Finished surface at depth h below the edge, wall or blend.
  const skinAt = (t, h) => { const b = width(t)[1]; if (h >= b) return W.frame(t, (h - b) / (P(t)[1] - LOW - b)); let a = 0, c = 1; const y = P(t)[1] - h; for (let k = 0; k < 30; k++) { const m = (a + c) / 2; if (F.fn(t, m)[1] > y) a = m; else c = m; } return F.frame(t, (a + c) / 2); };
  const vAt = (t, y) => { const b = width(t)[1], e = P(t)[1]; return (e - y - b) / (e - LOW - b); }; // wall parameter of a height
  return { P, O, W, F, trim, total, width, skinAt, vAt };
}
const cache = new Map();
function second(x, y, j) { // second derivatives of the natural spline through y
  let m = cache.get(y); if (!m) { const n = x.length, h = x[1] - x[0], c = new Float64Array(n), d = new Float64Array(n); m = new Float64Array(n); for (let i = 1; i < n - 1; i++) { const w = 4 - c[i - 1]; c[i] = 1 / w; d[i] = (6 * (y[i + 1] - 2 * y[i] + y[i - 1]) / h / h - d[i - 1]) / w; } for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1]; cache.clear(); cache.set(y, m); } return m[j];
}
