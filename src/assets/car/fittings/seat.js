// Sport bucket seat with integrated headrest: cognac leather shell with deep bolsters, black quilted inserts, harness slot, piping and stitches.
// Built once around x = 0 and placed twice. y and z are car coordinates already.
import { len, clamp, lerp, smooth, vec, part, move, surf, tube, outline, curve3, sdfMesh, smin, smax, box3, extrude, project, stitches, rbox } from './geo.js';

export const SEAT_X = 0.37;
const TOP = 1.083, SLOT = { y: 0.893, h: 0.021, w0: 0.074, w1: 0.056 };

// Smooth table lookup (Catmull-Rom over sorted keys).
export function table(keys) {
  const n = keys.length, m = keys.map((k, i) => { const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0] || 1); });
  return x => {
    if (x <= keys[0][0]) return keys[0][1]; if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (x > keys[i + 1][0]) i++;
    const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m[i + 1];
  };
}
// Backrest: front surface, half width, bolster height and thickness over height y. Cushion: top surface over z.
const backZ = table([[0.20, -0.530], [0.34, -0.553], [0.50, -0.578], [0.66, -0.612], [0.80, -0.648], [0.92, -0.676], [1.00, -0.686], [1.09, -0.690]]);
const backW = table([[0.18, 0.205], [0.34, 0.222], [0.50, 0.240], [0.66, 0.252], [0.76, 0.249], [0.83, 0.226], [0.89, 0.182], [0.95, 0.146], [1.02, 0.128], [1.09, 0.118]]);
const backB = table([[0.18, 0.030], [0.34, 0.072], [0.50, 0.086], [0.64, 0.076], [0.76, 0.054], [0.86, 0.026], [0.95, 0.016], [1.09, 0.012]]);
const cushY = table([[-0.62, 0.238], [-0.50, 0.232], [-0.36, 0.241], [-0.20, 0.264], [-0.08, 0.279], [-0.02, 0.270]]);
const cushW = table([[-0.62, 0.215], [-0.40, 0.232], [-0.10, 0.236], [-0.02, 0.226]]);
const backFront = (x, y) => { const w = backW(y); return backZ(y) + backB(y) * smooth(0.48 * w, 0.93 * w, Math.abs(x)); };
const cushTop = (x, z) => { const w = cushW(z); return cushY(z) + 0.052 * smooth(0.55 * w, 0.93 * w, Math.abs(x)) * smooth(-0.01, -0.12, z); };

export function seatField(x, y, z) {
  const ax = Math.abs(x);
  let back = 1;
  if (z < -0.36) {
    const s = z - backFront(x, y), t = lerp(0.085, 0.056, smooth(0.6, 0.95, y));
    const plan = smax(ax - backW(y), y - TOP, 0.13);
    back = extrude(smax(plan, 0.16 - y, 0.03), (Math.abs(s + t / 2) - t / 2) * 0.86, lerp(0.036, 0.0275, smooth(0.6, 0.95, y)));
    back = smax(back, -box3(ax, y - SLOT.y, 0, lerp(SLOT.w0, SLOT.w1, clamp((y - SLOT.y) / SLOT.h * 0.5 + 0.5)), SLOT.h, 1, 0.012), 0.016); // harness slot right through
  }
  if (y > 0.5) return back;
  const s = y - cushTop(x, z), plan = smax(ax - cushW(z), Math.abs(z + 0.315) - 0.290, 0.06), cushion = extrude(plan, (Math.abs(s + 0.06) - 0.06) * 0.9, 0.034);
  return smin(back, cushion, 0.035);
}

// Quilted insert that sits in the shell: edges dive under the red leather, cross channels every few centimetres.
function insert(place, half, a, b, ribs) {
  return surf((u, v) => {
    const e = 2 * u - 1, s = Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.7), q = lerp(a, b, v), w = half(q), rim = Math.max(Math.abs(s), Math.abs(2 * v - 1)), k = Math.abs(Math.sin(Math.PI * v * ribs));
    return place(s * w, q, -0.005 + 0.0085 * (1 - smooth(0.955, 1, rim)) + 0.0085 * (Math.sqrt(k) - 0.35) * smooth(0.99, 0.80, Math.abs(s)));
  }, 8, ribs * 4);
}

