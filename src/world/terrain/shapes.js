// Mesh builders for everything that lies on a forest floor: curled leaves, twigs, stones, chips, cedar needles.
import * as THREE from 'three';
import { rng } from '../../core/rng.js';

/** Growing indexed mesh with position, normal, uv and rgba colour. */
export class Builder {
  constructor(verts = 4096, tris = 8192) {
    this.v = 0; this.t = 0; this.cv = verts; this.ct = tris;
    this.pos = new Float32Array(verts * 3); this.nrm = new Float32Array(verts * 3); this.uv = new Float32Array(verts * 2); this.col = new Float32Array(verts * 4); this.idx = new Uint32Array(tris * 3);
  }
  reserve(verts, tris) {
    const grow = (a, n) => { const b = new a.constructor(n); b.set(a); return b; };
    if (this.v + verts > this.cv) { this.cv = Math.max(this.cv * 2, this.v + verts); for (const [k, s] of [['pos', 3], ['nrm', 3], ['uv', 2], ['col', 4]]) this[k] = grow(this[k], this.cv * s); }
    if (this.t + tris > this.ct) { this.ct = Math.max(this.ct * 2, this.t + tris); this.idx = grow(this.idx, this.ct * 3); }
  }
  vert(x, y, z, nx, ny, nz, u, v, r, g, b, a) {
    const i = this.v++, p = i * 3, q = i * 4;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z; this.nrm[p] = nx; this.nrm[p + 1] = ny; this.nrm[p + 2] = nz;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; this.col[q] = r; this.col[q + 1] = g; this.col[q + 2] = b; this.col[q + 3] = a;
    return i;
  }
  tri(a, b, c) { const k = this.t++ * 3; this.idx[k] = a; this.idx[k + 1] = b; this.idx[k + 2] = c; }
  /** Appends copies of the vertices from v0 and triangles from t0 on, shifted in the ground plane (for tiles that wrap). */
  repeat(v0, t0, v1, t1, dx, dz) {
    const nv = v1 - v0, nt = t1 - t0, base = this.v - v0;
    this.reserve(nv, nt);
    for (const [k, s] of [['pos', 3], ['nrm', 3], ['uv', 2], ['col', 4]]) this[k].copyWithin(this.v * s, v0 * s, v1 * s);
    for (let i = this.v; i < this.v + nv; i++) { this.pos[i * 3] += dx; this.pos[i * 3 + 2] += dz; }
    for (let i = t0 * 3, o = this.t * 3; i < t1 * 3; i++, o++) this.idx[o] = this.idx[i] + base;
    this.v += nv; this.t += nt;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.v * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, this.v * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, this.v * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.v * 4), 4));
    g.setIndex(new THREE.BufferAttribute(this.v < 65536 ? new Uint16Array(this.idx.subarray(0, this.t * 3)) : this.idx.slice(0, this.t * 3), 1));
    return g;
  }
}

/** Orthonormal frame for something that lies on the ground: yaw around y, then the up axis leans to (lx, 1, lz). Columns x, y, z. */
export function groundFrame(yaw, lx, lz, out = new Float64Array(9)) {
  const l = 1 / Math.hypot(lx, 1, lz), ux = lx * l, uy = l, uz = lz * l, c = Math.cos(yaw), s = Math.sin(yaw);
  let zx = s - ux * (s * ux + c * uz), zy = -uy * (s * ux + c * uz), zz = c - uz * (s * ux + c * uz);
  const k = 1 / Math.hypot(zx, zy, zz); zx *= k; zy *= k; zz *= k;
  out[0] = uy * zz - uz * zy; out[1] = uz * zx - ux * zz; out[2] = ux * zy - uy * zx; out[3] = ux; out[4] = uy; out[5] = uz; out[6] = zx; out[7] = zy; out[8] = zz;
  return out;
}

/**
 * A leaf blade as a bent sheet. curl bends along the midrib, roll bends across it, twist turns the tip, fold creases it at the
 * midrib, crumple adds the dents of dry leaves (phase picks which). half: used half width of the card.
 * u carries the atlas layer in its integer part. The same formula lives in debris.js as GLSL.
 */
