// The tub around the seats: floor, doors, bulkheads, centre tunnel, dashboard with the driver's cowl and digital display, pedals.
// It is a closed shell, so no gap opens between body and interior.
import { clamp, lerp, smooth, vec, mesh, part, move, surf, tube, outline, rbox, turned, stitches, lettering, ribbon, textWidth, curve3 } from './geo.js';
import { table } from './seat.js';
import { STEERING } from './steering.js';

const DX = 0.37, bell = (x, w) => Math.exp(-((x / w) ** 2)), FLOOR = 0.155;
const inside = [0, 0.62, -0.1];
// Offset a surface function along its own normal.
const raise = (fn, h, eps = 2e-3) => (u, v) => {
  const p = fn(u, v), a = vec.sub(fn(Math.min(1, u + eps), v), fn(Math.max(0, u - eps), v)), b = vec.sub(fn(u, Math.min(1, v + eps)), fn(u, Math.max(0, v - eps))); let n = vec.norm(vec.cross(a, b));
  if (vec.dot(n, vec.sub(inside, p)) < 0) n = n.map(q => -q); return vec.mad(p, n, typeof h === 'function' ? h(u, v) : h);
};
// Padded panel: a patch of fn between u0..u1 and v0..v1 that swells out of its surface and dives back at the edges.
const pad = (fn, u0, u1, v0, v1, h, nu, nv) => surf(raise((a, b) => fn(lerp(u0, u1, a), lerp(v0, v1, b)), (a, b) => { const e = Math.max(Math.abs(2 * a - 1) ** 1, Math.abs(2 * b - 1)); return h * (1 - e ** 10) - 0.002 * smooth(0.96, 1, e); }), nu, nv, { toward: inside });
// Stitch row on a surface along a parameter line.
const seam = (fn, path, n, h, opt = { len: 0.010, gap: 0.0065, r: 0.0010 }) => { const p = [], q = []; for (let k = 0; k <= n; k++) { const [u, v] = path(k / n), a = raise(fn, h)(u, v), b = raise(fn, h + 0.01)(u, v); p.push(a); q.push(vec.norm(vec.sub(b, a))); } return stitches(p, q, opt); };

