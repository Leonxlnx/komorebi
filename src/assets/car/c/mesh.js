// Trimmed surface meshing. A patch is a triangle mesh in the parameter plane of a smooth surface. It is refined by curvature,
// then cut along trim curves. New vertices are solved onto the curve, and every cut edge gets a rolled return like real sheet metal.
import { add, clamp, cross, curve3, dot, len, sub, unit } from './spline.js';
import { toParts } from './pack.js';

const FAR = 1e3, KEY = 2097152;
export const EDGE = { a0: 1, a1: 2, b0: 4, b1: 8 }; // vertex bits of the natural patch borders, trims use the higher bits

/** Position and unit normal of a surface { point(a, b), sign }. The normal comes from the analytic surface, not from facets. */
export function frame(surf, a, b) {
  const e = 2e-4, A = sub(surf.point(a + e, b), surf.point(a - e, b)), B = sub(surf.point(a, b + e), surf.point(a, b - e));
  const n = unit(cross(A, B)), s = surf.sign ?? 1;
  return { p: surf.point(a, b), n: [n[0] * s, n[1] * s, n[2] * s] };
}

export class Patch {
  constructor(surf) { this.surf = surf; this.a = []; this.b = []; this.bits = []; this.p = []; this.n = []; this.tri = []; }
  static grid(surf, as, bs) {
    const m = new Patch(surf), W = as.length, H = bs.length;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) m.vert(as[i], bs[j], (i === 0 ? 1 : 0) | (i === W - 1 ? 2 : 0) | (j === 0 ? 4 : 0) | (j === H - 1 ? 8 : 0));
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const k = j * W + i; (i + j) & 1 ? m.tri.push(k, k + 1, k + W, k + 1, k + W + 1, k + W) : m.tri.push(k, k + 1, k + W + 1, k, k + W + 1, k + W);
    }
    return m;
  }
  vert(a, b, bits) { const f = frame(this.surf, a, b); this.a.push(a); this.b.push(b); this.bits.push(bits); this.p.push(f.p); this.n.push(f.n); return this.a.length - 1; }
  move(i, a, b) { const f = frame(this.surf, a, b); this.a[i] = a; this.b[i] = b; this.p[i] = f.p; this.n[i] = f.n; }

  /**
   * Splits edges until the normal turns less than `angle` along them and the interpolated normal in the middle is off by less than `err`
   * (that is what a reflection shows). `near(p)` may ask for a shorter edge length.
   */
  refine({ angle = .09, err = .012, min = .006, max = .07, passes = 5, near = null }) {
    for (let pass = 0; pass < passes; pass++) {
      const mid = new Map(), T = this.tri, out = [];
      const split = (i, j) => {
        const k = i < j ? i * KEY + j : j * KEY + i; let m = mid.get(k); if (m !== undefined) return m;
        const P = this.p[i], Q = this.p[j], L = Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]); m = -1;
        if (L > min * 1.5) {
          const c = dot(this.n[i], this.n[j]), lim = near ? Math.min(max, near([(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2, (P[2] + Q[2]) / 2])) : max;
          if (L > lim || c < Math.cos(angle) || this.bend(i, j) > err) m = this.vert((this.a[i] + this.a[j]) / 2, (this.b[i] + this.b[j]) / 2, this.bits[i] & this.bits[j]);
        }
        mid.set(k, m); return m;
      };
      for (let t = 0; t < T.length; t += 3) {
        let [x, y, z] = [T[t], T[t + 1], T[t + 2]], p = split(x, y), q = split(y, z), r = split(z, x);
        const n = (p >= 0) + (q >= 0) + (r >= 0);
        if (!n) { out.push(x, y, z); continue; }
        if (n === 3) { out.push(x, p, r, p, y, q, r, q, z, p, q, r); continue; }
        while (n === 1 ? p < 0 : r >= 0) [x, y, z, p, q, r] = [y, z, x, q, r, p]; // rotate to a canonical case
        if (n === 1) out.push(x, p, z, p, y, z);
        else { out.push(p, y, q); this.dist(x, q) < this.dist(p, z) ? out.push(x, p, q, x, q, z) : out.push(x, p, z, p, q, z); }
      }
      if (out.length === T.length) break;
      this.tri = out;
    }
    return this;
  }
  dist(i, j) { return len(sub(this.p[i], this.p[j])); }
  bend(i, j) { const n = frame(this.surf, (this.a[i] + this.a[j]) / 2, (this.b[i] + this.b[j]) / 2).n; return len(sub(n, unit(add(this.n[i], this.n[j])))); }

  /** Keeps the part with trim.g >= level. Vertices close to the cut are moved onto it, crossing edges are split exactly on it. */
  clip(trim, level, bit) {
    const S = this.surf, m = new Patch(S), G = this.p.map(p => trim.g(p) - level), pos = this.a.map((a, i) => [a, this.b[i]]), on = new Uint8Array(G.length);
    const g = (a, b) => trim.g(S.point(a, b)) - level;
    const crosses = (i, j) => G[i] * G[j] < 0 && Math.abs(G[i] - G[j]) <= 1.25 * this.dist(i, j) + 1e-6;
    const root = (i, j) => {
      let s0 = 0, s1 = 1, g0 = G[i], g1 = G[j], s = .5; const [a0, b0] = [this.a[i], this.b[i]], [a1, b1] = [this.a[j], this.b[j]];
      for (let k = 0; k < 12; k++) {
        s = clamp((s0 * g1 - s1 * g0) / (g1 - g0), s0 + (s1 - s0) * .02, s1 - (s1 - s0) * .02);
        const v = g(a0 + (a1 - a0) * s, b0 + (b1 - b0) * s); if (Math.abs(v) < 2e-6) break;
        if (v * g0 > 0) { s0 = s; g0 = v; g1 *= .6; } else { s1 = s; g1 = v; g0 *= .6; }
      }
      return s;
    };
    const roots = new Map(), T = this.tri, best = new Float32Array(G.length).fill(.24);
    const edge = (i, j) => { const f = i < j, k = f ? i * KEY + j : j * KEY + i; let s = roots.get(k); if (s === undefined) roots.set(k, s = f ? root(i, j) : root(j, i)); return f ? s : 1 - s; };
    const snap = [];
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) {
      const i = T[t + e], j = T[t + (e + 1) % 3]; if (!crosses(i, j)) continue;
      const s = edge(i, j), [v, w, d] = s < .5 ? [i, j, s] : [j, i, 1 - s];
      if (d < best[v] && !this.bits[v]) { best[v] = d; snap[v] = [this.a[v] + (this.a[w] - this.a[v]) * d, this.b[v] + (this.b[w] - this.b[v]) * d]; }
    }
    snap.forEach((ab, v) => { pos[v] = ab; on[v] = 1; });
    const map = new Int32Array(G.length).fill(-1), cut = new Map();
    const keep = i => map[i] >= 0 ? map[i] : (map[i] = on[i] ? m.vert(pos[i][0], pos[i][1], this.bits[i] | bit) : m.copy(this, i));
    const cross2 = (i, j) => {
      const k = i < j ? i * KEY + j : j * KEY + i; let v = cut.get(k); if (v !== undefined) return v;
      const g0 = on[i] ? 0 : G[i], [a0, b0] = pos[i], [a1, b1] = pos[j]; let lo = 0, hi = 1, s = .5; // snapped neighbours moved, so solve again
      for (let q = 0; q < 26; q++) { s = (lo + hi) / 2; g(a0 + (a1 - a0) * s, b0 + (b1 - b0) * s) * g0 > 0 ? lo = s : hi = s; }
      v = m.vert(a0 + (a1 - a0) * s, b0 + (b1 - b0) * s, this.bits[i] & this.bits[j] | bit); cut.set(k, v); return v;
    };
    for (let t = 0; t < T.length; t += 3) {
      const V = [T[t], T[t + 1], T[t + 2]], s = V.map(i => on[i] ? 0 : Math.sign(G[i]));
      const pos1 = s.includes(1), neg = s.includes(-1);
      if (!pos1) continue;
      if (!neg) { m.tri.push(...V.map(keep)); continue; }
      if (![0, 1, 2].some(e => crosses(V[e], V[(e + 1) % 3]))) { m.tri.push(...V.map(keep)); continue; } // beyond the end of an open curve
      const poly = [];
      for (let e = 0; e < 3; e++) { const i = V[e], j = V[(e + 1) % 3], si = s[e], sj = s[(e + 1) % 3]; if (si >= 0) poly.push(keep(i)); if (si * sj < 0) poly.push(cross2(i, j)); }
      for (let k = 2; k < poly.length; k++) m.tri.push(poly[0], poly[k - 1], poly[k]);
    }
    return m;
  }
  copy(o, i) { this.a.push(o.a[i]); this.b.push(o.b[i]); this.bits.push(o.bits[i]); this.p.push(o.p[i]); this.n.push(o.n[i]); return this.a.length - 1; }
  /** Cuts a shut line: both sides stay, `width` apart plus the radius of the rolled edges. */
  gap(trim, width, radius, bit) {
    const l = width / 2 + radius, A = this.clip(trim, l, bit), B = this.clip(trim.flipped(), l, bit), n = A.a.length;
    for (const k of ['a', 'b', 'bits', 'p', 'n']) A[k] = A[k].concat(B[k]);
    A.tri = A.tri.concat(B.tri.map(i => i + n)); return A;
  }
  /** Border edges whose two ends carry `bit`, as pairs of vertex indices. */
  border(bit) {
    const c = new Map(), T = this.tri;
    for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const i = T[t + e], j = T[t + (e + 1) % 3], k = i < j ? i * KEY + j : j * KEY + i; c.has(k) ? c.set(k, null) : c.set(k, [i, j]); }
    return [...c.values()].filter(e => e && this.bits[e[0]] & bit && this.bits[e[1]] & bit);
  }
  /** Rolled edge: quarter round of `r`, a wall of `depth`, then a flange across the gap (or back under the panel when negative), `dive` deeper. */
  rim(bag, bit, out, { r = .002, depth = .012, flange = 0, seg = 3, mat = 'paint', wall = 'gap', lip = 0, dive = 0, mirror = true }) {
    const E = this.border(bit), ids = new Map(), V = [];
    for (const e of E) for (const i of e) if (!ids.has(i)) { ids.set(i, V.length); V.push(i); }
    const F = V.map(i => { const n = this.n[i], o = out(this.p[i], this.a[i], this.b[i]), t = unit(add(o, n, -dot(o, n))); return [this.p[i], n, t]; });
    const strip = (rings, material) => {
      const pos = [], nor = [], idx = [], N = V.length;
      for (const f of rings) for (const [p, n, t] of F) { const [x, y, a] = f; pos.push(...add(add(p, t, x), n, -y)); nor.push(...add([n[0] * Math.cos(a), n[1] * Math.cos(a), n[2] * Math.cos(a)], t, Math.sin(a))); }
      for (let k = 0; k < rings.length - 1; k++) for (const [i, j] of E) { const a = ids.get(i) + k * N, b = ids.get(j) + k * N; idx.push(a, b, b + N, a, b + N, a + N); }
      bag.add(material, pos, nor, idx, mirror);
    };
    const H = Math.PI / 2, round = []; for (let k = 0; k <= seg; k++) { const a = H * k / seg; round.push([r * Math.sin(a), r * (1 - Math.cos(a)), a]); }
    if (lip) round.push([r, r + lip, H]);
    strip(round, mat);
    if (depth) strip([[r, r + lip, H], [r, depth, H]], wall);
    if (flange) strip([[r, depth, 0], [r + flange, depth + Math.max(dive, -flange), 0]], wall); // inward flanges dive, convex skin would let them through
    return F;
  }
  emit(bag, mat = 'paint', mirror = true) { bag.add(mat, this.p.flat(), this.n.flat(), this.tri, mirror); return this; }
}

