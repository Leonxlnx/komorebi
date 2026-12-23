// Assembles the body: trims the skin, then builds nose, lamps, outlets, cockpit, tail and floor around the trim curves.
import { CAR } from '../spec.js';
import { add, clamp, cross, cubic, curve3, dot, mix, step, sub, unit } from './spline.js';
import { ArchTrim, Bag, EDGE, Patch, drawn, frame, project } from './mesh.js';
import { fascia, mainSkin } from './skin.js';

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const BIT = { archF: 16, archR: 32, shellF: 64, shellR: 128, cockpit: 256, lamp: 512, outlet: 1024, bonnet: 2048, door: 4096, deck: 8192, mouth: 16384 };
/** Mesh lines across the skin, dense along the character line on the flank. */
const GIRTH = [...range(0, 1.05, 20), ...range(1.07, 1.13, 4), ...range(1.14, 1.196, 7), ...range(1.21, 1.30, 5), ...range(1.325, 1.6, 9)];
/** Rim direction for a trim whose opening lies on its positive side. */
const inward = t => p => t.side(p).map(v => -v);
/** Rings of points swept along a trim curve. section(p, n, t, i) returns the points of one ring: p on the curve, n the skin normal, t into the opening. */
function sweep(bag, mat, trim, section, { from = 0, to = trim.pts.length - 1, mirror = true, sub: nv = 1 } = {}) {
  const N = trim.pts.length, count = to - from, S = [];
  for (let i = 0; i <= count; i++) { const k = (from + i) % N; S.push(section(trim.pts[k], trim.normals[k], trim.sideV[k].map(v => -v), k)); }
  const m = S[0].length - 1;
  bag.grid(mat, count, m * nv, (s, t) => {
    const a = clamp(s * count, 0, count - 1e-7), i = Math.floor(a), f = a - i, b = clamp(t * m, 0, m - 1e-7), j = Math.floor(b), g = b - j;
    return [0, 1, 2].map(k => mix(mix(S[i][j][k], S[i + 1][j][k], f), mix(S[i][j + 1][k], S[i + 1][j + 1][k], f), g));
  }, { mirror });
}

