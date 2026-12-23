// Turns the state of the four tyres into dust, spray, clods, chips, drops and swept leaves.
const SOIL = { // dust amount, clod amount, share of stones, share of wood and leaf chips
  dirt: { dust: 1.0, clods: 1.0, stones: 0.16, chips: 0.24 }, gravel: { dust: 0.8, clods: 1.1, stones: 0.70, chips: 0.08 }, litter: { dust: 0.16, clods: 0.9, stones: 0.04, chips: 0.60 }, grass: { dust: 0.22, clods: 0.7, stones: 0.04, chips: 0.25 },
  mud: { dust: 0.0, clods: 1.4, stones: 0.03, chips: 0.06 }, rock: { dust: 0.25, clods: 0.1, stones: 0.9, chips: 0.1 }, asphalt: { dust: 0.10, clods: 0, stones: 1, chips: 0 }, wood: { dust: 0.08, clods: 0, stones: 0, chips: 0 }, water: { dust: 0, clods: 0, stones: 0, chips: 0 },
};
const DUST = [0.215, 0.172, 0.142], SPRAY = [0.60, 0.57, 0.53], MUD = [0.30, 0.235, 0.18];
const SOILED = { dirt: 0.45, mud: 0.7, litter: 0.3, gravel: 0.2, grass: 0.2 }; // how brown the spray gets
const CLOD = 0, STONE = 1, DROP = 2, CHIP = 3;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const frac = x => x - Math.floor(x), gustAt = i => frac(Math.sin(i * 127.1) * 43758.5453);
/** Uneven ground: the tyre lifts dust in bursts, not in an even stream. 0..1, changes a few times per second. */
const gust = t => { const i = Math.floor(t), f = t - i, k = f * f * (3 - 2 * f); return gustAt(i) * (1 - k) + gustAt(i + 1) * k; };
const C = [0, 0, 0]; // colour of the puff that is being born

