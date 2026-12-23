// Small DSP toolbox shared by all sound cores.
// Every factory in this folder is self-contained (it only uses its arguments), because the worklet loader ships it as source text with toString().
export function commonDsp() {
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // The game sends plain numbers. One NaN would live on in every filter, so it is replaced at the door.
  const num = (x, d = 0) => (Number.isFinite(+x) && x !== null ? +x : d);
  const dbToGain = db => Math.pow(10, db / 20);
  const midiToHz = m => 440 * Math.pow(2, (m - 69) / 12);
  // One-pole coefficient for a time constant in seconds at a given update rate.
  const pole = (tau, rate) => 1 - Math.exp(-1 / Math.max(1e-9, tau * rate));
  const f64 = n => new Float64Array(n);
  // Piecewise linear table [[x, y], ...].
  const table = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return pts[pts.length - 1][1]; };

  class Rand {
    constructor(seed) { this.s = (seed | 0) || 1; }
    bi() { this.s = (Math.imul(this.s, 1664525) + 1013904223) | 0; return this.s * 4.656612873e-10; }
    uni() { return this.bi() * 0.5 + 0.5; }
    range(a, b) { return a + (b - a) * this.uni(); }
    pick(arr) { return arr[Math.min(arr.length - 1, Math.floor(this.uni() * arr.length))]; }
    gauss() { return (this.bi() + this.bi() + this.bi() + this.bi()) * 0.866; } // sigma 1, bounded at 3.5
    expo() { return -Math.log(1e-6 + this.uni()); } // waiting time of a Poisson process with rate 1
    fill(buf, n) { let s = this.s; for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; buf[i] = s * 4.656612873e-10; } this.s = s; }
  }

  // Topology-preserving state variable filter. Coefficients may move every block without clicks.
  class Svf {
    constructor(fs, f = 1000, q = 0.7) { this.fs = fs; this.a = 0; this.b = 0; this.set(f, q); }
    set(f, q) { const g = Math.tan(Math.PI * clamp(f / this.fs, 1e-5, 0.49)); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
    // Band-pass with 0 dB at the centre, added to out.
    addBand(x, out, gain, n) {
      const { a1, a2, a3 } = this, kg = this.k * gain; let { a, b } = this;
      for (let i = 0; i < n; i++) { const v3 = x[i] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a + 1e-18; b = 2 * v2 - b; out[i] += v1 * kg; }
      this.a = a; this.b = b;
    }
    lowpass(x, n) {
      const { a1, a2, a3 } = this; let { a, b } = this;
      for (let i = 0; i < n; i++) { const v3 = x[i] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a + 1e-18; b = 2 * v2 - b; x[i] = v2; }
      this.a = a; this.b = b;
    }
  }

  // Bank of damped sine resonators: strings, wood, bowls, drums and panels are all sums of these.
  class Modes {
    constructor(fs, max) { this.fs = fs; this.max = max; this.n = 0; for (const k of ['c1', 'c2', 'y1', 'y2', 'g', 'w', 'r', 'pl', 'pr']) this[k] = f64(max); }
    clear() { this.n = 0; }
    add(freq, t60, gain, pan = 0) {
      if (this.n >= this.max || freq > this.fs * 0.42 || freq < 5 || Math.abs(gain) < 1e-5) return;
      const i = this.n++, w = TAU * freq / this.fs, r = Math.exp(-6.9078 / (t60 * this.fs)), p = (clamp(pan, -1, 1) + 1) * Math.PI / 4;
      this.w[i] = w; this.r[i] = r; this.c1[i] = 2 * r * Math.cos(w); this.c2[i] = -r * r; this.y1[i] = 0; this.y2[i] = 0;
      this.g[i] = gain * Math.sin(w); this.pl[i] = Math.cos(p) * 1.414; this.pr[i] = Math.sin(p) * 1.414; // an impulse rings with amplitude `gain`
    }
    retune(scale) { for (let i = 0; i < this.n; i++) this.c1[i] = 2 * this.r[i] * Math.cos(this.w[i] * scale); }
    // Shorter ring from now on (damper, hand on the string).
    damp(t60) { const k = Math.exp(-6.9078 / (t60 * this.fs)); for (let i = 0; i < this.n; i++) { const r = Math.min(this.r[i], k); this.c1[i] *= r / this.r[i]; this.c2[i] = -r * r; this.r[i] = r; } }
    drop(i) { const j = --this.n; for (const k of ['c1', 'c2', 'y1', 'y2', 'g', 'w', 'r', 'pl', 'pr']) this[k][i] = this[k][j]; }
    // Adds the ringing to L and R. ex is an optional excitation signal. Modes that have died away are removed.
    run(L, R, off, n, ex) {
      for (let m = this.n - 1; m >= 0; m--) {
        const c1 = this.c1[m], c2 = this.c2[m], pl = this.pl[m], pr = this.pr[m]; let y1 = this.y1[m], y2 = this.y2[m];
        if (ex) { const g = this.g[m]; for (let i = 0; i < n; i++) { const y = c1 * y1 + c2 * y2 + g * ex[i]; y2 = y1; y1 = y; L[off + i] += y * pl; R[off + i] += y * pr; } }
        else for (let i = 0; i < n; i++) { const y = c1 * y1 + c2 * y2; y2 = y1; y1 = y; L[off + i] += y * pl; R[off + i] += y * pr; }
        this.y1[m] = y1; this.y2[m] = y2; if (!ex && y1 * y1 + y2 * y2 < 1e-13) this.drop(m);
      }
    }
  }

  return { TAU, clamp, lerp, smooth, num, dbToGain, midiToHz, pole, f64, table, Rand, Svf, Modes };
}
