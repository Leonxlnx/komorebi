// Compact geometry container. Positions 16 bit in the bounding box, normals octahedral 2 x 16 bit, only the left half of mirrored pieces.
import * as THREE from 'three';

/** groups: [{ material, mirror, pos, nor, idx }] => one merged geometry per material, right hand side added by reflection. */
export function toParts(groups, prefix) {
  const by = new Map(); for (const g of groups) by.has(g.material) ? by.get(g.material).push(g) : by.set(g.material, [g]);
  return [...by].map(([material, list]) => {
    const copies = list.flatMap(g => g.mirror ? [[g, 1], [g, -1]] : [[g, 1]]), nv = copies.reduce((s, [g]) => s + g.pos.length, 0), ni = copies.reduce((s, [g]) => s + g.idx.length, 0);
    const pos = new Float32Array(nv), nor = new Float32Array(nv), idx = new Uint32Array(ni); let v = 0, k = 0;
    for (const [g, s] of copies) {
      for (let i = 0; i < g.idx.length; i += 3) { idx[k++] = g.idx[i] + v / 3; idx[k++] = g.idx[i + (s > 0 ? 1 : 2)] + v / 3; idx[k++] = g.idx[i + (s > 0 ? 2 : 1)] + v / 3; }
      pos.set(g.pos, v); nor.set(g.nor, v); if (s < 0) for (let i = v; i < v + g.pos.length; i += 3) { pos[i] = -pos[i]; nor[i] = -nor[i]; }
      v += g.pos.length;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    return { name: `${prefix}-${material}`, geometry, material };
  });
}

const pad4 = n => (n + 3) & ~3;
export function encode(groups) {
  const head = [], blobs = [];
  for (const g of groups) {
    const n = g.pos.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; g.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    const P = new Uint16Array(n * 3), N = new Int16Array(n * 2), wide = n > 65535, I = wide ? new Uint32Array(g.idx) : new Uint16Array(g.idx);
    for (let i = 0; i < n * 3; i++) P[i] = Math.round((g.pos[i] - lo[i % 3]) / (hi[i % 3] - lo[i % 3] || 1) * 65535);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]], s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s;
      if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)]; N[i * 2] = Math.round(u * 32767); N[i * 2 + 1] = Math.round(v * 32767);
    }
    head.push({ m: g.material, r: g.mirror ? 1 : 0, n, i: g.idx.length, w: wide ? 1 : 0, lo: lo.map(v => +v.toFixed(6)), hi: hi.map(v => +v.toFixed(6)) }); blobs.push(P, N, I);
  }
  const text = new TextEncoder().encode(JSON.stringify(head)), size = 4 + pad4(text.length) + blobs.reduce((s, b) => s + pad4(b.byteLength), 0), out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, text.length, true); out.set(text, 4); let o = 4 + pad4(text.length);
  for (const b of blobs) { out.set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), o); o += pad4(b.byteLength); }
  return out;
}

export function decode(bytes) {
  const buf = bytes.byteOffset % 4 ? bytes.slice().buffer : bytes.buffer, base = bytes.byteOffset % 4 ? 0 : bytes.byteOffset, len = new DataView(buf, base).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, base + 4, len))); let o = base + 4 + pad4(len);
  const take = (T, n) => { const a = new T(buf, o, n); o += pad4(a.byteLength); return a; };
  return head.map(h => {
    const P = take(Uint16Array, h.n * 3), N = take(Int16Array, h.n * 2), idx = take(h.w ? Uint32Array : Uint16Array, h.i), pos = new Float32Array(h.n * 3), nor = new Float32Array(h.n * 3);
    for (let i = 0; i < h.n; i++) {
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = h.lo[k] + P[i * 3 + k] / 65535 * (h.hi[k] - h.lo[k]);
      let x = N[i * 2] / 32767, y = N[i * 2 + 1] / 32767; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
      const l = Math.hypot(x, y, z); nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
    }
    return { material: h.m, mirror: !!h.r, pos, nor, idx };
  });
}
