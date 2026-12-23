// Offline surface extraction: adaptive dual mesh from an implicit field, projection onto the true surface,
// error-driven simplification, splitting into materials along exact boundary fields.
const { abs, min, max, sqrt, hypot } = Math;

export function gradient(f, x, y, z, e = 2e-4) {
  const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
  return [gx / (2 * e), gy / (2 * e), gz / (2 * e)];
}
// Newton steps along the gradient onto f = 0.
export function project(f, p, steps = 4, limit = 0.01) {
  const [x0, y0, z0] = p, e = 2e-5;
  for (let i = 0; i < steps; i++) {
    const v = f(p[0], p[1], p[2]); if (abs(v) < 1e-6) break;
    const g = [(f(p[0] + e, p[1], p[2]) - v) / e, (f(p[0], p[1] + e, p[2]) - v) / e, (f(p[0], p[1], p[2] + e) - v) / e], l = g[0] * g[0] + g[1] * g[1] + g[2] * g[2]; if (l < 1e-6) break;
    let s = v / l; const m = abs(s) * sqrt(l); if (m > limit) s *= limit / m;
    p[0] -= g[0] * s; p[1] -= g[1] * s; p[2] -= g[2] * s;
  }
  if (hypot(p[0] - x0, p[1] - y0, p[2] - z0) > limit * 2) { p[0] = x0; p[1] = y0; p[2] = z0; }
  return p;
}
const normalOf = (f, x, y, z) => { const g = gradient(f, x, y, z), l = hypot(g[0], g[1], g[2]) || 1; return [g[0] / l, g[1] / l, g[2] / l]; };

