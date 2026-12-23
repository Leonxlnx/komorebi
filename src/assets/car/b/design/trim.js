// Everything that is bolted to the skin: wheel wells, floor, cockpit tub, roll hoop pads, wind deflectors, mirrors, skirts, lamps, badges.
import { add, mul, mad, dot, norm, cross, sub, mix, mix3, step, curve1, curveN } from './math.js';
import { Line, lerpRange } from './surface.js';
import { skin, deck } from './skin.js';
import { sweep, lathe, loft, sheet, samples, roundRect, ellipse, framesOf, badge } from './shapes.js';
import { draw } from './body.js';
import { CAR } from '../../spec.js';

export function buildTrim(B, L) { wells(B); floor(B); cockpit(B, L); lamps(B, L); mirrors(B); skirts(B); gills(B); keel(B); badges(B); }

function grid(B, name, mat, rows, mirror = true, inwardTo = null) { // rows of points -> smooth sheet
  const n = rows[0].length, pos = rows.flat(2), nor = [], idx = [];
  rows.forEach((r, i) => r.forEach((p, j) => { const a = sub(rows[Math.min(i + 1, rows.length - 1)][j], rows[Math.max(i - 1, 0)][j]), b = sub(r[Math.min(j + 1, n - 1)], r[Math.max(j - 1, 0)]); let N = norm(cross(a, b)); if (inwardTo) { const c = sub(inwardTo, p); if (N[0] * c[0] + N[1] * c[1] + N[2] * c[2] < 0) N = mul(N, -1); } nor.push(...N); }));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  B.raw(name, mat, pos, nor, idx, mirror);
}

// Black inner wheel wells: a drum that narrows inwards, closed by an inner wall.
function wells(B) {
  for (const [zc, yc, r, tail] of [[CAR.zFront, CAR.wheelRadiusFront, CAR.archRadiusFront, .168], [CAR.zRear, CAR.wheelRadiusRear, CAR.archRadiusRear, .272]]) { // tail: lower end behind the wheel
    const arc = (R, x) => { const p = [[x, .168, zc + R]]; for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI; p.push([x, yc + R * Math.sin(a), zc + R * Math.cos(a)]); } p.push([x, tail, zc - R]); return p; };
    grid(B, 'wheel wells', 'dark', [[.925, -.004], [.80, .004], [.70, -.006], [.62, -.030], [.60, -.06], [.60, -.38]].map(([x, d]) => arc(r + d, x)), true, [.9, yc, zc]);
  }
}
function floor(B) { // [z, half width, height]; the front part lies inside the splitter
  const half = [[2.22, .48, .122], [2.10, .64, .122], [1.93, .76, .122], [1.76, .77, .124], [1.755, .62, .130], [.965, .62, .150], [.96, .85, .150], [-.94, .85, .150], [-.945, .62, .150], [-1.72, .62, .136]], pos = [], nor = [], idx = [];
  half.forEach(([z, x, y], i) => { pos.push(-x, y, z, x, y, z); nor.push(0, -1, 0, 0, -1, 0); if (i) { const a = i * 2; idx.push(a - 2, a - 1, a, a, a - 1, a + 1); } }); B.raw('underfloor', 'gap', pos, nor, idx, false);
}

