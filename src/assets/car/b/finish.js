// Turns collected triangles into BufferGeometry: mirrors the left half and makes the winding agree with the normals.
import * as THREE from 'three';
export function finish(parts) {
  const out = [];
  for (const q of parts) {
    const n = q.pos.length / 3, m = q.mirror ? 2 : 1, pos = new Float32Array(n * 3 * m), nor = new Float32Array(n * 3 * m), idx = new Uint32Array(q.idx.length * m), P = q.pos, N = q.nor; let c = 0;
    pos.set(P); nor.set(N); if (m === 2) for (let i = 0; i < n; i++) { const a = i * 3, b = (n + i) * 3; pos[b] = -P[a]; pos[b + 1] = P[a + 1]; pos[b + 2] = P[a + 2]; nor[b] = -N[a]; nor[b + 1] = N[a + 1]; nor[b + 2] = N[a + 2]; }
    for (let i = 0; i < q.idx.length; i += 3) {
      let a = q.idx[i], b = q.idx[i + 1], d = q.idx[i + 2]; const A = a * 3, B = b * 3, D = d * 3;
      const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[D] - P[A], vy = P[D + 1] - P[A + 1], vz = P[D + 2] - P[A + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * x + y * y + z * z < 1e-22) continue;
      if (x * (N[A] + N[B] + N[D]) + y * (N[A + 1] + N[B + 1] + N[D + 1]) + z * (N[A + 2] + N[B + 2] + N[D + 2]) < 0) [b, d] = [d, b];
      idx[c++] = a; idx[c++] = b; idx[c++] = d; if (m === 2) { idx[c++] = n + a; idx[c++] = n + d; idx[c++] = n + b; }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx.slice(0, c), 1));
    out.push({ name: q.name, geometry: g, material: q.material });
  }
  return out;
}
