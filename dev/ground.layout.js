// Stand-in world in the format of src/world/layout.js: a lane along z, litter, gravel shoulder, ruts, a grass patch, a wet hollow, a stony bank.
import { fbm2, smoothstep, clamp } from '../src/core/rng.js';

export function standInLayout(size = 256) {
  const half = size / 2, wander = z => Math.sin(z / 19) * 0.35, spot = (x, z, cx, cz, r) => 1 - smoothstep(r * 0.45, r, Math.hypot(x - cx, z - cz));
  const heightAt = (x, z) => fbm2(x * 0.02 + 9, z * 0.02 + 5, 4, 3) * 9 * smoothstep(3, 34, Math.abs(x)) + fbm2(x * 0.16, z * 0.16, 2, 8) * 0.5 * smoothstep(2.6, 7, Math.abs(x)) - spot(x, z, 9, 21, 5) * 0.55 + spot(x, z, 10, -20, 7) * 1.5;
  const n = size * 2, roadmap = new Uint8Array(n * n * 4), groundmap = new Uint8Array(n * n * 4), extra = new Uint8Array(size * size * 4);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    const x = -half + (i + 0.5) / 2, z = -half + (j + 0.5) / 2, lat = x - wander(z), e = Math.abs(lat) - 3, a = fbm2(x * 0.33, z * 0.33, 2, 31) - 0.5, b = fbm2(x * 0.09, z * 0.09, 3, 32) - 0.5, en = e + a * 1.3;
    const core = 1 - smoothstep(-0.55, 0.35, en), rim = smoothstep(-1.3, -0.1, en) * (1 - smoothstep(0.5, 2.1, en + b)) * smoothstep(-6, 10, z + x * 2), rut = Math.exp(-(((Math.abs(lat) - 0.84) / 0.24) ** 2)) * core * 0.8;
    const drift = Math.exp(-(((e - 0.7) / 1.5) ** 2)), mid = Math.exp(-((lat / 0.42) ** 2)), grass = spot(x, z, -8, 21, 6.5), wet = spot(x, z, 9, 21, 6), rock = spot(x, z, 10, -20, 7);
    roadmap[k] = core * 255; roadmap[k + 1] = rim * 255; roadmap[k + 2] = rut * 255; roadmap[k + 3] = clamp((e + 8) / 32) * 255;
    const lit = clamp(0.86 + a * 0.6 + b * 0.8 - grass * 0.75 - rock * 0.4), laneLit = clamp(0.1 + (a + 0.5) * 0.4 + drift * 0.55 + mid * 0.16 - rut * 0.4);
    groundmap[k] = clamp(lit * (1 - core) + laneLit * core + drift * 0.3 * (1 - core)) * 255; groundmap[k + 1] = clamp((0.25 + b * 0.8 + grass * 0.7 + wet * 0.3) * (1 - core) + core * mid * 0.15) * 255;
    groundmap[k + 2] = clamp(0.06 + rock * 0.9) * (1 - core) * 255; groundmap[k + 3] = clamp(0.2 + b * 0.3 + wet * 0.8) * (1 - core * 0.5) * 255;
  }
  return { size, half, heightAt, terrainAt: heightAt, masks: { size: n, cell: 0.5, roadmap, groundmap, extra, extraSize: size } };
}