/* ---------- dashboard ---------- */
// u: right door to left door, v: from under the scuttle over the crest, down the face and back underneath.
const dashZ = table([[0, 0.640], [0.18, 0.470], [0.34, 0.320], [0.44, 0.250], [0.52, 0.222], [0.62, 0.222], [0.72, 0.240], [0.80, 0.262], [0.90, 0.350], [1, 0.640]]);
// The crest stays below the scuttle of the body, whose underside sits at 0.769 there.
const dashY = table([[0, 0.735], [0.18, 0.753], [0.34, 0.757], [0.44, 0.746], [0.52, 0.720], [0.62, 0.680], [0.72, 0.634], [0.80, 0.598], [0.90, 0.572], [1, 0.560]]);
const dash = (u, v) => {
  const x = lerp(-0.705, 0.705, u), face = Math.sin(Math.PI * clamp((v - 0.3) / 0.6)), wrap = smooth(0.46, 0.70, Math.abs(x));
  const y = dashY(v) - 0.022 * wrap * smooth(0.8, 0.2, v) + 0.008 * bell(x - DX, 0.2) * smooth(0.65, 0.35, v), z = dashZ(v) - 0.085 * wrap * face + 0.030 * bell(x + 0.36, 0.22) * face - 0.022 * bell(x, 0.10) * face;
  return [x, y, z];
};
function dashboard() {
  const red = pad(dash, 0.075, 0.415, 0.50, 0.66, 0.006, 22, 8), strip = surf(raise((a, b) => dash(lerp(0.075, 0.415, a), lerp(0.685, 0.735, b)), 0.0015), 22, 2, { toward: inside });
  const sew = [seam(dash, t => [lerp(0.03, 0.97, t), 0.405], 60, 0.0002), seam(dash, t => [lerp(0.085, 0.405, t), 0.487], 26, 0.0002), seam(dash, t => [lerp(0.085, 0.405, t), 0.672], 26, 0.0002)];
  // Brand script on the passenger side.
  const h = 0.016, W = textWidth('HAYATE', 0.55) * h, name = lettering('HAYATE', (a, b, k) => { const u = (0.705 - 0.36 - (a * h - W / 2)) / 1.41, v = 0.605 - b * h * 1.55; return raise(dash, 0.0046 + 0.0022 * k)(u, v); }, { weight: 0.15, track: 0.55, slant: 0.2 });
  // Round air vents: two in the middle, one near each door.
  const ring = [], black = [], fins = [];
  for (const u of [0.462, 0.538, 0.055, 0.945]) {
    const v = 0.575, c = raise(dash, 0.002)(u, v), n = vec.norm(vec.sub(raise(dash, 0.02)(u, v), c)), at = k => vec.mad(c, n, k);
    ring.push(turned([[-0.006, 0.0335], [0.006, 0.0335, 0.003], [0.007, 0.0290, 0.002], [0.001, 0.0275]], 22, c, n, 1)); black.push(turned([[0.0025, 0.0280], [-0.004, 0.018], [-0.006, 0.0001]], 14, c, n));
    const s = vec.norm(vec.cross(n, [0, 1, 0])), t = vec.cross(s, n);
    for (const k of [-0.0135, 0, 0.0135]) { const w = Math.sqrt(0.0275 ** 2 - k * k); fins.push(tube([-1, 0, 1].map(q => vec.mad(vec.mad(at(0.0015), t, k), s, q * w)), 0.0018, 4, { side: () => n })); }
    fins.push(turned([[0, 0.0055], [0.0065, 0.0055, 0.001], [0.0062, 0.0001]], 14, c, n));
  }
  return { shell: surf(dash, 44, 24, { toward: inside }), red, strip, sew, name, ring, black, fins };
}

