// V12, clutch, 7-speed gearbox, limited slip differential and brakes.
// Clutch, differential and brakes are friction constraints: each step computes the torque that would remove the speed
// difference completely and limits it to what the part can carry. That stays stable at any stiffness.

const RPM = 30 / Math.PI;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Drivetrain {
  constructor(tune, wheelRadius) {
    this.e = tune.engine; this.g = tune.gearbox; this.tractionBand = tune.aids.tractionBand; this.radius = wheelRadius;
    this.table = new Float64Array(96); // torque every 100 rpm
    const c = tune.engine.curve;
    for (let i = 0; i < 96; i++) {
      let k = 0; while (k < c.length - 2 && c[k + 1][0] <= i * 100) k++;
      this.table[i] = lerp(c[k][1], c[k + 1][1], clamp((i * 100 - c[k][0]) / (c[k + 1][0] - c[k][0]), 0, 1));
    }
    this.reset(0);
  }

  reset(speed) {
    this.roadSpeed = speed;
    this.gear = 1;                     // -1 reverse, 0 neutral, 1..7
    while (this.gear < this.g.ratios.length && this.rpmAt(speed, this.gear) > 6000) this.gear++;
    this.omega = Math.max(this.e.idle, this.rpmAt(speed, this.gear)) / RPM; // crank speed, rad/s
    this.shiftTimer = 0.0; this.shiftDir = 0; this.hold = 0.0; this.manualHold = 0.0;
    this.cut = 0.0;                    // rev limiter cut time left
    this.limited = 0.0;                // time spent in the limiter
    this.settled = 0.0;                // time since the last automatic upshift
    this.sporty = 0.0;                 // slow memory of the driving style for the automatic
    this.reverseWait = 0.0;
    this.drive = 0.0; this.brake = 0.0; // pedal positions after the reverse logic
    this.load = 0.0;                   // engine torque share for sound, -1..1
    this.traction = 0.0;               // share of throttle taken away by traction control
    this.locked = true;                // clutch without slip
    this.wasUp = false; this.wasDown = false;
  }

  get rpm() { return this.omega * RPM; }
  ratio(gear) { return gear > 0 ? this.g.ratios[gear - 1] * this.g.final : gear < 0 ? -this.g.reverse * this.g.final : 0; }
  rpmAt(speed, gear) { return Math.abs(speed / this.radius * this.ratio(gear)) * RPM; }

  shift(dir) {
    const next = this.gear + dir;
    if (next > this.g.ratios.length || next < 1) return false;
    if (dir < 0 && this.gear > 1 && this.rpmAt(this.roadSpeed, next) > this.e.redline) return false;
    this.gear = next; this.shiftDir = dir;
    this.shiftTimer = dir > 0 ? this.g.upTime : this.g.downTime;
    this.hold = this.g.minHold;
    return true;
  }

  // Pedals and gear choice from the driver input and the motion of the car.
  control(h, input, motion) {
    const throttle = clamp(input.throttle || 0, 0, 1), brake = clamp(input.brake || 0, 0, 1), up = !!input.gearUp, down = !!input.gearDown;
    const auto = input.autoGears !== false, speed = motion.forward;
    this.roadSpeed = speed;
    this.shiftTimer = Math.max(0, this.shiftTimer - h); this.hold = Math.max(0, this.hold - h); this.manualHold = Math.max(0, this.manualHold - h);
    const pressUp = up && !this.wasUp, pressDown = down && !this.wasDown;
    this.wasUp = up; this.wasDown = down;
    this.drive = throttle; this.brake = brake;

    if (auto) this.autoReverse(h, throttle, brake, speed, (input.handbrake || 0) > 0.5);
    if (pressUp || pressDown) {
      this.manualHold = 2.5; // paddles override the automatic for a moment
      if (pressUp) { if (this.gear < 0) { if (speed > -1.5) this.gear = 1; } else this.shift(1); }
      else if (this.gear === 1) { if (!auto && speed < 1.5) this.gear = -1; }
      else if (this.gear > 1) this.shift(-1);
    }
    if (auto && this.gear > 0 && this.manualHold === 0) this.autoShift(h, motion);
    if (this.gear < 0) this.drive *= 1 - smooth(0.75 * this.g.reverseSpeed, this.g.reverseSpeed, -speed);
  }

  // Brake at standstill becomes reverse, throttle while rolling backwards becomes brake. With the handbrake on the car is parked:
  // the brake stays a brake.
  autoReverse(h, throttle, brake, speed, handbrake) {
    if (handbrake && Math.abs(speed) < 0.5) { if (this.gear < 0) this.gear = 1; this.reverseWait = 0; return; }
    if (this.gear > 0) {
      this.reverseWait = brake > 0.1 && throttle < 0.05 && speed < 0.5 ? this.reverseWait + h : 0;
      if (this.reverseWait > 0.18 || (brake > 0.1 && throttle < 0.05 && speed < -1)) { this.gear = -1; this.reverseWait = 0; }
      else if (throttle > 0.05 && speed < -0.8) { this.drive = 0; this.brake = Math.max(brake, throttle); }
    }
    if (this.gear < 0) {
      if (throttle > 0.05 && speed > -0.8) this.gear = 1;
      else { this.drive = throttle > 0.05 ? 0 : brake; this.brake = throttle; }
    }
  }

  autoShift(h, { forward: speed, slide }) {
    const g = this.g, demand = Math.max(this.drive, this.brake > 0.3 ? 0.75 : 0);
    this.sporty += (demand - this.sporty) * Math.min(1, h * (demand > this.sporty ? 6 : 0.35));
    this.limited = this.cut > 0 ? this.limited + h : Math.max(0, this.limited - 0.5 * h);
    this.settled += h;
    if (this.shiftTimer > 0 || this.hold > 0) return;
    const upAt = lerp(g.upshift[0], g.upshift[1], this.sporty), downAt = lerp(g.downshift[0], g.downshift[1], this.sporty);
    const road = this.rpmAt(speed, this.gear), rpm = this.rpm;
    // Spinning wheels alone do not justify the next gear, and a slide keeps its gear. Only a long stay in the limiter ends that.
    const wanted = rpm > upAt && road > lerp(0.62, 0.86, slide) * upAt, forced = this.limited > 0.45 && road > 0.5 * upAt;
    if ((wanted || forced) && this.brake < 0.1 && this.gear < g.ratios.length) { this.shift(1); this.settled = 0; this.limited = 0; }
    // Down once the wheels turn slowly enough, but never straight after an upshift unless the driver brakes.
    else if (this.gear > 1 && lerp(road, Math.max(road, rpm), slide) < downAt && (this.settled > 1 || this.brake > 0.1)) {
      if (this.rpmAt(speed, this.gear - 1) < lerp(5200, 7300, this.sporty)) this.shift(-1);
    }
  }

  engineTorque(throttle) {
    const e = this.e, rpm = this.rpm, i = clamp(rpm / 100, 0, 94.99), k = i | 0;
    const full = lerp(this.table[k], this.table[k + 1], i - k) * e.efficiency;
    const drag = e.friction + e.frictionPerRpm * rpm;
    // The first bit of pedal cancels the engine drag, so a trigger has no dead travel.
    let torque = full * throttle - drag * clamp(1 - throttle / e.dragPedal, 0, 1);
    if (rpm < e.idle && throttle < 0.3) torque += (e.idle - rpm) * 0.9 + drag;
    return torque;
  }

  // Updates crank and wheel speeds. rl, rr are the driven wheels.
  solve(h, rl, rr, handbrake, motion, aids) {
    const tractionAid = aids.traction, e = this.e, g = this.g, G = this.ratio(this.gear), dir = this.gear < 0 ? -1 : 1;
    const wheelRpm = 0.5 * (rl.omega + rr.omega) * G * RPM;

    // Traction control works on the driven wheel with more slip. Below 6 m/s it looks at the slip speed, a ratio means nothing there.
    const slip = Math.max(dir * rl.driveSlip / rl.peakLong, dir * rr.driveSlip / rr.peakLong);
    const over = clamp((slip - motion.tractionLimit) / this.tractionBand, 0, 0.92) * tractionAid;
    this.traction += (over - this.traction) * h / (h + (over > this.traction ? 0.012 : 0.05));
    // While the clutch still slips it is the clutch that gives way, and the engine holds its launch revs.
    let throttle = this.drive * (this.locked ? 1 - this.traction : 1 - smooth(g.launchRpm - 500, g.launchRpm + 300, this.rpm));

    this.cut = Math.max(0, this.cut - h);
    if (this.rpm > e.redline) this.cut = e.limiterCut;
    const shifting = this.shiftTimer > 0;
    if (this.cut > 0 || shifting) throttle = 0;

    let torque = this.engineTorque(throttle);
    // Engine drag control: no locked rear axle from lifting on loose ground.
    if (torque < 0) torque *= 1 - clamp((-slip - 0.35) / 0.5, 0, 1) * tractionAid;
    this.load += ((torque > 0 ? torque / 630 : torque / 130) - this.load) * Math.min(1, h * 40);

    if (shifting) {
      // Rev match: the crank runs to the speed of the new gear while the clutch is open.
      const target = clamp(wheelRpm, e.idle, e.redline) / RPM;
      this.omega += (target - this.omega) * h / (h + 0.026);
    } else this.omega = clamp(this.omega + h * torque / e.inertia, 300 / RPM, (e.redline + 250) / RPM);

    // Clutch capacity: full once both sides turn together, slipping when starting off, open for shifts, handbrake and a stop.
    let cap = 0;
    this.locked = true;
    if (!shifting && handbrake < 0.3 && G !== 0) {
      const rolling = smooth(e.idle, e.idle * 1.5, wheelRpm);
      if (rolling > 0 && Math.abs(this.rpm - wheelRpm) < 300) cap = g.clutchTorque * rolling;
      else {
        this.locked = false;
        cap = this.drive > 0.02 ? g.launchTorque * smooth(e.idle + 60, g.launchRpm + 400, this.rpm) * (1 - this.traction) : 380 * rolling;
      }
    }
    const il = rl.inertia + h * rl.radius * rl.slipSlope, ir = rr.inertia + h * rr.radius * rr.slipSlope;
    let wl = rl.omega - h * rl.forceLong * rl.radius / il, wr = rr.omega - h * rr.forceLong * rr.radius / ir;
    let clutch = 0;
    if (cap > 0) {
      const equal = (this.omega - G * 0.5 * (wl + wr)) / (h * (1 / e.inertia + 0.25 * G * G * (1 / il + 1 / ir)));
      clutch = clamp(equal, -cap, cap);
      this.omega -= h * clutch / e.inertia;
      wl += 0.5 * h * clutch * G / il; wr += 0.5 * h * clutch * G / ir;
    }
    const lock = g.diffPreload + g.diffLock * Math.abs(clutch * G);
    const across = clamp((wl - wr) / (h * (1 / il + 1 / ir)), -lock, lock);
    rl.omega = wl - h * across / il; rr.omega = wr + h * across / ir;
  }

  // Brake torque per wheel with ABS. Coulomb friction: it can stop the wheel but never turn it backwards.
  brakeWheel(h, w, torque, absAt, absBand, hand) {
    const release = clamp((Math.abs(w.slipLong) / w.peakLong - absAt) / absBand, 0, 0.96);
    const total = torque * (1 - release) + hand;
    if (total <= 0) return;
    const most = h * total / (w.inertia + h * w.radius * w.slipSlope);
    w.omega -= clamp(w.omega, -most, most);
  }
}
