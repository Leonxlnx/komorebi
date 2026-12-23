// All solids of the car: field, extraction settings and material zones. One field per material family keeps borders crisp.
// Every field is written for one half (x = distance from the centre plane) unless noted.
import { hypot, max, min, abs, smax, smin, smaxE, cut, sqrt, step5, box2, ellipsoid, curve, PI, clamp } from './math.js';
import { skin, topY, sideX, ventZ, humps, backZ, noseZ, cowlZ } from './skin.js';
import { badges, deflector, digits, grille, pipes, script, tyre } from './trim.js';
import { CAR } from '../../spec.js';

const half = f => (x, y, z) => f(abs(x), y, z);
const FAR = 1;

// ---------- openings ----------
const archF = (y, z) => hypot(z - CAR.zFront, y - CAR.wheelRadiusFront) - CAR.archRadiusFront;
const archR = (y, z) => hypot(z - CAR.zRear, y - CAR.wheelRadiusRear) - CAR.archRadiusRear;
// Between bonnet and front well there is little room: towards the middle its roof keeps clear of the skin s.
const wells = (x, y, z, s) => min(max(archF(y, z), 0.52 - x, s + 0.035 - 0.3 * step5(0.64, 0.78, x)), max(archR(y, z), 0.60 - x));
const rim = (x, z) => smax(x - 0.668, (z - cowlZ(x)) / hypot(1, 1.612 * (x / 0.67) ** 2), 0.10);
const footwell = (x, y, z) => smax(box2(y - 0.44, z - 0.2, 0.26, 0.74, 0.06), x - 0.645, 0.03);
const cockpit = (x, y, z) => min(smax(smax(rim(x, z), backZ(x, y) - z, 0.04), 0.18 - y, 0.05), footwell(x, y, z));
// Painted spine between the seats, from the cowl to the rear deck.
const spineY = curve([[0.62, 0.70], [0.50, 0.778], [0.42, 0.792], [0.25, 0.765], [0.0, 0.728], [-0.22, 0.745], [-0.36, 0.794], [-0.46, 0.822], [-0.56, 0.822], [-0.68, 0.785], [-0.82, 0.70]], 0.04);
const spineW = curve([[0.6, 0.066], [0.0, 0.066], [-0.2, 0.070], [-0.36, 0.098], [-0.48, 0.150], [-0.7, 0.18]], 0.05);
const spine = (x, y, z) => max(smaxE((y - spineY(z)) * 0.95, x - spineW(z) - 0.05 * (spineY(z) - y), 0.035), box2(z + 0.08, y - 0.5, 0.62, 0.42, 0.02));
const mouth = (x, y, z) => smax(smax(smax(y - 0.478 + 0.05 * x * x, 0.180 + 0.04 * x * x - y, 0.02), x - 0.745 + 0.50 * (y - 0.18), 0.10), noseZ(x) - 0.27 - z, 0.03);
const ventSlot = (y, z) => box2(z - ventZ(y), y - 0.478, 0.047, 0.156, 0.036);
const vent = (x, y, z) => max(ventSlot(y, z), sideX(y, z) - 0.075 - x);
// Headlight, drawn in top view along the fender front edge: a runs outwards, b forwards.
const HL = { x: 0.46, z: 2.215, dx: 0.797, dz: -0.604 };
const lampW = curve([[-0.02, 0.004], [0.04, 0.014], [0.15, 0.022], [0.28, 0.034], [0.36, 0.036], [0.42, 0.022], [0.455, 0.0]], 0.02);
const lampC = curve([[-0.02, 0.004], [0.15, -0.004], [0.30, -0.014], [0.45, -0.022]], 0.03);
const lampAB = (x, z) => [(x - HL.x) * HL.dx + (z - HL.z) * HL.dz, -(x - HL.x) * HL.dz + (z - HL.z) * HL.dx];
const lamp = (x, z) => { const [a, b] = lampAB(x, z); return a < -0.1 || a > 0.6 || abs(b) > 0.2 ? 0.1 : smax(abs(b - lampC(a)) - lampW(a), abs(a - 0.215) - 0.235, 0.02) * 0.95; };
const blade = (x, z) => { const [a, b] = lampAB(x, z), c = b - 0.0125 + 0.03 * max(a, 0) ** 1.0; return min(box2(a - 0.200, c, 0.187, 0.0064, 0.004), box2(a - 0.315, b - lampC(a) + lampW(a) - 0.0085, 0.075, 0.0019, 0.0015)); };
// Tail: slot of the light line below the edge, recessed panel under it.
const glowY = x => 0.7765 + 0.018 * x * x;
const glowSlot = (x, y) => box2(x, y - glowY(x), 0.667, 0.0088, 0.006);
const panel = (x, y) => box2(x, y - 0.625, 0.655 - 0.25 * (0.76 - y), 0.118, 0.05);

