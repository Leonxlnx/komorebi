// Geometry builder for plants. Everything a plant consists of (leaves, stems, blades) goes into one mesh,
// so a plant costs one draw call per level of detail. Attributes are packed to 28 bytes per vertex.
//   uv      cell of the atlas            tangent.xyz  direction of +u
//   tangent.w  atlas layer / 127. Layer 0 (blades, stalks, stems): 0 for round stems, flat strips hold minus their half width in 0.1 mm
//   color   r random per leaf, g ambient occlusion, b flexibility (0 root .. 1 loose tip), a wind phase
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const UP = Object.freeze(V(0, 1, 0));
const _a = V(), _b = V(), _n = V(), _t = V(), _p = V();

/** Direction from azimuth and elevation. */
export const polar = (az, el, r = 1) => V(Math.cos(az) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(az) * Math.cos(el) * r);

/** Right-handed card frame around a growth direction: side = +u, dir = +v, normal = upper face. */
export function frame(dir, up = UP) {
  const d = dir.clone().normalize(), s = V().crossVectors(d, up);
  if (s.lengthSq() < 1e-5) s.crossVectors(d, V(0.3, 0, 1));
  s.normalize();
  return { dir: d, side: s, normal: V().crossVectors(s, d) };
}
/** Turns a frame around its growth direction. */
export function roll(f, a) {
  const c = Math.cos(a), s = Math.sin(a), side = f.side.clone().multiplyScalar(c).addScaledVector(f.normal, s);
  return { dir: f.dir, side, normal: V().crossVectors(side, f.dir) };
}

