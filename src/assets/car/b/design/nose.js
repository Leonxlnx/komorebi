// Front end below the nose edge: undercut bumper with the wide mouth, slatted grille, carbon splitter, nose emblem.
import { mad, norm, sub, mix, mix3, step, curveN, spline } from './math.js';
import { Surface, Mesh, rolled, lerpRange } from './surface.js';
import { draw, guide, shutLine, archLip } from './body.js';
import { swell } from './skin.js';
import { sweep } from './shapes.js';

export const box = (x, y, cx, cy, hw, hh, r) => { const a = Math.abs(x - cx) - hw + r, b = Math.abs(y - cy) - hh + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };

// Bezier loft that hangs below an edge line. rails(t, top, out, on) gives the two handles and the lower end; out points away from the car,
// on is the direction in which the skin above would run on, for places where the edge has to fade into a smooth flank.
export function hang(line, rails) {
  const N = line.p.length - 1, at0 = i => Math.round(i / 30 * N), P = [], M = [], mir = p => [-p[0], p[1], p[2]], sg = line.p[0][2] > 0 ? 1 : -1;
  for (let i = 0; i <= 30; i++) { P.push(line.p[at0(i)]); M.push(line.away[at0(i)]); }
  // Mirrored helper points keep the centre section square to the car axis.
  const pre = a => a.slice(1, 4).reverse().map(mir), c = curveN([...pre(P), ...P]), t0 = c.knots[3], at = t => c(t0 + (1 - t0) * t), on = [0, 1, 2].map(k => spline(c.knots, [...pre(M), ...M].map(m => m[k])));
  const out = t => { const d = sub(at(t + .004), at(t - .004)); return norm([-d[2] * sg, 0, d[0] * sg]); };
  const S = new Surface((t, v) => {
    const o = out(t), g = t0 + (1 - t0) * t, down = norm(on.map(f => f(g))), top = mad(mad(at(t), down, .0045), o, -.0025); top[0] -= swell(top); const [p1, p2, p3] = rails(t, top, o, down), w = 1 - v, r = [];
    for (let k = 0; k < 3; k++) r.push(w * w * w * top[k] + 3 * w * w * v * p1[k] + 3 * w * v * v * p2[k] + v * v * v * p3[k]); r[0] += swell(r); return r;
  });
  const f = S.frame(.02, .5); S.flip = f.n[2] * sg < 0; S.range = [0, 1, 0, 1]; S.edge = at; S.out = out; return S;
}

export function buildNose(B, L) {
  // Under the beak the face falls back, towards the wheel it becomes a hollow side that flares out again at its foot.
  const S = hang(L.beak, (t, top, o, on) => {
    const k = step(.35, .95, t), end = mad([top[0], .150, top[2]], o, -mix(.125, .012, k)), under = norm([-o[0], -.60, -o[2]]), d = norm(mix3(under, on, .62 * step(.55, 1, t)));
    return [mad(top, d, mix(.105, .120, k)), mad([end[0], .150 + mix(.12, .10, k), end[2]], o, mix(.045, -.034, k)), end];
  });
  let m = Mesh.grid(S, lerpRange(-.0008, 1, 70), lerpRange(0, 1, 20));
  const arch = L.archFront; { const f = p => p[0] > .5 ? arch(p) : 1; for (const e of [.013, .021, .030]) m = m.loop(p => f(p) - e); const r = m.split(f); m = r.pos; archLip(B, r.border); }
  // Mouth: one wide black opening that rises slightly towards the outer ends. Only a fine edge frames it.
  const mouth = p => box(p[0], p[1] - .06 * p[0] * p[0], 0, .322, .672 + .55 * (p[1] - .322), .114, .070);
  for (const e of [.006, .016]) m = m.loop(p => mouth(p) - e); const q = m.split(mouth);
  // Shut line between bumper and wing, from the mouth to the wheel opening.
  const cheek = draw([[.60, .348, 2.24, .2, 0, 1], [.70, .356, 2.17, .3, 0, 1], [.80, .366, 2.02, .6, 0, .8], [.88, .376, 1.88, 1, 0, .4], [.93, .384, 1.74, 1, 0, 0], [.94, .386, 1.66, 1, 0, 0]], 60, false, S); m = shutLine(B, guide(q.pos, cheek), cheek); B.mesh('skin', 'paint', m);
  const back = { dir: () => [0, 0, -1] }; B.lip('skin', 'paint', q.border, rolled(.004, .004, 3)); B.lip('mouth frame', 'blackPlastic', q.border, [[.004, .004, 90], [.0055, .012, 90], [.0060, .0125, 0], [.0085, .0128, 45], [.009, .016, 90]], back); B.lip('mouth frame', 'gap', q.border, [[.009, .016, 90], [-.020, .030, 0], [-.028, .11, 90]], back); // wider inside, so that no lit floor shows
  B.mesh('mouth back', 'gap', q.neg, { offset: p => [p[0] * .98, p[1], p[2] - .108] });

  // Fine diamond mesh, set back deep in the mouth: two families of thin slanted strips.
  const zAt = (x, y) => S.project([Math.abs(x), y, 2.3], [0, 0, 1]).p[2] - .070, half = y => .672 + .55 * (y - .322) + .004, lo = .206, hi = .440;
  for (const lean of [-1, 1]) for (let k = -46; k <= 46; k++) {
    const x0 = k * .0165, pts = lerpRange(0, 1, 4).map(s => { const y = lo + (hi - lo) * s, x = x0 + lean * (y - .322) * .62; return [x, y + .06 * x * x]; }).filter(([x, y]) => Math.abs(x) < half(y)); if (pts.length < 2) continue;
    const fr = pts.map(([x, y]) => ({ p: [x, y, zAt(x, Math.min(y, .45)) - (lean > 0 ? .0016 : 0)], a: norm([1, -lean * .62, 0]), b: [0, 0, 1] })); sweep(B, 'grille', 'dark', fr, [[-.0013, 0, -.6, .8], [0, .0012, 0, 1], [.0013, 0, .6, .8]], { mirror: false, caps: false });
  }

  // Splitter: a carbon blade with rounded leading edge that grows towards the corners and turns up in front of the wheels.
  let end = .7; while (end < .995 && S.edge(end)[2] > 1.700) end += .004; // ends in the wheel opening, clear of the tyre
  const n = 40, frames = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n * end, p = S.edge(t), o = S.out(t), up = .034 * step(.50, 1, t), q = i / n, c = mad([p[0], .126 + up * .55, p[2]], o, -.108 + .016 * step(.3, .7, t) - .012 * step(.75, 1, q));
    frames.push({ p: c, a: norm([o[0], .04 + .24 * step(.45, 1, t), o[2]]), b: [0, 1, 0], k: 1 - .10 * step(.70, 1, q), kb: 1 - .35 * step(.8, 1, q) });
  }
  // Profile of the blade, going round: top from the back to the leading edge, then back underneath.
  const P = [[-.10, .008], [.02, .008], [.075, .006], [.098, .003], [.104, -.003], [.098, -.008], [.07, -.011], [-.10, -.012]];
  sweep(B, 'splitter', 'carbon', frames, P.map((p, i) => { const a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, P.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [...p, -(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }));
}