// Black surround of the opening: wide in front of the driver, a thin seal along the doors.
const cowlEdge = (x, z) => rim(x, z) - 0.013 - 0.062 * step5(0.02, 0.36, z);

// ---------- shut lines: signed distance g to the cut (FAR where it does not apply), mask fades an end ----------
const slope = (c, t) => 1 / sqrt(1 + c.d(t) ** 2);
const bonnetX = curve([[0.0, 0.60], [0.5, 0.605], [1.0, 0.59], [1.5, 0.555], [1.9, 0.49], [2.1, 0.43], [2.3, 0.36]], 0.06);
const deckX = curve([[-0.4, 0.705], [-0.7, 0.728], [-1.0, 0.757], [-1.4, 0.768], [-1.8, 0.742], [-2.05, 0.700], [-2.2, 0.655], [-2.35, 0.60]], 0.06);
const cheekY = curve([[1.6, 0.418], [1.75, 0.414], [2.0, 0.402], [2.3, 0.392]], 0.05);
const quarterY = curve([[-1.6, 0.672], [-1.75, 0.688], [-1.95, 0.737], [-2.1, 0.778], [-2.2, 0.795]], 0.03);
const waistY = curve([[1.0, 0.487], [0.6, 0.496], [0.2, 0.502], [-0.3, 0.507]], 0.05);
const doorRear = curve([[0.1, -0.64], [0.3, -0.675], [0.5, -0.695], [0.65, -0.675], [0.8, -0.60], [0.95, -0.50]], 0.04);
const lines = [
  { kind: 'gap', width: 1, g: (x, y, z) => (y > 0.5 && x < 0.75 && z > 0.05 && z < 2.3) ? smax(smax((x - bonnetX(z)) * slope(bonnetX, z), z - 2.205 + 0.10 * x * x, 0.09), 0.013 - cowlEdge(x, z), 0.05) : FAR },
  { kind: 'gap', width: 1, g: (x, y, z) => (y > 0.70 && x > 0.5 && z < -0.45) ? (x - deckX(z)) * slope(deckX, z) : FAR, mask: (x, y, z) => step5(0.782, 0.795, y) * step5(-0.598, -0.603, z) },
  { kind: 'gap', width: 1, g: (x, y, z) => (x > 0.5 && z > 1.6 && y < 0.5) ? (y - cheekY(z)) * slope(cheekY, z) : FAR },
  { kind: 'gap', width: 1, g: (x, y, z) => (x > 0.6 && z < -1.6 && y > 0.6) ? (y - quarterY(z)) * slope(quarterY, z) : FAR, mask: x => step5(0.672, 0.69, x) },
  { kind: 'gap', width: 1, g: (x, y, z) => (x > 0.55 && z < 0.45 && z > -0.95) ? smax(smax(z - ventZ(y), doorRear(y) - z, 0.03), 0.212 - y, 0.09) : FAR },
  // Thin feature line from the front arch through the outlet into the door, fading out.
  { kind: 'gap', width: 0.6, g: (x, y, z) => (x > 0.6 && z > -0.5 && z < 1.1) ? y - waistY(z) : FAR, mask: (x, y, z) => step5(-0.36, -0.06, z) },
  { kind: 'recess', depth: 0.028, floor: 'dark', cover: { material: 'lens', depth: 0.005 }, g: (x, y, z) => (y > 0.515 && x > 0.3 && z > 1.7 ? lamp(x, z) : FAR) },
  // Flush door handle, light slot, tail panel.
  { kind: 'gap', width: 0.75, g: (x, y, z) => (x > 0.7 && z < -0.3 && z > -0.64 && y > 0.55 && y < 0.75 ? box2(z + 0.475 + 0.25 * (y - 0.655), y - 0.655, 0.082, 0.0145, 0.0145) : FAR) },
  { kind: 'recess', depth: 0.014, floor: 'dark', g: (x, y, z) => (z < -1.9 && y > 0.7 ? glowSlot(x, y) : FAR) },
  { kind: 'recess', depth: 0.009, floor: 'carbon', g: (x, y, z) => (z < -1.9 && y > 0.4 && y < 0.79 ? panel(x, y) : FAR) },
];
const lineDistance = (x, y, z) => { let d = FAR; for (const s of lines) d = min(d, abs(s.g(x, y, z))); return d; };

