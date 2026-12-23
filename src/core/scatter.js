// Instanced vegetation and debris. Instances live in a grid; every frame the visible cells are copied into per-LOD draw lists.
// Shadow cascades and the reflection probe get their own lists, because they see other parts of the forest.
import * as THREE from 'three';
import { G } from './globals.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER } from './layers.js';

const CELL = 16, HALF = 1024, GRID = (HALF * 2) / CELL; // covers -1024..1024
class List { // one growing instance buffer shared by all parts of a LOD
  constructor(cap) { this.data = new Float32Array(cap * 8); this.buf = new THREE.InstancedInterleavedBuffer(this.data, 8); this.buf.setUsage(THREE.DynamicDrawUsage); this.n = 0; this.cap = cap; this.meshes = []; }
  begin() { this.n = 0; }
  push(src, i, cnt) { if (this.n + cnt > this.cap) cnt = this.cap - this.n; if (cnt <= 0) return; this.data.set(src.subarray(i * 8, (i + cnt) * 8), this.n * 8); this.n += cnt; }
  end() { this.buf.clearUpdateRanges(); if (this.n) { this.buf.addUpdateRange(0, this.n * 8); this.buf.needsUpdate = true; } for (const m of this.meshes) { m.geometry.instanceCount = this.n; m.visible = this.n > 0; } }
  mesh(geometry, material, layer) {
    const g = new THREE.InstancedBufferGeometry(); g.index = geometry.index; for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.buf, 4, 4)); g.instanceCount = 0;
    const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.matrixAutoUpdate = false; m.layers.set(layer); this.meshes.push(m); return m;
  }
}
/** Kinds with the same surface and the same ranges as one species: all geometries in one, every vertex and every instance knows its kind. Costs some vertices, saves a draw call per kind, part, range and pass. */
function merged(kinds) {
  const joined = new Map(), join = sets => { const k = sets.map(s => s.name).join('|'); if (!joined.has(k)) joined.set(k, sets[0].family.join(sets)); return joined.get(k); };
  const tag = (g, k) => { const o = new THREE.BufferGeometry(); o.setIndex(g.index); for (const n in g.attributes) o.setAttribute(n, g.attributes[n]); o.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return o; };
  const same = kinds.every(o => o.lods.every((l, i) => l.parts.every((p, j) => { const a = p.geometry, b = kinds[0].lods[i].parts[j].geometry; return !a.index === !b.index && Object.keys(a.attributes).sort().join() === Object.keys(b.attributes).sort().join() && Object.keys(a.attributes).every(n => !a.attributes[n].isInterleavedBufferAttribute && a.attributes[n].array.constructor === b.attributes[n].array.constructor && a.attributes[n].normalized === b.attributes[n].normalized); }))); if (!same) return null;
  const lods = kinds[0].lods.map((l, i) => ({ ...l, parts: l.parts.map((p, j) => ({ geometry: mergeGeometries(kinds.map((o, k) => tag(o.lods[i].parts[j].geometry, k)), false), material: join(kinds.map(o => o.lods[i].parts[j].material)) })) }));
  const all = new Float32Array(kinds.reduce((a, o) => a + o.instances.length, 0)); let at = 0; kinds.forEach((o, k) => { all.set(o.instances, at); for (let i = at + 7; i < at + o.instances.length; i += 8) all[i] = k + Math.min(0.9999, Math.max(0, all[i])); at += o.instances.length; });
  return { ...kinds[0], name: kinds.map(o => o.name).join('+'), radius: Math.max(...kinds.map(o => o.radius)), height: Math.max(...kinds.map(o => o.height)), lods, instances: all, cap: kinds[0].lods.map((l, i) => kinds.reduce((a, o) => a + (o.cap?.[i] ?? o.instances.length / 8), 0)) };
}
export class Scatter {
  constructor(engine) { this.engine = engine; this.species = []; this.frustum = new THREE.Frustum(); this.m4 = new THREE.Matrix4(); this.sph = new THREE.Sphere(); this.stats = { instances: 0, tris: 0 }; }
  /**
   * add({ name, instances: Float32Array of 8 per instance (x,y,z,scale, yaw,leanX,leanZ,seed), radius, height (bounds at scale 1),
   *   lods: [{ parts: [{ geometry, material(set) }], dist }],  // dist = end of the LOD range in metres, last one = draw distance
   *   fade: 0.12 (relative width of the cross fade), shadow: { lods: [1,2,2] } (LOD per cascade, null skips it) | null, probe: { lod: 2, dist: 60 } | null,
   *   cap: [per LOD capacity], lodScale: true (range follows the quality setting) })
   */
  add(o) {
    if (this.stock) { this.stock.push(o); return null; }
    const n = o.instances.length / 8, sp = { fade: 0.14, lodScale: true, ...o, n }; const cells = new Map();
    for (let i = 0; i < n; i++) { const cx = Math.floor((o.instances[i * 8] + HALF) / CELL), cz = Math.floor((o.instances[i * 8 + 2] + HALF) / CELL), k = cz * GRID + cx; let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(i); }
    const sorted = new Float32Array(n * 8); let at = 0; sp.cells = [];
    for (const [k, idx] of cells) { const s = at; let y0 = 1e9, y1 = -1e9, ms = 0; for (const i of idx) { sorted.set(o.instances.subarray(i * 8, i * 8 + 8), at * 8); y0 = Math.min(y0, o.instances[i * 8 + 1]); y1 = Math.max(y1, o.instances[i * 8 + 1]); ms = Math.max(ms, o.instances[i * 8 + 3]); at++; }
      const cx = ((k % GRID) + 0.5) * CELL - HALF, cz = (Math.floor(k / GRID) + 0.5) * CELL - HALF, h = o.height * ms; sp.cells.push({ s, n: idx.length, x: cx, z: cz, y: (y0 + y1 + h) / 2, r: Math.hypot(CELL * 0.7072 + o.radius * ms, (y1 - y0 + h) / 2) }); }
    sp.data = sorted; const maxCap = n;
    let from = 0;
    sp.lists = o.lods.map((l, li) => { const L = new List(Math.min(maxCap, o.cap?.[li] ?? maxCap)); const to = l.dist, f = sp.fade; L.range = new THREE.Vector4(li ? from * (1 - f) : -2, li ? from : -1, to * (1 - f), to); L.base = L.range.clone(); from = to;
      for (const p of l.parts) { const set = p.material.withLod(L.range), m = L.mesh(p.geometry, set.main, LAYER.MAIN); m.userData = { mats: { main: set.main, pre: set.pre }, scatter: true }; m.name = `${o.name}:${li}`; m.renderOrder = 1 + li; /* near before far: what is hidden never gets shaded */ this.engine.meshes.push(m); this.engine.scene.add(m); } return L; });
    if (o.shadow) sp.shadowLists = (o.shadow.lods || [1, 2, 2]).map((li, c) => { if (li === null) return null; const lod = o.lods[Math.min(li, o.lods.length - 1)], L = new List(Math.min(maxCap, o.shadow.cap ?? maxCap)); L.c = c; for (const p of lod.parts) if (p.material.shadow) this.engine.scene.add(L.mesh(p.geometry, p.material.shadow, LAYER.SHADOW0 + c)); return L; }).filter(Boolean);
    if (o.probe) { const lod = o.lods[Math.min(o.probe.lod, o.lods.length - 1)]; sp.probeList = new List(Math.min(maxCap, o.probe.cap ?? maxCap)); for (const p of lod.parts) if (p.material.probe) this.engine.scene.add(sp.probeList.mesh(p.geometry, p.material.probe, LAYER.PROBE)); }
    this.species.push(sp); return sp;
  }
  /** Everything added between collect() and settle() is sorted into families first, see merged(). */
  collect() { this.stock = []; }
  settle() {
    const list = this.stock, by = new Map(); this.stock = null; let lone = 0;
    for (const o of list) { const k = o.lods.every(l => l.parts.every(p => p.material.family)) ? JSON.stringify([o.lods.map(l => l.dist), o.fade, o.shadow, o.probe, o.lodScale]) + o.lods.map(l => l.parts.map(p => p.material.family.key).join('&')).join('/') : `lone${lone++}`; if (!by.has(k)) by.set(k, []); by.get(k).push(o); }
    for (const kinds of by.values()) { const one = kinds.length > 1 && kinds.length <= 12 ? merged(kinds) : null; if (one) this.add(one); else for (const o of kinds) this.add(o); }
  }
  /** Cells of a species around a point, searched again only after some metres. Every user (picture, each shadow cascade, reflection) keeps its own list. */
  _around(sp, slot, x, z, r) {
    const q = (sp.around ??= [])[slot]; if (q && q.r >= r && (q.x - x) ** 2 + (q.z - z) ** 2 < 144) return q.cells;
    const m = r + 12; return (sp.around[slot] = { x, z, r, cells: sp.cells.filter(c => (c.x - x) ** 2 + (c.z - z) ** 2 <= m * m) }).cells;
  }
  update(camera) {
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4);
    const cx = camera.matrixWorld.elements[12], cy = camera.matrixWorld.elements[13], cz = camera.matrixWorld.elements[14], q = this.engine.quality.lod; let inst = 0, tris = 0;
    for (const sp of this.species) {
      const k = sp.lodScale ? q : 1; for (const L of sp.lists) { L.begin(); L.range.copy(L.base); if (L.base.x >= 0) { L.range.x *= k; L.range.y *= k; } L.range.z *= k; L.range.w *= k; }
      const maxD = sp.lists[sp.lists.length - 1].range.w, lim = (maxD + CELL * 0.72) ** 2;
      for (const c of this._around(sp, 0, cx, cz, maxD + CELL * 0.72)) {
        const dx = c.x - cx, dz = c.z - cz, d2 = dx * dx + dz * dz; if (d2 > lim) continue; const d = Math.sqrt(d2), near = d - CELL * 0.72, far = d + CELL * 0.72;
        this.sph.center.set(c.x, c.y, c.z); this.sph.radius = c.r; if (!this.frustum.intersectsSphere(this.sph)) continue;
        for (const L of sp.lists) { // a cell may touch several LOD ranges; the shader fades instances that are outside
          if (near > L.range.w || far < L.range.x) continue;
          if (near >= L.range.x && far <= L.range.w) L.push(sp.data, c.s, c.n);
          else for (let i = c.s, e = c.s + c.n; i < e; i++) { const j = i * 8, a = sp.data[j] - cx, b = sp.data[j + 2] - cz, y = sp.data[j + 1] - cy, r = Math.sqrt(a * a + b * b + y * y); if (r >= L.range.x && r <= L.range.w) L.push(sp.data, i, 1); }
        }
      }
      for (const L of sp.lists) { L.end(); inst += L.n; for (const m of L.meshes) tris += L.n * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; }
    }
    this.stats.instances = inst; this.stats.tris = tris;
  }
  _near(list, sp, x, z, r, ex = 0, ez = 0) { list.begin(); // capsule test: caster may stand towards the sun
    const l2 = ex * ex + ez * ez, H = CELL * 0.72, at = (dx, dz) => { const t = l2 ? Math.max(0, Math.min(1, (dx * ex + dz * ez) / l2)) : 0; const u = dx - ex * t, w = dz - ez * t; return Math.sqrt(u * u + w * w); };
    for (const c of this._around(sp, 1 + list.c, x, z, r + H + sp.radius * 1.4 + Math.sqrt(l2))) {
      const d = at(c.x - x, c.z - z); if (d > r + H + sp.radius * 1.4) continue; if (d + H < r) { list.push(sp.data, c.s, c.n); continue; }
      for (let i = c.s, e = c.s + c.n; i < e; i++) { const j = i * 8; if (at(sp.data[j] - x, sp.data[j + 2] - z) < r + sp.radius * sp.data[j + 3]) list.push(sp.data, i, 1); } // border cells: plant by plant
    }
    list.end(); }
  fillShadow(i, ctr, r) { const L = G.uSunDir.value, el = Math.max(L.y, 0.15), reach = sp => Math.min((sp.height * 1.2) / el, 60); for (const sp of this.species) for (const l of sp.shadowLists || []) if (l.c === i) this._near(l, sp, ctr.x, ctr.z, r, L.x * reach(sp), L.z * reach(sp)); }
  /** Casters for one cube face only: the other five would be clipped anyway. */
  fillProbe(p, cam) {
    this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4);
    for (const sp of this.species) { const L = sp.probeList; if (!L) continue; L.begin(); const R = sp.probe.dist + CELL * 0.72 + sp.radius; for (const c of this._around(sp, 4, p.x, p.z, R)) { if (Math.hypot(c.x - p.x, c.z - p.z) > R) continue; this.sph.center.set(c.x, c.y, c.z); this.sph.radius = c.r; if (this.frustum.intersectsSphere(this.sph)) L.push(sp.data, c.s, c.n); } L.end(); }
  }
}
