// Headless stills with the real GPU.
//   node tools/shot.mjs --page dev/car.html --shots front,rear --out stills/x --w 1536 --h 1125 [--q "a=1&b=2"] [--eval "js"] [--timeout 90]
// Page contract: window.__ready = true when loaded. Optional: await window.__shot(name) puts camera + state in place and renders until converged.
// Without --shots one picture "page.png" is taken. --eval runs after ready, its JSON result is printed.
import fs from 'node:fs';
import path from 'node:path';
import { getBrowser } from './chrome.mjs';
import { startServer, ROOT } from './server.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const page0 = arg('page', 'index.html'), shots = arg('shots', '').split(',').filter(Boolean), out = path.resolve(ROOT, arg('out', '.cache/stills'));
const W = +arg('w', 1536), H = +arg('h', 1125), timeout = +arg('timeout', 90) * 1000, ext = arg('ext', 'png');
fs.mkdirSync(out, { recursive: true });
const { server, port } = await startServer(0);
const { browser, shared } = await getBrowser();
const ctx = await browser.createBrowserContext();
let code = 0;
try {
  const page = await ctx.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  const seen = new Map();
  page.on('console', m => { const t = `[${m.type()}] ${m.text()}`; const n = seen.get(t) || 0; seen.set(t, n + 1); if (n < 2 && (m.type() !== 'debug')) console.log(t.slice(0, 1800)); });
  page.on('pageerror', e => { console.log('[pageerror]', e.stack || e.message || String(e)); });
  const q = arg('q', '');
  await page.goto(`http://127.0.0.1:${port}/${page0}${q ? '?' + q : ''}`, { waitUntil: 'load', timeout: Math.max(120000, timeout) });
  const t0 = Date.now();
  await page.waitForFunction('window.__ready===true || window.__error', { timeout, polling: 100 });
  const err = await page.evaluate('window.__error && String(window.__error)');
  if (err) { console.log('PAGE ERROR', err); code = 1; }
  else {
    console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    const ev = arg('eval');
    if (ev) console.log('eval:', JSON.stringify(await page.evaluate(`(async()=>{${ev.includes('return') ? ev : 'return (' + ev + ')'}})()`), null, 1));
    for (const s of shots.length ? shots : [null]) {
      if (s) await page.evaluate(n => window.__shot(n), s);
      const f = path.join(out, `${s || 'page'}.${ext}`);
      await page.screenshot({ path: f, ...(ext === 'jpg' ? { type: 'jpeg', quality: 92 } : {}) });
      console.log('saved', path.relative(ROOT, f));
    }
  }
} catch (e) { console.log('SHOT FAILED', e.message); code = 1; }
await ctx.close().catch(() => {}); if (shared) browser.disconnect(); else await browser.close(); server.close(); process.exit(code);