// ---------- diffuser ----------
const diffUp = (x, z) => { const y = 0.474 + 0.078 * step5(0.36, 0.47, x), s = 0.552 - 1.25 * max(z + 2.055, 0) ** 1.15; return smin(y, s, 0.05); };

// ---------- main body ----------
export function body(x, y, z) {
  const s = skin(x, y, z); let f = s;
  if (y > 0.1 && x < 0.75 && z < 1.05 && z > -1.0) { f = cut(f, cockpit(x, y, z), 0.022); if (x < 0.3) f = smin(f, spine(x, y, z), 0.03 + 0.04 * step5(-0.30, -0.46, z)); }
  if (x > 0.45) f = cut(f, wells(x, y, z, s), 0.011);
  if (z > 1.75) f = cut(f, mouth(x, y, z), 0.014);
  if (x > 0.7 && abs(z - 0.2) < 0.15) f = cut(f, vent(x, y, z), 0.007);
  return f;
}
const surround = (x, y, z) => max(-skin(x, y, z) - 0.03, cowlEdge(x, z), 0.700 - y, -0.43 - z, 0.0 - 0.5 * rim(x, z) - 0.02);
const bodyPaint = (x, y, z) => {
  const s = skin(x, y, z), outer = -s - 0.0125;
  const mid = max(x - spineW(z) - 0.05, 0.60 - y, z - 0.47, -0.70 - z);
  return min(outer, mid);
};
const hiddenByDiffuser = (x, y, z) => max(y - diffUp(x, z) + 0.03, z + 1.80);
const bodyDetail = (x, y, z, c) => (abs(z - 0.2) < 0.2 && x > 0.7 && abs(ventSlot(y, z)) < 0.012 + c && abs(skin(x, y, z)) < 0.04 + c ? 0.004 : 1);
// Inside of wheel wells, cockpit tub and mouth may be coarse.
const bodySlack = (x, y, z) => 1 + 14 * step5(0.02, 0.05, -skin(x, y, z)) + 6 * step5(0.17, 0.14, y);
// Short triangles along the shut lines, so that the lines stay smooth curves.
const bodyEdge = (x, y, z) => (abs(skin(x, y, z)) < 0.004 && lineDistance(x, y, z) < 0.022 ? (z > 1.8 && lamp(x, z) < 0.03 ? 0.010 : 0.020) : -skin(x, y, z) > 0.04 ? 0.2 : 0.06);

// ---------- roll hoop pads ----------
// A cushion slipped over the front edge of each hump: proud of the paint, front face set back inside a seam.
const PAD_SEAM = 0.056, PAD_DEPTH = 0.092, padFront = (x, y) => backZ(x, y) + 0.022;
const padBody = (x, y, z) => { const b = padFront(x, y), t = 0.5; return smax(smax(humps(x, y, z) - 0.007, max((z - b) * t, (b - PAD_DEPTH - z) * t), 0.016), 0.79 - y, 0.012); };
const pads = (x, y, z) => { const h = humps(x, y, z), front = z - padFront(x, y); return cut(padBody(x, y, z), max(abs(h + PAD_SEAM) - 0.0020, -front * 0.5 - 0.006), 0.006) + 0.008 * step5(-PAD_SEAM + 0.004, -PAD_SEAM - 0.012, h) * step5(-0.03, 0, front); };
const padInset = (x, y, z) => max(humps(x, y, z) + PAD_SEAM, padFront(x, y) - 0.03 - z);

// ---------- front ----------
const lipY = x => 0.098 + 0.034 * step5(0.60, 0.95, x);
const splitter = (x, y, z) => { // blade under the mouth; at the corners its top ramps up into the cheeks
  const e = (noseZ(x) - 0.040 - 0.04 * step5(0.80, 0.97, x) - z) * 0.92, top = lipY(x) + 0.010 + 0.050 * step5(0.0, 0.24, e) + 0.075 * step5(0.02, 0.26, e) * step5(0.58, 0.78, x);
  return smax(smax(smax(y - top, lipY(x) - y, 0.008), -e, 0.010), max(1.74 - z, x - 0.955), 0.010);
};
const lightWhite = (x, y, z) => smax(blade(x, z), abs(skin(x, y, z) + 0.0075) - 0.0055, 0.003);
const lampFins = (x, y, z) => { const [a, b] = lampAB(x, z), s = skin(x, y, z); let d = 9; for (let i = 0; i < 5; i++) d = min(d, box2(a - 0.262 - i * 0.021 - 0.25 * (b + 0.02), b + 0.0215, 0.0042, 0.0085, 0.003)); return smax(d, abs(s + 0.019) - 0.006, 0.003); };