function cockpit(B, L) {
  // Plain tub shared by both seats. The interior module fills it.
  const ring = (y, hx, zf, zr, e = .28) => [...Array(49)].map((_, i) => { const a = i / 48 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), zc = (zf + zr) / 2; return [Math.sign(c) * Math.abs(c) ** e * hx, y, zc + Math.sign(s) * Math.abs(s) ** e * (zf - zr) / 2]; });
  grid(B, 'cockpit tub', 'leatherBlack', [ring(.745, .742, .36, -.96), ring(.60, .765, .40, -.97), ring(.36, .76, .42, -.96), ring(.24, .74, .42, -.94), ring(.205, .69, .40, -.90), ring(.2, .30, .1, -.5), ring(.2, .001, -.2, -.201)], false, [0, .6, -.25]);

  // Rim samples: order runs front, outside, rear, inside. The rear part carries the roll hoop pad.
  const C = L.cockpit, N = C.p.length, near = (x, z) => { let b = 0, d = 9; C.p.forEach((p, i) => { const q = Math.hypot(p[0] - x, p[2] - z); if (q < d) { d = q; b = i; } }); return b; };
  const out = i => mul(C.m[i], -C.sign), range = (a, b) => { const r = []; for (let i = a; ; i = (i + 1) % N) { r.push(i); if (i === b) return r; } };
  const rear = range(near(.722, -.40), near(.118, -.52)), M = rear.length - 1;
  const pad = [...Array(14)].map((_, i) => { const a = i / 14 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x = c * .034 + .018, y = Math.sign(s) * Math.abs(s) ** .8 * .0165; const l = Math.hypot(c / .034, s / .0165); return [x, y, c / .034 / l, s / .0165 / l]; });
  // The skin normal turns abruptly where the hump meets the shoulder, so the rail and its frame are smoothed first.
  const calm = (list, times) => { for (let k = 0; k < times; k++) list = list.map((p, i) => i && i < M ? mix3(p, mix3(list[i - 1], list[i + 1], .5), .5) : p); return list; };
  const rail = calm(rear.map(i => C.p[i]), 140), up = calm(rear.map(i => C.n[i]), 400).map(norm);
  const hoop = framesOf(rail).map((q, k) => { const t = norm(sub(rail[Math.min(k + 1, M)], rail[Math.max(k - 1, 0)])), n = norm(mad(up[k], t, -dot(up[k], t))), a = cross(n, t), s = dot(a, out(rear[k])) < 0 ? -1 : 1, e = Math.min(k, M - k) / M; return { p: mad(rail[k], n, .006 - .015 * step(.05, 0, e)), a: mul(a, s), b: n, k: .10 + .90 * step(0, .38, e), kb: .30 + .70 * step(0, .24, e) }; });
  sweep(B, 'roll hoop', 'hoopLeather', hoop.filter((_, k) => k % 4 === 0 || k === M), pad);
  // Seam on the crown: a dark welt with a row of stitches on either side.
  const crown = (a, lift) => q => { const c = Math.cos(a), s = Math.sin(a); return mad(mad(q.p, q.a, (c * .034 + .018) * q.k), q.b, (s ** .8 * .0165 + lift) * q.kb); }, run = hoop.filter((_, k) => k % 4 === 0 && k / M > .04 && k / M < .96);
  sweep(B, 'roll hoop', 'leatherBlack', run.map(q => ({ ...q, p: crown(1.12, .0002)(q), k: .5 + .5 * q.k, kb: 1 })), ellipse(.0058, .0034, 6));
  for (const a of [.90, 1.34]) for (let k = 6; k < M - 6; k += 3) { const q = hoop[k], n = hoop[k + 1], p = crown(a, .0002)(q), e = crown(a, .0002)(n), at = [0, 1].map(t => ({ p: mix3(p, mad(p, sub(e, p), 1.6), t), a: q.a, b: q.b })); if (q.k > .3) sweep(B, 'roll hoop', 'thread', at, ellipse(.0016, .0014, 4), { caps: false }); }
  // Front face of each hump: tan bolster that rolls in from the hoop, then a flat black panel.
  const arch = rail.map((p, k) => mad(mad(p, hoop[k].a, -.002), hoop[k].b, -.004)).filter((_, k) => k / M > .10 && k / M < .92), a = arch[arch.length - 1], b = arch[0], low = 60;
  for (let i = 1; i < low; i++) { const t = i / low, s = Math.sin(t * Math.PI); arch.push([mix(a[0], b[0], t), mix(a[1], b[1], t) - .16 * s ** .6, mix(a[2], b[2], t) - .05 * s]); }
  const c = curveN(arch, true), loop = lerpRange(0, 1, 84).slice(0, -1).map(c);
  // Round off the corners where the hoop meets the lower edge.
  for (let k = 0; k < 10; k++) { const old = loop.map(p => [...p]), n0 = loop.length; for (let i = 0; i < n0; i++) loop[i] = mix3(old[i], mix3(old[(i + n0 - 1) % n0], old[(i + 1) % n0], .5), .5); }
  loop.push(loop[0]); const mid = [.392, .90, -.735], back = norm([0, -.50, -.86]); // the panel leans back like the hoop
  const ringAt = s => loop.map(p => { const q = mix3(p, mid, s), h = dot(sub(q, mid), back), k = step(0, .30, s); return mad(q, back, -h * k + .034 * k - .012 * Math.sin(Math.min(s / .30, 1) * Math.PI)); });
  grid(B, 'hoop face', 'leatherBlack', [0, .04, .08, .13, .18, .24, .30].map(ringAt), true, [.39, 1.0, .6]); grid(B, 'hoop panel', 'leatherBlack', [.30, .6, .999].map(ringAt), true, [.39, 1.0, .6]);

  // Low dark wind deflector in front of each seat: a curved visor that grows out of the cowl.
  const fr = range(near(.104, .06), near(.720, -.02)), F = fr.length - 1, rows = [0, .25, .5, .75, 1].map(h => fr.map((i, k) => { const t = k / F, e = step(0, .36, t) * step(1, .64, t), H = .062 * e + .003, w = out(i), lean = (.030 - .070 * h - .02 * h * h) * e - .006 * (1 - e); const p = C.p[i]; return [p[0] + w[0] * lean, p[1] + H * Math.sin(h * 1.35) / Math.sin(1.35) - .004, p[2] + w[2] * lean]; }));
  grid(B, 'wind deflector', 'carbon', rows); const top = rows[4].slice(Math.round(F * .08), Math.round(F * .92) + 1); sweep(B, 'deflector trim', 'blackPlastic', framesOf(top).map((q, k) => ({ ...q, k: .3 + .7 * step(0, .1, k / top.length) * step(1, .9, k / top.length) })).filter((_, k) => k % 2 === 0), ellipse(.006, .006, 6));
}