/** Polyline trim on a surface: signed distance in the tangent plane, positive on the side of `hint` (or outside when closed). */
class CurveTrim {
  constructor(pts, normals, { closed = false, hint = null, margin = .12, zone = null } = {}) {
    Object.assign(this, { pts, normals, closed, zone, margin, far: FAR, length: pts.reduce((s, p, i) => i ? s + len(sub(p, pts[i - 1])) : 0, 0) }); const n = pts.length;
    this.sideV = pts.map((p, i) => { const a = pts[closed ? (i + n - 1) % n : Math.max(i - 1, 0)], b = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)]; return unit(cross(sub(b, a), normals[i])); });
    let s = 1;
    if (closed) { const c = pts.reduce((a, p) => add(a, p, 1 / n), [0, 0, 0]); s = Math.sign(pts.reduce((a, p, i) => a + dot(sub(p, c), this.sideV[i]), 0)); }
    else if (hint) s = Math.sign(pts.reduce((a, p, i) => a + dot(hint, this.sideV[i]), 0)) || 1;
    if (s < 0) this.sideV = this.sideV.map(v => [-v[0], -v[1], -v[2]]);
    this.box = [0, 1, 2].map(k => [Math.min(...pts.map(p => p[k])) - margin, Math.max(...pts.map(p => p[k])) + margin]);
  }
  flipped() { return Object.assign(Object.create(CurveTrim.prototype), this, { far: -this.far, sideV: this.sideV.map(v => [-v[0], -v[1], -v[2]]) }); }
  near(p) {
    let best = 1e9, bi = 0, bt = 0; const P = this.pts, n = P.length, m = this.closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const a = P[i], b = P[i + 1 === n ? 0 : i + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], ex = p[0] - a[0], ey = p[1] - a[1], ez = p[2] - a[2];
      const t = clamp((ex * dx + ey * dy + ez * dz) / (dx * dx + dy * dy + dz * dz), 0, 1), X = ex - dx * t, Y = ey - dy * t, Z = ez - dz * t, d = X * X + Y * Y + Z * Z;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    return [bi, bt, Math.sqrt(best)];
  }
  g(p) {
    if (this.zone && !this.zone(p)) return this.far;
    for (let k = 0; k < 3; k++) if (p[k] < this.box[k][0] || p[k] > this.box[k][1]) return this.far;
    const [i, t] = this.near(p), j = (i + 1) % this.pts.length, a = this.pts[i], b = this.pts[j], q = [0, 1, 2].map(k => p[k] - a[k] - (b[k] - a[k]) * t);
    const n = this.normals[i], h = dot(q, n), e = add(q, n, -h), sA = this.sideV[i], sB = this.sideV[j], s = [0, 1, 2].map(k => sA[k] + (sB[k] - sA[k]) * t);
    const l = len(e); return dot(e, s) < 0 ? -l : l;
  }
  side(p) { const [i, t] = this.near(p), j = (i + 1) % this.pts.length; return unit([0, 1, 2].map(k => this.sideV[i][k] * (1 - t) + this.sideV[j][k] * t)); }
  dist(p) { return this.near(p)[2]; }
}

