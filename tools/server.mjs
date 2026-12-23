// Tiny dev server. Every .js below /src or /dev is bundled on the fly with esbuild, so pages always see the current source.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.wav': 'audio/wav', '.woff2': 'font/woff2' };

export const ESBUILD = {
  bundle: true, format: 'esm', target: 'es2022', write: false, logLevel: 'silent',
  absWorkingDir: ROOT, nodePaths: [path.join(ROOT, 'node_modules')],
  loader: { '.glsl': 'text', '.css': 'text', '.bin': 'binary', '.svg': 'text' },
};

const STAGE = process.env.STAGE ? path.resolve(ROOT, process.env.STAGE) : null; // serve src and dev from a stable copy, see stage.mjs
export function startServer(port = 0) {
  const server = http.createServer(async (req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const base = STAGE && /^\/(src|dev)\//.test(url) ? STAGE : ROOT, file = path.join(base, url === '/' ? 'index.html' : url);
    if (url === '/world.bin') { const f = path.join(ROOT, '.cache/world.bin'); if (!fs.existsSync(f)) { res.writeHead(404).end(); return; } res.writeHead(200, { 'content-type': MIME['.bin'] }).end(await fs.promises.readFile(f)); return; }
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      if (file.endsWith('.js') && (url.startsWith('/src/') || url.startsWith('/dev/'))) {
        try {
          const r = await esbuild.build({ ...ESBUILD, entryPoints: [file], sourcemap: 'inline' });
          res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' }).end(r.outputFiles[0].text);
        } catch (e) {
          const msg = (e.errors || []).map(x => `${x.location?.file}:${x.location?.line} ${x.text}`).join('\n') || String(e);
          res.writeHead(200, { 'content-type': MIME['.js'] }).end(`console.error(${JSON.stringify('BUILD ERROR\n' + msg)}); window.__error=${JSON.stringify(msg)};`);
        }
        return;
      }
      const data = await fs.promises.readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
    } catch { res.writeHead(404).end('not found'); }
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, port: server.address().port })));
}