// Driver's cowl: a thin hood that runs back over the display. u: around the arch, t: from the dash to the open mouth.
const COWL = { w: 0.158, y0: 0.708, h: 0.124, z0: 0.36, z1: 0.100 }; // grows out of the dash right behind the scuttle
const hood = inset => (u, t) => {
  const a = Math.PI * u, c = Math.cos(a), s = Math.sin(a), p = 0.72, g = smooth(0, 0.75, t), w = COWL.w * lerp(0.80, 1, g) - inset, h = COWL.h * lerp(0.30, 1, g) - inset;
  const z = lerp(COWL.z0, COWL.z1, t) + 0.045 * t * (1 - s) ** 1.5; // the mouth sweeps back at its feet
  return [DX + Math.sign(c) * Math.abs(c) ** p * w, COWL.y0 + Math.abs(s) ** p * h, z];
};
function cluster() {
  const axis = p => [DX, COWL.y0 + 0.02, p[2]], out = hood(0), inn = hood(0.007);
  const lip = tube(Array.from({ length: 33 }, (_, k) => vec.mix(out(k / 32, 0.997), inn(k / 32, 0.997), 0.5)), 0.0042, 7);
  const shell = surf(out, 32, 10, { away: axis }), liner = surf(inn, 28, 5, { toward: axis });
  const sew = (() => { const p = [], q = []; for (let k = 0; k <= 40; k++) { const u = lerp(0.03, 0.97, k / 40), a = out(u, 0.955), n = vec.sub(raise(out, 1)(u, 0.955), a), up = vec.dot(n, vec.sub(a, axis(a))) < 0 ? -1 : 1; p.push(a); q.push(n.map(c => c * up)); } return stitches(p, q, { len: 0.0085, gap: 0.0065, r: 0.0010, lift: 0.0009 }); })();
  // Display: leaned towards the driver's eyes. Screen coordinates sx (to the driver's right) and sy in metres.
  const C = [DX, 0.752, 0.196], tilt = 0.24, scr = (sx, sy, h = 0) => [C[0] - sx, C[1] + sy * Math.cos(tilt) + h * Math.sin(tilt), C[2] + sy * Math.sin(tilt) - h * Math.cos(tilt)];
  const frame = move(rbox(0.262, 0.092, 0.012, 0.005), scr(0, 0, -0.006), [tilt, 0, 0]), glass = surf((u, v) => scr(lerp(-0.125, 0.125, u), lerp(-0.041, 0.041, v), 0.0006), 1, 1, { away: [DX, 0.7, 1] });
  const M = (cx, cy, s) => (a, b, k) => scr(cx + a * s, cy + b * s, 0.0010 + 0.0002 * k), arc = (cx, cy, r, a0, a1, w, n) => { const m = mesh(); ribbon(m, Array.from({ length: n + 1 }, (_, k) => { const a = lerp(a0, a1, k / n); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }), w, M(0, 0, 1)); return m; };
  const A0 = Math.PI * 1.18, A1 = -Math.PI * 0.18, ticks = mesh(); for (let k = 0; k <= 9; k++) { const a = lerp(A0, A1, k / 9); ribbon(ticks, [[0.0270, 0], [0.0325, 0]].map(([r]) => [r * Math.cos(a), -0.004 + r * Math.sin(a)]), 0.0006, M(0, 0, 1)); }
  const white = [arc(0, -0.004, 0.0350, A0, lerp(A0, A1, 0.76), 0.0007, 26), ticks, lettering('N', M(-0.0045, -0.010, 0.0125), { weight: 0.2 }), lettering('0', M(-0.0705, -0.006, 0.014), { weight: 0.16 }), lettering('123', M(0.057, 0.004, 0.0075), { weight: 0.16, track: 0.4 })];
  const bars = mesh(); for (const [x, y, w] of [[-0.092, -0.022, 0.042], [0.056, -0.008, 0.040], [0.056, -0.018, 0.030], [0.056, -0.028, 0.036]]) ribbon(bars, [[x, y], [x + w, y]], 0.0008, M(0, 0, 1));
  const red = [arc(0, -0.004, 0.0350, lerp(A0, A1, 0.79), A1, 0.0012, 8), (() => { const m = mesh(), a = lerp(A0, A1, 0.03); ribbon(m, [[0.012 * Math.cos(a), -0.004 + 0.012 * Math.sin(a)], [0.031 * Math.cos(a), -0.004 + 0.031 * Math.sin(a)]], 0.0008, M(0, 0, 1)); return m; })()];
  const tray = surf((u, v) => out(0, 1).map((q, k) => k === 0 ? lerp(DX + COWL.w - 0.004, DX - COWL.w + 0.004, u) : k === 1 ? COWL.y0 + 0.002 : lerp(0.142, 0.27, v)), 1, 1, { away: [DX, 0, 0.2] });
  // Steering column between wheel and dash.
  const back = STEERING.axis.map(q => -q), column = turned([[0.045, 0.036], [0.100, 0.042, 0.02], [0.30, 0.060]], 24, STEERING.pivot, back), stalks = [1, -1].map(s => tube(curve3([[0, 0], [0.05, 0.006], [0.10, 0.010]].map(([a, b]) => vec.add(vec.mad(STEERING.pivot, back, 0.078), [s * (0.02 + a), b, 0])), 6), 0.0055, 8, { caps: true }));
  return { shell: [shell], liner: [liner, tray], lip, sew, frame, glass, white: [white, bars], red, column, stalks };
}

