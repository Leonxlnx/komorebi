// Own forged wheel "Kazakiri" (flight feather): nine swept blades, each with a raised quill, a narrow leading vane and a wide trailing vane, bronze in front and dark at the sides.
// Held by one central lock ring. Tyre with cut tread and raised lettering, drilled disc, six-piston caliper.
// Wheel space: origin in the wheel centre, +X out of the car on the left side. The right wheel is the mirrored left one, only its lettering is not.
import { CAR } from '../spec.js';
import { TAU, len, clamp, lerp, smooth, vec, mesh, merge, part, move, mirrorX, surf, outline, curve2, lathe, rbox, turned, tube, sdfMesh, smin, smax, box3, lettering, textWidth } from './geo.js';
import { emblem } from './emblem.js';

const SEG = 80, BLADES = 9, SWEEP = 0.46; // SWEEP: how far the tip of a blade runs ahead of its root, in radians. The rim lacquer in materials.js uses both numbers too.
const polar = (x, r, t) => [x, r * Math.cos(t), r * Math.sin(t)];

function dims(axle) {
  const F = axle === 'front', R = F ? CAR.wheelRadiusFront : CAR.wheelRadiusRear, W = F ? CAR.tyreWidthFront : CAR.tyreWidthRear, rim = F ? CAR.rimRadiusFront : CAR.rimRadiusRear;
  const hw = W / 2;
  return { F, R, W, hw, rim, lip: hw - 0.0125, hub: hw - 0.036, disc: F ? 0.199 : 0.192, discX: F ? -0.030 : -0.042, size: F ? '255/35 ZR20' : '325/30 ZR20' };
}

/* ---------- rim ---------- */
// Radius of the barrel wall seen from outside, as a function of depth.
const barrel = (d, x) => { const k = d.lip - x; return d.rim - 0.0095 - 0.010 * smooth(0, 0.045, k) - 0.013 * smooth(0.05, 0.10, k) + 0.012 * smooth(d.W - 0.075, d.W - 0.03, k); };

function rim(d) {
  const L = d.lip, r = d.rim, face = outline([[L - 0.022, r + 0.0012], [L, r + 0.0008, 0.003], [L, r - 0.0062, 0.0008]], { seg: 2 });
  const step = outline([[L, r - 0.0062], [L - 0.0022, r - 0.0072, 0.0005], [L - 0.0030, r - 0.0094]], { seg: 2 }), wall = [];
  const N = 9; for (let k = 0; k <= N; k++) { const x = L - 0.003 - (d.W - 0.034) * (k / N) ** 1.35, e = 1e-4, g = (barrel(d, x + e) - barrel(d, x - e)) / (2 * e), l = len(1, g); wall.push({ a: x, b: barrel(d, x), na: g / l, nb: -1 / l }); }
  const back = outline([[-d.hw + 0.0185, barrel(d, L - d.W + 0.031)], [-d.hw + 0.0125, r - 0.006, 0.002], [-d.hw + 0.0125, r + 0.0008, 0.003], [-d.hw + 0.034, r + 0.0012]], { seg: 2 });
  return { face: [lathe(face, SEG, { flip: true }), lathe(step, SEG, { flip: true }), lathe(wall.slice(0, 2), SEG)], dark: [lathe(wall.slice(1), SEG), lathe(back, 40)] };
}

