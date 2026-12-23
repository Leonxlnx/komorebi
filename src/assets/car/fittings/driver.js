// Seated driver on the left seat: ecru canvas jacket, ecru wool cap, round goggles, both hands on the wheel.
// Body, sleeves, hands and head are blended distance fields; cap and goggles are clean parametric surfaces.
import * as THREE from 'three';
import { TAU, len, clamp, lerp, smooth, vec, mesh, merge, part, move, xform, surf, tube, curve3, sdfMesh, smin, smax, ellipsoid, limb, project, rbox } from './geo.js';
import { SEAT_X, seatField } from './seat.js';
import { STEERING, rimPoint } from './steering.js';

const X0 = SEAT_X, COLLAR_Y = 0.836;
const SHOULDER = [0.170, 0.738, -0.532], EYES = [0, 0.955, -0.520], HEAD_TURN = [0.03, 0.14, 0], HIP = [0.085, 0.322, -0.430];

/* ---------- joints ---------- */
export const HEAD_PIVOT = [X0, 0.85, -0.565];
const wheelToCar = p => { const c = Math.cos(STEERING.tilt), s = Math.sin(STEERING.tilt); return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; };
// Frame of a gripping hand. t: along the rim upwards, o: outwards, n: towards the driver.
export function handFrame(side) {
  const a = side > 0 ? 0.10 : Math.PI - 0.10, p = rimPoint(a), q = rimPoint(a + 0.01 * side);
  const t = wheelToCar(vec.norm(vec.sub(q, p))), n = STEERING.axis, o = vec.norm(vec.mad(wheelToCar(vec.norm([p[0], p[1], 0])), t, -vec.dot(wheelToCar(vec.norm([p[0], p[1], 0])), t)));
  return { p: vec.add(STEERING.pivot, wheelToCar(p)), t, o, n };
}
const WRIST = [-0.012, 0.045, 0.086];
const inHand = (F, [t, o, n]) => vec.mad(vec.mad(vec.mad(F.p, F.t, t), F.o, o), F.n, n);
// Two-bone arm from the shoulder to the wrist of a hand frame. The left elbow stays close to the body, the door is next to it.
export function arm(side, F) {
  const S = [X0 + side * SHOULDER[0], SHOULDER[1], SHOULDER[2]], W = inHand(F, WRIST), L1 = 0.272, L2 = 0.246, d = Math.min(vec.dist(S, W), L1 + L2 - 0.004), u = vec.norm(vec.sub(W, S));
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)); let pole = [side > 0 ? 0.06 : -0.42, -1, -0.10]; pole = vec.norm(vec.mad(pole, u, -vec.dot(pole, u)));
  return { S, E: vec.mad(vec.mad(S, u, a), pole, h), W };
}