/* ---------- centre tunnel ---------- */
const tunW = table([[-0.76, 0.112], [-0.40, 0.092], [0.0, 0.092], [0.18, 0.102], [0.34, 0.122]]), tunH = table([[-0.76, 0.520], [-0.56, 0.505], [-0.36, 0.470], [-0.10, 0.462], [0.06, 0.482], [0.18, 0.545], [0.30, 0.655]]);
const tunnel = (u, v) => { const z = lerp(-0.76, 0.32, v), a = Math.PI * u, c = Math.cos(a), s = Math.sin(a), h = tunH(z) - FLOOR; return [-Math.sign(c) * Math.abs(c) ** 0.42 * tunW(z), FLOOR - 0.005 + Math.abs(s) ** 0.36 * h, z]; };
const tunTop = (x, z, h) => { const w = tunW(z), k = clamp(Math.abs(x) / w, 0, 0.995), c = k ** (1 / 0.42), s = Math.sqrt(1 - c * c); return [x, FLOOR - 0.005 + s ** 0.36 * (tunH(z) - FLOOR) + h, z]; };
function console_() {
  const plate = surf((u, v) => tunTop(lerp(-0.060, 0.060, u) * (1 - 0.12 * v), lerp(-0.315, 0.150, v), 0.0032 * (1 - Math.max(Math.abs(2 * u - 1), Math.abs(2 * v - 1)) ** 16) + 0.0012), 10, 20, { away: [0, 0, -0.1] });
  const rest = surf((u, v) => { const e = Math.max(Math.abs(2 * u - 1) ** 1, Math.abs(2 * v - 1)); return tunTop(lerp(-0.074, 0.074, u), lerp(-0.735, -0.350, v), 0.024 * Math.sqrt(Math.max(0, 1 - e ** 5)) - 0.003); }, 12, 26, { away: [0, 0, -0.5] });
  const restSew = [-1, 1].map(s => { const p = [], n = []; for (let k = 0; k <= 24; k++) { const u = 0.5 + s * 0.33, v = lerp(0.07, 0.93, k / 24), e = Math.max(0.66, Math.abs(2 * v - 1)); p.push(tunTop(lerp(-0.074, 0.074, u), lerp(-0.735, -0.350, v), 0.024 * Math.sqrt(1 - e ** 5) - 0.0026)); n.push(vec.norm([s * 0.15, 1, 0])); } return stitches(p, n); });
  const chrome = [], black = [], red = [], up = [0, 1, -0.12], on = (x, z, h = 0.0044) => tunTop(x, z, h);
  // Gear selector: a turned metal knob on a short stalk. Then a row of toggles, a rotary and the start key under a guard.
  black.push(turned([[-0.002, 0.0270], [0.006, 0.0255, 0.002], [0.016, 0.0120, 0.004], [0.030, 0.0070]], 22, on(0, -0.045), up));
  chrome.push(turned([[0.028, 0.0046], [0.050, 0.0042], [0.054, 0.0100, 0.002], [0.066, 0.0165, 0.004], [0.080, 0.0150, 0.004], [0.088, 0.0080, 0.002], [0.0885, 0.0001]], 22, on(0, -0.045), up));
  for (const x of [-0.036, -0.012, 0.012, 0.036]) { const c = on(x, 0.082); black.push(turned([[-0.002, 0.0085], [0.002, 0.0085, 0.001], [0.002, 0.004]], 14, c, up)); chrome.push(turned([[0, 0.0026], [0.012, 0.0036, 0.001], [0.018, 0.0042, 0.002], [0.018, 0.0001]], 8, c, [0, 1, x > 0.02 ? 0.5 : -0.5])); }
  chrome.push(turned([[-0.002, 0.0185], [0.013, 0.0172, 0.0016], [0.013, 0.0125, 0.0006], [0.0115, 0.0001]], 22, on(0, -0.160), up)); black.push(turned([[-0.002, 0.0225], [0.002, 0.0225, 0.001], [0.002, 0.018]], 22, on(0, -0.160), up));
  red.push(turned([[0, 0.0125], [0.006, 0.0120, 0.0015], [0.005, 0.0001]], 20, on(0, -0.232), up)); chrome.push(turned([[-0.002, 0.0165], [0.004, 0.0165, 0.0012], [0.004, 0.0132], [0.001, 0.0128]], 18, on(0, -0.232), up));
  for (const [x, z] of [[-0.052, -0.300], [0.052, -0.300], [-0.046, 0.135], [0.046, 0.135]]) chrome.push(turned([[0, 0.0042], [0.0016, 0.0042, 0.0006], [0.0016, 0.0018], [0.0004, 0.0001]], 8, on(x, z), up, 1));
  return { shell: surf(tunnel, 20, 20, { away: p => [0, 0.2, p[2]] }), plate, rest, sew: restSew, chrome, black, red };
}