// One flight feather. Its root lies on +Y and it bends in the direction of rotation, which is the same on both sides of the car, so left and right wheels mirror each other.
const sweep = r => SWEEP * clamp((r - 0.05) / 0.22, 0, 1.1) ** 1.5;
function blade(d) {
  const r0 = 0.040, rl = d.rim - 0.008, H = d.hub, top = d.lip - 0.004;
  const s = r => clamp((r - r0) / (rl - r0), 0, 1.05);
  const ridgeX = r => lerp(H, top, s(r) ** 1.4);
  const flare = (r, end, R) => { const k = clamp(r - (end - R), 0, R * 0.995); return R - Math.sqrt(R * R - k * k); };
  const cove = k => smooth(0.84, 1.03, k) ** 1.5; // the blade curls up into the barrel
  const line = (w, x) => ({ w, x });
  // Every line of the blade: (radius, radius where it meets the barrel) -> offset from the quill along the circle (positive runs ahead) and depth.
  // The trailing vane falls away from the quill, so that both vanes catch different light.
  const lead = (r, e) => { const k = s(r); return line(lerp(0.0072, 0.0165, k ** 1.2) + flare(r, e, 0.009), ridgeX(r) - lerp(0.0012, 0.0036, k) + 0.002 * cove(k)); };
  const trail = (r, e) => { const k = s(r); return line(-lerp(0.0078, 0.0440, k ** 1.35) - flare(r, e, 0.012), ridgeX(r) - lerp(0.0014, 0.0165, k ** 1.2) + 0.004 * cove(k)); };
  const quill = (side, up) => r => { const k = s(r), h = 0.0042 * (1 - smooth(0.72, 1, k)); return line(side * lerp(0.0036, 0.0021, k) * (up ? 0.5 : 1), ridgeX(r) + (up ? h : 0)); };
  const backX = r => ridgeX(r) - lerp(0.026, 0.042, s(r)), Lb = (r, e) => line(lead(r, 1).w * 0.80 + flare(r, e, 0.003), backX(r)), Tb = (r, e) => line(trail(r, 1).w * 0.80 - flare(r, e, 0.003), backX(r));
  // All edges end in a small fillet that fades towards the back. Every line runs from under the lock ring to just inside the barrel wall at its own depth.
  const at = (f, t) => { let end = d.rim - 0.015; for (let q = 0; q < 3; q++) end = barrel(d, f(end, end).x); const r = lerp(r0, end + 0.0010, 0.12 * t + 0.88 * (1 - (1 - t) ** 1.8)), p = f(r, end); return polar(p.x, r, sweep(r) + p.w / r); };
  const shift = (f, dw, dx) => (r, e) => { const q = f(r, e); return line(q.w + dw, q.x + dx); }, B = 0.0015; // bevel along both edges
  const Lo = shift(lead, 0, -B), L1 = shift(lead, -B, 0), To = shift(trail, 0, -B), T1 = shift(trail, B, 0), Qa = quill(1, 0), Qb = quill(1, 1), Qc = quill(-1, 1), Qd = quill(-1, 0);
  // A straight chord between two edges would lift off the round wall, so every point keeps its radius and the end row is put on the wall.
  const N = 15, outward = { away: p => [p[0] - 1, p[1], p[2]] }, side = { away: p => { const r = len(p[1], p[2]); return polar(backX(Math.min(d.rim, r)) - 0.02, r, sweep(r) - 0.004 / r); } };
  const strip = (f, g, nu, hollow = 0, look = outward) => {
    const row = (a, b, u, t) => { const q = vec.mix(a, b, u); q[0] -= 4 * u * (1 - u) * hollow * (0.35 + 0.65 * t); return { q, r: lerp(len(a[1], a[2]), len(b[1], b[2]), u) }; };
    const a1 = at(f, 1), b1 = at(g, 1), miss = u => { const { q, r } = row(a1, b1, u, 1); return barrel(d, q[0]) + 0.0010 - r; };
    return surf((u, t) => { const { q, r } = row(at(f, t), at(g, t), u, t), k = (r + smooth(0.6, 1, t) * miss(u)) / len(q[1], q[2]); return [q[0], q[1] * k, q[2] * k]; }, nu, N, look);
  };
  return {
    face: [strip(Lo, L1, 1), strip(L1, Qa, 2, 0.0012), strip(Qa, Qb, 1), strip(Qb, Qc, 1), strip(Qc, Qd, 1), strip(Qd, T1, 5, 0.0034), strip(T1, To, 1)],
    dark: [strip(Lo, Lb, 2, 0, side), strip(To, Tb, 2, 0, side), strip(Lb, Tb, 1, 0, side)], ridgeX,
  };
}