/** The whole body as a Bag of triangles. Baked into body.bin by tools/bake-car-c.mjs. */
export function designBody() {
  const bag = new Bag(), S = mainSkin();
  const archF = new ArchTrim(CAR.zFront, CAR.wheelRadiusFront, CAR.archRadiusFront), archR = new ArchTrim(CAR.zRear, CAR.wheelRadiusRear, CAR.archRadiusRear);
  // Trim curves in skin parameters: [girth, distance from the nose]
  const shellF = drawn(S, [[0, 0], [.2, 0], [.4, 0], [.57, 0], [.72, .006], [.86, .046], [.97, .12], [1.045, .23], [1.10, .38], [1.16, .60], [1.175, .74]], 90, { hint: [0, 1, 0], margin: 9, zone: p => p[2] > CAR.zFront });
  const shellR = drawn(S, [[0, 4.66], [.2, 4.66], [.4, 4.66], [.57, 4.655], [.70, 4.625], [.80, 4.56], [.89, 4.455], [.97, 4.33], [1.04, 4.19], [1.09, 4.05], [1.115, 3.93]], 90, { hint: [0, 1, 0], margin: 9, zone: p => p[2] < CAR.zRear });
  const cockpit = drawn(S, [[.125, 2.03], [.20, 1.95], [.36, 1.91], [.54, 1.935], [.68, 2.0], [.752, 2.13], [.772, 2.35], [.772, 2.56], [.752, 2.71], [.70, 2.82], [.61, 2.905], [.50, 2.965], [.39, 2.985], [.28, 2.96], [.195, 2.89], [.138, 2.78], [.114, 2.62], [.108, 2.38], [.110, 2.16]], 170, { closed: true });
  const D = [.741, .671], lampUV = (u, v) => [.60 + D[0] * u - D[1] * v, .085 + D[1] * u + D[0] * v];
  const lamp = drawn(S, [[0, 0], [.10, -.014], [.22, -.022], [.34, -.020], [.43, .004], [.445, .035], [.40, .058], [.28, .060], [.15, .040], [.05, .014]].map(q => lampUV(...q)), 84, { closed: true });
  const outlet = drawn(S, [[1.02, 1.708], [1.10, 1.706], [1.20, 1.716], [1.30, 1.738], [1.365, 1.764], [1.372, 1.788], [1.32, 1.800], [1.20, 1.794], [1.10, 1.790], [1.02, 1.796], [.992, 1.752]], 70, { closed: true });
  const bonnet = drawn(S, [[.80, .30], [.755, .355], [.715, .44], [.665, .62], [.635, .87], [.62, 1.15], [.61, 1.40], [.585, 1.555], [.51, 1.665], [.36, 1.72], [.18, 1.742], [0, 1.75], [-.08, 1.749]], 200, { hint: [1, 0, 0] });
  const door = drawn(S, [[.635, 2.07], [.69, 1.985], [.77, 1.935], [.95, 1.902], [1.1, 1.895], [1.25, 1.90], [1.40, 1.918], [1.50, 1.955], [1.545, 2.04], [1.553, 2.3], [1.553, 2.6], [1.545, 2.78], [1.49, 2.87], [1.38, 2.905], [1.2, 2.89], [1.0, 2.82], [.85, 2.76], [.72, 2.71]], 240, { hint: [0, -1, 0] });
  const deck = drawn(S, [[.66, 2.80], [.705, 2.95], [.725, 3.2], [.735, 3.6], [.745, 4.0], [.765, 4.3], [.80, 4.50], [.83, 4.60]], 160, { hint: [1, 0, 0] });

  const trims = [shellF, shellR, cockpit, lamp, outlet, bonnet, door, deck];
  const near = p => { let d = Math.min(archF.dist(p), archR.dist(p)); for (const t of trims) { let far = false; for (let k = 0; k < 3; k++) if (p[k] < t.box[k][0] + t.margin - .03 || p[k] > t.box[k][1] - t.margin + .03) far = true; if (!far) d = Math.min(d, t.dist(p)); } return d < .016 ? .024 : .075; };
  let m = Patch.grid(S, GIRTH, range(-.03, 4.70, 88)).refine({ angle: .15, err: .008, min: .008, near });
  m = m.clip(archF, .006, BIT.archF).clip(archR, .006, BIT.archR).clip(shellF, .004, BIT.shellF).clip(shellR, .003, BIT.shellR).clip(cockpit, .005, BIT.cockpit).clip(lamp, .003, BIT.lamp).clip(outlet, .004, BIT.outlet);
  const GAP = .0042, R = .0018;
  m = m.gap(bonnet, GAP, R, BIT.bonnet).gap(door, GAP, R, BIT.door).gap(deck, GAP, R, BIT.deck).emit(bag);
  m.rim(bag, BIT.archF, inward(archF), { r: .006, lip: .016, depth: .04, seg: 4, wall: 'dark' });
  m.rim(bag, BIT.archR, inward(archR), { r: .006, lip: .016, depth: .04, seg: 4, wall: 'dark' });
  m.rim(bag, BIT.shellF, inward(shellF), { r: .004, lip: .009, depth: .014, flange: -.035, seg: 4, wall: 'dark' });
  m.rim(bag, BIT.shellR, inward(shellR), { r: .003, lip: .010, depth: .014, flange: -.035, seg: 4, wall: 'dark' });
  m.rim(bag, BIT.cockpit, inward(cockpit), { r: .005, lip: .008, depth: .014, seg: 4, wall: 'blackPlastic' });
  m.rim(bag, BIT.lamp, inward(lamp), { r: .003, depth: .014, wall: 'blackPlastic' });
  m.rim(bag, BIT.outlet, inward(outlet), { r: .004, lip: .008, depth: .02, wall: 'dark' });
  for (const [t, b] of [[bonnet, BIT.bonnet], [door, BIT.door], [deck, BIT.deck]]) m.rim(bag, b, p => { const s = t.side(p); return t.g(p) > 0 ? s.map(v => -v) : s; }, { r: R, depth: .014, flange: .006, seg: 2 });

  lamps(bag, S, lamp, lampUV); outlets(bag, S, outlet); cockpitTub(bag, S, cockpit);
  const onSkin = (z, y) => { const q = project(S, [[z, Math.max(y, .15)]], [2, 1], [1, 0, 0], S.range)[0]; return q.p; };
  nose(bag, S, shellF, archF, onSkin); tail(bag, S, shellR, archR, onSkin);
  wells(bag, onSkin, archF, archR); floor(bag, S); mirrors(bag, S); deflector(bag, cockpit); badge(bag, (u, v) => frame(S, u, .17 + v), .034);
  badge(bag, (u, v) => frame(S, .965 - v, 1.565 + u), .034, { mirror: true }); fuelCap(bag, S);
  return bag;
}

