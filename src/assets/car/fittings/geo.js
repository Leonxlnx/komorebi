// Small mesh toolkit for the car fittings. A mesh is { p, n, i } (flat arrays); every surface carries smooth, derived normals.
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const len = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c); // several times faster than Math.hypot
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm3 = v => { const l = len(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vec = { norm: norm3, cross, sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], mix: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  dist: (a, b) => len(a[0] - b[0], a[1] - b[1], a[2] - b[2]) };

export const mesh = () => ({ p: [], n: [], i: [] });

export function merge(...list) {
  const all = list.flat(Infinity).filter(Boolean), i = []; let o = 0;
  for (const s of all) { for (let k = 0; k < s.i.length; k++) i.push(s.i[k] + o); o += s.p.length / 3; }
  return { p: [].concat(...all.map(s => s.p)), n: [].concat(...all.map(s => s.n)), i };
}

// Finished buffer geometry. The triangle order follows the normals, so generators only have to get the normals right.
// Degenerate triangles (poles, closed tips) are dropped.
function toGeometry({ p, n, i }) {
  const idx = new (p.length / 3 > 65535 ? Uint32Array : Uint16Array)(i.length); let w = 0;
  for (let k = 0; k < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * x + y * y + z * z <= 1e-18) continue;
    const turn = x * (n[a] + n[b] + n[c]) + y * (n[a + 1] + n[b + 1] + n[c + 1]) + z * (n[a + 2] + n[b + 2] + n[c + 2]) < 0;
    idx[w++] = i[k]; idx[w++] = i[turn ? k + 2 : k + 1]; idx[w++] = i[turn ? k + 1 : k + 2];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
  g.setIndex(new THREE.BufferAttribute(idx.slice(0, w), 1));
  return g;
}
export const part = (name, material, ...meshes) => ({ name, material, geometry: toGeometry(merge(...meshes)) });

const _v = new THREE.Vector3(), _n3 = new THREE.Matrix3();
export function xform(m, mat) {
  const r = { p: m.p.slice(), n: m.n.slice(), i: m.i.slice() }; _n3.getNormalMatrix(mat);
  for (let k = 0; k < r.p.length; k += 3) {
    _v.set(r.p[k], r.p[k + 1], r.p[k + 2]).applyMatrix4(mat); r.p[k] = _v.x; r.p[k + 1] = _v.y; r.p[k + 2] = _v.z;
    _v.set(r.n[k], r.n[k + 1], r.n[k + 2]).applyMatrix3(_n3).normalize(); r.n[k] = _v.x; r.n[k + 1] = _v.y; r.n[k + 2] = _v.z;
  }
  return r;
}
export const mat = (pos = [0, 0, 0], rot = [0, 0, 0], s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(s, s, s));
export const move = (m, pos, rot, s) => xform(m, mat(pos, rot, s));
export function mirrorX(m) { const r = { p: m.p.slice(), n: m.n.slice(), i: m.i.slice() }; for (let k = 0; k < r.p.length; k += 3) { r.p[k] = -r.p[k]; r.n[k] = -r.n[k]; } return r; }

// Grid surface over fn(u, v) -> [x, y, z] with u, v in 0..1. Normals come from central differences.
// away: a point (or fn(p) -> point) the normals must look away from. toward: the opposite.
export function surf(fn, nu, nv, { closeU = false, closeV = false, away, toward, eps = 1e-3 } = {}) {
  const m = mesh(), w = nu + 1;
  const clampU = u => closeU ? u : clamp(u), clampV = v => closeV ? v : clamp(v);
  const normal = (u, v) => {
    const du = vec.sub(fn(clampU(u + eps), v), fn(clampU(u - eps), v)), dv = vec.sub(fn(u, clampV(v + eps)), fn(u, clampV(v - eps)));
    return cross(du, dv);
  };
  let vote = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, q = fn(u, v);
    let n = normal(u, v);
    if (len(n[0], n[1], n[2]) < 1e-12) n = normal(lerp(u, 0.5, 0.02), lerp(v, 0.5, 0.02)); // pole or collapsed edge
    n = norm3(n); m.p.push(...q); m.n.push(...n);
    if (away || toward) { const c = away || toward, o = typeof c === 'function' ? c(q) : c; vote += (n[0] * (q[0] - o[0]) + n[1] * (q[1] - o[1]) + n[2] * (q[2] - o[2])) * (away ? 1 : -1); }
  }
  if (vote < 0) for (let k = 0; k < m.n.length; k++) m.n[k] = -m.n[k];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i; m.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
  return m;
}

