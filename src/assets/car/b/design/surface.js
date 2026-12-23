// Trimmed smooth surfaces. A Surface is a function (u, v) -> point. A Mesh lives in the (u, v) plane of one surface, so every vertex that
// a cut creates is put back exactly on the smooth surface and gets its true normal. That keeps reflections clean right up to every opening.
import { sub, mul, mad, dot, cross, norm, len, clamp } from './math.js';

export class Surface {
  constructor(fn, flip = false, eps = 1e-3) { this.fn = fn; this.flip = flip; this.eps = eps; }
  frame(u, v) {
    const e = this.eps, f = this.fn, p = f(u, v), a = f(u + e, v), b = f(u - e, v), c = f(u, v + e), d = f(u, v - e);
    const du = mul(sub(a, b), 0.5 / e), dv = mul(sub(c, d), 0.5 / e); let n = norm(cross(du, dv)); if (this.flip) n = mul(n, -1);
    return { p, n, du, dv };
  }
  // Finds the surface point that lies on the line p0 + s * dir. Start guess comes from a coarse sampling.
  project(p0, dir, range) {
    const d = norm(dir);
    if (!this.samples) { const [u0, u1, v0, v1] = this.range, a = this.samples = new Float64Array(61 * 41 * 5); let k = 0; for (let i = 0; i <= 60; i++) for (let j = 0; j <= 40; j++) { const u = u0 + (u1 - u0) * i / 60, v = v0 + (v1 - v0) * j / 40; a.set([u, v, ...this.fn(u, v)], k); k += 5; } }
    const G = this.samples; let best = 1e9, u = 0, v = 0;
    for (let k = 0; k < G.length; k += 5) { const x = G[k + 2] - p0[0], y = G[k + 3] - p0[1], z = G[k + 4] - p0[2], s = x * d[0] + y * d[1] + z * d[2], w = x * x + y * y + z * z - .98 * s * s; if (w < best) { best = w; u = G[k]; v = G[k + 1]; } }
    const t1 = norm(Math.abs(d[1]) < 0.9 ? cross(d, [0, 1, 0]) : cross(d, [1, 0, 0])), t2 = cross(d, t1);
    for (let k = 0; k < 12; k++) {
      const f = this.frame(u, v), r = sub(f.p, p0), a = dot(r, t1), b = dot(r, t2); if (Math.abs(a) + Math.abs(b) < 1e-8) break;
      const A = dot(f.du, t1), B = dot(f.dv, t1), C = dot(f.du, t2), D = dot(f.dv, t2), det = A * D - B * C; if (Math.abs(det) < 1e-12) break;
      let x = (a * D - b * B) / det, y = (A * b - C * a) / det; const m = Math.max(Math.abs(x), Math.abs(y)); if (m > 0.7) { x *= 0.7 / m; y *= 0.7 / m; }
      u -= x; v -= y;
    }
    return { u, v, ...this.frame(u, v) };
  }
}

