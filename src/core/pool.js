// One buffer for the instances of many draw lists. Uploading every list on its own makes the graphics card stop between two draw calls, some hundred times per picture. Together it is one copy.
import * as THREE from 'three';

const none = new THREE.InstancedInterleavedBuffer(new Float32Array(8), 8), noA = new THREE.InterleavedBufferAttribute(none, 4, 0), noB = new THREE.InterleavedBufferAttribute(none, 4, 4);
export class Pool {
  /** what a geometry carries before its list is filled for the first time */
  static blank(g) { g.setAttribute('iA', noA); g.setAttribute('iB', noB); g.instanceCount = 0; }
  constructor() { this.cap = 0; }
  /** lists: { n, data: Float32Array of 8 per instance, geos: [InstancedBufferGeometry] } */
  flush(lists) {
    let sum = 0; for (const l of lists) sum += l.n; if (!sum) return;
    if (sum > this.cap) { this.cap = Math.ceil(sum * 1.4) + 256; this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(this.cap * 8), 8); this.buf.setUsage(THREE.DynamicDrawUsage); }
    const { buf } = this; let at = 0;
    for (const l of lists) {
      if (!l.n) continue; buf.array.set(l.n * 8 === l.data.length ? l.data : l.data.subarray(0, l.n * 8), at * 8);
      if (l.at !== at || l.buf !== buf) { // new objects, because three.js only looks at the object to see that something moved
        l.at = at; l.buf = buf; const A = new THREE.InterleavedBufferAttribute(buf, 4, at * 8), B = new THREE.InterleavedBufferAttribute(buf, 4, at * 8 + 4);
        for (const g of l.geos) { g.attributes.iA = A; g.attributes.iB = B; delete g._maxInstanceCount; } // three.js would never draw more than the first buffer held
      }
      at += l.n;
    }
    buf.clearUpdateRanges(); buf.addUpdateRange(0, sum * 8); buf.needsUpdate = true;
  }
}
