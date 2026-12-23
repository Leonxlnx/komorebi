// Naturally aspirated V12 as a small gas-dynamics model, not a wavetable.
// Each cylinder releases a blowdown pulse and a pumping hump into its own primary pipe. The pipes are waveguides (forward and backward line)
// that meet in 3-into-1 collectors, then a Y-piece, a main pipe with amplitude dependent speed of sound (this steepens loud pulses: the metallic
// scream at high load), a silencer chamber with exhaust flap and a tail pipe that radiates the derivative of the flow.
// Formants therefore move with temperature and load like in the real thing. The intake adds up the suction of all inlet valves per bank and
// sends it through tuned runners, a plenum and a duct.
//
// Speed: the primaries and collectors are longer than SUB samples, so each pipe can run SUB samples ahead in its own tight loop.
export function engineDsp(lib) {
  const { TAU, clamp, lerp, smooth, num, dbToGain, pole, f64, table, Rand, Svf } = lib;
  const SUB = 32, CYL = 12, CYCLE = 720;
  const EX_OPEN = 252, IN_FROM = 226, IN_OPEN = 248;              // cam timing in crank degrees after exhaust valve opening
  // Tables run in firing order. Odd entries belong to the right bank.
  const PRIMARY = [0.830, 0.845, 0.815, 0.855, 0.838, 0.822, 0.848, 0.826, 0.820, 0.840, 0.834, 0.850]; // metres
  const STRENGTH = [1.06, 1.04, 0.96, 0.93, 1.03, 1.08, 0.95, 0.925, 1.04, 1.075, 0.94, 0.91]; // one collector per bank breathes better: order 1.5, the growl below the firing note
  const SECONDARY = [0.520, 0.552, 0.530, 0.566];                    // two per bank, slightly unequal on purpose: the 1.5 order growl
  const MAIN = [2.05, 2.17], CHAMBER = [0.36, 0.41], TAIL = [0.52, 0.47], RUNNER = [0.300, 0.326], DUCT = [0.62, 0.70];
  const A2 = 1.75, AM = 2.6, AT = 2.5;                            // pipe areas relative to one primary
  const PN = 256, PM = PN - 1, LN = 1024, LM = LN - 1, BIG = 1 << 20;
  const GEARS = [17.5, 17.5, 13.2, 10.4, 8.6, 7.2, 6.2, 5.6];

  const BD_N = 2048, BD_SPAN = 24, BD = new Float64Array(BD_N + 2), HUMP = new Float64Array(1026), PUMP = new Float64Array(1026);
  for (let i = 0; i < BD_N + 2; i++) { const x = i / BD_N * BD_SPAN; BD[i] = Math.pow(x, 1.2) * Math.exp(1.2 * (1 - x)) * 0.8 + 0.2 * x / 3 * Math.exp(1 - x / 3); }
  for (let i = 0; i < 1026; i++) { const t = Math.min(1, i / 1024); HUMP[i] = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.92)), 2); PUMP[i] = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 1.6); }

  const SN = 8192, SINE = new Float64Array(SN), TURN = SN / TAU; for (let i = 0; i < SN; i++) SINE[i] = Math.sin(i / SN * TAU);

  // Listener perspective per camera. ex/in/mech are layer gains, boom is structure-borne low end, air is the top end left over by distance.
  const VIEW = {
    chase: { ex: 1.0, in: 0.34, mech: 0.07, boom: 0.26, air: 9500, width: 0.62, bounce: 0.42, send: 0.16 },
    cockpit: { ex: 1.02, in: 1.42, mech: 0.26, boom: 0.60, air: 7500, width: 0.80, bounce: 0.12, send: 0.07 },
    cinematic: { ex: 0.55, in: 0.29, mech: 0.035, boom: 0.16, air: 8000, width: 0.50, bounce: 0.50, send: 0.30 },
  };
  const LEVEL = [[600, 27], [1000, 27], [1500, 24.2], [2000, 23], [2600, 19.4], [3500, 16.5], [5000, 13.3], [6800, 13.4], [8500, 12.3]]; // makes up in dB for the quiet far field at low revs
  const QUIET = 8; // idle and coasting come closer in dB, like for an ear that adapts. Without it the engine drowns in tyre noise as soon as the foot lifts
  const VIEW_KEYS = Object.keys(VIEW.chase);
  const lines = (count, len) => Array.from({ length: count }, () => f64(len));

  class EngineCore {
    constructor(fs, seed = 71) {
      this.fs = fs; this.rand = new Rand(seed); this.seed = seed * 7919 | 1;
      this.t = { rpm: 0, throttle: 0, gear: 1, speed: 0 };
      this.rpm1 = 0; this.rpm = 0; this.load = 0; this.thr = 0; this.heat = 0.2; this.flap = 0; this.lift = QUIET; this.on = 0; this.over = 0;
      this.wob = 0; this.wobT = 0; this.wobGoal = 0; this.cranking = false;
      this.x = f64(CYL); this.jit = f64(CYL).fill(-3); this.amp = f64(CYL).fill(1); this.fire = f64(CYL);
      for (let k = 0; k < CYL; k++) this.x[k] = (CYCLE - (k * 60 + (k & 1 ? 2 : 0))) % CYCLE; // the banks fire 62 / 58 degrees apart
      this.pf = lines(CYL, PN); this.pb = lines(CYL, PN); this.pl = f64(CYL); 
      this.sf = lines(4, LN); this.sb = lines(4, LN);
      this.bank = [0, 1].map(b => ({ mf: f64(LN), mb: f64(LN), cf: f64(LN), cb: f64(LN), tf: f64(LN), tb: f64(LN), duct: f64(LN), r0: f64(PN), r1: f64(PN), l0: 0, l1: 0, noise: 0, damp: 0, c1: 0, c2: 0, end: 0, vel: 0, dl: 0, dv: 0,
        jet: new Svf(fs, 1700 + b * 200, 0.55), hiss: new Svf(fs, 2300 + b * 300, 0.8), air: new Svf(fs, 9000, 0.6), boom: new Svf(fs, 105 + b * 13, 1.4),
        form: [[290 + b * 35, 2.6], [610 - b * 50, 3.0], [1180 + b * 110, 2.4]].map(([f, q]) => new Svf(fs, f, q)), late: 0, ground: 0, rumble: 0, dc: 0, gb: f64(256), xb: f64(64) }));
      this.mechF = [[2150, 9], [3420, 11], [5230, 12], [7650, 9]].map(([f, q]) => new Svf(fs, f, q));
      this.w = 0; this.crank = 0; this.trans = 0; this.starter = 0; this.starterF = 0; this.tick = 0; this.tickE = 0; this.slow = 0; this.scale = fs / 520;
      this.shape = { width: 0, pump: 0, suck: 0, scatter: 0, timing: 0 };
      this.pops = Array.from({ length: 6 }, () => ({ on: false, t: 0, tau: 1, amp: 0, tail: 1, bank: 0 }));
      this.popHeat = 0; this.popWait = 0.1; this.cut = 1; this.cutT = 0; this.bark = 0; this.blip = 0; this.limiter = 0; this.ign = -1; this.wasRunning = false; this.gainNow = 0;
      this.view = { ...VIEW.chase }; this.viewNow = { ...VIEW.chase };
      // Scratch buffers of one sub-block.
      this.dx = f64(SUB); this.sc = f64(SUB); this.kf = lines(CYL, SUB); this.grp = lines(4, SUB); this.inV = lines(2, SUB);
      this.so = lines(4, SUB); this.mo = lines(2, SUB); this.eo = lines(2, SUB); this.io = lines(2, SUB); this.nz = lines(2, SUB); this.pp = lines(2, SUB); this.me = f64(SUB); this.tmp = f64(SUB); this.tmp2 = f64(SUB); this.mixL = f64(SUB); this.mixR = f64(SUB);
    }

    // Game state at frame rate. Everything audible is smoothed here, so uneven frames do no harm.
    set(s) {
      const rpm = clamp(num(s.rpm), 0, 12000), speed = Math.abs(num(s.speed)), throttle = clamp(num(s.throttle), 0, 1), running = rpm > 250;
      if (running && !this.wasRunning) {
        if (speed < 1 && throttle < 0.3) this.ign = 0; // cold start: starter motor, catch, flare
        else this.rpm1 = this.rpm = rpm;
      }
      this.wasRunning = running;
      const gear = s.gear ?? this.t.gear; if (gear !== this.t.gear) this.shift(this.t.gear, gear);
      Object.assign(this.t, { rpm, throttle, gear, speed });
      const v = VIEW[s.cameraMode] || VIEW.chase; for (const k of VIEW_KEYS) this.view[k] = v[k];
    }

    shift(from, to) {
      if (!(this.rpm > 1500) || from < 1 || to < 1) return;
      if (to > from) { this.cutT = 0.075; this.bark = 0.14 + 0.18 * this.thr; } // ignition cut, then the torque comes back with a crack
      else { this.blip = 0.2; this.popHeat = Math.max(this.popHeat, 0.35 * smooth(2500, 6000, this.rpm)); }
    }

    pop(amp, bank) {
      const p = this.pops.find(q => !q.on); if (!p) return;
      p.on = true; p.t = 0; p.amp = amp; p.bank = bank; p.tau = this.fs * this.rand.range(0.00022, 0.00050); p.tail = this.fs * this.rand.range(0.004, 0.013);
    }

    // Slow controls, once per block. Returns the rpm to follow.
    control(n) {
      const dt = n / this.fs, r = this.rand, t = this.t, rate = 1 / dt;
      let target = t.rpm, thr = t.throttle;
      if (this.ign >= 0) { // the starter turns the crank at 260 rpm with compression lope, the engine catches after 0.75 s and flares
        this.ign += dt; const a = this.ign;
        target = a < 0.75 ? 250 + 40 * Math.sin(a * 58) : a < 1.02 ? lerp(300, 2350, smooth(0.75, 1.02, a)) : lerp(2350, t.rpm, smooth(1.05, 2.1, a));
        this.cranking = a < 0.75; if (a > 0.75 && a < 1.15) thr = 0.42;
        if (a > 2.1 || t.speed > 1.5 || t.throttle > 0.25) { this.ign = -1; this.cranking = false; }
      }
      this.on += ((t.rpm > 100 ? 1 : 0) - this.on) * pole(0.06, rate);
      this.blip = Math.max(0, this.blip - dt); if (this.blip > 0) thr = Math.max(thr, 0.55);
      if (this.cutT > 0) { this.cutT -= dt; this.cut = 0; if (this.cutT <= 0) { this.cut = 1; this.pop(this.bark, 0); this.pop(this.bark * 0.8, 1); } }
      this.limiter += dt; const limited = this.rpm > 8470 && thr > 0.5 && (this.limiter % 0.066) < 0.030; // rev limiter: ignition skips in short bursts
      const lifted = this.thr - thr;
      // Unburnt fuel cracks in the exhaust after a real pull. A short tap on the pedal leaves the pipes too cold for it.
      if (lifted > 0.02 && this.rpm > 3000 && this.blip === 0) this.popHeat = Math.min(1, this.popHeat + lifted * dt / 0.034 * smooth(3000, 7000, this.rpm) * smooth(0.45, 0.8, this.heat));
      this.thr += (thr - this.thr) * pole(thr > this.thr ? 0.022 : 0.034, rate);
      if (this.thr > 0.25) this.popHeat *= 1 - dt * 8;
      this.popHeat *= Math.exp(-dt / 0.85);
      this.over = smooth(1500, 2400, this.rpm) * smooth(0.10, 0.02, this.thr);
      const torque = 0.80 + 0.24 * smooth(1500, 6200, this.rpm) - 0.06 * smooth(7600, 8800, this.rpm);
      const want = this.cranking ? 0 : Math.max(Math.pow(this.thr, 0.75) * torque, 0.15 * (1 - this.over)) * this.cut * (limited ? 0 : 1);
      this.load += (want - this.load) * pole(0.012, rate);
      const quiet = QUIET * (1 - smooth(0.06, 0.7, this.load)); this.lift += (quiet - this.lift) * pole(quiet > this.lift ? 0.16 : 0.03, rate);
      this.heat += (clamp(0.12 + 0.62 * this.load + 0.34 * this.rpm / 8500, 0, 1.1) - this.heat) * pole(0.45, rate);
      this.flap += (smooth(0.18, 0.62, this.thr) * smooth(1700, 3600, this.rpm) * 0.75 + smooth(3600, 6000, this.rpm) * 0.25 - this.flap) * pole(0.11, rate);
      this.wobT -= dt; if (this.wobT <= 0) { this.wobT = r.range(0.08, 0.26); this.wobGoal = r.gauss() * lerp(0.011, 0.0012, smooth(900, 2600, this.rpm)); } // idle hunting
      this.wob += (this.wobGoal - this.wob) * pole(0.09, rate);
      if (this.popHeat > 0.03 && this.thr < 0.2) { // afterfire while coasting: random single cracks and short rolls
        this.popWait -= dt * (1 + 12 * this.popHeat);
        if (this.popWait <= 0) { this.popWait = r.uni() < 0.45 ? r.range(0.25, 0.7) : 0.5 + r.expo(); this.pop((0.040 + 0.065 * Math.min(4, r.expo())) * (0.35 + this.popHeat), r.uni() < 0.5 ? 0 : 1); }
      }
      const vk = pole(0.12, rate); for (const k of VIEW_KEYS) this.viewNow[k] += (this.view[k] - this.viewNow[k]) * vk;
      for (const b of this.bank) b.air.set(this.viewNow.air, 0.6);
      return target;
    }

    process(L, R, SL, SR, n) {
      const target = this.control(n);
      if (this.on < 1e-4 && this.t.rpm < 100) return;
      const T = lerp(620, 1190, this.heat), scale1 = this.fs / (20.045 * Math.sqrt(T)), rn = clamp(this.rpm / 8500, 0, 1.1);
      const g1 = dbToGain(table(LEVEL, this.rpm) + this.lift) * this.on, dScale = (scale1 - this.scale) / n, dg = (g1 - this.gainNow) / n;
      this.bank[0].jet.set(900 + 2600 * rn, 0.5); this.bank[1].jet.set(1000 + 2750 * rn, 0.5);
      for (let o = 0; o < n; o += SUB) this.sub(L, R, SL, SR, o, Math.min(SUB, n - o), target, rn, dScale, dg);
      this.scale = scale1; this.gainNow = g1;
    }

    sub(L, R, SL, SR, off, n, target, rn, dScale, dg) {
      const { fs, dx, sc, grp, inV, nz, load } = this;
      { // crank speed and pipe temperature per sample
        const kr = pole(0.020, fs), inv = 6 / fs * (1 + this.wob); let { rpm1, rpm, scale, seed } = this; const n0 = nz[0], n1 = nz[1];
        for (let i = 0; i < n; i++) {
          rpm1 += (target - rpm1) * kr; rpm += (rpm1 - rpm) * kr; dx[i] = rpm * inv; scale += dScale; sc[i] = scale;
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0; n0[i] = seed * 4.6566e-10; seed = (Math.imul(seed, 1664525) + 1013904223) | 0; n1[i] = seed * 4.6566e-10;
        }
        this.rpm1 = rpm1; this.rpm = rpm; this.scale = scale; this.seed = seed;
      }
      for (let g = 0; g < 4; g++) grp[g].fill(0); for (let b = 0; b < 2; b++) inV[b].fill(0);
      const idle = 1 - smooth(950, 2600, this.rpm), c = this.shape; // valve events, shared by all cylinders
      c.width = 1 / (8.5 + 6.5 * rn) * (BD_N / BD_SPAN); c.pump = (0.10 + 0.30 * rn) * (0.55 + 0.45 * load); c.suck = 0.30 * this.over; c.scatter = lerp(0.035, 0.15, Math.max(idle, this.over * 0.8)); c.timing = 0.8 * lerp(0.7, 2.2, idle);
      for (let k = 0; k < CYL; k++) this.cylinder(k, n);
      this.pulses(n);
      this.collectors(0, n, rn); this.collectors(1, n, rn);
      this.silencer(0, n); this.silencer(1, n);
      this.intake(0, n, rn); this.intake(1, n, rn);
      this.mechanics(n, rn);
      this.listen(L, R, SL, SR, off, n, dg);
      this.w = (this.w + n) & (BIG - 1);
    }

    // One cylinder: exhaust valve, primary pipe, intake valve.
    cylinder(k, n) {
      const { dx, sc, rand } = this, w0 = this.w + BIG, pf = this.pf[k], pb = this.pb[k], out = this.kf[k], gr = this.grp[(k & 1) * 2 + ((k >> 1) & 1)], iv = this.inV[k & 1], len = PRIMARY[k];
      const { width, pump, suck, scatter, timing } = this.shape, hEx = 1024 / EX_OPEN, hIn = 1024 / IN_OPEN;
      let x = this.x[k], jit = this.jit[k], amp = this.amp[k], fire = this.fire[k], pl = this.pl[k];
      for (let i = 0; i < n; i++) {
        x += dx[i];
        if (x >= CYCLE) { // new cycle: combustion strength and timing scatter a little, as in every real engine
          x -= CYCLE; fire = this.load * STRENGTH[k] * Math.max(0.1, 1 + scatter * rand.gauss()); amp = 1 + 0.05 * rand.gauss(); jit = Math.min(0, -3.2 + timing * rand.gauss());
        }
        const a = x + jit, w = w0 + i; let u = 0, refl = 0.95;
        if (a > 0 && a < EX_OPEN) {
          const q = a * width, qi = q | 0, b = qi < BD_N ? BD[qi] + (BD[qi + 1] - BD[qi]) * (q - qi) : 0;
          const h = a * hEx, hi = h | 0, open = PUMP[hi] + (PUMP[hi + 1] - PUMP[hi]) * (h - hi);
          // Without combustion the cylinder is below pipe pressure when the valve opens: the pulse turns into a suction gulp (overrun burble).
          u = (fire - suck) * b + pump * amp * open; refl = 0.95 - 0.42 * open;
        }
        const p = w - len * sc[i], pi = p | 0, fr = p - pi, j0 = pi & PM, j1 = (pi + 1) & PM;
        pl += (pb[j0] + (pb[j1] - pb[j0]) * fr - pl) * 0.62; pf[w & PM] = u + refl * pl;
        const f = pf[j0] + (pf[j1] - pf[j0]) * fr; out[i] = f; gr[i] += f;
        const ia = a - IN_FROM; if (ia > 0 && ia < IN_OPEN) { const h = ia * hIn, hi = h | 0; iv[i] += (HUMP[hi] + (HUMP[hi + 1] - HUMP[hi]) * (h - hi)) * amp; }
      }
      this.x[k] = x; this.jit[k] = jit; this.amp[k] = amp; this.fire[k] = fire; this.pl[k] = pl;
    }

    // Afterfire enters behind the collectors, so it rings in the same pipes as the engine.
    pulses(n) {
      this.pp[0].fill(0); this.pp[1].fill(0);
      for (const p of this.pops) {
        if (!p.on) continue; const out = this.pp[p.bank], nz = this.nz[p.bank], tau = 1 / p.tau, k = Math.exp(-1 / p.tail); let e = p.amp * 0.5 * Math.exp(-p.t / p.tail);
        for (let i = 0; i < n; i++) { const z = p.t++ * tau; out[i] += (z < 14 ? p.amp * 2.6 * z * Math.exp(1 - z) : 0) + nz[i] * e; e *= k; }
        if (p.t > p.tail * 7) p.on = false;
      }
    }

    // 3-into-1 collectors, Y-piece and main pipe of one bank.
    collectors(b, n, rn) {
      const { sc, load } = this, w0 = this.w + BIG, B = this.bank[b], kJ1 = 2 / (3 + A2), kJ2 = 2 / (2 * A2 + AM), nz = this.nz[b], pop = this.pp[b], mo = this.mo[b];
      for (let c = 0; c < 2; c++) {
        const id = b * 2 + c, sf = this.sf[id], sb = this.sb[id], g = this.grp[id], so = this.so[id], len = SECONDARY[id], k0 = c * 2 + b, f0 = this.kf[k0], f1 = this.kf[k0 + 4], f2 = this.kf[k0 + 8], b0 = this.pb[k0], b1 = this.pb[k0 + 4], b2 = this.pb[k0 + 8];
        for (let i = 0; i < n; i++) {
          const w = w0 + i, p = w - len * sc[i], pi = p | 0, fr = p - pi, j0 = pi & LM, j1 = (pi + 1) & LM, back = sb[j0] + (sb[j1] - sb[j0]) * fr, pj = kJ1 * (g[i] + A2 * back), m = w & PM;
          b0[m] = (pj - f0[i]) * 0.985; b1[m] = (pj - f1[i]) * 0.985; b2[m] = (pj - f2[i]) * 0.985; sf[w & LM] = pj - back; so[i] = sf[j0] + (sf[j1] - sf[j0]) * fr;
        }
      }
      const { mf, mb } = B, s0 = this.so[b * 2], s1 = this.so[b * 2 + 1], q0 = this.sb[b * 2], q1 = this.sb[b * 2 + 1], len = MAIN[b];
      const steep = 30 * smooth(0.12, 1.0, load) * (0.45 + 0.55 * rn), turb = 0.035 + 0.045 * load, lp = lerp(0.46, 0.86, this.flap);
      let { noise, damp } = B;
      for (let i = 0; i < n; i++) {
        const w = w0 + i; let p = w - len * sc[i], pi = p | 0, fr = p - pi;
        const back = mb[pi & LM] + (mb[(pi + 1) & LM] - mb[pi & LM]) * fr, a0 = s0[i], a1 = s1[i], pm = kJ2 * (A2 * (a0 + a1) + AM * back);
        q0[w & LM] = (pm - a0) * 0.985; q1[w & LM] = (pm - a1) * 0.985;
        const flow = pm - 2 * back, rough = flow * flow; noise += (nz[i] - noise) * 0.35; // flow speed drives turbulence
        mf[w & LM] = pm - back + noise * turb * rough / (1 + 0.5 * rough) + pop[i];
        // Loud parts of the wave travel faster and catch up with the quiet parts in front: shock fronts, brassy edge.
        const lin = mf[pi & LM] + (mf[(pi + 1) & LM] - mf[pi & LM]) * fr;
        p += clamp(lin * steep, -40, 60); pi = p | 0; fr = p - pi;
        damp += (mf[pi & LM] + (mf[(pi + 1) & LM] - mf[pi & LM]) * fr - damp) * lp; mo[i] = damp;
      }
      B.noise = noise; B.damp = damp;
    }

    // Crossover, silencer chamber with flap, tail pipe and radiation of one bank.
    silencer(b, n) {
      const { sc, load, flap } = this, w0 = this.w + BIG, B = this.bank[b], { mb, cf, cb, tf, tb } = B, own = this.mo[b], other = this.mo[1 - b], out = this.eo[b], tmp = this.tmp, vel_ = this.tmp2;
      const AC = lerp(7.5, 3.1, flap), kC1 = 2 / (AM + AC), kC2 = 2 / (AC + AT), loss = lerp(0.72, 0.93, flap), lp = lerp(0.24, 0.78, flap), lc = CHAMBER[b], lt = TAIL[b];
      let { c1, c2, end, vel } = B;
      for (let i = 0; i < n; i++) {
        const w = w0 + i, m = w & LM, mi = own[i] * 0.76 + other[i] * 0.24;
        let p = w - lc * sc[i], pi = p | 0, fr = p - pi, j0 = pi & LM, j1 = (pi + 1) & LM; const cBack = cb[j0] + (cb[j1] - cb[j0]) * fr, cFwd = cf[j0] + (cf[j1] - cf[j0]) * fr;
        p = w - lt * sc[i]; pi = p | 0; fr = p - pi; j0 = pi & LM; j1 = (pi + 1) & LM; const tBack = tb[j0] + (tb[j1] - tb[j0]) * fr, tFwd = tf[j0] + (tf[j1] - tf[j0]) * fr;
        const p1 = kC1 * (AM * mi + AC * cBack), p2 = kC2 * (AC * cFwd + AT * tBack);
        mb[m] = (p1 - mi) * 0.93; c1 += (p1 - cBack - c1) * lp; cf[m] = c1 * loss; c2 += (p2 - cFwd - c2) * lp; cb[m] = c2 * loss; tf[m] = p2 - tBack;
        end += (tFwd - end) * 0.55; tb[m] = -0.84 * end; const v = tFwd + 0.84 * end; out[i] = (v - vel) * 3.1; vel = v; vel_[i] = v; // the far field follows the change of flow
      }
      B.c1 = c1; B.c2 = c2; B.end = end; B.vel = vel;
      tmp.fill(0); B.jet.addBand(this.nz[1 - b], tmp, 0.12 * (0.35 + 0.65 * load + 0.25 * this.over), n);
      const nz = this.nz[b], deep = 0.19 * smooth(500, 5200, this.rpm); let { rumble } = B; // the gas stream itself: hiss at the pipe edge and a deep, irregular rumble
      for (let i = 0; i < n; i++) { const a = Math.abs(vel_[i]); rumble += (nz[i] - rumble) * 0.014; out[i] += (tmp[i] * Math.sqrt(a) + rumble * deep) * a; }
      B.rumble = rumble;
    }

    // Runners, plenum, throttle body and duct of one bank.
    intake(b, n, rn) {
      const B = this.bank[b], flow = this.inV[b], out = this.io[b], tmp = this.tmp, { duct, r0: ra, r1: rb } = B, throat = 0.07 + 0.93 * Math.pow(this.thr, 1.15), w0 = this.w + BIG;
      const d = DUCT[b] / 345 * this.fs * 2, di = Math.floor(d), fr = 1 - (d - di), gq = 0.16 * throat * (0.45 + 0.55 * rn); let { dl, dv, l0, l1 } = B;
      const d0 = RUNNER[0] / 345 * this.fs * 2 | 0, d1 = RUNNER[1] / 345 * this.fs * 2 | 0;
      tmp.fill(0); B.hiss.addBand(this.nz[b], tmp, 0.05 * throat * rn, n);
      for (let i = 0; i < n; i++) {
        const w = w0 + i, q = flow[i] * 0.5; l0 += (ra[(w - d0) & PM] - l0) * 0.45; l1 += (rb[(w - d1) & PM] - l1) * 0.45; const y0 = -q - 0.78 * l0, y1 = -q - 0.78 * l1; ra[w & PM] = y0; rb[w & PM] = y1;
        const r1 = duct[(w - di - 1) & LM], r0 = duct[(w - di) & LM]; dl += (r1 + (r0 - r1) * fr - dl) * 0.5;
        const v = (y0 + y1) * gq + tmp[i] * flow[i] - 0.62 * dl; duct[w & LM] = v; tmp[i] = v; out[i] = (v - dv) * 0.9; dv = v;
      }
      B.dl = dl; B.dv = dv; B.l0 = l0; B.l1 = l1; B.form[0].addBand(tmp, out, 0.9, n); B.form[1].addBand(tmp, out, 0.75, n); B.form[2].addBand(tmp, out, 0.55, n);
    }

    // Valve gear, injectors, timing drive, gearbox, starter motor.
    mechanics(n, rn) {
      const { me, tmp, dx, nz, rand, fs } = this, speed = this.t.speed, tickA = lerp(0.020, 0.075, rn), w1 = 0.010 * smooth(1200, 7500, this.rpm) * (0.5 + 0.5 * this.load);
      const wt = speed * GEARS[clamp(this.t.gear | 0, 0, 7)] * 5.2 / fs * TAU, a1 = (this.t.gear < 0 ? 0.03 : 0.006) * smooth(this.t.gear < 0 ? 0.3 : 3, this.t.gear < 0 ? 4 : 25, speed) * (0.4 + 0.6 * this.load);
      let { crank, trans, tick, tickE, slow, starter, starterF } = this;
      me.fill(0);
      for (let i = 0; i < n; i++) {
        tick += dx[i]; if (tick > 30) { tick -= 30 * (0.93 + 0.14 * rand.uni()); tickE = tickA * (0.4 + 0.9 * rand.uni()); }
        tickE *= 0.985; tmp[i] = nz[0][i] * tickE;
      }
      for (const f of this.mechF) f.addBand(tmp, me, 1, n);
      for (let i = 0; i < n; i++) {
        crank += dx[i]; slow += (nz[1][i] - slow) * 0.004; trans += wt; const cr = crank * (SN / 360), tr = trans * TURN;
        me[i] += w1 * (1 + 6 * slow) * (SINE[cr * 21 & SN - 1] + 0.6 * SINE[cr * 34 + 900 & SN - 1] + 0.35 * SINE[cr * 55 + 2500 & SN - 1]) + a1 * (1 + 5 * slow) * (SINE[tr & SN - 1] + 0.45 * SINE[tr * 2 + 520 & SN - 1]);
        if (this.cranking) { const c = SINE[cr * 6 & SN - 1]; starterF += (780 + 14 * c - starterF) * 0.0004; starter += starterF / fs * TAU; me[i] += (0.010 * Math.sin(starter + 0.9 * Math.sin(starter * 2)) + 0.11 * slow * Math.sin(starter * 1.49)) * (0.65 + 0.45 * c) + tmp[i] * 0.6 + 0.030 * nz[0][i] * (0.45 + 0.55 * c); }
      }
      if (!this.cranking) starterF = 0; if (crank > 36000) crank -= 36000; if (trans > 6283.185307) trans -= 6283.185307179586; if (starter > 6283.185307) starter -= 6283.185307179586;
      this.crank = crank; this.trans = trans; this.tick = tick; this.tickE = tickE; this.slow = slow; this.starter = starter; this.starterF = starterF;
    }

    // Both banks at the ears: the far bank a little later and darker, plus the bounce from the soft ground.
    listen(L, R, SL, SR, off, n, dg) {
      const V = this.viewNow, w0 = this.w + BIG, far = 1 - V.width * 0.72, me = this.me, mix = [this.mixL, this.mixR], tmp = this.tmp;
      for (let b = 0; b < 2; b++) { const x = this.bank[b].xb, e = this.eo[b]; for (let i = 0; i < n; i++) x[(w0 + i) & 63] = e[i]; }
      for (let b = 0; b < 2; b++) {
        const B = this.bank[b], own = this.eo[b], cross = this.bank[1 - b].xb, i0 = this.io[b], i1 = this.io[1 - b], y = mix[b], gb = B.gb, dc = b ? 11 : 13, dg_ = b ? 36 : 31, vex = V.ex, vin = V.in, bounce = V.bounce; let { late, ground } = B;
        for (let i = 0; i < n; i++) {
          const w = w0 + i; late += (cross[(w - dc) & 63] - late) * 0.5; const v = (own[i] + late * far) * vex + (i0[i] + i1[i] * 0.4) * vin; gb[w & 255] = v;
          ground += (gb[(w - dg_) & 255] - ground) * 0.35; y[i] = v + ground * bounce;
        }
        B.late = late; B.ground = ground; for (let i = 0; i < n; i++) tmp[i] = y[i]; B.boom.lowpass(tmp, n);
        for (let i = 0; i < n; i++) y[i] += tmp[i] * V.boom * 2 + me[i] * V.mech; B.air.lowpass(y, n);
      }
      for (let b = 0; b < 2; b++) {
        const y = mix[b], out = b ? R : L, snd = b ? SR : SL, send = V.send; let dc = this.bank[b].dc, g = this.gainNow;
        for (let i = 0; i < n; i++) { g += dg; let v = y[i] * g; dc += (v - dc) * 0.0018; v -= dc; v /= Math.sqrt(1 + 0.3 * v * v); out[off + i] += v; snd[off + i] += v * send; }
        this.bank[b].dc = dc;
      }
      this.gainNow += dg * n;
    }
  }
  return EngineCore;
}