export class WheelFx {
  constructor(spec) {
    this.half = [spec.tyreWidthFront / 2, spec.tyreWidthRear / 2]; this.radius = [spec.wheelRadiusFront, spec.wheelRadiusRear];
    this.w = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, on: false, dust: 0, clod: 0, fine: 0 }));
  }
  reset() { for (const w of this.w) { w.on = false; w.dust = w.clod = w.fine = 0; } }

  /** out: { puffs, clods, crumbs, wheelP, wheelV }, wet 0..1 */
  update(dt, now, s, wet, r, out) {
    const [qx, qy, qz, qw] = s.quat, wv = s.angVel, fx = 2 * (qx * qz + qw * qy), fz = 1 - 2 * (qx * qx + qy * qy), fl = Math.hypot(fx, fz) || 1, hx = fx / fl, hz = fz / fl; // heading on the ground
    const speed = Math.hypot(s.vel[0], s.vel[2]);
    for (let i = 0; i < 4; i++) {
      const w = s.wheels[i], l = this.w[i], p = w.contactPoint, rear = i > 1 ? 1 : 0, soil = SOIL[w.surface] || SOIL.dirt, P = out.wheelP[i], V = out.wheelV[i];
      const cs = Math.cos(w.steer || 0), sn = Math.sin(w.steer || 0), tx = hx * cs + hz * sn, tz = hz * cs - hx * sn; // rolling direction
      const rx = p[0] - s.pos[0], rz = p[2] - s.pos[2], yaw = wv ? wv[1] : 0, vx = s.vel[0] + yaw * rz, vz = s.vel[2] - yaw * rx;
      const roll = (w.spinVel || 0) * this.radius[rear], ux = vx - tx * roll, uz = vz - tz * roll, slide = w.contact ? Math.hypot(ux, uz) : 0; // way of the rubber over the ground
      const slip = clamp((slide - 0.6) / 5), load = clamp((w.load || 3600) / 3600, 0, 1.6);
      P.set(p[0], p[1], p[2], w.contact && speed + slide > 1 ? clamp(0.10 + speed * (rear ? 0.026 : 0.012) + slip * 0.8) : 0);
      V.set(ux * 0.55 + vx * 0.10, 0.5 + slide * 0.12, uz * 0.55 + vz * 0.10, 0.35 + Math.min(2.6, slide * 0.22 + speed * 0.045));
      if (!w.contact || dt <= 0) { l.on = false; continue; }
      if (!l.on || Math.abs(p[0] - l.x) + Math.abs(p[2] - l.z) > 4) { l.x = p[0]; l.y = p[1]; l.z = p[2]; l.on = true; }
      const water = w.surface === 'water', dry = (1 - wet) ** 1.5, side = this.half[rear];

      // Dust: a low plume behind the rolling tyres, a real cloud only when they slide. In the wet the same tyres pull up spray.
      const veil = clamp((speed - 3) / 19) * (rear ? 1 : 0.4), cloud = slip * (0.5 + 0.5 * load) * (rear ? 1 : 0.6), mist = clamp((speed - 4) / 14) * (rear ? 1 : 0.5);
      l.dust += dt * (water ? (speed > 1.5 ? 24 : 0) : dry * soil.dust * (veil * 44 + cloud * 34) + wet * (mist * 26 + cloud * 18));
      while (l.dust >= 1) {
        l.dust -= 1; const f = r(), born = now - dt * (1 - f), x = l.x + (p[0] - l.x) * f + (r() - 0.5) * side, z = l.z + (p[2] - l.z) * f + (r() - 0.5) * side, y = l.y + (p[1] - l.y) * f, tint = 0.86 + 0.28 * r();
        if (water || wet > 0.5) {
          const k = water ? 1 : Math.max(mist, cloud) * wet, soiled = water ? 0 : SOILED[w.surface] || 0; for (let c = 0; c < 3; c++) C[c] = SPRAY[c] + (MUD[c] - SPRAY[c]) * soiled;
          out.puffs.add(x - tx * 0.25, y + 0.14 + 0.16 * r(), z - tz * 0.25, vx * 0.36 + ux * 0.15 + (r() - 0.5) * 1.5, (0.7 + 2.0 * r()) * k, vz * 0.36 + uz * 0.15 + (r() - 0.5) * 1.5, born, 0.7 + 0.7 * r(), 0.16 + 0.1 * r(), 1.0 + 0.8 * r(), (water ? 0.24 : 0.15) * (0.4 + 0.6 * k) * (0.3 + 0.8 * r()) * (0.35 + 1.4 * gust(born * 9 + i * 31.7)), r(), C, 2.8);
        } else {
          const k = cloud / (cloud + veil * 0.55 + 1e-3), g = gust(born * 9 + i * 31.7), burst = 0.12 + 2.1 * g * g * g, spread = 1.3 + 2.4 * cloud; for (let c = 0; c < 3; c++) C[c] = DUST[c] * tint;
          out.puffs.add(x - tx * 0.25, y + 0.09 + 0.09 * r(), z - tz * 0.25, vx * (0.30 - 0.12 * k) + ux * 0.22 * k + (r() - 0.5) * spread, 0.15 + (0.35 + cloud) * (0.35 * r() + 1.0 * g * r()), vz * (0.30 - 0.12 * k) + uz * 0.22 * k + (r() - 0.5) * spread, born,
            0.8 + 0.7 * r() + 1.1 * cloud * r(), 0.38 + 0.20 * r(), (0.95 + 0.55 * veil + 0.60 * cloud) * (0.55 + 0.45 * r() + 0.45 * g), (0.030 * veil + 0.105 * cloud) * (0.4 + 1.1 * r()) * burst, r(), C, 2.3 - 0.7 * cloud);
        }
      }

      // Bodies: the tread rips clods loose and throws them along its own way over the ground.
      const rip = slip * load, rate = soil.clods + soil.stones * 0.5;
      l.clod += dt * rate * (clamp((speed - 3) / 25) * 3 + rip * 34) * (water ? 0 : 1); l.fine += dt * (water ? speed * 26 : soil.clods * (clamp((speed - 4) / 20) * (14 + wet * 60) + rip * 190));
      while (l.clod >= 1) { l.clod -= 1; const q = r(), chip = q > 1 - soil.chips; this.throwOne(out.clods, now, dt, l, p, tx, tz, vx, vz, ux, uz, slide, speed, side, r, chip ? CHIP : q < soil.stones ? STONE : CLOD, chip ? 0.005 + 0.010 * r() * r() : 0.005 + 0.013 * r() * r() + 0.007 * rip * r(), chip ? 1.5 : 0.35, 5 + 3 * r()); }
      while (l.fine >= 1) { l.fine -= 1; const drop = water || r() < wet * 0.75, chip = !drop && r() < soil.chips; this.throwOne(out.crumbs, now, dt, l, p, tx, tz, vx, vz, ux, uz, slide, speed, side, r, drop ? DROP : chip ? CHIP : CLOD, chip ? 0.003 + 0.004 * r() : 0.0016 + 0.0036 * r() * r(), drop ? 0.9 : 1.6, drop ? 0.9 : 1.6 + r()); }
      l.x = p[0]; l.y = p[1]; l.z = p[2];
    }
  }

  throwOne(pool, now, dt, l, p, tx, tz, vx, vz, ux, uz, slide, speed, side, r, kind, size, drag, life) {
    const f = r(), across = (r() - 0.5) * 2, e = r() * r(), k = 0.25 + 0.6 * r(), up = 0.5 + (0.35 + 0.28 * slide + 0.06 * speed) * (0.35 + 1.1 * r());
    const x = l.x + (p[0] - l.x) * f + tz * across * side - tx * 0.09, z = l.z + (p[2] - l.z) * f - tx * across * side - tz * 0.09, fan = 0.35 + 0.12 * slide + 0.03 * speed;
    pool.add(x, p[1] + 0.025, z, ux * k + vx * (0.04 + 0.12 * e) + tz * across * fan + (r() - 0.5) * fan, Math.min(up, 4.6), uz * k + vz * (0.04 + 0.12 * e) - tx * across * fan + (r() - 0.5) * fan, now - dt * (1 - f), life, size, drag, r(), kind);
  }
}
