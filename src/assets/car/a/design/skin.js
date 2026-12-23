// The outer skin: one smooth implicit body from side, top and section curves. No openings here.
// x is always the distance from the centre plane (the car is symmetric).
import { abs, curve, smaxE, smin, ramp, sqrt, exp, hypot, step5, max, mix } from './math.js';
import { CAR } from '../../spec.js';

// Side view: centre line, and the fender crest line that runs from headlight over door to tail.
const centreY = curve([[2.36, 0.508], [2.25, 0.556], [2.1, 0.605], [1.9, 0.656], [1.6, 0.718], [1.3, 0.765], [1.0, 0.800], [0.7, 0.825], [0.4, 0.838], [0.1, 0.838], [-0.3, 0.838], [-0.7, 0.848], [-1.0, 0.853], [-1.4, 0.846], [-1.8, 0.827], [-2.1, 0.809], [-2.3, 0.802]], 0.1);
const crestY = curve([[2.36, 0.445], [2.2, 0.548], [2.05, 0.630], [1.9, 0.702], [1.7, 0.780], [1.5, 0.836], [1.3, 0.862], [1.1, 0.864], [0.85, 0.851], [0.55, 0.829], [0.2, 0.810], [-0.15, 0.806], [-0.5, 0.826], [-0.8, 0.858], [-1.1, 0.887], [-1.35, 0.897], [-1.6, 0.889], [-1.85, 0.864], [-2.1, 0.833], [-2.3, 0.812]], 0.09);
const crestX = curve([[2.36, 0.66], [2.1, 0.70], [1.8, 0.745], [1.4, 0.77], [1.0, 0.765], [0.5, 0.74], [0, 0.73], [-0.5, 0.745], [-1.0, 0.78], [-1.4, 0.79], [-1.8, 0.77], [-2.3, 0.71]], 0.12);
const crestW = curve([[2.3, 0.26], [1.6, 0.20], [1.0, 0.175], [0.3, 0.15], [-0.5, 0.17], [-1.2, 0.21], [-1.8, 0.24], [-2.3, 0.28]], 0.12);
const crown = curve([[2.3, 0.10], [1.8, 0.16], [1.2, 0.16], [0.6, 0.12], [0.2, 0.08], [-0.6, 0.05], [-1.2, 0.06], [-2.3, 0.05]], 0.12);
// Top view: widest line, wasp waist between the wheels.
const halfW = curve([[2.36, 0.955], [2.0, 0.968], [1.7, 0.980], [1.36, 0.983], [1.1, 0.970], [0.85, 0.944], [0.55, 0.905], [0.25, 0.880], [-0.05, 0.873], [-0.35, 0.884], [-0.65, 0.921], [-0.95, 0.970], [-1.25, 1.003], [-1.5, 1.005], [-1.8, 0.990], [-2.1, 0.952], [-2.3, 0.930]], 0.1);
// Section: height of the widest point, tumblehome above it, undercut below it.
const wideY = curve([[2.3, 0.44], [1.8, 0.52], [1.36, 0.58], [0.8, 0.63], [0.1, 0.645], [-0.5, 0.64], [-1.2, 0.62], [-1.8, 0.62], [-2.3, 0.64]], 0.12);
const tumble = curve([[2.3, 0.9], [1.4, 1.1], [0.8, 1.6], [0.1, 2.2], [-0.5, 1.9], [-1.2, 1.2], [-2.3, 1.0]], 0.12);
const under = curve([[2.3, 0.5], [1.4, 0.32], [0.9, 0.42], [0.2, 0.60], [-0.4, 0.52], [-0.9, 0.38], [-1.4, 0.32], [-2.3, 0.55]], 0.12);
const shoulderK = curve([[2.3, 0.10], [1.6, 0.10], [1.0, 0.08], [0.4, 0.05], [-0.2, 0.045], [-0.7, 0.07], [-1.2, 0.105], [-1.8, 0.10], [-2.3, 0.06]], 0.12);
const floorY = curve([[2.36, 0.20], [2.1, 0.15], [1.7, 0.125], [0, 0.120], [-1.7, 0.135], [-2.0, 0.19], [-2.3, 0.26]], 0.1);