/** Trim curve drawn in the parameter plane of a surface: smooth through the control points, n steps of equal length in space. */
export function drawn(surf, ab, n, opts = {}) {
  const f = curve3(ab, opts.closed), m = n * 6, S = [], L = [0];
  for (let i = 0; i <= m; i++) { const q = f(i / m); S.push(surf.point(q[0], q[1])); if (i) L.push(L[i - 1] + len(sub(S[i], S[i - 1]))); }
  const P = [], N = []; let j = 0;
  for (let i = 0; i < n + (opts.closed ? 0 : 1); i++) { const l = L[m] * i / n; while (j < m - 1 && L[j + 1] < l) j++; const q = f((j + clamp((l - L[j]) / (L[j + 1] - L[j]), 0, 1)) / m), F = frame(surf, q[0], q[1]); P.push(F.p); N.push(F.n); }
  return new CurveTrim(P, N, opts);
}

/** Wheel opening: cylinder across the car, positive outside. */
export class ArchTrim {
  constructor(z, y, r) { Object.assign(this, { z, y, r }); }
  g(p) { return p[0] < .45 ? FAR : Math.hypot(p[2] - this.z, p[1] - this.y) - this.r; }
  side(p) { return unit([0, p[1] - this.y, p[2] - this.z]); }
  dist(p) { return Math.abs(this.g(p)); }
}

