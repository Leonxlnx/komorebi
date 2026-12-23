// Generic solids for the smaller parts: sweeps, tubes, lathes, flat strokes. All write positions with true normals into a Builder.
import { add, mul, mad, mix3, cross, norm, sub, curveN } from './math.js';
import { lettering, textWidth } from '../../fittings/geo.js';
import { emblem } from '../../fittings/emblem.js';

// Closed rounded rectangle profile, w wide (a axis), h high (b axis): [a, b, na, nb].
export function roundRect(w, h, r, seg = 3) {
  const out = []; for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let i = 0; i <= seg; i++) { const a = (a0 + 90 * i / seg) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); out.push([sx * (w / 2 - r) + r * c, sy * (h / 2 - r) + r * s, c, s]); }
  return out;
}
export const ellipse = (w, h, n = 12) => [...Array(n)].map((_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(c / w, s / h); return [w / 2 * c, h / 2 * s, c / w / l, s / h / l]; });

// frames: [{ p, a, b, k?, kb? }], a and b span the cross-section, k scales it.
export function sweep(B, name, mat, frames, profile, { mirror = true, caps = true, closed = false } = {}) {
  const pos = [], nor = [], idx = [], n = profile.length, F = frames.length;
  for (const f of frames) { const ka = f.k ?? 1, kb = f.kb ?? ka; for (const [x, y, nx, ny] of profile) { pos.push(...mad(mad(f.p, f.a, x * ka), f.b, y * kb)); nor.push(...norm(add(mul(f.a, nx), mul(f.b, ny)))); } }
  for (let i = 0; i < (closed ? F : F - 1); i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = ((i + 1) % F) * n + j, d = ((i + 1) % F) * n + (j + 1) % n; idx.push(a, c, b, b, c, d); }
  if (caps && !closed) for (const [k, s] of [[0, -1], [F - 1, 1]]) { const f = frames[k], N = mul(norm(cross(f.a, f.b)), 1), dir = sub(frames[Math.max(1, k)].p, frames[Math.max(1, k) - 1].p), sg = (N[0] * dir[0] + N[1] * dir[1] + N[2] * dir[2] > 0 ? 1 : -1) * s, b = pos.length / 3; for (let j = 0; j < n; j++) { pos.push(pos[(k * n + j) * 3], pos[(k * n + j) * 3 + 1], pos[(k * n + j) * 3 + 2]); nor.push(...mul(N, sg)); } for (let j = 1; j + 1 < n; j++) idx.push(b, b + j, b + j + 1); }
  B.raw(name, mat, pos, nor, idx, mirror);
}
// Frames along a point list with a fixed up hint.
export function framesOf(pts, up = [0, 1, 0]) {
  return pts.map((p, i) => { const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])), a = norm(cross(up, t)); return { p, a, b: cross(t, a) }; });
}
export const samples = (ctrl, n, closed = false) => { const c = curveN(ctrl, closed); return [...Array(n + (closed ? 0 : 1))].map((_, i) => c(i / n)); };

