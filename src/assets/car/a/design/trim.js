// Small trim that is simpler to sweep than to extract from a field: grille blades, wing marks, lettering, exhaust tips, tyres.
// Each builder returns { material: { pos, nor, idx } }.
import { abs, cos, sin, hypot, max, PI } from './math.js';
import { gradient } from './mesher.js';
import { cowlZ, noseZ, skin, topY } from './skin.js';

const unit = v => { const l = hypot(...v) || 1; return v.map(c => c / l); };
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function builder() {
  const pos = [], nor = [], idx = [];
  const at = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const vertex = (p, n) => (pos.push(...p), nor.push(...n), pos.length / 3 - 1);
  // Winding follows the given normals, so the sweeps do not have to care about handedness.
  const triangle = (a, b, c) => { const g = cross(sub(at(b), at(a)), sub(at(c), at(a))), n = [0, 1, 2].map(k => nor[a * 3 + k] + nor[b * 3 + k] + nor[c * 3 + k]); idx.push(...(dot(g, n) < 0 ? [a, c, b] : [a, b, c])); };
  const quad = (a, b, c, d) => { triangle(a, b, c); triangle(a, c, d); };
  return { vertex, triangle, quad, mesh: () => ({ pos: Float64Array.from(pos), nor: Float64Array.from(nor), idx: Uint32Array.from(idx) }) };
}

// Revolves the section [axial, radius, crease?] (counter-clockwise, solid on the left); place(axial, radial cos, radial sin) -> point.
function lathe(b, section, steps, place, closed = true) {
  const n = section.length, last = closed ? n : n - 1, origin = place(0, 0, 0), rings = new Map();
  const facing = i => { const p = section[i], q = section[(i + 1) % n]; return unit([q[1] - p[1], p[0] - q[0]]); };
  const ring = (i, seg) => {
    const other = seg === i ? (i + n - 1) % n : i, sharp = section[i][2] || (!closed && (i === 0 || i === n - 1)), key = sharp ? `${i}:${seg}` : i;
    if (!rings.has(key)) {
      const [na, nr] = sharp ? facing(seg) : unit(facing(seg).map((v, k) => v + facing(other)[k])), [a, r] = section[i];
      rings.set(key, Array.from({ length: steps }, (_, k) => { const t = k / steps * 2 * PI; return b.vertex(place(a, r * cos(t), r * sin(t)), sub(place(na, nr * cos(t), nr * sin(t)), origin)); }));
    }
    return rings.get(key);
  };
  for (let i = 0; i < last; i++) { const p = ring(i, i), q = ring((i + 1) % n, i); for (let k = 0; k < steps; k++) { const l = (k + 1) % steps; b.quad(p[k], p[l], q[l], q[k]); } }
}

export function tyre(R, W, rim) {
  const o = W / 2, tread = x => R - 0.25 * x * x, cx = o - 0.040, cy = tread(cx) - 0.036, flank = [];
  for (const r of [rim + 0.006, rim + 0.020, rim + 0.035, cy - 0.006]) flank.push([o - 10 * 0.4 * (r - rim - 0.030) ** 2, r]);
  for (const t of [18, 38, 58, 76, 90]) flank.push([cx + 0.036 * cos(t * PI / 180), cy + 0.036 * sin(t * PI / 180)]);
  const grooves = [0.30, 0, -0.30].flatMap(g => [[0.0050, 0], [0.0036, 0.007], [-0.0036, 0.007], [-0.0050, 0]].map(([d, h]) => [g * W + d, tread(g * W) - h, true]));
  const section = [[-o + 0.016, rim - 0.004, true], [o - 0.016, rim - 0.004, true], ...flank, ...grooves, ...flank.map(([x, r]) => [-x, r]).reverse()];
  return () => { const b = builder(); lathe(b, section, 72, (a, y, z) => [a, y, z]); return { rubber: b.mesh() }; };
}

