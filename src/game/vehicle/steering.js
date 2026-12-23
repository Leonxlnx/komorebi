// Driver input smoothing, speed-sensitive steering and the countersteer aid.
import { slipForShare } from './tyre.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Soft dead zone: zero slope at the edge, so the aid fades in without a kink.
function beyond(x, dead) {
  const a = Math.abs(x) - dead;
  if (a <= 0) return 0;
  return Math.sign(x) * (a * a) / (a + dead);
}

export class Steering {
  constructor(tune, wheelbase) {
    this.t = tune.steering; this.aids = tune.aids; this.g = tune.gravity; this.wheelbase = wheelbase;
    this.reset();
  }

  reset() {
    this.input = 0.0;   // smoothed driver input, -1..1
    this.rate = 0.0;
    this.angle = 0.0;   // road wheel angle in radians, positive = left
    this.throttle = 0.0; this.brake = 0.0; this.hand = 0.0;
  }

  // Keys jump between 0 and 1. They pass a rate limit and a soft follower, analogue sticks only the follower.
  filterSteer(h, target, speed) {
    const t = this.t, digital = target === 0 || target === 1 || target === -1;
    const s = clamp(Math.abs(speed) / t.keyRateSpeed, 0, 1);
    let limit = digital ? t.keyRate[0] + (t.keyRate[1] - t.keyRate[0]) * s : t.padRate;
    if (target * this.input < 0 || Math.abs(target) < Math.abs(this.input)) limit *= t.returnBoost;
    const wanted = clamp((target - this.input) * t.follow, -limit, limit);
    this.rate += (wanted - this.rate) * h * t.smooth / (1 + h * t.smooth);
    this.input = clamp(this.input + this.rate * h, -1, 1);
  }

  // Pedals move at a finite speed. The drivetrain gets the smoothed positions back.
  filterPedals(h, drive, input) {
    drive.drive = this.throttle += clamp(drive.drive - this.throttle, -12 * h, 6.5 * h);
    drive.brake = this.brake += clamp(drive.brake - this.brake, -14 * h, 8 * h);
    this.hand += clamp(clamp(input.handbrake || 0, 0, 1) - this.hand, -10 * h, 14 * h);
  }

  // The full input asks for the cornering grip that is there: kinematic angle for that curve plus a share of the peak slip angle.
  // Slip follows the inverse tyre curve, so the side force grows linearly with the input at every speed.
  update(h, input, motion, aids) {
    const t = this.t, speed = motion.forward, v = Math.max(Math.abs(speed), 0.1);
    this.filterSteer(h, clamp(input.steer || 0, -1, 1), speed);
    // A little lead makes the nose answer at once without raising the final angle.
    const x = clamp(this.input + t.lead * this.rate, -1, 1);
    const curve = Math.atan(this.wheelbase * motion.frontGrip * this.g / (v * v));
    const slip = motion.frontPeak * t.slipShare;
    const range = clamp(curve + slip, t.minAngle, t.lowSpeedAngle);
    const share = Math.sign(x) * slipForShare(0.96 * Math.abs(x)) / slipForShare(0.96);
    const linear = clamp(curve / (curve + slip), 0, 1);
    let angle = range * (linear * x + (1 - linear) * share);

    const a = this.aids, fade = clamp((speed - 3) / 5, 0, 1) * aids.countersteer;
    angle -= fade * a.counterGain * beyond(motion.drift + a.counterLead * motion.driftRate, a.counterDead);
    angle = clamp(angle, -t.lowSpeedAngle * 1.1, t.lowSpeedAngle * 1.1);
    // The rack itself cannot jump.
    this.angle += clamp(angle - this.angle, -9 * h, 9 * h);
  }
}