function lamps(bag, S, trim, uv) {
  const c = frame(S, ...uv(.24, .018)), deep = (p, n, t, inset, d) => add(add(p, t, inset), n, -d);
  sweep(bag, 'blackPlastic', trim, (p, n, t) => [deep(p, n, t, .003, .010), deep(p, n, t, .006, .022), deep(p, n, t, .010, .040)], { to: trim.pts.length });
  sweep(bag, 'dark', trim, (p, n, t) => [deep(p, n, t, .010, .038), add(add(c.p, sub(p, c.p), .35), n, -.044), add(c.p, c.n, -.046)], { to: trim.pts.length });
  // Light blade: slim bar that follows the skin
  const bar = (mat, u0, u1, v, h, d, th) => bag.grid(mat, 28, 8, (s, t) => {
    const f = frame(S, ...uv(mix(u0, u1, s), v)), g = frame(S, ...uv(mix(u0, u1, s), v + .01)), up = unit(sub(g.p, f.p)), a = t * Math.PI * 2, e = Math.min(1, Math.sin(Math.PI * clamp(s, 0, 1)) * 9) ** .5;
    const X = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** .6 * h * e, Y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** .6 * th * e; return add(add(f.p, up, X), f.n, Y - d);
  }, { mirror: true });
  bar('lightWhite', .05, .39, .006, .0075, .007, .008); bar('steel', .06, .40, -.007, .002, .020, .004); bar('steel', .20, .41, .034, .0022, .022, .004);
  const glass = Patch.grid(S, range(.55, 1.0, 14), range(.03, .5, 14)).refine({ angle: .05, max: .03 }).clip(trim.flipped(), .0005, BIT.lamp);
  glass.p = glass.p.map((p, i) => add(p, glass.n[i], -.006)); glass.emit(bag, 'lens');
}

function outlets(bag, S, trim) {
  sweep(bag, 'dark', trim, (p, n, t) => [add(add(p, t, .004), n, -.018), add(add(p, t, .006), n, -.07), [p[0] - .09, .53 + (p[1] - .53) * .6, .57]], { to: trim.pts.length });
  bag.grid('steel', 12, 12, (s, t) => { const f = frame(S, 1.185, mix(1.722, 1.786, s)), a = t * Math.PI * 2; return add([f.p[0], f.p[1] + Math.cos(a) * .0045, f.p[2]], f.n, Math.sin(a) * .010 - .014); }, { mirror: true });
}

function cockpitTub(bag, S, trim) {
  const N = trim.pts.length, floorY = .2, back = p => step(-.30, -.36, p[2]);
  const wall = (p, y, inset) => { const cx = .43, cz = -.1; return [mix(p[0], cx, inset), y, mix(p[2], cz, inset)]; };
  sweep(bag, 'leatherBlack', trim, (p, n, t) => { const q = add(add(p, t, .004), n, -.012); return [q, wall(q, Math.min(q[1] - .03, .74), .02), wall(q, .5, .05), wall(q, floorY, .10)]; }, { to: N });
  sweep(bag, 'dark', trim, p => [wall(p, floorY, .10), [.43, floorY, -.1]], { to: N });
  // Roll hoop: a padded leather ring that thins out into the trim around the whole opening, and a quilted face below it
  const rear = trim.pts.map((p, i) => [p, i]).filter(([p]) => p[2] < -.33).map(q => q[1]), i0 = Math.min(...rear), i1 = Math.max(...rear);
  const fat = i => mix(.34, 1, step(i0 - 4, i0 + 26, i) * step(i1 + 4, i1 - 26, i));
  const pad = [[0, -.013], [.002, -.003], [.014, .003], [.034, .002], [.052, -.007], [.060, -.022], [.056, -.040], [.040, -.052], [0, -.058]];
  const ring = (p, n, t, i) => { const e = fat(i), q = add(p, t, .004), dir = unit(add(t, unit([0, -.35, 1]), .6 * step(.34, 1, e))); return pad.map(([x, y]) => add(add(q, dir, x * e), n, y * mix(.55, 1, e))); };
  sweep(bag, 'leatherRed', trim, ring, { from: i0, to: i1, sub: 3 }); sweep(bag, 'leatherBlack', trim, ring, { from: i1, to: i0 + N });
  bag.grid('leatherRed', 48, 6, (s, t) => {
    const k = mix(i0 + 2, i1 - 2, s), i = Math.floor(k), f = k - i, a = trim.pts[i], b = trim.pts[Math.min(i + 1, N - 1)], p = [0, 1, 2].map(j => mix(a[j], b[j], f)), x = mix(p[0], .39, .05 + .05 * t);
    return [x, mix(p[1] - .035, .64, t), p[2] + .028 + .02 * t - .010 * Math.abs(Math.sin((x - .39) * 34)) ** .7 * step(0, .12, t)];
  }, { mirror: true });
}