export const pipes = tip => () => { // rolled, slightly flared tips; the tube goes dark after two centimetres
  const steel = builder(), dark = builder(), { z, r } = tip, w = r - 0.0085;
  for (const x of [tip.x0, tip.x1]) {
    const place = (a, c, s) => [x + c, tip.y + s, z + a];
    lathe(steel, [[0.13, r - 0.0020], [0.026, r - 0.0020], [0.010, r - 0.0006], [0.0030, r], [0.0004, r - 0.0014], [0, r - 0.0040], [0.0010, r - 0.0066], [0.0050, w], [0.022, w]], 44, place, false);
    lathe(dark, [[0.022, w], [0.10, w, true], [0.10, 0.0004]], 44, place, false);
  }
  return { chrome: steel.mesh(), dark: dark.mesh() };
};

// Thin blades set back into the mouth, front edge raised.
export function grille() {
  const b = builder(), S = 12, X = 13;
  const at = (x, a, y0) => { const c = cos(a), s = sin(a), d = 0.023 * Math.sign(c) * abs(c) ** 0.6; return [x, y0 + 0.44 * d + 0.0019 * Math.sign(s) * abs(s) ** 0.7, noseZ(x) - 0.150 + d]; };
  for (let k = 0; k < 7; k++) {
    const y0 = 0.199 + k * 0.041, end = 0.752 - 0.50 * (y0 - 0.18), rows = [];
    for (let i = 0; i <= X; i++) rows.push(Array.from({ length: S }, (_, j) => {
      const x = end * i / X, a = (j + 0.5) / S * 2 * PI, p = at(x, a, y0); return b.vertex(p, unit(cross(sub(at(x + 1e-4, a, y0), p), sub(at(x, a + 1e-3, y0), p)).map(v => -v)));
    }));
    for (let i = 0; i < X; i++) for (let j = 0; j < S; j++) { const l = (j + 1) % S; b.quad(rows[i][j], rows[i + 1][j], rows[i + 1][l], rows[i][l]); }
  }
  return { dark: b.mesh() };
}

// Small tinted wind deflector ahead of each seat: a leaning, curved sheet that runs out to nothing at both ends.
export function deflector() {
  const b = builder(), N = 28, M = 5, mid = 0.355, half = 0.300;
  const at = (i, j) => { const e = -cos(PI * i / N), x = mid + half * e, z = cowlZ(x) + 0.020, y = topY(x, z), up = 0.098 * (1 - abs(e) ** 3) * j / M; return [x, y - 0.006 + up, z - 0.55 * up]; };
  const layer = side => Array.from({ length: N + 1 }, (_, i) => Array.from({ length: M + 1 }, (_, j) => {
    const p = at(i, j), n = unit(cross(sub(at(Math.min(i + 1, N), 3), at(max(i - 1, 0), 3)), [0, 1, -0.55])), t = 0.0022 * (j === M ? 0.4 : 1); return b.vertex(p.map((v, a) => v + side * t * n[a]), n.map(v => v * side));
  }));
  const front = layer(1), back = layer(-1);
  for (let i = 0; i < N; i++) { for (const l of [front, back]) for (let j = 0; j < M; j++) b.quad(l[i][j], l[i + 1][j], l[i + 1][j + 1], l[i][j + 1]); b.quad(front[i][M], front[i + 1][M], back[i + 1][M], back[i][M]); }
  return { glass: b.mesh() };
}

// ---------- marks and letters: drawn in (u, v), laid on the car by place(u, v, height) ----------
// First point of the skin on the way from p along dir, lifted by h along the normal.
const onto = (p, dir, h) => {
  const at = t => p.map((v, i) => v + dir[i] * t), f = t => { const q = at(t); return skin(abs(q[0]), q[1], q[2]); };
  let t = 0; while (f(t) > 0 && t < 1) t += 0.004;
  let a = t - 0.004, b = t; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
  const q = at(b), n = unit(gradient((x, y, z) => skin(abs(x), y, z), ...q, 1e-4)); return q.map((v, i) => v + n[i] * h);
};

