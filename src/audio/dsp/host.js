// Puts all cores together: takes messages from the game, renders six channels: dry L R, forest reverb send L R, hall reverb send L R.
export function hostDsp(lib, Engine, World, Music, Signals) {
  const { clamp, smooth, pole, f64 } = lib, BUS = ['engine', 'world', 'music', 'ui'], BLOCK = 128;
  const TRIM = { engine: 1.1, world: 1.05, music: 5.2, ui: 1.4 }; // layers are balanced for the default sliders 0.8, 0.7, 0.4, 0.8

  class Host {
    constructor(fs, only = null) {
      this.fs = fs; this.only = only; this.engine = new Engine(fs); this.world = new World(fs); this.music = new Music(fs); this.signals = new Signals(fs);
      this.mix = { engine: 1, world: 1, music: 1, ui: 1 }; this.gain = { engine: 1, world: 1, music: 1, ui: 1 }; this.paused = false; this.drive = 0; this.amb = 0; this.duck = 1; this.throttle = 0; this.rpm = 0; this.seen = false; this.night = false; this.stale = 0;
      this.buf = Array.from({ length: 4 }, () => f64(BLOCK));
    }
    message(m) {
      if (m.type === 'state') { const s = m.s; this.paused = !!s.paused; this.throttle = +s.throttle || 0; this.rpm = +s.rpm || 0; this.seen = true; this.stale = 0; this.night = s.condition === 'moon'; if (!this.paused) this.engine.set(s); this.world.set(this.paused ? { ...s, speed: 0, impact: 0, wheels: null } : s); }
      else if (m.type === 'mix') { for (const k of BUS) if (m.mix[k] != null) this.mix[k] = clamp(+m.mix[k] || 0, 0, 2); }
      else if (m.type === 'play') this.music.play(this.night && /roam|free|drive/.test(m.mood) ? 'night' : m.mood); else if (m.type === 'stop') this.music.stop();
      else if (m.type === 'shot') {
        if (m.name === 'impact') this.world.lastHit > 0.12 && this.world.impact(m.amount ?? 0.6); else if (m.name === 'gravelHit') this.world.floorStone(1.1 * (m.amount ?? 1), 0.6 * this.world.rand.bi()); else if (m.name === 'ignition') this.engine.ign = 0; else this.signals.play(m.name, m.amount ?? 1);
      }
    }
    // ch = six Float32Arrays, n at most 128.
    process(ch, n) {
      const rate = this.fs / n, [l, r, sl, sr] = this.buf; for (const c of ch) c.fill(0);
      this.stale += 1 / rate; const halt = this.paused || !this.seen || this.stale > 0.7; // no news from the game: do not hang on the last note
      this.drive += ((halt ? 0 : 1) - this.drive) * pole(0.09, rate); if (this.drive < 2e-4 && halt) this.drive = 0;
      this.amb += ((!this.seen ? 0 : halt ? 0.45 : 1) - this.amb) * pole(0.5, rate);
      const loud = smooth(1500, 6500, this.rpm) * (0.4 + 0.6 * this.throttle) * this.drive; this.duck += (1 - 0.35 * loud - this.duck) * pole(0.5, rate); // music steps back a little under a singing engine
      for (const bus of BUS) {
        const g0 = this.gain[bus], g1 = g0 + (this.mix[bus] * TRIM[bus] * (bus === 'engine' ? this.drive : bus === 'music' ? this.duck : 1) - g0) * pole(0.05, rate); this.gain[bus] = g1;
        if (this.only && this.only !== bus || g0 < 1e-4 && g1 < 1e-4) continue;
        l.fill(0); r.fill(0); sl.fill(0); sr.fill(0);
        if (bus === 'engine') this.engine.process(l, r, sl, sr, n); else if (bus === 'world') this.world.process(l, r, sl, sr, n, this.drive, this.amb); else if (bus === 'music') this.music.process(l, r, sl, sr, n); else this.signals.process(l, r, sl, sr, n);
        const o = bus === 'music' ? 4 : 2, d = (g1 - g0) / n, A = ch[0], B = ch[1], C = ch[o], D = ch[o + 1]; let g = g0;
        for (let i = 0; i < n; i++) { g += d; A[i] += l[i] * g; B[i] += r[i] * g; C[i] += sl[i] * g; D[i] += sr[i] * g; }
      }
    }
  }
  return Host;
}