function nose(bag, S, line, arch, onSkin) {
  const N = fascia({ skin: S, line, sign: 1, bottom: .15, levels: .36, blend: [.76, 1.04], at: onSkin, drop: a => mix(.014, .0062, step(.5, .9, a)), recess: (v, a) => .046 * step(-.1, .45, v) + .008 * v });
  const zN = (x, y) => project(N, [[x, y]], [0, 1], [0, 0, 1], N.range)[0];
  const outline = [[.632, .53], [.636, .47], [.634, .40], [.618, .325], [.572, .262], [.48, .232], [.25, .222], [.08, .220], [0, .220], [-.05, .220]];
  const mouth = drawn(N, project(N, outline, [0, 1], [0, 0, 1], N.range).map(q => [q.a, q.b]), 70, { hint: [0, -1, 0], margin: 9, zone: p => p[2] > 1.9 });
  const m = Patch.grid(N, range(0, N.range.a, 34), range(0, .36, 11)).refine({ angle: .10, max: .06, near: p => mouth.dist(p) < .016 || arch.dist(p) < .016 ? .024 : .06 }).clip(arch, .006, BIT.archF).clip(mouth, .005, BIT.mouth).emit(bag);
  m.rim(bag, BIT.archF, inward(arch), { r: .006, lip: .016, depth: .04, seg: 4, wall: 'dark' });
  m.rim(bag, BIT.mouth, inward(mouth), { r: .005, lip: .012, depth: .02, seg: 4, wall: 'blackPlastic' });
  m.rim(bag, EDGE.b0, () => [0, 1, 0], { r: .002, depth: .02, flange: .014, dive: .05, wall: 'dark' });
  // Duct behind the mouth. Its back leans over, so it mirrors the dark ground and not the sky.
  const deepZ = (x, y) => zN(clamp(x, 0, .62), clamp(y, .23, .47)).p[2] - mix(.135, .085, (y - .22) / .27);
  sweep(bag, 'gap', mouth, (p, n, t) => { const y = Math.min(p[1], .468), q = add(add([p[0], y, p[2]], t, .004), n, -.015); return [q, [p[0] * .995, y - .030, deepZ(p[0], y)]]; });
  bag.grid('gap', 20, 6, (s, t) => { const x = s * .66, y = mix(.19, .50, t); return [x, y, deepZ(x, y)]; }, { mirror: true });
  sweep(bag, 'gap', line, p => [[p[0], p[1] - .015, p[2] - .02], [p[0], p[1] - .015, p[2] - .14]], { to: 48 });
  const half = cubic(mouth.pts.filter((p, i) => p[0] > .5 && i % 3 === 0).map(p => [p[1], p[0]]).sort((a, b) => a[0] - b[0]));
  for (let k = 0; k < 8; k++) {
    const y = .256 + k * .0305, w = half(y) + .004, zs = cubic(range(0, 1, 8).map(s => [s, zN(s * w, y).p[2]]));
    bag.grid('blackPlastic', 18, 6, (s, t) => { const a = t * Math.PI * 2; return [s * w, y + Math.sin(a) * .0025 + Math.cos(a) * .006, zs(s) - .060 + Math.cos(a) * .013]; }, { mirror: true });
  }
  for (const x of [.105, .315, .525]) bag.grid('blackPlastic', 10, 8, (s, t) => { const y = mix(.236, .49, s), a = t * Math.PI * 2; return [x + Math.sin(a) * .002, y, zN(x, y).p[2] - .078 + Math.cos(a) * .012]; }, { mirror: true });
  splitter(bag, N, line, arch);
}