/* ---------- cloth ---------- */
// Bare body shape, also used to lay the harness on.
const BODY = { girdle: limb([0, 0.752, -0.545], [0.150, 0.738, -0.534], 0.066, 0.050), trapezius: limb([0.026, 0.812, -0.562], [0.150, 0.768, -0.540], 0.038, 0.032), collar: limb([0, 0.750, -0.575], [0, 0.870, -0.5655], 0.070, 0.0600) };
function torsoBase(x, y, z) {
  const ax = Math.abs(x);
  let d = ellipsoid(x, y - 0.335, z + 0.425, 0.170, 0.115, 0.135);
  d = smin(d, ellipsoid(x, y - 0.455, z + 0.462, 0.152, 0.150, 0.118), 0.07);
  d = smin(d, ellipsoid(x, y - 0.610, z + 0.500, 0.158, 0.170, 0.114), 0.07);
  d = smin(d, BODY.girdle(ax, y, z), 0.05);
  d = smin(d, BODY.trapezius(ax, y, z), 0.045);
  d = smin(d, ellipsoid(ax - 0.068, y - 0.672, z + 0.425, 0.066, 0.052, 0.038), 0.05); // chest
  d = smin(d, BODY.collar(x, y, z), 0.030); // neck opening, cut off level with the collar
  return smax(d, (y - COLLAR_Y - 0.003 + 0.398 * (z + 0.5655)) * 0.93, 0.006);
}
// Sleeve bone with rings of folds: s runs from joint a (0) to joint b (1).
function sleeve(a, b, r1, r2, at, seed) {
  const T = vec.norm(vec.sub(b, a)), L = vec.dist(a, b), S = vec.norm(vec.cross(T, [0.3, 1, 0.2])), B = vec.cross(T, S);
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], s = (px * T[0] + py * T[1] + pz * T[2]) / L, c = clamp(s), u = px * S[0] + py * S[1] + pz * S[2], v = px * B[0] + py * B[1] + pz * B[2], d = len(u, v, (s - c) * L) - lerp(r1, r2, c) - 0.004 * Math.sin(Math.PI * clamp(s * 1.25));
    if (d > 0.03) return d;
    const g = Math.atan2(v, u), w = Math.exp(-(((s - at) / 0.32) ** 2));
    return d + 0.0034 * w * Math.sin(s * L * 135 + 1.5 * Math.sin(g + seed) + 0.7 * Math.sin(2 * g + seed * 2)) + 0.0014 * Math.sin(s * L * 60 + 2 * g + seed);
  };
}
const box = (pts, r) => [0, 1, 2].map(k => Math.min(...pts.map(p => p[k])) - r).concat([0, 1, 2].map(k => Math.max(...pts.map(p => p[k])) + r));

// Pullover: torso and both sleeves in one skin, so shoulders and elbows blend like cloth.
function knitwear(arms) {
  const bones = arms.map((A, k) => { const s = k ? -1 : 1; return [sleeve(A.S, A.E, 0.0540, 0.0455, 1.0, 0.7 * s), sleeve(A.E, vec.mix(A.E, A.W, 0.80), 0.0455, 0.0345, 0.04, 2 + s)]; });
  const f = (X, y, z) => {
    const x = X - X0, ax = Math.abs(x), k = x > 0 ? 0 : 1;
    let d = torsoBase(x, y, z);
    if (d < 0.05) { // long folds that run from the armpit across the belly
      const slack = smooth(0.72, 0.55, y); d += slack * 0.0046 * Math.sin((y + ax * 0.62) * 84 + 1.3 * Math.sin(x * 17 + y * 9)) + 0.0014 * Math.sin(x * 34 + 1.4 * Math.sin(y * 27)) * Math.sin(y * 31 + z * 22);
    }
    if (ax < 0.08) return d;
    return smin(d, smin(bones[k][0](X, y, z), bones[k][1](X, y, z), 0.012), 0.032);
  };
  const lo = box(arms.flatMap(A => [A.S, A.E, A.W]), 0.082), skin = sdfMesh(f, [Math.min(lo[0], X0 - 0.2), 0.32, -0.70, Math.max(lo[3], X0 + 0.2), 0.875, lo[5]], 0.0168, { keep: (x, y, z) => y > 0.34 && !(z < -0.56 && y < 0.68) && seatField(x - X0, y, z) > 0.001 });
  // Knitted cuffs and crew neck are separate clean rings.
  const cuffs = arms.map(A => { const T = vec.norm(vec.sub(A.W, A.E)), c = vec.mad(A.W, T, -0.042); return tube([-0.005, 0, 0.020, 0.046, 0.051].map(k => vec.mad(c, T, k)), 0.0365, 20, { scale: t => t < 0.2 ? 0.94 : t > 0.8 ? 0.90 : 1.03, caps: true }); });
  const collar = surf((u, v) => { const a = u * TAU, b = v * TAU, r = 0.0610 + 0.0088 * Math.cos(b), h = 0.0135 * Math.sin(b), c = Math.cos(a); return [X0 + Math.sin(a) * r, COLLAR_Y + h - c * 0.025, -0.5655 + c * r * 1.03 + h * 0.4]; }, 30, 8, { closeU: true, closeV: true, away: p => { const a = Math.atan2(p[0] - X0, p[2] + 0.5655), c = Math.cos(a); return [X0 + Math.sin(a) * 0.0610, COLLAR_Y - c * 0.025, -0.5655 + c * 0.0628]; } });
  return { skin, cuffs, collar };
}