// Headlight: a dark recess under a clear lens. Three feather strokes of light lie flush in the lens, stepped behind each other along its lower edge:
// each one starts on that edge and lifts away from it to a fine tip above the start of the next. Two projectors and a comb of fins sit beside them.
const EYES = [[.739, 1.973, .0175], [.790, 1.903, .0145]]; // projectors: x, z, radius
const STROKES = [[.0, .43, .021], [.33, .745, .017], [.655, 1, .0045]]; // start and end along the lamp, lift of the tip
function lamps(B, L) {
  const line = L.lamp, depth = p => .007 + .040 * step(.002, .024, line.near(p)[0]), eyes = EYES.map(([x, z, r]) => ({ r, ...skin.project([x, .6, z], [0, 1, 0]) }));
  const n = 30, base = draw([[.476, .6, 2.1515, 0, 1, 0], [.560, .6, 2.1265, 0, 1, 0], [.640, .6, 2.0895, 0, 1, 0], [.715, .6, 2.0435, 0, 1, 0], [.774, .6, 1.9880, 0, 1, 0], [.806, .6, 1.9330, 0, 1, 0]], n);
  B.mesh('lamp housing', 'dark', L.lampPiece, { offset: (p, n) => mad(p, n, -depth(p)), normals: 'mesh' });
  const up = base.m[15][2] < 0 ? 1 : -1; // towards the bonnet
  const along = t => { const i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i; return { p: mix3(base.p[i], base.p[i + 1], f), n: norm(mix3(base.n[i], base.n[i + 1], f)), m: mul(norm(mix3(base.m[i], base.m[i + 1], f)), up) }; };
  const strokes = STROKES.map(([a, b, lift]) => new Line(lerpRange(0, 1, 13).map(q => { const f = along(mix(a, b, q)); return skin.project(mad(f.p, f.m, lift * q ** 1.7), f.n); })));
  const slim = q => step(-.05, .05, q) * mix(1, .30, q ** 1.4); // width along a stroke, from the root to the tip
  const near = p => Math.min(...strokes.map(s => { const r = s.near(p); return r[0] - .0052 * slim(r[2]) - .0006; }), ...eyes.map(e => Math.hypot(...sub(p, e.p)) - e.r * 1.16));
  B.mesh('lamp lens', 'lens', L.lampPiece.refine(p => near(p) < .006).keep(near), { offset: (p, n) => mad(p, n, -.0016) });
  for (const s of strokes) {
    const run = d => s.p.map((p, i) => ({ p: mad(p, s.n[i], -d), a: s.m[i], b: s.n[i], k: slim(i / 13), kb: 1 }));
    sweep(B, 'light strokes', 'lightWhite', run(.0026), roundRect(.0092, .0055, .0022, 1)); sweep(B, 'light strokes', 'blackPlastic', run(.0112), roundRect(.0140, .0115, .003, 1));
  }
  const taken = t => Math.max(0, ...STROKES.map(([a, b, lift]) => t > a - .02 && t < b + .03 ? lift * Math.min(1, Math.max(0, (t - a) / (b - a))) ** 1.7 : 0)); // room that the strokes need
  for (let i = 6; i < 19; i++) { // fins
    const m = mul(base.m[i], up), N = base.n[i], from = .0100 + taken(i / n), w = .0205 + .014 * step(6, 18, i) - from, c = mad(mad(base.p[i], N, -.0125), m, from + w / 2); if (w < .004) continue;
    sweep(B, 'lamp fins', 'steel', [-.5, .5].map(s => ({ p: mad(c, m, s * w), a: norm(cross(m, N)), b: N })), roundRect(.0026, .012, .0009, 1));
  }
  for (const { p, n: N, r } of eyes) {
    const d = norm(add(mul(N, .75), [.12, .04, .55])), c = mad(p, N, -.006), put = (mat, prof, seg = 28) => lathe(B, 'projector', mat, c, d, prof.map(([a, b]) => [a * r, b * r]).reverse(), seg);
    put('chrome', [[.84, .02], [.88, .26], [.96, .34], [1.06, .26], [1.08, -.9]]); put('steel', [[.62, -.40], [.78, -.16], [.84, .02]]); put('lightWhite', [[.0005, -.02], [.30, -.08], [.52, -.24], [.62, -.40]], 24);
  }
}

