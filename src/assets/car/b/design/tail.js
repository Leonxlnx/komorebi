// Rear end below the tail edge: painted face, two leaf-shaped lights, carbon band, flat exhaust outlets, fins, plate, badge.
import { add, mul, mad, dot, norm, cross, sub, step, curve1, curveN } from './math.js';
import { Surface, Mesh, Line, rolled, lerpRange } from './surface.js';
import { sweep, lathe, roundRect, loft, sheet, cap, script, badge } from './shapes.js';
import { box } from './nose.js';
import { archLip, guide, shutLine } from './body.js';
import { archRear } from './skin.js';

// Heights along the edge (metres from the centre line): upper edge of the band and its lower edge.
const rimY = curve1([[-.36, .470], [0, .470], [.25, .4715], [.45, .4760], [.62, .4815], [.76, .4810], [.84, .4720], [.91, .4520], [.98, .4230], [1.06, .3820], [1.15, .3390], [1.25, .304], [1.48, .25]]);
const lowY = curve1([[-.3, .302], [0, .302], [.30, .297], [.48, .292], [.62, .299], [.72, .328], [.80, .350], [.88, .352], [1.0, .330], [1.12, .298], [1.25, .272], [1.48, .25]]); // rises towards the corners, so that the rear tyres show below it
const FACE = .046, proud = d => .0205 + .15 * d - .42 * Math.max(d - .10, 0) ** 2; // main face of the band: begins this far below the edge, stands this far off the paint at depth d
const PIPE = { x: .508, y: .357, w: .184, h: .068, out: .020 }; // one flat outlet per side; out: how far its lip stands proud of the band

export function buildTail(B, L) {
  const { P, W, F, total, skinAt } = L.rear, open = p => p[0] > .5 ? archRear(p) : 1;

  // Painted face, blend to the deck and the seam that runs from the corner to the wheel opening.
  const ts = lerpRange(-.0008, 1, 64); let m = Mesh.grid(W, ts, [0, .007, .016, .026, .038, .052, .067, .084, .102, .122, .15].concat(lerpRange(.2, 1, 15))); m = m.keep((p, t) => p[1] - rimY(t * total) + .02);
  for (const e of [.013, .021, .030]) m = m.loop(p => open(p) - e); const a = m.split(open); m = a.pos; archLip(B, a.border); B.mesh('skin', 'paint', m);
  let f = Mesh.grid(F, ts, [0, .06, .14, .24, .35, .46, .54, .65, .76, .86, .94, 1]);
  for (const e of [.013, .021, .030]) f = f.loop(p => open(p) - e); const b = f.split(open); f = b.pos; archLip(B, b.border);
  const seam = new Line(lerpRange(.585 / total, .995, 130).map(t => { const w = .5 - .16 * step(1, .5, (t * total - .585) / .22); return { u: t, v: w, ...F.frame(t, w) }; }));
  B.mesh('skin', 'paint', shutLine(B, guide(f, seam), seam, { taper: .10 }));

  // Tail lights: one slender leaf on either side, set in a dark recess. It rises outwards towards the deck edge and runs into a fine tip at both ends.
  const GAP = .205, glow = (k, n0) => lerpRange(0, 1, 32).map(s => { const u = GAP + s * (.685 - GAP), t = u / total, q = skinAt(t, .0205 + .026 * (1 - s) ** 1.4), e = Math.sin(Math.PI * s ** .8) ** .75; return { p: mad(q.p, q.n, n0), a: norm(cross(q.n, q.du)), b: q.n, k: Math.max(e, .02) * k, kb: Math.max(e, .1) }; });
  const shifted = (d, n0) => glow(1, n0).map(q => ({ ...q, p: mad(q.p, q.a, d * q.k) }));
  sweep(B, 'tail light', 'gap', glow(1, -.0012), roundRect(.0300, .004, .0015, 1)); for (const s of [-1, 1]) sweep(B, 'tail light', 'dark', shifted(s * .0135, .0022), roundRect(.0046, .0085, .0015, 1)); // black housing with two lips
  sweep(B, 'tail light', 'lightRed', glow(1, .0004), roundRect(.0125, .0036, .0017, 1));
  emblemPlaque(B, skinAt);

  const shell = band(B, L); under(B, shell); plate(B, shell);
}

// Indigo enamel plaque with the light metal mark, alone in the middle between the two lights.
function emblemPlaque(B, skinAt) {
  const top = skinAt(0, .0045), low = skinAt(0, .0475), up = norm([0, top.p[1] - low.p[1], top.p[2] - low.p[2]]), out = norm([0, up[2], -up[1]]), n = out[2] < 0 ? out : mul(out, -1);
  const c = mad([0, (top.p[1] + low.p[1]) / 2, (top.p[2] + low.p[2]) / 2], n, .0022), at = d => ({ p: mad(c, n, d), a: [1, 0, 0], b: up });
  sweep(B, 'tail plaque', 'chrome', [at(-.016), at(.0004)], roundRect(.0930, .0440, .0210, 7), { mirror: false }); sweep(B, 'tail plaque', 'enamel', [at(-.002), at(.0010)], roundRect(.0890, .0400, .0190, 7), { mirror: false });
  badge(B, 'tail badge', .0215, (x, y) => ({ p: mad(mad(mad(c, [-1, 0, 0], x), up, y), n, .0010), n }), .0022);
}

