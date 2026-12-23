// Mesh writer with packed vertex attributes, plus the two primitives every tree is made of: tubes and bent foliage cards.
//   color for wood:    r occlusion, g wind flex, b moss and lichen bias, a deadness (0 living bark .. 1 grey dead wood)
//   color for foliage: r occlusion, g wind flex, b tint 0..1, a texture layer / 255
//   tangent.w:         sign = bark kind (wood) or handedness of the tangent frame (foliage), size = 1 - half of how closely the vertex follows the ground
import * as THREE from 'three';
import { add, cross, dot, len, mad, mix, mul, norm, sideOf, sub } from './vec.js';

const s16 = x => (x < -1 ? -32767 : x > 1 ? 32767 : Math.round(x * 32767)), u8 = x => (x < 0 ? 0 : x > 1 ? 255 : Math.round(x * 255));
const grown = (a, n) => { const b = new a.constructor(n); b.set(a); return b; };
export class MeshWriter { // writes straight into typed arrays that double when full
  constructor() { this.count = 0; this.indices = 0; this._alloc(1024); this.i = new Uint32Array(4096); }
  _alloc(n) { this.size = n; for (const [k, T, w] of [['p', Float32Array, 3], ['n', Int16Array, 4], ['uv', Float32Array, 2], ['c', Uint8Array, 4], ['t', Int16Array, 4]]) this[k] = this[k] ? grown(this[k], n * w) : new T(n * w); }
  get triangles() { return this.indices / 3; }
  vert(p, n, u, v, c, t) {
    if (this.count === this.size) this._alloc(this.size * 2); const i = this.count++, a = i * 3, b = i * 4, { p: P, n: N, uv, c: C, t: T } = this;
    P[a] = p[0]; P[a + 1] = p[1]; P[a + 2] = p[2]; N[b] = s16(n[0]); N[b + 1] = s16(n[1]); N[b + 2] = s16(n[2]); uv[i * 2] = u; uv[i * 2 + 1] = v;
    C[b] = u8(c[0]); C[b + 1] = u8(c[1]); C[b + 2] = u8(c[2]); C[b + 3] = u8(c[3]); T[b] = s16(t[0]); T[b + 1] = s16(t[1]); T[b + 2] = s16(t[2]); T[b + 3] = s16(t[3] ?? 1); return i;
  }
  /** Sets the sign stored in tangent.w for all vertices from a given one on. */
  mark(from, sign) { for (let i = from; i < this.count; i++) this.t[i * 4 + 3] = sign * Math.abs(this.t[i * 4 + 3]); }
  tri(a, b, c) { if (this.indices + 3 > this.i.length) this.i = grown(this.i, this.i.length * 2); this.i[this.indices++] = a; this.i[this.indices++] = b; this.i[this.indices++] = c; }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  build() {
    const g = new THREE.BufferGeometry(), n = this.count, set = (k, a, w, norm) => g.setAttribute(k, new THREE.BufferAttribute(a.slice(0, n * w), w, norm));
    set('position', this.p, 3, false); set('normal', this.n, 4, true); set('uv', this.uv, 2, false); set('color', this.c, 4, true); set('tangent', this.t, 4, true);
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? this.i.slice(0, this.indices) : Uint16Array.from(this.i.subarray(0, this.indices)), 1)); g.computeBoundingSphere(); return g;
  }
}

/**
 * Closed grid around an axis. at(row, angle) -> position. Normals come from the grid itself, so displaced trunks shade correctly.
 * color(row, angle, p) -> [4], hug(row) 0..1 lets a row follow the ground, uv u runs against the angle so that tangent, normal and "up" form a right-handed frame.
 */
export function lathe(w, { rows, sides, at, color, uTiles, v, hug = () => 0 }) {
  const P = []; for (let r = 0; r < rows; r++) { const ring = []; for (let s = 0; s < sides; s++) ring.push(at(r, (s / sides) * Math.PI * 2)); P.push(ring); }
  const base = w.count;
  for (let r = 0; r < rows; r++) for (let s = 0; s <= sides; s++) {
    const k = s % sides, p = P[r][k], a = (k / sides) * Math.PI * 2, du = sub(P[r][(k + sides - 1) % sides], P[r][(k + 1) % sides]), dv = sub(P[Math.min(r + 1, rows - 1)][k], P[Math.max(r - 1, 0)][k]);
    const t = norm(du); w.vert(p, norm(cross(t, norm(dv))), (1 - s / sides) * uTiles, v(r), color(r, a, p), [...t, 1 - 0.5 * hug(r)]);
  }
  for (let r = 0; r < rows - 1; r++) for (let s = 0; s < sides; s++) { const a = base + r * (sides + 1) + s, b = a + 1, c = a + sides + 1, d = c + 1; w.tri(a, c, b); w.tri(b, c, d); }
}