// A curve drawn on a surface: dense samples with position, surface normal and in-surface side vector.
export class Line {
  constructor(samples, closed = false) {
    this.p = samples.map(s => s.p); this.n = samples.map(s => s.n); this.uv = samples.map(s => [s.u, s.v]); this.closed = closed;
    const N = this.p.length, at = i => this.p[closed ? (i + N) % N : clamp(i, 0, N - 1)];
    this.t = this.p.map((_, i) => norm(sub(at(i + 1), at(i - 1)))); this.m = this.t.map((t, i) => norm(cross(this.n[i], t)));
    this.lo = [1e9, 1e9, 1e9]; this.hi = [-1e9, -1e9, -1e9];
    for (const p of this.p) for (let k = 0; k < 3; k++) { this.lo[k] = Math.min(this.lo[k], p[k]); this.hi[k] = Math.max(this.hi[k], p[k]); }
    this.s = [0]; for (let i = 1; i < N; i++) this.s.push(this.s[i - 1] + len(sub(this.p[i], this.p[i - 1]))); this.length = this.s[N - 1];
  }
  // Bounding spheres of runs of eight segments, so that near() only looks at the runs that can win.
  chunks() {
    const P = this.p, N = P.length, S = this.closed ? N : N - 1, out = [];
    for (let i = 0; i < S; i += 8) { const e = Math.min(i + 8, S), c = mul(P[i], 0.5); for (let k = 0; k < 3; k++) c[k] += P[e % N][k] * 0.5; let r = 0; for (let k = i; k <= e; k++) r = Math.max(r, len(sub(P[k % N], c))); out.push([c[0], c[1], c[2], r, i, e]); }
    return out;
  }
  // Nearest point: returns [distance, signed side distance, parameter 0..1]. Positive side is n x t.
  near(p, margin = 1e9) {
    const { lo, hi } = this; if (p[0] < lo[0] - margin || p[0] > hi[0] + margin || p[1] < lo[1] - margin || p[1] > hi[1] + margin || p[2] < lo[2] - margin || p[2] > hi[2] + margin) return null;
    const P = this.p, N = P.length, S = this.closed ? N : N - 1, C = this.runs || (this.runs = this.chunks()); let b = 1e18, bi = 0, bt = 0, first = 0, fd = 1e18;
    const scan = q => { for (let i = q[4]; i < q[5]; i++) {
      const A = P[i], B = P[(i + 1) % N], x = B[0] - A[0], y = B[1] - A[1], z = B[2] - A[2], X = p[0] - A[0], Y = p[1] - A[1], Z = p[2] - A[2];
      const t = clamp((x * X + y * Y + z * Z) / (x * x + y * y + z * z)), d = (X - x * t) ** 2 + (Y - y * t) ** 2 + (Z - z * t) ** 2; if (d < b) { b = d; bi = i; bt = t; }
    } };
    for (let k = 0; k < C.length; k++) { const q = C[k], d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d < fd) { fd = d; first = k; } }
    scan(C[first]); let e = Math.sqrt(b);
    for (let k = 0; k < C.length; k++) { if (k === first) continue; const q = C[k], lim = e + q[3]; if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < lim * lim) { scan(q); e = Math.sqrt(b); } }
    const j = (bi + 1) % N, m0 = this.m[bi], m1 = this.m[j], A = P[bi], B = P[j]; let side = 0, ml = 0;
    for (let k = 0; k < 3; k++) { const m = m0[k] + (m1[k] - m0[k]) * bt; ml += m * m; side += (p[k] - A[k] - (B[k] - A[k]) * bt) * m; }
    return [Math.sqrt(b), side / Math.sqrt(ml), (bi + bt) / S];
  }
}