function band(B, L) {
  const { P, O, W, total } = L.rear, open = p => p[0] > .5 ? archRear(p) : 1, foot = p => open(p) > -.004;
  const ts = lerpRange(-.0012, 1, 120), rim = ts.map(t => W.project([P(t)[0], rimY(t * total), P(t)[2]], O(t))), line = new Line(rim), sg = line.m[0][1] < 0 ? 1 : -1;
  // Section across the upper edge: [down, out]. A shelf that looks into the sky, a crisp 4 mm radius, then the flat main face.
  const S = curveN([[-.004, -.004, 0], [-.0004, .004, 0], [.0010, .010, 0], [.0022, .0155, 0], [.0036, .0191, 0], [.0062, .0212, 0], [.0100, .0220, 0], [.018, .0232, 0], [.030, .0250, 0], [FACE + .002, .0277, 0]]), at = lerpRange(0, 1, 18).map(k => [S(k), norm(sub(S(k + .004), S(k - .004)))]);
  const rows = rim.map((r, i) => { const M = mul(line.m[i], sg); return at.map(([[d, h], [td, th]]) => { const q = W.project(mad(r.p, M, d), O(ts[i])), m = norm(sub(M, mul(q.n, dot(M, q.n)))); return { p: mad(q.p, q.n, h), n: norm(add(mul(m, -th), mul(q.n, td))) }; }); });
  const clip = p => Math.min(open(p), p[1] - .200), ends = loft(B, 'band', 'carbon', rows, { clip });
  cap(B, 'band', 'carbon', ends, clip);
  // Main face: the wall moved out.
  const shell = new Surface((t, v) => { const y = rimY(t * total) - .02 + (lowY(t * total) - .02 - rimY(t * total)) * v, q = W.frame(t, L.rear.vAt(t, y)); return mad(q.p, q.n, proud(rimY(t * total) - y)); }, W.flip); shell.range = [0, 1, 0, 1];
  let c = Mesh.grid(shell, lerpRange(-.0008, 1, 64), lerpRange(0, 1, 9)); c = c.keep(p => { const r = line.near(p, .3); return r ? r[1] * sg - FACE : .3; });
  const bay = p => box(p[0], p[1], PIPE.x, PIPE.y, PIPE.w / 2 + .0080, PIPE.h / 2 + .0080, PIPE.h / 2 + .0075);
  const low = c.split((p, t) => p[1] - lowY(t * total)); c = low.pos; B.lip('band', 'carbon', low.border, rolled(.006, .035, 4), { clipTo: p => foot(p) && bay(p) > 0 });
  const side = c.split(open); c = side.pos; B.lip('band', 'carbon', side.border, [[0, 0, 0], [.003, .003, 60], [.004, .022, 90]], { dir: () => [-1, 0, 0] });

  // Tight dark opening with one flat outlet. Only a short lip of it shows, a thin web divides the bore.
  for (const e of [.006, .014]) c = c.loop(p => bay(p) - e); const hole = c.split(bay); c = hole.pos; B.mesh('band', 'carbon', c);
  B.lip('band', 'carbon', hole.border, rolled(.0035, .010, 3), { dir: () => [0, 0, 1] }); B.lip('exhaust bay', 'dark', hole.border, [[.0035, .010, 90], [.004, .15, 90]], { dir: () => [0, 0, 1] });
  B.mesh('exhaust bay', 'dark', hole.neg, { offset: p => [p[0], p[1], p[2] + .14] });
  const depth = x => shell.project([x, PIPE.y + .02, -2.2], [0, 0, 1]).p[2] - PIPE.out, slope = (depth(PIPE.x + .10) - depth(PIPE.x - .10)) / .20, z0 = depth(PIPE.x); // cut at the angle of the band
  const outlet = (mat, prof) => loft(B, 'exhaust', mat, prof.map(([d, back], i) => { // prof: [inset, how far back], from the bore over the lip to the outside
    const u = prof[Math.max(i - 1, 0)], v = prof[Math.min(i + 1, prof.length - 1)], dr = u[0] - v[0], da = v[1] - u[1], l = Math.hypot(dr, da) || 1, ring = roundRect(PIPE.w - 2 * d, PIPE.h - 2 * d, PIPE.h / 2 - d - .0004, 10);
    return [...ring, ring[0]].map(([x, y, nx, ny]) => ({ p: [PIPE.x + x, PIPE.y + y, z0 + slope * x - back], n: norm([-da / l * nx + slope * dr / l, -da / l * ny, -dr / l]) }));
  }));
  outlet('steel', [[.0060, -.014], [.0050, -.0030], [.0030, 0], [.0008, -.0012], [0, -.0050], [.0006, -.016]]); outlet('steel', [[.0006, -.016], [.001, -.12]]); outlet('gap', [[.0060, -.070], [.0060, -.014]]);
  const x0 = PIPE.x, web = [-.075, -.022].map(d => ({ p: [x0, PIPE.y, z0 - d], a: [1, 0, 0], b: [0, 1, 0] })); sweep(B, 'exhaust', 'steel', web, roundRect(.0035, PIPE.h - .010, .0015, 1));
  B.raw('exhaust bay', 'gap', roundRect(PIPE.w - .01, PIPE.h - .01, PIPE.h / 2 - .0056, 8).flatMap(([x, y]) => [x0 + x, PIPE.y + y, z0 + slope * x + .070]), Array(36).fill([0, 0, -1]).flat(), [...Array(34)].flatMap((_, i) => [0, i + 1, i + 2])); // sooty end of the bore, ahead of the diffuser wall
  return shell;
}