/** Carbon splitter: flat blade below the nose whose ends turn up into small winglets ahead of the front wheels. */
function splitter(bag, N, line, arch) {
  let aEnd = N.range.a; while (arch.g(N.point(aEnd, .34)) < -.003) aEnd -= .002; // stops at the edge of the wheel opening
  const n = 24, keys = range(0, 1, n).map(s => {
    const L = line.pts, k = Math.round(s * (L.length - 5)), T = sub(L[Math.min(k + 2, L.length - 1)], L[Math.max(k - 2, 0)]), l = Math.hypot(T[0], T[2]), h = k < 2 ? [0, 1] : [-T[2] / l, T[0] / l];
    const o = [L[k][0] + h[0] * .012, L[k][2] + h[1] * .012], q = frame(N, s * aEnd, .34).p; return [s, ...o, q[0], q[2], ...h];
  }), at = cubic(keys);
  bag.grid('carbon', 48, 20, (s, t) => {
    const [ox0, oz0, ix, iz, hx, hz] = at(s), run = step(1.01, .80, s), ox = mix(ix, ox0, run), oz = mix(iz, oz0, run), tip = step(.60, 1, s), prof = [[-.15, .166], [.2, .156], [.75, .143], [.96, .138], [.995, .134], [1, .130], [.99, .126], [.95, .123], [.4, .121], [-2.2, .121]];
    const k = clamp(t * 9, 0, 9 - 1e-6), i = Math.floor(k), f = k - i, x = mix(prof[i][0], prof[i + 1][0], f), y = mix(prof[i][1], prof[i + 1][1], f);
    const q = Math.max(x, 0), back = Math.min(x, 0) * .055; return [mix(ix, ox, q) + hx * back, y + .045 * tip * q * q, mix(iz, oz, q) + hz * back];
  }, { mirror: true });
}

function tail(bag, S, line, arch, onSkin) {
  const drop = a => mix(.030, .0062, step(.56, 1.04, a));
  const R = fascia({ skin: S, line, sign: -1, bottom: .19, levels: .60, blend: [.86, 1.12], at: onSkin, drop, recess: (v, a) => mix(.012, .058, step(0, .30, v)) - .062 * step(.35, 1, v) });
  const at = (a, y) => { let lo = 0, hi = .6; for (let k = 0; k < 24; k++) { const c = (lo + hi) / 2; R.point(a, c)[1] > y ? lo = c : hi = c; } return { ...frame(R, a, lo), b: lo }; };
  const hem = drawn(R, range(-.04, R.range.a + .02, 30).map(a => [a, at(a, diffuserTop(a) - .035).b]), 60, { hint: [0, 1, 0], margin: 9 }); // the carbon covers everything below
  const m = Patch.grid(R, range(0, R.range.a, 40), range(0, .6, 16)).refine({ angle: .10, max: .06, near: p => arch.dist(p) < .016 ? .024 : .06 }).clip(arch, .006, BIT.archR).clip(hem, 0, BIT.mouth).emit(bag);
  m.rim(bag, BIT.archR, inward(arch), { r: .006, lip: .016, depth: .04, seg: 4, wall: 'dark' });
  m.rim(bag, EDGE.b0, () => [0, 1, 0], { r: .003, depth: .02, flange: .018, dive: .03, seg: 3, wall: 'dark' });
  // Light line in the slot under the tail edge
  const n = line.pts.length - 1, end = Math.round(n * .92 / line.length);
  sweep(bag, 'lightRed', line, (p, n0, t, i) => { const o = unit([t[0], 0, t[2]]), open = drop(i / n * line.length), h = Math.max(.0003, (open - .0145) * .46), y0 = p[1] - (open + .0145) / 2; return [[-.018, h], [-.011, h], [-.009, 0], [-.011, -h], [-.018, -h]].map(([x, y]) => [p[0] + o[0] * x, y0 + y, p[2] + o[2] * x]); }, { to: end });
  diffuser(bag, R, at);
}