function hub(d, ridgeX) {
  const faceX = r => ridgeX(r) - 0.0052, stem = d.discX + 0.041 - d.hub + 0.0052; // the stem reaches back to the bell of the disc
  const lobe = t => 0.0655 + 0.0040 * (0.5 - 0.5 * Math.cos(BLADES * t)), rows = [0.038, 0.045, 0.056, 1, 1.03, 1.05, 1.04, 1.0, 0.96];
  const dx = [0, 0, 0, 0, -0.0008, -0.0035, -0.012, -0.022, stem], shell = (from, to) => surf((u, v) => {
    const t = u * TAU, k = lerp(from, to, v), i = Math.min(to - 1, Math.floor(k)), f = k - i, R = j => rows[j] < 0.5 ? rows[j] : lobe(t) * rows[j];
    const r = lerp(R(i), R(i + 1), f); return polar(faceX(Math.min(r, 0.07)) + lerp(dx[i], dx[i + 1], f), r, t);
  }, 72, to - from, { closeU: true, away: [-0.05, 0, 0], eps: 0.02 });
  // Central lock ring with a notch for each blade.
  const ring = [[0.0030, 0.0334, 0], [0.0036, 0.0350, 0], [0.0036, 0.0420, 0.6], [0.0024, 0.0446, 1], [-0.0090, 0.0450, 1]], X = d.hub;
  const lock = surf((u, v) => { const t = u * TAU, k = v * (ring.length - 1), i = Math.min(ring.length - 2, Math.floor(k)), q = vec.mix(ring[i], ring[i + 1], k - i); return polar(X + q[0], q[1] - 0.0042 * q[2] * smooth(0.45, 0.95, -Math.cos(BLADES * t)), t); }, 72, ring.length - 1, { closeU: true, away: [X - 0.03, 0, 0], eps: 0.02 });
  return { face: shell(0, 5), side: shell(5, rows.length - 1), lock };
}

function cap(d) {
  const x = d.hub + 0.0045;
  return {
    ring: turned([[-0.004 + x, 0.0335], [x, 0.0335, 0.0012], [x, 0.0302, 0.0006], [x - 0.0012, 0.0298]], 36),
    field: turned([[x - 0.0014, 0.0300], [x - 0.0006, 0.022], [x + 0.0001, 0.012], [x + 0.0003, 0.0001]], 28, [0, 0, 0], [1, 0, 0]),
    mark: emblem((u, v, h) => [x - 0.0006 + 0.0011 * h + 0.0004 * (1 - u * u - v * v), v * 0.0205, -u * 0.0205]),
  };
}

/* ---------- tyre ---------- */
function tyre(d) {
  const { R, hw, rim: q } = d, xs = hw - 0.034, xe = hw - 0.0025, drop = 0.026;
  const crown = x => { const a = Math.abs(x), t = clamp((a - xs) / (xe - xs)); return R - 0.0022 * Math.min(1, a / xs) ** 2 - drop * (1 - Math.sqrt(Math.max(0, 1 - t * t * 0.985))); };
  const depth = x => 0.0068 * (1 - smooth(xs + 0.012, xe - 0.003, Math.abs(x)));
  const side = curve2([[xe, crown(xe)], [hw - 0.0004, lerp(q, R, 0.55)], [hw, lerp(q, R, 0.42)], [hw - 0.0016, q + 0.021], [hw - 0.0048, q + 0.0135]], 9);
  const guard = outline([[hw - 0.0048, q + 0.0135], [hw - 0.0022, q + 0.0118, 0.001], [hw - 0.0030, q + 0.0075, 0.002], [hw - 0.0125, q + 0.0022, 0.003], [hw - 0.026, q - 0.001]], { seg: 2 });
  const floor = []; { const N = 9; for (let k = 0; k <= N; k++) { const x = lerp(-xe, xe, 0.5 - 0.5 * Math.cos(Math.PI * k / N)), f = v => crown(v) - depth(v), e = 5e-4, g = (f(Math.min(xe, x + e)) - f(Math.max(-xe, x - e))) / (2 * e), l = len(1, g); floor.push({ a: x, b: f(x), na: -g / l, nb: 1 / l }); } }
  const inner = side.concat(guard).map(p => ({ a: -p.a, b: p.b, na: -p.na, nb: p.nb }));
  const out = [lathe(floor, 56)];
  for (const s of [side, guard]) out.push(lathe(s, SEG, { flip: true }));
  out.push(lathe(inner.filter((_, k) => k % 3 === 0 || k === inner.length - 1), 40, { flip: true })); // hardly ever seen
  for (const [r, w] of [[lerp(q, R, 0.285), 0.0009], [lerp(q, R, 0.70), 0.0009]]) { // two fine moulded rings frame the lettering
    const x = sideX(side, r); out.push(lathe([{ a: x - 0.0002, b: r + w, na: 0.6, nb: 0.8 }, { a: x + 0.0008, b: r, na: 1, nb: 0 }, { a: x - 0.0002, b: r - w, na: 0.6, nb: -0.8 }], SEG));
  }
  return { carcass: out, tread: tread(d, crown, depth, xs, xe), sideAt: r => sideX(side, r) };
}
const sideX = (side, r) => { for (let k = 0; k < side.length - 1; k++) if ((side[k].b - r) * (side[k + 1].b - r) <= 0) return lerp(side[k].a, side[k + 1].a, (r - side[k].b) / (side[k + 1].b - side[k].b || 1)); return side.at(-1).a; };