export class Mesh {
  constructor(surface, u = [], v = [], tri = []) { this.S = surface; this.u = u; this.v = v; this.tri = tri; this.cache = []; }
  static grid(S, us, vs) {
    const m = new Mesh(S), nv = vs.length; for (const a of us) for (const b of vs) { m.u.push(a); m.v.push(b); }
    for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < nv; j++) {
      const a = i * nv + j, b = a + nv, c = b + 1, d = a + 1;
      if (len(sub(m.at(a).p, m.at(c).p)) < len(sub(m.at(b).p, m.at(d).p))) m.tri.push(a, b, c, a, c, d); else m.tri.push(a, b, d, b, c, d);
    }
    return m;
  }
  at(i) { return this.cache[i] || (this.cache[i] = this.S.frame(this.u[i], this.v[i])); }
  sub(tri) { const m = new Mesh(this.S, this.u, this.v, tri); m.cache = this.cache; return m; }
  // Splits along f(p, u, v) = 0. Returns { pos, neg, border }, border = directed edges with the positive side on the left.
  // Crossings where f jumps by more than maxJump are no real crossings (far side of an open line) and stay uncut.
  split(f, maxJump = 1e9) {
    const { S, u, v } = this, val = new Map(), F = i => { let x = val.get(i); if (x === undefined) { x = f(this.at(i).p, u[i], v[i]); if (Math.abs(x) < 1e-7) x = 1e-7; val.set(i, x); } return x; };
    const edge = new Map(), pos = [], neg = [], border = [];
    const cut = (a, b) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a; let k = edge.get(key); if (k !== undefined) return k; if (a > b) [a, b] = [b, a];
      let t0 = 0, t1 = 1, f0 = F(a), f1 = F(b), t = 0.5;
      for (let n = 0; n < 7; n++) {
        t = clamp(t0 + (t1 - t0) * f0 / (f0 - f1), t0 + (t1 - t0) * 0.02, t1 - (t1 - t0) * 0.02); const U = u[a] + (u[b] - u[a]) * t, V = v[a] + (v[b] - v[a]) * t, g = f(S.fn(U, V), U, V);
        if (Math.abs(g) < 2e-6) break; if (g * f0 > 0) { t0 = t; f0 = g; } else { t1 = t; f1 = g; }
      }
      k = u.length; u.push(u[a] + (u[b] - u[a]) * t); v.push(v[a] + (v[b] - v[a]) * t); edge.set(key, k); return k;
    };
    for (let i = 0; i < this.tri.length; i += 3) {
      const T = [this.tri[i], this.tri[i + 1], this.tri[i + 2]], s = T.map(x => F(x) > 0); if (maxJump < 1e8 && Math.max(...T.map(x => Math.abs(F(x)))) > maxJump) s.fill(true); const c = s[0] + s[1] + s[2];
      if (c === 3) pos.push(...T); else if (c === 0) neg.push(...T);
      else {
        const lone = c === 1, k = s.indexOf(lone), a = T[k], b = T[(k + 1) % 3], d = T[(k + 2) % 3], ab = cut(a, b), ad = cut(a, d);
        const one = lone ? pos : neg, two = lone ? neg : pos; one.push(a, ab, ad); if (len(sub(this.at(ab).p, this.at(d).p)) < len(sub(this.at(ad).p, this.at(b).p))) two.push(ab, b, d, ab, d, ad); else two.push(ab, b, ad, b, d, ad);
        border.push(lone ? [ab, ad] : [ad, ab]);
      }
    }
    return { pos: this.sub(pos), neg: this.sub(neg), border: { mesh: this, edges: border, f } };
  }
  // Keeps the positive side only.
  keep(f) { return this.split(f).pos; }
  // Adds edge loops along f = 0 without removing anything.
  loop(f, maxJump) { const r = this.split(f, maxJump); return this.sub(r.pos.tri.concat(r.neg.tri)); }
  // Halves every edge whose midpoint satisfies want(p). Neighbours are split along, so no cracks appear.
  refine(want) {
    const { S, u, v } = this, edge = new Map(), out = [], mid = (a, b) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a; let k = edge.get(key); if (k !== undefined) return k; const U = (u[a] + u[b]) / 2, V = (v[a] + v[b]) / 2;
      if (want(S.fn(U, V))) { k = u.length; u.push(U); v.push(V); } else k = -1; edge.set(key, k); return k;
    };
    for (let i = 0; i < this.tri.length; i += 3) {
      let [a, b, c] = [this.tri[i], this.tri[i + 1], this.tri[i + 2]], x = mid(a, b), y = mid(b, c), z = mid(c, a); const n = (x >= 0) + (y >= 0) + (z >= 0);
      if (n === 0) { out.push(a, b, c); continue; } if (n === 3) { out.push(a, x, z, x, b, y, z, y, c, x, y, z); continue; }
      if (n === 1) { while (x < 0) { [a, b, c] = [b, c, a]; [x, y, z] = [y, z, x]; } out.push(a, x, c, x, b, c); continue; }
      while (z >= 0) { [a, b, c] = [b, c, a]; [x, y, z] = [y, z, x]; } out.push(x, b, y, a, x, y, a, y, c); // x and y are split
    }
    return this.sub(out);
  }
  // Unit in-surface direction at vertex i that points to the negative side of f.
  outward(i, f) {
    const { p, n, du, dv } = this.at(i), e = 0.002, a = norm(du), b = norm(cross(n, a)), g = d => { const q = mad(p, d, e), r = mad(p, d, -e); return f(q, this.u[i], this.v[i]) - f(r, this.u[i], this.v[i]); };
    const x = g(a), y = g(b), l = Math.hypot(x, y) || 1; return mad(mul(a, -x / l), b, -y / l);
  }
}