// 2D outline with filleted corners. pts: [a, b, radius?]. Returns [{ a, b, na, nb }], sharp corners appear twice. Normals point to the right of travel.
export function outline(pts, { closed = false, seg = 3 } = {}) {
  const out = [], n = pts.length;
  const push = (a, b, da, db) => { const l = len(da, db) || 1; out.push({ a, b, na: db / l, nb: -da / l }); };
  for (let k = 0; k < n; k++) {
    const p = pts[k], prev = pts[(k + n - 1) % n], next = pts[(k + 1) % n];
    if (!closed && k === 0) { push(p[0], p[1], next[0] - p[0], next[1] - p[1]); continue; }
    if (!closed && k === n - 1) { push(p[0], p[1], p[0] - prev[0], p[1] - prev[1]); continue; }
    let ax = p[0] - prev[0], ay = p[1] - prev[1], bx = next[0] - p[0], by = next[1] - p[1];
    const la = len(ax, ay), lb = len(bx, by); ax /= la; ay /= la; bx /= lb; by /= lb;
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by), r = p[2] || 0;
    if (!r || Math.abs(turn) < 1e-3) { push(p[0], p[1], ax, ay); if (Math.abs(turn) >= 1e-3) push(p[0], p[1], bx, by); continue; }
    const t = Math.min(r * Math.tan(Math.abs(turn) / 2), la * 0.499, lb * 0.499), rr = t / Math.tan(Math.abs(turn) / 2), s = Math.sign(turn);
    const cx = p[0] - ax * t - ay * rr * s, cy = p[1] - ay * t + ax * rr * s, steps = Math.max(1, Math.round(seg * Math.abs(turn) / 1.2));
    for (let q = 0; q <= steps; q++) {
      const g = turn * q / steps, c = Math.cos(g), sn = Math.sin(g), dx = ax * c - ay * sn, dy = ax * sn + ay * c;
      push(cx + dy * rr * s, cy - dx * rr * s, dx, dy);
    }
  }
  if (closed) out.push({ ...out[0] });
  return out;
}

// Smooth curve through points (centripetal enough for our even spacing). Same output as outline().
export function curve2(pts, n, closed = false) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), closed, 'centripetal'), out = [];
  for (let k = 0; k <= n; k++) { const q = c.getPoint(k / n), t = c.getTangent(k / n); out.push({ a: q.x, b: q.y, na: t.y, nb: -t.x }); }
  return out;
}
const circle2 = (r, n = 10) => Array.from({ length: n + 1 }, (_, k) => { const t = k / n * TAU, c = Math.cos(t), s = Math.sin(t); return { a: c * r, b: s * r, na: c, nb: s }; });

