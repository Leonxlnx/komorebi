// Bark, modelled as hundreds of overlapping fibrous plates and photographed into a tiling texture. Moss and lichen get their own small tiles.
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial } from '../../../core/bake.js';
import { clamp, lerp, rng, smoothstep } from '../../../core/rng.js';
import { bakeOcclusion } from './occlusion.js';
import { MeshWriter } from './mesh.js';

/** Size of one bark tile in metres. The texture is finer across the fibres than along them. */
export const BARK_TILE = { w: 1.0, h: 2.0 };
export const BARK = { sugi: 0, hinoki: 1 };
export const RELIEF = 0.045; // height range of a tile in metres

const mixC = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
/** Sideways wander of the grain, the same for all plates of a tile, so that neighbours flow around each other. Repeats with the tile. */
const grain = (x, y, k) => { const u = (x / BARK_TILE.w) * 6.28318, v = (y / BARK_TILE.h) * 6.28318; return k * (0.013 * Math.sin(v + Math.sin(u * 2 + 1)) + 0.0075 * Math.sin(v * 3 + u * 2 + 2) + 0.0042 * Math.sin(v * 7 + u * 5) + 0.0022 * Math.sin(v * 13 + u * 9 + 4)); };

/** One strip of bark: curved ribbon with crowned section, ragged ends, and ends that may lift off. uv = metres across and along (plus seed). */
function strip(w, r, o) {
  const { W, H } = { W: BARK_TILE.w, H: BARK_TILE.h }, rows = Math.max(5, Math.round(o.length / 0.09)), cols = 4, seed = r.int(0, 400) * 8;
  const ph = r() * 6.28, amp = r.range(0.2, 1) * o.width * 0.22, lean = r.gauss() * o.lean, curlL = r() < o.curl ? r.range(0.2, 1) : 0, curlR = r() < o.curl ? r.range(0.2, 1) : 0, liftA = r() < o.peel ? r.range(0.3, 1) : 0, liftB = r() < o.peel * 0.6 ? r.range(0.3, 1) : 0;
  const grid = [];
  for (let j = 0; j <= rows; j++) {
    const s = j / rows, taper = smoothstep(0, o.point, s) * smoothstep(0, o.point, 1 - s), half = o.width * 0.5 * (0.4 + 0.6 * taper) * (0.84 + 0.3 * r()), cx = o.x + Math.sin(s * 5 * o.length + ph) * amp + lean * (s - 0.5) * o.length, y = o.y + s * o.length;
    const row = []; for (let i = 0; i <= cols; i++) { const e = (i / cols) * 2 - 1, crown = 1 - e * e; row.push([cx + e * half, y, o.z + crown * o.thick + (e < 0 ? curlL : curlR) * o.thick * 1.6 * Math.max(0, Math.abs(e) - 0.4) + (liftA * smoothstep(0.22, 0, s) + liftB * smoothstep(0.8, 1, s)) * 0.012, e * half, s, (Math.abs(e) > 0.9 ? 0.45 : 1) * smoothstep(0, 0.09, Math.min(s, 1 - s) + 0.02)]); } grid.push(row);
  }
  const place = (ox, oy) => {
    const at = w.count;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const p = grid[j][i], l = grid[j][Math.max(i - 1, 0)], q = grid[j][Math.min(i + 1, cols)], d = grid[Math.max(j - 1, 0)][i], u = grid[Math.min(j + 1, rows)][i];
      const dx = (q[2] - l[2]) / Math.max(q[0] - l[0], 1e-4), dy = (u[2] - d[2]) / Math.max(u[1] - d[1], 1e-4), k = 1 / Math.hypot(dx, dy, 1);
      w.vert([p[0] + ox + grain(p[0], p[1], o.wave), p[1] + oy, p[2]], [-dx * k, -dy * k, k], p[3], seed + p[4] * o.length, [...mixC(o.color, o.tip, smoothstep(0.3, 0, Math.min(p[4], 1 - p[4])) * 0.6), p[5]], [1, 0, 0]);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = at + j * (cols + 1) + i; w.quad(a, a + 1, a + cols + 2, a + cols + 1); }
  };
  for (const oy of [-H, 0, H]) { if (o.y + oy > H / 2 || o.y + oy + o.length < -H / 2) continue; for (const ox of [-W, 0, W]) if (Math.abs(o.x + ox) < W / 2 + o.width * 1.4) place(ox, oy); }
}