// Directional tread. The centre rib is closed, the middle ribs carry swept teeth, the shoulder blocks run round the shoulder.
function tread(d, crown, depth, xs, xe) {
  const m = mesh(), P = 42, w = xs, pitch = TAU / P, mid = [0.0180, w * 0.60], sh = mid[1] + 0.0075;
  const sweepAng = a => -1.25 * pitch * (a / w) ** 1.25; // the centre leads, so the V bites forward
  const slope = x => { const a = Math.abs(x), e = 1e-3; return (crown(Math.min(xe, a + e)) - crown(Math.max(0, a - e))) / (2 * e) * Math.sign(x || 1); };
  // gap(k): groove width at k = 0 (inner end) .. 1 (outer end) of the block, in metres
  const block = (x0, x1, t0, gap, nx, nt, open) => {
    const inner = Math.abs(x0) < Math.abs(x1), g = []; const base = m.p.length / 3, w1 = nx + 1;
    for (let j = 0; j <= nt; j++) for (let i = 0; i <= nx; i++) {
      const k = i / nx, x = lerp(x0, x1, k), kk = inner ? k : 1 - k, half = gap(kk) / d.R / 2, t = t0 + sweepAng(Math.abs(x)) + lerp(half, pitch - half, j / nt), r = crown(x);
      // The shading rolls off a little towards the edges and reads as a soft, run-in corner.
      const ei = open !== 'in' && i === 0 ? -0.3 : open !== 'out' && i === nx ? 0.3 : 0, ej = half > 1e-5 ? (j === 0 ? -0.22 : j === nt ? 0.22 : 0) : 0, N = vec.norm([-slope(x) + ei, 1, ej]), c = Math.cos(t), s = Math.sin(t);
      g.push({ x, t, r }); m.p.push(...polar(x, r, t)); m.n.push(N[0], N[1] * c - N[2] * s, N[1] * s + N[2] * c);
    }
    for (let j = 0; j < nt; j++) for (let i = 0; i < nx; i++) { const a = base + j * w1 + i; m.i.push(a, a + 1, a + w1 + 1, a, a + w1 + 1, a + w1); }
    const wall = (ids, N) => { const o = m.p.length / 3; for (const id of ids) { const q = g[id], n = N(q); m.p.push(...polar(q.x, q.r, q.t), ...polar(q.x, q.r - depth(q.x) - 0.0004, q.t)); m.n.push(...n, ...n); } for (let k = 0; k < ids.length - 1; k++) { const a = o + k * 2; m.i.push(a, a + 1, a + 3, a, a + 3, a + 2); } };
    const row = j => Array.from({ length: nx + 1 }, (_, i) => j * w1 + i), col = i => Array.from({ length: nt + 1 }, (_, j) => j * w1 + i);
    if (gap(1) > 0) { wall(row(0), q => [0, Math.sin(q.t), -Math.cos(q.t)]); wall(row(nt), q => [0, -Math.sin(q.t), Math.cos(q.t)]); }
    if (open !== 'in') wall(col(0), () => [-1, 0, 0]); if (open !== 'out') wall(col(nx), () => [1, 0, 0]);
  };
  const tooth = k => 0.0058 * smooth(0.28, 0.8, k), slot = k => lerp(0.0022, 0.0062, k);
  for (let k = 0; k < P; k++) {
    const t = k * pitch, u = t + pitch / 2;
    block(-0.0105, 0.0105, t, () => 0, 2, 2);
    block(mid[0], mid[1], t, tooth, 3, 1); block(-mid[1], -mid[0], u, tooth, 3, 1);
    block(sh, xe, t, slot, 5, 1, 'out'); block(-xe, -sh, u, slot, 4, 1, 'in');
  }
  return m;
}