// Collects triangles per material. Every part is made for the left side and mirrored on request.
export class Builder {
  constructor() { this.parts = new Map(); }
  part(name, material, mirror = true) {
    const key = [name, material, mirror].join('|'); let q = this.parts.get(key); if (!q) this.parts.set(key, q = { name, material, mirror, pos: [], nor: [], idx: [] }); return q;
  }
  // offset(p, n, i) may move vertices along the normal (lens covers, recess floors, padded leather).
  mesh(name, material, m, { offset = null, flip = false, mirror = true, normals = 'surface' } = {}) {
    const q = this.part(name, material, mirror), map = new Map(), base = q.pos.length / 3; let c = 0; const first = q.idx.length;
    for (const i of m.tri) {
      let k = map.get(i);
      if (k === undefined) { k = base + c++; map.set(i, k); const { p, n } = m.at(i), r = offset ? offset(p, n, i) : p; q.pos.push(r[0], r[1], r[2]); q.nor.push(n[0], n[1], n[2]); }
      q.idx.push(k);
    }
    if (flip) for (let i = first; i < q.idx.length; i += 3) [q.idx[i], q.idx[i + 1]] = [q.idx[i + 1], q.idx[i]];
    if (normals === 'mesh') recompute(q, base, first);
  }
  // Sweeps a profile along the border of a cut. Each profile entry is [out, down, angle]: metres into the opening, metres below the skin, and the
  // angle of the normal between skin normal (0) and opening direction (90 degrees). dir can replace the "down" axis, e.g. straight into the wheel well.
  lip(name, material, border, profile, { dir = null, mirror = true, side = 1, flip = false, clipTo = null } = {}) {
    const q = this.part(name, material, mirror), { mesh, edges, f } = border, g = side > 0 ? f : (p, u, v) => -f(p, u, v), row = new Map(), K = profile.length;
    const get = i => {
      let r = row.get(i); if (r !== undefined) return r; r = q.pos.length / 3; row.set(i, r); const { p, n } = mesh.at(i), t = mesh.outward(i, g), down = dir ? dir(p, n, t) : mul(n, -1);
      for (const [o, d, a] of profile) { const P = mad(mad(p, t, o), down, d), c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), N = norm(mad(mul(dir ? mul(down, -1) : n, c), t, s)); const M = a === 0 ? n : N; q.pos.push(...P); q.nor.push(...M); }
      return r;
    };
    for (const [a, b] of edges) { if (clipTo && !(clipTo(mesh.at(a).p) && clipTo(mesh.at(b).p))) continue; const A = get(a), B = get(b); for (let k = 0; k + 1 < K; k++) if ((side > 0) !== flip) q.idx.push(A + k, B + k + 1, B + k, A + k, A + k + 1, B + k + 1); else q.idx.push(A + k, B + k, B + k + 1, A + k, B + k + 1, A + k + 1); }
  }
  // Raw triangles with their own normals (positions and normals as flat arrays).
  raw(name, material, pos, nor, idx, mirror = true) { const q = this.part(name, material, mirror), b = q.pos.length / 3; for (const x of pos) q.pos.push(x); for (const x of nor) q.nor.push(x); for (const i of idx) q.idx.push(i + b); }
}

function recompute(q, base, first) {
  for (let i = base * 3; i < q.nor.length; i++) q.nor[i] = 0; const P = i => [q.pos[i * 3], q.pos[i * 3 + 1], q.pos[i * 3 + 2]];
  for (let i = first; i < q.idx.length; i += 3) { const a = q.idx[i], b = q.idx[i + 1], c = q.idx[i + 2], n = cross(sub(P(b), P(a)), sub(P(c), P(a))); for (const k of [a, b, c]) for (let e = 0; e < 3; e++) q.nor[k * 3 + e] += n[e]; }
  for (let i = base; i < q.pos.length / 3; i++) { const n = norm([q.nor[i * 3], q.nor[i * 3 + 1], q.nor[i * 3 + 2]]); q.nor[i * 3] = n[0]; q.nor[i * 3 + 1] = n[1]; q.nor[i * 3 + 2] = n[2]; }
}

// Quarter-round edge followed by a wall, as profile for Builder.lip.
export const rolled = (r, depth, steps = 3) => [...Array(steps + 1)].map((_, k) => { const a = k / steps * Math.PI / 2; return [r * Math.sin(a), r * (1 - Math.cos(a)), k / steps * 90]; }).concat(depth > r ? [[r, depth, 90]] : []);
export const lerpRange = (a, b, n) => [...Array(n + 1)].map((_, i) => a + (b - a) * i / n);