const KINDS = {
  // Japanese cedar: narrow fibrous plates with frayed ends, weathered grey on top, red-brown where the outer layer has gone.
  sugi: { columns: 37, plate: [0.22, 0.95], wide: [0.75, 1.25], bridges: 120, over: 110, overW: [0.005, 0.015], overL: [0.2, 0.9], fibres: 420, lean: 0.014, curl: 0.5, peel: 0.55, point: 0.2, thick: 0.0075, wave: 1, deep: [0.030, 0.017, 0.011], red: [0.132, 0.074, 0.048], grey: [0.150, 0.124, 0.102], greyness: 0.40 },
  // Hinoki cypress: broader, smoother, redder ribbons.
  hinoki: { columns: 17, plate: [0.28, 1.0], wide: [0.7, 1.1], bridges: 34, over: 38, overW: [0.014, 0.036], overL: [0.35, 1.3], fibres: 130, lean: 0.012, curl: 0.6, peel: 0.55, point: 0.18, thick: 0.0085, wave: 0.7, deep: [0.028, 0.015, 0.010], red: [0.146, 0.084, 0.056], grey: [0.150, 0.124, 0.102], greyness: 0.34 },
};

function barkTile(kind, seed) {
  const r = rng(seed), k = KINDS[kind], w = new MeshWriter(), { w: W, h: H } = BARK_TILE;
  const tone = z => { const g = clamp(k.greyness + r.gauss() * 0.2 + (z - 0.012) * 26), b = 0.86 + r() * 0.26; return mixC(k.red, k.grey, g).map(x => x * b); }; // the outermost layers are the most weathered
  const base = w.count; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) w.vert([x * W * 0.5, y * H * 0.5, 0.0005], [0, 0, 1], x * W * 0.5, y * H * 0.5, [...k.deep, 1], [1, 0, 0]); w.quad(base, base + 1, base + 2, base + 3);
  const plate = o => strip(w, r, { thick: k.thick, lean: k.lean, curl: k.curl, peel: k.peel, point: k.point, tip: k.red, wave: k.wave, ...o, color: tone(o.z) });
  // columns of plates, open furrows between them
  const colW = W / k.columns;
  for (let c = 0; c < k.columns; c++) {
    const x0 = -W / 2 + (c + 0.5) * colW, ridge = 0.004 + 0.009 * r(); let y = -H / 2 + r() * 0.4; const end = y + H;
    while (y < end - 0.06) { const L = Math.min(lerp(...k.plate, r() ** 1.4), end - y); plate({ x: x0 + r.gauss() * colW * 0.16, y: y - 0.03, length: L + 0.06 + 0.05 * r(), width: colW * r.range(...k.wide), z: ridge + r() * 0.008 }); y += L; }
  }
  // plates that grow across a furrow and tie two columns together
  for (let i = 0; i < k.bridges; i++) plate({ x: -W / 2 + r.int(0, k.columns) * colW + r.gauss() * 0.003, y: (r() - 0.5) * H, length: lerp(...k.plate, r() * 0.6), width: colW * r.range(0.45, 0.95), z: 0.004 + r() * 0.010, lean: k.lean * 2.5 });
  // outer strips that peel away, and loose fibres
  for (let i = 0; i < k.over; i++) plate({ x: (r() - 0.5) * W, y: (r() - 0.5) * H, length: r.range(...k.overL), width: r.range(...k.overW), z: 0.015 + r() * 0.012, thick: k.thick * 0.5, lean: k.lean * 1.8, tip: mixC(k.red, k.grey, 0.4) });
  for (let i = 0; i < k.fibres; i++) plate({ x: (r() - 0.5) * W, y: (r() - 0.5) * H, length: r.range(0.05, 0.32), width: r.range(0.0016, 0.0045), z: 0.012 + r() * 0.019, thick: 0.0014, lean: k.lean * 4, curl: 0, peel: 0.6, point: 0.3, tip: k.grey });
  return w.build();
}

