// Fallen leaves of the Japanese hill forest, modelled as real blades with veins and photographed into a texture array.
// Every leaf is a fine polar mesh: outline, vein grooves, blisters between the veins, spots and dry rims are all functions of the blade.
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial } from '../../core/bake.js';
import { clamp, fbm2, lerp, noise2, rng, smoothstep } from '../../core/rng.js';

export const LEAF_SIZE = 160;
const TAU = Math.PI * 2, RINGS = 44, SPOKES = 260;

// Outlines as radius over angle, measured from the vein centre. Angle 0 points to the tip (+y), all in card units (card = 1 x 1).
const lobed = (lobes, spread, depth, teeth) => {
  const tips = Array.from({ length: lobes }, (_, i) => { const u = lobes > 1 ? i / (lobes - 1) * 2 - 1 : 0; return { a: u * spread, l: 1 - 0.46 * Math.abs(u) ** 1.7 }; });
  return { center: [0, -0.16], scale: 0.60, tips, r(a) {
    let r = 0.17;
    for (const t of tips) { // slender lobes that taper to a drawn-out tip
      let d = Math.abs(a - t.a); d = Math.min(d, TAU - d); const w = depth * (0.85 + 0.3 * t.l), k = clamp(1 - d / w);
      r = Math.max(r, t.l * (0.30 + 0.70 * k ** 1.75) * (d < w * 1.5 ? 1 : 0));
    }
    return r * (1 + teeth * (Math.abs((a * 23) % 1) - 0.5) * smoothstep(0.25, 0.7, r));
  } };
};
const blade = (width, shape, teeth, count) => ({ center: [0, 0], scale: 0.47, width, r(a) {
  // Superellipse with a pointed tip. `shape` moves the widest place: above 0 towards the tip (oak), below 0 towards the base.
  const s = Math.abs(Math.sin(a)), c = Math.cos(a), belly = width * (1 + shape * c), tip = c > 0 ? 1 : 0.97;
  const r = 1 / ((s / belly) ** 1.75 + (Math.abs(c) / tip) ** 1.35) ** (1 / 1.55);
  const y = r * c, saw = ((y * count * 0.5 + 40) % 1), edge = smoothstep(0.03, 0.2, s) * smoothstep(1, 0.86, Math.abs(y));
  return r * (1 + teeth * (saw - 0.35) * edge);
} });

const dry = { tan: [0.31, 0.205, 0.115], rust: [0.27, 0.128, 0.056], brown: [0.160, 0.095, 0.055], orange: [0.35, 0.165, 0.055], red: [0.25, 0.078, 0.040], ochre: [0.33, 0.225, 0.090], olive: [0.150, 0.146, 0.056], pale: [0.290, 0.225, 0.150], dark: [0.095, 0.061, 0.041] };
export const LEAVES = [
  { shape: lobed(7, 2.15, 0.36, 0.10), a: dry.orange, b: dry.red, veins: 'palm', width: 1.0 },
  { shape: lobed(5, 1.75, 0.44, 0.12), a: dry.ochre, b: dry.olive, veins: 'palm', width: 1.0 },
  { shape: lobed(7, 2.05, 0.34, 0.08), a: dry.rust, b: dry.dark, veins: 'palm', width: 1.0 },
  { shape: blade(0.44, 0.34, 0.075, 15), a: dry.tan, b: dry.brown, veins: 'pinnate', pairs: 11, width: 0.62 },
  { shape: blade(0.42, 0.30, 0.080, 14), a: dry.brown, b: dry.dark, veins: 'pinnate', pairs: 10, width: 0.60 },
  { shape: blade(0.40, -0.22, 0.060, 18), a: dry.rust, b: dry.tan, veins: 'pinnate', pairs: 9, width: 0.56 },
  { shape: blade(0.39, -0.26, 0.055, 18), a: dry.ochre, b: dry.olive, veins: 'pinnate', pairs: 9, width: 0.56 },
  { shape: blade(0.46, 0.10, 0.0, 1), a: dry.pale, b: dry.brown, veins: 'pinnate', pairs: 13, width: 0.64 },
];

/** Vein skeleton as line segments [x0, y0, x1, y1, half width, depth]. */
function veins(def, r) {
  const [cx, cy] = def.shape.center, S = def.shape.scale, out = [], base = -0.47;
  if (def.veins === 'palm') {
    for (const t of def.shape.tips) {
      const dx = Math.sin(t.a), dy = Math.cos(t.a), l = t.l * S * 0.97; out.push([cx, cy, cx + dx * l, cy + dy * l, 0.0085, 1]);
      for (let k = 1; k < 6; k++) for (const side of [-1, 1]) { // side veins run into the teeth
        const q = 0.26 + k * 0.12, a = t.a + side * (0.62 + r() * 0.12), m = l * 0.20 * (1.1 - q); out.push([cx + dx * l * q, cy + dy * l * q, cx + dx * l * q + Math.sin(a) * m, cy + dy * l * q + Math.cos(a) * m, 0.004, 0.55]);
      }
    }
  } else {
    out.push([0, base, 0, 0.455, 0.0095, 1]);
    for (let k = 0; k < def.pairs; k++) for (const side of [-1, 1]) {
      const y = lerp(-0.38, 0.33, (k + (side > 0 ? 0.28 : 0)) / def.pairs), a = lerp(1.02, 0.66, k / def.pairs), len = 0.36; let px = 0, py = y, an = a;
      for (let j = 0; j < 3; j++) { const nx = px + side * Math.sin(an) * len / 3, ny = py + Math.cos(an) * len / 3; out.push([px, py, nx, ny, 0.0048 * (1 - j * 0.22), 0.7 - j * 0.12]); px = nx; py = ny; an -= 0.13; }
    }
  }
  return out;
}

