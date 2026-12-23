// Last stage: gentle glue compression, then a look-ahead limiter that also sees peaks between the samples.
export function masterDsp(lib) {
  const { f64, pole } = lib;
  class Master {
    constructor(fs) { this.fs = fs; this.look = Math.round(fs * 0.0022); this.size = 512; this.dl = f64(512); this.dr = f64(512); this.pk = f64(512); this.w = 0; this.env = 0; this.gr = 1; this.hold = 0; this.volume = 1; this.volNow = 1; this.h = f64(6); this.dcL = 0; this.dcR = 0; this.ceiling = 0.841; } // -1.5 dBFS
    process(inL, inR, L, R, n) {
      const { look, dl, dr, h, fs } = this, M = 511, at = pole(0.012, fs), re = pole(0.22, fs), rel = pole(0.14, fs), ks = pole(0.0006, fs), kv = pole(0.03, fs), C = this.ceiling;
      const kd = pole(0.009, fs); let { w, env, gr, hold, volNow, dcL, dcR } = this; // the DC filter also takes infrasound below 18 Hz
      for (let i = 0; i < n; i++) {
        volNow += (this.volume - volNow) * kv; let a = inL[i] * volNow, b = inR[i] * volNow; dcL += (a - dcL) * kd; dcR += (b - dcR) * kd; a -= dcL; b -= dcR;
        const e = a * a + b * b; env += (e - env) * (e > env ? at : re); if (env > 0.09) { const g = Math.pow(env / 0.09, -0.16); a *= g; b *= g; } // about 1.5:1 above -13 dB
        // Peak estimate halfway between samples (4 point interpolation).
        const ma = 0.5625 * (h[0] + h[1]) - 0.0625 * (a + h[2]), mb = 0.5625 * (h[3] + h[4]) - 0.0625 * (b + h[5]); h[2] = h[1]; h[1] = h[0]; h[0] = a; h[5] = h[4]; h[4] = h[3]; h[3] = b;
        const p = Math.max(Math.abs(a), Math.abs(b), Math.abs(ma), Math.abs(mb)), need = p > C ? C / p : 1;
        if (need <= hold || hold === 0) { hold = need; this.left = look + 8; } else if (--this.left < 0) hold += (1 - hold) * rel;
        gr += (hold - gr) * (hold < gr ? ks * 2.6 : rel); dl[w & M] = a; dr[w & M] = b;
        const x = dl[(w - look) & M] * gr, y = dr[(w - look) & M] * gr; L[i] = x > C ? C : x < -C ? -C : x; R[i] = y > C ? C : y < -C ? -C : y; w++;
      }
      this.w = w & 0xffffff; this.env = env + 1e-20; this.gr = gr; this.hold = hold; this.volNow = volNow; this.dcL = dcL + 1e-20; this.dcR = dcR + 1e-20;
    }
  }
  return Master;
}
