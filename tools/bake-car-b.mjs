// Runs the design code of car body b and writes the packed triangles: node tools/bake-car-b.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { ESBUILD, ROOT } from './server.mjs';

const dir = path.join(ROOT, 'src/assets/car/b');
const r = await esbuild.build({ ...ESBUILD, stdin: { contents: `export { designBody } from './design/index.js'; export { encode } from './pack.js';`, resolveDir: dir } });
const { designBody, encode } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64'));
const t0 = process.cpuUsage().user, parts = designBody(), bin = encode(parts);
if (parts.some(p => p.pos.some(x => !(Math.abs(x) < 2.52)) || p.nor.some(x => !(Math.abs(x) <= 1.001)))) throw new Error('bad vertex data');
fs.writeFileSync(path.join(dir, 'body.bin'), bin);
console.log(`body.bin ${(bin.length / 1e6).toFixed(2)} MB, ${parts.reduce((s, p) => s + p.idx.length / 3 * (p.mirror ? 2 : 1), 0)} triangles, ${((process.cpuUsage().user - t0) / 1e6).toFixed(1)} s`);