function bladeGeometry(def, seed) {
  const r = rng(900 + seed), lines = veins(def, r), [cx, cy] = def.shape.center, S = def.shape.scale;
  const n = RINGS * SPOKES + 1, pos = new Float32Array(n * 3), col = new Float32Array(n * 4), idx = [], ox = seed * 13.7;
  const mix = [0, 0, 0], holes = Array.from({ length: seed % 3 === 0 ? 0 : 2 }, () => [r.range(-0.15, 0.15), r.range(-0.25, 0.3), r.range(0.012, 0.024)]);
  for (let i = 0; i < n; i++) {
    const ring = i === 0 ? 0 : Math.floor((i - 1) / SPOKES) + 1, sp = i === 0 ? 0 : (i - 1) % SPOKES, q = ring / RINGS, a = sp / SPOKES * TAU - Math.PI;
    const wob = 1 + (fbm2(Math.sin(a) * 3 + ox, Math.cos(a) * 3, 3, seed) - 0.5) * 0.16, R = def.shape.r(a) * S * wob, x = cx + Math.sin(a) * R * q, y = cy + Math.cos(a) * R * q;
    let groove = 0, near = 1, line = 0;
    for (const [x0, y0, x1, y1, w, d] of lines) {
      const dx = x1 - x0, dy = y1 - y0, t = clamp(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)), dist = Math.hypot(x - x0 - dx * t, y - y0 - dy * t), ww = w * (1.15 - 0.6 * t);
      groove = Math.max(groove, d * Math.exp(-((dist / (ww * 1.9)) ** 2))); line = Math.max(line, d * smoothstep(ww * 1.25, ww * 0.5, dist)); near = Math.min(near, dist);
    }
    const crinkle = fbm2(x * 26 + ox, y * 26, 3, seed + 5) - 0.5;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = 0.5 + smoothstep(0, 0.05, near) * 0.016 - groove * 0.008 + crinkle * 0.020 + (noise2(x * 5 + ox, y * 5, seed) - 0.5) * 0.05;
    // Colour: two tones in broad patches, drier rim, darker spots, pale veins.
    const broad = smoothstep(0.32, 0.68, fbm2(x * 4.5 + ox, y * 4.5 + 3, 3, seed + 9)), rim = smoothstep(0.66, 1.0, q + crinkle * 0.5), spot = smoothstep(0.58, 0.82, fbm2(x * 19 + ox, y * 19, 3, seed + 14));
    const fine = 0.80 + 0.42 * noise2(x * 70 + ox, y * 70, seed + 3), between = 0.70 + 0.36 * smoothstep(0, 0.026, near);
    for (let c = 0; c < 3; c++) { mix[c] = lerp(def.a[c], def.b[c], broad * 0.75); mix[c] = lerp(mix[c], dry.brown[c], rim * 0.55); mix[c] = lerp(mix[c], dry.dark[c], spot * 0.7) * fine * between; mix[c] = lerp(mix[c], lerp(def.a[c], dry.pale[c], 0.55), line * 0.6); }
    let alpha = 1; for (const [hx, hy, hr] of holes) if (Math.hypot(x - hx, y - hy) < hr * (0.7 + 0.6 * noise2(x * 60, y * 60, seed))) alpha = 0;
    col.set([mix[0], mix[1], mix[2], alpha], i * 4);
  }
  for (let sp = 0; sp < SPOKES; sp++) {
    const b = (sp + 1) % SPOKES; idx.push(0, 1 + b, 1 + sp);
    for (let k = 0; k < RINGS - 1; k++) { const p = 1 + k * SPOKES + sp, q = 1 + k * SPOKES + b; idx.push(p, q, p + SPOKES, q, q + SPOKES, p + SPOKES); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function stalkGeometry(def) { // thin bent stalk below the blade
  const [cx, cy] = def.shape.center, y0 = def.veins === 'palm' ? cy : -0.455, pts = [new THREE.Vector3(cx, y0 + 0.01, 0.5), new THREE.Vector3(cx + 0.012, lerp(y0, -0.5, 0.5), 0.505), new THREE.Vector3(cx + 0.035, -0.497, 0.52)];
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0075, 6), n = g.attributes.position.count, c = new Float32Array(n * 4); for (let i = 0; i < n; i++) c.set([def.a[0] * 0.7, def.a[1] * 0.55, def.a[2] * 0.5, 1], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g;
}

/** -> { color, normal } texture arrays, one layer per entry of LEAVES. */
export function bakeLeaves(renderer) {
  const mat = bakeMaterial('void bake(inout Bake b){ b.albedo=vColor.rgb; b.alpha=vColor.a; }'), camera = bakeCamera(1, 1), groups = LEAVES.map((def, i) => { const g = new THREE.Group(); g.add(new THREE.Mesh(bladeGeometry(def, i), mat), new THREE.Mesh(stalkGeometry(def), mat)); return g; });
  const baked = bakeArray(renderer, { width: LEAF_SIZE, height: LEAF_SIZE, layers: LEAVES.length, ss: 3, bleed: 20, anisotropy: 4, layer: i => ({ object: groups[i], camera }) });
  groups.forEach(g => g.children.forEach(m => m.geometry.dispose())); mat.dispose();
  return baked;
}