/* ---------- doors, floor, bulkheads ---------- */
const Z0 = -0.775, Z1 = 0.66;
// Outer edge of the cockpit opening in the body: x and height along the car. The top roll of the doors tucks in under it.
const rimX = table([[-0.71, 0.660], [-0.66, 0.682], [-0.60, 0.699], [-0.50, 0.716], [-0.39, 0.724], [-0.17, 0.729], [-0.06, 0.728], [0.05, 0.715], [0.10, 0.704]]), rimY = table([[-0.71, 0.838], [-0.66, 0.833], [-0.55, 0.826], [-0.44, 0.814], [-0.33, 0.802], [-0.22, 0.792], [-0.06, 0.783], [0.1, 0.782]]);
const doorX = (y, z) => { const t = (y - FLOOR) / 0.64, arm = smooth(-0.62, -0.42, z) * smooth(0.22, 0.02, z); return 0.648 + 0.062 * smooth(0, 1, t) - 0.050 * bell(y - 0.565, 0.042) * arm + 0.016 * bell(y - 0.42, 0.10) * arm; };
const door = s => (u, v) => { const z = lerp(Z0, Z1, u), y = lerp(FLOOR - 0.01, 0.762, v); return [s * doorX(y, z), y, z]; };
function doors() {
  const shell = [], red = [], sew = [], carbon = [], metal = [], strap = [], top = [], black = [];
  for (const s of [1, -1]) {
    const f = door(s), vy = y => (y - FLOOR + 0.01) / (0.772 - FLOOR), uz = z => (z - Z0) / (Z1 - Z0);
    shell.push(surf(f, 26, 18, { toward: [0, 0.5, 0] }));
    red.push(pad(f, uz(-0.70), uz(0.135), vy(0.630), vy(0.738), 0.0075, 20, 8), pad(f, uz(-0.56), uz(0.13), vy(0.545), vy(0.592), 0.004, 18, 5));
    for (const y of [0.619, 0.749]) sew.push(seam(f, t => [lerp(uz(-0.69), uz(0.125), t), vy(y)], 40, 0.0002));
    carbon.push(surf(raise((a, b) => f(lerp(uz(-0.66), uz(0.12), a), lerp(vy(0.40), vy(0.478), b)), (a, b) => 0.003 * (1 - Math.max(Math.abs(2 * a - 1), Math.abs(2 * b - 1)) ** 12) - 0.0006), 24, 6, { toward: inside }));
    // Speaker with a fine ring, metal opener and a leather pull strap.
    const c = f(uz(0.0), vy(0.30)), n = [-s, 0, 0]; metal.push(turned([[-0.004, 0.066], [0.005, 0.066, 0.002], [0.005, 0.061], [0.002, 0.060]], 26, c, n, 1)); black.push(turned([[0.0025, 0.0605], [0.004, 0.03], [0.006, 0.0001]], 18, c, n));
    const h0 = raise(f, 0.010)(uz(-0.03), vy(0.692)), h1 = raise(f, 0.010)(uz(0.085), vy(0.700)), hm = raise(f, 0.026)(uz(0.03), vy(0.698)); metal.push(tube(curve3([h0, vec.mix(h0, hm, 0.75), vec.mix(h1, hm, 0.75), h1], 10), 0.0048, 7, { caps: true }));
    const p = [-0.40, -0.33, -0.24, -0.15, -0.08].map((z, k) => raise(f, [0.004, 0.022, 0.028, 0.022, 0.004][k])(uz(z), vy(0.690))); strap.push(sweepFlat(curve3(p, 12), 0.0135, 0.0022));
    // Top roll between the door panel and the body edge.
    const mid = z => [s * (rimX(z) - 0.0135), rimY(z) - 0.0285, z];
    top.push(surf((u, v) => { const [x, y, z] = mid(lerp(-0.70, 0.30, u)), a = lerp(-0.5, Math.PI + 0.9, v); return [x - s * 0.017 * Math.cos(a), y + 0.0145 * Math.sin(a), z]; }, 20, 7, { away: q => mid(q[2]) }));
  }
  return { shell, red, sew, carbon, metal, strap, top, black };
}
// Flat strap: rectangle section with rounded short sides, wide side facing the cabin.
function sweepFlat(path, w, t) {
  const m = mesh(), prof = outline([[-t, -w, t], [t, -w, t], [t, w, t], [-t, w, t]], { closed: true, seg: 2 }), n = path.length, k = prof.length;
  path.forEach((c, j) => { const T = vec.norm(vec.sub(path[Math.min(n - 1, j + 1)], path[Math.max(0, j - 1)])), B = vec.norm(vec.mad([0, 1, 0], T, -T[1])), A = vec.cross(T, B); for (const q of prof) { m.p.push(...vec.mad(vec.mad(c, A, q.a), B, q.b)); m.n.push(...vec.norm(vec.mad(vec.mad([0, 0, 0], A, q.na), B, q.nb))); } });
  for (let j = 0; j < n - 1; j++) for (let q = 0; q < k - 1; q++) { const a = j * k + q; m.i.push(a, a + 1, a + k + 1, a, a + k + 1, a + k); }
  return m;
}