// Mirror: a drop-shaped pod with a flat full-size glass in a thin bezel, on a slim arm that grows out of the wing.
function mirrors(B) {
  const back = norm([-.20, .03, -1]), wide = norm(cross([0, 1, 0], back)), high = cross(back, wide), O = [.968, .884, .352], A = .104, H = .047, D = .088; // wide points inboard
  const rim = i => { const a = i / 40 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / 2.9, x = Math.sign(c) * Math.abs(c) ** e, y = Math.sign(s) * Math.abs(s) ** e; return [x * A, y * H * (1 + .10 * x) - .006 * x]; }; // fuller towards the driver
  const at = ([x, y], k, d) => mad(mad(mad(O, wide, x * k), high, y * k), back, -d), ring = f => [...Array(41)].map((_, i) => f(rim(i % 40)));
  const shell = [[.955, .0035], [.975, .0005], [.992, .0008], [1, .004]].concat(lerpRange(.06, 1, 11).map(q => { const a = q * Math.PI / 2; return [Math.max(Math.cos(a), .001) ** .82, .004 + D * Math.sin(a)]; }));
  sheet(B, 'mirror', 'paint', shell.map(([k, d]) => ring(r => at(r, k, d))), { inside: mad(O, back, -.03) });
  sheet(B, 'mirror', 'blackPlastic', [[.957, .0030], [.952, .0075]].map(([k, d]) => ring(r => at(r, k, d))), { toward: O });
  loft(B, 'mirror glass', 'mirrorGlass', [.954, .5, .001].map(k => ring(r => ({ p: at(r, k, .0062), n: back }))));
  // Arm with a small foot that follows the wing.
  const foot = skin.project([.786, .8, .432], [.25, 1, 0]), end = mad(mad(mad(O, wide, .062), high, -.034), back, -.040), arm = samples([mad(foot.p, foot.n, -.006), mad(foot.p, foot.n, .018), mix3(mad(foot.p, foot.n, .045), end, .45), end], 16);
  sweep(B, 'mirror arm', 'blackPlastic', framesOf(arm, [0, 0, 1]).map((q, i) => ({ ...q, k: 1.25 - .35 * step(0, .8, i / 16) })), ellipse(.030, .0115, 12).map(([a, b, c, d]) => [b, a, d, c]));
  const fz = norm(sub([0, 0, 1], mul(foot.n, foot.n[2]))), fx = cross(foot.n, fz);
  sheet(B, 'mirror arm', 'blackPlastic', [[1, -.003], [1, .0012], [.93, .0034], [.72, .0052], [.4, .0066], [.001, .0070]].map(([k, h]) => [...Array(25)].map((_, i) => { const a = i / 24 * Math.PI * 2, q = mad(mad(foot.p, fz, Math.cos(a) * .034 * k), fx, Math.sin(a) * .017 * k), s = skin.project(q, foot.n); return mad(s.p, s.n, h); })), { inside: mad(foot.p, foot.n, -.05) });
}

