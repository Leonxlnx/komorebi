// Bakes car body variant "a" from its implicit design into src/assets/car/a/body.bin.
//   node tools/bake-car-a.mjs [--only name,name] [--draft]     (--draft: coarse and not simplified, for looking only)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { PARTS } from '../src/assets/car/a/design/parts.js';
import { engrave, extract, layers, merge, simplify, split, normals } from '../src/assets/car/a/design/mesher.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/assets/car/a/body.bin');
const CACHE = path.join(os.tmpdir(), 'car-a-bake'), cacheFile = n => path.join(CACHE, n + '.v8');

const settings = (part, draft) => ({ f: part.f, box: part.box, levels: Math.max(1, Math.round(Math.log2(0.064 / (part.minCell * (draft ? 2 : 1))))), maxCell: part.maxCell, tol: part.tol * (draft ? 3 : 1), detail: draft ? null : part.detail });

const detailOf = part => ({ tol: part.simplify ?? 4e-4, maxEdge: part.maxEdge ?? 0.06, limit: part.limit, slack: part.slack, shade: part.shade });

function finish(part, m, draft) {
  const t0 = performance.now(), raw = m.idx.length / 3;
  if (part.center) m = split(m, x => -x, part.f, true)[0];
  const slim = m => (draft ? m : simplify(m, part.f, detailOf(part)));
  m = slim(m);
  const out = []; let rest = m;
  for (const [material, zone] of part.zones) {
    if (!rest.idx.length) break;
    let mine = rest; if (zone) [mine, rest] = split(rest, zone, part.f); else rest = { pos: new Float64Array(), idx: new Uint32Array() };
    if (!material || !mine.idx.length) continue;
    const put = (material, m) => m.idx.length && out.push({ name: `${part.name}.${material}`, material, mirror: !!part.mirror, group: part.group, nor: normals(m, part.f), ...m });
    if (part.lines && material === 'paint') for (const [to, g] of Object.entries(engrave(mine, part.f, part.lines, material, { ...detailOf(part), limit: null }))) put(to, g);
    else put(material, zone ? slim(mine) : mine);
  }
  return { out, log: `${part.name.padEnd(12)} ${raw} -> ` + out.map(o => `${o.material}:${o.idx.length / 3}`).join(' ') + `  (${((performance.now() - t0) / 1000).toFixed(1)}s)` };
}

// Layout: uint32 header length, JSON header, then per mesh: positions uint16x3 in its box, normals int16x2 octahedral, indices uint16 or uint32.
function pack(meshes) {
  const head = [], chunks = []; let offset = 0;
  const push = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4; chunks.push(b, Buffer.alloc(pad)); const o = offset; offset += b.length + pad; return o; };
  for (const m of meshes) {
    const n = m.pos.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.pos[i]); hi[i % 3] = Math.max(hi[i % 3], m.pos[i]); }
    const P = new Uint16Array(n * 3), N = new Int16Array(n * 2), I = n < 65536 ? Uint16Array.from(m.idx) : Uint32Array.from(m.idx);
    for (let i = 0; i < n * 3; i++) P[i] = Math.round((m.pos[i] - lo[i % 3]) / Math.max(hi[i % 3] - lo[i % 3], 1e-9) * 65535);
    for (let i = 0; i < n; i++) { let [x, y, z] = [m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]]; const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= s; y /= s; z /= s; const u = z >= 0 ? x : (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), v = z >= 0 ? y : (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); N[i * 2] = Math.round(u * 32767); N[i * 2 + 1] = Math.round(v * 32767); }
    head.push({ name: m.name, material: m.material, mirror: m.mirror, group: m.group, n, t: m.idx.length, lo: lo.map(v => +v.toFixed(6)), hi: hi.map(v => +v.toFixed(6)), p: push(P), o: push(N), i: push(I), wide: n >= 65536 });
  }
  let json = JSON.stringify(head); while (Buffer.byteLength(json) % 4) json += ' ';
  const len = Buffer.alloc(4); len.writeUInt32LE(Buffer.byteLength(json));
  return Buffer.concat([len, Buffer.from(json), ...chunks]);
}

// One worker job: a slab of a part, or the finishing of a part.
function work({ name, draft, slab, slabs }) {
  const part = PARTS.find(p => p.name === name);
  if (part.mesh) return { out: Object.entries(part.mesh()).map(([material, m]) => ({ name: `${name}.${material}`, material, mirror: !!part.mirror, group: part.group, ...m })), log: `${name.padEnd(12)} swept` };
  if (slab) { const m = extract({ ...settings(part, draft), slab }); return part.slab && !draft ? simplify(m, part.f, { ...detailOf(part), lockBorder: true }) : m; } return finish(part, merge(slabs), draft);
}

// Bakes the named parts (all by default) and packs them together with the cached results of the others.
export async function bake({ only, draft = false, threads = 8 } = {}) {
  const t0 = performance.now(), names = PARTS.map(p => p.name), todo = names.filter(n => !only || only.includes(n) || !fs.existsSync(cacheFile(n)));
  fs.mkdirSync(CACHE, { recursive: true });
  const idle = [], waiting = [];
  const pool = Array.from({ length: threads }, () => new Worker(fileURLToPath(import.meta.url), { workerData: 'car-a' })); idle.push(...pool);
  const run = async job => {
    const w = idle.pop() || await new Promise(r => waiting.push(r));
    try { return await new Promise((ok, no) => { w.once('message', m => (m.error ? no(new Error(`${job.name}: ${m.error}`)) : ok(m))); w.postMessage(job); }); }
    finally { w.removeAllListeners('message'); const next = waiting.shift(); if (next) next(w); else idle.push(w); }
  };
  // Biggest part first, cut into slabs so that all threads have work.
  await Promise.all(todo.map(async name => {
    const part = PARTS.find(p => p.name === name), n = part.mesh ? 0 : layers(part), size = part.slab || n, jobs = [];
    for (let k = 0; k < n; k += size) jobs.push(run({ name, draft, slab: [k, Math.min(n, k + size)] }));
    const r = await run({ name, draft, slabs: await Promise.all(jobs) });
    fs.writeFileSync(cacheFile(name), v8.serialize(r.out)); console.log(r.log);
  }));
  for (const w of pool) w.terminate();
  const meshes = names.flatMap(n => v8.deserialize(fs.readFileSync(cacheFile(n)))), bin = pack(meshes), count = l => l.reduce((s, m) => s + m.idx.length / 3 * (m.mirror ? 2 : 1), 0);
  fs.writeFileSync(OUT, bin);
  console.log(`body ${count(meshes.filter(m => !m.group))} tris, wheels ${2 * count(meshes.filter(m => m.group))} tris, ${(bin.length / 1024).toFixed(0)} KB, ${((performance.now() - t0) / 1000).toFixed(1)}s`);
}

if (!isMainThread && workerData === 'car-a') parentPort.on('message', job => { let r; try { r = work(job); } catch (e) { r = { error: e.stack }; } parentPort.postMessage(r); });
else if (process.argv[1] && process.argv[1].endsWith('bake-car-a.mjs')) {
  const i = process.argv.indexOf('--only');
  await bake({ only: i > 0 ? process.argv[i + 1].split(',') : null, draft: process.argv.includes('--draft') });
}
