// Lets the game move the driver: hands follow the steering wheel, sleeves follow the hands, the head can look into the corner.
// Works in place on the position and normal arrays of the driver parts, a call takes about a millisecond.
import * as THREE from 'three';
import { clamp, smooth, vec } from './geo.js';
import { STEERING } from './steering.js';
import { arm, handFrame, HEAD_PIVOT } from './driver.js';

const V = a => new THREE.Vector3(...a), UP = new THREE.Vector3(0, 1, 0);
// Rigid move that takes bone a0-b0 (bent towards c0) to a1-b1 (bent towards c1).
function boneMatrix(a0, b0, c0, a1, b1, c1) {
  const basis = (a, b, c) => { const t = V(b).sub(V(a)).normalize(), n = new THREE.Vector3().crossVectors(t, V(c).sub(V(a))).normalize(); return new THREE.Matrix4().makeBasis(t, n, new THREE.Vector3().crossVectors(t, n)).setPosition(...a); };
  return basis(a1, b1, c1).multiply(basis(a0, b0, c0).invert());
}
const turnAbout = (pivot, axis, angle) => new THREE.Matrix4().makeTranslation(...pivot).multiply(new THREE.Matrix4().makeRotationAxis(axis, angle)).multiply(new THREE.Matrix4().makeTranslation(...pivot.map(q => -q)));

// parts: result of buildDriver(). update({ steer, look }): steer in radians about STEERING.axis (positive turns left), look = head yaw, positive left.
export function createDriverRig(parts) {
  const find = n => parts.find(p => p.name === n).geometry, rest = g => ({ g, p: g.attributes.position.array.slice(), n: g.attributes.normal.array.slice() });
  const axis = V(STEERING.axis), sides = [1, -1], frames = sides.map(s => handFrame(s)), base = sides.map((s, k) => arm(s, frames[k])), cloth = rest(find('driver-pullover')), hands = [rest(find('driver-hand-left')), rest(find('driver-hand-right'))], head = parts.filter(p => p.name.startsWith('head-')).map(p => rest(p.geometry));
  // Blend weights: the torso stays, the upper arm takes over below the shoulder, the forearm behind the elbow.
  const count = cloth.p.length / 3, W = new Float32Array(count * 2), side = new Uint8Array(count);
  const along = (q, a, b) => { const d = vec.sub(b, a), l2 = vec.dot(d, d), s = vec.dot(vec.sub(q, a), d) / l2; return [s, vec.dist(q, vec.mad(a, d, clamp(s)))]; };
  for (let i = 0; i < count; i++) {
    const q = [cloth.p[i * 3], cloth.p[i * 3 + 1], cloth.p[i * 3 + 2]], k = q[0] > STEERING.pivot[0] ? 0 : 1, A = base[k], [s, d] = along(q, A.S, A.E), [t, e] = along(q, A.E, A.W), near = smooth(0.10, 0.06, Math.min(d, e));
    side[i] = k; const fore = near * smooth(-0.14, 0.14, t) * (e < d + 0.02 ? 1 : 0), upper = near * smooth(0.0, 0.5, s); W[i * 2] = Math.max(upper, fore) - fore; W[i * 2 + 1] = fore;
  }
  const apply = (r, mats, weight) => {
    const P = r.g.attributes.position, N = r.g.attributes.normal, a = P.array, b = N.array;
    for (let i = 0; i < a.length; i += 3) {
      const x = r.p[i], y = r.p[i + 1], z = r.p[i + 2], u = r.n[i], v = r.n[i + 1], w = r.n[i + 2]; let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0, left = 1;
      for (let j = 0; j < mats.length; j++) {
        const m = weight ? mats[j][side[i / 3]].elements : mats[j].elements, k = weight ? W[i / 3 * 2 + j] : 1; if (!k) continue; left -= k;
        px += k * (m[0] * x + m[4] * y + m[8] * z + m[12]); py += k * (m[1] * x + m[5] * y + m[9] * z + m[13]); pz += k * (m[2] * x + m[6] * y + m[10] * z + m[14]);
        nx += k * (m[0] * u + m[4] * v + m[8] * w); ny += k * (m[1] * u + m[5] * v + m[9] * w); nz += k * (m[2] * u + m[6] * v + m[10] * w);
      }
      if (weight) { px += left * x; py += left * y; pz += left * z; nx += left * u; ny += left * v; nz += left * w; }
      a[i] = px; a[i + 1] = py; a[i + 2] = pz; b[i] = nx; b[i + 1] = ny; b[i + 2] = nz;
    }
    P.needsUpdate = N.needsUpdate = true;
  };
  let lastSteer = 0, lastLook = 0;
  return {
    update({ steer = 0, look = 0 } = {}) {
      if (Math.abs(steer - lastSteer) > 1e-3) {
        lastSteer = steer; const R = turnAbout(STEERING.pivot, axis, steer), dir = v => V(v).transformDirection(R).toArray(), upper = [], fore = [];
        sides.forEach((s, k) => {
          const F = frames[k], G = { p: V(F.p).applyMatrix4(R).toArray(), t: dir(F.t), o: dir(F.o), n: dir(F.n) }, A = base[k], B = arm(s, G);
          upper.push(boneMatrix(A.S, A.E, A.W, B.S, B.E, B.W)); fore.push(boneMatrix(A.E, A.W, A.S, B.E, B.W, B.S)); apply(hands[k], [R]);
        });
        apply(cloth, [upper, fore], true);
      }
      if (Math.abs(look - lastLook) > 1e-3) { lastLook = look; const M = turnAbout(HEAD_PIVOT, UP, look); for (const h of head) apply(h, [M]); }
    },
  };
}
