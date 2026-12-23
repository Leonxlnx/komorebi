// Small implicit-modelling toolbox. Distances in metres; negative = inside the solid.
// Every blend used on painted surfaces is at least C2, because mirror paint shows curvature breaks as kinks.
export const { abs, min, max, sqrt, sin, cos, exp, hypot, PI } = Math;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
// Quintic step, C2 at both ends.
export const step5 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
// Soft max(x, 0), C-infinity.
export const ramp = (x, e) => 0.5 * (x + sqrt(x * x + e * e));

// Blend without any end point, so highlights run through it without a visible start. For the large body radii. The tails die off fast,
// so a big radius leaves the neighbouring surfaces where they were drawn.
export const smaxE = (a, b, k) => { const s = 0.7213 * k, d = (a - b) / s; return d > 30 ? a : d < -30 ? b : b + s * Math.log1p(exp(d)); };
// Cubic blend with compact support: exact outside the fillet. For cut edges and small fillets.
export const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * h * k / 6; };
export const smax = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + h * h * h * k / 6; };
export const cut = (solid, tool, k) => smax(solid, -tool, k);

// Smooth curve through design points: monotone cubic, then a gaussian to remove curvature breaks, stored as a uniform cubic B-spline.
export function curve(points, sigma = 0.08, h = 0.02) {
  const p = [...points].sort((a, b) => a[0] - b[0]), n = p.length;
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(d[0]); else if (i === n - 1) m.push(d[n - 2]);
    else if (d[i - 1] * d[i] <= 0) m.push(0);
    else { const h0 = p[i][0] - p[i - 1][0], h1 = p[i + 1][0] - p[i][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i])); }
  }
  const raw = x => {
    if (x <= p[0][0]) return p[0][1] + m[0] * (x - p[0][0]);
    if (x >= p[n - 1][0]) return p[n - 1][1] + m[n - 1] * (x - p[n - 1][0]);
    let i = 0; while (x > p[i + 1][0]) i++;
    const w = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / w, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * w * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * w * m[i + 1];
  };
  const x0 = p[0][0] - 0.4, count = Math.ceil((p[n - 1][0] + 0.4 - x0) / h) + 4, c = new Float64Array(count);
  const taps = 24;
  for (let i = 0; i < count; i++) {
    let s = 0, w = 0;
    for (let k = -taps; k <= taps; k++) { const u = k / taps * 3, g = exp(-0.5 * u * u); s += g * raw(x0 + (i - 1) * h + u * sigma); w += g; }
    c[i] = s / w;
  }
  let lastX = NaN, last = 0; // neighbouring samples often share a coordinate
  const f = x => {
    if (x === lastX) return last; lastX = x;
    let u = (x - x0) / h; u = u < 0 ? 0 : u > count - 4.001 ? count - 4.001 : u;
    const i = u | 0, t = u - i, s = 1 - t, t2 = t * t, t3 = t2 * t;
    return last = (s * s * s * c[i] + (3 * t3 - 6 * t2 + 4) * c[i + 1] + (-3 * t3 + 3 * t2 + 3 * t + 1) * c[i + 2] + t3 * c[i + 3]) / 6;
  };
  f.d = x => (f(x + 1e-4) - f(x - 1e-4)) / 2e-4;
  return f;
}

// Signed distances of simple tools.
export const box2 = (x, y, hx, hy, r) => { const a = abs(x) - hx + r, b = abs(y) - hy + r; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - r; };
export const ellipsoid = (x, y, z, a, b, c) => { const k0 = hypot(x / a, y / b, z / c), k1 = hypot(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -min(a, b, c) : k0 * (k0 - 1) / k1; };
