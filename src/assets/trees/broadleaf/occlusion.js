// Light inside the crown. Leaf cards fill a coarse density grid, short rays through it give for every point
// how much of the surrounding sky is open (ambient occlusion) and from where (bent normal).
import { norm } from './vec.js';

const FINE = 0.24, CELL = 0.36, STEP = 0.4, STEPS = 7; // looks 2.8 m far, wider shade comes from the sky visibility volume of the engine
const DIRS = Array.from({ length: 26 }, (_, i) => { const y = 1 - (i + 0.5) / 26 * 1.55, a = i * 2.399963, q = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * q, y, Math.sin(a) * q]; });
const WEIGHT = DIRS.map(d => 0.3 + 0.7 * Math.max(0, d[1])), WSUM = WEIGHT.reduce((a, b) => a + b, 0);

export class CrownLight {
  constructor(cards, height, radius) {
    this.known = new Map(); this.half = radius + 1.5; this.n = Math.ceil((this.half * 2) / CELL); this.m = Math.ceil((height + 2) / CELL); this.grid = new Float32Array(this.n * this.n * this.m);
    for (const c of cards) { // spread each card over 4 points so big cards do not clump
      const a = (c.size * c.size * 0.55) / 4 / (CELL * CELL * CELL);
      for (let k = 0; k < 4; k++) { const u = (k & 1 ? 0.25 : -0.25) * c.size, v = (k & 2 ? 0.75 : 0.25) * c.size; this._splat(c.p[0] + c.right[0] * u + c.t[0] * v, c.p[1] + c.right[1] * u + c.t[1] * v, c.p[2] + c.right[2] * u + c.t[2] * v, a); }
    }
  }
  _splat(x, y, z, a) {
    const fx = (x + this.half) / CELL - 0.5, fy = (y + 1) / CELL - 0.5, fz = (z + this.half) / CELL - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    for (let k = 0; k < 8; k++) { const i = ix + (k & 1), j = iy + ((k >> 1) & 1), l = iz + (k >> 2); if (i < 0 || j < 0 || l < 0 || i >= this.n || j >= this.m || l >= this.n) continue; this.grid[(j * this.n + l) * this.n + i] += a * (1 - Math.abs(fx - i)) * (1 - Math.abs(fy - j)) * (1 - Math.abs(fz - l)); }
  }
  _at(x, y, z) { const i = Math.floor((x + this.half) / CELL), j = Math.floor((y + 1) / CELL), l = Math.floor((z + this.half) / CELL); return i < 0 || j < 0 || l < 0 || i >= this.n || j >= this.m || l >= this.n ? 0 : this.grid[(j * this.n + l) * this.n + i]; }
  /** -> { ao: 0..1, bent: unit vector }. Points in the same quarter metre share one answer, neighbouring cards overlap a lot. */
  sample(p, strength = 0.5) {
    const q = p.map(v => Math.round(v / FINE)), key = ((q[0] + 512) * 1048576 + (q[1] + 512) * 1024 + q[2] + 512) * 128 + Math.round(strength * 100); let l = this.known.get(key);
    if (!l) this.known.set(key, l = this._trace(q[0] * FINE, q[1] * FINE, q[2] * FINE, strength)); return l;
  }
  _trace(x, y, z, strength) {
    let ao = 0, bx = 0, by = 0, bz = 0;
    for (let k = 0; k < DIRS.length; k++) {
      const d = DIRS[k]; let tau = 0; for (let s = 0; s < STEPS; s++) { const t = 0.3 + s * STEP; tau += this._at(x + d[0] * t, y + d[1] * t, z + d[2] * t) * (1 - (s / STEPS) * 0.6); }
      const T = Math.exp(-tau * STEP * strength) * WEIGHT[k]; ao += T; bx += d[0] * T; by += d[1] * T; bz += d[2] * T;
    }
    return { ao: ao / WSUM, bent: norm([bx, by, bz]) };
  }
}