function buildSeat() {
  const shell = sdfMesh(seatField, [-0.285, 0.13, -0.80, 0.285, 1.105, 0.02], 0.0205, { keep: (x, y, z) => y > 0.19 && !(y < 0.79 && z < backZ(clamp(y, 0.2, 1.05)) - 0.062) && !(y < 0.215 && z < -0.05) });
  const onBack = (x, y, h) => [x, y - h * 0.2, backFront(x, y) + h], onCush = (x, z, h) => [x, cushTop(x, z) + h, z];
  const wb = table([[0.31, 0.098], [0.50, 0.112], [0.70, 0.122], [0.835, 0.106]]), wc = table([[-0.50, 0.112], [-0.06, 0.122]]);
  const black = [insert(onBack, wb, 0.315, 0.838, 9), insert(onCush, wc, -0.505, -0.055, 7)];

  // Border path of an insert, projected on the shell.
  const border = (half, a, b, place, grow, n = 16) => {
    const P = []; const W = q => half(q) + grow;
    for (let k = 0; k < n; k++) P.push([W(lerp(a, b, k / n)), lerp(a, b, k / n)]);
    for (let k = 0; k < 6; k++) P.push([lerp(W(b), -W(b), k / 6), b + grow]);
    for (let k = 0; k < n; k++) P.push([-W(lerp(b, a, k / n)), lerp(b, a, k / n)]);
    for (let k = 0; k < 6; k++) P.push([lerp(-W(a), W(a), k / 6), a - grow]);
    return P.map(([x, q]) => project(seatField, place(x, q, 0), 3));
  };
  const lift = (path, h) => path.map(q => vec.mad(q.p, q.n, h)), closed = path => [...path, path[0]];
  const bp = border(wb, 0.315, 0.838, onBack, 0.002), cp = border(wc, -0.505, -0.055, onCush, 0.002), bs = closed(border(wb, 0.315, 0.838, onBack, 0.013, 20)), cs = closed(border(wc, -0.505, -0.055, onCush, 0.013, 18));
  const piping = [tube(lift(bp, 0.0008), 0.0034, 4, { closed: true }), tube(lift(cp, 0.0008), 0.0034, 4, { closed: true })];
  const sew = path => stitches(path.map(q => q.p), path.map(q => q.n), { r: 0.0011, len: 0.010, gap: 0.0075 });
  const thread = [sew(bs), sew(cs)], welt = [];

  // Seam along each bolster crest, up into the headrest, with a double row of stitches.
  for (const s of [-1, 1]) {
    const crest = curve3([[0.196, 0.30], [0.214, 0.50], [0.226, 0.66], [0.212, 0.79], [0.150, 0.878], [0.104, 0.955], [0.088, 1.03], [0.060, 1.062], [0, 1.068]].map(([x, y]) => [x * s, y, 0]), 40).map(([x, y]) => project(seatField, [x, y, backFront(x, y)], 3));
    const cushion = curve3([[0.200, -0.44], [0.205, -0.28], [0.204, -0.12], [0.196, -0.05]].map(([x, z]) => [x * s, 0, z]), 16).map(([x, , z]) => project(seatField, [x, cushTop(x, z), z], 3));
    for (const path of [crest, cushion]) {
      welt.push(tube(lift(path, -0.0002), 0.0017, 4));
      const shifted = d => path.map((q, k) => { const a = path[Math.max(0, k - 1)].p, b = path[Math.min(path.length - 1, k + 1)].p, side = vec.norm(vec.cross(q.n, vec.sub(b, a))); return project(seatField, vec.mad(q.p, side, d), 2); });
      thread.push(sew(shifted(0.0062)));
    }
  }
  // Bezel around the harness slot.
  const slot = outline([[-SLOT.w0, SLOT.y - SLOT.h, 0.012], [SLOT.w0, SLOT.y - SLOT.h, 0.012], [SLOT.w1, SLOT.y + SLOT.h, 0.012], [-SLOT.w1, SLOT.y + SLOT.h, 0.012]], { closed: true, seg: 4 }).slice(0, -1);
  const dense = []; slot.forEach((q, k) => { const r = slot[(k + 1) % slot.length], n = Math.max(1, Math.round(len(r.a - q.a, r.b - q.b) / 0.018)); for (let j = 0; j < n; j++) dense.push([lerp(q.a, r.a, j / n), lerp(q.b, r.b, j / n)]); });
  const bezel = tube(dense.map(([x, y]) => [x, y, backFront(x, y) - 0.0060]), 0.0062, 6, { closed: true });
  // Black throat: closes the slot walls and the view to the back.
  const behind = [surf((u, v) => [lerp(-0.085, 0.085, u), lerp(0.86, 0.93, v), backZ(0.9) - 0.040], 1, 1, { away: [0, 0.9, -2] }), surf((u, v) => { const [x, y] = dense[Math.round(u * dense.length) % dense.length], k = 0.945; return [x * k, SLOT.y + (y - SLOT.y) * 0.90, backFront(x, y) - 0.004 - 0.045 * v]; }, dense.length, 1, { toward: [0, SLOT.y, backZ(0.9) - 0.02], eps: 1 / dense.length })];

  return { shell, black, piping, thread, welt, bezel, behind, onBack, onCush };
}