/* ---------- hand ---------- */
// Hand closed around the rim, in (t, o, n). One mesh serves both sides.
function handMesh() {
  const fingers = [0.0310, 0.0104, -0.0104, -0.0300].map((b, k) => {
    const r = [0.0091, 0.0095, 0.0091, 0.0080][k], q = k === 3 ? 0.90 : 1, M = [b, 0.0395 * q, -0.006], P = [b * 0.98, 0.0190 * q, -0.0355 * q], D = [b * 0.92, -0.0095, -0.0320 * q], E = [b * 0.86 - 0.001, -0.0262, -0.0130];
    return [limb([b * 0.45 - 0.008, 0.0440, 0.0660], M, 0.0140, 0.0112), limb(M, P, 0.0112, r * 1.04), limb(P, D, r * 1.04, r * 0.96), limb(D, E, r * 0.96, r * 0.84)];
  });
  const thumb = [limb([0.016, 0.029, 0.050], [0.043, 0.0110, 0.0330], 0.0135, 0.0108), limb([0.043, 0.0110, 0.0330], [0.0700, -0.0030, 0.0270], 0.0106, 0.0088)], wrist = limb([-0.010, 0.0445, 0.0640], WRIST, 0.0240, 0.0232);
  const f = (t, o, n) => {
    let palm = 1, all = 1;
    for (const [hand, a, b, c] of fingers) { palm = smin(palm, hand(t, o, n), 0.016); all = smin(all, smin(smin(a(t, o, n), b(t, o, n), 0.004), c(t, o, n), 0.003), 0.0028); }
    const d = smin(smin(palm, all, 0.008), ellipsoid(t - 0.012, o - 0.031, n - 0.050, 0.0215, 0.0150, 0.0270), 0.014); // ball of the thumb
    return smin(smin(d, smin(thumb[0](t, o, n), thumb[1](t, o, n), 0.004), 0.008), wrist(t, o, n), 0.022);
  };
  return sdfMesh(f, [-0.052, -0.048, -0.060, 0.090, 0.082, 0.118], 0.0066);
}
const handMatrix = F => new THREE.Matrix4().makeBasis(new THREE.Vector3(...F.t), new THREE.Vector3(...F.o), new THREE.Vector3(...F.n)).setPosition(...F.p);

