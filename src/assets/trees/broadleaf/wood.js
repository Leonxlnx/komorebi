// Turns skeleton chains into tubes: root flare, fluted trunk, fewer sides and rings the thinner and the farther.
import { smoothstep } from '../../../core/rng.js';
import { cross, dot, dist, len, mix, norm, mad, mul, add, perp, reject, sub } from './vec.js';
import { chainsOf } from './skeleton.js';
import { geometry } from './foliage.js';

const TAU = 6.2831853;

/** opts: { budget: triangles, minR: thinnest drawn radius, sides: [thick, mid, thin, twig], tol: simplification, flare: strength of the root collar, thin: smallest radius of a stem, keeps saplings visible from afar, roots: draw them, tile: [w, h] of the bark in metres, layer: bark layer or -1 } */
export function woodGeometry(sp, skel, light, opts, r) {
  const { nodes } = skel, chains = chainsOf(nodes).filter(c => opts.roots || !nodes[c.ids[0]].root), flute = [r() * TAU, r() * TAU, r() * TAU];
  const cut = k => chains.map(c => simplify(nodes, c, opts.minR * 1.14 ** k, opts)).filter(Boolean), fits = t => t.reduce((s, q) => s + (q.rings.length - 1) * q.sides * 2, 0) <= opts.budget;
  let tubes = cut(0); if (!fits(tubes)) { let lo = 0, hi = 24; while (hi - lo > 1) { const m = (lo + hi) >> 1, t = cut(m); if (fits(t)) { hi = m; tubes = t; } else lo = m; } if (hi === 24) tubes = cut(24); } // smallest cut-off that keeps the budget

  const P = [], N = [], U = [], C = [], T = [], I = [];
  for (const t of tubes) {
    const { rings, sides } = t, turns = Math.max(1, Math.round((TAU * rings[0].r) / opts.tile[0])); let side = perp(tangentAt(rings, 0)), v = r();
    const seedV = r();
    for (let k = 0; k < rings.length; k++) {
      const q = rings[k], axis = tangentAt(rings, k); side = reject(side, axis); const other = cross(axis, side); if (k) v += dist(q.p, rings[k - 1].p) / opts.tile[1];
      const l = light.sample(q.p, 0.42), base = P.length / 3;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU, n = add(mul(side, Math.cos(a)), mul(other, Math.sin(a))), around = cross(axis, n), [rad, slope, twist] = q.trunk ? profile(sp, q, Math.atan2(-n[2], n[0]), flute, opts.flare, skel.roots[q.stem]) : [q.r, 0, 0];
        const pos = mad(q.p, n, rad), m = norm(mad(mad(n, axis, slope), around, -twist)); P.push(...pos); N.push(...(t.joint ? weld(m, pos, t.joint, q.r) : m)); U.push((s / sides) * turns + seedV, v); C.push(0.5, l.ao, q.flex, 0);
        T.push(...norm(around), opts.layer);
        if (k && s < sides) { const i = base + s, j = i - sides - 1; I.push(j, j + 1, i, j + 1, i + 1, i); }
      }
    }
  }
  const idx = P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I);
  return geometry({ position: [new Float32Array(P), 3], normal: [new Float32Array(N), 3], uv: [new Float32Array(U), 2], color: [new Float32Array(C), 4], tangent: [new Float32Array(T), 4] }, idx);
}

/** Trunk surface at angle a (counted like the rotation around y): the collar swells towards every root, shallow flutes above. -> [radius, slope along the axis, slope around it] */
function profile(sp, q, a, f, amount, roots) {
  const y = Math.max(q.p[1], -0.4 * q.r), reach = q.r * 1.05, fall = sp.flare * amount * Math.exp(-y / reach);
  const swell = b => { let k = 0.16; for (const w of roots) { const d = Math.atan2(Math.sin(b + w.a), Math.cos(b + w.a)); k += w.amp * Math.exp(-(d * d) / 0.16); } return k; };
  const flute = b => sp.fluting * (Math.sin(b * 2 + f[1] + y * 0.5) + 0.6 * Math.sin(b * 3 + f[2] - y * 0.35) + 0.35 * Math.sin(b * 5 + f[0] + y * 0.8));
  const at = b => 1 + fall * swell(b) + flute(b), k = at(a);
  return [q.r * k, (q.r / reach) * fall * swell(a), (at(a + 0.05) - at(a - 0.05)) / 0.1 / k];
}
/** Offset of a point from the axis of the trunk. */
const fromAxis = (p, trunk) => { const d = sub(p, trunk.p); return mad(d, trunk.dir, -dot(d, trunk.dir)); };