const F = new Float64Array(9);
export function leafSheet(B, { x, y, z, yaw, lx = 0, lz = 0, size, layer, curl = 0, roll = 0, twist = 0, wave = 0, fold = 0, crumple = 0, phase = 0, half = 0.5, tint, nu = 4, nv = 6 }) {
  B.reserve((nu + 1) * (nv + 1), nu * nv * 2);
  const f = groundFrame(yaw, lx, lz, F), v0 = B.v, k = Math.abs(curl) < 0.02 ? 0.02 : curl, W = nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = j / nv, u = (i / nu * 2 - 1) * half, phi = k * (s - 0.45), rr = roll * (0.55 + 0.9 * s), r = Math.abs(rr) < 0.02 ? 0.02 : rr;
    let a = Math.sin(r * u) / r, h = (1 - Math.cos(r * u)) / r + wave * Math.sin(s * 11 + layer * 3 + (u > 0 ? 2 : 0)) * Math.abs(u) * 0.35 + fold * Math.abs(u) + crumple * (Math.sin(s * 8.3 + phase) * Math.cos(u * 9.1 + phase * 1.7) * 0.5 + Math.sin(s * 15.7 + u * 13.1 + phase * 2.3) * 0.3);
    const t = twist * (s - 0.45), ca = Math.cos(t), sa = Math.sin(t), a2 = a * ca - h * sa; h = a * sa + h * ca;
    const cz = Math.sin(phi) / k - Math.sin(phi) * h, cy = (1 - Math.cos(phi)) / k + Math.cos(phi) * h;
    const lxp = a2 * size, lyp = cy * size, lzp = cz * size;
    B.vert(x + f[0] * lxp + f[3] * lyp + f[6] * lzp, y + f[1] * lxp + f[4] * lyp + f[7] * lzp, z + f[2] * lxp + f[5] * lyp + f[8] * lzp, 0, 1, 0, layer + Math.min(0.998, Math.max(0.002, u + 0.5)), s, tint[0], tint[1], tint[2], tint[3] ?? 1);
  }
  const p = B.pos, n = B.nrm;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const o = (v0 + j * W + i) * 3, l = (v0 + j * W + Math.max(0, i - 1)) * 3, rgt = (v0 + j * W + Math.min(nu, i + 1)) * 3, d = (v0 + Math.max(0, j - 1) * W + i) * 3, up = (v0 + Math.min(nv, j + 1) * W + i) * 3;
    const ax = p[rgt] - p[l], ay = p[rgt + 1] - p[l + 1], az = p[rgt + 2] - p[l + 2], bx = p[up] - p[d], by = p[up + 1] - p[d + 1], bz = p[up + 2] - p[d + 2];
    let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const q = 1 / (Math.hypot(nx, ny, nz) || 1);
    n[o] = nx * q; n[o + 1] = ny * q; n[o + 2] = nz * q;
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = v0 + j * W + i; B.tri(a, a + W, a + 1); B.tri(a + 1, a + W, a + W + 1); }
}

/** A tube through points [x, y, z, radius]. sides 3 to 8, ends closed with a cap. uv: u around, v along in metres. */
export function tube(B, pts, sides, color, { capStart = true, capEnd = true, ridge = 0, seed = 1 } = {}) {
  const n = pts.length; B.reserve(n * (sides + 1) + 2, n * sides * 2 + sides * 2);
  let ux = 0, uy = 1, uz = 0, along = 0; const v0 = B.v, r = rng(seed), bump = Array.from({ length: sides }, () => 1 + (r() - 0.5) * ridge);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], p = pts[i]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= l; ty *= l; tz *= l;
    if (i) along += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
    let d = ux * tx + uy * ty + uz * tz; ux -= tx * d; uy -= ty * d; uz -= tz * d; d = Math.hypot(ux, uy, uz);
    if (d < 1e-3) { ux = 1 - tx * tx; uy = -tx * ty; uz = -tx * tz; d = Math.hypot(ux, uy, uz) || 1; } ux /= d; uy /= d; uz /= d;
    const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
    for (let k = 0; k <= sides; k++) {
      const an = k / sides * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), nx = ux * c + wx * s, ny = uy * c + wy * s, nz = uz * c + wz * s, rad = p[3] * bump[k % sides];
      B.vert(p[0] + nx * rad, p[1] + ny * rad, p[2] + nz * rad, nx, ny, nz, k / sides, along, color[0], color[1], color[2], color[3] ?? 0.5);
    }
  }
  const W = sides + 1;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = v0 + i * W + k; B.tri(a, a + 1, a + W); B.tri(a + 1, a + W + 1, a + W); }
  const cap = (i, flip) => { // snapped wood is paler than bark
    const p = pts[i], q = pts[flip ? 1 : n - 2], l = 1 / (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) || 1), c = B.vert(p[0], p[1], p[2], (p[0] - q[0]) * l, (p[1] - q[1]) * l, (p[2] - q[2]) * l, 0.5, along, color[0] * 1.9, color[1] * 1.7, color[2] * 1.5, color[3] ?? 0.5);
    for (let k = 0; k < sides; k++) { const a = v0 + i * W + k; if (flip) B.tri(c, a + 1, a); else B.tri(c, a, a + 1); }
  };
  if (capStart) cap(0, true); if (capEnd) cap(n - 1, false);
}