/** Round tube along a polyline. radius(t), color(t), closed tip when the end radius is small, hug 0..1: follows the ground. */
export function tube(w, path, { radius, sides, color, uTiles = 1, vScale = 0.5, v0 = 0, hug = 0 }) {
  const n = path.length, dirs = path.map((p, i) => norm(sub(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)])));
  let side = sideOf(dirs[0]); const base = w.count; let run = v0;
  for (let i = 0; i < n; i++) {
    const d = dirs[i]; side = norm(sub(side, mul(d, side[0] * d[0] + side[1] * d[1] + side[2] * d[2]))); const up = cross(d, side), t = i / (n - 1), r = radius(t), c = color(t);
    if (i) run += len(sub(path[i], path[i - 1])) * vScale;
    for (let s = 0; s <= sides; s++) { const a = (s / sides) * Math.PI * 2, o = add(mul(side, Math.cos(a)), mul(up, Math.sin(a))), tan = sub(mul(up, Math.cos(a)), mul(side, Math.sin(a))); w.vert(mad(path[i], o, r), o, (s / sides) * uTiles, run, c, [...tan, 1 - 0.5 * hug]); }
  }
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) { const a = base + i * (sides + 1) + s, b = a + 1, c = a + sides + 1, d = c + 1; w.tri(a, b, c); w.tri(b, d, c); }
}

/**
 * Bent foliage card: grows from base along dir, curls towards the ground and folds along its midrib, so it never reads as a flat plane.
 * normal(p, cardNormal) -> shading normal, ao(p, t), rows and cols are segment counts, uv is the full layer.
 */
export function card(w, { base, dir, length, droop = 0.4, fold = 0.3, rows = 2, cols = 2, ...rest }) {
  const path = [base], down = [0, -1, 0]; let d = dir;
  for (let r = 1; r <= rows; r++) { const nd = norm(mix(d, down, (droop / rows) * (0.6 + (0.8 * r) / rows))); path.push(mad(path[r - 1], norm(add(d, nd)), length / rows)); d = nd; }
  strip(w, { ...rest, path, fold, cols });
}

/**
 * Foliage strip along a path, usually a whole branch. The stem of the picture (at u = stem) always lies on the path, whatever the fold and the number of columns.
 * side: direction of growing u, fold: angle by which both wings sink below the stem, ao(p, t, q): q is the distance from the stem in widths.
 * The front of the triangles always faces out of the crown (the way normal() points): the engine turns normals of back faces round, also for its ambient occlusion.
 */
export function strip(w, { path, side, width, layer, fold = 0, cols = 1, stem = 0.5, normal, ao, flex, tint = 0.5, mirror = false, hug = 0 }) {
  const start = w.count, rows = path.length - 1, us = cols === 1 ? [0, 1] : [0, stem, 1], half = Math.max(stem, 1 - stem), c = Math.cos(fold), f = Math.sin(fold);
  const lift = cols === 1 ? 2 * stem * (1 - stem) * f * width : 0; // without a column on the stem the sinking wings would pull the picture off its branch
  const frame = r => { const d = norm(sub(path[Math.min(r + 1, rows)], path[Math.max(r - 1, 0)])), s = norm(sub(side, mul(d, dot(side, d)))); return [s, cross(s, d)]; };
  const mid = rows >> 1, nMid = frame(mid)[1], out = dot(nMid, normal(path[mid], nMid)) < 0 ? -1 : 1, hand = (out < 0) !== mirror ? -1 : 1;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, [s, n] = frame(r);
    for (const u of us) {
      const q = u - stem, x = (mirror ? -q : q) * width, p = add(mad(path[r], s, x * c), mul(n, lift - Math.abs(x) * f)), cn = mul(norm(add(n, mul(s, (x / (half * width)) * f))), out), sn = normal(p, cn), k = dot(sn, cn);
      w.vert(p, k < 0 ? norm(mad(sn, cn, -2 * k)) : sn, u, t, [ao(p, t, q), flex(t), tint, layer / 255], [...(mirror ? mul(s, -1) : s), hand * (1 - 0.5 * hug)]);
    }
  }
  const n = us.length; for (let r = 0; r < rows; r++) for (let k = 0; k < n - 1; k++) { const a = start + r * n + k; if (hand > 0) w.quad(a, a + 1, a + n + 1, a + n); else w.quad(a, a + n, a + n + 1, a + 1); }
}

/** Curved polyline: starts at p in direction d, gravity > 0 bends it down, lift bends the last part up again. */
export function limb(p, d, length, { segments, gravity = 0, lift = 0, wander = 0, rnd }) {
  const pts = [p]; let dir = norm(d); const step = length / segments;
  for (let i = 0; i < segments; i++) { const t = (i + 0.5) / segments; dir = norm([dir[0] + (rnd() - 0.5) * wander, dir[1] - gravity / segments * (1 - t * 0.6) + (lift / segments) * t * 2 + (rnd() - 0.5) * wander, dir[2] + (rnd() - 0.5) * wander]); pts.push(mad(pts[i], dir, step)); }
  return pts;
}
