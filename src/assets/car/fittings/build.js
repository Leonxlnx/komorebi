// Everything of the car that is not bodywork: wheels, interior, steering wheel, driver.
// A part may carry `tint`, a colour that replaces the one of its material (grey wool on the driver).
import { CAR } from '../spec.js';
import { buildWheel } from './wheel.js';
import { buildSeats } from './seat.js';
import { buildCockpit } from './cockpit.js';
import { buildSteeringWheel, STEERING } from './steering.js';
import { buildDriver } from './driver.js';
import { createDriverRig } from './rig.js';
export { buildDriver, createDriverRig, buildWheel, buildSteeringWheel, STEERING };

// The wheels are drawn a centimetre further out than the physics rolls them, flush with the arches.
export function buildWheels() {
  const out = [];
  for (const axle of ['front', 'rear']) for (const side of [1, -1]) {
    const F = axle === 'front', w = buildWheel(side, axle);
    out.push({ name: (F ? 'F' : 'R') + (side > 0 ? 'L' : 'R'), side, axle, position: [side * ((F ? CAR.trackFront : CAR.trackRear) / 2 + (F ? 0.008 : 0.014)), F ? CAR.wheelRadiusFront : CAR.wheelRadiusRear, F ? CAR.zFront : CAR.zRear], parts: [...w.spin, ...w.fixed], ...w });
  }
  return out;
}
export const buildInterior = () => [...buildCockpit(), ...buildSeats()];
const placed = (p, [x, y, z]) => ({ ...p, geometry: p.geometry.clone().translate(x, y, z) });
export function buildCar() {
  const steering = buildSteeringWheel();
  return { parts: [...buildInterior(), ...buildDriver(), ...steering.parts.map(p => placed(p, steering.pivot))], wheels: buildWheels(), steering };
}
