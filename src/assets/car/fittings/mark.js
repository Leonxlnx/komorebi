// The Hayate mark: one leaf, cut by a gust of wind, both halves pushed apart along the cut. Shared by the car and the menus.
const rad = d => d * Math.PI / 180, LEAF = rad(62), WIND = rad(16), LONG = 0.96, WIDE = 0.47, GAP = 0.055, PUSH = 0.13, N = 14;

function leaf() { // outline from tip to tip and back, unit circle, y up
  const a = [Math.cos(LEAF), Math.sin(LEAF)], b = [-a[1], a[0]], at = (t, s) => [a[0] * t * LONG + b[0] * s * WIDE * (1 - t * t), a[1] * t * LONG + b[1] * s * WIDE * (1 - t * t)], p = [];
  for (let i = 0; i < N; i++) p.push(at(-1 + 2 * i / N, 1)); for (let i = 0; i < N; i++) p.push(at(1 - 2 * i / N, -1)); return p;
}
function half(side) {
  const c = [Math.cos(WIND), Math.sin(WIND)], m = [-c[1] * side, c[0] * side], h = p => p[0] * m[0] + p[1] * m[1] - GAP, src = leaf(), out = [];
  src.forEach((p, i) => { const q = src[(i + 1) % src.length], x = h(p), y = h(q); if (x >= 0) out.push(p); if (x * y < 0) { const t = x / (x - y); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
  return out.map(p => [p[0] + c[0] * PUSH * side, p[1] + c[1] * PUSH * side]);
}
/** Two convex outlines, counter-clockwise or clockwise, points as [x, y] in the unit circle. */
export const HAYATE = [half(1), half(-1)];