// Lathe around the X axis: profile a = x, b = radius. flip turns the normals round.
export function lathe(profile, seg, { flip = false, from = 0, to = TAU } = {}) {
  const m = mesh(), f = flip ? -1 : 1, w = profile.length;
  for (let j = 0; j <= seg; j++) {
    const t = from + (to - from) * j / seg, c = Math.cos(t), s = Math.sin(t);
    for (const q of profile) { m.p.push(q.a, q.b * c, q.b * s); m.n.push(q.na * f, q.nb * c * f, q.nb * s * f); }
  }
  for (let j = 0; j < seg; j++) for (let k = 0; k < w - 1; k++) { const a = j * w + k; m.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
  return m;
}

// Sweep a closed 2D profile along a 3D polyline. Frames: fixed side vector `side(t)` or parallel transport. scale(t) -> number or [sa, sb].
export function sweep(profile, path, { closed = false, side, scale, caps = false } = {}) {
  const m = mesh(), n = path.length, w = profile.length; let S = null;
  const frames = [];
  for (let k = 0; k < n; k++) {
    const a = path[closed ? (k + n - 1) % n : Math.max(0, k - 1)], b = path[closed ? (k + 1) % n : Math.min(n - 1, k + 1)], T = norm3(vec.sub(b, a));
    if (side) S = typeof side === 'function' ? side(k / (n - (closed ? 0 : 1)), path[k]) : side;
    else if (!S) S = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    S = norm3(vec.mad(S, T, -vec.dot(S, T)));
    frames.push([T, S, cross(T, S)]);
  }
  const rings = closed ? n + 1 : n;
  for (let k = 0; k < rings; k++) {
    const c = path[k % n], [, A, B] = frames[k % n], sc = scale ? scale(k / (rings - 1)) : 1, sa = Array.isArray(sc) ? sc[0] : sc, sb = Array.isArray(sc) ? sc[1] : sc;
    for (const q of profile) {
      m.p.push(c[0] + A[0] * q.a * sa + B[0] * q.b * sb, c[1] + A[1] * q.a * sa + B[1] * q.b * sb, c[2] + A[2] * q.a * sa + B[2] * q.b * sb);
      m.n.push(...norm3([A[0] * q.na * sb + B[0] * q.nb * sa, A[1] * q.na * sb + B[1] * q.nb * sa, A[2] * q.na * sb + B[2] * q.nb * sa]));
    }
  }
  for (let j = 0; j < rings - 1; j++) for (let k = 0; k < w - 1; k++) { const a = j * w + k; m.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
  if (caps && !closed) for (const e of [0, rings - 1]) {
    const T = frames[e][0], s = e ? 1 : -1, o = m.p.length / 3; m.p.push(...path[e]); m.n.push(T[0] * s, T[1] * s, T[2] * s);
    for (let k = 0; k < w; k++) { const a = (e * w + k) * 3; m.p.push(m.p[a], m.p[a + 1], m.p[a + 2]); m.n.push(T[0] * s, T[1] * s, T[2] * s); if (k) m.i.push(o, o + k, o + k + 1); }
  }
  return m;
}
export const tube = (path, r, sides = 6, opt = {}) => sweep(circle2(r, sides), path, opt);
export function curve3(pts, n, closed = false) { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed, 'centripetal'); return Array.from({ length: closed ? n : n + 1 }, (_, k) => c.getPoint(k / n).toArray()); }

// Box with rounded edges, centred on the origin.
export function rbox(w, h, d, r, seg = 1) {
  const half = [w / 2, h / 2, d / 2]; r = Math.min(r, ...half); const m = mesh(), A = [];
  for (let s = 0; s <= seg; s++) A.push([Math.tan(-Math.PI / 4 * (1 - s / seg)), -1]);
  for (let s = 0; s <= seg; s++) A.push([Math.tan(Math.PI / 4 * s / seg), 1]);
  const k = A.length;
  for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
    const o = m.p.length / 3, b = (ax + 1) % 3, c = (ax + 2) % 3;
    for (const [tb, sb] of A) for (const [tc, sc] of A) {
      const n = [0, 0, 0]; n[ax] = sg; n[b] = tb; n[c] = tc; const u = norm3(n), q = [0, 0, 0];
      q[ax] = sg * (half[ax] - r) + u[ax] * r; q[b] = sb * (half[b] - r) + u[b] * r; q[c] = sc * (half[c] - r) + u[c] * r;
      m.p.push(...q); m.n.push(...u);
    }
    for (let y = 0; y < k - 1; y++) for (let x = 0; x < k - 1; x++) { const a = o + y * k + x; m.i.push(a, a + 1, a + k + 1, a, a + k + 1, a + k); }
  }
  return m;
}

// Solid of revolution placed anywhere: profile [[along, radius, fillet?], ...], axis from +X turned to dir.
export function turned(pts, seg, pos = [0, 0, 0], dir = [1, 0, 0], round = 2) {
  const m = lathe(outline(pts, { seg: round }).map(q => ({ a: q.a, b: q.b, na: -q.na, nb: -q.nb })), seg);
  const Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...dir).normalize());
  return xform(m, new THREE.Matrix4().compose(new THREE.Vector3(...pos), Q, new THREE.Vector3(1, 1, 1)));
}