// Four-point harness of the empty seat, resting on the inserts: two shoulder belts out of the slot, two lap belts, one buckle.
function harness(S) {
  const straps = [], steel = [], w = 0.0235;
  const strap = (fn, n) => surf((u, t) => fn(lerp(-w, w, u), t), 3, n);
  for (const s of [-1, 1]) {
    const cx = table([[0.32, 0.020], [0.55, 0.050], [0.80, 0.052], [0.9, 0.040]]);
    straps.push(strap((d, t) => { const y = lerp(0.334, 0.892, t), x = s * cx(y) + d; return S.onBack(x, y, 0.0125 - 0.045 * smooth(0.965, 1, t)); }, 26));
    steel.push(move(rbox(0.056, 0.030, 0.005, 0.0022), S.onBack(s * cx(0.70), 0.70, 0.0155), [-0.20, 0, 0]));
    straps.push(strap((d, t) => { const x = s * lerp(0.03, 0.205, t), z = lerp(-0.415, -0.485, t) + d; return S.onCush(x, z, 0.0135 + 0.004 * Math.sin(t * Math.PI)); }, 14));
  }
  const buckle = [move(rbox(0.062, 0.018, 0.066, 0.007), S.onCush(0, -0.42, 0.018), [0.05, 0, 0])], button = [move(rbox(0.026, 0.006, 0.026, 0.0025), S.onCush(0, -0.42, 0.028), [0.05, 0, 0])];
  return { straps, steel, buckle, button };
}

export function buildSeats() {
  const S = buildSeat(), H = harness(S), both = list => [SEAT_X, -SEAT_X].map(x => [].concat(list).map(m => move(m, [x, 0, 0]))), one = list => [].concat(list).map(m => move(m, [-SEAT_X, 0, 0]));
  return [
    part('seat-leather', 'leatherRed', ...both(S.shell)), part('seat-insert', 'leatherBlack', ...both(S.black)), part('seat-piping', 'leatherBlack', ...both([...S.piping, ...S.welt])),
    part('seat-stitch', 'thread', ...both(S.thread)), part('seat-bezel', 'blackPlastic', ...both(S.bezel)), part('seat-slot', 'gap', ...both(S.behind)),
    part('harness-belt', 'alcantara', ...one(H.straps)), part('harness-steel', 'steel', ...one(H.steel)), part('harness-buckle', 'blackPlastic', ...one(H.buckle)), part('harness-button', 'caliper', ...one(H.button)),
  ];
}
