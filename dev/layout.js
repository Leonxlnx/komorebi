// Debug map of the world layout. Shots: map, plain, profiles and close-ups, see VIEWS.
import { createLayout } from '../src/world/layout.js';
import { fingerprint, prepare, runChecks } from './layout-checks.js';

window.createLayout = createLayout;
const L = window.L = createLayout(+(new URLSearchParams(location.search).get('seed') ?? 7));
console.log('timings', JSON.stringify(L.timings));
const c = document.createElement('canvas'), g = c.getContext('2d');
c.style.display = 'block'; document.body.append(c);
const COLORS = { waldrunde: '#ffd166', schreinpfad: '#ff6b57', bergkamm: '#7cc4ff' };
const VIEWS = {
  map: [0, 0, 1024], hero: [0, 0, 130], heroWide: [0, 20, 260], hairpinEast: [330, -290, 260], ridge: [90, -370, 260], jump: [-190, -380, 200], hairpinWest: [-280, -250, 240],
  shrine: [305, 100, 170], bamboo: [280, 300, 190], creek: [-250, 70, 260], bridge: [-330, 3, 80], ford: [-112, 350, 130], meadow: [-360, 170, 190], south: [4, 340, 150], west: [-280, -50, 150], east: [280, -90, 150], start: [4, 110, 150],
};
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;

/** Ground colour from the masks, lit by a low sun from the north-west. */
function ground(cx, cz, span, S, dim = 1) {
  const im = g.createImageData(S, S), p = im.data, k = span / S, { roadmap: R, groundmap: G, extra: E, size, cell } = L.masks, n = { x: 0, y: 0, z: 0 };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = cx - span / 2 + (i + 0.5) * k, z = cz - span / 2 + (j + 0.5) * k, q = (j * S + i) * 4;
    p[q + 3] = 255;
    if (Math.max(Math.abs(x), Math.abs(z)) >= 511.5) { p[q] = p[q + 1] = p[q + 2] = 18; continue; }
    const m = (Math.floor((z + 512) / cell) * size + Math.floor((x + 512) / cell)) * 4, e = (Math.floor(z + 512) * 1024 + Math.floor(x + 512)) * 4;
    const li = G[m] / 255, mo = G[m + 1] / 255, ro = G[m + 2] / 255, we = G[m + 3] / 255, h = L.heightAt(x, z);
    let r = 92, gg = 78, b = 60;
    r = mix(r, 150, li * 0.75); gg = mix(gg, 104, li * 0.75); b = mix(b, 66, li * 0.75);
    r = mix(r, 88, mo * 0.8); gg = mix(gg, 116, mo * 0.8); b = mix(b, 52, mo * 0.8);
    r = mix(r, 128, ro * 0.8); gg = mix(gg, 126, ro * 0.8); b = mix(b, 118, ro * 0.8);
    const wd = 1 - we * 0.32; r *= wd; gg *= wd; b *= wd;
    const core = R[m] / 255, rim = R[m + 1] / 255, rut = R[m + 2] / 255, asph = E[e] / 255;
    r = mix(r, 178, core * 0.8); gg = mix(gg, 158, core * 0.8); b = mix(b, 124, core * 0.8);
    r = mix(r, 118, core * asph); gg = mix(gg, 120, core * asph); b = mix(b, 122, core * asph);
    r = mix(r, 150, rim * 0.35); gg = mix(gg, 140, rim * 0.35); b = mix(b, 118, rim * 0.35);
    r *= 1 - rut * 0.28; gg *= 1 - rut * 0.28; b *= 1 - rut * 0.28;
    if (E[e + 2] > 40) { const t = E[e + 2] / 255; r = mix(r, 58, t); gg = mix(gg, 104, t); b = mix(b, 120, t); }
    L.normalAt(x, z, n);
    const light = clamp(0.5 + 1.05 * (-n.x * 0.55 - n.z * 0.6 + (n.y - 0.82) * 1.4), 0.12, 1.7), high = 0.88 + h / 72 * 0.3;
    const contour = span > 400 && Math.abs(((h / 10) % 1 + 1) % 1 - 0.5) > 0.488 ? 0.85 : 1, s = light * high * contour * dim;
    p[q] = r * s; p[q + 1] = gg * s; p[q + 2] = b * s;
  }
  g.putImageData(im, 0, 0);
}

