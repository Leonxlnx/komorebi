// Hard contacts of the car body: solid obstacles (trees, posts, rocks, walls) and the ground below the floor pan.
// Obstacles are solved as speculative contacts: the approach speed is limited to what still fits into the gap within one substep.
// So nothing can be tunnelled, at any speed, and the body never has to be pushed out of a trunk.

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const MAX = 7, CORNER = 0.55;

// Probe circles [x, z, r] in car space: the four corner arcs of the outline and three across the middle. Each asks a bit wider than
// the body, so that together they see everything around it. The nearest obstacle point of each probe is then tested against the outline.
const PROBES = [[0.44, 1.81, 0.55], [-0.44, 1.81, 0.55], [0.44, -1.75, 0.55], [-0.44, -1.75, 0.55], [0, 0.95, 0.99], [0, 0, 0.99], [0, -0.95, 0.99]];
const WIDER = 0.2;

export class Contacts {
  constructor(tune, spec, body, world) {
    this.t = tune.collision; this.body = body; this.world = world;
    this.half = spec.width / 2 - CORNER; this.front = spec.noseZ - CORNER; this.rear = spec.tailZ + CORNER;
    this.reach = Math.hypot(spec.width / 2, spec.noseZ);
    this.cgY = spec.cgHeight; this.cgZ = (spec.frontWeight - 0.5) * spec.wheelbase;
    this.out = { nx: 0, nz: 0, depth: 0, top: Infinity };
    this.count = 0;
    this.nx = new Float64Array(MAX); this.nz = new Float64Array(MAX); this.gap = new Float64Array(MAX);
    this.rx = new Float64Array(MAX); this.rz = new Float64Array(MAX);
    // Points of the shell that can touch the ground: floor pan, nose, tail, windscreen edge and the two humps.
    const floor = spec.groundClearance, top = spec.height;
    this.points = Float64Array.from([
      0.80, floor + 0.05, 2.18, -0.80, floor + 0.05, 2.18, 0.82, floor + 0.08, -2.12, -0.82, floor + 0.08, -2.12,
      0.90, floor, 0, -0.90, floor, 0,
      0.95, 0.62, 1.3, -0.95, 0.62, 1.3, 0.96, 0.72, -1.3, -0.96, 0.72, -1.3,
      0.55, 0.86, 0.5, -0.55, 0.86, 0.5, 0.42, top, -0.7, -0.42, top, -0.7,
    ]);
    this.normal = [0, 1, 0];
    this.touching = 0.0;      // seconds since the last obstacle contact, counts up
    this.hit = 0.0;           // strongest velocity change of this frame, m/s
    this.hitPos = new Float64Array(3); this.hitKind = '';
  }

  reset() { this.touching = 10; this.hit = 0; this.count = 0; }

  record(strength, x, y, z, kind) {
    if (strength <= this.hit) return;
    this.hit = strength; this.hitPos[0] = x; this.hitPos[1] = y; this.hitPos[2] = z; this.hitKind = kind;
  }

  // Can the car reach anything solid within the next `time` seconds?
  near(time) {
    const b = this.body, margin = (Math.sqrt(b.vx * b.vx + b.vz * b.vz) + 6) * time + 0.1;
    return !!this.world.collide(b.px, b.pz, this.reach + 0.1 + margin, this.out);
  }

  collect(margin) {
    const b = this.body, out = this.out;
    this.count = 0;
    let fx = b.Zx, fz = b.Zz, s = fx * fx + fz * fz;
    if (s < 0.04) { fx = b.Yx; fz = b.Yz; s = fx * fx + fz * fz; } // standing on its nose: the roof side is as good as any
    s = 1 / Math.sqrt(s); fx *= s; fz *= s;
    const lx = fz, lz = -fx;
    // Ground projection of the car origin (the reference point sits above it, offset along Z).
    const ox = b.px - fx * this.cgZ, oz = b.pz - fz * this.cgZ;
    for (let i = 0; i < PROBES.length; i++) {
      const p = PROBES[i], x = ox + lx * p[0] + fx * p[1], z = oz + lz * p[0] + fz * p[1], r = p[2] + WIDER + margin;
      out.top = Infinity;
      const hit = this.world.collide(x, z, r, out);
      if (!hit || hit.top < b.py - 0.15) continue;
      const away = r - hit.depth, dx = x - hit.nx * away - ox, dz = z - hit.nz * away - oz;
      this.add(dx * lx + dz * lz, dx * fx + dz * fz, ox, oz, fx, fz, lx, lz, margin);
    }
  }

  // Obstacle point (u left, v forward of the car origin) against the rounded rectangle of the car outline.
  add(u, v, ox, oz, fx, fz, lx, lz, margin) {
    const b = this.body, qu = clamp(u, -this.half, this.half), qv = clamp(v, this.rear, this.front);
    let nu = u - qu, nv = v - qv, d = Math.sqrt(nu * nu + nv * nv);
    if (d < 1e-6) { // inside the core of the body: leave through the closest side
      const side = this.half - Math.abs(u), front = this.front - v, back = v - this.rear;
      if (side < front && side < back) { nu = Math.sign(u) || 1; nv = 0; d = -side; } else if (front < back) { nu = 0; nv = 1; d = -front; } else { nu = 0; nv = -1; d = -back; }
    } else { nu /= d; nv /= d; }
    const gap = d - CORNER;
    if (gap > margin) return;
    const wx = nu * lx + nv * fx, wz = nu * lz + nv * fz, i = this.count++; // direction from the car to the obstacle
    this.nx[i] = -wx; this.nz[i] = -wz; this.gap[i] = gap;
    this.rx[i] = ox + qu * lx + qv * fx + wx * CORNER - b.px; this.rz[i] = oz + qu * lz + qv * fz + wz * CORNER - b.pz;
  }

