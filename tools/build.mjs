// Bundles everything into one HTML file that runs by double click (no server, no network): code, styles and the baked landscape.
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { ROOT, ESBUILD } from './server.mjs';
import { bake, fresh } from './bakeworld.mjs';
const CHECK = process.argv.includes('--check'); // only proves that everything bundles, writes nothing
if (!CHECK && !fresh()) await bake();
const SRC = process.argv.includes('--stage') ? path.join(ROOT, '.cache/stage') : ROOT; // --stage: the tested copy of the sources, see stage.mjs
const r = await esbuild.build({ ...ESBUILD, entryPoints: [path.join(SRC, 'src/main.js')], format: 'iife', minify: true, legalComments: 'none' });
if (CHECK) { console.log('bundles, nothing written'); process.exit(0); }
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'), world = fs.readFileSync(path.join(ROOT, '.cache/world.small')).toString('base64');
const mark = '<script type="module" src="/src/main.js"></script>', page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'); if (!page.includes(mark)) throw new Error('script tag not found in index.html');
const html = page.replace(mark, () => `<script type="text/plain" id="world-data">${world}</script>\n<script>${js}</script>`);
const out = path.join(ROOT, 'KOMOREBI.html'); fs.writeFileSync(out, html); console.log(out, `${(html.length / 1e6).toFixed(2)} MB (code ${(js.length / 1e6).toFixed(2)}, landscape ${(world.length / 1e6).toFixed(2)})`);
