// Lane geometry: way points with corner radii become straights and arcs, then the corners get eased like real road transitions.
import { clamp } from '../../core/rng.js';

const DENSE = 0.5; // m between points while shaping

/** Adds the short straight that every lane needs next to a switch, so tangents match exactly. */
function withHandles(points, start, end) {
  const LEAD = 14;
  const handle = (node, next) => {
    const ux = next[0] - node.x, uz = next[1] - node.z, l = Math.hypot(ux, uz);
    const angle = Math.acos(clamp((ux * node.dx + uz * node.dz) / l, -1, 1));
    if (angle < 0.018) return [];
    return [[node.x + node.dx * LEAD, node.z + node.dz * LEAD, clamp((LEAD * 0.6) / Math.tan(angle / 2), 14, 260), null, null]];
  };
  const back = { x: end.x, z: end.z, dx: -end.dx, dz: -end.dz };
  return [[start.x, start.z, 0], ...handle(start, points[0]), ...points, ...handle(back, points[points.length - 1]), [end.x, end.z, 0]];
}

/** Straights plus arcs as a dense polyline. */
function fillet(p) {
  const n = p.length, seg = [], theta = new Float64Array(n), t = new Float64Array(n);
  for (let i = 0; i + 1 < n; i++) {
    const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][1] - p[i][1], l = Math.hypot(dx, dz);
    seg.push({ dx: dx / l, dz: dz / l, l });
  }
  for (let i = 1; i + 1 < n; i++) {
    const a = seg[i - 1], b = seg[i];
    theta[i] = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz);
    t[i] = p[i][2] * Math.tan(Math.abs(theta[i]) / 2);
  }
  // Two neighbouring corners may not eat more than the straight between them.
  for (let i = 0; i + 1 < n; i++) {
    const over = (t[i] + t[i + 1]) / (seg[i].l - 0.02);
    if (over > 1) { t[i] /= over; t[i + 1] /= over; }
  }
  const out = [];
  const line = (x0, z0, x1, z1) => {
    const l = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round(l / DENSE));
    if (l > 1e-3) for (let j = 0; j < k; j++) out.push(x0 + (x1 - x0) * j / k, z0 + (z1 - z0) * j / k);
  };
  let x = p[0][0], z = p[0][1];
  for (let i = 1; i + 1 < n; i++) {
    const a = seg[i - 1], b = seg[i], th = theta[i];
    const x0 = p[i][0] - a.dx * t[i], z0 = p[i][1] - a.dz * t[i];
    line(x, z, x0, z0);
    x = p[i][0] + b.dx * t[i]; z = p[i][1] + b.dz * t[i];
    if (Math.abs(th) < 1e-4) { x = x0; z = z0; continue; }
    const r = t[i] / Math.tan(Math.abs(th) / 2), sg = Math.sign(th), cx = x0 - a.dz * r * sg, cz = z0 + a.dx * r * sg;
    const k = Math.max(2, Math.round(r * Math.abs(th) / DENSE)), rx = x0 - cx, rz = z0 - cz;
    for (let j = 0; j < k; j++) {
      const c = Math.cos(th * j / k), s = Math.sin(th * j / k);
      out.push(cx + rx * c - rz * s, cz + rx * s + rz * c);
    }
  }
  line(x, z, p[n - 1][0], p[n - 1][1]);
  out.push(p[n - 1][0], p[n - 1][1]);
  return out;
}

/** Walks a polyline [x, z, x, z, ...] with equal steps. Returns { x, z, step }. */
export function resample(poly, spacing) {
  const m = poly.length / 2, acc = new Float64Array(m);
  for (let i = 1; i < m; i++) acc[i] = acc[i - 1] + Math.hypot(poly[2 * i] - poly[2 * i - 2], poly[2 * i + 1] - poly[2 * i - 1]);
  const n = Math.max(2, Math.round(acc[m - 1] / spacing) + 1), step = acc[m - 1] / (n - 1);
  const x = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = Math.min(i * step, acc[m - 1]);
    while (j + 2 < m && acc[j + 1] < s) j++;
    const f = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1));
    x[i] = poly[2 * j] + (poly[2 * j + 2] - poly[2 * j]) * f;
    z[i] = poly[2 * j + 1] + (poly[2 * j + 3] - poly[2 * j + 1]) * f;
  }
  return { x, z, step };
}

