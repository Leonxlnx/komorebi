// Car body, variant c. The surfaces are designed in skin.js and body.js and baked into body.bin (node tools/bake-car-c.mjs).
import BODY from './body.bin';
import { decode, toParts } from './pack.js';
import { wheels } from './wheels.js';

export function buildCar() { return { parts: toParts(decode(BODY), 'body'), wheels: wheels() }; }