function draw(cx, cz, span, { plants = true, routes = true, labels = true, S = 1536 } = {}) {
  c.width = c.height = S;
  ground(cx, cz, span, S);
  const k = S / span, X = x => (x - cx + span / 2) * k, Z = z => (z - cz + span / 2) * k, near = span < 400, inView = (x, z, r = 8) => Math.abs(x - cx) < span / 2 + r && Math.abs(z - cz) < span / 2 + r;
  const dots = (list, colour, size, alpha = 1) => { g.fillStyle = colour; g.globalAlpha = alpha; for (let i = 0; i < list.count; i++) if (inView(list.x[i], list.z[i])) { g.beginPath(); g.arc(X(list.x[i]), Z(list.z[i]), Math.max(0.5, size * list.scale[i] * k), 0, 7); g.fill(); } g.globalAlpha = 1; };
  if (plants) {
    if (near) {
      dots(L.grass, '#a9b84a', 0.18); dots(L.ferns, '#5f8f3c', 0.42, 0.85); dots(L.rocks, '#a7a49a', 0.55);
      for (let i = 0; i < L.shrubs.count; i++) if (inView(L.shrubs.x[i], L.shrubs.z[i])) { g.fillStyle = ['#3c6b33', '#1f3d25', '#7a8c3a', '#6d9a4a'][L.shrubs.kind[i]]; g.beginPath(); g.arc(X(L.shrubs.x[i]), Z(L.shrubs.z[i]), [0.75, 1.25, 0.6, 0.6][L.shrubs.kind[i]] * L.shrubs.scale[i] * k, 0, 7); g.fill(); }
      const stick = (l, len, w, col) => { g.strokeStyle = col; g.lineWidth = Math.max(1, w * k); for (let i = 0; i < l.count; i++) if (inView(l.x[i], l.z[i])) { const a = len(i) / 2, dx = Math.sin(l.rot[i]) * a, dz = Math.cos(l.rot[i]) * a; g.beginPath(); g.moveTo(X(l.x[i] - dx), Z(l.z[i] - dz)); g.lineTo(X(l.x[i] + dx), Z(l.z[i] + dz)); g.stroke(); } };
      stick(L.branches, i => L.branches.scale[i] * 1.2, 0.05, '#6e5a44'); stick(L.logs, i => L.logs.length[i], 0.4, '#8a6b4c'); dots(L.stumps, '#c49a6a', 0.3);
    }
    const T = L.trees, tone = ['#1f4a35', '#c9a13a', '#4f7d33', '#7c9b3f', '#a8c96a', '#b9d169'], order = [5, 4, 1, 2, 3, 0];
    for (const sp of order) {
      const s = T.specs[T.names[sp]];
      for (let i = 0; i < T.count; i++) {
        if (T.species[i] !== sp || !inView(T.x[i], T.z[i])) continue;
        const shift = Math.sin(T.lean[i]) * s.height * T.scale[i] * 0.72, x = X(T.x[i] + Math.sin(T.leanDir[i]) * shift), z = Z(T.z[i] + Math.cos(T.leanDir[i]) * shift), r = s.crown * T.scale[i] * k * (near ? 1 : 0.72);
        g.globalAlpha = near ? 0.3 : 0.85; g.fillStyle = '#0a1410'; g.beginPath(); g.arc(x + r * 0.25, z + r * 0.3, r, 0, 7); if (!near) g.fill();
        g.fillStyle = tone[sp]; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill();
        g.globalAlpha = 1;
        if (near) { g.fillStyle = '#160f0a'; g.beginPath(); g.arc(X(T.x[i]), Z(T.z[i]), Math.max(1.4, s.trunk * T.scale[i] * k), 0, 7); g.fill(); }
      }
    }
  }
  if (routes) L.routes.forEach((r, q) => {
    g.strokeStyle = COLORS[r.id]; g.lineWidth = near ? 1.5 : 3.2; g.globalAlpha = 0.95; g.beginPath();
    for (let i = 0; i <= r.line.n; i++) { const j = i % r.line.n, o = (q - 1) * (near ? 0.5 : 2.6); g.lineTo(X(r.line.x[j] + r.line.tz[j] * o), Z(r.line.z[j] - r.line.tx[j] * o)); }
    g.stroke(); g.globalAlpha = 1;
    for (const p of r.checkpoints) { const w = p.width / 2, a = Math.cos(p.heading), b = -Math.sin(p.heading); g.lineWidth = 2; g.beginPath(); g.moveTo(X(p.x - a * w), Z(p.z - b * w)); g.lineTo(X(p.x + a * w), Z(p.z + b * w)); g.stroke(); }
  });
  const box = (p, w, d, col) => { g.save(); g.translate(X(p.x), Z(p.z)); g.rotate(-p.rot); g.fillStyle = col; g.fillRect(-w / 2 * k, -d / 2 * k, w * k, d * k); g.restore(); };
  for (const p of L.props) {
    if (!inView(p.x, p.z)) continue;
    const min = near ? 0 : 5 / k;
    if (p.type === 'torii') box(p, p.w + 1, Math.max(0.5, near ? 0 : 1.6), '#e2452d');
    else if (p.type === 'fence') box(p, Math.max(0.2, 1.6 / k), p.length, '#caa777');
    else if (p.type === 'guardrail') box(p, Math.max(0.2, 1.8 / k), p.length, '#e8eef2');
    else if (p.type === 'bridge') box(p, Math.max(p.w, min), p.length, '#a8763f');
    else if (p.type === 'stairs') { box({ ...p, x: p.x + Math.sin(p.rot) * p.length / 2, z: p.z + Math.cos(p.rot) * p.length / 2 }, p.w, p.length, '#b8b6ae'); }
    else if (p.type === 'shrine' || p.type === 'teahouse') { box(p, Math.max(p.w, min) + 1.6, Math.max(p.d, min) + 1.6, '#43352c'); box(p, Math.max(p.w, min), Math.max(p.d, min), p.type === 'shrine' ? '#b8402c' : '#b89468'); }
    else if (near) { g.fillStyle = { signShelter: '#ffcf70', signpost: '#ffcf70', lantern: '#cfd3cf', jizo: '#dfe3dc', milestone: '#ffffff', bench: '#d9a066', mailbox: '#ff3b2f' }[p.type] || '#f0f'; g.strokeStyle = '#1a1410'; g.lineWidth = 1; g.beginPath(); g.arc(X(p.x), Z(p.z), Math.max(3.5, 0.4 * k), 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X(p.x), Z(p.z)); g.lineTo(X(p.x + Math.sin(p.rot) * 1.4), Z(p.z + Math.cos(p.rot) * 1.4)); g.stroke(); }
  }
  for (const l of L.lanterns) if (inView(l.x, l.z)) { g.fillStyle = '#fff3c4'; g.strokeStyle = '#d0641e'; g.lineWidth = 3; g.beginPath(); g.arc(X(l.x), Z(l.z), 6, 0, 7); g.fill(); g.stroke(); }
  const s0 = L.routes[0].start; if (inView(s0.x, s0.z)) { g.fillStyle = '#fff'; g.save(); g.translate(X(s0.x), Z(s0.z)); g.rotate(-s0.heading); g.beginPath(); g.moveTo(0, 9); g.lineTo(-6, -6); g.lineTo(6, -6); g.fill(); g.restore(); }
  if (labels && !near) {
    const tag = (text, x, z, size = 19) => { g.font = `600 ${size}px "Segoe UI", sans-serif`; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = 'rgba(12,16,14,.82)'; g.lineJoin = 'round'; g.strokeText(text, X(x), Z(z)); g.fillStyle = '#fbf6ea'; g.fillText(text, X(x), Z(z)); };
    tag('Schildgabel', 0, 26); tag('Holzbrücke', -368, -8, 17); tag('Furt', -112, 392, 17); tag('Lichtung', -340, 140); tag('Teehaus', -330, 232, 16); tag('Schreinhügel', 291, 58); tag('Tore', 325, 128, 16); tag('Bambushain', 268, 338); tag('Aussicht', 88, -338); tag('Sprungkuppe', -150, -400, 17); tag('Alter Asphalt', 196, -412, 16); tag('Zedernwald', 66, 180); tag('Ahornwald', -90, 70); tag('Bachtal', -176, 130, 17);
    L.lanterns.forEach((l, i) => tag(String(i + 1), l.x + 11, l.z - 5, 14));
    g.textAlign = 'left'; let y = S - 86; for (const r of L.routes) { g.fillStyle = 'rgba(12,16,14,.7)'; g.fillRect(16, y - 19, 268, 25); g.fillStyle = COLORS[r.id]; g.fillRect(24, y - 12, 26, 6); g.fillStyle = '#fbf6ea'; g.font = '600 16px "Segoe UI"'; g.fillText(`${r.name}  ${Math.round(r.lengthM)} m`, 60, y); y += 26; }
  }
}