// f: field, box: [x0,y0,z0,x1,y1,z1], coarse: root cell size, levels: halvings, tol: allowed deviation from linearity,
// detail(x,y,z): wanted cell size near fine features (optional), maxCell: largest leaf that may carry surface.
export function extract({ f, box, coarse = 0.064, levels = 5, tol = 1e-4, detail, maxCell = 0.016, lip = 1.5, slab }) {
  const N = 1 << levels, h = coarse / N, [bx, by, bz] = box;
  const nx = Math.ceil((box[3] - bx) / coarse), ny = Math.ceil((box[4] - by) / coarse), nz = Math.ceil((box[5] - bz) / coarse);
  const SX = (nx + 2) * N, SY = (ny + 2) * N;
  const key = (i, j, k) => i + SX * (j + SY * k);
  const values = new Map();
  const at = (i, j, k) => { const q = key(i, j, k); let v = values.get(q); if (v === undefined) { v = f(bx + i * h, by + j * h, bz + k * h); values.set(q, v); } return v; };
  const nodes = Array.from({ length: levels + 1 }, () => new Map()); // key of lower corner -> leaf id, or -1 for a divided node
  const leaf = { i: [], j: [], k: [], s: [] };
  const add = (i, j, k, s, level) => {
    const c = s * h, X = bx + (i + s / 2) * h, Y = by + (j + s / 2) * h, Z = bz + (k + s / 2) * h;
    const fc = f(X, Y, Z), near = abs(fc) < lip * c * 0.87 + 1e-4;
    let divide = false;
    if (near && s > 1) {
      if (c > maxCell * 1.001) divide = true;
      else {
        if (detail && detail(X, Y, Z, c) < c * 0.999) divide = true;
        else {
          let m = 0, inside = 0; for (let q = 0; q < 8; q++) { const v = at(i + (q & 1) * s, j + (q >> 1 & 1) * s, k + (q >> 2) * s); m += v / 8; if (v < 0) inside++; }
          if (abs(m - fc) > tol && ((inside > 0 && inside < 8) || abs(fc) < 0.4 * c)) divide = true;
        }
      }
    }
    if (divide) {
      nodes[level].set(key(i, j, k), -1); const t = s / 2;
      for (let q = 0; q < 8; q++) add(i + (q & 1) * t, j + (q >> 1 & 1) * t, k + (q >> 2) * t, t, level + 1);
    } else { nodes[level].set(key(i, j, k), leaf.s.length); leaf.i.push(i); leaf.j.push(j); leaf.k.push(k); leaf.s.push(s); }
  };
  // A slab [from, to) of coarse layers can be meshed alone: one layer of overlap makes shared vertices identical, `ids` lets merge() weld them.
  const [k0, k1] = slab || [0, nz];
  for (let k = max(0, k0 - 1); k < min(nz, k1 + 1); k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) add(i * N, j * N, k * N, N, 0);
  // Leaf that contains the half-integer point (i+.5, j+.5, k+.5) of the finest grid.
  const find = (i, j, k) => {
    if (i < 0 || j < 0 || k < 0) return -1;
    for (let l = 0; l <= levels; l++) { const s = N >> l, q = nodes[l].get(key(i - i % s, j - j % s, k - k % s)); if (q === undefined) return -1; if (q >= 0) return q; }
    return -1;
  };
  const n = leaf.s.length, sum = new Float64Array(n * 3), cnt = new Uint32Array(n), quads = [];
  const D = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let c = 0; c < n; c++) {
    const s = leaf.s[c], o = [leaf.i[c], leaf.j[c], leaf.k[c]];
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      for (let e = 0; e < 4; e++) {
        const p = [o[0], o[1], o[2]]; p[u] += (e & 1) * s; p[v] += (e >> 1) * s;
        const q = [p[0], p[1], p[2]]; q[a] += s;
        const f0 = at(p[0], p[1], p[2]), f1 = at(q[0], q[1], q[2]);
        if ((f0 < 0) === (f1 < 0)) continue;
        // The four cells around the edge, in turning order. Only the smallest one handles the edge, the first of equals.
        const mid = [p[0], p[1], p[2]]; if (s > 1) mid[a] += s >> 1;
        const ring = []; let mine = true;
        for (const [du, dv] of [[0, 0], [-1, 0], [-1, -1], [0, -1]]) {
          const r = [mid[0], mid[1], mid[2]]; r[u] += du; r[v] += dv;
          const id = find(r[0], r[1], r[2]); if (id < 0) { ring.length = 0; break; }
          ring.push(id); if (leaf.s[id] < s || (leaf.s[id] === s && id < c)) mine = false;
        }
        if (ring.length < 4 || !mine) continue;
        const own = mid[2] >= k0 * N && mid[2] < k1 * N;
        let t0 = 0, t1 = 1, g0 = f0, g1 = f1, t = g0 / (g0 - g1);
        const P = w => f(bx + (p[0] + D[a][0] * s * w) * h, by + (p[1] + D[a][1] * s * w) * h, bz + (p[2] + D[a][2] * s * w) * h);
        for (let it = 0; it < 3; it++) { const g = P(t); if (abs(g) < 2e-5) break; if ((g < 0) === (f0 < 0)) { t0 = t; g0 = g; } else { t1 = t; g1 = g; } t = it & 1 ? (t0 + t1) / 2 : t0 + (t1 - t0) * g0 / (g0 - g1); }
        const w = [p[0], p[1], p[2]]; w[a] += s * t;
        const seen = new Set(ring); for (const id of seen) { sum[id * 3] += w[0]; sum[id * 3 + 1] += w[1]; sum[id * 3 + 2] += w[2]; cnt[id]++; }
        if (own) quads.push(f0 < 0 ? ring : ring.reverse());
      }
    }
  }
  const map = new Int32Array(n).fill(-1), pos = [], idx = [], ids = [], used = new Uint8Array(n);
  for (const r of quads) for (const c of r) used[c] = 1;
  for (let c = 0; c < n; c++) if (used[c]) {
    map[c] = pos.length / 3; const lim = leaf.s[c] * h;
    ids.push(key(leaf.i[c], leaf.j[c], leaf.k[c]) * 8 + Math.log2(leaf.s[c]));
    const p = project(f, [bx + sum[c * 3] / cnt[c] * h, by + sum[c * 3 + 1] / cnt[c] * h, bz + sum[c * 3 + 2] / cnt[c] * h], 3, lim * 0.6);
    pos.push(p[0], p[1], p[2]);
  }
  const d2 = (a, b) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
  for (const r of quads) {
    const v = r.map(c => map[c]), u = v.filter((x, i) => x !== v[(i + 3) % 4]);
    if (u.length < 3) continue;
    if (u.length === 3) { idx.push(u[0], u[1], u[2]); continue; }
    if (d2(u[0], u[2]) <= d2(u[1], u[3])) idx.push(u[0], u[1], u[2], u[0], u[2], u[3]); else idx.push(u[0], u[1], u[3], u[1], u[2], u[3]);
  }
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx), ids: Float64Array.from(ids) };
}
export const layers = ({ box, coarse = 0.064 }) => Math.ceil((box[5] - box[2]) / coarse);
export function merge(slabs) {
  const seen = new Map(), pos = [], idx = [];
  for (const s of slabs) {
    const to = Array.from(s.ids, (id, i) => { let v = seen.get(id); if (v === undefined) { v = pos.length / 3; seen.set(id, v); pos.push(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]); } return v; });
    for (const i of s.idx) idx.push(to[i]);
  }
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx) };
}

