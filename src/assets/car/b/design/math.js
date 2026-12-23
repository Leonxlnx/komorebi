// Small vector and spline helpers. Vectors are plain [x, y, z] arrays.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
// Quintic step: C2 at both ends, so sculpting with it never leaves a kink in the reflections.
export const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };

// Natural (or periodic) C2 cubic spline through knots x[] with values y[]. Linear beyond the ends.
export function spline(x, y, periodic = false) {
  const n = x.length, m = new Float64Array(n);
  if (n > 2 && !periodic) {
    const c = new Float64Array(n), d = new Float64Array(n); // tridiagonal system, solved in one sweep
    for (let i = 1; i < n - 1; i++) { const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i], w = 2 * (h0 + h1) - h0 * c[i - 1]; c[i] = h1 / w; d[i] = (6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0) - h0 * d[i - 1]) / w; }
    for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
  } else if (n > 2) {
    // Dense solve is fine for the handful of knots of a closed curve.
    const N = n - 1, A = [], b = [];
    for (let i = 0; i < N; i++) {
      const r = new Float64Array(N), p = (i + N - 1) % N, q = (i + 1) % N, h0 = i ? x[i] - x[i - 1] : x[n - 1] - x[n - 2], h1 = x[i + 1] - x[i], s0 = (i ? y[i] - y[i - 1] : y[n - 1] - y[n - 2]) / h0, s1 = (y[i + 1] - y[i]) / h1;
      r[p] += h0; r[i] += 2 * (h0 + h1); r[q] += h1; A.push(r); b.push(6 * (s1 - s0));
    }
    for (let c = 0; c < N; c++) {
      let p = c; for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];[b[c], b[p]] = [b[p], b[c]];
      for (let r = c + 1; r < N; r++) { const f = A[r][c] / A[c][c]; if (f) { for (let k = c; k < N; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
    }
    for (let r = N - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < N; k++) s -= A[r][k] * m[k]; m[r] = s / A[r][r]; }
    m[n - 1] = m[0];
  }
  return t => {
    let i = 0, j = n - 2; while (i < j) { const k = (i + j + 1) >> 1; if (t > x[k]) i = k; else j = k - 1; }
    const h = x[i + 1] - x[i], a = (x[i + 1] - t) / h, c = (t - x[i]) / h;
    if (a > 1) return y[0] + (t - x[0]) * ((y[1] - y[0]) / h - h * (2 * m[0] + m[1]) / 6);
    if (c > 1) return y[n - 1] + (t - x[n - 1]) * ((y[n - 1] - y[n - 2]) / h + h * (m[n - 2] + 2 * m[n - 1]) / 6);
    return a * y[i] + c * y[i + 1] + ((a * a * a - a) * m[i] + (c * c * c - c) * m[i + 1]) * h * h / 6;
  };
}
// Spline from pairs [[x, y], ...] in any x order.
export const curve1 = pairs => { const p = [...pairs].sort((a, b) => a[0] - b[0]); return spline(p.map(q => q[0]), p.map(q => q[1])); };

// Vector spline through points, parameter 0..1 proportional to chord length. Any number of components.
export function curveN(pts, closed = false, dims = 3) {
  const P = closed ? [...pts, pts[0]] : pts, t = [0];
  for (let i = 1; i < P.length; i++) t.push(t[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], dims > 2 ? P[i][2] - P[i - 1][2] : 0));
  const L = t[t.length - 1], k = t.map(v => v / L), f = []; for (let c = 0; c < P[0].length; c++) f.push(spline(k, P.map(p => p[c]), closed));
  const g = s => f.map(q => q(s)); g.total = L; g.knots = k; return g;
}