// Side sill: a calm carbon blade that keeps its height and stands a little further out towards the back.
// Its inner edge drops to the floor, so that no light falls in between body and floor.
function skirts(B) {
  const n = 56, zs = lerpRange(-.972, 1, n), rows = zs.map((z, i) => {
    const t = 1 - i / n, out = .957 + .016 * step(.1, -.9, z) - .066 * step(.70, 1, z), y = .127 + .010 * step(.3, -.9, z), rise = .030 + .026 * step(.6, -.5, z), r = .0042 * (.35 + .65 * step(0, .06, t));
    const a = [.865, y + rise], b = [out - r, y + r], top = [0, .3, .55, .75, .88, .96, 1].map(q => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q - .007 * Math.sin(Math.PI * q)]), edge = [60, 30, 0, -30, -60, -90].map(d => { const w = d * Math.PI / 180; return [out - r + r * Math.cos(w), y + r * Math.sin(w)]; });
    return [...top, ...edge, [out - .030, y - .0065], [.84, Math.max(y - .004, .153)], [.838, .149]].map(([x, h]) => [x, h, z]);
  });
  sheet(B, 'side sill', 'carbon', rows);
  for (const [r, s] of [[rows[0], -1], [rows[n], 1]]) { const c = r.reduce((q, p) => add(q, mul(p, 1 / r.length)), [0, 0, 0]); loft(B, 'side sill', 'carbon', [r, r.map(() => c)].map(l => l.map(p => ({ p, n: [0, 0, s] })))); }
}

// Three gills cover the side outlet like feathers of a wing: painted vanes that grow out from under its front edge, overlap from top to bottom and
// taper into tips that lie over the rear edge. The air leaves between the tips. Each vane carries a bronze quill.
function gills(B) {
  const front = curve1([[.386, .222], [.424, .2365], [.490, .2470], [.570, .2570], [.642, .2620], [.690, .2560]]), reach = .118; // front edge of the opening by height
  for (const [y0, half] of [[.632, .0440], [.5375, .0450], [.4420, .0450]]) {
    const at = (s, v, up) => {
      const h = half * (1 - .98 * Math.max(0, (s - .06) / .94) ** 1.30), y = y0 + v * h + .034 * s ** 1.6, z = front(y0 + v * half) + .002 - reach * s;
      const q = skin.project([.93, y, z], [1, 0, 0]); return { ...q, p: mad(q.p, q.n, -.0065 + .0100 * step(0, .62, s) - .0026 * v * step(0, .4, s) + .0030 * (1 - v * v) + up) };
    };
    const across = [-1, -1, -.9, -.6, -.25, .25, .6, .9, 1, 1], rows = lerpRange(0, 1, 16).map(s => across.map((v, j) => at(s, v, j === 0 || j === across.length - 1 ? -.0070 : 0).p));
    sheet(B, 'gills', 'paint', rows, { inside: p => [.80, p[1], p[2]], crease: [1, across.length - 2] });
    const quill = lerpRange(.10, .985, 14).map(s => at(s, 0, .0004)), pts = quill.map(q => q.p);
    sweep(B, 'gill quills', 'rim', quill.map((q, i) => { const t = norm(sub(pts[Math.min(i + 1, 14)], pts[Math.max(i - 1, 0)])); return { p: q.p, a: norm(cross(q.n, t)), b: q.n, k: mix(1, .35, i / 14), kb: 1 }; }), roundRect(.0062, .0040, .0016, 1));
  }
}