// Cuts triangles along g = 0. New vertices are moved onto the intersection of surface f and boundary g.
// Returns all positions and the index lists of both sides. snapX keeps the centre plane exact.
function carve(mesh, g, f, snapX = false) {
  const { pos, idx } = mesh, n = pos.length / 3, P = Array.from(pos), v = new Float64Array(n);
  for (let i = 0; i < n; i++) { v[i] = g(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); if (abs(v[i]) < 1e-9) v[i] = 1e-9; }
  const edge = new Map();
  const mid = (a, b) => {
    const k = a < b ? a * 4194304 + b : b * 4194304 + a; let m = edge.get(k); if (m !== undefined) return m;
    const pa = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], pb = [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]];
    let lo = 0, hi = 1; const at = t => [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t];
    let t = v[a] / (v[a] - v[b]);
    for (let i = 0; i < 12; i++) { const q = at(t), w = g(q[0], q[1], q[2]); if (abs(w) < 1e-8) break; if ((w < 0) === (v[a] < 0)) lo = t; else hi = t; t = (lo + hi) / 2; }
    const p = at(t), len = hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
    if (snapX) { p[0] = 0; const e = 2e-4; for (let i = 0; i < 4; i++) { const w = f(0, p[1], p[2]), gy = (f(0, p[1] + e, p[2]) - f(0, p[1] - e, p[2])) / (2 * e), gz = (f(0, p[1], p[2] + e) - f(0, p[1], p[2] - e)) / (2 * e), l = gy * gy + gz * gz; if (l < 1e-6) break; p[1] -= gy * w / l; p[2] -= gz * w / l; } }
    else if (f) {
      const s = [p[0], p[1], p[2]];
      for (let i = 0; i < 6; i++) { project(f, p, 1, len); const w = g(p[0], p[1], p[2]), q = gradient(g, p[0], p[1], p[2]), nn = normalOf(f, p[0], p[1], p[2]); const d = q[0] * nn[0] + q[1] * nn[1] + q[2] * nn[2]; const tx = q[0] - nn[0] * d, ty = q[1] - nn[1] * d, tz = q[2] - nn[2] * d, l = tx * tx + ty * ty + tz * tz; if (l < 1e-4) break; p[0] -= tx * w / l; p[1] -= ty * w / l; p[2] -= tz * w / l; }
      if (!(hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]) < len * 0.35)) { p[0] = s[0]; p[1] = s[1]; p[2] = s[2]; }
    }
    m = P.length / 3; P.push(p[0], p[1], p[2]); edge.set(k, m); return m;
  };
  const out = [[], []];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], s = [v[a] < 0, v[b] < 0, v[c] < 0], k = s[0] + s[1] + s[2];
    if (k === 3) { out[0].push(a, b, c); continue; } if (k === 0) { out[1].push(a, b, c); continue; }
    // A jump (g undefined on one side) is no crossing.
    if (abs(v[a]) + abs(v[b]) + abs(v[c]) > 0.9) { out[k > 1 ? 0 : 1].push(a, b, c); continue; }
    const T = [a, b, c], one = k === 1 ? s.indexOf(true) : s.indexOf(false), A = T[one], B = T[(one + 1) % 3], C = T[(one + 2) % 3];
    const ab = mid(A, B), ac = mid(A, C), single = k === 1 ? out[0] : out[1], pair = k === 1 ? out[1] : out[0];
    single.push(A, ab, ac); pair.push(ab, B, C, ab, C, ac);
  }
  return { P, out };
}
// [part with g < 0, part with g >= 0]
export function split(mesh, g, f, snapX) { const { P, out } = carve(mesh, g, f, snapX); return out.map(i => compact(P, i)); }
export function insertLine(mesh, g, f) { const { P, out } = carve(mesh, g, f); return compact(P, out[0].concat(out[1])); }

