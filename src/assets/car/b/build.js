// Bodywork: hand-designed subdivision cage, trimmed and detailed like a real body in white. The design lives in design/ and is
// baked into body.bin by "node tools/bake-car-b.mjs", so that the game only has to unpack triangles.
import bin from './body.bin';
import { decode } from './pack.js';
import { finish } from './finish.js';
import { buildWheels } from '../fittings/build.js';

export const buildBody = () => finish(decode(bin));
export const buildCar = () => ({ parts: buildBody(), wheels: buildWheels() });
