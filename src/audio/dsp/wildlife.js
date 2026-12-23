// Animals of a Japanese forest. Every animal is an individual with its own place, pitch and patience, singing phrases made of gliding syllables.
export function wildlifeDsp(lib) {
  const { TAU, clamp, lerp, f64, Rand } = lib;
  const MAX = 64, STEP = 16;

  // Phrase player: up to MAX syllables, each a glide with swell, vibrating amplitude (am, ad), phase distortion (pd = rasp) and breath noise.
  class Singer {
    constructor(fs, seed) { this.fs = fs; this.rand = new Rand(seed); this.f = {}; for (const k of ['t', 'd', 'f0', 'f1', 'arc', 'a', 'am', 'ad', 'pd', 'nz', 'sw', 'at']) this.f[k] = f64(MAX); this.clear(); }
    clear() { this.n = 0; this.i = 0; this.pos = 0; this.ph = 0; this.env = 0; this.freq = 0; this.lp = 0; this.on = false; }
    add(t, d, f0, f1, a, o) {
      if (this.n >= MAX) return; const i = this.n++, f = this.f;
      f.t[i] = t; f.d[i] = d; f.f0[i] = f0; f.f1[i] = f1; f.a[i] = a; f.arc[i] = o?.arc || 0; f.am[i] = o?.am || 0; f.ad[i] = o?.ad || 0; f.pd[i] = o?.pd || 0; f.nz[i] = o?.nz || 0; f.sw[i] = o?.sw || 0; f.at[i] = o?.at || 0.18;
    }
    // Renders mono into out. Returns false when the phrase is over.
    run(out, n) {
      const { f, fs, rand } = this; let { pos, i, ph, env, freq } = this;
      for (let o = 0; o < n; o += STEP) {
        const t = pos / fs; while (i < this.n && t > f.t[i] + f.d[i]) i++;
        let goal = 0, pd = 0, nz = 0;
        if (i >= this.n) { if (env < 1e-4) { this.on = false; break; } }
        else if (t >= f.t[i]) {
          const u = (t - f.t[i]) / f.d[i], at = f.at[i], shape = Math.min(1, u / at) * Math.min(1, (1 - u) / Math.min(0.5, at * 1.6));
          freq = f.f0[i] * Math.pow(f.f1[i] / f.f0[i], u) * Math.pow(2, f.arc[i] * 4 * u * (1 - u));
          goal = f.a[i] * Math.sin(shape * Math.PI / 2) * (f.sw[i] ? Math.pow(u, f.sw[i]) : 1); if (f.am[i]) goal *= 1 - f.ad[i] * (0.5 + 0.5 * Math.sin(TAU * f.am[i] * t)); pd = f.pd[i]; nz = f.nz[i];
        }
        const m = Math.min(STEP, n - o), de = (goal - env) / m, dp = freq / fs * TAU;
        for (let k = 0; k < m; k++) { env += de; ph += dp; const s = Math.sin(pd ? ph + pd * Math.sin(ph) : ph); out[o + k] += env * (nz ? s * (1 - nz) + rand.bi() * nz * 1.2 : s); }
        if (ph > 6283.185307) ph -= 6283.185307179586; pos += m;
      }
      this.pos = pos; this.i = i; this.ph = ph; this.env = env; this.freq = freq; return this.on;
    }
  }

  // every = pause between phrases in s, dist = metres, db = level at 10 m.
  const SPECIES = {
    // Uguisu, the bush warbler: a long swelling whistle, then "ho-ke-kyo".
    uguisu: { every: [7, 16], dist: [14, 60], db: -21, sing(s, r, k) {
      const b = r.pick([1130, 1290, 1480, 1700]) * k, w = r.range(0.7, 1.15); s.add(0, w, b, b * 1.012, 0.75, { sw: 1.4, at: 0.10 }); let t = w + 0.025;
      s.add(t, 0.075, 2050 * k, 3900 * k, 0.9); t += 0.082; s.add(t, 0.07, 3950 * k, 2450 * k, 1); t += 0.10; s.add(t, 0.19, 2350 * k, 1950 * k, 0.95, { arc: 0.72, at: 0.12 });
    } },
    // Shijukara, the Japanese tit: "tsu-pi tsu-pi tsu-pi".
    shijukara: { every: [5, 13], dist: [9, 38], db: -27, sing(s, r, k) {
      const n = 4 + Math.floor(r.uni() * 4), p = r.range(0.27, 0.36), two = r.uni() < 0.4; for (let i = 0; i < n; i++) { const t = i * p; s.add(t, 0.05, 6000 * k, 6400 * k, 0.5); if (two) s.add(t + 0.06, 0.045, 6100 * k, 6350 * k, 0.45); s.add(t + (two ? 0.12 : 0.075), 0.12, 4080 * k, 3880 * k, 0.9); }
    } },
    // Hiyodori, the bulbul: loud and squeaky, never quite regular.
    hiyodori: { every: [9, 24], dist: [16, 55], db: -24, sing(s, r, k) {
      const n = 1 + Math.floor(r.uni() * 4); let t = 0; for (let i = 0; i < n; i++) { const d = r.range(0.17, 0.27); s.add(t, d, r.range(2700, 3100) * k, r.range(2300, 2700) * k, r.range(0.7, 1), { arc: r.range(0.35, 0.6), pd: 0.55, am: 62, ad: 0.3 }); t += d + r.range(0.07, 0.24); }
    } },
    // Oruri, the blue flycatcher: unhurried clean whistles that walk down.
    oruri: { every: [8, 18], dist: [18, 60], db: -23, sing(s, r, k) {
      let t = 0, f = r.range(4100, 4700) * k; const n = 5 + Math.floor(r.uni() * 3); for (let i = 0; i < n; i++) { const d = r.range(0.17, 0.32); s.add(t, d, f, f * r.range(0.93, 1.02), 0.85, { arc: r.range(-0.05, 0.10), at: 0.22 }); t += d + r.range(0.02, 0.06); f *= r.pick([0.84, 0.89, 0.94, 1.12]); }
      if (r.uni() < 0.6) { s.add(t + 0.05, 0.07, 5400 * k, 5200 * k, 0.35, { am: 95, ad: 0.8 }); s.add(t + 0.15, 0.08, 5400 * k, 5100 * k, 0.35, { am: 95, ad: 0.8 }); }
    } },
    // Cuckoo from the other side of the valley.
    kakko: { every: [16, 38], dist: [120, 240], db: -9, sing(s, r, k) { const n = 3 + Math.floor(r.uni() * 4), p = r.range(1.18, 1.32); for (let i = 0; i < n; i++) { s.add(i * p, 0.17, 662 * k, 640 * k, 0.8, { pd: 0.12, at: 0.25 }); s.add(i * p + 0.37, 0.27, 548 * k, 530 * k, 1, { pd: 0.12, at: 0.2 }); } } },
    // Kijibato, the turtle dove: two hoarse calls and two round ones.
    kijibato: { every: [14, 32], dist: [25, 80], db: -17, sing(s, r, k) {
      const n = 3 + Math.floor(r.uni() * 3); for (let i = 0; i < n; i++) { const t = i * 2.02; s.add(t, 0.24, 470 * k, 455 * k, 0.8, { am: 27, ad: 0.6, pd: 0.5 }); s.add(t + 0.42, 0.20, 474 * k, 455 * k, 0.75, { am: 27, ad: 0.6, pd: 0.5 }); s.add(t + 0.86, 0.17, 418 * k, 410 * k, 0.85, { at: 0.3 }); s.add(t + 1.16, 0.38, 408 * k, 392 * k, 1, { at: 0.3 }); }
    } },
    // Woodpecker drumming on a dead branch.
    kera: { every: [18, 46], dist: [35, 110], db: -13, sing(s, r, k) { const n = 13 + Math.floor(r.uni() * 7), p = 1 / r.range(17, 22); let t = 0; for (let i = 0; i < n; i++) { const u = i / (n - 1); s.add(t, 0.024, 1180 * k, 880 * k, 0.35 + 0.65 * Math.sin(Math.PI * (0.15 + 0.8 * u)), { nz: 0.35, at: 0.04 }); t += p * (1 - 0.22 * u); } } },
    karasu: { every: [22, 60], dist: [90, 220], db: -10, sing(s, r, k) { const n = 2 + Math.floor(r.uni() * 3); let t = 0; for (let i = 0; i < n; i++) { const d = r.range(0.32, 0.46); s.add(t, d, 560 * k, 470 * k, 0.9, { arc: 0.12, pd: 2.3, nz: 0.12, am: 71, ad: 0.25 }); t += d + r.range(0.22, 0.4); } } },
    // Higurashi, the evening cicada: "kana-kana-kana", slowing down at the end.
    higurashi: { every: [3, 11], dist: [16, 70], db: -21, sing(s, r, k) { const n = 26 + Math.floor(r.uni() * 18); let t = 0; for (let i = 0; i < n; i++) { const u = i / n, p = 1 / lerp(9.6, 6.4, u * u), a = Math.min(1, 0.15 + i / 6) * Math.min(1, (1 - u) * 2.6); s.add(t, p * 0.74, 4560 * k * (1 - 0.04 * u), 4180 * k * (1 - 0.05 * u), a, { am: 232, ad: 0.45, pd: 0.3, at: 0.14 }); t += p; } } },
    // Night: ural owl, bell cricket, tree cricket.
    fukuro: { every: [15, 34], dist: [50, 130], db: -10, sing(s, r, k) { const f = 348 * k; s.add(0, 0.36, f, f * 0.97, 0.8, { at: 0.3 }); s.add(0.62, 0.40, f, f * 0.96, 0.9, { at: 0.3 }); const t = 2.5; s.add(t, 0.20, f * 1.03, f, 0.6, { at: 0.3 }); s.add(t + 0.32, 0.18, f * 1.03, f, 0.65, { at: 0.3 }); s.add(t + 0.62, 0.22, f * 1.04, f, 0.7, { at: 0.3 }); s.add(t + 1.0, 0.72, f * 1.02, f * 0.93, 1, { at: 0.2, am: 13, ad: 0.12 }); } },
    suzumushi: { every: [1.5, 6], dist: [7, 26], db: -36, sing(s, r, k) { const n = 3 + Math.floor(r.uni() * 6); let t = 0; for (let i = 0; i < n; i++) { const d = r.range(0.85, 1.2); s.add(t, d, 4080 * k, 4140 * k, 0.9, { am: 31, ad: 0.96, at: 0.45 }); t += d + r.range(0.18, 0.35); } } },
    kantan: { every: [1, 5], dist: [10, 34], db: -35, sing(s, r, k) { s.add(0, r.range(7, 15), 2180 * k, 2200 * k, 0.9, { am: 16.5, ad: 0.8, at: 0.12 }); } },
    // Kajika frog at the creek: clear whistled trills.
    kajika: { every: [4, 13], dist: [12, 40], db: -26, sing(s, r, k) { const n = 5 + Math.floor(r.uni() * 7); let t = 0; for (let i = 0; i < n; i++) { const d = lerp(0.10, 0.17, i / n); s.add(t, d, 3150 * k, 3000 * k, 0.6 + 0.4 * Math.sin(Math.PI * i / n), { arc: 0.12, am: 38, ad: 0.35 }); t += d + 0.045; } } },
  };

  const ROSTER = {
    overcast: ['uguisu', 'shijukara', 'shijukara', 'hiyodori', 'oruri', 'kakko', 'kijibato', 'kera', 'karasu'],
    sun: ['uguisu', 'shijukara', 'shijukara', 'hiyodori', 'oruri', 'oruri', 'kijibato', 'kera'],
    golden: ['higurashi', 'higurashi', 'higurashi', 'higurashi', 'uguisu', 'hiyodori', 'kijibato', 'karasu'],
    mist: ['uguisu', 'uguisu', 'oruri', 'kijibato', 'kakko', 'shijukara', 'kera'],
    rain: ['kajika', 'kajika', 'hiyodori'],
    moon: ['fukuro', 'suzumushi', 'suzumushi', 'kantan', 'kajika'],
  };
  const CHORUS = { suzumushi: 1, kantan: 1, kajika: 1, higurashi: 1 }; // sing together and do not mind the car
  const ALIAS = { bedeckt: 'overcast', sonne: 'sun', nebel: 'mist', regen: 'rain', nacht: 'moon', night: 'moon', evening: 'golden' };

  class Wildlife {
    constructor(fs, seed = 5) {
      this.fs = fs; this.rand = new Rand(seed); this.singers = Array.from({ length: 7 }, (_, i) => new Singer(fs, seed + 31 * i)); this.buf = f64(128);
      this.animals = []; this.mood = ''; this.travel = 0; this.calm = 1; this.setMood('overcast');
    }
    setMood(id) { const m = ALIAS[id] || id; if (!ROSTER[m] || m === this.mood) return; this.mood = m; this.animals = ROSTER[m].map((name, i) => this.place({ name, wait: 0.8 + i * 1.3 + this.rand.uni() * 5 })); }
    place(a) { const r = this.rand, s = SPECIES[a.name]; a.pitch = 1 + 0.07 * r.bi(); a.dist = lerp(s.dist[0], s.dist[1], Math.pow(r.uni(), 0.8)); a.pan = r.bi() * 0.95; return a; }
    // speed moves the car through the forest, noise 0..1 is how loud the car is: birds fall silent and need a while to trust it again.
    run(L, R, SL, SR, n, speed, noise, forest, g0, g1) {
      const dt = n / this.fs, r = this.rand, quiet = 1 - noise; this.travel += speed * dt; this.calm += (quiet - this.calm) * dt * (quiet < this.calm ? 1.6 : 0.09);
      if (this.travel > 45) { this.travel = 0; this.place(r.pick(this.animals)); }
      for (const a of this.animals) {
        const chorus = CHORUS[a.name], shy = chorus ? 1 : 0.25 + 0.75 * this.calm; a.wait -= dt * shy * lerp(0.6, 1, forest); if (a.wait > 0) continue;
        const v = this.singers.find(s => !s.on), sp = SPECIES[a.name]; if (!v || !chorus && this.singers.filter(s => s.on && s.solo).length > 1) { a.wait = r.range(0.8, 3); continue; } // at most two birds at a time
        v.clear(); v.on = true; v.solo = !chorus; sp.sing(v, r, a.pitch); a.wait = r.range(sp.every[0], sp.every[1]) + v.f.t[v.n - 1];
        const near = Math.pow(10, sp.db / 20) * 8 / Math.max(6, a.dist) * r.range(0.75, 1), p = (a.pan + 1) * Math.PI / 4, wet = clamp(0.25 + a.dist / 70, 0, 1.5); // far animals reach us mostly through the forest
        v.gl = near * Math.cos(p) * 1.3; v.gr = near * Math.sin(p) * 1.3; v.sl = near * wet * (0.55 + 0.45 * Math.cos(p)); v.sr = near * wet * (0.55 + 0.45 * Math.sin(p)); v.cut = 1 - Math.exp(-TAU * 15000 / (1 + a.dist / 34) / this.fs);
      }
      const { buf } = this;
      for (const v of this.singers) {
        if (!v.on) continue; buf.fill(0); v.run(buf, n); let { lp } = v, g = g0; const dg = (g1 - g0) / n; const { gl, gr, sl, sr, cut } = v;
        for (let i = 0; i < n; i++) { g += dg; lp += (buf[i] * g - lp) * cut; L[i] += lp * gl; R[i] += lp * gr; SL[i] += lp * sl; SR[i] += lp * sr; }
        v.lp = lp;
      }
    }
  }
  return { Wildlife, SPECIES, Singer };
}