/** Crooked path of a dry twig on the ground: gentle bends, sharp kinks at old buds, tapering radius. */
export function twigPath(R, { x = 0, y = 0, z = 0, yaw = 0, length, r0, r1 = r0 * 0.35, steps = 7, bend = 0.5, kink = 0.35, lift = 0 }) {
  const pts = []; let a = yaw, pitch = lift; const st = length / steps, drift = (R() - 0.5) * bend / steps * 2;
  for (let i = 0; i <= steps; i++) {
    pts.push([x, y, z, r0 + (r1 - r0) * (i / steps)]);
    a += drift + (R() - 0.5) * bend * 0.5 + (R() < 0.3 ? (R() - 0.5) * kink * 2 : 0); pitch = pitch * 0.82 + (R() - 0.5) * 0.06;
    x += Math.sin(a) * Math.cos(pitch) * st; z += Math.cos(a) * Math.cos(pitch) * st; y += Math.sin(pitch) * st;
  }
  return pts;
}

/** Unit stones: a sphere cut by random planes and roughened. round 0 = angular quarry stone, 1 = river pebble. */
export function stoneShape(seed, detail, round = 0.3) {
  const R = rng(seed), g = new THREE.IcosahedronGeometry(1, detail), src = g.attributes.position, map = new Map(), pos = [], idx = [];
  for (let i = 0; i < src.count; i++) {
    const x = src.getX(i), y = src.getY(i), z = src.getZ(i), k = `${Math.round(x * 1e3)},${Math.round(y * 1e3)},${Math.round(z * 1e3)}`;
    let v = map.get(k); if (v === undefined) { v = pos.length / 3; map.set(k, v); pos.push(x, y, z); } idx.push(v);
  }
  const planes = Array.from({ length: 11 }, () => { const y = R() * 2 - 1, a = R() * 6.283, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r, 0.55 + R() * 0.32 + round * 0.3]; });
  const n = pos.length / 3, out = new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let r = 1;
    for (const p of planes) { const d = x * p[0] + y * p[1] + z * p[2]; if (d > 1e-3) r = Math.min(r, p[3] / d); }
    r = r * (1 - round * 0.6) + round * 0.6 * 0.92 + (R() - 0.5) * 0.05 * (1 - round);
    out[i * 3] = x * r; out[i * 3 + 1] = y * r; out[i * 3 + 2] = z * r;
  }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(out, 3)); bg.setIndex(idx); bg.computeVertexNormals();
  return { pos: out, nrm: bg.attributes.normal.array, idx, n };
}

/** Places a unit shape with non-uniform scale (sx, sy, sz), yaw and lean. */
export function placeShape(B, s, x, y, z, sx, sy, sz, yaw, lx, lz, color) {
  B.reserve(s.n, s.idx.length / 3); const f = groundFrame(yaw, lx, lz, F), v0 = B.v;
  for (let i = 0; i < s.n; i++) {
    const a = s.pos[i * 3] * sx, b = s.pos[i * 3 + 1] * sy, c = s.pos[i * 3 + 2] * sz; let p = s.nrm[i * 3] / sx, q = s.nrm[i * 3 + 1] / sy, r = s.nrm[i * 3 + 2] / sz; const l = 1 / Math.hypot(p, q, r); p *= l; q *= l; r *= l;
    B.vert(x + f[0] * a + f[3] * b + f[6] * c, y + f[1] * a + f[4] * b + f[7] * c, z + f[2] * a + f[5] * b + f[8] * c, f[0] * p + f[3] * q + f[6] * r, f[1] * p + f[4] * q + f[7] * r, f[2] * p + f[5] * q + f[8] * r, s.pos[i * 3], s.pos[i * 3 + 2], color[0], color[1], color[2], color[3] ?? 0);
  }
  for (let i = 0; i < s.idx.length; i += 3) B.tri(v0 + s.idx[i], v0 + s.idx[i + 1], v0 + s.idx[i + 2]);
}

