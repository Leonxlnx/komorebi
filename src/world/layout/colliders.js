// Static 2D collision: capsules (a circle is a capsule without length) and oriented boxes in a uniform grid.
import { clamp } from '../../core/rng.js';
import { HALF, WORLD } from './design.js';

const CELL = 4, CELLS = WORLD / CELL;
export const COLLIDER_TYPES = ['tree', 'bamboo', 'rock', 'log', 'post', 'fence', 'rail', 'stone', 'building', 'border'];
export const BORDER = 474; // m from the centre, the last forest rows stand behind it

export function createColliders() {
  const shapes = []; // capsule: [0, type, x0, z0, x1, z1, r], box: [1, type, x, z, halfX, halfZ, rot]
  const type = Object.fromEntries(COLLIDER_TYPES.map((n, i) => [n, i]));
  let P, start, items;

  const api = {
    types: COLLIDER_TYPES,
    circle: (t, x, z, r) => { shapes.push([0, type[t], x, z, x, z, r]); },
    capsule: (t, x0, z0, x1, z1, r) => { shapes.push([0, type[t], x0, z0, x1, z1, r]); },
    box: (t, x, z, hx, hz, rot) => { shapes.push([1, type[t], x, z, hx, hz, rot]); },
    get count() { return shapes.length; },
    get data() { return P; }, // 7 floats per shape, for debug drawing

    /** Freezes the list into typed arrays and builds the grid. */
    build() {
      const n = shapes.length;
      P = new Float32Array(n * 7); start = new Uint32Array(CELLS * CELLS + 1);
      const span = new Int16Array(n * 4);
      for (let i = 0; i < n; i++) {
        const s = shapes[i];
        P.set(s, i * 7);
        let x0, x1, z0, z1;
        if (s[0] === 0) { x0 = Math.min(s[2], s[4]) - s[6]; x1 = Math.max(s[2], s[4]) + s[6]; z0 = Math.min(s[3], s[5]) - s[6]; z1 = Math.max(s[3], s[5]) + s[6]; }
        else { const c = Math.abs(Math.cos(s[6])), q = Math.abs(Math.sin(s[6])), ex = s[4] * c + s[5] * q, ez = s[4] * q + s[5] * c; x0 = s[2] - ex; x1 = s[2] + ex; z0 = s[3] - ez; z1 = s[3] + ez; }
        const k = i * 4, cell = v => clamp(Math.floor((v + HALF) / CELL), 0, CELLS - 1);
        span[k] = cell(x0); span[k + 1] = cell(x1); span[k + 2] = cell(z0); span[k + 3] = cell(z1);
        for (let b = span[k + 2]; b <= span[k + 3]; b++) for (let a = span[k]; a <= span[k + 1]; a++) start[b * CELLS + a + 1]++;
      }
      for (let c = 0; c < CELLS * CELLS; c++) start[c + 1] += start[c];
      items = new Uint32Array(start[CELLS * CELLS]);
      const fill = start.slice();
      for (let i = 0; i < n; i++) { const k = i * 4; for (let b = span[k + 2]; b <= span[k + 3]; b++) for (let a = span[k]; a <= span[k + 1]; a++) items[fill[b * CELLS + a]++] = i; }
    },

    /** Deepest contact of a circle: out = { nx, nz, depth, type, index } or null. The normal points away from the obstacle. */
    collide(x, z, r, out = {}) {
      let depth = 0, nx = 0, nz = 0, hit = -1, kind = 0;
      const a0 = clamp(Math.floor((x - r + HALF) / CELL), 0, CELLS - 1), a1 = clamp(Math.floor((x + r + HALF) / CELL), 0, CELLS - 1);
      const b0 = clamp(Math.floor((z - r + HALF) / CELL), 0, CELLS - 1), b1 = clamp(Math.floor((z + r + HALF) / CELL), 0, CELLS - 1);
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
        const c = b * CELLS + a;
        for (let q = start[c]; q < start[c + 1]; q++) {
          const i = items[q], k = i * 7, px = P[k + 2], pz = P[k + 3];
          if (P[k] === 0) {
            const ex = P[k + 4] - px, ez = P[k + 5] - pz, l2 = ex * ex + ez * ez;
            const t = l2 > 0 ? clamp(((x - px) * ex + (z - pz) * ez) / l2) : 0;
            const dx = x - px - ex * t, dz = z - pz - ez * t, reach = r + P[k + 6], d2 = dx * dx + dz * dz;
            if (d2 >= reach * reach) continue;
            const d = Math.sqrt(d2);
            if (reach - d > depth) { depth = reach - d; hit = i; kind = P[k + 1]; if (d > 1e-6) { nx = dx / d; nz = dz / d; } else { nx = 1; nz = 0; } }
          } else {
            // Box in its own frame, rot turns like a heading: local z = (sin, cos).
            const cs = Math.cos(P[k + 6]), sn = Math.sin(P[k + 6]), dx = x - px, dz = z - pz, hx = P[k + 4], hz = P[k + 5];
            const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, qx = clamp(lx, -hx, hx), qz = clamp(lz, -hz, hz);
            let ox = lx - qx, oz = lz - qz, d = Math.hypot(ox, oz), pen = r - d;
            if (pen <= 0) continue;
            if (d > 1e-6) { ox /= d; oz /= d; }
            else if (hx - Math.abs(lx) < hz - Math.abs(lz)) { pen = r + hx - Math.abs(lx); ox = Math.sign(lx) || 1; oz = 0; }
            else { pen = r + hz - Math.abs(lz); ox = 0; oz = Math.sign(lz) || 1; }
            if (pen > depth) { depth = pen; hit = i; kind = P[k + 1]; nx = ox * cs + oz * sn; nz = -ox * sn + oz * cs; }
          }
        }
      }
      const bx = Math.abs(x) + r - BORDER, bz = Math.abs(z) + r - BORDER;
      if (bx > depth) { depth = bx; nx = -Math.sign(x); nz = 0; kind = type.border; hit = -1; }
      if (bz > depth) { depth = bz; nx = 0; nz = -Math.sign(z); kind = type.border; hit = -1; }
      if (depth <= 0) return null;
      out.nx = nx; out.nz = nz; out.depth = depth; out.type = COLLIDER_TYPES[kind]; out.index = hit;
      return out;
    },
  };
  return api;
}