// Surface of revolution around axis through c. profile: [radius, along, nr, na], normals are derived when missing.
// shear: slope dz/dx for solids along z whose end is cut at an angle.
export function lathe(B, name, mat, c, axis, profile, seg = 40, mirror = true, shear = 0) {
  const w = norm(axis), u = norm(cross(Math.abs(w[1]) < .9 ? [0, 1, 0] : [1, 0, 0], w)), v = cross(w, u), pos = [], nor = [], idx = [], n = profile.length;
  const N = profile.map((p, i) => { if (p.length > 2) return [p[2], p[3]]; const a = profile[Math.max(i - 1, 0)], b = profile[Math.min(i + 1, n - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
  for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, r = add(mul(u, Math.cos(a)), mul(v, Math.sin(a))); profile.forEach((p, j) => { const q = mad(mad(c, r, p[0]), w, p[1]), m = add(mul(r, N[j][0]), mul(w, N[j][1])); q[2] += shear * (q[0] - c[0]); m[0] -= shear * m[2]; pos.push(...q); nor.push(...norm(m)); }); }
  for (let i = 0; i < seg; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  B.raw(name, mat, pos, nor, idx, mirror);
}
// Sheet through rows of { p, n } points. clip(p): only the positive side stays, cut cleanly through the cells. Returns the cut edges.
export function loft(B, name, mat, rows, { mirror = true, clip = null } = {}) {
  const n = rows[0].length, V = rows.flat(), idx = [], ends = [], f = clip && V.map(q => clip(q.p)), made = new Map();
  const cut = (a, b) => { const key = a < b ? a * 1e6 + b : b * 1e6 + a; let k = made.get(key); if (k === undefined) { const t = f[a] / (f[a] - f[b]); k = V.length; V.push({ p: mix3(V[a].p, V[b].p, t), n: norm(mix3(V[a].n, V[b].n, t)) }); made.set(key, k); } return k; };
  const tri = (a, b, c) => {
    if (!clip) { idx.push(a, b, c); return; } const T = [a, b, c], s = T.map(i => f[i] > 0), m = s[0] + s[1] + s[2]; if (m === 3) idx.push(a, b, c); if (m === 3 || !m) return;
    const k = s.indexOf(m === 1), p = T[k], q = T[(k + 1) % 3], r = T[(k + 2) % 3], x = cut(p, q), y = cut(p, r); if (m === 1) idx.push(p, x, y); else idx.push(x, q, r, x, r, y); ends.push([V[x].p, V[y].p]);
  };
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j, b = a + n; tri(a, a + 1, b); tri(b, a + 1, b + 1); }
  B.raw(name, mat, V.flatMap(q => q.p), V.flatMap(q => q.n), idx, mirror); return ends;
}
// Closes a cut end with a short flange into the car, so that the sheet shows thickness.
export function cap(B, name, mat, ends, f, depth = .022) {
  const pos = [], nor = [], idx = []; for (const [a, b] of ends) { const e = 1e-3, g = norm([0, 1, 2].map(k => { const q = [...a], r = [...a]; q[k] += e; r[k] -= e; return f(r) - f(q); })), i = pos.length / 3, inner = p => [p[0] - depth, p[1], p[2]]; pos.push(...a, ...b, ...inner(b), ...inner(a)); for (let k = 0; k < 4; k++) nor.push(...g); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  B.raw(name, mat, pos, nor, idx);
}
// Sheet through rows of plain points with derived normals. inside: a point that the normals look away from. crease: columns with a hard edge.
export function sheet(B, name, mat, rows, { mirror = true, inside = null, toward = null, crease = [] } = {}) {
  const cuts = [0, ...crease, rows[0].length - 1];
  for (let c = 0; c + 1 < cuts.length; c++) {
    const part = rows.map(r => r.slice(cuts[c], cuts[c + 1] + 1)), m = part[0].length;
    loft(B, name, mat, part.map((r, i) => r.map((p, j) => {
      const U = sub(part[Math.min(i + 1, part.length - 1)][j], part[Math.max(i - 1, 0)][j]); let V = sub(r[Math.min(j + 1, m - 1)], r[Math.max(j - 1, 0)]), N = norm(cross(U, V));
      const ref = inside || toward; if (ref) { const q = typeof ref === 'function' ? ref(p) : ref, d = sub(p, q), s = N[0] * d[0] + N[1] * d[1] + N[2] * d[2]; if ((inside ? s : -s) < 0) N = mul(N, -1); }
      return { p, n: N };
    })), { mirror });
  }
}
// Raised text and the Hayate mark on any surface. at(x, y) -> { p, n } maps a drawing in metres to space, x to the right for the reader.
export function script(B, name, mat, str, h, at, { track = .3, weight = .17, slant = 0, relief = .0012 } = {}) {
  const w = textWidth(str, track) * h; solid(B, name, mat, lettering(str, (u, v, k) => { const f = at(u * h - w / 2, (v - .5) * h); return mad(f.p, f.n, k * relief - (1 - k) * .0006); }, { track, weight, slant, split: .3 }));
}
export const badge = (B, name, size, at, relief = .003) => solid(B, name, 'emblem', emblem((u, v, k) => { const f = at(u * size, v * size); return mad(f.p, f.n, k * relief - (1 - k) * .001); }));
const solid = (B, name, mat, m) => B.raw(name, mat, m.p, m.n, m.i, false);