/** Gaussian smoothing along the line. The window shrinks towards both ends, so the end points never move. */
export function smoothAlong(v, step, sigma) {
  const n = v.length, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const sg = Math.min(sigma, Math.min(i, n - 1 - i) * step / 2.6);
    if (sg < step * 0.4) { out[i] = v[i]; continue; }
    const k = Math.ceil(sg * 2.6 / step), q = step * step / (2 * sg * sg);
    let a = 0, w = 0;
    for (let j = -k; j <= k; j++) {
      const g = Math.exp(-j * j * q), id = Math.min(n - 1, Math.max(0, i + j));
      a += v[id] * g; w += g;
    }
    out[i] = a / w;
  }
  return out;
}

/** Eases a coordinate with a constant window. Beyond the ends the line continues straight along the node tangent. */
function easeCoordinate(v, step, d0, d1) {
  const sigma = 4.5, pad = Math.ceil(sigma * 2.6 / step), n = v.length, wide = new Float64Array(n + 2 * pad);
  for (let i = 1; i <= pad; i++) { wide[pad - i] = v[0] - d0 * step * i; wide[pad + n - 1 + i] = v[n - 1] + d1 * step * i; }
  wide.set(v, pad);
  const kernel = new Float64Array(2 * pad + 1);
  let sum = 0;
  for (let j = -pad; j <= pad; j++) sum += kernel[j + pad] = Math.exp(-j * j * step * step / (2 * sigma * sigma));
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) { let a = 0; for (let j = 0; j <= 2 * pad; j++) a += wide[i + j] * kernel[j]; out[i] = a / sum; }
  // A bend close to a node moves and turns the end a little. A cubic correction restores the exact end point and
  // direction and fades out along the first metres, otherwise the lanes would meet with a small kink.
  const reach = 30, slope = (a, b, c) => (-3 * a + 4 * b - c) / (2 * step), place = t => (1 - t) ** 2 * (1 + 2 * t), turn = t => reach * t * (1 - t) ** 2;
  const e0 = v[0] - out[0], e1 = v[n - 1] - out[n - 1], g0 = d0 - slope(out[0], out[1], out[2]), g1 = -d1 - slope(out[n - 1], out[n - 2], out[n - 3]);
  for (let i = 0; i < n; i++) { const a = clamp(i * step / reach), b = clamp((n - 1 - i) * step / reach); out[i] += e0 * place(a) + g0 * turn(a) + e1 * place(b) + g1 * turn(b); }
  return out;
}

/** Final centreline with samples about every metre: { x, z, step, way } where way still holds the way points. */
export function centreline(points, start, end) {
  const way = withHandles(points, start, end), dense = resample(fillet(way), DENSE);
  const sx = easeCoordinate(dense.x, dense.step, start.dx, end.dx), sz = easeCoordinate(dense.z, dense.step, start.dz, end.dz);
  const poly = new Float64Array(sx.length * 2);
  for (let i = 0; i < sx.length; i++) { poly[2 * i] = sx[i]; poly[2 * i + 1] = sz[i]; }
  return { ...resample(poly, 1), way };
}

/** Monotone cubic through knots (s, v). End slopes are optional. Never overshoots, so designed grades stay as designed. */
export function pchip(s, v, slope0, slope1) {
  const n = s.length, m = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i + 1 < n; i++) d[i] = (v[i + 1] - v[i]) / (s[i + 1] - s[i]);
  for (let i = 1; i + 1 < n; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const h0 = s[i] - s[i - 1], h1 = s[i + 1] - s[i], w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
    m[i] = (w0 + w1) / (w0 / d[i - 1] + w1 / d[i]);
  }
  m[0] = slope0 ?? d[0]; m[n - 1] = slope1 ?? d[n - 2];
  let j = 0;
  return x => {
    if (x < s[j]) j = 0;
    while (j + 2 < n && x > s[j + 1]) j++;
    const h = s[j + 1] - s[j], t = clamp((x - s[j]) / h), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * v[j] + (t3 - 2 * t2 + t) * h * m[j] + (3 * t2 - 2 * t3) * v[j + 1] + (t3 - t2) * h * m[j + 1];
  };
}