/* ---------- signed distance modelling for organic shapes ---------- */
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const ellipsoid = (x, y, z, a, b, c) => { const k0 = len(x / a, y / b, z / c), k1 = len(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
// Capsule with two end radii as a field (x, y, z) -> distance. Everything constant is worked out once.
export function limb(a, b, r1, r2) {
  const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, k = 1 / (bx * bx + by * by + bz * bz), dr = r2 - r1;
  return (x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az; let t = (px * bx + py * by + pz * bz) * k; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const u = px - bx * t, v = py - by * t, w = pz - bz * t; return Math.sqrt(u * u + v * v + w * w) - r1 - dr * t;
  };
}
export const box3 = (x, y, z, a, b, c, r) => { const qx = Math.abs(x) - a + r, qy = Math.abs(y) - b + r, qz = Math.abs(z) - c + r; return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; };

// Slab-like body: 2D outline distance `plan` extruded over `slab`, with a true edge radius.
export const extrude = (plan, slab, r) => { const a = plan + r, b = slab + r; return Math.min(Math.max(a, b), 0) + len(Math.max(a, 0), Math.max(b, 0)) - r; };

// Surface nets over a signed distance function. Vertices are pulled onto the true surface and take the field gradient as normal,
// so even a coarse mesh shades smoothly. keep(x, y, z) drops faces nobody can see.
export function sdfMesh(f, [x0, y0, z0, x1, y1, z1], h, { keep, eps = h * 0.35, settle = 1 } = {}) {
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1, B = 4;
  const D = new Float32Array(nx * ny * nz), sy = nx, sz = nx * ny, m = mesh();
  // Coarse blocks far from the surface are filled with one value.
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const c = f(x0 + (bx + 1.5) * h, y0 + (by + 1.5) * h, z0 + (bz + 1.5) * h), far = Math.abs(c) > h * B * 0.95; // half the block diagonal plus a third, since the fields are not exact
    for (let k = bz; k < Math.min(nz, bz + B); k++) for (let j = by; j < Math.min(ny, by + B); j++) for (let i = bx; i < Math.min(nx, bx + B); i++)
      D[i + j * sy + k * sz] = far ? c : f(x0 + i * h, y0 + j * h, z0 + k * h);
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = new Float32Array(8);
  const G = new Float64Array(3), grad = (x, y, z) => { // four-tap gradient
    const a = f(x + eps, y - eps, z - eps), b = f(x - eps, y - eps, z + eps), c = f(x - eps, y + eps, z - eps), d = f(x + eps, y + eps, z + eps);
    G[0] = (a - b - c + d) / (4 * eps); G[1] = (-a - b + c + d) / (4 * eps); G[2] = (-a + b - c + d) / (4 * eps);
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + j * sy + k * sz; let mask = 0;
    for (let q = 0; q < 8; q++) { c[q] = D[o + (q & 1) + (q >> 1 & 1) * sy + (q >> 2) * sz]; if (c[q] < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let px = 0, py = 0, pz = 0, n = 0;
    for (const [a, b] of E) {
      if ((c[a] < 0) === (c[b] < 0)) continue;
      const t = c[a] / (c[a] - c[b]); n++;
      px += (a & 1) + ((b & 1) - (a & 1)) * t; py += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; pz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
    }
    let x = x0 + (i + px / n) * h, y = y0 + (j + py / n) * h, z = z0 + (k + pz / n) * h;
    if (keep && !keep(x, y, z)) { id[o] = -2; continue; } // hidden: no need to refine it
    for (let s = 0; s < settle; s++) {
      grad(x, y, z); const d = clamp(f(x, y, z) / Math.max(G[0] * G[0] + G[1] * G[1] + G[2] * G[2], 0.25), -h * 0.6, h * 0.6);
      x -= G[0] * d; y -= G[1] * d; z -= G[2] * d;
    }
    grad(x, y, z); const l = len(G[0], G[1], G[2]) || 1; id[o] = m.p.length / 3; m.p.push(x, y, z); m.n.push(G[0] / l, G[1] / l, G[2] / l);
  }
  const quad = (a, b, c2, d) => {
    a = id[a]; b = id[b]; c2 = id[c2]; d = id[d]; if (a < 0 || b < 0 || c2 < 0 || d < 0) return;
    m.i.push(a, b, c2, a, c2, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + j * sy + k * sz, s = D[o] < 0;
    if (s !== D[o + 1] < 0) quad(o, o - sy, o - sy - sz, o - sz);
    if (s !== D[o + sy] < 0) quad(o, o - 1, o - 1 - sz, o - sz);
    if (s !== D[o + sz] < 0) quad(o, o - 1, o - 1 - sy, o - sy);
  }
  return m;
}
// Drop a point onto the zero surface of f. Returns { p, n }.
export function project(f, q, steps = 6, eps = 5e-4) {
  let [x, y, z] = q, g;
  for (let s = 0; s <= steps; s++) {
    g = norm3([f(x + eps, y, z) - f(x - eps, y, z), f(x, y + eps, z) - f(x, y - eps, z), f(x, y, z + eps) - f(x, y, z - eps)]);
    if (s < steps) { const d = f(x, y, z); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; }
  }
  return { p: [x, y, z], n: g };
}

/* ---------- stitching and lettering ---------- */
// Row of short raised threads along a path. pts: positions, nrm: surface normals at those points.
export function stitches(pts, nrm, { len = 0.0065, gap = 0.0045, r = 0.0008, lift = 0.0004 } = {}) {
  const m = mesh(), acc = [0]; for (let k = 1; k < pts.length; k++) acc.push(acc[k - 1] + vec.dist(pts[k - 1], pts[k]));
  const total = acc[acc.length - 1]; let k = 0;
  const at = s => { while (k > 0 && acc[k] > s) k--; while (k < pts.length - 2 && acc[k + 1] < s) k++; const t = clamp((s - acc[k]) / (acc[k + 1] - acc[k] || 1)); return [vec.mix(pts[k], pts[k + 1], t), norm3(vec.mix(nrm[k], nrm[k + 1], t))]; };
  for (let s = gap; s + len < total; s += len + gap) {
    const [a, na] = at(s), [b, nb] = at(s + len), T = norm3(vec.sub(b, a)), o = m.p.length / 3;
    // Tent shaped thread: two flanks and a raised middle.
    const mid = vec.mad(vec.mix(a, b, 0.5), na, r * 1.6 + lift), S = norm3(cross(T, na));
    for (const [c, sg] of [[a, -1], [a, 1], [b, 1], [b, -1]]) { m.p.push(...vec.mad(vec.mad(c, S, sg * r), c === a ? na : nb, lift)); m.n.push(...norm3(vec.mad(na, S, sg * 1.1))); }
    m.p.push(...mid); m.n.push(...na); m.i.push(o, o + 1, o + 4, o + 1, o + 2, o + 4, o + 2, o + 3, o + 4, o + 3, o, o + 4);
  }
  return m;
}

// Own technical stroke font: letters as polylines in a box 0..w by 0..1.
const GLYPH = {
  A: [0.78, [[0, 0], [0.32, 1], [0.46, 1], [0.78, 0]], [[0.14, 0.32], [0.64, 0.32]]], E: [0.62, [[0.62, 0], [0, 0], [0, 1], [0.62, 1]], [[0, 0.5], [0.5, 0.5]]], G: [0.74, [[0.74, 1], [0.16, 1], [0, 0.82], [0, 0.18], [0.16, 0], [0.74, 0], [0.74, 0.5], [0.4, 0.5]]],
  H: [0.72, [[0, 0], [0, 1]], [[0.72, 0], [0.72, 1]], [[0, 0.5], [0.72, 0.5]]], I: [0.0, [[0, 0], [0, 1]]], K: [0.7, [[0, 0], [0, 1]], [[0.68, 1], [0.16, 0.5], [0.7, 0]], [[0, 0.5], [0.16, 0.5]]], O: [0.78, [[0.16, 0], [0, 0.18], [0, 0.82], [0.16, 1], [0.62, 1], [0.78, 0.82], [0.78, 0.18], [0.62, 0], [0.16, 0]]],
  P: [0.7, [[0, 0], [0, 1], [0.56, 1], [0.7, 0.86], [0.7, 0.56], [0.56, 0.42], [0, 0.42]]], R: [0.72, [[0, 0], [0, 1], [0.56, 1], [0.7, 0.86], [0.7, 0.58], [0.56, 0.44], [0, 0.44]], [[0.38, 0.44], [0.72, 0]]], S: [0.7, [[0, 0], [0.56, 0], [0.7, 0.14], [0.7, 0.4], [0.58, 0.5], [0.12, 0.5], [0, 0.62], [0, 0.86], [0.14, 1], [0.68, 1]]],
  T: [0.72, [[0, 1], [0.72, 1]], [[0.36, 1], [0.36, 0]]], Y: [0.74, [[0, 1], [0.37, 0.5], [0.74, 1]], [[0.37, 0.5], [0.37, 0]]], Z: [0.68, [[0, 1], [0.68, 1], [0, 0], [0.68, 0]]], V: [0.76, [[0, 1], [0.38, 0], [0.76, 1]]], N: [0.72, [[0, 0], [0, 1], [0.72, 0], [0.72, 1]]], M: [0.86, [[0, 0], [0, 1], [0.43, 0.35], [0.86, 1], [0.86, 0]]],
  0: [0.68, [[0.14, 0], [0, 0.16], [0, 0.84], [0.14, 1], [0.54, 1], [0.68, 0.84], [0.68, 0.16], [0.54, 0], [0.14, 0]]], 1: [0.3, [[0, 0.8], [0.3, 1], [0.3, 0]]], 2: [0.66, [[0, 1], [0.52, 1], [0.66, 0.86], [0.66, 0.62], [0, 0.12], [0, 0], [0.66, 0]]], 3: [0.66, [[0, 1], [0.52, 1], [0.66, 0.88], [0.66, 0.6], [0.54, 0.5], [0.66, 0.4], [0.66, 0.12], [0.52, 0], [0, 0]], [[0.2, 0.5], [0.54, 0.5]]],
  5: [0.66, [[0.64, 1], [0, 1], [0, 0.56], [0.52, 0.56], [0.66, 0.44], [0.66, 0.12], [0.52, 0], [0, 0]]], 7: [0.62, [[0, 1], [0.62, 1], [0.2, 0]]], '-': [0.5, [[0.04, 0.5], [0.46, 0.5]]], '/': [0.4, [[0, 0], [0.4, 1]]], ' ': [0.3],
};
export const textWidth = (text, track = 0.3) => [...text].reduce((w, c) => w + GLYPH[c][0] + track, -track);
// Raised lettering. map(u, v, h) places text coordinates (letter height = 1) and relief 0..1 in space.
// split: longest straight piece, so that strokes follow a curved ground.
export function lettering(text, map, { weight = 0.17, track = 0.3, slant = 0, split = 9 } = {}) {
  const m = mesh(); let x = 0;
  const M = (u, v, h) => map(u + slant * v, v, h);
  for (const ch of text) {
    const [w, ...strokes] = GLYPH[ch];
    for (const s of strokes) ribbon(m, s.flatMap((q, k) => { const p = s[k - 1] || q, n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / split)); return k ? Array.from({ length: n }, (_, j) => [lerp(p[0], q[0], (j + 1) / n) + x, lerp(p[1], q[1], (j + 1) / n)]) : [[q[0] + x, q[1]]]; }), weight / 2, M);
    x += w + track;
  }
  return m;
}
export function ribbon(m, pts, hw, map) {
  const closed = pts.length > 2 && len(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1e-6, q = closed ? pts.slice(0, -1) : pts, n = q.length, L = [], R = [];
  const dir = (a, b) => { const l = len(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let k = 0; k < n; k++) {
    const d0 = k || closed ? dir(q[(k + n - 1) % n], q[k]) : dir(q[0], q[1]), d1 = k < n - 1 || closed ? dir(q[k], q[(k + 1) % n]) : d0;
    let mx = -(d0[1] + d1[1]), my = d0[0] + d1[0]; const l = len(mx, my) || 1; mx /= l; my /= l;
    const s = hw / Math.max(0.45, mx * -d0[1] + my * d0[0]), e = closed ? 0 : k === 0 ? -hw : k === n - 1 ? hw : 0;
    L.push([q[k][0] + mx * s + d1[0] * e, q[k][1] + my * s + d1[1] * e]); R.push([q[k][0] - mx * s + d1[0] * e, q[k][1] - my * s + d1[1] * e]);
  }
  const face = (a, b, c, d) => { const o = m.p.length / 3, N = norm3(cross(vec.sub(b, a), vec.sub(d, a))); for (const v of [a, b, c, d]) { m.p.push(...v); m.n.push(...N); } m.i.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const mirrored = vec.dot(cross(vec.sub(map(1, 0, 0), map(0, 0, 0)), vec.sub(map(0, 1, 0), map(0, 0, 0))), vec.sub(map(0, 0, 1), map(0, 0, 0))) < 0;
  const F = (a, b, c, d) => mirrored ? face(a, d, c, b) : face(a, b, c, d);
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const j = (k + 1) % n, T = h => [map(...R[k], h), map(...R[j], h), map(...L[j], h), map(...L[k], h)], t = T(1), b = T(0);
    F(t[0], t[1], t[2], t[3]); F(b[0], b[1], t[1], t[0]); F(b[2], b[3], t[3], t[2]);
    if (!closed && k === 0) F(b[3], b[0], t[0], t[3]);
    if (!closed && k === n - 2) F(b[1], b[2], t[2], t[1]);
  }
  return m;
}