// Keel: a low fin on the centre line. It rises out of the deck between the head fairings, widens a little towards the tail and ends there in the high brake light.
function keel(B) {
  const z0 = -.60, z1 = -2.236, n = 36, H = .040, foot = z => deck.project([0, 1.2, z], [0, 1, 0]).p[1];
  const section = z => { const e = step(z0, -1.02, z), back = step(-1.5, z1, z); return { y: foot(z), h: H * e, c: (.0036 + .0036 * back) * (.3 + .7 * e), flare: .030 * (.25 + .75 * e) * (1 - .85 * step(-1.98, z1, z)), rake: .26 * back }; };
  const half = [0, .10, .20, .32, .46, .62, .80, 1], round = [18, 38, 60, 90];
  const rows = lerpRange(z0, z1, n).map(z => {
    const { y, h, c, flare, rake } = section(z), side = [...half.map(q => [c + flare * (1 - q) ** 2.3, -.0012 + h * q ** 1.7]), ...round.map(a => { const w = a * Math.PI / 180; return [c * Math.cos(w), -.0012 + h + c * .8 * Math.sin(w)]; })];
    return [...side, ...side.slice(0, -1).reverse().map(([x, v]) => [-x, v])].map(([x, v]) => [x, y + v, z + rake * Math.max(v, 0)]);
  });
  sheet(B, 'keel', 'paint', rows, { mirror: false, inside: p => [0, p[1] - .12, p[2]] });
  // Bronze crest, the same metal as the wheels.
  sweep(B, 'keel crest', 'rim', rows.filter((_, i) => i > 6).map((r, i) => { const p = r[half.length + round.length - 1], z = lerpRange(z0, z1, n)[i + 7], { c } = section(z); return { p: [0, p[1] - .0004, p[2]], a: [1, 0, 0], b: [0, 1, 0], k: c * step(5, 11, i + 6), kb: 1 }; }), roundRect(1.5, .0024, .0009, 2), { mirror: false });
  // Closed end with the light in it.
  const end = rows[n], mid = end[half.length + round.length - 1], centre = [0, (end[0][1] + mid[1]) / 2, (end[0][2] + mid[2]) / 2], back = norm([0, .26, -1]);
  loft(B, 'keel', 'blackPlastic', [end, end.map(() => centre)].map(r => r.map(p => ({ p, n: back }))), { mirror: false });
  const at = d => ({ p: mad([0, centre[1] + .002, centre[2] + .0005], back, d), a: [1, 0, 0], b: norm(cross(back, [1, 0, 0])) });
  sweep(B, 'high brake light', 'lightRed', [at(-.004), at(.0032)], roundRect(.0092, .0300, .0040, 3), { mirror: false });
}

function badges(B) {
  const flip = f => ({ p: [-f.p[0], f.p[1], f.p[2]], n: [-f.n[0], f.n[1], f.n[2]] });
  badge(B, 'nose badge', .020, (x, y) => { const f = skin.project([Math.abs(x), .55, 2.235 - y * .9], [0, 1, 0]); return x < 0 ? flip(f) : f; }, .002);
}
