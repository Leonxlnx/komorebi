// One-shot sounds. Interface and events share one family: bamboo, wood clappers, koto, standing bowl, taiko. All pitches sit in the key of the music.
export function signalsDsp(lib, inst) {
  const { f64, Rand, Svf } = lib, { Pool, koto, wood, bowl, taiko } = inst;

  class SignalCore {
    constructor(fs, seed = 77) { this.fs = fs; this.rand = new Rand(seed); this.pool = new Pool(fs, 18, seed); this.bursts = Array.from({ length: 6 }, (_, i) => ({ on: false, t: 0, len: 1, at: 0.1, amp: 0, f0: 1000, f1: 1000, f: new Svf(fs, 1000, 1), q: 1, wait: 0, pan: 0, seed: i })); this.l = f64(128); this.r = f64(128); this.nz = f64(128); this.tmp = f64(128); }
    // Filtered noise with a moving centre: air, cloth, flame, shutter curtains.
    air(amp, len, f0, f1, { at = 0.1, q = 1, delay = 0, pan = 0 } = {}) { const b = this.bursts.find(x => !x.on) || this.bursts[0]; Object.assign(b, { on: true, t: 0, len: len * this.fs, at, amp, f0, f1, q, wait: delay * this.fs, pan }); }

    play(name, a = 1) {
      const p = this.pool, r = this.rand, v = () => p.next(), j = () => 1 + 0.012 * r.bi();
      switch (name) {
        case 'uiMove': wood(v(), 1460 * j(), 0.17, { t60: 0.035, hollow: 0.25, pan: 0.06 * r.bi() }); break;
        case 'uiSelect': wood(v(), 612 * j(), 0.50, { t60: 0.12, hollow: 1 }); koto(v(), 74, 0.24, { delay: 0.018, gain: 0.7, dark: 0.7, pan: 0.05 }); break; // bamboo water pipe tipping over
        case 'uiBack': wood(v(), 455 * j(), 0.36, { t60: 0.10, hollow: 1 }); wood(v(), 388 * j(), 0.17, { t60: 0.08, hollow: 1, delay: 0.062 }); break;
        case 'countdown': wood(v(), 1080, 0.62, { t60: 0.10, hollow: 0.35 }); wood(v(), 1123, 0.40, { t60: 0.09, hollow: 0.35, delay: 0.011, pan: 0.1 }); taiko(v(), 110, 0.24, { gain: 0.7 }); break; // hyoshigi clappers
        case 'go': taiko(v(), 73.4, 0.95, { gain: 1.05 }); wood(v(), 1080, 0.55, { t60: 0.10, hollow: 0.35 }); [62, 69, 74, 78].forEach((m, i) => koto(v(), m, 0.52, { delay: 0.02 + i * 0.016, gain: 0.62, pan: -0.2 + i * 0.14 })); break;
        case 'checkpoint': koto(v(), 74, 0.62, { gain: 0.78, pan: -0.15 }); koto(v(), 81, 0.66, { delay: 0.105, gain: 0.78, pan: 0.15 }); koto(v(), 69, 0.30, { delay: 0.004, gain: 0.6 }); wood(v(), 740, 0.18, { t60: 0.05 }); break;
        case 'finish': taiko(v(), 73.4, 0.9); taiko(v(), 98, 0.42, { delay: 0.25 }); taiko(v(), 73.4, 0.8, { delay: 0.50 }); [62, 69, 74, 76, 78, 81, 86].forEach((m, i) => koto(v(), m, 0.60 - 0.02 * i, { delay: 0.50 + i * 0.062, gain: 0.72, pan: -0.35 + i * 0.11 })); bowl(v(), 293.66, 0.42, { delay: 0.50, gain: 0.6, t60: 7 }); break;
        case 'medal': [69, 74, 78, 81].forEach((m, i) => koto(v(), m, 0.50 + 0.04 * i, { delay: i * 0.115, gain: 0.70, pan: -0.25 + 0.16 * i })); koto(v(), 86, 0.50, { delay: 0.52, gain: 0.62, press: 0.03, pressAt: 0.32 }); bowl(v(), 440, 0.36, { delay: 0.46, gain: 0.6, t60: 6 }); break;
        case 'lantern': this.air(0.12, 0.55, 260, 720, { at: 0.18, q: 0.8 }); this.air(0.022, 0.9, 2400, 1500, { at: 0.12, q: 0.6, delay: 0.05 }); bowl(v(), 220, 0.42, { delay: 0.10, gain: 0.55, t60: 5 }); koto(v(), 78, 0.30, { delay: 0.22, gain: 0.55, dark: 0.6 }); koto(v(), 81, 0.24, { delay: 0.40, gain: 0.5, dark: 0.6 }); break;
        case 'shutter': wood(v(), 2350, 0.26, { t60: 0.018, hollow: 0 }); wood(v(), 690, 0.22, { t60: 0.03 }); this.air(0.16, 0.030, 4200, 2600, { at: 0.05, q: 0.7 }); wood(v(), 1900, 0.22, { t60: 0.02, hollow: 0, delay: 0.078 }); wood(v(), 540, 0.18, { t60: 0.035, delay: 0.080 }); this.air(0.11, 0.040, 3300, 1900, { at: 0.05, q: 0.7, delay: 0.078 }); break;
        case 'shift': wood(v(), 1720 * j(), 0.13, { t60: 0.014, hollow: 0 }); wood(v(), 236 * j(), 0.34 * a, { t60: 0.055, hollow: 0.8, delay: 0.022 }); wood(v(), 870 * j(), 0.10 * a, { t60: 0.03, hollow: 0.3, delay: 0.026 }); this.air(0.035, 0.05, 1800, 900, { at: 0.1, delay: 0.02 }); break; // paddle click, then the gearbox
      }
    }

    process(L, R, SL, SR, n) {
      const { l, r, nz, tmp } = this; l.fill(0); r.fill(0); let busy = this.pool.run(l, r, n);
      for (const b of this.bursts) {
        if (!b.on) continue; if (b.wait >= n) { b.wait -= n; busy++; continue; } b.wait = 0; busy++; const u0 = b.t / b.len, u1 = Math.min(1, (b.t + n) / b.len), shape = u => (u < b.at ? u / b.at : Math.pow(1 - (u - b.at) / (1 - b.at), 2.2));
        b.f.set(b.f0 * Math.pow(b.f1 / b.f0, u0), b.q); this.rand.fill(nz, n); const e0 = shape(u0) * b.amp, de = (shape(u1) * b.amp - e0) / n; let e = e0; for (let i = 0; i < n; i++) { nz[i] *= e; e += de; } tmp.fill(0); b.f.addBand(nz, tmp, 2.2, n);
        for (let i = 0; i < n; i++) { l[i] += tmp[i] * (1 - b.pan); r[i] += tmp[i] * (1 + b.pan); } b.t += n; if (b.t >= b.len) b.on = false;
      }
      if (!busy) return; for (let i = 0; i < n; i++) { const a = l[i] * 0.5, c = r[i] * 0.5; L[i] += a; R[i] += c; SL[i] += a * 0.30; SR[i] += c * 0.30; }
    }
  }
  return SignalCore;
}