// ---------- side ----------
const skirtX = curve([[1.05, 0.862], [0.85, 0.862], [0.6, 0.862], [0.2, 0.850], [-0.2, 0.853], [-0.6, 0.893], [-0.85, 0.940], [-1.0, 0.962]], 0.07);
const skirtTop = curve([[1.0, 0.128], [0.0, 0.124], [-0.45, 0.127], [-0.66, 0.140], [-0.82, 0.190], [-0.95, 0.265]], 0.045);
const skirt = (x, y, z) => { // sill wedge with a sharp outer edge; in front of the rear wheel it climbs into a small winglet
  const sx = skirtX(z), t = (y - skirtTop(z) - 0.42 * (sx - x)) * 0.92;
  return smax(smax(smax(t, 0.107 - y, 0.008), x - sx, 0.008), max(0.72 - x, z - 0.955, 0.024 - archR(y, z), 0.024 - archF(y, z)), 0.008);
};
const ventFin = (x, y, z) => { const d = sideX(y, z) - x; return smax(box2(y - 0.5005, d - 0.030, 0.0035, 0.020, 0.003), abs(z - ventZ(y)) - 0.033, 0.002); };
// Mirror: flattened drop, cut off at the back, on a thin blade-like arm.
const POD = { x: 0.945, y: 0.930, z: 0.425 };
const pod = (x, y, z) => { const u = abs(x - POD.x) / 0.118, v = abs(y - POD.y - 0.14 * (x - POD.x)) / 0.054, w = (z - POD.z) / 0.125; return (sqrt((u ** 2.7 + v ** 2.7) ** (2 / 2.7) + w * w) - 1) * 0.058; };
const mirrorShell = (x, y, z) => { const p = pod(x, y, z); return cut(smax(p, 0.390 - z, 0.012), max(p + 0.008, z - 0.399), 0.004); };
const mirrorGlass = (x, y, z) => max(pod(x, y, z) + 0.007, abs(z - 0.3985) - 0.003);
const stalk = (x, y, z) => {
  const t = clamp((y - 0.79) / 0.115, 0, 1), cx = 0.797 + 0.075 * t * (0.6 + 0.4 * t), cz = 0.415 + 0.012 * t;
  const arm = max((hypot((x - cx) * 0.80, (z - cz) * 0.25) - 0.0065 - 0.004 * (1 - t) ** 2) * 1.0, y - 0.915, 0.785 - y);
  return smin(arm, ellipsoid(x - 0.800, y - topY(0.800, 0.415) - 0.001, z - 0.415, 0.019, 0.008, 0.044), 0.014);
};

// ---------- rear ----------
const PIPE = { x0: 0.565, x1: 0.680, y: 0.338, z: -2.186, r: 0.0485 };
const pipePocket = (x, y) => hypot(max(abs(x - (PIPE.x0 + PIPE.x1) / 2) - (PIPE.x1 - PIPE.x0) / 2, 0), y - PIPE.y) - 0.066;
const tunnelY = curve([[-1.7, 0.135], [-1.85, 0.165], [-2.0, 0.215], [-2.15, 0.265], [-2.3, 0.300]], 0.05);
const diffuser = (x, y, z) => {
  const off = 0.030 - 0.012 * step5(0.72, 0.95, x);
  let f = smax(skin(x, y, z) - off, (y - diffUp(x, z)) * 0.95, 0.012);
  // Lower face rolls forward; the tunnel between the outlets rises to the tail.
  f = smax(f, (0.205 - 0.03 * step5(0.5, 0.9, x) + 0.9 * max(-2.10 - z, 0) - y) * 0.8, 0.02);
  f = cut(f, smax(y - tunnelY(z), x - 0.43, 0.03), 0.012);
  f = cut(f, max(pipePocket(x, y), z + 2.10), 0.010);
  f = cut(f, max(box2(x, y - 0.378, 0.178, 0.094, 0.01), z + 2.206), 0.006);
  return max(f, z + 1.775);
};
const finLow = curve([[-1.75, 0.155], [-1.95, 0.178], [-2.1, 0.212], [-2.2, 0.240]], 0.04);
const fins = (x, y, z) => {
  let d = 9; for (const c of [0.0, 0.145, 0.290]) d = min(d, abs(x - c) - 0.0045);
  return smax(max(d, y - tunnelY(z) - 0.02), max((finLow(z) - y) * 0.9, abs(z + 1.98) - 0.195), 0.005);
};
const plate = (x, y, z) => smax(box2(x, y - 0.378, 0.165, 0.0825, 0.010), abs(z + 2.214) - 0.0035, 0.003);
const glow = (x, y, z) => smax(box2(x, y - glowY(x), 0.660, 0.0056, 0.003), abs(skin(x, y, z) + 0.009) - 0.0055, 0.002);

