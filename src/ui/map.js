// Road data for the minimap and the route drawings. Seen from above with +Z at the top, so +X (left of a car that faces +Z) is on the left.
import { h } from './dom.js';

/** Accepts lists of [x,z], [x,y,z], {x,z}, {x,y,z}, flat arrays (stride 2 or 3) and lines { x: [], y: [], z: [] }. Returns flat map points and heights. */
export function flatten(src, stride) {
  const pts = [], hs = [];
  if (src?.x?.length) { for (let i = 0; i < src.x.length; i++) { pts.push(-src.x[i], -src.z[i]); if (src.y) hs.push(src.y[i]); } return { pts, hs }; }
  if (!src || !src.length) return { pts, hs };
  if (typeof src[0] === 'number') {
    const st = stride || (src.length % 3 === 0 && src.length % 2 ? 3 : 2);
    for (let i = 0; i + st <= src.length; i += st) { pts.push(-src[i], -src[i + st - 1]); if (st === 3) hs.push(src[i + 1]); }
  } else for (const p of src) {
    const arr = Array.isArray(p) || ArrayBuffer.isView(p), n = arr ? p.length : 0;
    pts.push(-(arr ? p[0] : p.x), -(arr ? p[n - 1] : p.z));
    const y = arr ? (n === 3 ? p[1] : undefined) : p.y;
    if (y !== undefined) hs.push(y);
  }
  return { pts, hs: hs.length * 2 === pts.length ? hs : [] };
}

export function normalizeMap({ roads = [], routes = [], size = 1200, lanterns = [] }) {
  const R = roads.map(r => ({ ...flatten(r.points || r.pts || r, r.stride), width: r.width || 5, closed: !!r.closed, minor: r.kind === 'path' || r.kind === 'trail' || r.minor }));
  const T = routes.map(r => {
    const f = flatten(r.points || r.pts, r.stride);
    if (r.closed && f.pts.length > 4) { f.pts.push(f.pts[0], f.pts[1]); if (f.hs.length) f.hs.push(f.hs[0]); }
    const dist = [0];
    for (let i = 2; i < f.pts.length; i += 2) dist.push(dist[dist.length - 1] + Math.hypot(f.pts[i] - f.pts[i - 2], f.pts[i + 1] - f.pts[i - 1]));
    const length = r.length || r.lengthM || dist[dist.length - 1];
    // Checkpoints: metres along the route, or positions.
    const marks = (r.checkpoints || []).map(c => typeof c === 'number' ? along(f.pts, dist, c) : nearest(f.pts, dist, -(c.x ?? c[0]), -(c.z ?? c[c.length - 1])));
    let climb = 0;
    for (let i = 1; i < f.hs.length; i++) climb += Math.max(0, f.hs[i] - f.hs[i - 1]);
    return { ...r, ...f, dist, length, marks, climb: r.climb ?? climb };
  });
  return { roads: R, routes: T, size, lanterns: lanterns.map(l => ({ id: l.id, x: -(l.x ?? l[0]), y: -(l.z ?? l[l.length - 1]), found: !!l.found, hint: l.hint })) };
}

function along(pts, dist, s) {
  let i = 1;
  while (i < dist.length - 1 && dist[i] < s) i++;
  const t = Math.min(1, Math.max(0, (s - dist[i - 1]) / (dist[i] - dist[i - 1] || 1))), a = i * 2 - 2;
  const dx = pts[a + 2] - pts[a], dy = pts[a + 3] - pts[a + 1], l = Math.hypot(dx, dy) || 1;
  return { x: pts[a] + dx * t, y: pts[a + 1] + dy * t, tx: dx / l, ty: dy / l, s };
}
function nearest(pts, dist, x, y) {
  let b = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i += 2) { const d = (pts[i] - x) ** 2 + (pts[i + 1] - y) ** 2; if (d < bd) { bd = d; b = i; } }
  return along(pts, dist, dist[b / 2]);
}

