// Everything outside the engine: tyres on loose ground, slides, wind, suspension, impacts, rain, trees, creek and animals.
export function worldDsp(lib, inst, wild) {
  const { TAU, clamp, lerp, smooth, num, dbToGain, pole, f64, Rand, Svf } = lib, { Pool } = inst, { Wildlife } = wild;

  // Rolling noise per ground type. Three bands [Hz, dB RMS at 20 m/s], am = how lumpy it sounds,
  // then events per metre: stone ticks, crisp leaves, snapping twigs, hollow knocks, stones thrown against the car floor, water drops. slide = bands of a full slide in dB.
  const GROUND = {
    dirt:    { low: [130, -30], mid: [560, -35], high: [2600, -46], am: 0.50, stone: 1.1, leaf: 0, twig: 0.02, knock: 0, floor: 0.030, slide: [-29, -34, -44], squeal: 0 },
    gravel:  { low: [170, -30], mid: [850, -31], high: [3300, -36], am: 0.35, stone: 9.0, leaf: 0, twig: 0, knock: 0, floor: 0.20, slide: [-28, -31, -38], squeal: 0 },
    litter:  { low: [120, -33], mid: [980, -36], high: [3300, -40], am: 0.70, stone: 0.3, leaf: 6.0, twig: 0.40, knock: 0, floor: 0.02, slide: [-31, -35, -43], squeal: 0 },
    grass:   { low: [105, -34], mid: [640, -36], high: [3300, -42], am: 0.60, stone: 0.2, leaf: 3.0, twig: 0.05, knock: 0, floor: 0.01, slide: [-32, -37, -42], squeal: 0 },
    wood:    { low: [92, -28], mid: [330, -30], high: [1500, -45], am: 0.25, stone: 0.1, leaf: 0, twig: 0, knock: 3.6, floor: 0, slide: [-31, -34, -45], squeal: 0.5 },
    asphalt: { low: [180, -36], mid: [880, -33], high: [2300, -43], am: 0.12, stone: 0.12, leaf: 0, twig: 0, knock: 0, floor: 0.004, slide: [-34, -34, -44], squeal: 1 },
    mud:     { low: [108, -29], mid: [400, -34], high: [1700, -45], am: 0.80, stone: 0.3, leaf: 0, twig: 0, knock: 0, floor: 0.05, slide: [-28, -34, -45], squeal: 0, drop: 1.6 },
    water:   { low: [95, -31], mid: [720, -30], high: [3800, -32], am: 0.90, stone: 0.5, leaf: 0, twig: 0, knock: 0, floor: 0.02, slide: [-31, -32, -36], squeal: 0, drop: 9.0 },
  };
  const NAMES = { leaves: 'litter', leaf: 'litter', laub: 'litter', road: 'asphalt', rock: 'asphalt', stone: 'gravel', ford: 'water', bridge: 'wood', soil: 'dirt' };
  const KEYS = ['lf', 'lg', 'mf', 'mg', 'hf', 'hg', 'am', 'stone', 'leaf', 'twig', 'knock', 'floor', 's0', 's1', 's2', 'squeal', 'drop'], NK = KEYS.length;
  const VEC = {}; for (const k in GROUND) { const g = GROUND[k]; VEC[k] = Float64Array.of(g.low[0], dbToGain(g.low[1]), g.mid[0], dbToGain(g.mid[1]), g.high[0], dbToGain(g.high[1]), g.am, g.stone, g.leaf, g.twig, g.knock, g.floor, dbToGain(g.slide[0]), dbToGain(g.slide[1]), dbToGain(g.slide[2]), g.squeal, g.drop || 0); }

  // White noise at unit amplitude through a band-pass has this RMS. Dividing by it lets the tables above speak in plain dB.
  const bandRms = (f, q, fs) => 0.577 * Math.sqrt(Math.PI * f / q / fs);

  const SCRUB = 4200, AMBIENCE = 2.1; // the forest must be heard on small speakers while the car stands still

  // Many tiny decaying resonances: stones, leaves, drops, bubbles.
  class Grains {
    constructor(fs, count, rand) { this.fs = fs; this.rand = rand; this.v = Array.from({ length: count }, () => ({ on: false, y1: 0, y2: 0, c1: 0, c2: 0, r: 0, w: 0, rise: 1, e: 0, d: 0, l: 0, rr: 0, sl: 0, sr: 0, g: 0 })); this.k = 0; }
    // ring = decay time, crackle = length of the noise that excites it (0 = a single tap), rise = pitch change per block.
    add(freq, ring, amp, pan, send = 0, crackle = 0, rise = 1) {
      const v = this.v[this.k]; this.k = (this.k + 1) % this.v.length; const w = TAU * Math.min(freq, this.fs * 0.4) / this.fs, r = Math.exp(-1 / (ring * this.fs)), p = (clamp(pan, -1, 1) + 1) * Math.PI / 4, g = Math.sin(w);
      v.on = true; v.w = w; v.r = r; v.c1 = 2 * r * Math.cos(w); v.c2 = -r * r; v.rise = rise; v.y1 = crackle ? 0 : amp * g; v.y2 = 0; v.g = crackle ? amp * g * 0.9 : 0; v.e = crackle ? 1 : 0; v.d = crackle ? Math.exp(-1 / (crackle * this.fs)) : 0;
      v.l = Math.cos(p); v.rr = Math.sin(p); v.sl = v.l * send; v.sr = v.rr * send;
    }
    run(L, R, SL, SR, nz, n) {
      for (const v of this.v) {
        if (!v.on) continue; if (v.rise !== 1) { v.w *= v.rise; v.c1 = 2 * v.r * Math.cos(v.w); }
        const { c1, c2, l, rr, sl, sr, d, g } = v; let { y1, y2, e } = v;
        for (let i = 0; i < n; i++) { const y = c1 * y1 + c2 * y2 + (e > 1e-4 ? nz[i] * e * g : 0); e *= d; y2 = y1; y1 = y; L[i] += y * l; R[i] += y * rr; SL[i] += y * sl; SR[i] += y * sr; }
        v.y1 = y1; v.y2 = y2; v.e = e; if (e < 1e-3 && y1 * y1 + y2 * y2 < 2e-9) v.on = false;
      }
    }
  }

  class WorldCore {
    constructor(fs, seed = 9) {
      this.fs = fs; this.rand = new Rand(seed); this.grains = new Grains(fs, 44, this.rand); this.hits = new Pool(fs, 7, seed + 3); this.wild = new Wildlife(fs, seed + 11);
      this.s = { speed: 0, forest: 0.7, rain: 0, wind: 0.3, water: 0, waterPan: 0, cockpit: 0, loud: 0 }; this.now = { speed: 0, forest: 0.7, rain: 0, wind: 0.3, water: 0, waterPan: 0, cockpit: 0 };
      this.wheels = [0, 1, 2, 3].map(() => ({ vec: Float64Array.from(VEC.dirt), slip: 0, slipNow: 0, contact: 1, ref: 0, load: 0, last: 1, quiet: 0, wet: false }));
      const bank = (...f) => f.map(([a, q]) => new Svf(fs, a, q));
      this.side = [0, 1].map(k => ({ roll: bank([130, 0.8], [600, 0.8], [3000, 0.6]), slide: bank([470, 0.7], [1650, 0.8], [SCRUB, 0.6], [1040 + 45 * k, 16], [2110 + 60 * k, 14]), wind: bank([80, 0.5], [400, 0.5], [1450, 0.5], [4300, 0.6]), air: bank([230, 0.5], [600, 0.7], [3500 + 300 * k, 0.5]), rain: bank([1300, 0.4], [5600, 0.45]), creek: bank([820, 0.55], [2500, 0.6]),
        lump: 0, chat: 0, gust: 0, gustGoal: 0, gustT: 0, buff: 0, body: 1, edge: 1, bodyGoal: 1, edgeGoal: 1, patch: 0, nz: f64(128), nz2: f64(128), a: f64(128), b: f64(128), roll0: 0, slide0: 0, wind0: 0 }));
      this.debris = 0; this.spray = 0; this.lastHit = 1; this.breeze = 0.5; this.breezeGoal = 0.5; this.breezeT = 0; this.dry = [f64(128), f64(128)]; this.ambGain = 0; this.driveGain = 0;
    }

    set(s) {
      const t = this.s; t.speed = Math.min(120, Math.abs(num(s.speed))); t.forest = clamp(num(s.forest, 0.7), 0, 1); t.rain = clamp(num(s.rain), 0, 1); t.wind = clamp(num(s.wind, 0.3), 0, 1); t.water = clamp(num(s.water), 0, 1); t.waterPan = clamp(num(s.waterPan), -1, 1); t.cockpit = s.cameraMode === 'cockpit' ? 1 : 0;
      t.loud = clamp(smooth(1400, 6000, num(s.rpm)) * (0.35 + 0.65 * num(s.throttle)) + 0.4 * smooth(5, 25, t.speed), 0, 1);
      if (s.condition) this.wild.setMood(s.condition);
      if (s.wheels) for (let i = 0; i < 4; i++) {
        const w = this.wheels[i], q = s.wheels[i]; if (!q) continue; const v = VEC[NAMES[q.surface] || q.surface] || VEC.dirt;
        if (v === VEC.water && !w.wet && q.contact !== false && t.speed > 2) this.splash(clamp(t.speed / 22, 0.12, 1), i & 1 ? 0.4 : -0.4); w.wet = v === VEC.water;
        for (let k = 0; k < NK; k++) w.vec[k] += (v[k] - w.vec[k]) * 0.22;
        w.contact = q.contact === false ? 0 : 1; w.slip = clamp(num(q.slipping), 0, 1) * w.contact * clamp(0.35 + num(q.slideSpeed, 5.85) / 9, 0, 1.25);
        // Suspension: a sudden jump of the wheel load relative to its own average is a bump. Works in any unit.
        const load = num(q.load); if (load > 0) w.ref += (load - w.ref) * (w.ref ? 0.01 : 1); const rel = w.ref ? load / w.ref : 1, jump = rel - w.last; w.last += (rel - w.last) * 0.5; w.quiet -= 1;
        if (jump > 0.42 && rel > 1.35 && w.quiet < 0 && t.speed > 0.8) { this.thump(clamp((jump - 0.3) * 0.75, 0.06, 1), i & 1 ? 0.3 : -0.3); w.quiet = 7; }
      }
      const hit = num(s.impact); if (hit > 0.5 && this.lastHit > 0.12) this.impact(clamp(Math.pow(hit / 10, 0.75), 0.05, 1), s.impactKind !== 'ground');
    }

    thump(a, pan) {
      const v = this.hits.next(), r = this.rand, m = v.begin(0, a * (0.48 + 0.3 * this.now.cockpit)); v.pulse = Math.round(this.fs * 0.007);
      m.add(r.range(50, 62), 0.20, 0.40, pan * 0.4); m.add(r.range(88, 108), 0.13, 0.22, pan); m.add(r.range(150, 190), 0.08, 0.10, pan); if (this.now.cockpit > 0.5) m.add(r.range(520, 760), 0.05, 0.035, pan); v.noise(0.10, 0.012, 520, pan);
    }
    // Hit against a tree, rock or sign (solid) or the car floor on the ground. a = 0..1
    impact(a, solid = true) {
      this.lastHit = 0; const v = this.hits.next(), r = this.rand, m = v.begin(0, a * 0.72), k = r.range(0.92, 1.1); v.pulse = Math.round(this.fs * (solid ? 0.0022 : 0.005));
      const parts = solid ? [[58, 0.34, 0.60], [104, 0.24, 0.42], [187, 0.17, 0.28], [342, 0.13, 0.20], [611, 0.10, 0.15], [985, 0.08, 0.11], [1610, 0.055, 0.08], [2740, 0.035, 0.05]] : [[54, 0.26, 0.55], [92, 0.18, 0.36], [160, 0.12, 0.20], [420, 0.07, 0.08]];
      for (const [f, t, g] of parts) m.add(f * k * (1 + 0.03 * r.bi()), t * (0.7 + 0.5 * a), g, 0.4 * r.bi()); v.noise(solid ? 0.55 : 0.40, 0.035 + 0.05 * a, solid ? 2600 : 1100); this.debris = Math.max(this.debris, a);
    }
    // A wheel drives into the ford: a dull push, a sheet of spray, then falling drops.
    splash(a, pan) {
      const v = this.hits.next(), r = this.rand, m = v.begin(0, a * 0.55); v.pulse = Math.round(this.fs * 0.009);
      m.add(r.range(66, 84), 0.16, 0.34, pan * 0.4); m.add(r.range(130, 170), 0.10, 0.18, pan); v.noise(0.42, 0.10 + 0.10 * a, 3400, pan); this.spray = Math.min(1, this.spray + 0.6 * a);
    }
    // One stone against the car floor or wheel arch.
    floorStone(a, pan) { const r = this.rand, k = r.range(0.85, 1.25); this.grains.add(430 * k, 0.016, 0.085 * a, pan, 0.05); this.grains.add(1180 * k, 0.009, 0.075 * a, pan, 0.05); this.grains.add(2870 * k, 0.005, 0.045 * a, pan, 0.05); }

    process(L, R, SL, SR, n, drive, ambience) {
      const { fs, rand: r, s, now, grains } = this, dt = n / fs, k1 = pole(0.09, 1 / dt), k2 = pole(0.8, 1 / dt); this.lastHit += dt;
      now.speed += (s.speed - now.speed) * k1; now.cockpit += (s.cockpit - now.cockpit) * k1; for (const q of ['forest', 'rain', 'wind', 'water', 'waterPan']) now[q] += (s[q] - now[q]) * k2;
      const v = now.speed, cock = now.cockpit, fast = Math.min(1.8, Math.pow(v / 20, 1.0)) * smooth(0.15, 2.5, v), [dl, dr] = this.dry; dl.fill(0); dr.fill(0);
      // Slow breeze that everything in the trees follows.
      this.breezeT -= dt; if (this.breezeT < 0) { this.breezeT = r.range(1.2, 4.5); this.breezeGoal = clamp(0.45 + 0.5 * r.gauss(), 0, 1.5); } this.breeze += (this.breezeGoal - this.breeze) * dt * 0.7;
      const amb0 = this.ambGain, amb1 = ambience * AMBIENCE * (1 - 0.5 * smooth(4, 32, v)) * lerp(1, 0.8, cock), drv0 = this.driveGain, drv1 = drive; this.ambGain = amb1; this.driveGain = drv1;

      for (let b = 0; b < 2; b++) {
        const S = this.side[b], front = this.wheels[b], rear = this.wheels[b + 2], out = b ? dr : dl, { nz, nz2, a, b: tmp } = S, pan = b ? 0.55 : -0.55;
        r.fill(nz, n); r.fill(nz2, n);
        if (drv1 > 1e-3 || drv0 > 1e-3) {
          const mean = k => (front.vec[k] * front.contact + rear.vec[k] * rear.contact) * 0.5, any = Math.max(front.contact, rear.contact);
          // The lane changes every few metres: packed earth, a loose patch, a rut. Without this the tyres sound like a noise generator.
          S.patch -= v * dt; if (S.patch < 0) { S.patch = r.range(1.2, 8); S.bodyGoal = clamp(1 + 0.36 * r.gauss(), 0.4, 1.9); S.edgeGoal = clamp(1 + 0.45 * r.gauss(), 0.25, 2.1); }
          const near = Math.min(1, v * dt / 0.9); S.body += (S.bodyGoal - S.body) * near; S.edge += (S.edgeGoal - S.edge) * near;
          // Rolling: lumpy noise in three bands. The lump rate follows the distance travelled.
          const kl = clamp(TAU * (v / 0.55 + 0.5) / fs, 1e-5, 0.2), nl = 1 / Math.sqrt(kl / 6), am = mean(6); let { lump, chat } = S;
          if (fast > 1e-3 && any) {
            for (let i = 0; i < n; i++) { lump += (nz2[i] - lump) * kl; const q = 1 + am * lump * nl; a[i] = nz[i] * (q > 0 ? q : 0); } S.lump = lump;
            const bend = 0.72 + 0.28 * Math.min(2, v / 20), g = fast * 0.72, F = S.roll, f0 = Math.max(60, mean(0)), f1 = Math.max(100, mean(2) * bend), f2 = Math.max(500, mean(4) * bend);
            F[0].set(f0, 0.8); F[1].set(f1, 0.8); F[2].set(f2, 0.6); F[0].addBand(a, out, g * (0.5 + 0.5 * S.body) * mean(1) / bandRms(f0, 0.8, fs), n); F[1].addBand(a, out, g * S.body * mean(3) / bandRms(f1, 0.8, fs), n); F[2].addBand(a, out, g * S.edge * mean(5) * (1 + 0.9 * now.rain) / bandRms(f2, 0.6, fs), n);
          }
          // Sliding: rough scrub with chatter, on hard ground a soft squeal made of narrow noise bands, never a pure tone.
          for (const w of [front, rear]) w.slipNow += (w.slip - w.slipNow) * pole(w.slip > w.slipNow ? 0.05 : 0.12, 1 / dt);
          const sl = Math.min(1.2, Math.max(front.slipNow, rear.slipNow) * 0.7 + (front.slipNow + rear.slipNow) * 0.2);
          if (sl > 0.01) {
            const kc = TAU * 34 / fs, nc = 1 / Math.sqrt(kc / 6); for (let i = 0; i < n; i++) { chat += (nz[i] - chat) * kc; const q = 1 + 0.55 * chat * nc; a[i] = nz2[i] * (q > 0 ? q : 0); } S.chat = chat;
            const F = S.slide, g = 0.76 * Math.pow(sl, 0.8) * smooth(0.5, 5, v + 4 * sl), sq = mean(15) * g * smooth(0.35, 0.8, sl) * 0.03;
            F[0].addBand(a, out, g * mean(12) / bandRms(470, 0.7, fs), n); F[1].addBand(a, out, g * mean(13) / bandRms(1650, 0.8, fs), n); F[2].addBand(a, out, g * mean(14) / bandRms(SCRUB, 0.6, fs), n);
            if (sq > 1e-4) { F[3].addBand(nz, out, sq / bandRms(1040, 16, fs), n); F[4].addBand(nz, out, sq * 0.4 / bandRms(2110, 14, fs), n); }
          }
          // Single events along the way.
          const path = v * dt * (0.5 + 0.5 * any) * any + sl * dt * 8, busy = 1 + 1.5 * sl, loud = 0.35 + 0.65 * Math.min(1.4, v / 20), side = () => pan + 0.35 * r.bi();
          for (let e = r.expo(), N = mean(7) * path * busy * S.edge; e < N; e += r.expo()) grains.add(r.range(1500, 5800) * r.range(0.7, 1.1), r.range(0.0008, 0.0028), 0.13 * loud * Math.pow(r.uni(), 3) + 0.004, side(), 0.04);
          for (let e = r.expo(), N = mean(8) * path * busy * S.edge; e < N; e += r.expo()) grains.add(r.range(1900, 6400), 0.0006, 0.030 * loud * Math.pow(r.uni(), 2.2) + 0.002, side(), 0.03, r.range(0.004, 0.020));
          for (let e = r.expo(), N = mean(9) * path * busy; e < N; e += r.expo()) { const f = r.range(900, 2300), q = loud * r.range(0.04, 0.13), p = side(); grains.add(f, 0.004, q, p, 0.12); grains.add(f * 2.6, 0.002, q * 0.7, p, 0.10); }
          for (let e = r.expo(), N = mean(10) * path; e < N; e += r.expo()) grains.add(r.range(170, 430), r.range(0.012, 0.026), r.range(0.018, 0.055) * loud, side(), 0.10);
          for (let e = r.expo(), N = (mean(16) + 1.2 * now.rain * any) * path; e < N; e += r.expo()) grains.add(r.range(620, 3400), r.range(0.004, 0.014), 0.075 * loud * Math.pow(r.uni(), 2) + 0.003, side(), 0.08, 0, r.range(1.0, 1.05));
          if (v > 5) for (let e = r.expo(), N = mean(11) * path * (1 + 3 * sl); e < N; e += r.expo()) this.floorStone(loud * Math.pow(r.uni(), 1.6) * (0.55 + 0.45 * cock), side());
          // Air around the open cockpit.
          S.gustT -= dt; if (S.gustT < 0) { S.gustT = r.range(0.12, 0.7); S.gustGoal = 1 + 0.28 * r.gauss(); } S.gust += (S.gustGoal - S.gust) * dt * 5;
          const wg = 0.62 * Math.pow(v / 40, 2.1) * lerp(1, 2.8, cock) * S.gust; if (wg > 1e-3) { let { buff } = S; const kb = TAU * 9 / fs, nb = 1 / Math.sqrt(kb / 6), d = 0.25 + 0.25 * cock; for (let i = 0; i < n; i++) { buff += (nz2[i] - buff) * kb; const q = 1 + d * buff * nb; tmp[i] = nz[i] * (q > 0 ? q : 0); } S.buff = buff; const W = S.wind, hi = Math.min(1.6, 0.6 + v / 60); W[0].addBand(tmp, out, wg * 0.0150 / bandRms(80, 0.5, fs), n); W[1].addBand(tmp, out, wg * 0.0170 / bandRms(400, 0.5, fs), n); W[2].addBand(tmp, out, wg * hi * 0.0105 / bandRms(1450, 0.5, fs), n); W[3].addBand(tmp, out, wg * hi * 0.0042 / bandRms(4300, 0.6, fs), n); }
        }
        // Trees, creek, rain. Left and right get the breeze a moment apart.
        const amb = b ? R : L; tmp.fill(0); const bz = 0.12 + 1.35 * (b ? this.breeze : this.breezeLate ?? this.breeze) * (0.4 + now.wind), wind = Math.pow(now.wind, 1.3), A = S.air;
        A[0].addBand(nz2, tmp, 0.0022 / bandRms(230, 0.5, fs), n); A[1].addBand(nz2, tmp, (0.0008 + 0.013 * wind * bz) * (0.5 + 0.5 * now.forest) / bandRms(600, 0.7, fs), n); A[2].addBand(nz, tmp, (0.0010 + 0.016 * wind * bz) * (0.35 + 0.65 * now.forest) / bandRms(3500, 0.5, fs), n);
        if (now.water > 0.02 || v < 12) { const wp = now.waterPan, cg = (0.0011 + 0.019 * now.water * now.water) * (b ? 1 + 0.6 * wp : 1 - 0.6 * wp); S.creek[0].addBand(nz, tmp, cg / bandRms(820, 0.55, fs), n); S.creek[1].addBand(nz2, tmp, cg * 0.7 / bandRms(2500, 0.6, fs), n); }
        if (now.rain > 0.005) { const rg = Math.pow(now.rain, 0.8); S.rain[0].addBand(nz2, tmp, 0.0072 * rg / bandRms(1300, 0.4, fs), n); S.rain[1].addBand(nz, tmp, 0.0074 * rg / bandRms(5600, 0.45, fs), n); }
        const da = (amb1 - amb0) / n; let g = amb0; for (let i = 0; i < n; i++) { g += da; amb[i] += tmp[i] * g; }
      }
      this.breezeLate = (this.breezeLate ?? this.breeze) + (this.breeze - (this.breezeLate ?? this.breeze)) * dt * 1.5;

      if (this.debris > 0.02) { for (let e = r.expo(), N = 260 * this.debris * dt; e < N; e += r.expo()) grains.add(r.range(900, 5200), r.range(0.001, 0.005), 0.16 * this.debris * r.uni(), r.bi() * 0.8, 0.15, r.uni() < 0.4 ? 0.006 : 0); this.debris *= Math.exp(-dt / 0.16); }
      if (this.spray > 0.02) { for (let e = r.expo(), N = 190 * this.spray * dt; e < N; e += r.expo()) grains.add(r.range(700, 4200), r.range(0.003, 0.012), 0.10 * this.spray * Math.pow(r.uni(), 2), r.bi() * 0.9, 0.15, 0, r.range(1.0, 1.05)); this.spray *= Math.exp(-dt / 0.38); }
      if (now.rain > 0.02) for (let e = r.expo(), N = 150 * now.rain * dt; e < N; e += r.expo()) { const big = r.uni() < 0.12; grains.add(big ? r.range(420, 1100) : r.range(1600, 5200), big ? 0.007 : 0.002, (big ? 0.035 : 0.020) * r.uni() * (1 + cock) * amb1, r.bi(), 0.10); }
      for (let e = r.expo(), N = (3 + 42 * now.water) * dt; e < N; e += r.expo()) grains.add(r.range(420, 1700), r.range(0.006, 0.020), (0.0016 + 0.020 * now.water) * r.uni() * amb1, clamp(now.waterPan + 0.5 * r.bi(), -1, 1), 0.3, 0, r.range(1.0, 1.035));
      grains.run(dl, dr, SL, SR, this.side[0].nz2, n); this.hits.run(dl, dr, n);
      const dd = (drv1 - drv0) / n; let g = drv0; const send = 0.05 + 0.05 * now.forest; for (let i = 0; i < n; i++) { g += dd; const x = dl[i] * g, y = dr[i] * g; L[i] += x; R[i] += y; SL[i] += x * send; SR[i] += y * send; }
      this.wild.run(L, R, SL, SR, n, v, s.loud, now.forest, amb0, amb1);
    }
  }
  return WorldCore;
}
