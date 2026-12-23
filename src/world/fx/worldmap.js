// Small world map for the effects, 1 m per texel: r = leaf litter, g = open water nearby, b = lane, a = hollow: how much higher the ground around is.
import * as THREE from 'three';

/** 0..1 per cell of a coarse grid, 1 = the ground 12 to 24 m around lies 1.6 m or more above this place. */
function hollows(heightAt, n, step, half) {
  const at = (i, j) => Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i)), h = new Float32Array(n * n), out = new Float32Array(n * n), ring = [];
  for (const r of [12 / step, 24 / step]) for (let k = 0; k < 8; k++) ring.push([Math.round(Math.cos(k * Math.PI / 4) * r), Math.round(Math.sin(k * Math.PI / 4) * r)]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = heightAt((i + 0.5) * step - half, (j + 0.5) * step - half);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let sum = 0; for (const [x, y] of ring) sum += h[at(i + x, j + y)]; const t = Math.min(1, Math.max(0, (sum / 16 - h[j * n + i]) / 1.6)); out[j * n + i] = t * t * (3 - 2 * t); }
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; return (out[at(i, j)] * (1 - f) + out[at(i + 1, j)] * f) * (1 - g) + (out[at(i, j + 1)] * (1 - f) + out[at(i + 1, j + 1)] * f) * g; };
}

export function createWorldMap(layout) {
  const m = layout?.masks, n = m ? m.extraSize || 1024 : 4, d = new Uint8Array(n * n * 4), size = layout?.size || 1024;
  if (m) {
    const k = m.size / n, heightAt = layout.terrainAt || layout.heightAt, c = 256, low = heightAt ? hollows(heightAt, c, size / c, size / 2) : () => 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 4, q = (Math.floor((j + 0.5) * k) * m.size + Math.floor((i + 0.5) * k)) * 4;
      d[o] = m.groundmap[q]; d[o + 1] = m.extra ? m.extra[o + 2] : 0; d[o + 2] = m.roadmap[q]; d[o + 3] = 255 * low((i + 0.5) * c / n - 0.5, (j + 0.5) * c / n - 0.5);
    }
  } else for (let i = 0; i < d.length; i += 4) d[i] = 200;
  const t = new THREE.DataTexture(d, n, n); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return { texture: t, rect: new THREE.Vector4(-size / 2, -size / 2, size, size), dispose() { t.dispose(); } };
}
