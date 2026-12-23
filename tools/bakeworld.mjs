// Grows the landscape once. World data for the dev server: .cache/world.bin (complete). For the build: compact() (heights and plants only).
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, '.cache/world.bin'), KEY = path.join(ROOT, '.cache/world.key');
export function sourceKey() { const h = crypto.createHash('sha1'); for (const f of ['src/world/layout.js', 'src/world/baked.js', 'src/core/rng.js', ...fs.readdirSync(path.join(ROOT, 'src/world/layout')).map(f => 'src/world/layout/' + f)].sort()) if (f.endsWith('.js')) h.update(f).update(fs.readFileSync(path.join(ROOT, f))); return h.digest('hex'); }
export const fresh = () => fs.existsSync(OUT) && fs.existsSync(KEY) && fs.readFileSync(KEY, 'utf8') === sourceKey();
export async function bake() {
  const key = sourceKey(), { createLayout } = await import(pathToFileURL(path.join(ROOT, 'src/world/layout.js')).href), { pack, squeezeHeights } = await import(pathToFileURL(path.join(ROOT, 'src/world/baked.js')).href);
  const L = createLayout(7), p = L.parts; fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const full = pack({ terrain: p.terrain, zones: p.zones.weights, masks: p.masks, plants: p.plants }); fs.writeFileSync(OUT, full);
  const { height, ...rest } = p.terrain; const small = zlib.deflateRawSync(pack({ terrain: { area: rest.area, squeezed: squeezeHeights(height, L.heightSize) }, zones: p.zones.weights.map(a => a), plants: p.plants }), { level: 9 }); fs.writeFileSync(path.join(ROOT, '.cache/world.small'), small);
  fs.writeFileSync(KEY, key); console.log('world baked', JSON.stringify(L.timings), 'full', (full.length / 1e6).toFixed(1), 'MB, shipped', (small.length / 1e6).toFixed(2), 'MB');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { if (process.argv.includes('--force') || !fresh()) await bake(); else console.log('world is up to date'); }
