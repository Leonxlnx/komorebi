// Runs the design code of car body c and writes the packed triangles: node tools/bake-car-c.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { ESBUILD, ROOT } from './server.mjs';

const dir = path.join(ROOT, 'src/assets/car/c');
const r = await esbuild.build({ ...ESBUILD, stdin: { contents: `export { designBody } from './body.js'; export { encode } from './pack.js';`, resolveDir: dir } });
const { designBody, encode } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64'));
const groups = [...designBody().m.values()], bin = encode(groups);
fs.writeFileSync(path.join(dir, 'body.bin'), bin);
console.log(`body.bin ${(bin.length / 1e6).toFixed(2)} MB, ${groups.reduce((s, g) => s + g.idx.length / 3 * (g.mirror ? 2 : 1), 0)} triangles`);
