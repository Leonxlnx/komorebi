// Same car built from the design code without the baked file. For design work only.
import { designBody } from './body.js';
import { wheels } from './wheels.js';

export function buildCar() { return { parts: designBody().parts('body'), wheels: wheels() }; }