/** A splinter or bark flake: a long thin plate, slightly cupped, with ragged ends. */
export function chip(B, R, { x, y, z, yaw, lx = 0, lz = 0, length, width, thick, color, cup = 0.5 }) {
  B.reserve(18, 20); const f = groundFrame(yaw, lx, lz, F), v0 = B.v, N = 2;
  for (const top of [1, 0]) for (let j = 0; j <= N; j++) for (let i = 0; i < 3; i++) {
    const u = i / 2 - 0.5, s = j / N - 0.5, rag = j === 1 ? 0 : (R() - 0.5) * 0.3, a = u * width * (j === 1 ? 1 : 0.55 + R() * 0.45), c = (s + rag) * length, b = (Math.abs(u) * 2) ** 2 * cup * width * 0.4 + (top ? thick : 0) + Math.abs(s) * length * 0.03;
    let p = -u * cup * 1.2, q = top ? 1 : -1, r = 0; const l = 1 / Math.hypot(p, q, r); p *= l; q *= l;
    B.vert(x + f[0] * a + f[3] * b + f[6] * c, y + f[1] * a + f[4] * b + f[7] * c, z + f[2] * a + f[5] * b + f[8] * c, f[0] * p + f[3] * q, f[1] * p + f[4] * q, f[2] * p + f[5] * q, u + 0.5, s * length, color[0] * (0.85 + R() * 0.3), color[1] * (0.85 + R() * 0.3), color[2] * (0.85 + R() * 0.3), color[3] ?? 0.75);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < 2; i++) { const a = v0 + j * 3 + i, b = a + 9; B.tri(a, a + 3, a + 1); B.tri(a + 1, a + 3, a + 4); B.tri(b, b + 1, b + 3); B.tri(b + 1, b + 4, b + 3); }
  for (const [a, b] of [[0, 3], [3, 6], [8, 5], [5, 2]]) { B.tri(v0 + a, v0 + a + 9, v0 + b); B.tri(v0 + b, v0 + a + 9, v0 + b + 9); }
}

/** One flat needle or blade: two triangles, tapered. dir is the axis, up the facing. */
export function blade(B, x, y, z, dx, dy, dz, wx, wy, wz, c0, c1) {
  B.reserve(4, 2); const nx = wy * dz - wz * dy, ny = wz * dx - wx * dz, nz = wx * dy - wy * dx, l = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1), a = B.v;
  B.vert(x - wx, y - wy, z - wz, nx * l, ny * l, nz * l, 0, 0, c0[0], c0[1], c0[2], c0[3] ?? 0.25); B.vert(x + wx, y + wy, z + wz, nx * l, ny * l, nz * l, 1, 0, c0[0], c0[1], c0[2], c0[3] ?? 0.25);
  B.vert(x + dx * 0.6 - wx * 0.8, y + dy * 0.6 - wy * 0.8, z + dz * 0.6 - wz * 0.8, nx * l, ny * l, nz * l, 0, 0.6, c1[0], c1[1], c1[2], c1[3] ?? 0.25); B.vert(x + dx, y + dy, z + dz, nx * l, ny * l, nz * l, 0.5, 1, c1[0], c1[1], c1[2], c1[3] ?? 0.25);
  B.tri(a, a + 1, a + 2); B.tri(a + 1, a + 3, a + 2);
}

/** A dead cedar (sugi) branchlet: a curved stem with short awl needles in a spiral, all pointing forward. */
export function cedarSpray(B, R, { x, y, z, yaw, length, color, needle = 0.011, gap = 0.0032, flat = 0.55, bend = 0.6, thick = 1 }) {
  const n = Math.max(6, Math.round(length / gap)), k = (R() - 0.5) * bend / length * 2; let a = yaw, px = x, py = y, pz = z; const st = length / n, pts = [];
  for (let i = 0; i <= n; i++) {
    if (i % 6 === 0 || i === n) pts.push([px, py, pz, 0.0011 * thick * (1.25 - i / n)]);
    const s = i / n, an = i * 2.4 + R() * 0.5, side = Math.cos(an), up = Math.sin(an) * flat, len = needle * (0.55 + 0.9 * Math.sin(Math.PI * Math.min(1, s * 0.85 + 0.12))) * (0.75 + R() * 0.5), open = 0.42 + R() * 0.35;
    const fx = Math.sin(a), fz = Math.cos(a), dx = (fx * (1 - open * 0.5) + fz * side * open) * len, dz = (fz * (1 - open * 0.5) - fx * side * open) * len, dy = up * open * len;
    const t = 0.7 + R() * 0.6, c0 = [color[0] * t * 0.75, color[1] * t * 0.72, color[2] * t * 0.7, 0.25], c1 = [color[0] * t * 1.15, color[1] * t * 1.1, color[2] * t, 0.25], w = 0.00075 * thick;
    blade(B, px, py, pz, dx, dy, dz, fz * w, side * w * 0.6, -fx * w, c0, c1);
    a += k * st; px += fx * st; pz += fz * st;
  }
  tube(B, pts, 3, [color[0] * 0.8, color[1] * 0.75, color[2] * 0.7, 0.5], { capStart: false, capEnd: false });
}
