// Flat-bottomed steering wheel. Geometry is centred on its pivot and already tilted, so the game only turns it about `axis`.
import { TAU, lerp, smooth, vec, mesh, merge, part, move, xform, mat, surf, outline, sweep, tube, turned, rbox, smin, stitches, ribbon, curve2 } from './geo.js';
import { emblem } from './emblem.js';

const TILT = 0.40, R = 0.176;
export const STEERING = { pivot: [0.37, 0.700, -0.075], tilt: TILT, axis: [0, Math.sin(TILT), -Math.cos(TILT)], radius: R };

// Rim centre line: a circle with a flat foot and soft corners. Angle 0 points left (+X), a quarter turn is up.
export function rimPoint(a) {
  const s = Math.sin(a), r = s < -0.2 ? smin(R, 0.142 / -s, 0.05) : R;
  return [Math.cos(a) * r, s * r, 0];
}
const at = (x, y, z) => [x, y, z];

function rimPart(from, to, n, grow = 0) {
  const path = Array.from({ length: n + 1 }, (_, k) => rimPoint(lerp(from, to, k / n)));
  const prof = curve2([[0.0148, 0], [0.0105, 0.0125], [0, 0.0168], [-0.0110, 0.0130], [-0.0156, 0], [-0.0110, -0.0130], [0, -0.0168], [0.0105, -0.0125]], 12, true).map(q => ({ ...q, na: q.na, nb: q.nb }));
  // Outward normals: the profile runs counter-clockwise around its centre.
  for (const q of prof) if (q.a * q.na + q.b * q.nb < 0) { q.na *= -1; q.nb *= -1; }
  const grip = a => 1 + 0.10 * Math.exp(-(((a - 0.62) / 0.20) ** 2)) + 0.10 * Math.exp(-(((a - (Math.PI - 0.62)) / 0.20) ** 2)); // thumb rests
  return sweep(prof, path, { side: (_, p) => vec.norm([p[0], p[1], 0]), scale: t => grip(lerp(from, to, t)) + grow });
}

// Flat plate in the wheel plane with rounded edges, given by an outline.
function plate(pts, z0, z1, round = 0.002) {
  const o = outline(pts, { closed: true, seg: 3 }), c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]), m = mesh();
  const inset = k => o.map(q => ({ x: q.a + q.na * -k, y: q.b + q.nb * -k, nx: q.na, ny: q.nb }));
  let area = 0; for (let k = 0; k < o.length - 1; k++) area += o[k].a * o[k + 1].b - o[k + 1].a * o[k].b;
  const sg = area > 0 ? 1 : -1, rings = [[0, z1, 1, 0], [0, z0 + round, 1, 0], [round * 0.3, z0 + round * 0.3, 0.7, -0.7], [round, z0, 0, -1]];
  rings.forEach(([ins, z, side, up]) => { for (const q of inset(ins * sg)) { m.p.push(q.x, q.y, z); m.n.push(...vec.norm([q.nx * sg * side, q.ny * sg * side, up])); } });
  const w = o.length; for (let j = 0; j < 3; j++) for (let k = 0; k < w - 1; k++) { const a = j * w + k; m.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
  const ci = m.p.length / 3; m.p.push(c[0], c[1], z0); m.n.push(0, 0, -1); for (let k = 0; k < w - 1; k++) m.i.push(ci, 3 * w + k, 3 * w + k + 1);
  return m;
}
// Shift light: a tiny domed bar.
const lamp = () => surf((u, v) => [lerp(-0.0048, 0.0048, u), lerp(-0.0017, 0.0017, v), 0.0008 - 0.0016 * Math.sin(Math.PI * u) ** 0.4 * Math.sin(Math.PI * v) ** 0.6], 6, 4, { away: [0, 0, 0.1] });
const flipX = pts => pts.map(([x, y, r]) => [-x, y, r]);