// Shut lines and shallow recesses. The smooth skin gets edge loops at fixed distances from each line, then the loops are pushed in
// along the normal. So every edge is cleanly rolled and of constant width, whatever the triangles around it look like.
// line: { g: signed distance, kind: 'gap' | 'recess', width (gap), depth and floor material (recess), mask: fades an end,
//         cover: { material, depth } adds a second skin over a recess, e.g. a lamp lens }
const GAP = { edge: 0.0060, wall: 0.0021, roll: 0.0032, deep: 0.011 };
const LOOPS = {
  gap: [0, ...[GAP.edge, 0.0034, GAP.wall + 1e-5, GAP.wall - 1e-4].flatMap(d => [d, -d])],
  recess: [0.0042, 0.0027, 0.0014, 0.0004, 0, -0.0012, -0.0055], // the last loop ends the inner fillet
};
const level = (s, w) => w * (s.kind === 'gap' ? s.width : 1);
// Depth below the skin and sine of the edge angle at signed distance g.
function profile(s, g) {
  if (s.kind === 'gap') {
    const d = abs(g) / s.width; if (d > GAP.edge) return null;
    const t = min(1, (GAP.edge - d) / (GAP.edge - GAP.wall)), wall = d < GAP.wall - 5e-5;
    return [(wall ? GAP.deep : GAP.roll * (1 - sqrt(max(0, 1 - t * t)))) * s.width, (d < GAP.wall * 0.5 ? 0 : wall ? 1 : t) * (g < 0 ? -1 : 1)];
  }
  const e = LOOPS.recess[0]; if (g > e) return null;
  if (g < -0.0011) return [s.depth, g > -0.0013 ? 0.7 : 0];
  const t = min(1, (e - g) / e); return [e * (1 - sqrt(max(0, 1 - t * t))), t];
}
function findLines(mesh, lines) {
  const { pos } = mesh, n = pos.length / 3, label = new Int32Array(n), dir = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    lines.forEach((s, k) => {
      const v = s.g(...p); if (abs(v) > 0.01) return;
      LOOPS[s.kind].forEach((w, j) => {
        if (abs(v - level(s, w)) > 2.5e-5) return;
        label[i] = label[i] ? -1 : 1 + k * 32 + j;
        const q = gradient(s.g, ...p, 1e-4), l = hypot(...q) || 1; for (let a = 0; a < 3; a++) dir[i * 3 + a] = q[a] / l;
      });
    });
  }
  return { label, dir };
}
// Returns { material: mesh with normals }; `material` is that of the skin itself.
export function engrave(mesh, f, lines, material, options) {
  const near = (g, off) => (x, y, z) => { const v = g(x, y, z); return abs(v) > 0.5 ? 0.95 : v - off; };
  for (const s of lines) for (const w of LOOPS[s.kind]) mesh = insertLine(mesh, near(s.g, level(s, w)), f);
  mesh = simplify(mesh, f, { ...options, lines: findLines(mesh, lines) });
  const { pos, idx } = mesh, n = pos.length / 3, P = Float64Array.from(pos), N = normals(mesh, f), groups = {};
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], m = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]; let depth = 0, tilt = null;
    for (const s of lines) {
      const g = s.g(...p), r = abs(g) > 0.5 ? null : profile(s, g); if (!r) continue;
      const k = s.mask ? s.mask(...p) : 1; if (r[0] * k <= depth) continue; depth = r[0] * k;
      const q = gradient(s.g, p[0], p[1], p[2], 1e-4), dn = q[0] * m[0] + q[1] * m[1] + q[2] * m[2], incline = r[1] * k;
      const e = [q[0] - dn * m[0], q[1] - dn * m[1], q[2] - dn * m[2]], l = hypot(...e) || 1, c = sqrt(max(0, 1 - incline * incline));
      tilt = e.map((v, a) => c * m[a] - incline * v / l);
    }
    for (let a = 0; a < 3; a++) { P[i * 3 + a] -= m[a] * depth; if (tilt) N[i * 3 + a] = tilt[a]; }
  }
  for (let t = 0; t < idx.length; t += 3) {
    const c = [0, 1, 2].map(a => (pos[idx[t] * 3 + a] + pos[idx[t + 1] * 3 + a] + pos[idx[t + 2] * 3 + a]) / 3); let to = material;
    for (const s of lines) { const g = s.g(...c); if (s.kind === 'gap' ? abs(g) < (GAP.wall - 1e-5) * s.width && (!s.mask || s.mask(...c) > 0.5) : g < 0) to = s.floor || 'gap'; }
    (groups[to] ??= []).push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const base = normals(mesh, f), covers = {};
  for (const s of lines) if (s.cover) {
    const I = [], C = pos.map((v, i) => v - base[i] * s.cover.depth);
    for (let t = 0; t < idx.length; t += 3) if ([0, 1, 2].every(e => { const i = idx[t + e] * 3, g = s.g(pos[i], pos[i + 1], pos[i + 2]); return g < 1e-5; })) I.push(idx[t], idx[t + 1], idx[t + 2]);
    covers[s.cover.material] = pick(C, base, I);
  }
  return { ...Object.fromEntries(Object.entries(groups).map(([to, I]) => [to, pick(P, N, I)])), ...covers };
}
const pick = (P, N, I) => { const map = new Map(), A = [], B = [], J = []; for (const i of I) { let v = map.get(i); if (v === undefined) { v = A.length / 3; map.set(i, v); A.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); B.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); } J.push(v); } return { pos: Float64Array.from(A), nor: Float64Array.from(B), idx: Uint32Array.from(J) }; };
export function compact(pos, idx, ids) {
  const map = new Int32Array(pos.length / 3).fill(-1), P = [], I = [], K = [];
  for (let t = 0; t < idx.length; t += 3) { if (idx[t] === idx[t + 1] || idx[t + 1] === idx[t + 2] || idx[t] === idx[t + 2]) continue; for (let e = 0; e < 3; e++) { const i = idx[t + e]; if (map[i] < 0) { map[i] = P.length / 3; P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); if (ids) K.push(ids[i]); } I.push(map[i]); } }
  return { pos: Float64Array.from(P), idx: Uint32Array.from(I), ...(ids && { ids: Float64Array.from(K) }) };
}
export function normals(mesh, f) {
  const { pos } = mesh, n = new Float64Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { const g = normalOf(f, pos[i], pos[i + 1], pos[i + 2]); n[i] = g[0]; n[i + 1] = g[1]; n[i + 2] = g[2]; }
  return n;
}