/** Upper edge of the carbon over the arc length from the centre: raised shoulders above the exhaust, then down to the wheel. */
const diffuserTop = cubic([[-.1, .440], [0, .440], [.2, .440], [.38, .441], [.45, .452], [.53, .492], [.60, .505], [.72, .505], [.83, .497], [.92, .462], [1.05, .372], [1.18, .275], [1.36, .205]]);
function diffuser(bag, R, at) {
  const A = R.range.a, end = A * .985, mirror = true;
  // Upper edge with raised shoulders over the exhaust, lower edge, and the section between them: [t, height share, offset from the fascia]
  const E = diffuserTop;
  const F = cubic([[-.1, .262], [0, .262], [.25, .260], [.40, .245], [.52, .222], [.8, .200], [1.0, .180], [A, .165]]);
  const prof = cubic([[0, 0, -.014], [.05, 0, .004], [.10, .02, .017], [.16, .07, .022], [.24, .17, .022], [.30, .215, .016], [.36, .25, .009], [.44, .32, .008], [.6, .56, .011], [.78, .86, .016], [.87, .97, .014], [.94, 1.0, .004], [1, 1.0, -.03]]);
  const shell = (s, t) => { const a = s * end, [k, o] = prof(t), y = mix(E(a), F(a), k), f = at(a, Math.max(y, .195)), h = unit([f.n[0], 0, f.n[2]]); return [f.p[0] + h[0] * o, y, f.p[2] + h[2] * o]; };
  bag.grid('carbon', 60, 22, shell, { mirror, sign: -1 });
  const face = (x, y) => { let lo = 0, hi = 1; for (let k = 0; k < 22; k++) { const c = (lo + hi) / 2; at(c * end, y).p[0] < x ? lo = c : hi = c; } const f = at(lo * end, y), h = unit([f.n[0], 0, f.n[2]]); return add(f.p, h, .012); };
  // Exhaust: two round tips per side, cut along the plan curve of the tail
  for (const x of [.60, .738]) {
    const r = .053, slope = (face(x + .05, .325)[2] - face(x - .05, .325)[2]) / .1, c = [x, .325, face(x, .325)[2] - .036];
    const turn = (mat, prof, nv = 1) => bag.grid(mat, 36, (prof.length - 1) * nv, (s, t) => { const a = s * Math.PI * 2, k = clamp(t * (prof.length - 1), 0, prof.length - 1 - 1e-6), i = Math.floor(k), f = k - i, q = mix(prof[i][0], prof[i + 1][0], f), z = mix(prof[i][1], prof[i + 1][1], f); return [c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q, c[2] + z + Math.cos(a) * q * slope - Math.sin(a) * q * .08]; }, { mirror });
    turn('chrome', [[r, .10], [r, .008], [r - .001, .003], [r - .004, 0], [r - .007, .002], [r - .009, .008], [r - .012, .05]]); turn('gap', [[r - .012, .05], [.004, .34]]);
    turn('gap', [[r, .030], [r + .0045, .0290], [r + .0055, .05]]);
  }
  // Tunnel with upright fins
  const back = x => at(clamp(x, 0, .8), .28).p[2];
  bag.grid('dark', 24, 8, (s, t) => { const a = s * .98, p = at(a, .28).p; return [p[0] * .985, mix(F(a) + .004, mix(.135, .172, step(.55, .78, p[0])), t ** .7), mix(p[2] + .035, -1.70, t)]; }, { mirror });
  for (const x of [.085, .20, .315, .43]) {
    const z = back(x) + .06, w = .003, side = [[F(x) + .004, z], [.196, z + .03], [.150, z + .20], [.132, -1.80], [.20, -1.86]];
    bag.flat('carbon', [...[-1, 1].map(s => side.map(([y, q]) => [x + s * w, y, q])), ...[0, 1, 2].map(i => [[x - w, ...side[i]], [x + w, ...side[i]], [x + w, ...side[i + 1]], [x - w, ...side[i + 1]]])], mirror);
  }
  plate(bag, face(0, .43)[2] - .012, face(0, .29)[2] - .006);
  badge(bag, (u, v) => at(u, .665 + v), .062); lettering(bag, (u, v) => at(u, .588 + v), 'HAYATE', .0125);
}

/** Number plate with an invented number. */
function plate(bag, zTop, zLow) {
  const y0 = .283, y1 = .433, z = (y, o) => mix(zLow, zTop, (y - .29) / .14) - .006 - o, quad = (mat, xa, xb, ya, yb, o) => bag.flat(mat, [[[xa, ya, z(ya, o)], [xb, ya, z(ya, o)], [xb, yb, z(yb, o)], [xa, yb, z(yb, o)]]]);
  quad('blackPlastic', -.170, .170, y0 - .006, y1 + .006, 0); quad('plate', -.163, .163, y0, y1, .002);
  const seg = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 5: 'afgcd', 7: 'abc', 8: 'abcdefg', '-': 'g' };
  const glyph = (ch, x, y, w, h, b) => { for (const s of seg[ch]) { const [xa, xb, ya, yb] = { a: [0, w, h - b, h], b: [w - b, w, h / 2, h], c: [w - b, w, 0, h / 2], d: [0, w, 0, b], e: [0, b, 0, h / 2], f: [0, b, h / 2, h], g: [0, w, h / 2 - b / 2, h / 2 + b / 2] }[s]; quad('blackPlastic', -(x + xa), -(x + xb), y + ya, y + yb, .003); } };
  [...'25-07'].forEach((c, i) => glyph(c, -.125 + i * .052, y0 + .016, c === '-' ? .026 : .038, .078, .0085)); [...'538'].forEach((c, i) => glyph(c, -.035 + i * .026, y0 + .112, .017, .026, .004));
}