const BARK_BAKE = /* glsl */`
float fibre(vec2 q){ return vnoise(vec2(q.x*620.,q.y*7.))*.55+vnoise(vec2(q.x*1450.,q.y*19.+7.))*.3+vnoise(vec2(q.x*240.,q.y*3.+3.))*.35; }
void bake(inout Bake b){
  vec2 q=vUv; float f=fibre(q), dx=(fibre(q+vec2(.0009,0.))-fibre(q-vec2(.0009,0.)));
  float cross=smoothstep(.8,.97,vnoise(vec2(q.x*150.+vnoise(q*vec2(90.,40.))*2.,q.y*120.)))*smoothstep(.5,.8,vnoise(q*vec2(30.,6.)));   // fine cracks across the fibre
  b.normal=normalize(vNrm+vec3(-dx*2.6,(vnoise(q*vec2(90.,60.))-.5)*.35*cross,0.));
  float patchy=vnoise(q*vec2(34.,3.1)+11.);
  b.albedo=vColor.rgb*(.34+1.2*f)*(.76+.48*patchy)*(1.-cross*.4)*mix(.5,1.,smoothstep(.35,.95,vColor.a));
  b.albedo=mix(b.albedo,vec3(luma(b.albedo))*vec3(1.03,1.,.95),.3*smoothstep(.45,.8,patchy));
  b.alpha=vColor.a>.25+.62*vnoise(vec2(q.x*700.,q.y*11.))*step(vColor.a,.97)?1.:0.;
  b.ao=mix(.75,1.,smoothstep(.2,.7,f));
}`;

/** -> { color, normal } arrays, layer = BARK.sugi | BARK.hinoki, b = height inside RELIEF, a = occlusion */
export function bakeBark(renderer) {
  const mat = bakeMaterial(BARK_BAKE), cam = bakeCamera(BARK_TILE.w, BARK_TILE.h, { near: 0, far: RELIEF });
  const t = bakeArray(renderer, { width: 1024, height: 1024, layers: 2, ss: 2, bleed: 0, wrap: true, anisotropy: 16, layer: i => ({ object: new THREE.Mesh(barkTile(['sugi', 'hinoki'][i], 11 + i), mat), camera: cam }) });
  mat.dispose(); return bakeOcclusion(renderer, t, { radius: 0.022, gain: RELIEF / 0.022, wrap: true, aspect: BARK_TILE.w / BARK_TILE.h });
}

// ---- things that grow on bark ----
export const EPI_TILE = 0.42;
export const EPI = { moss: 0, lichen: 1 };

/** Copies a small part to all places where it touches the tile, so the tile repeats without a seam. */
function wrapped(x, y, rad, size, put) { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) if (Math.abs(x + ox) < size / 2 + rad && Math.abs(y + oy) < size / 2 + rad) put(x + ox, y + oy); }

