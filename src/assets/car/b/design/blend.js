// Soft edges between two surfaces. The blend is a strip with position, tangent and curvature taken from both sides, so reflections run across it
// without a break. Its width may change along the edge: millimetres where the edge is crisp, a hand's width where a corner is round.
import { mul, mad, dot, norm, sub, len, spline } from './math.js';
import { Surface } from './surface.js';

// Splines through samples taken at even steps of t in 0..1. The samples are mirrored at t = 0, because every edge starts on the centre line of the car.
// list[i] is an array of numbers, odd tells which of them change sign on the other side.
export function evenSpline(list, odd) {
  const n = list.length - 1, m = 8, x = []; for (let i = -m; i <= n; i++) x.push(i / n);
  const f = list[0].map((_, k) => spline(x, x.map((_, i) => { const j = i - m; return j < 0 ? list[-j][k] * (odd[k] ? -1 : 1) : list[j][k]; })));
  return t => f.map(g => g(t));
}
const X = [true, false, false];

// left(t, r), right(t, r): points at distance r from the edge on either surface. width(t) = [left, right] distance at which the strip starts and ends.
export function blend(left, right, width, n = 220, flip = false) {
  const side = (f, t, r) => { const h = Math.max(r * .12, 6e-4), a = f(t, r + h), p = f(t, r), b = f(t, r - h); return [p, mul(sub(b, a), .5 / h), mul(mad(mad(a, p, -2), b, 1), 1 / h / h)]; };
  const data = []; for (let i = 0; i <= n; i++) {
    const t = i / n, [l, r] = width(t), A = side(left, t, l), B = side(right, t, r), db = mul(B[1], -1), c = Math.min(1, Math.max(-1, dot(norm(A[1]), norm(db)))), phi = Math.acos(c);
    const chord = len(sub(B[0], A[0])), L = chord * (phi > .02 ? phi / (2 * Math.sin(phi / 2)) : 1); // length of the arc that fits
    data.push([...A[0], ...mul(A[1], L), ...mul(A[2], L * L), ...B[0], ...mul(db, L), ...mul(B[2], L * L)]);
  }
  const D = evenSpline(data, [...X, ...X, ...X, ...X, ...X, ...X]);
  const S = new Surface((t, w) => {
    const d = D(t), a = w * w * w, b = a * w, c = b * w, H = [1 - 10 * a + 15 * b - 6 * c, w - 6 * a + 8 * b - 3 * c, .5 * w * w - 1.5 * a + 1.5 * b - .5 * c, 10 * a - 15 * b + 6 * c, -4 * a + 7 * b - 3 * c, .5 * a - b + .5 * c], p = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let h = 0; h < 6; h++) p[k] += H[h] * d[h * 3 + k]; return p;
  }, flip); S.range = [0, 1, 0, 1]; S.eps = 1e-3; return S;
}
// A wall that hangs below an edge P(t) with outward direction O(t). reach(t, h) = how far it stands out at depth h.
export function wall(P, O, reach, top, bottom, flip = false) {
  const at = (t, h) => { const p = P(t), o = O(t), e = reach(t, h); return [p[0] + o[0] * e, p[1] - h, p[2] + o[2] * e]; };
  const S = new Surface((t, v) => { const a = top(t); return at(t, a + (P(t)[1] - bottom - a) * v); }, flip); S.range = [0, 1, 0, 1]; S.at = at; return S;
}
export const outward = (P, back) => t => { const e = 2e-3, a = P(t - e), b = P(t + e), l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [-(b[2] - a[2]) / l * back, 0, (b[0] - a[0]) / l * back]; };
