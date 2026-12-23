// The Hayate mark as a raised solid. Its two outlines live in mark.js, because the menus draw the same mark.
import { mesh, vec } from './geo.js';
import { HAYATE } from './mark.js';

// map(u, v, h): unit coordinates and relief 0..1 to space. Flat faces with straight flanks.
export function emblem(map) {
  const m = mesh();
  for (const s of HAYATE) {
    const top = s.map(q => map(q[0], q[1], 1)), low = s.map(q => map(q[0], q[1], 0)), up = vec.norm(vec.sub(map(0, 0, 1), map(0, 0, 0))), o = m.p.length / 3;
    for (const p of top) { m.p.push(...p); m.n.push(...up); }
    for (let k = 1; k < s.length - 1; k++) m.i.push(o, o + k, o + k + 1);
    const c = top.reduce((a, p) => vec.mad(a, p, 1 / s.length), [0, 0, 0]);
    for (let k = 0; k < s.length; k++) {
      const j = (k + 1) % s.length, a = m.p.length / 3; let n = vec.norm(vec.cross(vec.sub(top[j], top[k]), up)); if (vec.dot(n, vec.sub(top[k], c)) < 0) n = n.map(x => -x);
      m.p.push(...top[k], ...top[j], ...low[j], ...low[k]); for (let q = 0; q < 4; q++) m.n.push(...n); m.i.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
  }
  return m;
}
