// Modelling kit: bevelled timbers, carved blocks, turned shapes, tubes, sheets, plates, leaves, moss cushions.
// Everything lands in one mesh with the attributes the prop material reads. lod 0 = near (all details), 1 = middle, 2 = far.
import * as THREE from 'three';
import { clamp, rng } from '../../core/rng.js';
import { L, PART, SIZE, STRIPS } from './layers.js';

const hash3 = (x, y, z, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth 3D value noise, -1..1. */
export function noise3(x, y, z, s = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z), m = (p, q, t) => p + (q - p) * t;
  const e = k => m(m(hash3(X, Y, Z + k, s), hash3(X + 1, Y, Z + k, s), a), m(hash3(X, Y + 1, Z + k, s), hash3(X + 1, Y + 1, Z + k, s), a), b);
  return m(e(0), e(1), c) * 2 - 1;
}
export const fbm3 = (x, y, z, s = 0, o = 3) => { let v = 0, a = 0.57; for (let i = 0; i < o; i++) { v += a * noise3(x, y, z, s + i * 11); x *= 2.1; y *= 2.1; z *= 2.1; a *= 0.5; } return v; };
export const rgb = (r, g, b) => [r, g, b].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** One brightness for the whole tint, so that neighbours differ in tone but not in hue. */
export const shade = (tint, f) => tint.map(v => v * f);
const V = (x, y, z) => new THREE.Vector3(x, y, z), v0 = V(0, 0, 0), v1 = V(0, 0, 0), v2 = V(0, 0, 0), v3 = V(0, 0, 0);

export class Kit {
  constructor(seed = 1, lod = 0) {
    this.r = rng(seed); this.seed = seed & 1023; this.lod = lod; this.coarse = false; /* large structures: bevelled timbers with fewer faces */ this.m4 = new THREE.Matrix4(); this.n3 = new THREE.Matrix3();
    this.p = []; this.n = []; this.uv = []; this.mat = []; this.col = []; this.txt = []; this.idx = [];
    // brush: layer, tint, moss 0..1, age 0..1 (greying of wood), part, rough [amplitude m, frequency 1/m], slot (label number)
    this.b = { layer: L.board, tint: [1, 1, 1], moss: 0, age: 0.3, part: PART.plain, rough: null, slot: 0 };
  }
  /** Runs fn with a changed brush. */
  with(o, fn) { const old = this.b; this.b = { ...old, ...o }; fn(this); this.b = old; return this; }
  /** Runs fn in a moved and rotated frame (Euler angles in order YXZ). */
  at(x, y, z, rx, ry, rz, fn) {
    const m = this.m4.clone(); this.m4.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')).setPosition(x, y, z)); this.n3.setFromMatrix4(this.m4);
    fn(this); this.m4.copy(m); this.n3.setFromMatrix4(m); return this;
  }
  /** Frame with local z from a to b, local y close to up. */
  between(a, b, fn, up = [0, 1, 0]) {
    const A = V(...a), z = V(...b).sub(A), len = z.length(); z.normalize(); const x = V(...up).cross(z); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize(); const y = z.clone().cross(x), old = this.m4.clone();
    this.m4.multiply(new THREE.Matrix4().makeBasis(x, y, z).setPosition(A.addScaledVector(z, len / 2))); this.n3.setFromMatrix4(this.m4); fn(this, len); this.m4.copy(old); this.n3.setFromMatrix4(old); return this;
  }
  vert(x, y, z, nx, ny, nz, u, v, wear = 0, tu = 0, tv = 0) {
    const b = this.b, p = v0.set(x, y, z).applyMatrix4(this.m4), n = v1.set(nx, ny, nz).applyMatrix3(this.n3).normalize();
    if (b.rough) { const [a, f] = b.rough, s = this.seed; p.set(p.x + a * noise3(p.x * f, p.y * f, p.z * f, s), p.y + a * noise3(p.x * f + 31, p.y * f, p.z * f, s), p.z + a * noise3(p.x * f, p.y * f + 57, p.z * f, s)); }
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.mat.push(b.layer, Math.round(clamp(wear) * 255), Math.round(clamp(b.moss) * 255), b.part); this.col.push(b.tint[0], b.tint[1], b.tint[2], 1); this.txt.push(tu, tv, b.slot / 8, b.age);
    return this.p.length / 3 - 1;
  }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  tri(a, b, c) { this.idx.push(a, b, c); }