// Edge collapse. The cost of a collapse is the largest chord error (normal change times length) it creates in the ring,
// so triangles follow curvature: long on flat panels, short across fillets. limit(x,y,z) gives a local maximum edge length.
// slack(x,y,z) loosens the tolerance where nobody looks. lines = { label, dir }: vertices of a labelled line only slide along that line (label -1: fixed).
export function simplify(mesh, f, { tol = 1e-4, maxEdge = 0.05, limit, slack, lines, lockBorder, curveTol = 1.6e-4, shade = Infinity, passes = 60 } = {}) {
  const pos = Float64Array.from(mesh.pos), n = pos.length / 3, nor = normals(mesh, f), tri = Uint32Array.from(mesh.idx), T = tri.length / 3;
  const alive = new Uint8Array(T).fill(1), vt = Array.from({ length: n }, () => []), W = new Float64Array(n).fill(maxEdge);
  const S = new Float64Array(n).fill(1), label = lines ? lines.label : new Int32Array(n), dir = lines && lines.dir;
  for (let i = 0; i < n; i++) { const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; if (limit) W[i] = limit(...p); if (slack) S[i] = 1 / slack(...p); }
  for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) vt[tri[t * 3 + e]].push(t);
  const border = new Uint8Array(n);
  { const ec = new Map(); for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) { const a = tri[t * 3 + e], b = tri[t * 3 + (e + 1) % 3], k = a < b ? a * n + b : b * n + a; ec.set(k, (ec.get(k) || 0) + 1); }
    for (const [k, c] of ec) if (c !== 2) { const a = Math.floor(k / n), b = k % n; border[a] |= c > 2 ? 2 : 1; border[b] |= c > 2 ? 2 : 1; } }
  // Sagitta of the true surface over edge a-b, plus a term for the normal change and a small bias for length.
  const bend = (a, b) => {
    a *= 3; b *= 3;
    const dx = pos[a] - pos[b], dy = pos[a + 1] - pos[b + 1], dz = pos[a + 2] - pos[b + 2], l = sqrt(dx * dx + dy * dy + dz * dz);
    if (l > W[a / 3] || l > W[b / 3]) return Infinity;
    const nx = nor[a] - nor[b], ny = nor[a + 1] - nor[b + 1], nz = nor[a + 2] - nor[b + 2];
    const oa = abs(dx * nor[a] + dy * nor[a + 1] + dz * nor[a + 2]), ob = abs(dx * nor[b] + dy * nor[b + 1] + dz * nor[b + 2]);
    return (max(abs(nx * dx + ny * dy + nz * dz) / 8, oa / 4, ob / 4) + (nx * nx + ny * ny + nz * nz) * 5e-4) * min(S[a / 3], S[b / 3]) + l * l * tol * 0.12 / (maxEdge * maxEdge);
  };
  const stamp = new Int32Array(n); let mark = 0;
  const ringOf = v => { const r = []; mark++; stamp[v] = mark; for (const t of vt[v]) if (alive[t]) for (let e = t * 3; e < t * 3 + 3; e++) { const w = tri[e]; if (stamp[w] !== mark) { stamp[w] = mark; r.push(w); } } return r; };
  // Half-edge collapse v -> u: vertices stay exactly on the surface with exact normals. Infinity when not allowed or worse than `limitCost`.
  const cost = (v, u, rv, limitCost, old) => {
    if (border[v] && !border[u]) return Infinity;
    if (label[v]) {
      if (label[v] < 0 || label[u] !== label[v] || border[v]) return Infinity;
      const a = v * 3, b = u * 3, dx = pos[a] - pos[b], dy = pos[a + 1] - pos[b + 1], dz = pos[a + 2] - pos[b + 2];
      let far = b; for (const w of rv) if (w !== u && label[w] === label[v]) far = w * 3; // the next vertex of the line must see u without cutting the corner
      const ex = pos[far] - pos[b], ey = pos[far + 1] - pos[b + 1], ez = pos[far + 2] - pos[b + 2];
      if (far === b || abs(ex * dir[b] + ey * dir[b + 1] + ez * dir[b + 2]) > 4 * curveTol || abs(ex * dir[far] + ey * dir[far + 1] + ez * dir[far + 2]) > 4 * curveTol || abs(dx * dir[a] + dy * dir[a + 1] + dz * dir[a + 2]) > 4 * curveTol) return Infinity;
    }
    // Tight rolled edges start out above the tolerance; there a collapse only must not make things worse.
    const allowed = max(tol, old * 1.08);
    let worst = bend(u, v); if (worst > allowed) return Infinity;
    for (const w of rv) if (w !== u) { const b = bend(u, w); if (b > worst) { worst = b; if (worst > allowed) return Infinity; } }
    if (worst > tol) worst = tol * 0.8;
    if (border[v]) { let c = 0; for (const t of vt[v]) if (alive[t]) for (let e = 0; e < 3; e++) if (tri[t * 3 + e] === u) c++; if (c !== 1) return Infinity;
      // Keep border curves smooth: v must lie close to the new border segment.
      let far = -1; for (const w of rv) if (w !== u && border[w]) { let k = 0; for (const t of vt[v]) if (alive[t]) for (let e = 0; e < 3; e++) if (tri[t * 3 + e] === w) k++; if (k === 1) far = w; }
      if (far < 0) return Infinity;
      const a = v * 3, b = u * 3, q = far * 3, ex = pos[q] - pos[b], ey = pos[q + 1] - pos[b + 1], ez = pos[q + 2] - pos[b + 2], dx = pos[a] - pos[b], dy = pos[a + 1] - pos[b + 1], dz = pos[a + 2] - pos[b + 2], k = (dx * ex + dy * ey + dz * ez) / (ex * ex + ey * ey + ez * ez || 1);
      if (hypot(dx - ex * k, dy - ey * k, dz - ez * k) * S[v] > curveTol) return Infinity;
    }
    const pv = v * 3; let turn = 0; for (const w of rv) turn = max(turn, abs(nor[w * 3] - nor[pv]) + abs(nor[w * 3 + 1] - nor[pv + 1]) + abs(nor[w * 3 + 2] - nor[pv + 2]));
    const off = (shade + 0.05 * turn) * (border[v] ? 0.3 : 1) / S[v]; // stricter on the centre line, where a lone long edge shows
    for (const t of vt[v]) if (alive[t]) {
      let a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2]; if (a === u || b === u || c === u) continue;
      a = (a === v ? u : a) * 3; b = (b === v ? u : b) * 3; c = (c === v ? u : c) * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const kx = uy * vz - uz * vy, ky = uz * vx - ux * vz, kz = ux * vy - uy * vx, ar = sqrt(kx * kx + ky * ky + kz * kz); if (ar < 1e-12) return Infinity;
      // The triangle must face like the surface does at each corner.
      for (const q of [a, b, c]) if (kx * nor[q] + ky * nor[q + 1] + kz * nor[q + 2] < 0.35 * ar) return Infinity;
      // Mirror finish: the normal interpolated where v was must match the true one.
      const px = pos[pv] - pos[a], py = pos[pv + 1] - pos[a + 1], pz = pos[pv + 2] - pos[a + 2], ar2 = ar * ar;
      const wc = ((uy * pz - uz * py) * kx + (uz * px - ux * pz) * ky + (ux * py - uy * px) * kz) / ar2, wb = ((py * vz - pz * vy) * kx + (pz * vx - px * vz) * ky + (px * vy - py * vx) * kz) / ar2;
      if (wb > -0.02 && wc > -0.02 && wb + wc < 1.02) {
        const wa = 1 - wb - wc, mx = nor[a] * wa + nor[b] * wb + nor[c] * wc, my = nor[a + 1] * wa + nor[b + 1] * wb + nor[c + 1] * wc, mz = nor[a + 2] * wa + nor[b + 2] * wb + nor[c + 2] * wc, ml = sqrt(mx * mx + my * my + mz * mz);
        if (abs(mx / ml - nor[pv]) + abs(my / ml - nor[pv + 1]) + abs(mz / ml - nor[pv + 2]) > off) return Infinity;
      }
      const l2 = max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2), q = ar / l2;
      if (q < (label[a / 3] || label[b / 3] || label[c / 3] ? 0.0015 : 0.03)) return Infinity;
      if (q < 0.25) worst += tol * 0.25 * (0.25 - q);
    }
    if (worst >= limitCost) return Infinity;
    const ru = ringOf(u); let shared = 0; for (const w of rv) if (stamp[w] === mark && w !== u) shared++;
    return shared === (border[v] ? 1 : 2) && ru.length ? worst : Infinity;
  };
  const best = new Float64Array(n), to = new Int32Array(n).fill(-1), dirty = new Uint8Array(n).fill(1);
  for (let pass = 0; pass < passes; pass++) {
    // Rounds of independent collapses, cheapest first; simpler than a heap and gives even triangle sizes.
    const cand = [], lim = tol * min(1, 0.02 * 1.35 ** pass);
    for (let v = 0; v < n; v++) {
      if (!vt[v].length) continue;
      if (dirty[v]) { let bc = tol, bu = -1; if (!(border[v] & (lockBorder ? 3 : 2))) { const rv = ringOf(v); let old = 0; for (const w of rv) { const b = bend(v, w); if (b < 1 && b > old) old = b; } for (const u of rv) { const c = cost(v, u, rv, bc, old); if (c < bc) { bc = c; bu = u; } } } best[v] = bu < 0 ? Infinity : bc; to[v] = bu; dirty[v] = 0; }
      if (best[v] < lim) cand.push([best[v], v, to[v]]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const locked = new Uint8Array(n); let done = 0;
    for (const [, v, u] of cand) {
      if (locked[v] || locked[u]) continue;
      const rv = ringOf(v); let skip = false; for (const w of rv) if (locked[w] > 1) { skip = true; break; } if (skip) continue;
      for (const t of vt[v]) if (alive[t]) { let has = false; for (let e = 0; e < 3; e++) if (tri[t * 3 + e] === u) has = true; if (has) alive[t] = 0; else { for (let e = 0; e < 3; e++) if (tri[t * 3 + e] === v) tri[t * 3 + e] = u; vt[u].push(t); } }
      vt[v] = []; vt[u] = vt[u].filter(t => alive[t]); locked[v] = 2; locked[u] = 2; for (const w of rv) { vt[w] = vt[w].filter(t => alive[t]); locked[w] = max(locked[w], 1); }
      // Costs depend on the ring and on the rings of its neighbours.
      for (const w of ringOf(u)) { dirty[w] = 1; for (const q of ringOf(w)) dirty[q] = 1; } dirty[u] = 1; done++;
    }
    if (lim >= tol && done < n * 0.0005) break;
  }
  const I = []; for (let t = 0; t < T; t++) if (alive[t]) I.push(tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]);
  return compact(pos, I, mesh.ids);
}
