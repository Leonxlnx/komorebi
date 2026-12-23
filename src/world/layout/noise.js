// Tiling gradient noise baked into small tables. Looking a value up is far cheaper than hashing per pixel.
import { hash2 } from '../../core/rng.js';

const TAU = Math.PI * 2;
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

/** Periodic gradient noise, `cells` lattice cells across `size` pixels, values about -1..1. */
export function tileNoise(size, cells, seed) {
  const gx = new Float32Array(cells * cells), gy = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const a = hash2(i, j, seed) * TAU;
    gx[j * cells + i] = Math.cos(a); gy[j * cells + i] = Math.sin(a);
  }
  const lo = new Uint16Array(size), hi = new Uint16Array(size), fr = new Float32Array(size), fd = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const p = i * cells / size, c = Math.floor(p);
    lo[i] = c; hi[i] = (c + 1) % cells; fr[i] = p - c; fd[i] = fade(p - c);
  }
  const out = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    const r0 = lo[j] * cells, r1 = hi[j] * cells, fy = fr[j], v = fd[j];
    for (let i = 0; i < size; i++) {
      const a = lo[i], b = hi[i], fx = fr[i], u = fd[i];
      const n00 = gx[r0 + a] * fx + gy[r0 + a] * fy, n10 = gx[r0 + b] * (fx - 1) + gy[r0 + b] * fy;
      const n01 = gx[r1 + a] * fx + gy[r1 + a] * (fy - 1), n11 = gx[r1 + b] * (fx - 1) + gy[r1 + b] * (fy - 1);
      const x0 = n00 + (n10 - n00) * u, x1 = n01 + (n11 - n01) * u;
      out[j * size + i] = (x0 + (x1 - x0) * v) * 1.5;
    }
  }
  return out;
}

/** Sum of octaves, normalised to about -1..1. `size` has to be a power of two. */
export function tileFbm(size, cells, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const n = tileNoise(size, cells << o, seed + o * 31);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

/** Bilinear lookup with wrap. Coordinates are in pixels. */
export function tileAt(tile, size, x, y) {
  const m = size - 1, xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf;
  const x0 = xf & m, x1 = (xf + 1) & m, y0 = (yf & m) * size, y1 = ((yf + 1) & m) * size;
  const a = tile[y0 + x0], b = tile[y0 + x1], c = tile[y1 + x0], d = tile[y1 + x1];
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