/** Finds the surface parameters of design points given in two of the three axes (0 = x, 1 = y, 2 = z). */
export function project(surf, pts, [i, j], facing, range) {
  const T = surf.table ??= (() => { const t = []; for (let b = 0; b <= 90; b++) for (let a = 0; a <= 36; a++) { const u = range.a * a / 36, v = range.b0 + (range.b1 - range.b0) * b / 90, f = frame(surf, u, v); t.push([u, v, f.p, f.n]); } return t; })();
  let last = null;
  return pts.map(q => {
    let a, b, d = 1e9;
    if (last) [a, b] = last;
    for (const [u, v, p, n] of T) { if (dot(n, facing) < .12) continue; const e = Math.hypot(p[i] - q[0], p[j] - q[1]) + (last ? .15 * Math.hypot(u - last[0], v - last[1]) : 0); if (e < d) { d = e; a = u; b = v; } }
    for (let k = 0; k < 14; k++) {
      const p = surf.point(a, b), e = 1e-4, pa = surf.point(a + e, b), pb = surf.point(a, b + e);
      const A = (pa[i] - p[i]) / e, B = (pb[i] - p[i]) / e, C = (pa[j] - p[j]) / e, D = (pb[j] - p[j]) / e, x = q[0] - p[i], y = q[1] - p[j], det = A * D - B * C;
      const da = clamp((x * D - B * y) / det, -.06, .06), db = clamp((A * y - C * x) / det, -.06, .06); a += da; b += db; if (Math.abs(da) + Math.abs(db) < 1e-7) break;
    }
    last = [a, b]; const f = frame(surf, a, b); return { a, b, p: f.p, n: f.n };
  });
}

