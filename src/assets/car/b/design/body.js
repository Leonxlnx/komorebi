// Cuts the main skin: nose and tail edge, wheel openings, cockpit, lamps, side outlet and all shut lines.
import { mad, sub, curveN, step, dot } from './math.js';
import { Mesh, Line, rolled, lerpRange } from './surface.js';
import { skin, deck, raw, humpSkin, humpEdge, archFront, archRear, LIP, TIP } from './skin.js';
import { rearShape } from './rear.js';
import { RANGE } from './cage.js';

// Control points are [x, y, z, dx, dy, dz]: a point near the skin and the direction in which it is dropped onto the skin.
export function draw(ctrl, n, closed = false, surface = skin) {
  const c = curveN(ctrl, closed); return new Line([...Array(n + (closed ? 0 : 1))].map((_, i) => { const q = c(i / n); return surface.project(q.slice(0, 3), q.slice(3)); }), closed);
}
const plan = (...pts) => pts.map(([x, z]) => [x, .8, z, 0, 1, 0]);
const side = (...pts) => pts.map(([z, y]) => [.93, y, z, 1, 0, 0]);
// Point in polygon in the drawing plane decides inside / outside far from the line, the line itself decides close to it.
function inside(line, a, b) {
  const P = line.p, N = P.length;
  return p => {
    const r = line.near(p, .06); if (r && r[0] < .03) return r[1] * line.sign;
    let c = false; for (let i = 0, j = N - 1; i < N; j = i++) if ((P[i][b] > p[b]) !== (P[j][b] > p[b]) && p[a] < (P[j][a] - P[i][a]) * (p[b] - P[i][b]) / (P[j][b] - P[i][b]) + P[i][a]) c = !c;
    return c ? .05 : -.05;
  };
}
function closedLine(ctrl, n, a, b) {
  const l = draw(ctrl, n, true), c = [0, 1, 2].map(k => l.p.reduce((s, p) => s + p[k], 0) / l.p.length);
  l.sign = dot(sub(c, l.p[0]), l.m[0]) > 0 ? 1 : -1; l.in = inside(l, a, b); return l;
}

const COCKPIT = [[.15, .235], [.39, .315], [.62, .245], [.708, .08], [.728, -.22], [.716, -.50], [.665, -.70], [.55, -.835], [.39, -.885], [.245, -.82], [.145, -.66], [.103, -.42], [.095, -.1], [.106, .12]];
const GAP = .0021, ROLL = .0035;

// Rolled lip of a wheel opening: painted return flange, then a black liner that closes the view into the body.
export function archLip(B, border, clipTo = null) {
  B.lip('skin', 'paint', border, rolled(.007, .007, 3), { clipTo }); const dir = () => [-1, 0, 0];
  B.lip('arch lips', 'paint', border, [[.007, .006, 90], [.0075, .028, 90]], { dir, clipTo }); B.lip('wheel wells', 'dark', border, [[.0075, .028, 90], [.007, .085, 90]], { dir, clipTo });
}
// Edge loop along a shut line, so that the thin gap is never missed. All loops have to be in place before the first line is cut,
// otherwise a later loop would split edges that already carry a rolled lip.
export const guide = (m, line) => m.loop(p => { const d = line.near(p, .12); return d ? d[1] : .12; }, .11);
// Cuts a shut line into a mesh: two rolled edges and a black floor. Returns what is left. taper: share of the length over which the ends close up.
export function shutLine(B, m, line, { half = GAP, taper = 0, tail = 0 } = {}) {
  const wide = half + ROLL, f = p => { const r = line.near(p, .08); return r ? r[0] - wide * (taper ? Math.min(1, r[2] / taper) : 1) * (tail ? Math.min(1, (1 - r[2]) / tail) : 1) - 1e-6 : .08; };
  const q = m.split(f); B.lip('skin', 'paint', q.border, rolled(ROLL, ROLL, 2)); B.lip('gaps', 'gap', q.border, [[ROLL, ROLL, 90], [ROLL, .012, 90]]);
  B.mesh('gaps', 'gap', q.neg, { offset: (p, n) => mad(p, n, -.0105) }); return q.pos;
}