/** Own brand mark: a spindle with three swept feathers per side, a gust of wind seen as a wing. on(u, v) places it on a surface. */
function badge(bag, on, size, { mat = 'emblem', mirror = false } = {}) {
  const put = (u, v, h) => { const f = on(u * size, v * size); return add(f.p, f.n, h * size); }, e = .01, o = on(0, 0);
  const hand = Math.sign(dot(cross(sub(on(e, 0).p, o.p), sub(on(0, e).p, o.p)), o.n));
  for (const m of [1, -1]) for (let k = 0; k < 3; k++) bag.grid(mat, 12, 4, (s, t) => { // feather: thin at the tip, arched
    const w = (.115 - .02 * k) * Math.sin(Math.PI * (.12 + .86 * s)) ** .7, q = (t - .5) * 2, r = 1 - .24 * k; return put(m * (.10 + s * r), .30 - .27 * k + .42 * s * s * (1 - .25 * k) + q * w, .012 + .055 * (1 - q * q));
  }, { sign: m * hand, mirror });
  bag.grid(mat, 10, 6, (s, t) => { const q = (t - .5) * 2, w = .055 * Math.sin(Math.PI * s) ** .6; return put(w * q, .52 - 1.05 * s, .012 + .06 * (1 - q * q)); }, { sign: -hand, mirror });
}

/** Script of thin raised strokes, centred on on(0, 0). Letters read from behind the car, where +x points to the left. */
function lettering(bag, on, text, h) {
  const strokes = { H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, .5, 1, .5]], A: [[0, 0, .5, 1], [.5, 1, 1, 0], [.2, .36, .8, .36]], Y: [[0, 1, .5, .48], [1, 1, .5, .48], [.5, .48, .5, 0]], T: [[0, 1, 1, 1], [.5, 1, .5, 0]], E: [[0, 0, 0, 1], [0, 1, .9, 1], [0, .5, .8, .5], [0, 0, .9, 0]] };
  const w = h * .95, pitch = h * 1.95, u0 = -((text.length - 1) * pitch + w) / 2, b = h * .075;
  [...text].forEach((c, i) => { for (const [x0, y0, x1, y1] of strokes[c]) {
    const p = [u0 + i * pitch + x0 * w, y0 * h], q = [u0 + i * pitch + x1 * w, y1 * h], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [-(q[1] - p[1]) / l * b, (q[0] - p[0]) / l * b];
    const put = (u, v) => { const f = on(-u, v); return add(f.p, f.n, .0012); }; bag.flat('emblem', [[put(p[0] - n[0], p[1] - n[1]), put(q[0] - n[0], q[1] - n[1]), put(q[0] + n[0], q[1] + n[1]), put(p[0] + n[0], p[1] + n[1])]]);
  } });
}

/** Mirrors on slim stalks. */
function mirrors(bag, S) {
  const c = [.985, .930, .425], R = [.098, .044, .052], sp = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  bag.grid('paint', 30, 18, (s, t) => { const a = s * Math.PI * 2, b = (t - .5) * Math.PI, k = sp(Math.cos(b), .8), x = sp(Math.cos(a), .85) * k, y = Math.sin(b), z = sp(Math.sin(a), .85) * k; return [c[0] + x * R[0] * (1 - .12 * y), c[1] + y * R[1] + x * .010, c[2] + z * R[2] * (z < 0 ? .42 : 1.15) * (1 - .15 * x) - x * .02]; }, { mirror: true, sign: -1 });
  bag.grid('chrome', 28, 5, (s, t) => { const a = s * Math.PI * 2; return [c[0] + sp(Math.cos(a), .75) * R[0] * .84 * t, c[1] + sp(Math.sin(a), .75) * R[1] * .80 * t + Math.cos(a) * t * .008, c[2] - R[2] * .43 - .0015 - Math.cos(a) * t * .018]; }, { mirror: true });
  const foot = frame(S, .82, 1.80), F = curve3([add(foot.p, foot.n, -.006), add(foot.p, foot.n, .030), [.905, .888, .475], [.955, .905, .440]]);
  bag.grid('blackPlastic', 14, 20, (s, t) => { const p = F(t), a = s * Math.PI * 2, w = mix(.030, .017, step(0, .5, t)); return [p[0] + Math.cos(a) * .0055, p[1] + Math.cos(a) * .0055, p[2] + Math.sin(a) * w]; }, { mirror: true });
}