/* ---------- head: origin between the eyes, Y up, Z forward ---------- */
const skull = (x, y, z) => ellipsoid(x, y - 0.030, z + 0.012, 0.0745, 0.086, 0.0965);
const FACE = { jaw: limb([0.0480, -0.050, 0.004], [0.0165, -0.1010, 0.0600], 0.0160, 0.0145), brow: limb([0, 0.0170, 0.0835], [0.0410, 0.0190, 0.0660], 0.0095, 0.0085), nose: limb([0, 0.0080, 0.0870], [0, -0.0310, 0.1050], 0.0070, 0.0095), neck: limb([0, -0.060, -0.028], [0, -0.210, -0.052], 0.0520, 0.0560), sinew: limb([0.0540, -0.050, -0.018], [0.0130, -0.180, 0.0040], 0.0100, 0.0100) };
function headField(x, y, z) {
  const ax = Math.abs(x);
  let d = smin(skull(x, y, z), ellipsoid(x, y + 0.028, z - 0.026, 0.0600, 0.080, 0.0610), 0.030);
  d = smin(d, FACE.jaw(ax, y, z), 0.028); // jaw
  d = smin(d, ellipsoid(x, y + 0.1010, z - 0.0660, 0.0215, 0.0165, 0.0175), 0.016);
  d = smin(d, ellipsoid(ax - 0.0420, y + 0.0235, z - 0.0540, 0.0200, 0.0150, 0.0180), 0.028); // cheekbone
  d = smin(d, ellipsoid(ax - 0.0360, y + 0.0600, z - 0.0400, 0.0200, 0.0260, 0.0260), 0.030); // cheek
  d = smin(d, FACE.brow(ax, y, z), 0.016); // brow
  d = smax(d, -(len(ax - 0.0310, y + 0.0010, z - 0.1010) - 0.0190), 0.014);
  d = smin(d, ellipsoid(ax - 0.0310, y + 0.0010, z - 0.0750, 0.0135, 0.0110, 0.0120), 0.004);
  d = smin(d, FACE.nose(x, y, z), 0.012); // nose
  d = smin(d, ellipsoid(x, y + 0.0340, z - 0.1060, 0.0110, 0.0095, 0.0110), 0.006);
  d = smin(d, ellipsoid(ax - 0.0115, y + 0.0375, z - 0.0950, 0.0070, 0.0068, 0.0100), 0.006);
  d = smin(d, ellipsoid(x, y + 0.0670, z - 0.0720, 0.0290, 0.0250, 0.0190), 0.022);
  d = smin(d, ellipsoid(x, y + 0.0605, z - 0.0862 + 9 * x * x, 0.0225, 0.0050, 0.0075), 0.0070); // lips
  d = smin(d, ellipsoid(x, y + 0.0722, z - 0.0850 + 9 * x * x, 0.0195, 0.0062, 0.0078), 0.0070);
  d = smax(d, -(len(y + 0.0662, z - 0.0955 + 9 * x * x) - 0.0030 + 0.10 * Math.max(0, ax - 0.016)), 0.004);
  d = smin(d, FACE.neck(ax, y, z), 0.026); // neck
  d = smin(d, FACE.sinew(ax, y, z), 0.022);
  d = smin(d, ellipsoid(x, y + 0.1290, z - 0.0190, 0.0110, 0.0140, 0.0110), 0.014);
  return d;
}
// Ear, leaning back a little. It has its own finer mesh.
function earField(x, y, z) {
  const ax = Math.abs(x);
  const ey = (y + 0.0120) * 0.97 + (z + 0.0120) * 0.22, ez = (z + 0.0120) * 0.97 - (y + 0.0120) * 0.22, ex = ax - 0.0750 - 0.25 * Math.max(0, -ez);
  let ear = ellipsoid(ex, ey, ez, 0.0085, 0.0320, 0.0190); ear = smax(ear, -ellipsoid(ex - 0.0085, ey - 0.002, ez - 0.003, 0.0070, 0.0210, 0.0110), 0.004);
  return ear;
}
function headParts() {
  // The face gets a finer mesh than neck and ears. Both sample the same field and overlap by a good cell.
  const face = (x, y, z, g) => z > 0.040 - g && y > -0.112 - g, seen = (x, y, z) => y < 0.030 + 0.3 * z;
  const skin = [sdfMesh(headField, [-0.080, -0.130, 0.022, 0.080, 0.062, 0.128], 0.0053, { keep: (x, y, z) => seen(x, y, z) && face(x, y, z, 0.006) }),
    sdfMesh(headField, [-0.098, -0.170, -0.120, 0.098, 0.062, 0.110], 0.0076, { keep: (x, y, z) => seen(x, y, z) && !face(x, y, z, -0.008) && y > -0.156 && !(z < -0.045 && y > -0.03) }),
    ...[1, -1].map(s => sdfMesh(earField, s > 0 ? [0.062, -0.052, -0.048, 0.096, 0.030, 0.018] : [-0.096, -0.052, -0.048, -0.062, 0.030, 0.018], 0.0042, { keep: (x, y, z) => headField(x, y, z) > -0.003 }))];
  const hairField = (x, y, z) => { let d = smin(skull(x, y, z), ellipsoid(x, y + 0.020, z + 0.040, 0.062, 0.070, 0.055), 0.03) - 0.0045; d = smax(d, y - 0.05, 0.004); d = smax(d, -(y + 0.058 + 0.10 * Math.max(0, z + 0.06)), 0.006); return smax(d, z + 0.026 - 0.55 * Math.max(0, y - 0.012), 0.006); };
  const hair = sdfMesh(hairField, [-0.092, -0.070, -0.120, 0.092, 0.058, 0.035], 0.0066, { keep: (x, y, z) => skull(x, y, z) > 0.001 && y < 0.04 + 0.3 * z });

  // Driving cap: a smooth rolled edge and a crown sewn from six panels.
  const brim = c => 0.0085 + 0.0315 * c;
  // Cuff section from the skin at the brim, over the band, back in under the crown: [height, thickness].
  const band = [[0.02, 0.0010], [0.00, 0.0062], [0.07, 0.0088], [0.30, 0.0098], [0.55, 0.0094], [0.62, 0.0078], [1.00, 0.0072], [0.90, 0.0020]];
  const cuff = surf((u, v) => {
    const a = u * TAU, c = Math.cos(a), s = Math.sin(a), k = Math.min(band.length - 1.001, v * (band.length - 1)), i = Math.floor(k), t = k - i, y = brim(c) + 0.044 * lerp(band[i][0], band[i + 1][0], t);
    const g = lerp(band[i][1], band[i + 1][1], t), e = Math.sqrt(Math.max(0.05, 1 - (Math.max(0, y - 0.030) / 0.100) ** 2));
    return [s * (0.0745 + g) * e, y, -0.012 + c * (0.0965 + g) * e];
  }, 44, band.length - 1, { closeU: true, away: p => [0, p[1], -0.012], eps: 1.5e-3 });
  const crown = surf((u, v) => {
    const a = u * TAU, c = Math.cos(a), s = Math.sin(a), y0 = brim(c) + 0.030, top = 0.1335, f = Math.sin(v * Math.PI / 2), y = lerp(y0, top, f), q = (y - 0.030) / 0.1035, k = Math.sqrt(Math.max(0, 1 - q * q)), g = 0.0062 + 0.0022 * Math.abs(Math.sin(3 * a)) ** 0.5;
    return [s * (0.0745 + g) * k, y, -0.012 - 0.016 * f * f + c * (0.0965 + g) * k];
  }, 60, 9, { closeU: true, away: [0, 0.03, -0.012] });

  // Round goggles on a leather strap that runs over the cap.
  const bow = (x, y) => 0.1030 - 3.1 * x * x - 0.10 * y, L = { x: 0.0335, y: -0.0020, a: 0.0262, b: 0.0245 };
  const rim = (s, a, k) => { const c = Math.cos(a), q = Math.sin(a), x = c * L.a, y = q * L.b; const X = L.x + k * (x * (1 + 0.10 * y / L.b) + (y > 0 ? 0.0015 : 0)), Y = L.y + k * (y + 0.0022 * x / L.a); return [s * X, Y, bow(X, Y)]; };
  const lens = [], back = [], frame = [];
  for (const s of [1, -1]) {
    lens.push(surf((u, v) => rim(s, u * TAU, v), 28, 3, { closeU: true, away: [0, 0, -0.2] })); back.push(move(surf((u, v) => rim(s, u * TAU, v), 20, 2, { closeU: true, away: [0, 0, -0.2] }), [0, 0, -0.0012]));
    frame.push(tube(Array.from({ length: 28 }, (_, k) => rim(s, k / 28 * TAU, 1.06)), 0.0040, 6, { closed: true }));
  }
  frame.push(tube(curve3([rim(1, Math.PI - 0.45, 1.03), [0, 0.0062, bow(0, 0) + 0.0010], rim(-1, Math.PI - 0.45, 1.03)], 8), 0.0022, 6));
  // Soft shells close the gap between the lens rings and the face.
  const cheek = x => -0.014 + 0.0965 * Math.sqrt(Math.max(0.12, 1 - (x / 0.0765) ** 2)), shells = [1, -1].map(s => surf((u, v) => { const a = u * TAU, p = rim(s, a, 1.05), q = rim(s, a, 1.13); return [lerp(p[0], q[0], v), lerp(p[1], q[1], v), lerp(p[2], cheek(q[0]), v)]; }, 24, 2, { closeU: true, away: p => [s * L.x, L.y, p[2]] }));
  const strap = surf((u, v) => { const a = 0.85 + u * (TAU - 1.70), c = Math.cos(a), s = Math.sin(a), g = lerp(0.0030, 0.0125, smooth(0.80, 0.25, c)), y = -0.001 + 0.006 * (1 - c) * 0.5 + (v - 0.5) * 0.019; return [s * (0.0745 + g), y, -0.012 + c * (0.0965 + g)]; }, 40, 2, { away: p => [0, p[1], -0.012] });
  return { skin, hair, cuff, crown, lens, back, frame, strap: [strap, ...shells] };
}