// Diffuser: a black wall set back behind the lower edge of the band, a ramp that leads up to it from the floor and an even row of fins in front.
function under(B, shell) {
  const W = .56, xs = lerpRange(-W, W, 16), edge = x => shell.project([Math.abs(x), .42, -2.2], [0, 0, 1]).p[2], foot = x => .212 + .075 * step(.34, W, Math.abs(x)), zs = xs.map(edge);
  sheet(B, 'underfloor', 'gap', [[.43, .040], [.33, .046], [0, .070]].map(([y, back]) => xs.map((x, i) => [x, y || foot(x), zs[i] + back])), { mirror: false, toward: [0, .28, -5] });
  sheet(B, 'underfloor', 'gap', lerpRange(0, 1, 10).map(k => xs.map((x, i) => [x, .128 + (foot(x) - .128) * step(-.25, 1.1, k), -1.62 + (zs[i] + .070 + 1.62) * k])), { mirror: false, toward: [0, -5, -1.9] });
  for (const x of [0, .105, .21, .315]) {
    const end = edge(x) + .024, fr = lerpRange(-1.70, end, 12).map(z => { const lo = .124 + .150 * step(-1.70, end, z), hi = Math.max(lo + .05, .318 * step(-1.95, -2.20, z)); return { p: [x, (hi + lo) / 2, z], a: [1, 0, 0], b: [0, 1, 0], k: 1, kb: hi - lo }; });
    sweep(B, 'fins', 'blackPlastic', fr, roundRect(.008, 1, .0035, 2), { mirror: x > 0 });
  }
}

// Licence plate with a made-up number, held by a slim embossed frame above the lower edge of the band.
function plate(B, shell) {
  const tilt = norm([0, .10, -1]), up = norm([0, 1, .10]), y0 = .386;
  const deep = Math.min(...[-.060, -.03, 0, .03, .060].map(y => shell.project([0, y0 + y, -2.2], [0, 0, 1]).p[2] - .10 * y)), P0 = [0, y0, deep - .007], at = (x, y, d = 0) => ({ p: mad(mad(mad(P0, [-1, 0, 0], x), up, y), tilt, d), n: tilt });
  const slab = (name, mat, w, h, r, d0, d1, seg = 3) => sweep(B, name, mat, [{ p: mad(P0, tilt, d0), a: [1, 0, 0], b: up }, { p: mad(P0, tilt, d1), a: [1, 0, 0], b: up }], roundRect(w, h, r, seg), { mirror: false });
  slab('plate holder', 'blackPlastic', .276, .144, .010, -.03, -.0015); slab('plate', 'plate', .264, .132, .008, -.004, 0);
  const ring = lerpRange(0, 1, 4).slice(0, 4).flatMap(q => { const [sx, sy] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][Math.round(q * 4)], a0 = Math.round(q * 4) * 90; return [0, 30, 60, 90].map(a => { const r = (a0 + a) * Math.PI / 180; return [sx * .120 + .0064 * Math.cos(r), sy * .054 + .0064 * Math.sin(r)]; }); });
  sweep(B, 'plate', 'plate', ring.map(([x, y], i) => { const n = ring.length, [ax, ay] = ring[(i + 1) % n], [bx, by] = ring[(i + n - 1) % n], l = Math.hypot(ax - bx, ay - by); return { p: at(-x, y, .0002).p, a: norm(add(mul([1, 0, 0], (ay - by) / l), mul(up, -(ax - bx) / l))), b: tilt }; }), roundRect(.0028, .0022, .0009, 2), { mirror: false, closed: true });
  script(B, 'plate text', 'blackPlastic', '20-27', .0545, (x, y) => at(x, y - .019), { track: .26, weight: .155, relief: .0009 }); script(B, 'plate text', 'blackPlastic', '710', .021, (x, y) => at(x, y + .037), { track: .35, weight: .16, relief: .0009 });
  for (const x of [-.084, .084]) lathe(B, 'plate bolts', 'steel', at(x, .0385).p, tilt, [[.0045, 0], [.0045, .002], [.0001, .0030]], 12, false);
}