/** A limb swells where it leaves the bark. The skeleton starts on the trunk axis, so two rings are added at the surface and outside of it. */
function collar(pts, trunk, r) {
  const skin = trunk.r * 0.9, end = trunk.r + r * 3, off = p => len(fromAxis(p, trunk));
  for (const reach of [skin, end]) {
    const k = pts.findIndex(q => off(q.p) > reach); if (k < 1) continue;
    const a = pts[k - 1], b = pts[k], da = off(a.p), t = (reach - da) / (off(b.p) - da); pts.splice(k, 0, { ...b, p: mix(a.p, b.p, t), keep: true });
  }
  for (const q of pts) { const d = off(q.p); if (d > end) break; q.r = Math.min(trunk.r * 0.8, r * (1 + 0.4 * (1 - smoothstep(skin, end, d)))); }
}
/** Shading normal of a limb close to the trunk turns into the one of the trunk, so the joint shows no seam. */
function weld(n, p, trunk, r) {
  const d = fromAxis(p, trunk), l = len(d); return norm(mix(n, mul(d, 1 / (l || 1)), 0.9 * (1 - smoothstep(trunk.r, trunk.r + r * 2, l))));
}
const tangentAt = (rings, k) => norm(sub(rings[Math.min(k + 1, rings.length - 1)].p, rings[Math.max(k - 1, 0)].p));

function simplify(nodes, chain, minR, o) {
  const ids = []; if (chain.from >= 0) ids.push(chain.from); for (const i of chain.ids) { if (nodes[i].r < minR && !nodes[i].trunk) break; ids.push(i); }
  if (ids.length < 2) return null;
  const own = nodes[chain.ids[0]], pts = ids.map((i, k) => { const n = nodes[i]; return { p: n.p, r: chain.from >= 0 && k === 0 ? Math.min(own.r * 2, n.r * 0.9) : Math.max(n.r, n.trunk ? o.thin : 0), keep: n.keep, trunk: n.trunk && own.trunk, stem: n.stem, flex: n.flex }; });
  let left = 0; for (let i = pts.length - 1; i >= 0; i--) { if (i < pts.length - 1) left += dist(pts[i].p, pts[i + 1].p); const q = pts[i]; if (q.trunk && nodes[chain.ids[0]].r > 0.05) continue; q.r *= 0.18 + 0.82 * smoothstep(0, 0.12 + q.r * 14, left); } // drawn wood runs out thin, wherever the LOD cuts it
  const joint = o.keepCollar && chain.from >= 0 && nodes[chain.from].trunk && !own.trunk ? nodes[chain.from] : null; if (joint) collar(pts, joint, own.r);
  const use = new Uint8Array(pts.length); use[0] = use[pts.length - 1] = 1; pts.forEach((p, i) => { if (p.keep && o.keepCollar) use[i] = 1; });
  const split = (a, b) => { if (b - a < 2) return; const A = pts[a], B = pts[b], d = sub(B.p, A.p), l2 = dot(d, d) || 1; let m = -1, w = own.r > 0.02 ? o.tol * 0.55 : o.tol; for (let i = a + 1; i < b; i++) { const q = pts[i], t = Math.max(0, Math.min(1, dot(sub(q.p, A.p), d) / l2)); const e = Math.max(dist(q.p, mad(A.p, d, t)), Math.abs(q.r - (A.r + (B.r - A.r) * t)) * 1.5) / (q.r + o.soft); if (e > w) { w = e; m = i; } } if (m > 0) { use[m] = 1; split(a, m); split(m, b); } };
  split(0, pts.length - 1); const rings = pts.filter((p, i) => use[i]);
  const R = Math.max(...rings.map(q => q.r)), sides = own.root ? o.sides[1] : R > 0.14 ? o.sides[0] : R > 0.09 ? Math.ceil(o.sides[0] * 0.7) : R > 0.045 ? o.sides[1] : R > 0.018 ? o.sides[2] : o.sides[3];
  return { rings, sides, joint };
}