/* ---------- legs ---------- */
function legs() {
  const K = [[0.128, 0.470, -0.005], [-0.104, 0.476, 0.000]], A = [[0.132, 0.222, 0.365], [-0.108, 0.228, 0.350]];
  const bones = [0, 1].map(k => [limb([(k ? -1 : 1) * HIP[0], HIP[1], HIP[2]], K[k], 0.086, 0.060), limb(K[k], A[k], 0.060, 0.044)]);
  const f = (X, y, z) => { const x = X - X0; let d = 1; for (const [thigh, shin] of bones) d = smin(d, smin(thigh(x, y, z), shin(x, y, z), 0.02), 0.02); return d + 0.0025 * Math.sin(z * 70 + x * 25 + 2 * Math.sin(y * 30)) * smooth(-0.2, 0, z); };
  const shoe = k => {
    const a = A[k], dir = vec.norm([k ? 0 : 0.05, 0.42, 0.9]), up = vec.norm([0, 0.9, -0.42]), at = (d, h) => vec.mad(vec.mad([a[0] + X0, a[1] - 0.018, a[2]], dir, d), up, h);
    const sole = limb(at(-0.045, -0.018), at(0.130, -0.018), 0.032, 0.040), toe = limb(at(0.130, -0.018), at(0.185, -0.016), 0.040, 0.026), instep = limb(at(0, 0.03), at(0.10, 0.006), 0.036, 0.030);
    return (x, y, z) => smin(smin(sole(x, y, z), toe(x, y, z), 0.02), instep(x, y, z), 0.02);
  };
  const shoes = [0, 1].map(k => sdfMesh(shoe(k), [X0 + A[k][0] - 0.06, 0.14, 0.27, X0 + A[k][0] + 0.07, 0.38, 0.60], 0.021));
  return { trousers: sdfMesh(f, [X0 - 0.24, 0.15, -0.56, X0 + 0.24, 0.57, 0.42], 0.0265, { keep: (x, y, z) => z > -0.40 && y > 0.21 }), shoes };
}