// Smooth SVG path through the points (quadratics through the midpoints).
function smooth(p, X, Y) {
  if (p.length < 4) return '';
  let d = `M${X(p[0])} ${Y(p[1])}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${X(p[i])} ${Y(p[i + 1])} ${X((p[i] + p[i + 2]) / 2)} ${Y((p[i + 1] + p[i + 3]) / 2)}`;
  return d + `L${X(p[p.length - 2])} ${Y(p[p.length - 1])}`;
}

/** Drawing of one route on top of the road net, fitted into w x h units. small = only the line. */
export function routeDrawing(map, route, { w = 100, h: H = 70, pad = 6, small = false } = {}) {
  const p = route.pts;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const k = Math.min((w - pad * 2) / (x1 - x0 || 1), (H - pad * 2) / (y1 - y0 || 1));
  const ox = w / 2 - (x0 + x1) / 2 * k, oy = H / 2 - (y0 + y1) / 2 * k, X = v => +(v * k + ox).toFixed(1), Y = v => +(v * k + oy).toFixed(1);
  let body = '';
  if (!small) for (const r of map.roads) body += `<path class="r-road${r.minor ? ' is-minor' : ''}" d="${smooth(r.pts, X, Y)}"/>`;
  body += `<path class="r-line" pathLength="1" d="${smooth(p, X, Y)}"/>`;
  if (!small && p.length > 4) {
    const tick = (m, l, cls) => `<path class="${cls}" d="M${X(m.x) - m.ty * l} ${Y(m.y) + m.tx * l}L${X(m.x) + m.ty * l} ${Y(m.y) - m.tx * l}"/>`;
    for (const m of route.marks) body += tick(m, 7, 'r-mark');
    const s = along(p, route.dist, 0), a = along(p, route.dist, 24 / k); // start line, and an arrow that shows the direction
    const ax = X(a.x), ay = Y(a.y), bx = -a.tx * 8, by = -a.ty * 8;
    body += tick(s, 12, 'r-start') + `<path class="r-way" d="M${ax + bx - a.ty * 7} ${ay + by + a.tx * 7}L${ax} ${ay}L${ax + bx + a.ty * 7} ${ay + by - a.tx * 7}"/>`;
  }
  return `<svg class="route${small ? ' is-small' : ''}" viewBox="0 0 ${w} ${H}" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Heights along the route with the checkpoints of the map. Empty string when the route has no heights. */
export function profile(route, w = 400, H = 44) {
  const { hs, dist } = route;
  if (hs.length < 2) return '';
  const lo = Math.min(...hs), hi = Math.max(...hs), L = dist[dist.length - 1], span = Math.max(hi - lo, 12);
  const X = s => (s / L * w).toFixed(1), Y = v => +(H - 10 - (v - lo) / span * (H - 13)).toFixed(1);
  let d = '', marks = '';
  for (let i = 0; i < hs.length; i++) d += (i ? 'L' : 'M') + X(dist[i]) + ' ' + Y(hs[i]);
  for (const m of route.marks) { if (m.s < 5 || m.s > L - 5) continue; let i = 1; while (i < dist.length - 1 && dist[i] < m.s) i++; marks += `M${X(m.s)} ${Y(hs[i])}V${H}`; }
  return `<svg class="profile" viewBox="0 0 ${w} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="p-area" d="${d}V${H}H0Z"/><path class="p-mark" vector-effect="non-scaling-stroke" d="${marks}"/><path vector-effect="non-scaling-stroke" d="${d}"/></svg>`;
}