function shellRest() {
  const quad = (a, b, c, d, away) => surf((u, v) => vec.mix(vec.mix(a, b, u), vec.mix(d, c, u), v), 1, 1, { away });
  const X = 0.71, floor = quad([-X, FLOOR, Z0], [X, FLOOR, Z0], [X, FLOOR, 0.74], [-X, FLOOR, 0.74], [0, 0, 0]);
  const toe = quad([-X, FLOOR, 0.60], [X, FLOOR, 0.60], [X, 0.42, 0.74], [-X, 0.42, 0.74], [0, 0, 1]), wall = quad([-X, FLOOR, 0.735], [X, FLOOR, 0.735], [X, 0.77, 0.735], [-X, 0.77, 0.735], [0, 0.4, 2]);
  const rear = quad([-0.74, FLOOR, Z0], [0.74, FLOOR, Z0], [0.74, 0.79, Z0], [-0.74, 0.79, Z0], [0, 0.4, -3]);
  // Padded rear edge between and beside the seats.
  const roll = surf((u, v) => { const x = lerp(-0.735, 0.735, u), a = lerp(-0.55, 1.0, v) * Math.PI; return [x, 0.772 + 0.024 * Math.sin(a), Z0 + 0.012 + 0.026 * Math.cos(a)]; }, 12, 9, { away: p => [p[0], 0.772, Z0 + 0.012] });
  const rollSew = (() => { const p = [], n = []; for (let k = 0; k <= 50; k++) { const x = lerp(-0.70, 0.70, k / 50), a = 0.18 * Math.PI; p.push([x, 0.772 + 0.024 * Math.sin(a), Z0 + 0.012 + 0.026 * Math.cos(a)]); n.push([0, Math.sin(a), Math.cos(a)]); } return stitches(p, n); })();
  const mats = [1, -1].map(s => surf((u, v) => { const e = Math.max(Math.abs(2 * u - 1), Math.abs(2 * v - 1)); return [s * DX + lerp(-0.20, 0.20, u), FLOOR + 0.008 * (1 - e ** 14), lerp(0.05, 0.57, v)]; }, 6, 8, { away: [s * DX, 0, 0.3] }));
  const hem = [1, -1].map(s => tube(outline([[-0.196, 0.055, 0.03], [0.196, 0.055, 0.03], [0.196, 0.565, 0.03], [-0.196, 0.565, 0.03]], { closed: true, seg: 3 }).slice(0, -1).map(q => [s * DX + q.a, FLOOR + 0.0055, q.b]), 0.0035, 4, { closed: true }));
  const rails = [1, -1].flatMap(s => [-0.17, 0.17].map(x => move(rbox(0.035, 0.05, 0.46, 0.006), [s * DX + x, FLOOR + 0.022, -0.31])));
  return { floor: [floor, toe], dark: [wall, rear], roll, rollSew, mats, hem, rails };
}