// ---------- placeholder wheels: axle along x, outer face towards +x ----------
const wheel = (R, W, rim) => {
  const o = W / 2, sector = 2 * PI / 5;
  const alloy = (x, y, z) => {
    const r = hypot(y, z), q = r / rim; let a = Math.atan2(z, y) + 0.22 * q * q; a -= Math.round(a / sector) * sector;
    const t = abs(a) * r, face = o - 0.066 + 0.050 * q * q - 0.35 * max(t - 0.006, 0), w = 0.017 + 0.016 * q * q + 0.012 * max(0, 1 - q * 3);
    const spoke = smax(smax(t - w, x - face, 0.008), max(face - 0.040 - x, r - rim + 0.012), 0.006);
    const barrel = smax(abs(r - rim + 0.010 - 0.010 * step5(o - 0.035, o - 0.012, abs(x))) - 0.006, abs(x) - o + 0.006, 0.004);
    const hub = smax(r - 0.052, abs(x - o + 0.085) - 0.030, 0.014);
    let f = smin(smin(spoke, barrel, 0.016), hub, 0.022);
    const b = Math.atan2(z, y) + 0.3, k = b - Math.round(b / sector) * sector;
    return cut(f, max(hypot(r - 0.036, k * 0.036) - 0.0062, o - 0.063 - x), 0.002);
  };
  const cap = (x, y, z) => smax(hypot(y, z) - 0.020, abs(x - o + 0.056) - 0.004, 0.003);
  const disc = (x, y, z) => { const r = hypot(y, z); return smax(smax(r - 0.198, abs(x - o + 0.175) - 0.016, 0.002), 0.085 - r, 0.002); };
  const caliper = (x, y, z) => { const r = hypot(y, z), a = abs(Math.atan2(y, z) + (R > 0.355 ? 2.9 : 0.15)); return smax(smax(abs(r - 0.176) - 0.034, abs(x - o + 0.172) - 0.040, 0.014), min(a, 2 * PI - a) * 0.176 - 0.085, 0.014); };
  const box = [-0.19, -0.384, -0.384, 0.19, 0.384, 0.384], group = R > 0.355 ? 'rear' : 'front', small = { group, box, maxCell: 0.016, minCell: 0.004, tol: 2e-4, simplify: 7e-4 };
  return [{ name: group + '.tyre', group, mesh: tyre(R, W, rim) }, { ...small, name: group + '.alloy', f: alloy, minCell: 0.004, zones: [['rim', null]] },
    { ...small, name: group + '.cap', f: cap, maxCell: 0.004, zones: [['emblem', null]] }, { ...small, name: group + '.disc', f: disc, zones: [['disc', null]] }, { ...small, name: group + '.caliper', f: caliper, zones: [['caliper', null]] }];
};

