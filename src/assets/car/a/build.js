// Car body variant "a". The shape is an implicit design (see design/), baked offline by tools/bake-car-a.mjs into body.bin.
import * as THREE from 'three';
import { CAR } from '../spec.js';
import BODY from './body.bin';

function decode(bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), len = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), base = 4 + len;
  return head.map(m => {
    const P = new Uint16Array(buf, base + m.p, m.n * 3), O = new Int16Array(buf, base + m.o, m.n * 2), I = new (m.wide ? Uint32Array : Uint16Array)(buf, base + m.i, m.t);
    const k = m.mirror ? 2 : 1, pos = new Float32Array(m.n * 3 * k), nor = new Float32Array(m.n * 3 * k), idx = new (m.n * k > 65535 ? Uint32Array : Uint16Array)(m.t * k);
    for (let i = 0; i < m.n; i++) {
      for (let a = 0; a < 3; a++) pos[i * 3 + a] = m.lo[a] + P[i * 3 + a] / 65535 * (m.hi[a] - m.lo[a]);
      let x = O[i * 2] / 32767, y = O[i * 2 + 1] / 32767; const z = 1 - Math.abs(x) - Math.abs(y);
      if (z < 0) { const t = x; x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(t)) * (y >= 0 ? 1 : -1); }
      const l = Math.hypot(x, y, z); nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
    }
    idx.set(I);
    if (m.mirror) {
      for (let i = 0, j = m.n * 3; i < m.n * 3; i += 3, j += 3) { pos[j] = -pos[i]; pos[j + 1] = pos[i + 1]; pos[j + 2] = pos[i + 2]; nor[j] = -nor[i]; nor[j + 1] = nor[i + 1]; nor[j + 2] = nor[i + 2]; }
      for (let i = 0; i < m.t; i += 3) { idx[m.t + i] = I[i] + m.n; idx[m.t + i + 1] = I[i + 2] + m.n; idx[m.t + i + 2] = I[i + 1] + m.n; }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    return { name: m.name, group: m.group, geometry, material: m.material };
  });
}

export function buildCar() {
  const all = decode(BODY), at = (x, z, r, group) => ({
    position: [x, r, z],
    // The right side uses the same wheel turned round, as on the real thing.
    parts: all.filter(p => p.group === group).map(p => ({ name: p.name, material: p.material, geometry: x > 0 ? p.geometry : p.geometry.clone().rotateY(Math.PI) })),
  });
  const f = CAR.trackFront / 2, r = CAR.trackRear / 2;
  return {
    parts: all.filter(p => !p.group),
    wheels: [at(f, CAR.zFront, CAR.wheelRadiusFront, 'front'), at(-f, CAR.zFront, CAR.wheelRadiusFront, 'front'), at(r, CAR.zRear, CAR.wheelRadiusRear, 'rear'), at(-r, CAR.zRear, CAR.wheelRadiusRear, 'rear')],
  };
}
