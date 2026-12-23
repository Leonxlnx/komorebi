// The complete left half of the body as smooth surfaces turned into triangles. Runs offline in tools/bake-car-b.mjs. See cage.js for the shape itself.
import { Builder } from './surface.js';
import { buildBody } from './body.js';
import { buildNose } from './nose.js';
import { buildTail } from './tail.js';
import { buildTrim } from './trim.js';

export function designBody() {
  const b = new Builder(), lines = buildBody(b);
  buildNose(b, lines); buildTail(b, lines); buildTrim(b, lines);
  return [...b.parts.values()];
}
