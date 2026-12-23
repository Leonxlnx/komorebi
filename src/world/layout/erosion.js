// Landscape evolution on the coarse grid: depressions are filled, then rivers cut in with the implicit stream power law
// (Braun and Willett 2013). A few steps are enough for branching gullies and spurs that look grown instead of noisy.

const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1];

/** Planchon and Darboux: raises pits until water can leave towards the outlets. */
function fillPits(h, n, outlet) {
  const w = new Float32Array(h.length).fill(1e6), eps = 0.012;
  for (let i = 0; i < h.length; i++) if (outlet[i]) w[i] = h[i];
  for (let pass = 0, moved = true; moved && pass < 60; pass++) {
    moved = false;
    const fwd = pass % 2 === 0;
    for (let q = n + 1; q < h.length - n - 1; q++) {
      const i = fwd ? q : h.length - 1 - q, c = i % n;
      if (c === 0 || c === n - 1 || w[i] <= h[i]) continue;
      for (let k = 0; k < 8; k++) {
        const v = w[i + DX[k] + DZ[k] * n] + eps;
        if (h[i] >= v) { w[i] = h[i]; moved = true; break; }
        if (w[i] > v) { w[i] = v; moved = true; }
      }
    }
  }
  h.set(w);
}

/**
 * h: heights on n x n points with spacing `cell`, outlet: 1 where water leaves (creek, border). Changes h in place.
 * wander: random preference per cell, it keeps gullies from following the grid axes.
 * Returns the drainage area in cells, which later drives wetness and undergrowth.
 */
export function erode(h, n, cell, outlet, wander, { steps = 9, strength = 0.042, creep = 0.1, uplift = 0.1 } = {}) {
  const N = h.length, goal = h.slice(), rec = new Int32Array(N), len = new Float32Array(N), area = new Float32Array(N);
  const count = new Int32Array(N + 1), donors = new Int32Array(N), order = new Int32Array(N), stack = new Int32Array(N);
  fillPits(h, n, outlet);
  for (let step = 0; step < steps; step++) {
    count.fill(0);
    for (let i = 0; i < N; i++) {
      rec[i] = i; len[i] = 1;
      const c = i % n;
      if (outlet[i] || c === 0 || c === n - 1 || i < n || i >= N - n) continue;
      let best = 0;
      for (let k = 0; k < 8; k++) {
        const j = i + DX[k] + DZ[k] * n, l = (k & 1 ? 1.41421 : 1) * cell, s = (h[i] - h[j]) / l * wander[j];
        if (s > best) { best = s; rec[i] = j; len[i] = l; }
      }
      if (rec[i] !== i) count[rec[i] + 1]++;
    }
    for (let i = 0; i < N; i++) count[i + 1] += count[i];
    const at = count.slice();
    for (let i = 0; i < N; i++) if (rec[i] !== i) donors[at[rec[i]]++] = i;
    let m = 0;
    for (let i = 0; i < N; i++) {
      if (rec[i] !== i) continue;
      let top = 0; stack[top++] = i;
      while (top) { const q = stack[--top]; order[m++] = q; for (let k = count[q]; k < count[q + 1]; k++) stack[top++] = donors[k]; }
    }
    area.fill(1);
    for (let k = m - 1; k >= 0; k--) { const i = order[k]; if (rec[i] !== i) area[rec[i]] += area[i]; }
    for (let k = 0; k < m; k++) {
      const i = order[k];
      if (rec[i] === i) continue;
      const f = strength * Math.sqrt(area[i]) * cell / len[i];
      h[i] = (h[i] + (goal[i] - h[i]) * uplift + f * h[rec[i]]) / (1 + f);
    }
    // Soil creep rounds the crests between the gullies.
    for (let i = n + 1; i < N - n - 1; i++) {
      if (outlet[i]) continue;
      h[i] += creep * (h[i - 1] + h[i + 1] + h[i - n] + h[i + n] - 4 * h[i]);
    }
  }
  return area;
}
