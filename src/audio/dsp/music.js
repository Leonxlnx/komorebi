// "Komorebi", a slow piece for felt piano, koto and a warm pad. Harmony and themes are written out below, the performance is generated:
// order of sections, who plays the theme, left-out notes, ornaments, dynamics and timing change every time. It never loops audibly.
export function musicDsp(lib, inst) {
  const { TAU, clamp, midiToHz, pole, f64, Rand, Svf } = lib, { Pool, piano, koto, bowl } = inst;

  // One bar per entry: bass, inner voices (left hand and pad), melody as [beat, midi, length in beats].
  const bar = (bass, tones, line = []) => ({ bass, tones, line });
  const A = [
    bar(43, [50, 59, 66, 69], [[0, 71, 1], [1, 74, 1], [2, 78, 2]]),              // Gmaj9
    bar(45, [52, 59, 61, 69], [[0, 76, 1.5], [1.5, 73, 0.5], [2, 69, 2]]),        // A add9
    bar(42, [49, 57, 64, 68], [[0, 69, 1], [1, 73, 1], [2, 76, 2]]),              // F#m9
    bar(47, [54, 57, 61, 66], [[0, 74, 1.5], [1.5, 73, 0.5], [2, 66, 2]]),        // Bm9
    bar(40, [47, 55, 62, 66], [[0, 67, 1], [1, 71, 1], [2, 74, 1], [3, 78, 1]]),  // Em9
    bar(45, [52, 55, 59, 62], [[0, 76, 1.5], [1.5, 74, 0.5], [2, 71, 2]]),        // A9sus4
    bar(38, [45, 54, 61, 64], [[0, 69, 1], [1, 73, 0.5], [1.5, 76, 0.5], [2, 78, 2]]), // Dmaj9
    bar(38, [45, 54, 59, 64], [[2, 81, 0.5], [2.5, 78, 0.5], [3, 76, 1]]),        // D6/9
  ];
  const B = [
    bar(40, [47, 55, 62, 66], [[0, 71, 2], [2, 79, 2]]),                          // Em9
    bar(45, [52, 55, 62, 66], [[0, 78, 1.5], [1.5, 76, 0.5], [2, 74, 2]]),        // A13sus4
    bar(42, [50, 57, 61, 64], [[0, 73, 2], [2, 76, 1], [3, 78, 1]]),              // Dmaj9 / F#
    bar(43, [50, 59, 62, 66], [[0, 81, 3], [3, 78, 1]]),                          // Gmaj7
    bar(49, [55, 59, 64, 67], [[0, 79, 2], [2, 76, 2]]),                          // C#m7b5
    bar(42, [49, 58, 62, 64], [[0, 74, 2], [2, 73, 1], [3, 70, 1]]),              // F#7b13
    bar(47, [54, 57, 61, 62], [[0, 73, 2], [2, 74, 1], [3, 78, 1]]),              // Bm9
    bar(45, [54, 57, 62, 66], [[0, 71, 3]]),                                      // Bm / A
  ];
  const C = [
    bar(43, [50, 59, 62, 66], [[1, 71, 1], [2, 74, 1], [3, 78, 1]]),              // Gmaj7
    bar(43, [50, 58, 62, 64], [[0, 76, 2], [2, 74, 2]]),                          // Gm6
    bar(42, [50, 57, 62, 66], [[0, 74, 1.5], [1.5, 73, 0.5], [2, 69, 2]]),        // D / F#
    bar(47, [54, 57, 61, 66], [[0, 76, 2], [2, 75, 2]]),                          // B9, the theme moves from the fourth to the third
    bar(40, [47, 55, 62, 66], [[0, 74, 1], [1, 78, 1], [2, 79, 2]]),              // Em9
    bar(45, [52, 55, 59, 62], [[0, 76, 2], [2, 71, 2]]),                          // A9sus4
    bar(38, [45, 54, 61, 64], [[0, 78, 2], [2, 76, 1], [3, 69, 1]]),              // Dmaj9
    bar(38, [45, 54, 57, 64], []),
  ];
  const REST = [bar(43, [50, 59, 66, 69]), bar(45, [52, 59, 61, 69]), bar(43, [50, 59, 66, 69]), bar(38, [45, 54, 61, 64])];
  const NIGHT = [bar(47, [54, 57, 61, 62], [[0, 78, 2], [2, 74, 2]]), bar(43, [50, 59, 62, 66], [[0, 73, 1.5], [1.5, 74, 0.5], [2, 71, 2]]), bar(40, [47, 55, 62, 66], [[1, 67, 1], [2, 71, 2]]), bar(42, [49, 57, 59, 64], [[0, 73, 3], [3, 69, 1]])]; // Bm9 Gmaj7 Em9 F#m7sus
  const SECTIONS = { A, B, C, REST, NIGHT };
  const SCALE = [2, 4, 6, 7, 9, 11, 1]; // D major
  const stepBelow = m => { do m--; while (!SCALE.includes(m % 12)); return m; };
  const PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83];

  // bpm, transpose, chance that piano or koto takes a theme note, pad level, sequence of sections, bars of silence between rounds, overall level.
  const MOODS = {
    menu: { bpm: 60, key: 0, piano: 0.96, koto: 0.42, left: 1, pad: 1, order: ['REST', 'A', 'A', 'B', 'C', 'REST', 'A', 'B', 'C'], pause: 1, level: 1 },
    roam: { bpm: 54, key: 0, piano: 0.62, koto: 0.30, left: 0.55, pad: 0.8, order: ['REST', 'A', 'REST', 'C'], pause: 7, level: 0.68 },
    night: { bpm: 50, key: -2, piano: 0.55, koto: 0.45, left: 0.6, pad: 1, order: ['NIGHT', 'NIGHT', 'C', 'REST'], pause: 4, level: 0.62 },
    result: { bpm: 63, key: 0, piano: 1, koto: 0.55, left: 1, pad: 1, order: ['C', 'A', 'REST'], pause: 1, level: 0.9 },
  };
  const ALIAS = { title: 'menu', garage: 'menu', free: 'roam', drive: 'roam', moon: 'night', rain: 'night', finish: 'result' };

  const WT = 1024, WAVE = f64(WT + 1); // pad colour: a few soft harmonics
  for (let i = 0; i <= WT; i++) { const p = i / WT * TAU; WAVE[i] = Math.sin(p) + 0.27 * Math.sin(2 * p + 0.5) + 0.10 * Math.sin(3 * p + 1.1) + 0.045 * Math.sin(4 * p + 2) + 0.018 * Math.sin(5 * p); }

  class Pad {
    constructor(fs, rand) { this.fs = fs; this.rand = rand; this.v = Array.from({ length: 12 }, () => ({ env: 0, goal: 0, up: 0, midi: 0, p0: 0, p1: 0, i0: 0, i1: 0, pan: 0, lfo: 0, rate: 0 })); this.air = new Svf(fs, 1500, 0.7); this.lp = [0, 0]; this.nz = f64(128); this.tmp = f64(128); this.level = 0; }
    chord(notes, level) {
      const share = m => level * clamp(1 - (m - 48) * 0.036, 0.28, 0.95); // high notes stay in the background, also when they are held over from the last chord
      for (const v of this.v) v.goal = notes.includes(v.midi) ? share(v.midi) : 0;
      for (const m of notes) if (!this.v.some(v => v.midi === m && v.goal > 0)) {
        let best = this.v[0]; for (const v of this.v) if (v.env < best.env) best = v; const f = midiToHz(m) / this.fs * WT, r = this.rand;
        best.midi = m; best.env = 0; best.goal = share(m); best.i0 = f * (1 - 0.0016); best.i1 = f * (1 + 0.0016); best.p0 = r.uni() * WT; best.p1 = r.uni() * WT; best.pan = 0.35 * r.bi(); best.lfo = r.uni() * 6; best.rate = r.range(0.07, 0.19);
      }
    }
    run(L, R, n) {
      let sum = 0; const up = pole(1.7, this.fs / n), down = pole(1.9, this.fs / n);
      for (const v of this.v) {
        const e0 = v.env; v.env += (v.goal - v.env) * (v.goal > v.env ? up : down); if (v.env < 1e-5 && e0 < 1e-5) continue; sum += v.env; v.lfo += v.rate * TAU * n / this.fs;
        const m = 0.78 + 0.22 * Math.sin(v.lfo), de = (v.env - e0) / n, gl = m * (1 - v.pan) * 0.5, gr = m * (1 + v.pan) * 0.5, { i0, i1 } = v; let { p0, p1 } = v, e = e0;
        for (let i = 0; i < n; i++) { e += de; const a0 = p0 | 0, a1 = p1 | 0, x = (WAVE[a0] + (WAVE[a0 + 1] - WAVE[a0]) * (p0 - a0)) * e, y = (WAVE[a1] + (WAVE[a1 + 1] - WAVE[a1]) * (p1 - a1)) * e; L[i] += (x + 0.35 * y) * gl; R[i] += (y + 0.35 * x) * gr; p0 += i0; if (p0 >= WT) p0 -= WT; p1 += i1; if (p1 >= WT) p1 -= WT; }
        v.p0 = p0; v.p1 = p1;
      }
      if (sum < 1e-4) return; this.rand.fill(this.nz, n); this.tmp.fill(0); this.air.addBand(this.nz, this.tmp, sum * 0.012, n); let [a, b] = this.lp; const k = 1 - Math.exp(-TAU * 1100 / this.fs); // breath, then a mild low-pass
      for (let i = 0; i < n; i++) { a += (L[i] + this.tmp[i] - a) * k; b += (R[i] + this.tmp[i] * 0.8 - b) * k; L[i] = a; R[i] = b; } this.lp[0] = a; this.lp[1] = b;
    }
  }

  class MusicCore {
    constructor(fs, seed = 23) { this.fs = fs; this.rand = new Rand(seed); this.notes = new Pool(fs, 22, seed); this.pad = new Pad(fs, this.rand); this.pl = f64(128); this.pr = f64(128); this.nl = f64(128); this.nr = f64(128); this.playing = false; this.gain = 0; this.goal = 0; this.m = MOODS.menu; this.clock = 0; this.next = 0; this.section = -1; this.bar = 0; this.tag = 0; this.idle = true; this.round = 0; }
    play(mood) {
      const m = MOODS[ALIAS[mood] || mood] || MOODS.menu; if (this.playing && m === this.m) return;
      const change = this.playing || this.gain > 0.01; this.m = m; this.playing = true; this.goal = m.level; this.next = this.clock + (change ? 1.2 : 0.35); this.section = -1; this.bar = 0; this.round = 0; this.silence = 0; if (change) this.notes.damp(this.tag, 1.5);
    }
    stop() { this.playing = false; this.goal = 0; this.pad.chord([], 0); }

    // Plans one bar ahead of time. Everything a player would do by feel happens here.
    planBar(at) {
      const { m, rand: r } = this, beat = 60 / m.bpm;
      if (this.silence > 0) { this.silence--; if (this.silence === 0) this.pad.chord([], 0); return beat * 4; }
      if (this.section < 0 || this.bar >= this.cur.length) { this.section++; if (this.section >= m.order.length) { this.section = -1; this.round++; this.silence = m.pause; this.pad.chord([], 0); return beat * 4; } this.cur = SECTIONS[m.order[this.section]]; this.bar = 0; const q = r.uni(); this.lead = q < m.koto * 0.8 ? 'koto' : 'piano'; this.pattern = r.pick([0, 1, 2]); this.lift = r.uni() < 0.18 ? 12 : 0; this.arc = r.range(0.85, 1.05); }
      const b = this.cur[this.bar], last = this.bar === this.cur.length - 1, u = this.bar / this.cur.length, slow = last ? 1.16 : this.bar % 4 === 3 ? 1.06 : 1, len = beat * slow, k = m.key;
      const swell = (0.86 + 0.26 * Math.sin(Math.PI * (0.1 + 0.8 * u))) * this.arc, t0 = at - this.clock, hum = () => 0.011 * r.gauss();
      const later = t => Math.max(0, t0 + t);
      this.notes.damp(this.tag, 0.7); this.tag++; // pedal change
      this.pad.chord([b.bass + (b.bass < 43 ? 12 : 0), b.tones[0], b.tones[1], b.tones[2], b.tones[3]].map(x => x + k), 0.046 * m.pad);
      const play = (fn, t, midi, vel, o = {}) => { const v = this.notes.next(); fn(v, midi + k, clamp(vel, 0.12, 0.95), { delay: later(t), ...o }); v.tag = this.tag; return v; };

      // Left hand: bass, then a broken chord. Three patterns, notes drop out in the sparse moods.
      const T = b.tones, pat = [[[0, b.bass, 0.50], [0.5, T[0], 0.32], [1, T[1], 0.34], [1.5, T[2], 0.36], [2.5, T[1], 0.28], [3, T[3], 0.30]], [[0, b.bass, 0.50], [1, T[0], 0.32], [1.5, T[1], 0.33], [2, T[2], 0.35], [3, T[1], 0.27]], [[0, b.bass, 0.48], [0, T[0], 0.26], [1, T[1], 0.32], [2, T[2], 0.33], [2.5, T[3], 0.30], [3.5, T[1], 0.24]]][this.pattern];
      for (const [q, midi, vel] of pat) if (q === 0 || r.uni() < m.left * (last && q > 2 ? 0.3 : 0.93)) play(piano, q * len + hum() * 0.8, midi, vel * swell * (0.92 + 0.16 * r.uni()), { gain: 0.72 });

      // Theme.
      let prev = null;
      for (const [q, midi, dur] of b.line) {
        if (r.uni() > (this.lead === 'koto' ? Math.max(0.8, m.piano) : m.piano)) continue; const vel = (0.50 + 0.10 * (q === 0) + 0.004 * (midi - 72)) * swell * (0.93 + 0.14 * r.uni()), t = q * len + hum() + 0.012, note = midi + this.lift * (midi < 76);
        if (this.lead === 'koto') {
          const press = dur >= 2 && r.uni() < 0.35; play(koto, t, note, vel * 1.05, { gain: 0.80, press: press ? 0.0595 * (r.uni() < 0.6 ? 1 : 2) * 0.5 : 0, pressAt: 0.35 });
          if (dur >= 2 && r.uni() < 0.3) play(koto, t + 0.05 + 0.02 * r.uni(), note - 12, vel * 0.6, { gain: 0.7 });
          if (r.uni() < 0.35) play(piano, t + 0.004, note - 12, vel * 0.55, { gain: 0.8 });
        } else {
          if (prev !== null && dur >= 1.5 && r.uni() < 0.16) play(piano, t - 0.085, stepBelow(note), vel * 0.42, { gain: 0.9 }); // grace note
          play(piano, t, note, vel, { gain: 1 }); if (dur >= 2 && r.uni() < 0.25) play(piano, t + 0.008, note - 12, vel * 0.5, { gain: 0.9 });
        }
        prev = note;
      }
      // Koto answers in the gaps with a few pentatonic notes, falling like leaves.
      const sparse = b.line.length <= 1 || last; if (sparse && r.uni() < 0.35 + m.koto) {
        let i = Math.floor(r.range(5, 9)); const cnt = 3 + Math.floor(r.uni() * 4); let t = (b.line.length ? 2.2 : 0.6 + r.uni()) * len; for (let j = 0; j < cnt && t < 3.8 * len + (last ? 1 : 0); j++) { play(koto, t, PENTA[clamp(i, 0, 9)] + (r.uni() < 0.15 ? 12 : 0), (0.46 - 0.035 * j) * swell, { gain: 0.62, pan: 0.32, dark: 0.4 }); i -= r.pick([1, 1, 1, 2, -1]); t += len * r.pick([0.25, 0.5, 0.5, 0.75]) * (1 + 0.08 * j); }
      }
      if (this.bar === 0 && this.section % 2 === 0) { const v = this.notes.next(); bowl(v, midiToHz(50 + k), 0.30, { delay: later(0), gain: 0.34, pan: -0.3, t60: 7 }); v.tag = -1; }
      this.bar++; return len * 4;
    }

    process(L, R, SL, SR, n) {
      const { fs, pl, pr, nl, nr } = this; this.idle = !this.playing && this.gain < 1e-4; if (this.idle) return;
      const dt = n / fs; if (this.playing) while (this.next < this.clock + 0.12) this.next += this.planBar(this.next); this.clock += dt;
      const g0 = this.gain; this.gain += (this.goal - this.gain) * pole(this.goal > this.gain ? 0.5 : 0.9, 1 / dt); const dg = (this.gain - g0) / n;
      pl.fill(0); pr.fill(0); nl.fill(0); nr.fill(0); this.pad.run(pl, pr, n); this.notes.run(nl, nr, n);
      let g = g0; for (let i = 0; i < n; i++) { g += dg; const a = (nl[i] * 0.42 + pl[i]) * g, b = (nr[i] * 0.42 + pr[i]) * g; L[i] += a; R[i] += b; SL[i] += (nl[i] * 0.17 + pl[i] * 0.55) * g; SR[i] += (nr[i] * 0.17 + pr[i] * 0.55) * g; }
    }
  }
  return MusicCore;
}
