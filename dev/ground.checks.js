// Checks for the forest floor, run from the console or with shot.mjs --eval "return C.budget()".
import * as THREE from 'three';
import { rng } from '../src/core/rng.js';

const QUADS = 16;

/** What the vertex shader does with the corner points of one patch edge: is every border point fully slid onto the coarser grid? */
function seams(T, cam) {
  const { geometry, uMorph, ground } = T.tree, a = geometry.attributes.aNode.array, nodes = []; for (let i = 0; i < T.tree.n; i++) nodes.push(a.slice(i * 4, i * 4 + 4));
  const slide = (x, z, level) => { const d = Math.hypot(x - cam.x, z - cam.z), r = uMorph.value.x * 2 ** level; return Math.min(1, Math.max(0, (d / r - uMorph.value.y) / (1 - uMorph.value.y))); };
  const at = (x, z) => nodes.find(n => x >= n[0] && x < n[0] + n[2] && z >= n[1] && z < n[1] + n[2]), bad = { open: 0, jump: 0, edges: 0 }, end = ground.x0 + ground.size;
  for (const [x, z, s, l] of nodes) for (const [ex, ez, dx, dz] of [[x - 0.01, z, 0, 1], [x + s + 0.01, z, 0, 1], [x, z - 0.01, 1, 0], [x, z + s + 0.01, 1, 0]]) {
    const o = at(ex + dx * 0.01, ez + dz * 0.01); if (!o || ex < ground.x0 || ez < ground.z0 || ex > end || ez > end) continue; if (Math.abs(o[3] - l) > 1) bad.jump++; if (o[3] !== l + 1) continue; bad.edges++;
    for (let k = 1; k < QUADS; k += 2) { const px = (dx ? x + s * k / QUADS : ex), pz = (dz ? z + s * k / QUADS : ez); if (slide(px, pz, l) < 0.999) { bad.open++; break; } }
    for (let k = 0; k <= QUADS; k += 2) { const px = (dx ? x + s * k / QUADS : ex), pz = (dz ? z + s * k / QUADS : ez); if (slide(px, pz, l + 1) > 0.001) { bad.open++; break; } }
  }
  return bad;
}

export function groundChecks({ lab, terrain: T, layout }) {
  const E = lab.engine, H = T.heightAt, cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.08, 900);
  const look = (x, z, up, yaw, pitch) => { cam.position.set(x, H(x, z) + up, z); cam.rotation.set(pitch, yaw, 0, 'YXZ'); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); T.update(cam); };
  return {
    /** Largest triangle counts, CPU time and open seams over many places of the map. */
    budget(count = 72) {
      const R = rng(3), top = { terrain: 0, debris: 0, perLevel: new Array(7).fill(0), kinds: {} }, ms = [], seam = { open: 0, jump: 0, edges: 0 }, h = layout.size / 2 - 40;
      for (let i = 0; i < count; i++) {
        const x = R.range(-h, h), z = R.range(-h, h), high = i % 6 === 0; look(x, z, high ? R.range(6, 45) : R.range(0.4, 2.5), R() * 6.283, high ? -0.5 : R.range(-0.5, 0.05));
        const t = performance.now(); T.update(cam); ms.push(performance.now() - t); const s = T.stats; top.terrain = Math.max(top.terrain, s.terrain.tris); top.debris = Math.max(top.debris, s.debris.tris); s.terrain.perLevel.forEach((v, k) => { top.perLevel[k] = Math.max(top.perLevel[k], v * QUADS * QUADS * 2); });
        for (const k of T.debris.kinds) k.lists.forEach((l, n) => { const id = `${k.name}:${n}`, o = top.kinds[id] ??= { tris: l.tris, most: 0, cap: l.cap }; o.most = Math.max(o.most, l.n); });
        if (i < 40) { const b = seams(T, cam.position); for (const k in b) seam[k] += b[k]; }
      }
      ms.sort((a, b) => a - b); return { ...top, updateMs: { median: +ms[count >> 1].toFixed(2), p95: +ms[Math.floor(count * 0.95)].toFixed(2) }, seam };
    },
    /** CPU time while driving at 30 m/s: new tiles appear at the front. */
    stream(seconds = 6) { const ms = []; look(0, 0, 1.5, 0, -0.1); const c0 = globalThis.process?.cpuUsage(), frames = seconds * 60; for (let i = 0; i < frames; i++) { cam.position.set(Math.sin(i / 200) * 20, 0, i * 0.5); cam.position.y = H(cam.position.x, cam.position.z) + 1.5; cam.updateMatrixWorld(); const t = performance.now(); T.update(cam); ms.push(performance.now() - t); } const c1 = globalThis.process?.cpuUsage(c0); ms.sort((a, b) => a - b); return { median: ms[ms.length >> 1], p99: ms[Math.floor(ms.length * 0.99)], ...(c1 && { cpuPerFrame: (c1.user + c1.system) / 1000 / frames }) }; },
    /** Two pressed wheel tracks that end in a slide, the way the effects write them. */
    tracks() {
      const n = 768, span = 32, data = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i / n - 0.5) * span, z = (j / n - 0.5) * span, mid = -1.2 - 0.02 * (z + 4) ** 2 * (z > -4 ? 1 : 0), d = Math.min(Math.abs(x - mid - 0.8), Math.abs(x - mid + 0.8)), p = Math.min(1, Math.max(0, (0.17 - d) / 0.05)), k = (j * n + i) * 4; data[k] = p * 230; data[k + 1] = p * Math.min(1, Math.max(0, (z + 1) / 3)) * 230; }
      const t = new THREE.DataTexture(data, n, n); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; E.trackTex.value = t; E.trackRect.value.set(-span / 2, -span / 2, span, span); return 'tracks on';
    },
    dispose() { const m = () => ({ geometries: E.renderer.info.memory.geometries, textures: E.renderer.info.memory.textures, meshes: E.meshes.length, scene: E.scene.children.length }), before = m(); T.dispose(); return { before, after: m() }; },
  };
}