export const topY = (x, z) => {
  const c = centreY(z), xr = crestX(z), w = crestW(z), k = crown(z), r = crestY(z) - c + k * xr * xr, t = (x - xr) / w;
  return c - k * x * x + r * exp(-t * t);
};
// Behind the front wheel the door skin starts slightly deeper than the fender, so the outlet between them really exhales.
export const ventZ = y => 0.205 + 0.16 * (y - 0.47);
const doorStep = (y, z) => { const a = ventZ(y), d = (a - z) / 0.34; return z > a + 0.024 ? 0 : 0.022 * step5(0.335, 0.43, y) * step5(0.625, 0.53, y) * step5(a + 0.022, a - 0.022, z) * exp(-d * d); };
export const sideX = (y, z) => { const d = y - wideY(z), u = ramp(d, 0.05), l = ramp(-d, 0.08); return halfW(z) - tumble(z) * u * u - under(z) * l * l; };
// Top view of nose and tail.
export const noseZ = x => 2.352 - 0.28 * x * x - 0.46 * x ** 7;
export const tailZ = x => -2.292 + 0.12 * x * x + 0.36 * x ** 8;
const noseIn = curve([[0.1, 0.082], [0.2, 0.080], [0.33, 0.070], [0.43, 0.040], [0.485, 0.008], [0.51, 0], [0.55, 0.002], [0.7, 0.03], [0.9, 0.08]], 0.016);
const tailIn = curve([[0.1, 0.20], [0.3, 0.125], [0.45, 0.098], [0.6, 0.082], [0.7, 0.052], [0.775, 0.008], [0.80, 0], [0.9, 0.0], [1.2, 0.0]], 0.02);

// Humps behind the seats.
export const HUMP_X = 0.375;
export const humpY = curve([[-0.5, 1.12], [-0.8, 1.150], [-0.95, 1.150], [-1.15, 1.122], [-1.4, 1.052], [-1.65, 0.962], [-1.9, 0.866], [-2.1, 0.790], [-2.3, 0.715]], 0.07);
const humpHalf = curve([[-0.6, 0.078], [-1.0, 0.070], [-1.5, 0.048], [-2.1, 0.02], [-2.3, 0.01]], 0.1);
export function humps(x, y, z) {
  const top = humpY(z), d = top - y, dx = sqrt((x - HUMP_X) ** 2 + 0.0004) - 0.02;
  const side = (dx - humpHalf(z) - 0.50 * d - 0.12 * d * d) * 0.87, cap = (y - top) * 0.92;
  return max(smaxE(side, cap, 0.060), 0.74 - y, -2.14 - z);
}
// Leaning front of the humps; below the deck it is the rear wall of the cockpit. Beside each seat it sweeps forward along the rim.
const backDeep = curve([[0.1, -0.64], [0.62, -0.64], [0.75, -0.655], [0.85, -0.700], [0.95, -0.755], [1.05, -0.800], [1.16, -0.840], [1.3, -0.88]], 0.03);
const backSweep = curve([[0.4, 0], [0.69, 0], [0.735, 0.10], [0.785, 0.20], [0.83, 0.195], [0.88, 0.125], [0.94, 0.055], [1.0, 0.018], [1.06, 0], [1.3, 0]], 0.018);
export const backZ = (x, y) => backDeep(y) + backSweep(y) * step5(0.10, 0.235, abs(x - HUMP_X));

// Front edge of the cockpit opening in top view.
export const cowlZ = x => 0.455 - 0.36 * (x / 0.67) ** 3;

export function shell(x, y, z) {
  const top = (y - topY(x, z)) * 0.95, side = x - sideX(y, z) + (x > 0.7 && z < 0.4 && z > -1 ? doorStep(y, z) : 0);
  let f = smaxE(top, side, shoulderK(z));
  if (z > 0) f = smaxE(f, (z - noseZ(x) + noseIn(y)) * 0.93, mix(0.018, 0.13, step5(0.25, 0.95, x)));
  else f = smaxE(f, (tailZ(x) + tailIn(y) - z) * 0.97, mix(0.012, 0.11, step5(0.5, 1.0, x)));
  return smaxE(f, floorY(z) - y, 0.03);
}
// Raised lip that frames each wheel opening.
const lip = (r, R) => { const t = (r - R - 0.012) / 0.034; return exp(-t * t); };
export function skin(x, y, z) {
  let f = shell(x, y, z);
  if (z < -0.4 && y > 0.7) f = smin(f, humps(x, y, z), 0.034);
  if (x > 0.7) {
    const rf = hypot(z - CAR.zFront, y - CAR.wheelRadiusFront), rr = hypot(z - CAR.zRear, y - CAR.wheelRadiusRear), s = step5(0.72, 0.9, x);
    f -= s * (0.010 * lip(rf, CAR.archRadiusFront) + 0.011 * lip(rr, CAR.archRadiusRear));
  }
  return f;
}