/** Round, rotating minimap. The world is drawn once into a sheet, each frame only turns and moves that sheet. */
export function createMinimap(cssSize) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = h('canvas'), g = canvas.getContext('2d');
  // Ring and car never move, so they are not part of the canvas.
  const el = h('div.minimap', { 'aria-hidden': 'true' }, canvas, h('span.car', { html: '<svg viewBox="-8 -11 16 20"><path d="M0-9Q5.5-2 6 7L0 4-6 7Q-5.5-2 0-9Z"/></svg>' }));
  let N = 0, C = 0, mask = null, sheet = null, k = 1, half = 0, map = null, route = null;
  let lx = 1e9, lz = 0, lh = 0, lnext = -1, lzoom = 0;

  function resize(px) {
    N = canvas.width = canvas.height = Math.round(px * dpr);
    C = N / 2;
    const m = document.createElement('canvas'); m.width = m.height = N;
    const mg = m.getContext('2d'), gr = mg.createRadialGradient(C, C, C * 0.7, C, C, C * 0.95);
    gr.addColorStop(0, '#000'); gr.addColorStop(1, 'transparent');
    mg.fillStyle = gr; mg.fillRect(0, 0, N, N);
    mask = m; lx = 1e9;
  }

  // Sheet scale: enough pixels for a sharp road at the closest zoom, capped so that it stays below 2048.
  function draw() {
    if (!map) return;
    half = map.size / 2;
    for (const r of map.roads) for (const v of r.pts) half = Math.max(half, Math.abs(v) + 20);
    k = Math.min(2048 / (half * 2), 1.1 * dpr);
    sheet = document.createElement('canvas');
    sheet.width = sheet.height = Math.ceil(half * 2 * k);
    const s = sheet.getContext('2d');
    s.scale(k, k); s.translate(half, half); s.lineJoin = s.lineCap = 'round';
    const trace = p => { s.beginPath(); s.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) s.lineTo(p[i], p[i + 1]); };
    const px = 1.9; // metres per css pixel
    for (const pass of [0, 1]) for (const r of map.roads) {
      trace(r.pts); if (r.closed) s.closePath();
      s.strokeStyle = pass ? (r.minor ? 'rgba(243,242,236,.42)' : 'rgba(243,242,236,.7)') : 'rgba(8,10,9,.5)';
      s.lineWidth = (r.minor ? 1.6 : 2.6) * px + (pass ? 0 : 3 * px);
      s.stroke();
    }
    if (route) {
      trace(route.pts); s.strokeStyle = '#f04e2e'; s.lineWidth = 3.4 * px; s.stroke();
    }
    lx = 1e9;
  }

  resize(cssSize);
  return {
    el, resize,
    setMap(m) { map = m; draw(); },
    setRoute(id) { route = map?.routes.find(r => r.id === id) || null; draw(); },
    redraw() { lx = 1e9; },
    /** x, z, heading of the car, speed 0..1 for the zoom, index of the next checkpoint (0 on the last leg of a loop = finish line). */
    update(x, z, heading, fast, next) {
      if (!sheet) return;
      const zoom = 0.6 - 0.2 * fast;
      if (Math.abs(x - lx) + Math.abs(z - lz) < 0.12 && Math.abs(heading - lh) < 0.003 && next === lnext && Math.abs(zoom - lzoom) < 0.002) return;
      lx = x; lz = z; lh = heading; lnext = next; lzoom = zoom;
      const q = zoom * dpr, cy = C * 1.24;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'copy';
      const c = Math.cos(heading) * q, s = Math.sin(heading) * q;
      g.setTransform(c, s, -s, c, C, cy);
      g.drawImage(sheet, x - half, z - half, half * 2, half * 2);
      g.globalCompositeOperation = 'source-over';
      const u = 1 / zoom;
      if (route) for (let i = 0; i < route.marks.length; i++) {
        if (i && (i < next || next === 0)) continue; // already passed
        const m = route.marks[i], l = (i === next ? 8 : 5) * u;
        g.strokeStyle = i === next ? '#f3f2ec' : 'rgba(243,242,236,.55)'; g.lineWidth = (i === next ? 2.5 : 1.5) * u;
        g.beginPath(); g.moveTo(m.x + x - m.ty * l, m.y + z + m.tx * l); g.lineTo(m.x + x + m.ty * l, m.y + z - m.tx * l); g.stroke();
      }
      g.fillStyle = '#f3f2ec';
      if (!route) for (const n of map.lanterns) {
        if (!n.found) continue;
        g.beginPath(); g.arc(n.x + x, n.y + z, 2.2 * u, 0, 6.2832); g.fill();
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(mask, 0, 0);
      g.globalCompositeOperation = 'source-over';
      // Notch on the ring that points north.
      g.setTransform(c / zoom, s / zoom, -s / zoom, c / zoom, C, C);
      g.fillRect(-1, -C / dpr, 2, 7);
    },
  };
}