function sidewallText(d, sideAt, side) {
  const { R, rim: q } = d, m = [], dir = side > 0 ? -1 : 1, rows = lerp(q, R, 0.345), H = (R - q) * 0.27;
  const write = (text, t0, r0, h, wt) => { const W = textWidth(text, 0.36) * h; m.push(lettering(text, (u, v, k) => { const r = r0 + v * h, t = t0 + dir * (u * h - W / 2) / (r0 + h / 2); return polar(sideAt(r) + 0.0014 * k - 0.0003, r, t); }, { weight: wt, track: 0.36, slant: 0.18, split: h > 0.014 ? 0.52 : 9 })); };
  write('KOGARASHI', 0, rows, H, 0.2); write('KOGARASHI', Math.PI, rows, H, 0.2);
  write(d.size, Math.PI / 2, rows + H * 0.2, H * 0.52, 0.17); write('SPORT R', -Math.PI / 2, rows + H * 0.2, H * 0.52, 0.17);
  const ribs = mesh(), r1 = rows + H * 0.12, r2 = rows + H * 0.88; // fine radial knurling fills the ring between the words
  for (const c of [1, 3, 5, 7]) for (let k = -9; k <= 9; k++) {
    const t = c * Math.PI / 4 + k * 0.0125, w = 0.0011 / r2, o = ribs.p.length / 3;
    for (const r of [r1, r2]) for (const s of [-1, 0, 1]) { ribs.p.push(...polar(sideAt(r) + (s ? -0.0002 : 0.0008), r, t + s * w)); ribs.n.push(...vec.norm([1, -Math.sin(t) * s, Math.cos(t) * s])); }
    ribs.i.push(o, o + 1, o + 4, o, o + 4, o + 3, o + 1, o + 2, o + 5, o + 1, o + 5, o + 4);
  }
  return [m, ribs];
}

/* ---------- brake ---------- */
function brakeDisc(d) {
  const x1 = d.discX + 0.017, x0 = d.discX - 0.017, ro = d.disc, ri = 0.122, rows = 4, cols = 26, face = mesh(), hole = mesh();
  const r = k => lerp(ri + 0.004, ro - 0.003, k / rows), hr = 0.0034, step = TAU / cols;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const t0 = (i + (j % 2) * 0.5) * step, ra = r(j), rb = r(j + 1), rm = (ra + rb) / 2, tm = t0 + step / 2, o = face.p.length / 3, h = hole.p.length / 3;
    const ring = [[ra, t0], [ra, tm], [ra, t0 + step], [rm, t0 + step], [rb, t0 + step], [rb, tm], [rb, t0], [rm, t0]];
    for (let k = 0; k < 8; k++) {
      const [R, T] = ring[k], a = Math.atan2(R - rm, (T - tm) * rm), H = [rm + Math.sin(a) * hr, tm + Math.cos(a) * hr / rm];
      face.p.push(...polar(x1, R, T), ...polar(x1, ...H)); face.n.push(1, 0, 0, 1, 0, 0);
      hole.p.push(...polar(x1, ...H), ...polar(x1 - 0.006, ...H)); const N = polar(0, -Math.sin(a), tm), M = [0, Math.sin(tm) * Math.cos(a), -Math.cos(tm) * Math.cos(a)]; for (let q = 0; q < 2; q++) hole.n.push(0, N[1] + M[1], N[2] + M[2]);
      const n = (k + 1) % 8; face.i.push(o + k * 2, o + n * 2, o + n * 2 + 1, o + k * 2, o + n * 2 + 1, o + k * 2 + 1); hole.i.push(h + k * 2, h + n * 2, h + n * 2 + 1, h + k * 2, h + n * 2 + 1, h + k * 2 + 1);
    }
  }
  const edge = [lathe(outline([[x1, r(rows)], [x1, ro, 0.0008], [x1 - 0.010, ro, 0.0006], [x1 - 0.010, ro - 0.02]], { seg: 1 }), 64, { flip: true }), lathe(outline([[x0 + 0.010, ro - 0.02], [x0 + 0.010, ro, 0.0006], [x0, ro, 0.0008], [x0, ri]], { seg: 1 }), 48, { flip: true }), lathe(outline([[x1 - 0.004, ri], [x1, ri], [x1, r(0)]]), 52, { flip: true })];
  const vanes = []; for (let k = 0; k < 36; k++) { const t = k * TAU / 36, e = 0.0018 / ro, a = polar(x0 + 0.01, ro - 0.0015, t - e), b = polar(x0 + 0.01, ro - 0.0015, t + e), n = polar(0, 1, t); vanes.push({ p: [...a, x1 - 0.01, a[1], a[2], x1 - 0.01, b[1], b[2], ...b], n: [...n, ...n, ...n, ...n], i: [0, 1, 2, 0, 2, 3] }); }
  const slot = lathe([{ a: x1 - 0.0055, b: ri, na: 1, nb: 0 }, { a: x1 - 0.0055, b: ro - 0.012, na: 1, nb: 0 }], 48);
  const bell = lathe(outline([[x1 - 0.004, ri + 0.001], [x1 + 0.0015, ri + 0.001, 0.001], [x1 + 0.0015, 0.108, 0.003], [x1 + 0.024, 0.098, 0.006], [x1 + 0.024, 0.05]], { seg: 1 }), 44, { flip: true });
  const pins = []; for (let k = 0; k < 10; k++) { const t = (k + 0.5) * TAU / 10; pins.push(turned([[0, 0.0052], [0.0022, 0.0052, 0.0008], [0.0022, 0.0024], [0.0008, 0.0022], [0.0008, 0.0001]], 6, polar(x1 + 0.0015, 0.1145, t), [1, 0, 0], 1)); }
  return { face: [face, hole, edge, vanes], slot, bell, pins };
}