/* ---------- harness on the body ---------- */
// Belt laid over the smooth body. Points with a fourth value > 0 leave the body and run freely to the seat.
function strapOn(path, n, w, lift) {
  const field = (x, y, z) => torsoBase(x - X0, y, z), cols = 4, m = mesh();
  const free = curve3(path.map((p, k) => [p[3] || 0, k, 0]), n).map(p => clamp(p[0])), pts = curve3(path.map(p => p.slice(0, 3)), n).map((p, k) => { const q = project(field, p, 5); return { p: vec.mix(q.p, p, free[k]), n: vec.norm(vec.mix(q.n, [0, 0.92, 0.39], free[k])) }; });
  pts.forEach((q, k) => {
    const T = vec.norm(vec.sub(pts[Math.min(n, k + 1)].p, pts[Math.max(0, k - 1)].p)), S = vec.norm(vec.cross(T, q.n));
    for (let c = 0; c <= cols; c++) { const s = 2 * c / cols - 1, p = vec.mad(q.p, S, s * w), e = clamp(field(...p), -0.006, 0.006) * (1 - free[k]); m.p.push(...vec.mad(p, q.n, lift - e * 0.7 - (Math.abs(s) === 1 ? 0.0010 : 0))); m.n.push(...vec.norm(vec.mad(q.n, S, s * 0.3))); }
  });
  for (let k = 0; k < n; k++) for (let c = 0; c < cols; c++) { const a = k * 5 + c; m.i.push(a, a + 1, a + 6, a, a + 6, a + 5); }
  return { m, pts };
}
function harness() {
  const belts = [], steel = [];
  for (const s of [1, -1]) {
    const up = strapOn([[0.046, 0.891, -0.668, 1], [0.054, 0.873, -0.622, 1], [0.066, 0.848, -0.572, 0.75], [0.076, 0.806, -0.510], [0.078, 0.730, -0.410], [0.068, 0.610, -0.375], [0.040, 0.480, -0.335], [0.014, 0.405, -0.300]].map(([x, ...r]) => [X0 + s * x, ...r]), 30, 0.0225, 0.0068);
    const lap = strapOn([[0.020, 0.392, -0.300], [0.090, 0.380, -0.310], [0.150, 0.352, -0.360], [0.172, 0.325, -0.430]].map(([x, y, z]) => [X0 + s * x, y, z]), 10, 0.0215, 0.0065);
    belts.push(up.m, lap.m); const k = 17, q = up.pts[k], T = vec.norm(vec.sub(up.pts[k + 1].p, up.pts[k - 1].p)), S = vec.norm(vec.cross(T, q.n));
    steel.push(xform(rbox(0.050, 0.020, 0.0045, 0.002), new THREE.Matrix4().makeBasis(new THREE.Vector3(...S), new THREE.Vector3(...T), new THREE.Vector3(...vec.cross(S, T))).setPosition(...vec.mad(q.p, q.n, 0.0078))));
  }
  const b = project((x, y, z) => torsoBase(x - X0, y, z), [X0, 0.398, -0.300]);
  return { belts, steel, buckle: move(rbox(0.060, 0.060, 0.018, 0.007), vec.mad(b.p, b.n, 0.010), [-0.75, 0, 0]) };
}

