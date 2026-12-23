// Loading picture: sunlight on a dark wall, a branch grows into it and throws its shadow. Growth follows the real progress.
import { rng, clamp, smoothstep, lerp } from '../core/rng.js';

const canBlur = 'filter' in CanvasRenderingContext2D.prototype;

// Branch in units of the picture height, x measured leftwards from the right edge. Every part knows when it is born (0..1).
function grow(seed, { x, y, dir, len, twigs, leaf, bend, from, to }) {
  const r = rng(seed), stems = [], leaves = [];
  const walk = (x, y, a, len, curve, steps) => {
    const p = [[x, y, a]];
    for (let i = 0; i < steps; i++) {
      a += curve / steps + r.range(-0.05, 0.05);
      x += Math.cos(a) * len / steps; y += Math.sin(a) * len / steps;
      p.push([x, y, a]);
    }
    return p;
  };
  const main = walk(x, y, dir, len, bend, 22);
  stems.push({ p: main, w: 0.011, t0: from, t1: lerp(from, to, 0.75) });
  for (let i = 0; i < twigs; i++) {
    const f = (i + 0.7) / twigs, [mx, my, ma] = main[Math.min(21, Math.round(f * 21))], side = i % 2 ? 1 : -1;
    const tl = len * lerp(0.33, 0.15, f) * r.range(0.8, 1.2), born = lerp(from, to, f * 0.62), done = born + (to - from) * 0.22;
    const tw = walk(mx, my, ma + side * r.range(0.55, 0.85), tl, -side * r.range(0.15, 0.5), 10);
    stems.push({ p: tw, w: 0.0042, t0: born, t1: done });
    const n = Math.max(4, Math.round(tl / (leaf * 0.43)));
    for (let k = 1; k <= n; k++) {
      const g = k / n, [lx, ly, la] = tw[Math.min(10, Math.max(1, Math.round(g * 10)))], s = k % 2 ? 1 : -1;
      leaves.push({
        x: lx, y: ly, a: la + (k === n ? 0 : s * r.range(0.5, 1.0)), l: leaf * r.range(0.62, 1.2) * lerp(1, 0.8, g),
        w: r.range(0.09, 0.27), c: s * r.range(-0.02, 0.13), // leaves hang at every angle to the light, so some shadows are slim, most are a little bent
        t: lerp(born, done, g) + 0.02, ph: r.range(0, 6.28),
      });
    }
  }
  return { stems, leaves };
}