// Monobloc six-piston caliper. The casting is a distance field in (arc, radius, depth) coordinates, so its edges are cast-soft; bores and lettering sit on its flat face.
function caliper(d) {
  const tc = d.F ? -1.66 : 1.48, rm = 0.170, xo = d.discX + 0.058, xi = d.discX - 0.024, bores = [[-0.049, 0.0165], [0, 0.0185], [0.049, 0.0165]];
  const mid = (xo + d.discX + 0.021) / 2, half = (xo - d.discX - 0.021) / 2;
  const f = (x, y, z) => {
    const r = len(y, z); let t = Math.atan2(z, y) - tc; t -= TAU * Math.round(t / TAU);
    const a = t * rm, b = r - rm, aa = Math.abs(a);
    // Plan view: outer edge follows the disc, the inner edge steps in between the bores, the ends are cut at an angle.
    const low = -0.045 + 0.010 * smooth(0.012, 0.030, aa) - 0.006 * smooth(0.030, 0.046, aa) + 0.016 * smooth(0.058, 0.085, aa);
    const plan = smax(smax(b - 0.0475, low - b, 0.012), aa - 0.090 + 0.35 * Math.max(0, b - 0.01), 0.018);
    const top = x - xo + 0.010 * smooth(0.024, 0.046, b), body = smax(plan, smax(top, mid - half - x, 0.004), 0.011); // face falls away towards the bridge
    const bridge = smax(box3(a, b - 0.0385, x - (xo - 0.012 + xi) / 2, 0.076, 0.0095, (xo - 0.012 - xi) / 2, 0.004), -box3(aa - 0.030, b - 0.03, x - d.discX, 0.021, 0.04, 0.0135, 0.004), 0.004);
    return smin(body, bridge, 0.006);
  };
  const ext = 0.118, cy = Math.cos(tc) * rm, cz = Math.sin(tc) * rm;
  const body = sdfMesh(f, [xi - 0.006, cy - ext, cz - 0.07, xo + 0.008, cy + ext, cz + 0.07], 0.0071, { keep: x => x > d.discX - 0.021 });
  const covers = bores.map(([c, r]) => turned([[-0.002, r], [0.0022, r, 0.0012], [0.0022, r - 0.0035, 0.0006], [0.0004, r - 0.0045], [0.0004, r - 0.0062]], 22, polar(xo, rm - 0.012, tc + c / rm)));
  const steel = bores.map(([c, r]) => turned([[0.0003, r - 0.0062], [0.0016, r - 0.0064, 0.0006], [0.0016, 0.0050], [0.0002, 0.0046], [0.0002, 0.0001]], 18, polar(xo, rm - 0.012, tc + c / rm)));
  steel.push(tube(Array.from({ length: 9 }, (_, k) => polar(xo - 0.018, rm + 0.0535, tc + lerp(-0.22, 0.22, k / 8))), 0.0022, 6));
  const pads = [move(rbox(0.012, 0.075, 0.125, 0.003), polar(d.discX + 0.0235, rm - 0.008, tc), [tc, 0, 0])];
  return { body: [body, covers], steel, pads, tc, xo, rm };
}
function caliperText(c, side) {
  const h = 0.0115, text = 'HAYATE', W = textWidth(text, 0.4) * h, r0 = c.rm + 0.0115, dir = side > 0 ? -1 : 1;
  return lettering(text, (u, v, k) => polar(c.xo - 0.0004 + 0.0013 * k, r0 + v * h, c.tc + dir * (u * h - W / 2) / r0), { weight: 0.21, slant: 0.2, track: 0.4 });
}