// Rubber cleat: a low ridge, two faces.
const bar = (w, h, d) => ({ p: [-w, -h, 0, w, -h, 0, w, 0, -d, -w, 0, -d, -w, 0, -d, w, 0, -d, w, h, 0, -w, h, 0], n: [0, -0.7, -0.7, 0, -0.7, -0.7, 0, -0.7, -0.7, 0, -0.7, -0.7, 0, 0.7, -0.7, 0, 0.7, -0.7, 0, 0.7, -0.7, 0, 0.7, -0.7], i: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] });
// Two metal pedals with rubber cleats and a foot rest.
function pedals() {
  const steel = [], black = [], T = 0.95, place = (m, x, y, z) => move(m, [x, y, z], [-T + Math.PI / 2 - 0.35, 0, 0]);
  for (const [x, y, z, w, h] of [[0.262, 0.300, 0.560, 0.062, 0.150], [0.372, 0.330, 0.545, 0.082, 0.082], [0.500, 0.290, 0.580, 0.082, 0.170]]) {
    steel.push(place(rbox(w, h, 0.007, 0.0025), x, y, z));
    const rows = Math.round(h / 0.026); for (let r = 0; r < rows; r++) black.push(move(bar(w * 0.39, 0.0028, 0.0025), vec.add([x, y, z], rot(-T + Math.PI / 2 - 0.35, 0, (r - (rows - 1) / 2) * 0.026, -0.0045)), [-T + Math.PI / 2 - 0.35, 0, 0]));
    black.push(tube([[x, y - 0.01, z + 0.006], [x, y + 0.04, z + 0.10], [x, y + 0.12, 0.73]], 0.0075, 6));
  }
  return { steel, black };
}
const rot = (a, x, y, z) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];

export function buildCockpit() {
  const d = dashboard(), c = cluster(), t = console_(), o = doors(), r = shellRest(), p = pedals();
  return [
    part('cabin-dark', 'dark', r.dark, c.column, p.black, r.rails, d.black, o.black), part('cabin-floor', 'alcantara', r.floor, r.mats),
    part('cabin-black', 'leatherBlack', d.shell, t.shell, o.shell, o.top, c.shell, o.strap), part('cabin-cowl-liner', 'alcantara', c.liner), part('cabin-lip', 'leatherRed', c.lip, r.hem),
    part('cabin-red', 'leatherRed', d.red, t.rest, o.red, r.roll), part('cabin-carbon', 'carbon', d.strip, t.plate, o.carbon), part('cabin-stitch', 'thread', d.sew, c.sew, o.sew, t.sew, r.rollSew),
    part('cabin-metal', 'chrome', d.ring, t.chrome, o.metal), part('cabin-name', 'emblem', d.name), part('cabin-plastic', 'blackPlastic', d.fins, t.black, c.frame, c.stalks), part('cabin-start', 'caliper', t.red),
    part('screen', 'screen', c.glass), part('screen-white', 'lightWhite', c.white), part('screen-red', 'lightRed', c.red), part('pedals', 'steel', p.steel),
  ];
}