/** Fuel cap on the right haunch: a round shut line drawn on the skin. */
function fuelCap(bag, S) {
  bag.grid('gap', 48, 1, (s, t) => { const a = s * Math.PI * 2, r = .070 + t * .0036, f = frame(S, -.80 + Math.cos(a) * r, 3.36 + Math.sin(a) * r); return add(f.p, f.n, .0006); });
}

/** Low smoked deflector on the cowl ahead of each seat. */
function deflector(bag, trim) {
  const P = trim.pts, idx = P.map((p, i) => i).filter(i => P[i][2] > .27), wrap = idx.findIndex((v, k) => k && v !== idx[k - 1] + 1), from = wrap > 0 ? idx[wrap] : idx[0], to = from + idx.length - 1;
  const sec = (h0, h1, th, x0 = 0) => (p, n, t) => { const k = step(.10, .36, p[0]) * step(.775, .42, p[0]), at = (x, y) => add(add(p, t, -.016 + x0 + x), n, y - .012 * step(.14, 0, k)), top = Math.max(h0 + .0005, h1 * k), lean = h1 * .5 * k; return [at(-th, h0), at(-th + lean, top), at(-th * .5 + lean, top + th * .4), at(lean, top), at(0, h0)]; };
  sweep(bag, 'lens', trim, sec(.004, .062, .005), { from, to }); sweep(bag, 'blackPlastic', trim, sec(-.003, .013, .008, .0025), { from, to });
}

function wells(bag, onSkin, archF, archR) {
  for (const a of [archF, archR]) {
    const r = a.r - .001, x0 = .47, a0 = -.54, a1 = Math.PI + .54, xs = range(0, 1, 24).map(s => { const q = mix(a0, a1, s); return onSkin(a.z + Math.cos(q) * r, a.y + Math.sin(q) * r)[0] - .034; });
    const xo = cubic(xs.map((x, i) => [i / 24, x]));
    bag.grid('dark', 40, 6, (s, t) => { const q = mix(a0, a1, s); return [mix(x0, xo(s), t), a.y + Math.sin(q) * r, a.z + Math.cos(q) * r]; }, { mirror: true });
    bag.grid('dark', 44, 3, (s, t) => { const q = mix(a0 - .5, a1 + .5, s), l = t * Math.min(r, (a.y - .128) / Math.max(-Math.sin(q), 1e-6)); return [x0, a.y + Math.sin(q) * l, a.z + Math.cos(q) * l]; }, { mirror: true }); // closed down to the floor
  }
}

function floor(bag, S) {
  const hw = z => { const w = q => step(.42, .36, Math.abs(z - q)); return mix(mix(z > 1.6 ? .62 : .83, .47, w(1.36)), .47, w(-1.36)); };
  bag.grid('dark', 80, 4, (s, t) => { const z = mix(2.0, -1.72, s); return [mix(0, hw(z), t), mix(.128, .152, step(.4, 1, t)), z]; }, { mirror: true });
  // Side skirt: a thin blade that grows towards the rear wheel
  bag.grid('carbon', 44, 14, (s, t) => {
    const z = mix(1.020, -1.016, s), f = frame(S, 1.575, 2.36 - z), w = mix(.012, .080, step(.05, 1, s)) * step(-.02, .16, s), rise = .035 * step(.72, 1.02, s), prof = [[-.02, .168], [.5, .160], [.95, .150], [1, .145], [.95, .139], [.5, .136], [-.6, .134]];
    const k = clamp(t * 6, 0, 6 - 1e-6), i = Math.floor(k), g = k - i, x = mix(prof[i][0], prof[i + 1][0], g) * w, y = mix(prof[i][1], prof[i + 1][1], g); return [f.p[0] + x, mix(.158, y, step(-.01, .10, s)) + rise * clamp(x / w, 0, 1), z];
  }, { mirror: true });
}