export class PlantMesh {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.tan = []; this.idx = []; }
  get triangles() { return this.idx.length / 3; }

  vert(p, n, t, u, v, layer, k) {
    this.pos.push(p.x, p.y, p.z); this.nrm.push(n.x, n.y, n.z); this.uv.push(u, v); this.tan.push(t.x, t.y, t.z, layer);
    this.col.push(k.tint, k.ao, k.flex, k.phase);
    return this.pos.length / 3 - 1;
  }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }

  /**
   * Ribbon along a path. path: [{ p, side, normal, w (half width), ao, flex }]
   * cell: atlas cell, wide: 1 or 2 quads across, fold: height of the edges relative to the half width (negative = roof shape),
   * puff: how far edge normals lean outwards, v0/v1: part of the cell that is used, tip: close the last segment to a point
   */
  ribbon(path, cell, { wide = 1, fold = 0, puff = 0.25, tint = 0.5, phase = 0, v0 = 0, v1 = 1, tip = false } = {}) {
    const cols = wide === 2 ? [-1, 0, 1] : [-1, 1], n = path.length; let prev = null;
    for (let i = 0; i < n; i++) {
      const q = path[i], f = i / (n - 1), v = cell.v0 + (cell.v1 - cell.v0) * (v0 + (v1 - v0) * (q.v ?? f)), k = { tint, ao: q.ao ?? 1, flex: q.flex ?? 0, phase }, layer = cell.layer || -Math.min(127, Math.max(1, Math.round(q.w * 1e4)));
      if (tip && i === n - 1) {
        const a = this.vert(q.p, q.normal, q.side, (cell.u0 + cell.u1) / 2, v, layer, k);
        for (let j = 0; j + 1 < cols.length; j++) this.idx.push(prev[j], prev[j + 1], a);
        return;
      }
      const row = cols.map(x => {
        _p.copy(q.p).addScaledVector(q.side, x * q.w); if (x) _p.addScaledVector(q.normal, fold * q.w);
        _n.copy(q.normal).addScaledVector(q.side, x * (puff - fold * 0.8)).normalize();
        _t.copy(q.side).addScaledVector(_n, -_n.dot(q.side)).normalize();
        return this.vert(_p, _n, _t, x < 0 ? cell.u0 : x > 0 ? cell.u1 : (cell.u0 + cell.u1) / 2, v, layer, k);
      });
      if (prev) for (let j = 0; j + 1 < row.length; j++) this.quad(prev[j], prev[j + 1], row[j + 1], row[j]);
      prev = row;
    }
  }

  /**
   * One leaf: starts at base, grows along fr.dir and bends towards the ground by curl (radians over its length).
   * width is the half width of the card. The outline comes from the atlas, v0 cuts off the lower part of the cell.
   */
  leaf(base, fr, length, width, cell, { segs = 2, wide = 1, fold = 0, curl = 0.4, tint = 0.5, ao = 1, ao1 = ao, flex = 0, flex1 = flex, phase = 0, puff = 0.25, soft = null, v0 = 0 } = {}) {
    const path = [], d = fr.dir.clone(), nn = fr.normal.clone(), p = base.clone(), step = length / segs;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs, normal = soft ? nn.clone().lerp(soft, 0.6).normalize() : nn.clone();
      path.push({ p: p.clone(), side: fr.side, normal, w: width, ao: ao + (ao1 - ao) * f, flex: flex + (flex1 - flex) * f });
      if (i === segs) break;
      const a = (curl / segs) * (0.5 + f), c = Math.cos(a), s = Math.sin(a);
      _a.copy(d); d.multiplyScalar(c).addScaledVector(nn, -s); nn.multiplyScalar(c).addScaledVector(_a, s);
      p.addScaledVector(d, step);
    }
    this.ribbon(path, cell, { wide, fold, tint, phase, puff, v0 });
    return p;
  }

  /** Card around a centre with a raised or lowered middle, for whorls of leaves seen from above. size = half edge length */
  cap(p, fr, size, cell, { lift = 0.2, tint = 0.5, ao = 1, flex = 0, phase = 0, soft = null, puff = 0.45 } = {}) {
    const k = { tint, ao, flex, phase }, mid = soft ? fr.normal.clone().lerp(soft, 0.5).normalize() : fr.normal, um = (cell.u0 + cell.u1) / 2, vm = (cell.v0 + cell.v1) / 2;
    const c = this.vert(_p.copy(p).addScaledVector(fr.normal, lift * size), mid, fr.side, um, vm, cell.layer, k);
    const e = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { _p.copy(p).addScaledVector(fr.side, x * size).addScaledVector(fr.dir, y * size); _n.copy(mid).addScaledVector(fr.side, x * puff).addScaledVector(fr.dir, y * puff).normalize(); return this.vert(_p, _n, fr.side, x < 0 ? cell.u0 : cell.u1, y < 0 ? cell.v0 : cell.v1, cell.layer, k); });
    for (let j = 0; j < 4; j++) this.idx.push(c, e[j], e[(j + 1) % 4]);
  }

  /** Round stem. path: [{ p, r, ao, flex }] */
  tube(path, cell, { sides = 3, tint = 0.5, phase = 0, turns = 1, vScale = 1 } = {}) {
    let prev = null, len = 0; const uw = cell.u1 - cell.u0;
    for (let i = 0; i < path.length; i++) {
      const q = path[i]; _t.copy(path[Math.min(i + 1, path.length - 1)].p).sub(path[Math.max(i - 1, 0)].p).normalize();
      _a.set(1, 0, 0.17).cross(_t).normalize(); _b.crossVectors(_t, _a); if (i) len += q.p.distanceTo(path[i - 1].p);
      const row = [];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * 6.28318, c = Math.cos(a), s = Math.sin(a);
        _n.copy(_a).multiplyScalar(c).addScaledVector(_b, s); _p.copy(q.p).addScaledVector(_n, q.r);
        const tan = V().copy(_a).multiplyScalar(-s).addScaledVector(_b, c);
        // the strip mirrors in u and v, so the seam never shows and the cell never has to repeat
        const u = cell.u0 + uw * tri((j / sides) * turns), v = cell.v0 + (cell.v1 - cell.v0) * tri(len * vScale);
        row.push(this.vert(_p, _n, tan, u, v, cell.layer, { tint, ao: q.ao ?? 1, flex: q.flex ?? 0, phase }));
      }
      if (prev) for (let j = 0; j < sides; j++) this.quad(prev[j], prev[j + 1], row[j + 1], row[j]);
      prev = row;
    }
  }

  /** Packs the arrays. Returns { geometry, radius, height, triangles }. */
  build() {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3, P = this.pos;
    const i8 = (src, size, f) => { const a = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) a[i * 4 + j] = Math.max(-127, Math.min(127, Math.round(f(src[i * size + j], j)))); return new THREE.BufferAttribute(a, 4, true); };
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', i8(this.nrm, 3, v => v * 127));
    g.setAttribute('tangent', i8(this.tan, 4, (v, j) => (j === 3 ? v : v * 127)));
    g.setAttribute('uv', new THREE.BufferAttribute(Uint16Array.from(this.uv, v => Math.round(Math.max(0, Math.min(1, v)) * 65535)), 2, true));
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.col, v => Math.round(Math.max(0, Math.min(1, v)) * 255)), 4, true));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    let r = 0, h = 0; for (let i = 0; i < n; i++) { r = Math.max(r, Math.hypot(P[i * 3], P[i * 3 + 2])); h = Math.max(h, P[i * 3 + 1]); }
    g.boundingSphere = new THREE.Sphere(V(0, h / 2, 0), Math.hypot(r, h));
    return { geometry: g, radius: r, height: h, triangles: this.triangles };
  }
}
const tri = x => 1 - Math.abs((x % 2) - 1);

/** Smooth curve through a few points (Catmull-Rom), sampled at n + 1 places. */
export function curve(points, n) { return new THREE.CatmullRomCurve3(points, false, 'centripetal').getPoints(n); }
export { V };