/* ---------- assembly ---------- */
const HEAD = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...HEAD_TURN)).setPosition(X0 + EYES[0], EYES[1], EYES[2]);
export function buildDriver() {
  const frames = [1, -1].map(side => handFrame(side)), arms = [arm(1, frames[0]), arm(-1, frames[1])], body = knitwear(arms), hand = handMesh(), h = headParts(), l = legs(), b = harness(), H = g => xform(merge(g), HEAD);
  const pullover = Object.assign(part('driver-pullover', 'cloth', body.skin, body.cuffs, body.collar), { tint: 0x7c7e82 }); // see the material wool
  return [pullover, part('driver-hand-left', 'skin', xform(hand, handMatrix(frames[0]))), part('driver-hand-right', 'skin', xform(hand, handMatrix(frames[1]))),
    part('driver-trousers', 'alcantara', l.trousers), part('driver-shoes', 'leatherBlack', l.shoes), part('driver-belts', 'alcantara', b.belts), part('driver-belt-steel', 'steel', b.steel), part('driver-buckle', 'blackPlastic', b.buckle),
    part('head-skin', 'skin', H(h.skin)), part('head-hair', 'hair', H(h.hair)), part('head-cap', 'wool', H([h.cuff, h.crown])), part('head-strap', 'leatherBlack', H(h.strap)), part('head-lenses', 'glass', H(h.lens)), part('head-lens-back', 'dark', H(h.back)), part('head-frame', 'blackPlastic', H(h.frame))];
}