  /** Welds positions of everything built since the marks and averages normals of faces that meet below the crease angle. */
  smooth([vert, index], crease = 50) {
    const { p, idx, n } = this, own = new Float32Array((p.length / 3 - vert) * 3), groups = new Map(), cos = Math.cos(crease * Math.PI / 180);
    for (let i = index; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3]; v1.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]); v2.set(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]); v1.cross(v2);
      for (const q of [a, b, c]) { const o = q - vert * 3; own[o] += v1.x; own[o + 1] += v1.y; own[o + 2] += v1.z; }
    }
    for (let i = vert; i < p.length / 3; i++) { const k = `${Math.round(p[i * 3] * 5e3)},${Math.round(p[i * 3 + 1] * 5e3)},${Math.round(p[i * 3 + 2] * 5e3)}`; const g = groups.get(k); if (g) g.push(i - vert); else groups.set(k, [i - vert]); }
    for (const g of groups.values()) for (const i of g) {
      v1.fromArray(own, i * 3).normalize(); v3.set(0, 0, 0);
      for (const j of g) { v2.fromArray(own, j * 3); if (j === i || v2.dot(v1) >= cos * v2.length()) v3.add(v2); }
      v3.normalize(); if (v3.lengthSq() > 0.5) { const o = (vert + i) * 3; n[o] = v3.x; n[o + 1] = v3.y; n[o + 2] = v3.z; }
    }
    return this;
  }
  mark() { return [this.p.length / 3, this.idx.length]; }

  /** Parameter surface, u x v points outwards. pos(u, v) -> [x, y, z], u and v 0..1; uv(u, v) in tiles; us / vs may be lists of stops. */
  grid(us, vs, pos, uv, { wear, crease = 50, smooth = true } = {}) {
    const stops = s => (Array.isArray(s) ? s : Array.from({ length: s + 1 }, (_, i) => i / s)), U = stops(us), W = stops(vs), m = this.mark(), k = U.length;
    for (const v of W) for (const u of U) { const p = pos(u, v), t = uv(u, v); this.vert(p[0], p[1], p[2], 0, 1, 0, t[0], t[1], wear ? wear(u, v) : 0); }
    for (let j = 0; j < W.length - 1; j++) for (let i = 0; i < k - 1; i++) { const a = m[0] + j * k + i; this.quad(a, a + 1, a + k + 1, a + k); }
    return smooth ? this.smooth(m, crease) : this;
  }

  /**
   * Sawn or hewn timber along local z, centred. Bevels, slight bend and twist, end grain on the ends.
   * Boards take one of the eight baked boards per face, so no two faces look alike.
   */
  beam(w, h, len, { bevel = Math.min(w, h) * 0.09, bend = 0.004, twist = 0.008, taper = 1, seg, caps = true, gap = 0, simple = false } = {}) {
    const { r, b } = this, lod = simple ? 2 : this.lod, fine = lod === 0 && !this.coarse, L1 = len / 2 - gap, n = fine ? seg ?? Math.max(1, Math.round(len / 0.7)) : Math.min(seg ?? 1, lod === 1 ? 2 : 1), size = SIZE[b.layer], board = b.layer === L.board || b.layer === L.lacquer;
    const bx = r.gauss() * bend * len * 0.5, by = r.gauss() * bend * len * 0.5, tw = r.gauss() * twist * len, ph = r() * 6.28, bev = lod === 2 ? 0 : bevel, off = r(), eu = r.range(0.25, 0.75), ev = r.range(0.25, 0.75), hew = r() * 100;
    const stops = [-1]; if (this.coarse && lod === 0 && seg) for (let i = 1; i < seg; i++) stops.push(-1 + 2 * i / seg); if (fine) stops.push(-1 + Math.min(0.2, bevel * 1.6 / L1)); for (let i = 1; i < n; i++) stops.push(-1 + 2 * i / n); if (fine) stops.push(1 - Math.min(0.2, bevel * 1.6 / L1)); stops.push(1);
    const faces = [[1, 0, h], [0, 1, w], [-1, 0, h], [0, -1, w]].map(([x, y, fw]) => ({ x, y, fw, dep: x ? w : h, strip: r.int(0, STRIPS - 1), dv: r() })), base = this.mark()[0], cols = fine ? [-1, -0.8, 0.8, 1] : [-1, 1], per = 4 * (cols.length + (bev ? 2 : 0));
    let perim = 0; const uvOf = (F, t, z) => (board ? [(F.strip + 0.5 + t * 0.46 * Math.min(1, F.fw / 0.19)) / STRIPS, z / size + F.dv] : [(F.start + (t * 0.5 + 0.5) * F.fw) / size + off, z / size + F.dv]);
    for (const F of faces) { F.start = perim; perim += F.fw; }
    for (const s of stops) {
      const z = s * L1, end = Math.abs(s) === 1, k = 1 - (1 - taper) * (s * 0.5 + 0.5), cx = bx * (1 - s * s), cy = by * (1 - s * s), a = tw * s * 0.5 + (fine ? 0.0 : 0), ca = Math.cos(a), sa = Math.sin(a), cut = end && bev ? bev * 0.7 : 0;
      const put = (F, t, wear, u) => { const e = bev * (fine && !end ? 0.75 + 0.5 * Math.abs(noise3(z * 3, F.x * 3 + t, F.y * 5, hew)) : 1), half = (F.fw / 2 - e) * k * t, d = (F.dep / 2 - cut) * k; let x = F.x * d - F.y * half, y = F.y * d + F.x * half; x += cx; y += cy; const [tu, tv] = uvOf(F, u, z); return this.vert(x * ca - y * sa, x * sa + y * ca, z, F.x * ca - F.y * sa, F.x * sa + F.y * ca, 0, tu, tv, wear); };
      for (const [i, F] of faces.entries()) { for (const t of cols) put(F, t, fine ? +(end || Math.abs(t) === 1) : 0.1 /* no inner columns: worn edges would spread over the whole face */, t); if (bev) { put(F, 1, 1, 1); const N = faces[(i + 1) % 4], q = this.p.length; put(N, -1, 1, -1); const [tu, tv] = uvOf(F, 1.03, z); this.uv[q / 3 * 2] = tu; this.uv[q / 3 * 2 + 1] = tv; } }
    }
    for (let s = 0; s < stops.length - 1; s++) for (let i = 0; i < 4; i++) { const c = cols.length, f = base + s * per + i * (per / 4); for (let q = 0; q < c - 1; q++) this.quad(f + q, f + q + 1, f + q + 1 + per, f + q + per); if (bev) this.quad(f + c, f + c + 1, f + c + 1 + per, f + c + per); }
    if (caps) for (const s of [-1, 1]) this.with({ layer: b.layer === L.board || b.layer === L.pole || b.layer === L.bark ? L.end : b.layer }, () => {
      const row = base + (s < 0 ? 0 : stops.length - 1) * per, ring = []; for (let i = 0; i < 4; i++) for (const q of [0, cols.length - 1]) { const o = (row + i * (per / 4) + q) * 3; ring.push([this.p[o], this.p[o + 1], this.p[o + 2]]); }
      const nz = v2.set(0, 0, s).applyMatrix3(this.n3).clone(), inv = this.m4.clone().invert(), ids = ring.map(q => { const l = v3.fromArray(q).applyMatrix4(inv), lx = l.x, ly = l.y, id = this.vert(0, 0, 0, 0, 0, 0, eu + lx / SIZE[L.end] * 0.8, ev + ly / SIZE[L.end] * 0.8, 0.6); this.p.splice(id * 3, 3, ...q); this.n.splice(id * 3, 3, nz.x, nz.y, nz.z); return id; });
      for (let i = 1; i < 7; i++) s > 0 ? this.tri(ids[0], ids[i], ids[i + 1]) : this.tri(ids[0], ids[i + 1], ids[i]);
    });
    return this;
  }
  /** Beam between two points; w is horizontal, h upright. */
  timber(a, b, w, h, o = {}) { return this.between(a, b, (k, len) => k.beam(w, h, len + (o.extra || 0) * 2, o), o.up); }

  /** Closed solid of revolution around y. profile: [[radius, y, hard?]...] from bottom to top; shape(angle) scales the radius (polygons, flutes). */
  lathe(profile, seg = 24, { shape = null, lift = null, wear = null, crease = 42, uScale = 1 } = {}) {
    const m = this.mark(), size = SIZE[this.b.layer], S = this.lod === 0 ? seg : Math.max(6, Math.round(seg * (this.lod === 1 ? 0.5 : 0.34))), du = this.r(), runs = [[]]; let s = this.r();
    for (const [i, q] of profile.entries()) { runs[runs.length - 1].push([...q, s]); if (q[2] && i && i < profile.length - 1) runs.push([[...q, s]]); if (i < profile.length - 1) s += Math.hypot(profile[i + 1][0] - q[0], profile[i + 1][1] - q[1]) / size; }
    const rmax = Math.max(...profile.map(q => q[0])), reps = Math.max(1, Math.round(2 * Math.PI * rmax * uScale / size * 4)) / 4;
    for (const run of runs) {
      const pts = run.map(q => [q[0], q[1], q[q.length - 1]]), base = this.p.length / 3;
      for (const [rad, y, v] of pts) for (let i = 0; i <= S; i++) { const a = i / S * Math.PI * 2, k = rad * (shape ? shape(a, y) : 1); this.vert(Math.sin(a) * k, y + (lift ? lift(a, rad, y) : 0), Math.cos(a) * k, 0, 1, 0, i / S * reps + du, v, wear ? wear(rad, y) : 0); }
      for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < S; i++) { const a = base + j * (S + 1) + i; this.quad(a, a + 1, a + S + 2, a + S + 1); }
    }
    return this.smooth(m, crease);
  }

  /** Round member along a list of points. radius(t, angle) in metres. ends: cap layer or null. */
  tube(points, radius, seg = 10, { ring, uvAround = null, crease = 60, ends = [true, true], end = L.end, vScale = 1, twist = 0 } = {}) { // twist: turn of the section in radians per metre
    const m = this.mark(), size = SIZE[this.b.layer], P = points.map(q => V(...q)), S = Math.max(4, this.lod === 0 ? seg : Math.round(seg * (this.lod === 1 ? 0.6 : 0.4))), acc = [0]; for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + P[i].distanceTo(P[i - 1]));
    const tot = acc[acc.length - 1], T = P.map((_, i) => V(0, 0, 0).subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize()), X = V(0, 1, 0).cross(T[0]); if (X.lengthSq() < 1e-4) X.set(1, 0, 0); X.normalize();
    const du = this.r(), dv = this.r(), base = this.p.length / 3, rm = radius(0.5, 0), reps = uvAround ?? Math.max(1, Math.round(2 * Math.PI * rm / size * 4)) / 4, frames = [];
    for (let j = 0; j < P.length; j++) {
      X.addScaledVector(T[j], -X.dot(T[j])).normalize(); const Y = T[j].clone().cross(X), t = acc[j] / tot; frames.push([X.clone(), Y]);
      for (let i = 0; i <= S; i++) { const a = i / S * Math.PI * 2, k = radius(t, i === S ? 0 : a, j), b = a + twist * acc[j], c = Math.cos(b) * k, s = Math.sin(b) * k; this.vert(P[j].x + X.x * c + Y.x * s, P[j].y + X.y * c + Y.y * s, P[j].z + X.z * c + Y.z * s, 0, 1, 0, i / S * reps + du, acc[j] / size * vScale + dv, ring ? ring(t) : 0); }
    }
    for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < S; i++) { const a = base + j * (S + 1) + i; this.quad(a, a + 1, a + S + 2, a + S + 1); }
    this.smooth(m, crease);
    for (const [q, on] of ends.entries()) if (on) this.with({ layer: end ?? this.b.layer }, () => {
      const j = q ? P.length - 1 : 0, [x, y] = frames[j], n = T[j].clone().multiplyScalar(q ? 1 : -1), k0 = Math.max(radius(q, 0, j), 1e-4), c = this.vert(P[j].x, P[j].y, P[j].z, n.x, n.y, n.z, 0.5, 0.5, 0.4), ids = [], es = Math.min(0.48, k0 / SIZE[L.end] * 1.6);
      for (let i = 0; i <= S; i++) { const a = i / S * Math.PI * 2, k = radius(q, i === S ? 0 : a, j), b = a + twist * acc[j], ca = Math.cos(b), sa = Math.sin(b); ids.push(this.vert(P[j].x + (x.x * ca + y.x * sa) * k, P[j].y + (x.y * ca + y.y * sa) * k, P[j].z + (x.z * ca + y.z * sa) * k, n.x, n.y, n.z, 0.5 + ca * es * k / k0, 0.5 + sa * es * k / k0, 1)); }
      for (let i = 0; i < S; i++) q ? this.tri(c, ids[i], ids[i + 1]) : this.tri(c, ids[i + 1], ids[i]);
    });
    return this;
  }

  /** Section swept along stops 0..1. section(s) -> points, counter-clockwise when the sweep comes towards the viewer. Flat faces, sharp edges. */
  loft(stops, section, { closed = true, caps = true, wear = 0.35, crease = 28, smooth = false } = {}) {
    const st = Array.isArray(stops) ? stops : Array.from({ length: stops + 1 }, (_, i) => i / stops), S = st.map(section), n = S[0].length, m = this.mark(), size = SIZE[this.b.layer], board = this.b.layer === L.board || this.b.layer === L.lacquer, mid = (P, i) => [0, 1, 2].map(k => (P[i][k] + P[(i + 1) % n][k]) / 2), dv = this.r(); let per = this.r();
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const w = Math.hypot(...[0, 1, 2].map(k => S[0][(i + 1) % n][k] - S[0][i][k])), strip = this.r.int(0, STRIPS - 1), u = t => (board ? [(strip + 0.5 + (t - 0.5) * 0.92 * Math.min(1, w / 0.19)) / STRIPS] : [per + t * w / size])[0]; let along = 0;
      for (let j = 0; j < S.length; j++) { if (j) { const a = mid(S[j], i), b = mid(S[j - 1], i); along += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); } for (const t of [0, 1]) this.vert(...S[j][(i + t) % n], 0, 1, 0, u(t), along / size + dv, wear); }
      const base = this.p.length / 3 - S.length * 2; for (let j = 0; j < S.length - 1; j++) this.quad(base + j * 2, base + j * 2 + 1, base + j * 2 + 3, base + j * 2 + 2);
      per += w / size;
    }
    this.smooth(m, smooth ? 70 : crease);
    if (caps && closed) this.with({ layer: this.b.layer === L.board || this.b.layer === L.pole ? L.end : this.b.layer }, () => { for (const j of [0, S.length - 1]) { const q = this.mark(), P = S[j], ids = P.map(a => this.vert(...a, 0, 0, 1, (a[0] + a[2]) / SIZE[this.b.layer] + 0.4, (a[1] + a[2] * 0.3) / SIZE[this.b.layer] + 0.4, 0.6)), c = P[0].map((_, k) => P.reduce((t, a) => t + a[k], 0) / n), o = this.vert(...c, 0, 0, 1, (c[0] + c[2]) / SIZE[this.b.layer] + 0.4, (c[1] + c[2] * 0.3) / SIZE[this.b.layer] + 0.4, 0.2); for (let i = 0; i < n; i++) j ? this.tri(o, ids[i], ids[(i + 1) % n]) : this.tri(o, ids[(i + 1) % n], ids[i]); this.smooth(q, 80); } });
    return this;
  }

  /** Carved stone block, centred. Rounded and chipped edges, hand-dressed faces. */
  block(w, h, d, { bevel = 0.018, sub = 0.12, chips = 0.5, amp = 0.004, freq = 9, taper = 1, skip = '' } = {}) {
    const m = this.mark(), { lod, seed } = this, b = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3), size = SIZE[this.b.layer], ox = this.r() * 9, oz = this.r() * 9, half = [w / 2, h / 2, d / 2], sd = seed + this.r.int(0, 900);
    const stops = s => { const n = lod === 0 ? clamp(Math.round(s / sub), 1, 14) : lod === 1 ? clamp(Math.round(s / sub / 3), 1, 4) : 1, e = lod === 2 || (lod === 1 && s < 0.35) ? [] : [b * 2 / s], o = [-1]; for (const q of e) o.push(-1 + q); for (let i = 1; i < n; i++) o.push((-1 + 2 * i / n) * (1 - 2 * b / s)); for (const q of e) o.push(1 - q); o.push(1); return o; };
    const place = q => {
      const i = q.map((c, k) => clamp(c, -half[k] + b, half[k] - b)), dx = q[0] - i[0], dy = q[1] - i[1], dz = q[2] - i[2], l = Math.hypot(dx, dy, dz) || 1, N = [dx / l, dy / l, dz / l], edge = [0, 1, 2].filter(k => Math.abs(q[k]) > half[k] - b * 1.01).length;
      const f = freq, px = q[0] + ox, py = q[1], pz = q[2] + oz, chip = edge > 1 && lod < 2 ? Math.max(0, noise3(px * 13, py * 13, pz * 13, sd) - 0.25 + chips * 0.35 - 0.2) * chips * b * 3 : 0, e = amp * fbm3(px * f, py * f, pz * f, sd, 2) - chip, k = 1 - (1 - taper) * (q[1] / h + 0.5);
      return [(i[0] + N[0] * (b + e)) * k, i[1] + N[1] * (b + e), (i[2] + N[2] * (b + e)) * k];
    };
    for (const [ax, u, v, s, name] of [[0, 2, 1, 1, 'x+'], [0, 2, 1, -1, 'x-'], [1, 0, 2, 1, 'y+'], [1, 0, 2, -1, 'y-'], [2, 0, 1, 1, 'z+'], [2, 0, 1, -1, 'z-']]) {
      if (skip.includes(name)) continue;
      const U = stops(half[u] * 2), W = stops(half[v] * 2), base = this.p.length / 3, k = U.length, su = this.r() * 3, sv = this.r() * 3;
      for (const y of W) for (const x of U) { const q = [0, 0, 0]; q[ax] = s * half[ax]; q[u] = x * half[u]; q[v] = y * half[v]; const p = place(q); this.vert(p[0], p[1], p[2], 0, 1, 0, q[u] / size + su, q[v] / size + sv, Math.max(Math.abs(x), Math.abs(y)) === 1 ? 1 : 0); }
      const flip = (ax === 0) === (s > 0) !== (ax === 1); // keeps every face pointing outwards
      for (let j = 0; j < W.length - 1; j++) for (let i = 0; i < k - 1; i++) { const a = base + j * k + i; flip ? this.quad(a, a + k, a + k + 1, a + 1) : this.quad(a, a + 1, a + k + 1, a + k); }
    }
    return this.smooth(m, 80);
  }

  /** Curved sheet with thickness: top(u, v) -> point, seen from above u x v points up. */
  sheet(us, vs, top, th, { uvTop, layerEdge, layerUnder, crease = 50 } = {}) {
    const size = SIZE[this.b.layer], e = 1e-3, nrm = (u, v) => { const a = V(...top(u + e, v)).sub(V(...top(u - e, v))), b = V(...top(u, v + e)).sub(V(...top(u, v - e))); return a.cross(b).normalize(); };
    const low = (u, v) => { const p = top(u, v), n = nrm(u, v); return [p[0] - n.x * th, p[1] - n.y * th, p[2] - n.z * th]; }, uvT = uvTop || ((u, v) => { const p = top(u, v); return [p[0] / size, v * 2 / size]; });
    this.grid(us, vs, top, uvT, { crease, wear: (u, v) => (u <= 0 || v <= 0 || u >= 1 || v >= 1 ? 1 : 0) });
    this.with({ layer: layerUnder ?? this.b.layer, moss: 0 }, () => this.grid(us, vs, (u, v) => low(1 - u, v), (u, v) => { const t = uvT(1 - u, v); return [t[0], t[1]]; }, { crease }));
    this.with({ layer: layerEdge ?? this.b.layer }, () => {
      const sz = SIZE[this.b.layer], side = (f, N) => this.grid(N, 1, (s, t) => { const [u, v] = f(s), a = low(u, v), b = top(u, v); return a.map((q, i) => q + (b[i] - q) * t); }, (s, t) => { const [u, v] = f(s), p = top(u, v); return [(Math.abs(f(1)[0] - f(0)[0]) > 0.5 ? p[0] : p[2]) / sz, t * th / sz + this.seed * 0.1]; }, { wear: () => 0.6 });
      side(s => [s, 0], us); side(s => [1 - s, 1], us); side(s => [1, s], vs); side(s => [0, 1 - s], vs);
    });
    return this;
  }

  /** Extruded outline in the xy plane, thickness along z, centred. grain: 'x' | 'y'. label, labelBack: area [x0, y0, x1, y1] that carries text on either side. code: byte for the shader. */
  plate(points, depth, { bevel = 0.004, grain = 'x', label = null, labelBack = null, code = 0 } = {}) {
    const { r, b } = this, size = SIZE[b.layer], board = b.layer === L.board || b.layer === L.lacquer, fine = this.lod === 0 && bevel > 0, shape = points.map(q => new THREE.Vector2(...q)); if (THREE.ShapeUtils.area(shape) < 0) shape.reverse();
    const n = shape.length, inner = fine ? shape.map((q, i) => { const a = shape[(i + n - 1) % n], c = shape[(i + 1) % n], d0 = q.clone().sub(a).normalize(), d1 = c.clone().sub(q).normalize(), m = new THREE.Vector2(-(d0.y + d1.y), d0.x + d1.x).normalize(), k = Math.max(0.35, m.x * -d1.y + m.y * d1.x); return q.clone().addScaledVector(m, bevel / k); }) : shape;
    let lo = Infinity, hi = -Infinity; for (const q of shape) { const c = grain === 'x' ? q.y : q.x; lo = Math.min(lo, c); hi = Math.max(hi, c); }
    const strip = r.int(0, 7), dv = r(), uv = q => { const c = grain === 'x' ? q.y : q.x, a = grain === 'x' ? q.x : q.y; return board ? [(strip + 0.5 + ((c - lo) / (hi - lo) - 0.5) * 0.92 * Math.min(1, (hi - lo) / 0.19)) / STRIPS, a / size + dv] : [q.x / size + dv, q.y / size]; };
    const faces = THREE.ShapeUtils.triangulateShape(inner, []);
    for (const s of [1, -1]) {
      const A = s > 0 ? label : labelBack, on = !!A, ids = inner.map(q => { const t = uv(q); return this.having(on && b.part === PART.plain ? { part: PART.text } : null, () => this.vert(q.x, q.y, s * depth / 2, 0, 0, s, t[0], t[1], code / 255, on ? ((q.x - A[0]) / (A[2] - A[0]) - 0.5) * s + 0.5 : 0, on ? (q.y - A[1]) / (A[3] - A[1]) : 0)); });
      for (const [a, c, d] of faces) s > 0 ? this.tri(ids[a], ids[c], ids[d]) : this.tri(ids[a], ids[d], ids[c]);
      if (fine) for (let i = 0; i < n; i++) { const j = (i + 1) % n, e = shape[j].clone().sub(shape[i]).normalize(), z0 = s * depth / 2, z1 = s * (depth / 2 - bevel), A = [inner[i], inner[j], shape[j], shape[i]], q = A.map((c, k) => { const t = uv(c), side = k > 1; return this.vert(c.x, c.y, side ? z1 : z0, side ? e.y : 0, side ? -e.x : 0, side ? 0 : s, t[0], t[1], 1); }); s > 0 ? this.quad(q[1], q[0], q[3], q[2]) : this.quad(q[0], q[1], q[2], q[3]); }
    }
    const zb = depth / 2 - (fine ? bevel : 0); for (let i = 0; i < n; i++) { const a = shape[i], c = shape[(i + 1) % n], e = c.clone().sub(a).normalize(), t0 = uv(a), t1 = uv(c), k = depth / size / 2; const q = [[a, zb, t0, k], [a, -zb, t0, -k], [c, -zb, t1, -k], [c, zb, t1, k]].map(([o, z, t, w]) => this.vert(o.x, o.y, z, e.y, -e.x, 0, t[0] + (board ? 0 : w), t[1] + (board ? w * 0.2 : 0), 1)); this.quad(...q); }
    return this;
  }
  /** Like with(), but passes the result on and accepts null. */
  having(o, fn) { if (!o) return fn(); const old = this.b; this.b = { ...old, ...o }; const q = fn(); this.b = old; return q; }

  /** Soft cushion of moss (or lichen) on a surface that faces +y. */
  cushion(x, y, z, radius, height, { rot = 0, squash = 1 } = {}) {
    if (this.lod > 1) return this; const n = this.lod ? 6 : this.coarse ? 7 : 9, sd = this.r.int(0, 999), k = 1 / SIZE[L.moss], ou = this.r(), c = Math.cos(rot), s = Math.sin(rot);
    return this.with({ layer: L.moss, moss: 0 }, () => this.grid(n, this.lod || this.coarse ? 2 : 3, (u, v) => { const a = -u * Math.PI * 2, e = 1 - v, w = radius * (1 + 0.34 * noise3(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0, sd) + 0.26 * noise3(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 5, sd)) * Math.sin(e * Math.PI / 2), px = Math.cos(a) * w, pz = Math.sin(a) * w * squash; return [x + px * c - pz * s, y - 0.012 + (height + 0.012) * Math.cos(e * Math.PI / 2) ** 0.8 * (1 + 0.25 * noise3(px * 30, pz * 30, 3, sd)), z + px * s + pz * c]; }, (u, v) => { const a = -u * Math.PI * 2, w = (1 - v) * radius * 1.15; return [Math.cos(a) * w * k + ou, Math.sin(a) * w * k]; }, { crease: 90 }));
  }

  /** Fallen leaf lying on a surface facing +y, slightly curled. */
  leaf(x, y, z, size, tint, yaw = this.r() * 6.28) {
    if (this.lod) return this; const r = this.r, curl = r.range(0.1, 0.45) * size, lobes = r() < 0.55;
    const out = lobes ? [[0, -0.55], [0.16, -0.22], [0.52, -0.30], [0.30, 0.02], [0.62, 0.34], [0.22, 0.30], [0, 0.78], [-0.22, 0.30], [-0.62, 0.34], [-0.30, 0.02], [-0.52, -0.30], [-0.16, -0.22]] : [[0, -0.75], [0.17, -0.45], [0.27, -0.05], [0.2, 0.36], [0, 0.78], [-0.2, 0.36], [-0.27, -0.05], [-0.17, -0.45]];
    return this.with({ layer: L.cloth, tint, moss: 0, part: PART.plain, age: 0, rough: null }, () => this.at(x, y + 0.004, z, r.gauss() * 0.12, yaw, r.gauss() * 0.12, () => {
      const m = this.mark(), c = this.vert(0, 0, 0, 0, 1, 0, 0, 0), ids = out.map(([a, b]) => this.vert(a * size, curl * (a * a * 1.2 + b * b * 0.35), b * size, 0, 1, 0, a, b, 0));
      for (let i = 0; i < ids.length; i++) { const a = ids[i], b = ids[(i + 1) % ids.length]; this.tri(c, b, a); this.tri(c, a, b); } this.smooth([m[0], this.idx.length], 0); for (let i = m[0]; i < this.p.length / 3; i++) this.n.splice(i * 3, 3, 0, 1, 0);
    }));
  }

  /** Packs everything. Occlusion (colour alpha) is filled in later by occlusion.js. */
  build() {
    const n = this.p.length / 3, g = new THREE.BufferGeometry(), F = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k), idx = this.idx, tan = new Float32Array(n * 3), bit = new Float32Array(n * 3), { p, uv, n: N } = this;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2], x1 = p[b * 3] - p[a * 3], y1 = p[b * 3 + 1] - p[a * 3 + 1], z1 = p[b * 3 + 2] - p[a * 3 + 2], x2 = p[c * 3] - p[a * 3], y2 = p[c * 3 + 1] - p[a * 3 + 1], z2 = p[c * 3 + 2] - p[a * 3 + 2], s1 = uv[b * 2] - uv[a * 2], t1 = uv[b * 2 + 1] - uv[a * 2 + 1], s2 = uv[c * 2] - uv[a * 2], t2 = uv[c * 2 + 1] - uv[a * 2 + 1], d = s1 * t2 - s2 * t1; if (Math.abs(d) < 1e-14) continue; const k = 1 / d;
      for (const q of [a, b, c]) { tan[q * 3] += (x1 * t2 - x2 * t1) * k; tan[q * 3 + 1] += (y1 * t2 - y2 * t1) * k; tan[q * 3 + 2] += (z1 * t2 - z2 * t1) * k; bit[q * 3] += (x2 * s1 - x1 * s2) * k; bit[q * 3 + 1] += (y2 * s1 - y1 * s2) * k; bit[q * 3 + 2] += (z2 * s1 - z1 * s2) * k; }
    }
    const T = new Int8Array(n * 4), Q = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) {
      v0.fromArray(N, i * 3); v1.fromArray(tan, i * 3); v2.fromArray(bit, i * 3); v1.addScaledVector(v0, -v1.dot(v0)); if (v1.lengthSq() < 1e-12) v1.set(Math.abs(v0.y) < 0.9 ? v0.z : 1, 0, Math.abs(v0.y) < 0.9 ? -v0.x : 0); v1.normalize();
      const w = v3.crossVectors(v0, v1).dot(v2) < 0 ? -1 : 1; for (const [A, v, e] of [[Q, v0, 0], [T, v1, w]]) { A[i * 4] = Math.round(v.x * 127); A[i * 4 + 1] = Math.round(v.y * 127); A[i * 4 + 2] = Math.round(v.z * 127); A[i * 4 + 3] = e * 127; }
    }
    const small = (a, scale) => { const q = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) q[i] = clamp(Math.round(a[i] * scale), 0, 255); return q; };
    g.setAttribute('position', F(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); g.setAttribute('tangent', new THREE.BufferAttribute(T, 4, true)); g.setAttribute('uv', F(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(small(this.col, 127.5), 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(this.mat), 4)); g.setAttribute('aTxt', new THREE.BufferAttribute(small(this.txt, 255), 4, true));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); return g;
  }
}
export const triangles = g => g.index.count / 3;