// Our mark: a swept wing of three feathers with a ridge along each; one half, u from the centre outwards.
const FEATHERS = [[0.16, 1.0, 0.085, 0.42], [-0.05, 0.74, 0.075, 0.36], [-0.24, 0.48, 0.062, 0.28]];
function wing(b, size, high, place) {
  const N = 12, sink = -0.002;
  for (const [off, len, thick, rise] of FEATHERS) {
    const rails = [[], [], [], [], []], core = [];
    for (let i = 0; i <= N; i++) {
      const t = 0.045 / len + (0.985 - 0.045 / len) * i / N, c = off + rise * t * t - 0.10 * t, h = thick * (1 - t) * (0.55 + 1.2 * t), u = t * len * size, k = 0.35 + 0.65 * (1 - t);
      [[-h, sink], [-h, 0.4 * high * k], [0, high * k], [h, 0.4 * high * k], [h, sink]].forEach(([d, y], j) => rails[j].push(place(u, (c + d) * size, y)));
      core.push(place(u, c * size, sink));
    }
    for (let j = 0; j < 4; j++) {
      const ids = rails[j].map((p, i) => {
        const q = rails[j + 1][i], along = sub(rails[j][Math.min(i + 1, N)], rails[j][max(i - 1, 0)]), n = unit(cross(along, sub(q, p))), out = dot(n, sub(p.map((v, a) => (v + q[a]) / 2), core[i])) < 0 ? n.map(v => -v) : n;
        return [b.vertex(p, out), b.vertex(q, out)];
      });
      for (let i = 0; i < N; i++) b.quad(ids[i][0], ids[i][1], ids[i + 1][1], ids[i + 1][0]);
    }
    const back = unit(sub(core[0], core[1])), cap = rails.map(r => b.vertex(r[0], back)); for (let j = 1; j < 4; j++) b.triangle(cap[0], cap[j], cap[j + 1]);
  }
}
export function badges() {
  const b = builder();
  wing(b, 0.052, 0.0024, (u, v, h) => onto([u, 0.9, 2.262 - v / 1.05], [0, -1, 0], h));
  wing(b, 0.078, 0.0050, (u, v, h) => [u, 0.335 + v, noseZ(u) - 0.112 + h]);
  wing(b, 0.070, 0.0050, (u, v, h) => onto([u, 0.655 + v, -2.5], [0, 0, 1], h - 0.009));
  wing(b, 0.075, 0.0026, (u, v, h) => onto([1.2, 0.655 + v, 0.665 - u], [-1, 0, 0], h));
  return { emblem: b.mesh() };
}

