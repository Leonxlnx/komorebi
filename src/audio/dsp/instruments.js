// Struck and plucked instruments as modal synthesis: felt piano, koto, bamboo and wood, a standing bowl, taiko.
export function instrumentsDsp(lib) {
  const { TAU, clamp, midiToHz, f64, Rand, Modes } = lib;
  const BLOCK = 128;

  // One sounding note: a set of modes, hit by a soft pulse, plus a short noise for finger, felt or stick.
  class Voice {
    constructor(fs, seed) {
      this.fs = fs; this.modes = new Modes(fs, 40); this.ex = f64(BLOCK); this.rand = new Rand(seed); this.active = false; this.wait = 0; this.age = 0;
      this.pulse = 1; this.t = 0; this.nAmp = 0; this.nDec = 0; this.nLp = 0; this.nz = 0; this.nz2 = 0; this.nPan = 0; this.bend = 0; this.bendTau = 0.03; this.press = 0; this.pressAt = 1e9; this.gain = 1; this.tag = 0;
    }
    begin(delay, gain) { this.modes.clear(); this.active = true; this.wait = Math.round(delay * this.fs); this.t = 0; this.pulse = 1; this.nAmp = 0; this.nz = this.nz2 = 0; this.nPan = 0; this.bend = 0; this.press = 0; this.pressAt = 1e9; this.gain = gain; this.tag = 0; return this.modes; }
    noise(amp, tau, cutoff, pan = 0) { this.nAmp = amp; this.nDec = Math.exp(-1 / (tau * this.fs)); this.nLp = 1 - Math.exp(-TAU * cutoff / this.fs); this.nPan = pan; }
    // Pitch: a short sharp start (tension after a hard pluck or hit) and an optional later press of the string.
    scale() {
      const t = this.t / this.fs; let s = 1 + this.bend * Math.exp(-t / this.bendTau);
      if (t > this.pressAt) { const u = clamp((t - this.pressAt) / 0.16, 0, 1); s *= 1 + this.press * u * u * (3 - 2 * u) * (1 + 0.04 * Math.sin((t - this.pressAt) * 32) * u); }
      return s;
    }
    run(L, R, n) {
      let off = 0; if (this.wait > 0) { if (this.wait >= n) { this.wait -= n; return; } off = this.wait; this.wait = 0; }
      const len = n - off, { ex, fs } = this;
      if (this.bend && this.t < fs * this.bendTau * 6 || this.t > this.pressAt * fs - n && this.t < (this.pressAt + 3) * fs) this.modes.retune(this.scale());
      if (this.t < this.pulse) { // raised cosine with unit area: its width is the softness of the hammer
        const P = this.pulse, k = this.gain / Math.max(1, P * 0.5); for (let i = 0; i < len; i++) { const x = this.t + i; ex[i] = P <= 1 ? (x === 0 ? this.gain : 0) : x < P ? k * (0.5 - 0.5 * Math.cos(TAU * (x + 0.5) / P)) : 0; }
        this.modes.run(L, R, off, len, ex);
      } else this.modes.run(L, R, off, len, null);
      if (this.nAmp > 1e-5) {
        let { nz, nz2, nAmp } = this; const lp = this.nLp, d = this.nDec, pl = 1 - Math.max(0, this.nPan), pr = 1 + Math.min(0, this.nPan), g = this.gain;
        for (let i = 0; i < len; i++) { nz += (this.rand.bi() * nAmp - nz) * lp; nz2 += (nz - nz2) * lp; nAmp *= d; L[off + i] += nz2 * pl * g; R[off + i] += nz2 * pr * g; }
        this.nz = nz; this.nz2 = nz2; this.nAmp = nAmp;
      }
      this.t += len; if (this.modes.n === 0 && this.nAmp <= 1e-5) this.active = false;
    }
  }

  // Pool that steals the oldest voice when all are busy.
  class Pool {
    constructor(fs, count, seed) { this.v = Array.from({ length: count }, (_, i) => new Voice(fs, seed + i * 977)); this.count = 0; }
    next() { let best = this.v[0]; for (const v of this.v) { if (!v.active) { best = v; break; } if (v.age < best.age) best = v; } best.age = ++this.count; return best; }
    run(L, R, n) { let c = 0; for (const v of this.v) if (v.active) { v.run(L, R, n); c++; } return c; }
    damp(tag, t60) { for (const v of this.v) if (v.active && v.tag === tag) v.modes.damp(t60); }
    clear() { for (const v of this.v) v.active = false; }
  }

  // Upright piano with a felt strip: soft hammer, two slightly detuned strings per note, knock of the key bed.
  function piano(v, midi, vel, { delay = 0, gain = 1, pan = null } = {}) {
    const f0 = midiToHz(midi), m = v.begin(delay, gain * Math.pow(vel, 1.5)), r = v.rand, p0 = pan ?? clamp((midi - 62) / 48, -0.42, 0.42);
    const cut = 420 + 1150 * vel + f0 * 0.75, B = 0.00022 * Math.pow(2, (midi - 48) / 14), T0 = clamp(13 * Math.pow(2, -(midi - 36) / 15), 1.6, 13), det = 0.00022 + 0.00012 * r.uni();
    v.pulse = Math.round(v.fs * (0.0042 - 0.0016 * vel) * clamp(1.25 - (midi - 48) / 60, 0.55, 1.25));
    for (let k = 1; k <= 14; k++) {
      const f = k * f0 * Math.sqrt(1 + B * k * k), a = 0.34 * Math.abs(Math.sin(k * Math.PI * 0.118)) / 0.36 * Math.exp(-f / cut) * Math.exp(f0 / cut) / Math.pow(k, 0.35), T = T0 / (1 + Math.pow(f / 1500, 1.25)); if (a < 0.0006 || f > 7000) continue;
      m.add(f * (1 - det), T * 0.42, a * 0.72 * (0.9 + 0.2 * r.uni()), p0 - 0.22); m.add(f * (1 + det), T, a * 0.36 * (0.8 + 0.4 * r.uni()), p0 + 0.22);
    }
    m.add(88 + 14 * r.uni(), 0.11, 0.050, p0); m.add(171 + 20 * r.uni(), 0.075, 0.032, p0); m.add(337 + 40 * r.uni(), 0.045, 0.016, p0);
    v.noise(0.055 * (0.6 + vel), 0.009, 900, p0); return v;
  }

  // Koto: long silk string over a hollow paulownia body, plucked close to the bridge.
  function koto(v, midi, vel, { delay = 0, gain = 1, pan = 0.18, press = 0, pressAt = 0.3, dark = 0 } = {}) {
    const f0 = midiToHz(midi), m = v.begin(delay, gain * vel), r = v.rand, T0 = clamp(5.2 * Math.pow(2, -(midi - 55) / 17), 1.1, 6), pos = 0.13 + 0.05 * dark + 0.012 * r.bi(), cut = (2200 + 3600 * vel) * (1 - 0.5 * dark);
    v.pulse = Math.max(3, Math.round(v.fs * 0.0006));
    for (let k = 1; k <= 20; k++) { const f = k * f0 * Math.sqrt(1 + 0.00009 * k * k); if (f > 9500) break; m.add(f, T0 / (1 + 0.055 * Math.pow(k, 1.55) + f / 5200), 0.40 * Math.sin(k * Math.PI * pos) / Math.pow(k, 0.62) * Math.exp(-f / cut), pan + 0.10 * r.bi()); }
    m.add(f0 * 1.0009, T0 * 0.8, 0.045, pan - 0.3);
    m.add(196, 0.16, 0.060, pan); m.add(388, 0.10, 0.045, pan); m.add(655, 0.065, 0.030, pan);
    v.noise(0.10 * vel, 0.0035, 3200, pan); v.bend = 0.0045 * vel; v.bendTau = 0.035; v.press = press; v.pressAt = press ? pressAt : 1e9; return v;
  }

  // Bamboo and hard wood. size 1 = small clapper, 2 = long hollow tube.
  function wood(v, freq, vel, { delay = 0, gain = 1, pan = 0, hollow = 0.5, t60 = 0.09 } = {}) {
    const m = v.begin(delay, gain * vel), r = v.rand; v.pulse = Math.max(3, Math.round(v.fs * 0.00055 * Math.sqrt(1200 / freq)));
    m.add(freq, t60, 0.50, pan); m.add(freq * 2.71 * (1 + 0.01 * r.bi()), t60 * 0.42, 0.20 * (1.2 - hollow), pan); m.add(freq * 5.15, t60 * 0.22, 0.09 * (1.2 - hollow), pan); m.add(freq * 0.52, t60 * 1.5, 0.26 * hollow, pan); m.add(freq * 1.48, t60 * 0.6, 0.12 * hollow, pan);
    v.noise(0.16 * vel, 0.0028, 3000, pan); return v;
  }

  // Standing bowl struck with a leather mallet: few low modes, each split into a slowly beating pair.
  function bowl(v, freq, vel, { delay = 0, gain = 1, pan = 0, t60 = 6 } = {}) {
    const m = v.begin(delay, gain * vel); v.pulse = Math.round(v.fs * 0.0036);
    [[1, 1, 0.34], [2.71, 0.55, 0.15], [5.06, 0.28, 0.045], [8.0, 0.14, 0.012]].forEach(([q, t, a], i) => { const d = 0.32 + 0.25 * i; m.add(freq * q - d, t60 * t, a, pan - 0.25); m.add(freq * q + d, t60 * t * 0.92, a * 0.85, pan + 0.25); });
    v.noise(0.04 * vel, 0.006, 700, pan); return v;
  }

  // Taiko: circular membrane with a pitch drop while the skin relaxes, wooden body behind it.
  function taiko(v, freq, vel, { delay = 0, gain = 1, pan = 0 } = {}) {
    const m = v.begin(delay, gain * vel); v.pulse = Math.round(v.fs * (0.0034 - 0.0014 * vel));
    [[1, 0.95, 0.62], [1.504, 0.55, 0.30], [1.742, 0.46, 0.22], [2.0, 0.40, 0.18], [2.296, 0.32, 0.14], [2.653, 0.26, 0.10], [3.155, 0.20, 0.07], [4.06, 0.13, 0.05]].forEach(([q, t, a], i) => m.add(freq * q, t, a, pan + (i ? (i & 1 ? 0.2 : -0.2) : 0)));
    m.add(312, 0.09, 0.06, pan); m.add(540, 0.06, 0.035, pan); v.noise(0.30 * vel, 0.008, 1500, pan); v.bend = 0.13 * vel; v.bendTau = 0.032; return v;
  }

  return { Voice, Pool, piano, koto, wood, bowl, taiko };
}