export const PARTS = [
  { name: 'body', f: half(body), box: [-0.064, 0.06, -2.4, 1.09, 1.21, 2.45], mirror: true, center: true, slab: 4, maxCell: 0.032, minCell: 0.002, tol: 3e-4, detail: half(bodyDetail), simplify: 3.2e-4, shade: 0.015, limit: half(bodyEdge), slack: half(bodySlack), maxEdge: 0.09, lines,
    zones: [[null, half(hiddenByDiffuser)], ['carbon', half((x, y, z) => max(y - cheekY(z), 1.70 - z, 0.5 - x, -0.0125 - skin(x, y, z)))], ['carbon', half(surround)], ['paint', half(bodyPaint)],
      ['leatherBlack', half((x, y, z) => max(x - 0.70, z - 0.97, -0.75 - z, 0.13 - y))], ['dark', null]] },
  { name: 'pads', f: half(pads), box: [0.05, 0.74, -0.98, 0.70, 1.20, -0.42], mirror: true, maxCell: 0.016, minCell: 0.002, tol: 3e-4, simplify: 3.8e-4, detail: (x, y, z, c) => (abs(humps(x, y, z) + PAD_SEAM) < 0.007 + c && z > padFront(x, y) - 0.02 - c ? 0.002 : 1), zones: [['leatherBlack', half(padInset)], ['leatherRed', null]] },
  { name: 'splitter', f: half(splitter), box: [-0.064, 0.05, 1.68, 1.09, 0.32, 2.45], mirror: true, center: true, maxCell: 0.016, minCell: 0.004, tol: 1.2e-4, simplify: 6e-4, zones: [['dark', half((x, y, z) => max(z - noseZ(x) + 0.092 + 0.04 * step5(0.80, 0.97, x), lipY(x) + 0.012 - y))], ['carbon', null]] },
  { name: 'grille', mesh: grille, mirror: true },
  { name: 'light', f: half(lightWhite), box: [0.40, 0.52, 1.85, 0.90, 0.85, 2.30], mirror: true, maxCell: 0.004, minCell: 0.001, tol: 2e-4, simplify: 3e-4, zones: [['lightWhite', null]] },
  { name: 'lampfins', f: half(lampFins), box: [0.40, 0.52, 1.85, 0.90, 0.85, 2.30], mirror: true, maxCell: 0.008, minCell: 0.001, tol: 3e-4, zones: [['steel', null]] },
  { name: 'badges', mesh: badges, mirror: true },
  { name: 'script', mesh: script },
  { name: 'skirt', f: half(skirt), box: [0.66, 0.06, -1.02, 1.05, 0.36, 1.02], mirror: true, maxCell: 0.016, minCell: 0.004, tol: 1.2e-4, simplify: 6e-4, zones: [['carbon', null]] },
  { name: 'ventfin', f: half(ventFin), box: [0.74, 0.44, 0.12, 0.94, 0.56, 0.30], mirror: true, maxCell: 0.008, minCell: 0.001, tol: 3e-4, zones: [['steel', null]] },
  { name: 'mirror', f: half(mirrorShell), box: [0.78, 0.86, 0.34, 1.06, 1.04, 0.56], mirror: true, maxCell: 0.008, minCell: 0.001, tol: 3e-4, simplify: 4.5e-4, zones: [['paint', null]] },
  { name: 'mirrorglass', f: half(mirrorGlass), box: [0.78, 0.86, 0.34, 1.06, 1.04, 0.46], mirror: true, maxCell: 0.008, minCell: 0.002, tol: 4e-4, simplify: 6e-4, zones: [['chrome', null]] },
  { name: 'stalk', f: half(stalk), box: [0.74, 0.74, 0.34, 0.92, 0.96, 0.50], mirror: true, maxCell: 0.008, minCell: 0.001, tol: 3e-4, zones: [['blackPlastic', null]] },
  { name: 'deflector', mesh: deflector, mirror: true },
  { name: 'diffuser', f: half(diffuser), box: [-0.064, 0.10, -2.40, 1.06, 0.62, -1.70], mirror: true, center: true, maxCell: 0.016, minCell: 0.004, tol: 1.2e-4, simplify: 5e-4, zones: [['dark', half((x, y, z) => max(pipePocket(x, y) - 0.004, z + 2.145 - 2 * step5(-2.2, -2.19, z)))], ['carbon', null]] },
  { name: 'fins', f: half(fins), box: [-0.032, 0.10, -2.26, 0.34, 0.34, -1.75], mirror: true, center: true, maxCell: 0.016, minCell: 0.002, tol: 4e-4, simplify: 8e-4, zones: [['carbon', null]] },
  { name: 'pipes', mesh: pipes(PIPE), mirror: true },
  { name: 'plate', f: half(plate), box: [-0.032, 0.27, -2.24, 0.20, 0.49, -2.19], mirror: true, center: true, maxCell: 0.008, minCell: 0.001, tol: 3e-4, zones: [['plate', null]] },
  { name: 'digits', mesh: digits },
  { name: 'glow', f: half(glow), box: [-0.032, 0.74, -2.35, 0.70, 0.82, -2.0], mirror: true, center: true, maxCell: 0.008, minCell: 0.001, tol: 3e-4, zones: [['lightRed', null]] },
  ...wheel(CAR.wheelRadiusFront, CAR.tyreWidthFront, CAR.rimRadiusFront), ...wheel(CAR.wheelRadiusRear, CAR.tyreWidthRear, CAR.rimRadiusRear),
];
