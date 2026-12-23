// The finished car: body from b/ (baked surfaces), wheels, cabin and driver from fittings/.
import { buildBody } from './b/build.js';
import { buildWheels, buildInterior, buildDriver, buildSteeringWheel } from './fittings/build.js';

/** For the game: groups that move on their own stay separate. */
export function buildCarSet() {
  return { body: buildBody(), interior: buildInterior(), driver: buildDriver(), steeringWheel: buildSteeringWheel(), wheels: buildWheels() };
}
/** For the viewer: everything in its rest position. */
export function buildCar() {
  const s = buildCarSet(), [x, y, z] = s.steeringWheel.pivot;
  const steering = s.steeringWheel.parts.map(p => ({ ...p, geometry: p.geometry.clone().translate(x, y, z) }));
  return { parts: [...s.body, ...s.interior, ...s.driver, ...steering], wheels: s.wheels.map(w => ({ position: w.position, parts: [...w.spin, ...w.fixed] })) };
}