/** Height, curvature and estimated speed of every route. */
function profiles() {
  c.width = 1536; c.height = 1180; g.fillStyle = '#14181a'; g.fillRect(0, 0, c.width, c.height);
  L.routes.forEach((r, q) => {
    const x0 = 70, w = 1430, y0 = 50 + q * 380, l = r.line, X = i => x0 + w * i / l.n;
    const plot = (get, lo, hi, top, h, col, unit) => {
      g.strokeStyle = '#2c3436'; g.fillStyle = '#93a19d'; g.font = '12px "Segoe UI"'; g.lineWidth = 1; g.textAlign = 'right';
      for (let t = 0; t <= 4; t++) { const y = top + h - h * t / 4; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); g.fillText(`${Math.round(lo + (hi - lo) * t / 4)}${unit}`, x0 - 6, y + 4); }
      g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < l.n; i++) g.lineTo(X(i), top + h - h * clamp((get(i) - lo) / (hi - lo))); g.stroke();
    };
    g.textAlign = 'left'; g.fillStyle = COLORS[r.id]; g.font = '600 18px "Segoe UI"'; g.fillText(`${r.name}, ${Math.round(r.lengthM)} m, Bestzeit etwa ${r.lapSeconds.toFixed(1)} s, ${r.checkpoints.length} Tore`, x0, y0 - 12);
    plot(i => l.y[i], 0, 80, y0, 110, '#9ccf8a', ' m'); plot(i => l.curvature[i] * 1000, -64, 64, y0 + 122, 90, '#e0b45c', ''); plot(i => l.speed[i] * 3.6, 0, 180, y0 + 224, 110, COLORS[r.id], '');
    g.strokeStyle = 'rgba(255,255,255,.25)'; for (const p of r.checkpoints) { g.beginPath(); g.moveTo(X(p.index), y0); g.lineTo(X(p.index), y0 + 334); g.stroke(); }
  });
}