export function createLeaves(canvas) {
  const g = canvas.getContext('2d', { alpha: false });
  // Far branch: large and soft. Near branch: closer to the wall, so sharper.
  const layers = [
    { ...grow('ast-fern', { x: 0.15, y: -0.12, dir: 0.7, len: 1.35, twigs: 9, leaf: 0.17, bend: 0.5, from: 0, to: 0.85 }), blur: 0.013, dark: 0.62, sway: 0.010 },
    { ...grow('ast-nah', { x: -0.06, y: 0.2, dir: 0.28, len: 1.5, twigs: 11, leaf: 0.112, bend: 0.42, from: 0.04, to: 0.97 }), blur: 0.0028, dark: 0.8, sway: 0.006 },
  ];
  // Fine grain keeps the long dark gradient free of steps.
  const tile = document.createElement('canvas'), tg = tile.getContext('2d'), dust = rng('korn');
  tile.width = tile.height = 128;
  const px = tg.createImageData(128, 128);
  for (let i = 0; i < px.data.length; i += 4) { px.data[i] = px.data[i + 1] = px.data[i + 2] = dust() < 0.5 ? 0 : 255; px.data[i + 3] = 6 * dust(); }
  tg.putImageData(px, 0, 0);
  const grain = g.createPattern(tile, 'repeat');
  let W = 0, H = 0, shade = null, goal = 0, shown = 0, raf = 0, last = 0, alive = true;

  function size() {
    // Shadows are soft, half resolution is plenty.
    const w = Math.max(2, Math.round(canvas.clientWidth / 2)), h = Math.max(2, Math.round(canvas.clientHeight / 2));
    if (w === W && h === H) return;
    canvas.width = W = w; canvas.height = H = h;
    shade = document.createElement('canvas'); shade.width = W; shade.height = H;
  }

  function branch(c, b, p, time) {
    c.lineCap = c.lineJoin = 'round';
    for (const s of b.stems) {
      const f = clamp((p - s.t0) / (s.t1 - s.t0));
      if (f <= 0) continue;
      const n = s.p.length - 1, e = f * n, sw = b.sway * Math.sin(time * 0.5);
      for (let i = 0; i < Math.min(n, Math.ceil(e)); i++) {
        const t = Math.min(1, e - i), a = s.p[i], q = s.p[i + 1];
        c.lineWidth = s.w * lerp(1, 0.35, i / n) * lerp(0.55, 1, f) * clamp((e - i) / 6, 0.14, 1); // the growing end stays a fine tip
        c.beginPath(); c.moveTo(-a[0], a[1] + sw * (i / n)); c.lineTo(-lerp(a[0], q[0], t), lerp(a[1], q[1], t) + sw * ((i + 1) / n)); c.stroke();
      }
    }
    for (const l of b.leaves) {
      const f = smoothstep(l.t, l.t + 0.09, p);
      if (f <= 0) continue;
      const a = Math.PI - l.a + b.sway * 9 * Math.sin(time * 0.9 + l.ph), L = l.l * f, x = -l.x, y = l.y + b.sway * Math.sin(time * 0.5 + l.x);
      const cx = Math.cos(a), sy = Math.sin(a), w = L * (l.w + l.c), v = L * (l.w - l.c);
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x + cx * L * 0.42 - sy * w, y + sy * L * 0.42 + cx * w, x + cx * L, y + sy * L);
      c.quadraticCurveTo(x + cx * L * 0.42 + sy * v, y + sy * L * 0.42 - cx * v, x, y);
      c.fill();
    }
  }

  function draw(time) {
    size();
    g.globalCompositeOperation = 'source-over';
    // Light falls in from the upper right and dies out towards the text: to the left, on an upright phone downwards.
    const l = H > W ? g.createLinearGradient(W, 0, W * 0.45, H * 0.72) : g.createLinearGradient(W, 0, W - H * 1.25, H * 0.95);
    l.addColorStop(0, '#aeb39a'); l.addColorStop(0.22, '#8d947c'); l.addColorStop(0.5, '#4f5849'); l.addColorStop(0.76, '#1f2621'); l.addColorStop(1, '#0c100e');
    g.fillStyle = l; g.fillRect(0, 0, W, H);
    const s = shade.getContext('2d');
    for (const b of layers) {
      s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, W, H);
      s.setTransform(H, 0, 0, H, W, 0);
      s.fillStyle = s.strokeStyle = '#0c100e';
      branch(s, b, shown, time);
      g.globalAlpha = b.dark;
      if (canBlur) g.filter = `blur(${(b.blur * H).toFixed(1)}px)`;
      g.drawImage(shade, 0, 0);
      if (canBlur) g.filter = 'none';
    }
    g.globalAlpha = 1;
    g.fillStyle = grain; g.fillRect(0, 0, W, H);
  }

  // The main thread is busy while loading, so growth catches up in time, not in frames.
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (now - last < 30) return;
    const dt = Math.min(0.12, (now - last) / 1000);
    last = now;
    shown += (goal - shown) * (1 - Math.exp(-dt * 5));
    draw(now / 1000);
  }
  raf = requestAnimationFrame(frame);
  return {
    set(p) { goal = p; if (performance.now() - last > 90) { shown = lerp(shown, goal, 0.5); draw(performance.now() / 1000); } },
    jump(p) { goal = shown = p; draw(2); },
    destroy() { alive = false; cancelAnimationFrame(raf); },
  };
}