export function buildSteeringWheel() {
  // Towards the driver is -Z in wheel space.
  const top = [0.66, Math.PI - 0.66], foot = [Math.PI + 0.72, TAU - 0.72], leather = [rimPart(top[1], foot[0], 24), rimPart(foot[1] - TAU, top[0], 24)], carbon = [rimPart(top[0], top[1], 26, 0.012), rimPart(foot[0], foot[1], 16, 0.012)];
  const rings = [top[0], top[1], foot[0], foot[1]].map(a => { const p = rimPoint(a), q = rimPoint(a + 0.02), T = vec.norm(vec.sub(q, p)), O = vec.norm([p[0], p[1], 0]); return tube(Array.from({ length: 12 }, (_, k) => { const t = k / 12 * TAU; return vec.add(vec.mad(p, O, Math.cos(t) * 0.0160), [0, 0, Math.sin(t) * 0.0174]); }), 0.0011, 4, { closed: true, side: () => T }); });
  // Red thread along the inside of the rim, and the red twelve o'clock band.
  const sew = []; for (const [a, b] of [[top[1], foot[0]], [foot[1] - TAU, top[0]]]) { const n = 26, p = [], q = []; for (let k = 0; k <= n; k++) { const c = rimPoint(lerp(a, b, k / n)), O = vec.norm([c[0], c[1], 0]); p.push(vec.mad(c, O, -0.0162)); q.push(vec.mad([0, 0, 0], O, -1)); } sew.push(stitches(p, q, { len: 0.007, gap: 0.003, r: 0.0013, lift: 0.0006 })); }
  const mark = rimPart(Math.PI / 2 - 0.035, Math.PI / 2 + 0.035, 3, 0.035);

  // Spokes: two shoulders at quarter to three with a dropped lower edge, and a split foot.
  const arm = [[0.040, 0.030, 0.010], [0.100, 0.024, 0.02], [0.166, 0.030, 0.004], [0.168, -0.012, 0.004], [0.120, -0.014, 0.02], [0.058, -0.040, 0.02], [0.030, -0.030, 0.006]];
  const leg = [[0.012, -0.030, 0.004], [0.040, -0.036, 0.004], [0.030, -0.090, 0.03], [0.046, -0.137, 0.004], [0.022, -0.137, 0.004], [0.012, -0.090, 0.03]];
  const body = [plate(arm, 0.002, 0.014, 0.003), plate(flipX(arm), 0.002, 0.014, 0.003), plate(leg, 0.004, 0.014, 0.003), plate(flipX(leg), 0.004, 0.014, 0.003)];
  const trim = [[0.074, 0.0205, 0.004], [0.150, 0.0225, 0.004], [0.156, 0.0145, 0.003], [0.080, 0.0115, 0.004]], metal = [plate(trim, -0.0004, 0.004, 0.001), plate(flipX(trim), -0.0004, 0.004, 0.001)];
  // Hub pad: a soft cushion with a slightly squared outline.
  const pad = surf((u, v) => { const a = u * TAU, c = Math.cos(a), s = Math.sin(a), r = 0.058 / (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (1 / 3) * (0.97 - 0.05 * s), k = Math.sin(v * Math.PI / 2); return [c * r * k, s * r * k * 0.92, 0.012 - 0.036 * Math.cos(v * Math.PI / 2) ** 0.55]; }, 28, 8, { closeU: true, away: [0, 0, 0.1] });
  const facing = [0, 0, -1], badge = turned([[0, 0.0165], [0.0022, 0.0165, 0.001], [0.0022, 0.0145], [0.0014, 0.0142]], 28, [0, 0.004, -0.0248], facing), field = turned([[0.0014, 0.0143], [0.0020, 0.008], [0.0021, 0.0001]], 28, [0, 0.004, -0.0248], facing);
  const sign = emblem((u, v, h) => [-u * 0.0098, 0.004 + v * 0.0098, -0.0266 - 0.0008 * h]);

  const knobs = [], chrome = [], black = [];
  const button = (list, x, y, r, z = 0.002, h = 0.004) => { black.push(turned([[-0.001, r + 0.0022], [0.0012, r + 0.0022, 0.0006], [0.0012, r + 0.0006]], 12, at(x, y, z), facing)); list.push(turned([[0, r], [h, r, 0.0011], [h - 0.0003, 0.0001]], 12, at(x, y, z), facing)); };
  button(knobs, 0.088, 0.002, 0.0058); button(knobs, 0.106, 0.002, 0.0058); button(knobs, -0.088, 0.002, 0.0058); button(knobs, -0.106, 0.002, 0.0058); button(knobs, 0.128, 0.004, 0.0066); button(knobs, -0.128, 0.004, 0.0066);
  for (const x of [-0.066, 0.066]) chrome.push(turned([[0, 0.0088], [0.005, 0.0080, 0.001], [0.005, 0.0040], [0.0042, 0.0001]], 20, at(x, -0.024, 0.003), facing)); // two small rollers
  const lights = Array.from({ length: 7 }, (_, k) => { const a = Math.PI / 2 + (k - 3) * 0.105 + (k < 3 ? -0.03 : k > 3 ? 0.03 : 0), p = rimPoint(a), O = vec.norm(p); return k === 3 ? null : move(lamp(), vec.add(vec.mad(p, O, -0.0075), [0, 0, -0.0138]), [0.55, 0, a - Math.PI / 2]); });

  // Shift paddles: long curved carbon blades behind the spokes.
  const blade = s => { const lo = -0.052, hi = 0.092, f = (u, v, z) => { const y = lerp(lo, hi, v), w = lerp(0.026, 0.037, smooth(0, 0.7, v)) * Math.sqrt(1 - (2 * Math.max(0.5, v) - 1) ** 6 * 0.75), x0 = 0.086 + 0.010 * v, x = x0 + (u - 0.12) * w; return [s * x, y, 0.036 - 0.010 * ((u - 0.4) * 2) ** 2 - 0.012 * v + z]; };
    return [surf((u, v) => f(u, v, 0), 6, 12, { away: [s * 0.1, 0, 0.5] }), surf((u, v) => f(u, v, 0.0035), 6, 12, { away: [s * 0.1, 0, -0.5] }), ...[[0], [1]].map(([u]) => surf((a, v) => f(u, v, a * 0.0035), 1, 12, { away: [s * 0.105, 0.02, 0.03] })), surf((a, u) => f(u, 1, a * 0.0035), 1, 6, { away: [s * 0.105, 0, 0.03] }), surf((a, u) => f(u, 0, a * 0.0035), 1, 6, { away: [s * 0.105, 0.05, 0.03] })]; };
  const paddles = [1, -1].map(blade), stems = [1, -1].map(s => move(rbox(0.05, 0.020, 0.008, 0.003), [s * 0.074, 0.0, 0.032])), signs = [1, -1].map(s => { const m = mesh(), M = (u, v, h) => [s * 0.109 - u, 0.056 + v, 0.0215 - 0.0006 * h]; ribbon(m, [[-0.005, 0], [0.005, 0]], 0.0010, M); if (s < 0) ribbon(m, [[0, -0.005], [0, 0.005]], 0.0010, M); return m; });
  const boss = turned([[0.0, 0.030], [0.030, 0.034, 0.004], [0.056, 0.030]], 24, [0, 0, 0.010], [0, 0, 1]);

  const T = mat([0, 0, 0], [TILT, 0, 0]), P = (name, m, ...g) => { const q = part(`steer-${name}`, m, xform(merge(...g), T)); return q; };
  const parts = [P('leather', 'leatherBlack', leather, pad), P('carbon', 'carbon', carbon), P('rings', 'steel', rings, metal), P('stitch', 'thread', sew, mark), P('body', 'blackPlastic', body, black, boss, stems), P('badge-ring', 'chrome', badge), P('badge', 'enamel', field), P('badge-mark', 'emblem', sign),
    P('buttons', 'rim', knobs), P('knob', 'chrome', chrome), P('lights', 'lightRedOff', lights), P('paddle-left', 'carbon', paddles[0]), P('paddle-right', 'carbon', paddles[1]), P('paddle-signs', 'emblem', signs)];
  return { parts, ...STEERING };
}