  // How freely a push along n at r may turn the car, for a wanted speed change dv there. Normally a hit turns the car only by
  // `yawShare` and not beyond `spinLimit`, so clipping a trunk does not make it a spinning top. A push against the present spin
  // counts in full until the spin is mirrored: with a share the contact would turn a little spin into a lot of speed.
  turnShare(nx, nz, rx, rz, dv) {
    const b = this.body, t = this.t, lever = rz * nx - rx * nz, k = lever * lever / b.iy, gain = Math.abs(lever) / b.iy * dv;
    if (gain < 1e-6) return t.yawShare;
    const spin = lever < 0 ? -b.wy : b.wy, shared = t.yawShare * gain / (b.invMass + t.yawShare * k), free = gain / (b.invMass + k);
    const change = Math.min(Math.max(shared, Math.min(free, -2 * spin)), Math.max(0, t.spinLimit - spin)); // of the spin, rad/s
    return change * b.invMass / (gain - change * k);
  }

  obstacles(h) {
    this.touching += h;
    const b = this.body, t = this.t, speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz) + 2.6 * Math.abs(b.wy);
    const margin = speed * h + 0.03;
    this.collect(margin);
    if (!this.count) return;
    const ry = -0.06;
    for (let pass = 0; pass < 4; pass++) for (let i = 0; i < this.count; i++) {
      const nx = this.nx[i], nz = this.nz[i], rx = this.rx[i], rz = this.rz[i], gap = this.gap[i];
      const vx = b.vx + b.wy * rz - b.wz * ry, vz = b.vz + b.wx * ry - b.wy * rx;
      const vn = vx * nx + vz * nz;
      if (gap + vn * h >= 0) continue;
      // Slow touches do not bounce, hard ones give back a little.
      const bounce = pass === 0 && vn < -1 ? -t.restitution * vn / (1 - 0.06 * vn) : 0;
      const wanted = bounce > 0 ? bounce : gap > 0 ? -gap / h : 0;
      if (wanted <= vn) continue;
      const share = this.turnShare(nx, nz, rx, rz, wanted - vn), j = (wanted - vn) / b.invMassAt(rx, ry, rz, nx, 0, nz, share);
      b.applyImpulse(j, nx, 0, nz, rx, ry, rz, share);
      // Friction against the sliding direction.
      const vt = vz * nx - vx * nz, way = vt > 0 ? -1 : 1, tx = -nz * way, tz = nx * way, rub = this.turnShare(tx, tz, rx, rz, Math.abs(vt));
      const jt = Math.min(Math.abs(vt) / b.invMassAt(rx, ry, rz, tx, 0, tz, rub), t.friction * j);
      b.applyImpulse(jt, tx, 0, tz, rx, ry, rz, rub);
      this.touching = 0;
      this.record(j * b.invMass, b.px + rx, b.py + ry, b.pz + rz, 'solid');
    }
    // Left-over overlap (teleports, moving into a corner) is removed as position only, without adding energy.
    for (let i = 0; i < this.count; i++) if (this.gap[i] < 0) {
      const push = Math.min(0.02, -0.25 * this.gap[i]);
      b.px += this.nx[i] * push; b.pz += this.nz[i] * push;
    }
  }

  // Shell against the ground. The plane below the car from the wheel samples filters out the points that are far away.
  ground(h, { planeX, planeZ, planeH }) {
    const b = this.body, t = this.t, P = this.points, world = this.world, n = this.normal;
    for (let i = 0; i < P.length; i += 3) {
      const lx = P[i], ly = P[i + 1] - this.cgY, lz = P[i + 2] - this.cgZ;
      const rx = b.Xx * lx + b.Yx * ly + b.Zx * lz, ry = b.Xy * lx + b.Yy * ly + b.Zy * lz, rz = b.Xz * lx + b.Yz * ly + b.Zz * lz;
      const x = b.px + rx, y = b.py + ry, z = b.pz + rz;
      const vy = b.vy + b.wz * rx - b.wx * rz;
      if (y - (planeH + planeX * lx + planeZ * lz) > 0.12 + Math.max(0, -vy * h)) continue;
      const above = y - world.heightAt(x, z);
      if (above > 0.05) continue;
      // Only the speed against the surface counts: on a downhill the ground falls away below a car that follows it.
      world.normalAt(x, z, n);
      const nx = n[0], ny = n[1], nz = n[2], vx = b.vx + b.wy * rz - b.wz * ry, vz = b.vz + b.wx * ry - b.wy * rx;
      const gap = above * ny, vn = vx * nx + vy * ny + vz * nz;
      if (!(gap + vn * h < 0)) continue;
      const j = (Math.max(0, -gap * 6) - vn) / b.invMassAt(rx, ry, rz, nx, ny, nz, 1);
      if (j <= 0) continue;
      b.applyImpulse(j, nx, ny, nz, rx, ry, rz, 1);
      const sx = vx - vn * nx, sy = vy - vn * ny, sz = vz - vn * nz, vt = Math.sqrt(sx * sx + sy * sy + sz * sz);
      if (vt > 1e-3) {
        const tx = sx / vt, tY = sy / vt, tz = sz / vt;
        b.applyImpulse(-Math.min(t.groundFriction * j, vt / b.invMassAt(rx, ry, rz, tx, tY, tz, 1)), tx, tY, tz, rx, ry, rz, 1);
      }
      if (gap < -0.02) b.py += Math.min(0.02, -0.2 * gap);
      if (-vn > 0.6) this.record(j * b.invMass, x, y, z, 'ground');
    }
  }
}