/** Collects triangles per material. Mirrored pieces are kept as the left half only, pack.js adds the right one. */
export class Bag {
  constructor() { this.m = new Map(); }
  add(material, pos, nor, idx, mirror = false) {
    const key = material + (mirror ? '|' : ''); let g = this.m.get(key); if (!g) this.m.set(key, g = { material, mirror, pos: [], nor: [], idx: [] });
    const o = g.pos.length / 3; for (const v of pos) g.pos.push(v); for (const v of nor) g.nor.push(v);
    for (let t = 0; t < idx.length; t += 3) { // winding has to agree with the normals, the materials are double sided
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], P = k => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]], n = cross(sub(P(b), P(a)), sub(P(c), P(a)));
      const d = n[0] * (nor[a * 3] + nor[b * 3] + nor[c * 3]) + n[1] * (nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1]) + n[2] * (nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2]);
      if (len(n) > 1e-12) d >= 0 ? g.idx.push(a + o, b + o, c + o) : g.idx.push(a + o, c + o, b + o);
    }
  }
  /** Parametric surface f(s, t) on an nu x nv grid, normals by differences of f. sign flips them. */
  grid(mat, nu, nv, f, { sign = 1, mirror = false } = {}) {
    const pos = [], nor = [], idx = [], e = 1e-3;
    const normal = (s, t, pole) => {
      const A = sub(f(Math.min(s + e, 1), t), f(Math.max(s - e, 0), t)), B = sub(f(s, Math.min(t + e, 1)), f(s, Math.max(t - e, 0))), n = cross(A, B);
      return !pole && len(n) <= 1e-3 * len(A) * len(B) + 1e-15 ? normal(clamp(s, .02, .98), clamp(t, .02, .98), true) : unit(n); // where a side shrinks to a point, look just inside
    };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, p = f(s, t), n = normal(s, t);
      pos.push(...p); nor.push(n[0] * sign, n[1] * sign, n[2] * sign);
      if (i < nu && j < nv) { const k = j * (nu + 1) + i; idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
    }
    this.add(mat, pos, nor, idx, mirror);
  }
  /** Flat shaded polygons, each a list of points (convex). */
  flat(mat, polys, mirror = false) {
    const pos = [], nor = [], idx = [];
    for (const p of polys) { const o = pos.length / 3, n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0]))); for (const q of p) { pos.push(...q); nor.push(...n); } for (let k = 2; k < p.length; k++) idx.push(o, o + k - 1, o + k); }
    this.add(mat, pos, nor, idx, mirror);
  }
  parts(prefix) { return toParts([...this.m.values()], prefix); }
}