/** Raw mask channels side by side: roadmap RGB and groundmap RGB. */
function raw(cx, cz, span) {
  c.width = 1536; c.height = 768;
  const im = g.createImageData(1536, 768), M = L.masks;
  for (let j = 0; j < 768; j++) for (let i = 0; i < 1536; i++) {
    const x = cx + ((i % 768) / 768 - 0.5) * span, z = cz + (j / 768 - 0.5) * span, m = (Math.floor((z + 512) / M.cell) * M.size + Math.floor((x + 512) / M.cell)) * 4, q = (j * 1536 + i) * 4, a = i < 768 ? M.roadmap : M.groundmap;
    im.data[q] = a[m]; im.data[q + 1] = a[m + 1]; im.data[q + 2] = a[m + 2]; im.data[q + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}

window.__shot = async name => {
  if (name.startsWith('raw-')) { raw(...VIEWS[name.slice(4)]); return; }
  if (name === 'profiles') profiles();
  else if (name === 'plain') draw(0, 0, 1024, { plants: false });
  else if (name.endsWith('_')) draw(...VIEWS[name.slice(0, -1)], { plants: false });
  else draw(...VIEWS[name], { routes: VIEWS[name][2] > 400 });
};
const first = new URLSearchParams(location.search).get('view') ?? 'map';
if (first !== 'none') await window.__shot(first);
window.runTests = () => {
  const r = runChecks(prepare(L));
  r.push({ name: 'same seed gives the same world', ok: fingerprint(L) === fingerprint(createLayout(7)), value: fingerprint(L) });
  return r.map(q => `${q.ok ? 'ok  ' : 'FAIL'} ${q.name}: ${q.value}`);
};
if (new URLSearchParams(location.search).get('test')) for (const line of window.runTests()) console.log(line);
window.__ready = true;