function mossTile() { // cushions of small shoots seen from above, each shoot is a star of pointed leaves
  const r = rng(77), w = new MeshWriter(), S = EPI_TILE, bump = (x, y) => { const k = (2 * Math.PI) / S; return 0.5 + 0.22 * Math.sin(x * k * 2 + Math.sin(y * k * 3)) + 0.2 * Math.sin(y * k * 3 + 1 + Math.sin(x * k * 2) * 1.3) + 0.12 * Math.sin((x * 5 + y * 4) * k); };
  const b = w.count; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) w.vert([x * S / 2, y * S / 2, 0.001], [0, 0, 1], 0, 0, [0.014, 0.017, 0.007, 1], [1, 0, 0]); w.quad(b, b + 1, b + 2, b + 3);
  for (let i = 0; i < 7600; i++) {
    const x = (r() - 0.5) * S, y = (r() - 0.5) * S, h = bump(x, y), z = 0.003 + h * 0.018 + r() * 0.004, R = r.range(0.0035, 0.0075), n = r.int(5, 7), a0 = r() * 6.28, tilt = r.range(0.2, 0.7), g = 0.45 + 0.75 * r() * (0.4 + h * 0.7);
    const tip = [0.105 * g + r() * 0.012, 0.135 * g, 0.026 * g], root = [0.026, 0.034, 0.010];
    wrapped(x, y, R, S, (cx, cy) => { for (let k = 0; k < n; k++) { const a = a0 + (k / n) * 6.283, c = Math.cos(a), s = Math.sin(a), q = 0.17 * R, nx = c * -tilt, ny = s * -tilt, nn = 1 / Math.hypot(nx, ny, 1), N = [nx * nn, ny * nn, nn]; w.tri(w.vert([cx + s * q, cy - c * q, z], N, 0, 0, [...root, 1], [1, 0, 0]), w.vert([cx + c * R, cy + s * R, z + R * tilt], N, 1, 0, [...tip, 1], [1, 0, 0]), w.vert([cx - s * q, cy + c * q, z], N, 0, 0, [...root, 1], [1, 0, 0])); } });
  }
  return w.build();
}
/** Crusts of three sizes, from dust to patches of a hand's width. Large ones are colonies of many small lobes with worn holes, so none of them is a disc. */
function lichenTile() {
  const r = rng(91), w = new MeshWriter(), S = EPI_TILE, pale = [0.225, 0.240, 0.195], dull = [0.120, 0.132, 0.100], ochre = [0.165, 0.140, 0.080];
  const lobe = (x, y, R, color, z) => {
    const n = R > 0.003 ? 15 : 8, waves = [2, 3, 5, 7].map((f, k) => [f, r() * 6.28, (0.42 / (k + 1)) * r()]), prof = Array.from({ length: n }, (_, k) => { const a = (k / n) * 6.283; return R * Math.max(0.35, 0.85 + waves.reduce((s, [f, p, m]) => s + m * Math.sin(a * f + p), 0)); });
    wrapped(x, y, R * 1.8, S, (cx, cy) => { const at = w.count, rings = [0.03, 0.7, 1];
      rings.forEach((q, j) => { for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, d = prof[k] * q, tilt = [0, -0.15, 0.6][j]; w.vert([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 1.35, z + [0.0006, 0.0011, 0][j]], [Math.cos(a) * tilt, Math.sin(a) * tilt, 0.8], a, d * 100, [...color.map(v => v * [0.72, 0.95, 0.9][j]), 1], [1, 0, 0]); } });
      for (let j = 0; j < 2; j++) for (let k = 0; k < n; k++) { const a = at + j * n + k, b = at + j * n + ((k + 1) % n); w.quad(a, a + n, b + n, b); } });
  };
  const colony = (x, y, R, lobes, size) => { const tone = r() < 0.12 ? ochre : mixC(dull, pale, r()), hole = r.range(0, 0.35), dir = r() * 6.283; for (let i = 0; i < lobes; i++) { const a = r() * 6.283, d = R * lerp(hole * (0.5 + 0.5 * Math.cos(a - dir)), 1, Math.sqrt(r())); lobe(x + Math.cos(a) * d, y + Math.sin(a) * d * 1.5, size * r.range(0.5, 1.3), tone.map(v => v * r.range(0.8, 1.2)), 0.001 + r() * 0.004); } };
  for (let i = 0; i < 4; i++) colony((r() - 0.5) * S, (r() - 0.5) * S, r.range(0.022, 0.042), 130, 0.0042);
  for (let i = 0; i < 15; i++) colony((r() - 0.5) * S, (r() - 0.5) * S, r.range(0.006, 0.016), 26, 0.0030);
  for (let i = 0; i < 420; i++) lobe((r() - 0.5) * S, (r() - 0.5) * S, 0.0008 + 0.0024 * r() ** 2, mixC(dull, pale, r()), 0.001 + r() * 0.003);
  return w.build();
}
/** -> { color, normal } arrays, layers EPI.moss (opaque) and EPI.lichen (alpha = coverage) */
export function bakeEpiphytes(renderer) {
  const mat = bakeMaterial('void bake(inout Bake b){ float n=vnoise(vPos.xy*900.); b.albedo=vColor.rgb*(.75+.5*n); b.ao=1.; }'), cam = bakeCamera(EPI_TILE, EPI_TILE, { near: 0, far: 0.03 });
  const t = bakeArray(renderer, { width: 512, height: 512, layers: 2, ss: 2, bleed: 14, wrap: true, layer: i => ({ object: new THREE.Mesh(i ? lichenTile() : mossTile(), mat), camera: cam }) });
  mat.dispose(); return bakeOcclusion(renderer, t, { radius: 0.03, gain: 0.03 / (0.03 * EPI_TILE), wrap: true, floor: 0 });
}