export function buildBody(B) {
  const L = {};
  // Nose edge: runs from the centre around the corner to the front wheel opening, then trims everything below.
  const beak = [0, 14, 28, 42, 54, 63, 70].map(d => { const a = d * Math.PI / 180, r = 1.06 - .1 * Math.sin(a), y = .500 + .028 * step(20, 70, d); return [Math.sin(a) * r, y, 1.3 + Math.cos(a) * r, Math.sin(a), 0, Math.cos(a)]; });
  L.beak = draw(beak, 120);
  // Tail edge: across the deck, round the corner, then forward along the haunch to the rear wheel opening.
  const lift = [.80, .80, .80, .79, .775, .755, .730, .703, .682, .668, .656], drop = [[0, 1], [0, 1], [0, 1], [0, 1], [.1, 1], [.5, 1], [.9, .8], [1, .4], [1, .1], [1, 0], [1, 0]];
  L.rear = rearShape(draw(LIP.map(([x, z], i) => [x, lift[i], z, ...drop[i], 0]), 200, false, raw));
  L.cockpit = closedLine(plan(...COCKPIT), 480, 0, 2);
  L.lamp = closedLine(plan([.455, 2.168], [.56, 2.150], [.66, 2.107], [.745, 2.049], [.808, 1.965], [.838, 1.865], [.822, 1.842], [.778, 1.878], [.715, 1.950], [.635, 2.020], [.54, 2.082], [.462, 2.135]), 130, 0, 2);
  L.outlet = closedLine(side([.262, .642], [.258, .672], [.237, .689], [.210, .682], [.198, .650], [.191, .585], [.187, .510], [.185, .440], [.189, .402], [.207, .386], [.227, .394], [.237, .424], [.247, .490], [.257, .570]), 130, 2, 1);

  L.bonnet = draw([...plan([0, .45], [.25, .445], [.48, .415], [.66, .345]), [.80, .77, .292, .7, .7, 0], [.88, .72, .250, 1, .3, 0], [.92, .672, .232, 1, 0, 0]], 110);
  L.flank = draw(side([.99, .545], [.7, .540], [.45, .537], [.215, .535]), 50);
  L.handle = draw(side([.21, .535], [.06, .533], [-.12, .531], [-.30, .529]), 30);
  L.door = draw([[.70, .8, .13, 0, 1, 0], [.80, .77, .108, .6, .8, 0], [.88, .70, .098, 1, .3, 0], [.9, .6, .096, 1, 0, 0], [.9, .45, .098, 1, 0, 0], [.9, .31, .098, 1, 0, 0], [.92, .234, .066, 1, 0, 0], [.92, .216, -.02, 1, 0, 0], [.92, .214, -.2, 1, 0, 0], [.92, .216, -.40, 1, 0, 0], [.92, .235, -.505, 1, 0, 0], [.92, .32, -.555, 1, 0, 0], [.92, .47, -.585, 1, 0, 0], [.92, .62, -.585, 1, 0, 0], [.89, .73, -.565, 1, .3, 0], [.80, .81, -.535, .5, .8, 0], [.70, .82, -.51, 0, 1, 0]], 260);
  // Rear deck lid: leaves the cockpit beside the hump, follows its foot and swings round into the tail edge.
  L.lid = draw([[.700, .82, -.575, .2, 1, 0], [.722, .85, -.80, 0, 1, 0], [.728, .86, -1.05, 0, 1, 0], [.724, .86, -1.36, 0, 1, 0], [.708, .84, -1.62, 0, 1, 0], [.676, .81, -1.84, 0, 1, 0], [.622, .80, -2.010, 0, 1, 0], [.54, .80, -2.128, 0, 1, 0], [.43, .80, -2.202, 0, 1, 0], [.29, .80, -2.244, 0, 1, 0], [.14, .80, -2.259, 0, 1, 0], [-.004, .80, -2.263, 0, 1, 0]], 240, false, deck);

  const us = [RANGE[0]]; for (let i = RANGE[0]; i < RANGE[1]; i++) { const n = i >= 12 && i < 18 ? 7 : 5; for (let k = 1; k <= n; k++) us.push(i + k / n); }
  const rows = [3, 4, 5, 6, 5, 4, 4, 4, 3, 3, 3, 2, 2], vs = [0]; rows.forEach((n, j) => { for (let i = 1; i <= n; i++) vs.push(j + i / n); });
  // Finer cells only where the surface turns quickly: small openings and the edge of the cockpit.
  const near = (line, d) => p => { const r = line.near(p, d); return r !== null && r[0] < d; }, hoop = near(L.cockpit, .012), corner = d => p => p[1] < .40 && p[2] < -.36 && near(L.door, d)(p);
  let m = Mesh.grid(deck, us, vs).refine(p => p[2] < -.45 && hoop(p));
  for (const [a, b] of [[near(L.lamp, .022), near(L.outlet, .036)], [near(L.lamp, .010), near(L.outlet, .016)], [corner(.030), near(L.outlet, .006)], [corner(.012), () => false]]) m = m.refine(p => a(p) || b(p));
  // The humps are a surface of their own. Where two meshes meet, a hair-fine flange under the seam keeps the ground from shining through.
  const seal = r => { B.lip('skin', 'paint', r.border, [[0, 0, 0], [.0016, .0012, 0]], { clipTo: p => L.cockpit.in(p) < 0 }); return r.pos; };
  m = seal(m.split(p => p[2] < -.5 && p[2] > -2.3 && p[0] < .8 ? humpEdge(p[0], p[2]) : 1));
  const across = [0, .010, .022, .036, .055, .08, .12, .18, .26, .37, .50, .65, .82, 1].map(q => 1 - q), cols = [...across, ...across.slice(0, -1).map(t => -t).reverse()].reverse();
  let h = Mesh.grid(humpSkin, [.0015, .006, .015, .03, .05, ...lerpRange(.075, -.50 - TIP, 42)], cols); h = h.refine(hoop);

  // Wheel openings first, they swallow the ends of the other lines.
  const arches = []; for (const arch of [archFront, archRear]) { const f = p => p[0] > .74 ? arch(p) : 1; for (const e of [.013, .021, .030]) m = m.loop(p => f(p) - e); const r = m.split(f); m = r.pos; arches.push(r.border); }
  // Side of an open line, positive on the side where the reference point lies. Outside the range everything counts as kept.
  const sideOf = (line, ref, from, to) => { const s = Math.sign(line.near(ref)[1]); return p => p[2] > from && p[2] < to ? line.near(p)[1] * s : 1; };
  { const s = -Math.sign(L.beak.near([0, .62, 2.1])[1]); L.beak.away = L.beak.m.map(q => mad([0, 0, 0], q, s)); }
  const r = m.split(sideOf(L.beak, [0, .62, 2.1], 1.36, 9)); m = r.pos; const beakEdge = r.border;
  m = seal(m.split(sideOf(L.rear.trim, [0, .84, -2.0], -9, -1.36)));
  m = m.keep(p => p[1] - .141); // the skirt blade covers this edge

  const hole = line => { const q = m.split(line.in); m = q.neg; return q; };
  const cockpit = [hole(L.cockpit), h.split(L.cockpit.in)]; h = cockpit[1].neg; const lamp = hole(L.lamp), outlet = hole(L.outlet);

  // Shut lines.
  const lines = [['bonnet'], ['flank'], ['door'], ['lid'], ['handle', { tail: .7 }]];
  for (const [k] of lines) m = guide(m, L[k]); for (const [k, options] of lines) m = shutLine(B, m, L[k], options);
  B.mesh('skin', 'paint', m); B.mesh('skin', 'paint', h);

  // Rolled edges of the openings.
  for (const e of arches) archLip(B, e);
  B.lip('skin', 'paint', beakEdge, rolled(.005, .012, 4));
  for (const c of cockpit) B.lip('skin', 'paint', c.border, rolled(.008, .020, 3), { side: -1 });
  B.lip('skin', 'paint', lamp.border, rolled(.0025, .0025, 2), { side: -1 }); B.lip('lamp housing', 'gap', lamp.border, [[.0025, .0025, 90], [.003, .02, 90]], { side: -1 });
  B.lip('skin', 'paint', outlet.border, rolled(.004, .010, 3), { side: -1 }); B.lip('outlet', 'dark', outlet.border, [[.004, .009, 90], [.004, .08, 90]], { side: -1 });
  B.mesh('outlet', 'gap', outlet.pos, { offset: (p, n) => mad(p, n, -.075) });
  L.archFront = archFront; L.lampPiece = lamp.pos;
  return L;
}
