// Curves and fair surfaces. Everything here is C2, because the paint is a mirror and shows every break in curvature.

export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const mix = (a, b, t) => a + (b - a) * t;
/** Quintic step, C2 at both ends. */
export const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Smooth maximum with a cubic blend of width k (C2). */
export const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * h * k / 6; };
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Natural cubic spline through keys [x, y0, y1, ...]. Returns x => number (one column) or array. Linear beyond the ends. */
export function cubic(keys) {
  if (keys[0][0] > keys[keys.length - 1][0]) keys = [...keys].reverse();
  const n = keys.length, dim = keys[0].length - 1, X = keys.map(k => k[0]);
  const M = []; // second derivatives per column
  for (let c = 1; c <= dim; c++) {
    const a = new Float64Array(n), d = new Float64Array(n), m = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) {
      const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], w = i > 1 ? h0 : 0, den = 2 * (h0 + h1) - w * a[i - 1];
      a[i] = h1 / den;
      d[i] = (6 * ((keys[i + 1][c] - keys[i][c]) / h1 - (keys[i][c] - keys[i - 1][c]) / h0) - w * d[i - 1]) / den;
    }
    for (let i = n - 2; i > 0; i--) m[i] = d[i] - a[i] * m[i + 1];
    M.push(m);
  }
  const at = (x, c) => {
    let i = 0; while (i < n - 2 && x > X[i + 1]) i++;
    const h = X[i + 1] - X[i], m = M[c - 1], y0 = keys[i][c], y1 = keys[i + 1][c];
    if (x < X[0]) return y0 + (x - X[0]) * ((y1 - y0) / h - h * m[1] / 6);
    if (x > X[n - 1]) return y1 + (x - X[n - 1]) * ((y1 - y0) / h + h * m[n - 2] / 6);
    const b = (x - X[i]) / h, a = 1 - b;
    return a * y0 + b * y1 + ((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * h * h / 6;
  };
  return dim === 1 ? x => at(x, 1) : x => { const r = []; for (let c = 1; c <= dim; c++) r.push(at(x, c)); return r; };
}

/** Smooth space curve through points, parametrised 0..1 by chord length. closed repeats the points around the ends. */
export function curve3(pts, closed = false) {
  const P = closed ? [...pts.slice(-3), ...pts, ...pts.slice(0, 4)] : pts, t = [0];
  for (let i = 1; i < P.length; i++) t.push(t[i - 1] + Math.sqrt(Math.hypot(...P[i].map((v, k) => v - P[i - 1][k]))) ** 1.4);
  const f = cubic(P.map((p, i) => [t[i], ...p])), a = closed ? t[3] : 0, b = closed ? t[3 + pts.length] : t[t.length - 1];
  return s => f(a + (b - a) * s);
}

const B = (t, o) => { const s = 1 - t, t2 = t * t, t3 = t2 * t; o[0] = s * s * s / 6; o[1] = (3 * t3 - 6 * t2 + 4) / 6; o[2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6; o[3] = t3 / 6; return o; };

/**
 * Bicubic B-spline sheet over a in [0, a1] (across the car, mirror symmetric at a = 0) and b in [b0, b1] (along).
 * The control net is the fairest one that passes the feature points: least squares on the points plus the integral of the squared
 * third derivatives (minimum variation). Feature curves therefore steer the shape and the rest flows without ripples.
 */
export class Sheet {
  constructor({ a1, na, b0, b1, nb, points, fa = 1e-8, fb = 2e-6, fab = 2e-7, base = 1e-9 }) {
    Object.assign(this, { a1, b0, b1, na, nb, ha: a1 / na, hb: (b1 - b0) / nb, ca: na + 2, cb: nb + 3 });
    const N = this.ca * this.cb, band = 4 * this.ca + 4;
    this.net = new Float64Array(N * 3); this.tmpA = [0, 0, 0, 0]; this.tmpB = [0, 0, 0, 0];
    for (const odd of [true, false]) {
      const K = new Float64Array(N * (band + 1)), R = [new Float64Array(N), new Float64Array(N)];
      const acc = (terms, w, r0, r1) => { // terms: [index, weight] of one residual row
        for (const [i, wi] of terms) { R[0][i] += w * wi * r0; R[1][i] += w * wi * r1; for (const [j, wj] of terms) if (j <= i) K[i * (band + 1) + (i - j)] += w * wi * wj; }
      };
      const at = (ia, ib, w, list) => { let s = 1; if (ia < 0) { ia = -ia; if (odd) s = -1; } if (odd && ia === 0) return; list.push([ib * this.ca + ia, w * s]); };
      for (const p of points) {
        const [ia, ta, ib, tb] = this.cell(p.a, p.b), wa = B(ta, []), wb = B(tb, []), T = [];
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) at(ia + i - 1, ib + j, wa[i] * wb[j], T);
        odd ? acc(T, p.w ?? 1, p.p[0], 0) : acc(T, p.w ?? 1, p.p[1], p.p[2]);
      }
      const D = [[1], [-1, 1], [1, -2, 1], [-1, 3, -3, 1]], A = this.ha * this.hb;
      const energy = (oa, ob, w) => {
        const f = w * A / (this.ha ** (2 * oa) * this.hb ** (2 * ob));
        for (let ib = 0; ib + ob < this.cb; ib++) for (let ia = -1; ia + oa < this.ca; ia++) {
          const T = []; for (let j = 0; j <= ob; j++) for (let i = 0; i <= oa; i++) at(ia + i, ib + j, D[oa][i] * D[ob][j], T);
          acc(T, f, 0, 0);
        }
      };
      energy(3, 0, fa); energy(0, 3, fb); energy(1, 2, fab); energy(2, 1, fab * .3); energy(2, 0, base); energy(0, 2, base * 10);
      if (odd) for (let ib = 0; ib < this.cb; ib++) K[ib * this.ca * (band + 1)] += 1;
      for (let i = 0; i < N; i++) K[i * (band + 1)] += 1e-9;
      solveBand(K, R, N, band);
      for (let i = 0; i < N; i++) if (odd) this.net[i * 3] = R[0][i]; else { this.net[i * 3 + 1] = R[0][i]; this.net[i * 3 + 2] = R[1][i]; }
    }
  }
  cell(a, b) {
    const x = a / this.ha, y = (b - this.b0) / this.hb, i = clamp(Math.floor(x), 0, this.na - 1), j = clamp(Math.floor(y), 0, this.nb - 1);
    return [i, x - i, j, y - j];
  }
  point(a, b) {
    const s = a < 0 ? -1 : 1, [ia, ta, ib, tb] = this.cell(a * s, b), wa = B(ta, this.tmpA), wb = B(tb, this.tmpB), n = this.net;
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const c = ia + i - 1, k = ((ib + j) * this.ca + Math.abs(c)) * 3, w = wa[i] * wb[j];
      x += w * (c < 0 ? -n[k] : n[k]); y += w * n[k + 1]; z += w * n[k + 2];
    }
    return [x * s, y, z];
  }
}

function solveBand(K, R, N, bw) { // in-place banded Cholesky, K[i*(bw+1)+(i-j)] holds the lower triangle
  const W = bw + 1;
  for (let i = 0; i < N; i++) {
    const j0 = Math.max(0, i - bw);
    for (let j = j0; j <= i; j++) {
      let s = K[i * W + i - j]; const k0 = Math.max(j0, j - bw);
      for (let k = k0; k < j; k++) s -= K[i * W + i - k] * K[j * W + j - k];
      K[i * W + i - j] = i === j ? Math.sqrt(Math.max(s, 1e-18)) : s / K[j * W];
    }
  }
  for (const r of R) {
    for (let i = 0; i < N; i++) { let s = r[i]; for (let k = Math.max(0, i - bw); k < i; k++) s -= K[i * W + i - k] * r[k]; r[i] = s / K[i * W]; }
    for (let i = N - 1; i >= 0; i--) { let s = r[i]; for (let k = Math.min(N - 1, i + bw); k > i; k--) s -= K[k * W + k - i] * r[k]; r[i] = s / K[i * W]; }
  }
}
