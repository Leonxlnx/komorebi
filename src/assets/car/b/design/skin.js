// Main skin = cage limit + sculpted features (tail flick, arch lips, humps). Everything here is C2 so that the paint reflects cleanly.
import { curve1, step, clamp } from './math.js';
import { Surface } from './surface.js';
import { limit, RANGE } from './cage.js';
import { CAR } from '../../spec.js';

// ---- wheel openings ----
// Distance to a wheel opening in side view: a circle around the axle. Below the axle it opens a little, more behind the wheel (back) than ahead of it (fore).
export const archFront = p => archDistance(p, CAR.zFront, CAR.wheelRadiusFront, CAR.archRadiusFront, .94, .76);
export const archRear = p => archDistance(p, CAR.zRear, CAR.wheelRadiusRear, CAR.archRadiusRear, .86, .84);
function archDistance(p, zc, yc, r, fore, back) { const z = p[2] - zc, y = p[1] - yc; return Math.hypot(z, y > 0 ? y : y * (back + (fore - back) * step(-.10, .10, z))) - r; }
// The metal swells out around the wheel openings and ends in a slim raised lip of constant width.
export function swell(p) {
  if (p[0] < .5) return 0; const d = Math.max(p[2] > 0 ? archFront(p) : archRear(p), 0); if (d > .30) return 0;
  return (.007 * (1 - step(0, .30, d)) + .0042 * (1 - step(.013, .030, d))) * step(.55, .85, p[0]);
}

// ---- tail outline in plan, [x, z]: straight across the deck, round the corner, then along the haunch to the wheel opening ----
export const LIP = [[0, -2.285], [.2, -2.279], [.4, -2.257], [.56, -2.213], [.69, -2.140], [.785, -2.040], [.852, -1.920], [.902, -1.790], [.935, -1.665], [.958, -1.545], [.970, -1.450]];
const tailLine = curve1(LIP.slice(0, 6));

// ---- humps behind the seats: centre line, half width and height along the car ----
export const TIP = -2.055;
const inner = curve1([[-.3, .106], [-.6, .110], [-.84, .122], [-1.1, .154], [-1.4, .232], [-1.7, .345], [-1.93, .462], [-2.055, .534]]);
const outer = curve1([[-.3, .676], [-.6, .676], [-.84, .672], [-1.1, .661], [-1.4, .643], [-1.7, .615], [-1.93, .574], [-2.055, .534]]);
const tall = curve1([[-.3, .325], [-.6, .327], [-.84, .322], [-1.08, .297], [-1.32, .249], [-1.57, .179], [-1.81, .097], [-1.93, .052], [-2.055, 0], [-2.18, -.05]]);
const humpMid = z => (inner(z) + outer(z)) / 2, humpWide = z => (outer(z) - inner(z)) / 2;
// Signed distance to the base crease in plan, negative on the hump.
export const humpEdge = (x, z) => Math.max(Math.abs(Math.abs(x) - humpMid(z)) - humpWide(z), z < TIP ? TIP - z : -9);
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * h * k / 6; };
const hump = (x, z) => z > TIP && z < 0 && humpEdge(x, z) < 0 ? humpAt(x, z) : 0;
function humpAt(x, z) {
  const w = Math.max(humpWide(z), 2e-4), t = (Math.abs(x) - humpMid(z)) / w;
  // Broad shoulders, steep flanks, then a small concave fillet that runs out into a crisp crease.
  const h = tall(z), k = .20 * h + .0004, q = t * t; return smax((h + k) * (1 - .80 * q - .20 * q * q) - k, .13 * (1 - Math.abs(t)) * w, k);
}

function shape(u, v) {
  const p = limit(u, v), x = p[0], z = p[2];
  if (z < -1.95 && x < .8) p[1] += .0045 * step(.10, 0, Math.abs(z - tailLine(x))) * step(.72, .5, x); // the deck flicks up a little before it breaks off
  return p;
}
export const raw = new Surface(shape, true); raw.range = RANGE; // without the arch swell
const body = (u, v) => { const p = shape(u, v); p[0] += swell(p); return p; };
export const deck = new Surface(body, true); deck.range = RANGE;
export const skin = new Surface((u, v) => { const p = body(u, v); p[1] += hump(p[0], p[2]); return p; }, true); skin.range = RANGE;

// Height of the deck at (x, z), found by Newton steps from the last answer.
let last = [16, 3];
function deckAt(x, z) {
  let [u, v] = last;
  for (let n = 0; n < 9; n++) {
    const p = body(u, v), e = 1e-4, a = body(u + e, v), b = body(u, v + e), A = (a[0] - p[0]) / e, B = (b[0] - p[0]) / e, C = (a[2] - p[2]) / e, D = (b[2] - p[2]) / e, X = p[0] - x, Z = p[2] - z;
    if (Math.abs(X) + Math.abs(Z) < 1e-8) break; const det = A * D - B * C; u -= clamp((X * D - Z * B) / det, -1, 1); v -= clamp((Z * A - X * C) / det, -1, 1);
  }
  last = [u, v]; return body(u, v)[1];
}
// The humps have their own grid, s along the car and t across, so that the triangles follow the crease.
export const humpSkin = new Surface((s, t) => { const z = TIP + s, w = Math.max(humpWide(z), 2e-4), x = humpMid(z) + t * w; return [x, deckAt(x, z) + humpAt(x, z), z]; }, false, 4e-4);
