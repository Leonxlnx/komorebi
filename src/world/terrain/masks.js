// Data textures of the world for the ground: masks from the layout, broad noise, and the fine height grid every shader stands on.
import * as THREE from 'three';
import { tileFbm, tileNoise } from '../layout/noise.js';

/** The 0.5 m grid everybody stands on. Uses the one that is already on the GPU when the world has uploaded it. Ruts are only
 *  shaded: the physics does not know them, and wheels must not hover over a groove. */
export function buildGround(layout, uploaded = null, cell = 0.5) {
  const size = layout.size, n = Math.round(size / cell) + 1, x0 = -size / 2, z0 = -size / 2, at = layout.terrainAt || layout.heightAt; if (uploaded?.image?.width === n) return { data: uploaded.image.data, n, x0, z0, size, shared: true };
  const data = new Float32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = x0 + i * cell, z = z0 + j * cell; data[k] = at(x, z); }
  return { data, n, x0, z0, size };
}

/** Bilinear height from the grid that is on the GPU, so placed things sit exactly on the drawn surface. */
export function groundSampler({ data, n, x0, z0, size }) {
  const inv = (n - 1) / size;
  return (x, z) => {
    const gx = Math.min(n - 1.001, Math.max(0, (x - x0) * inv)), gz = Math.min(n - 1.001, Math.max(0, (z - z0) * inv)), i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * n + i;
    return (data[k] * (1 - fx) + data[k + 1] * fx) * (1 - fz) + (data[k + n] * (1 - fx) + data[k + n + 1] * fx) * fz;
  };
}

const finish = (t, { repeat = false, aniso = 1 } = {}) => { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };

/** Array texture: layer 0 roadmap, layer 1 groundmap. */
export function maskTexture({ size, roadmap, groundmap }) {
  const all = new Uint8Array(size * size * 8); all.set(roadmap, 0); all.set(groundmap, size * size * 4);
  return finish(new THREE.DataArrayTexture(all, size, size, 2));
}

/** 1 m channels: r asphalt, g needle share (cedar crowns above), b water, a sandy apron. */
export function extraTexture(layout) {
  const { extra, extraSize: n } = layout.masks, out = new Uint8Array(extra), needle = needleShare(layout);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[(j * n + i) * 4 + 1] = needle((i + 0.5) / n, (j + 0.5) / n) * 255;
  return finish(new THREE.DataTexture(out, n, n));
}

/** How much of the litter comes from cedars, 0..1 at map coordinates 0..1. */
export function needleShare(layout) {
  const z = layout.zones; if (!z?.weights) return () => 0.35;
  const n = z.size, c = z.weights[z.id.cedar], s = z.weights[z.id.shrine], r = z.weights[z.id.ridge];
  return (u, v) => { const x = Math.min(n - 1.001, u * (n - 1)), y = Math.min(n - 1.001, v * (n - 1)), i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * n + i, g = q => c[q] + (s?.[q] || 0) * 0.8 + (r?.[q] || 0) * 0.45; return Math.min(1, (g(k) * (1 - fx) + g(k + 1) * fx) * (1 - fy) + (g(k + n) * (1 - fx) + g(k + n + 1) * fx) * fy); };
}

/** Tiling noise for large-scale variation: r broad fbm, g medium fbm, b clumps, a fine speckle. */
export function macroTexture(seed = 5) {
  const n = 512, a = tileFbm(n, 4, 5, seed), b = tileFbm(n, 11, 4, seed + 1), c = tileFbm(n, 7, 3, seed + 2), d = tileNoise(n, 128, seed + 3), out = new Uint8Array(n * n * 4), q = (v, k) => Math.max(0, Math.min(255, (v * k * 0.5 + 0.5) * 255));
  for (let i = 0; i < n * n; i++) { out[i * 4] = q(a[i], 1.5); out[i * 4 + 1] = q(b[i], 1.4); out[i * 4 + 2] = q(1 - Math.abs(c[i]) * 4, 1); out[i * 4 + 3] = q(d[i], 1); }
  return finish(new THREE.DataTexture(out, n, n), { repeat: true });
}

/** CPU view of the masks for placing things. out: core, rim, rut, edge (m), litter, moss, rock, wet. */
export function maskSampler({ size, cell, roadmap, groundmap }, half) {
  return (x, z, out) => {
    const i = Math.min(size - 1, Math.max(0, Math.floor((x + half) / cell))), j = Math.min(size - 1, Math.max(0, Math.floor((z + half) / cell))), k = (j * size + i) * 4;
    out.core = roadmap[k] / 255; out.rim = roadmap[k + 1] / 255; out.rut = roadmap[k + 2] / 255; out.edge = roadmap[k + 3] / 255 * 32 - 8;
    out.litter = groundmap[k] / 255; out.moss = groundmap[k + 1] / 255; out.rock = groundmap[k + 2] / 255; out.wet = groundmap[k + 3] / 255; return out;
  };
}