const STROKES = { // on a unit grid: [u0, v0, u1, v1]
  2: [[0, 0.78, 0.2, 1], [0.2, 1, 0.8, 1], [0.8, 1, 1, 0.78], [1, 0.78, 1, 0.62], [1, 0.62, 0, 0], [0, 0, 1, 0]],
  3: [[0, 1, 1, 1], [1, 1, 0.45, 0.58], [0.45, 0.58, 0.8, 0.55], [0.8, 0.55, 1, 0.38], [1, 0.38, 1, 0.18], [1, 0.18, 0.8, 0], [0.8, 0, 0.2, 0], [0.2, 0, 0, 0.18]],
  4: [[0.72, 0, 0.72, 1], [0.72, 1, 0, 0.3], [0, 0.3, 1, 0.3]],
  5: [[1, 1, 0.08, 1], [0.08, 1, 0.04, 0.56], [0.04, 0.56, 0.7, 0.6], [0.7, 0.6, 1, 0.42], [1, 0.42, 1, 0.2], [1, 0.2, 0.78, 0], [0.78, 0, 0.2, 0], [0.2, 0, 0, 0.18]],
  7: [[0, 1, 1, 1], [1, 1, 0.38, 0]],
  0: [[0.2, 0, 0.8, 0], [0.8, 0, 1, 0.2], [1, 0.2, 1, 0.8], [1, 0.8, 0.8, 1], [0.8, 1, 0.2, 1], [0.2, 1, 0, 0.8], [0, 0.8, 0, 0.2], [0, 0.2, 0.2, 0]],
  '-': [[0.1, 0.5, 0.9, 0.5]], '.': [[0.5, 0.5, 0.501, 0.5]],
  H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.5, 1, 0.5]], A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.21, 0.36, 0.79, 0.36]], Y: [[0, 1, 0.5, 0.5], [1, 1, 0.5, 0.5], [0.5, 0.5, 0.5, 0]],
  T: [[0, 1, 1, 1], [0.5, 0, 0.5, 1]], E: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.5, 0.75, 0.5], [0, 0, 0.9, 0]],
};
// One round-ended bar per stroke. type: { w, h, gap, t (half stroke), high }
function letters(b, str, { w, h, gap, t, high }, place) {
  const CAP = 5;
  [...str].forEach((ch, i) => { for (const [a0, b0, a1, b1] of STROKES[ch]) {
    const x0 = i * (w + gap), p = [x0 + a0 * w, b0 * h], q = [x0 + a1 * w, b1 * h], turn = Math.atan2(q[1] - p[1], q[0] - p[0]), top = [], rim = [], foot = [];
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], up = unit(sub(place(...mid, high), place(...mid, 0)));
    for (const [e, from] of [[q, -PI / 2], [p, PI / 2]]) for (let k = 0; k < CAP; k++) {
      const a = turn + from + PI * k / (CAP - 1), u = e[0] + t * cos(a), v = e[1] + t * sin(a), P = place(u, v, high), side = unit(sub(P, place(e[0], e[1], high)));
      top.push(b.vertex(P, up)); rim.push(b.vertex(P, side)); foot.push(b.vertex(place(u, v, -0.001), side));
    }
    const n = top.length; for (let k = 0; k < n; k++) { const l = (k + 1) % n; b.quad(rim[k], rim[l], foot[l], foot[k]); if (k > 1) b.triangle(top[0], top[k - 1], top[k]); }
  } });
}
// Our name on the outer flanks of the humps and under the wing on the tail. Not mirrored, or the letters would be.
export function script() {
  const b = builder(), flank = { w: 0.026, h: 0.024, gap: 0.0175, t: 0.0017, high: 0.0016 }, y0 = 0.945;
  for (const side of [1, -1]) letters(b, 'HAYATE', flank, (u, v, h) => { const along = u + 0.30 * v, z = side > 0 ? -1.03 - along : -1.285 + along; return onto([side * 0.72, y0 + v + 0.10 * (z + 1.1), z], [-side, 0, 0], h); });
  letters(b, 'HAYATE', { w: 0.0145, h: 0.0125, gap: 0.010, t: 0.0011, high: 0.0022 }, (u, v, h) => onto([0.0685 - u - 0.22 * v, 0.5665 + v, -2.5], [0, 0, 1], h - 0.009));
  return { emblem: b.mesh() };
}
export function digits() { // made-up number, embossed; read from behind, where right is -x
  const b = builder(), put = (x, y) => (u, v, h) => [-(x + u), y + v, -2.2174 - h];
  letters(b, '24-57', { w: 0.034, h: 0.066, gap: 0.0135, t: 0.0052, high: 0.002 }, put(-0.108, 0.316));
  letters(b, '330', { w: 0.0135, h: 0.026, gap: 0.008, t: 0.0021, high: 0.002 }, put(-0.022, 0.4115));
  letters(b, '.', { w: 0.01, h: 0.01, gap: 0, t: 0.007, high: 0.002 }, put(-0.140, 0.344));
  return { blackPlastic: b.mesh() };
}