/* ---------- assembly ---------- */
const cache = new Map();
function base(axle) {
  if (cache.has(axle)) return cache.get(axle);
  const d = dims(axle), R = rim(d), s = blade(d), h = hub(d, s.ridgeX), c = cap(d), t = tyre(d), b = brakeDisc(d), k = caliper(d), dark = [], silver = [];
  for (let q = 0; q < BLADES; q++) { const a = q * TAU / BLADES; for (const m of s.dark) dark.push(move(m, [0, 0, 0], [a, 0, 0])); for (const m of s.face) silver.push(move(m, [0, 0, 0], [a, 0, 0])); }
  const va = SWEEP + TAU / BLADES * 0.45, vr = barrel(d, d.lip - 0.03), valve = turned([[-0.004, 0.0052], [0.006, 0.0052, 0.001], [0.007, 0.0034], [0.019, 0.0034, 0.0004], [0.019, 0.0044], [0.029, 0.0044, 0.001], [0.029, 0.0001]], 10, polar(d.lip - 0.032, vr, va), polar(0.55, -0.83, va));
  // Dust shield behind the disc, closed on both sides so that nobody looks through the wheel from the back.
  const plate = dx => [[-0.026, 0.03, 1, 0], [-0.026, 0.21, 1, 0], [-0.018, 0.226, 0.7, -0.7]].map(([x, r, na, nb]) => ({ a: d.discX + x + dx, b: r, na, nb }));
  const shield = merge(lathe(plate(0), 40), lathe(plate(-0.0015), 40, { flip: true }));
  const res = { d, t, k, spin: [['rim-face', 'rimFace', [R.face, silver, h.face]], ['rim-dark', 'rimDark', [R.dark, dark, h.side]], ['cap-ring', 'chrome', [c.ring]], ['hub-steel', 'steel', [h.lock, b.pins]], ['hub-black', 'dark', [b.slot]], ['valve', 'blackPlastic', [valve]],
    ['cap', 'enamel', [c.field]], ['tyre', 'rubber', [t.carcass, t.tread]], ['disc', 'disc', [b.face]], ['disc-bell', 'blackPlastic', [b.bell]]].map(([n, m, g]) => [n, m, merge(g)]),
    capMark: c.mark, fixed: [['caliper', 'caliper', merge(k.body)], ['caliper-steel', 'steel', merge(k.steel)], ['brake-dark', 'dark', merge(k.pads, shield)]] };
  cache.set(axle, res); return res;
}

// side: +1 left, -1 right. axle: 'front' | 'rear'. spin turns with the wheel, fixed only follows steering and suspension.
export function buildWheel(side = 1, axle = 'front') {
  const b = base(axle), M = side > 0 ? m => m : mirrorX, make = ([n, m, g]) => part(`wheel-${n}`, m, M(g));
  const [text, ribs] = sidewallText(b.d, b.t.sideAt, side);
  const spin = [...b.spin.map(make), make(['tyre-text', 'cloth', merge(text)]), make(['tyre-ribs', 'rubber', ribs]), make(['cap-mark', 'emblem', side > 0 ? b.capMark : mirrorZ(b.capMark)])];
  const fixed = [...b.fixed.map(make), make(['caliper-text', 'emblem', caliperText(b.k, side)])];
  return { spin, fixed };
}
// Pre-mirrored along the car so that the later X mirror gives a readable mark again.
function mirrorZ(m) { const r = { p: m.p.slice(), n: m.n.slice(), i: m.i.slice() }; for (let k = 2; k < r.p.length; k += 3) { r.p[k] = -r.p[k]; r.n[k] = -r.n[k]; } return r; }
