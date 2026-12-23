// Fine ground bumps that only the suspension feels: two octaves of smooth value noise on a small repeating grid.
// They only go down, so the drawn tyre never floats above the visible ground.
import { rng } from '../../core/rng.js';

const N = 128, MASK = N - 1, grid = new Float32Array(N * N);
{ const random = rng(11); for (let i = 0; i < N * N; i++) grid[i] = random.range(-1, 1); }

const OCTAVES = Float64Array.of(0.23, 0.020, 0.61, 0.012); // frequency in 1/m, height in m
const DEPTH = OCTAVES[1] + OCTAVES[3];

// Height offset in metres below the wheel, for its contact point (hx, hz) and the roughness of the ground there.
export function bumpBelow(wheel) {
  if (wheel.rough < 0.01) return 0;
  let sum = -DEPTH;
  for (let o = 0; o < 4; o += 2) {
    const x = wheel.hx * OCTAVES[o], z = wheel.hz * OCTAVES[o], i = Math.floor(x), j = Math.floor(z);
    let u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = (j & MASK) * N, b = ((j + 1) & MASK) * N, l = i & MASK, r = (i + 1) & MASK;
    const near = grid[a + l] + (grid[a + r] - grid[a + l]) * u, far = grid[b + l] + (grid[b + r] - grid[b + l]) * u;
    sum += OCTAVES[o + 1] * (near + (far - near) * v);
  }
  return wheel.rough * sum;
}
