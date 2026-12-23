// Vehicle physics of the game car. Pure JS, no allocation in the step, fixed 240 Hz inside, any frame rate outside.
//
//   const vehicle = createVehicle({ spec: CAR, world });
//   vehicle.reset(x, z, heading, speed);     heading 0 looks along +Z, positive turns left (towards +X). speed in m/s, default 0
//   vehicle.step(dt, input);                 input { throttle, brake, handbrake 0..1, steer -1..1 (+ = left), gearUp, gearDown, autoGears }
//                                            autoGears: holding the brake at a stop drives backwards, except with the handbrake on (parked)
//   vehicle.state                            see createState() below, interpolated for rendering
//   vehicle.isStuck, vehicle.recover()       recover() puts the car back on the last good spot of its track
//   vehicle.aids                             { traction, stability, countersteer, abs } each 0..1
//
// world = {
//   heightAt(x, z) -> y,   normalAt(x, z, out) fills out[0..2] with the unit normal,
//   surfaceAt(x, z) -> { grip, roughness, drag, type }        ready-made objects: SURFACES
//   collide(x, z, r, out) -> null or the nearest solid contact of a circle: { nx, nz unit vector away from the obstacle, depth },
//     optionally `top` = world height of a low obstacle that the car can fly over.
//     createObstacles() builds such a function from a list of circles.
// }
import { TUNE, TYRE_CURVES, SURFACES } from './vehicle/params.js';
import { RigidBody } from './vehicle/body.js';
import { Steering } from './vehicle/steering.js';
import { Drivetrain } from './vehicle/drivetrain.js';
import { Contacts } from './vehicle/contacts.js';
import { tyreForces, tyreOut, FX, FY, DFX, USE } from './vehicle/tyre.js';
import { bumpBelow } from './vehicle/bumps.js';

export { SURFACES, TUNE } from './vehicle/params.js';
export { createObstacles } from './vehicle/obstacles.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const FL = 0, FR = 1, RL = 2, RR = 3;

class Wheel {
  constructor(i, spec, tune) {
    const front = i < 2, s = tune.suspension;
    this.front = front; this.side = i % 2 === 0 ? 1 : -1; this.axle = front ? 0 : 1;
    this.x = this.side * (front ? spec.trackFront : spec.trackRear) / 2;
    this.z = front ? spec.zFront : spec.zRear;
    this.radius = front ? spec.wheelRadiusFront : spec.wheelRadiusRear;
    this.staticLoad = 0.5 * spec.mass * tune.gravity * (front ? spec.frontWeight : 1 - spec.frontWeight);
    // The physical tyre is a bit taller than the drawn one, so that it sinks in by exactly `tyreSink` at rest.
    this.reachRadius = this.radius + this.staticLoad / s.tyreStiffness - s.tyreSink;
    this.inertia = tune.tyre.wheelInertia[this.axle];
    this.normal = [0, 1, 0];
    this.reset();
  }

  reset() {
    this.travel = 0.0; this.travelSpeed = 0.0; this.prevTravel = 0.0; // + = compressed, 0 = ride height
    this.omega = 0.0; this.spin = 0.0; this.prevSpin = 0.0;
    this.steer = 0.0; this.prevSteer = 0.0;
    this.slipLong = 0.0; this.slipLat = 0.0; this.use = 0.0; this.slideSpeed = 0.0; this.driveSlip = 0.0;
    this.forceLong = 0.0; this.forceLat = 0.0; this.slipSlope = 0.0; this.load = this.staticLoad;
    this.contact = false; this.hx = 0.0; this.hy = 0.0; this.hz = 0.0; // contact point
    this.ground = 0.0; this.sampleX = 1e9; this.sampleZ = 1e9;
    // Ground type below the wheel, and the values that follow it smoothly.
    this.surface = 'dirt'; this.surfaceGrip = SURFACES.dirt.grip; this.surfaceRough = 0.0; this.surfaceDrag = 0.02; this.curve = TYRE_CURVES.dirt;
    this.grip = SURFACES.dirt.grip; this.rough = 0.0; this.drag = 0.02;
    this.peakLong = 0.2; this.peakLat = 0.23; this.slide = 0.93;
  }
}

const createState = () => ({
  pos: [0, 0, 0],              // car origin (ground plane, between the axles), world space
  quat: [0, 0, 0, 1],
  vel: [0, 0, 0], angVel: [0, 0, 0],
  speed: 0,                    // m/s, signed along the car
  rpm: 0, gear: 1, throttle: 0, brake: 0, handbrake: 0, steer: 0, // pedals as the car sees them, steer = mean road wheel angle
  engineLoad: 0,               // -1 overrun .. 1 full torque
  shifting: 0,                 // 1 during an upshift, -1 during a downshift with blip
  limiter: false, reversing: false, braking: false, tractionCut: 0,
  wheels: [FL, FR, RL, RR].map(() => ({
    compression: 0,            // suspension travel in m, + = pushed into the body, 0 = ride height: wheel centre y = radius + compression
    steer: 0,                  // rotation about +Y
    spin: 0, spinVel: 0,       // rotation about +X (left axis), forward rolling is positive
    contact: false, contactPoint: [0, 0, 0], contactNormal: [0, 1, 0],
    slipLong: 0, slipLat: 0, slipping: 0, slideSpeed: 0, // slideSpeed = m/s of rubber against ground, for dust and sound
    load: 0, surface: 'dirt',
  })),
  accelG: [0, 0],              // smoothed, [towards the left side, forward]
  driftAngle: 0,               // nose against travel direction, + = nose turned left
  airborne: false, airTime: 0,
  impact: 0, impactPos: [0, 0, 0], impactKind: '', // strongest hit of this frame as velocity change in m/s, 'solid' or 'ground'
});

export function createVehicle({ spec, world, tune = TUNE }) {
  const H = tune.substep, sus = tune.suspension, ty = tune.tyre, aidsT = tune.aids, g = tune.gravity;
  const cgY = spec.cgHeight, cgZ = (spec.frontWeight - 0.5) * spec.wheelbase;
  const body = new RigidBody(spec.mass, tune.body.inertia);
  const wheels = [FL, FR, RL, RR].map(i => new Wheel(i, spec, tune));
  const steering = new Steering(tune, spec.wheelbase);
  const drive = new Drivetrain(tune, wheels[RL].reachRadius);
  const contacts = new Contacts(tune, spec, body, world);
  const aids = { traction: 1, stability: 1, countersteer: 1, abs: 1 };
  const state = createState();

  // Pose of the previous substep, for interpolation.
  const prev = new Float64Array(7);
  // Track memory for recover(): x, z, heading per entry.
  const TRAIL = 24, trail = new Float64Array(TRAIL * 3);
  let trailCount = 0, nearSolid = false;

  // Changing numbers live in one object: closure variables would allocate a new number on every write.
  const m = {
    rest: 0,                                        // time not simulated yet
    airTime: 0, stuckTime: 0, flipTime: 0, trailTimer: 0,
    forward: 0, side: 0,                            // speed along the car and to its left
    drift: 0, driftRate: 0, yawRate: 0, travelTurn: 0,
    slide: 0,                                       // 0 grip driving .. 1 clear slide
    tractionLimit: 0.5,                             // allowed drive slip relative to the peak slip
    accLat: 0, accLong: 0,                          // smoothed, in g
    frontGrip: 0.8, frontPeak: 0.23,                // what the steering expects from the front tyres
    planeX: 0, planeZ: 0, planeH: 0,                // ground plane below the car
  };

  // Reads the ground below the point (hx, hz) of a wheel.
  function sampleGround(w) {
    const x = w.hx, z = w.hz, moved = Math.abs(x - w.sampleX) + Math.abs(z - w.sampleZ);
    if (moved > 0.12) {
      // Normal and ground type change slowly, so they are only read again after the wheel has moved.
      world.normalAt(x, z, w.normal);
      const s = world.surfaceAt(x, z);
      // Copied, because a world may answer every call with the same object.
      w.surface = s.type; w.surfaceGrip = s.grip; w.surfaceRough = s.roughness; w.surfaceDrag = s.drag; w.curve = TYRE_CURVES[s.type] || TYRE_CURVES.dirt;
      w.sampleX = x; w.sampleZ = z;
    }
    const c = w.curve;
    // Ground types blend over about half a metre of driving.
    const k = moved > 5 ? 1 : 0.06;
    w.grip += (w.surfaceGrip - w.grip) * k; w.rough += (w.surfaceRough - w.rough) * k; w.drag += (w.surfaceDrag - w.drag) * k;
    w.peakLong += (c.slipLong - w.peakLong) * k; w.slide += (c.slide - w.slide) * k;
    w.peakLat += (c.slipLat * (w.front ? 1 : ty.rearSlipLat) - w.peakLat) * k;
    const y = world.heightAt(x, z) + bumpBelow(w);
    if (y === y) w.ground = y;
  }

  function wheelStep(w, other, h) {
    const b = body, a = w.axle;
    const lx = w.x, ly = w.radius - cgY + w.travel, lz = w.z - cgZ;
    const rx = b.Xx * lx + b.Yx * ly + b.Zx * lz, ry = b.Xy * lx + b.Yy * ly + b.Zy * lz, rz = b.Xz * lx + b.Yz * ly + b.Zz * lz;
    w.hx = b.px + rx; w.hz = b.pz + rz;
    sampleGround(w);
    const nx = w.normal[0], ny = w.normal[1], nz = w.normal[2];
    const upright = nx * b.Yx + ny * b.Yy + nz * b.Yz;
    const reach = (b.py + ry - w.ground) * ny, depth = w.reachRadius - reach;
    w.contact = depth > 0 && upright > 0.25;

    // Tyre as a stiff spring against the ground plane.
    let load = 0;
    const cx = rx - nx * reach, cy = ry - ny * reach, cz = rz - nz * reach;  // contact patch relative to the centre of gravity
    const vx = b.vx + b.wy * cz - b.wz * cy, vy = b.vy + b.wz * cx - b.wx * cz, vz = b.vz + b.wx * cy - b.wy * cx;
    if (w.contact) {
      const closing = -(vx * nx + vy * ny + vz * nz) - w.travelSpeed * upright;
      load = clamp(sus.tyreStiffness * depth + sus.tyreDamping * closing, 0, ty.maxLoad);
    }
    w.load = load; w.hx = b.px + cx; w.hy = b.py + cy; w.hz = b.pz + cz;

    // Spring, damper with knee, anti-roll bar and progressive bump stop.
    const s = w.travelSpeed, spring = sus.spring[a], c = s > 0 ? sus.bump[a] : sus.rebound[a], knee = sus.damperKnee;
    const damper = Math.abs(s) < knee ? c * s : c * (Math.sign(s) * knee + (s - Math.sign(s) * knee) * sus.damperFast);
    const into = clamp((w.travel - (sus.bumpTravel - sus.stopLength)) / sus.stopLength, 0, 1.6);
    const stop = sus.stopStiffness * sus.stopLength * into * into * 0.5;
    let strut = w.staticLoad + spring * w.travel + damper + sus.antiRoll[a] * (w.travel - other.travel) + stop;
    // Suspension links carry a part of the load transfer directly (last step's tyre forces).
    const geometry = -w.side * sus.antiRollGeometry * w.forceLat * cgY / Math.abs(w.x) + (w.front ? -1 : 1) * sus.antiPitchGeometry * w.forceLong * cgY / spec.wheelbase;
    strut = Math.max(0, strut + geometry);

    // Wheel travel, linearly implicit so that stiff dampers and stops stay stable.
    const stiff = spring + sus.antiRoll[a] + sus.tyreStiffness * (w.contact ? 1 : 0) + sus.stopStiffness * into, damp = c + sus.tyreDamping;
    w.travelSpeed += h * (load * upright - strut) / (sus.unsprungMass + h * damp + h * h * stiff);
    w.travel += h * w.travelSpeed;
    if (w.travel < -sus.droopTravel) { w.travel = -sus.droopTravel; w.travelSpeed = Math.max(0, w.travelSpeed); }
    if (w.travel > sus.bumpTravel + 0.02) { w.travel = sus.bumpTravel + 0.02; w.travelSpeed = Math.min(0, w.travelSpeed); }
    // In the air the droop stop holds the wheel, so the spring no longer pushes the body.
    if (!w.contact && w.travel <= -sus.droopTravel) strut = 0;

    let Fx = strut * b.Yx, Fy = strut * b.Yy, Fz = strut * b.Yz;
    if (w.contact) {
      Fx += load * (nx - upright * b.Yx); Fy += load * (ny - upright * b.Yy); Fz += load * (nz - upright * b.Yz);
      // Rolling direction t and side direction l (left) in the ground plane.
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      let tx = b.Zx * cs + b.Xx * sn, tY = b.Zy * cs + b.Xy * sn, tz = b.Zz * cs + b.Xz * sn;
      const d = tx * nx + tY * ny + tz * nz; tx -= d * nx; tY -= d * ny; tz -= d * nz;
      const len = 1 / Math.sqrt(tx * tx + tY * tY + tz * tz); tx *= len; tY *= len; tz *= len;
      const sx = ny * tz - nz * tY, sy = nz * tx - nx * tz, sz = nx * tY - ny * tx;
      const vLong = vx * tx + vy * tY + vz * tz, vLat = vx * sx + vy * sy + vz * sz;

      // Slip with relaxation length. The reference speed includes wheel spin, which keeps slip bounded for burnouts and full slides.
      const roll = w.omega * w.radius, slideLong = roll - vLong, plane = Math.sqrt(vLong * vLong + vLat * vLat);
      const ref = Math.max(Math.abs(vLong), Math.abs(roll), 0.6 * plane);
      const kx = 1 / (ty.relaxLong + h * ref);
      w.slipLong = (w.slipLong * ty.relaxLong + h * slideLong) * kx;
      w.slipLat = (w.slipLat * ty.relaxLat - h * vLat) / (ty.relaxLat + h * ref);
      // Near standstill slip acts as a spring that holds the car. It may not wind up far, and it gets extra damping.
      const kLong = w.slipLong / w.peakLong, kLat = w.slipLat / w.peakLat, wound = Math.sqrt(kLong * kLong + kLat * kLat), most = 0.4 + 1.5 * ref * ref;
      if (wound > most) { w.slipLong *= most / wound; w.slipLat *= most / wound; }
      const calm = 0.15 * Math.max(0, 1 - ref / 3);

      const sensitivity = clamp(1 - ty.loadSensitivity * (load / w.staticLoad - 1), 0.72, 1.08);
      const peak = ty.mu * (w.front ? 1 : ty.muRear) * w.grip * sensitivity * load;
      tyreForces(w.slipLong + calm * slideLong, w.slipLat - calm * vLat, peak, w.peakLong, w.peakLat, w.slide, ty.falloff);
      w.forceLong = tyreOut[FX] * (w.front || tyreOut[FX] * roll < 0 ? 1 : ty.driveBite); w.forceLat = tyreOut[FY]; w.use = tyreOut[USE];
      w.slipSlope = tyreOut[DFX] * w.radius * (h * kx + calm);
      w.slideSpeed = Math.sqrt(slideLong * slideLong + vLat * vLat);
      w.driveSlip = slideLong / Math.max(ref, 6);

      const long = w.forceLong - w.drag * load * clamp(vLong * 2, -1, 1);
      Fx += long * tx + w.forceLat * sx; Fy += long * tY + w.forceLat * sy; Fz += long * tz + w.forceLat * sz;
    } else {
      w.forceLong = w.forceLat = w.slipSlope = w.use = w.slideSpeed = 0;
      w.slipLong *= 0.97; w.slipLat *= 0.97;
      w.driveSlip = w.omega * w.radius > 1.2 * Math.abs(m.forward) + 3 ? 1 : 0; // no revving up in the air
    }
    b.addForce(Fx, Fy, Fz, cx, cy, cz);
  }

  function readMotion(h) {
    const b = body;
    b.updateAxes();
    m.forward = b.vx * b.Zx + b.vy * b.Zy + b.vz * b.Zz;
    m.side = b.vx * b.Xx + b.vy * b.Xy + b.vz * b.Xz;
    m.yawRate = b.wx * b.Yx + b.wy * b.Yy + b.wz * b.Yz;
    const v = Math.sqrt(m.forward * m.forward + m.side * m.side);
    // Angle of the nose against the travel direction. It fades out at walking pace and once the car rolls backwards.
    const raw = -Math.atan2(m.side, m.forward), fade = clamp((v - 2) / 4, 0, 1) * (1 - clamp((Math.abs(raw) - 2) / 0.4, 0, 1));
    m.drift = raw * fade;
    m.driftRate += ((m.yawRate - m.travelTurn) * fade - m.driftRate) * h / (h + 0.02);
  }

  // Arcade help as a yaw torque: a soft wall for the drift angle, damping of its rate, and a pull back to straight without steering input.
  function stabilise(contactCount) {
    if (contactCount === 0 || aids.stability <= 0) return;
    const fade = clamp((Math.sqrt(m.forward * m.forward + m.side * m.side) - 4) / 6, 0, 1) * aids.stability;
    if (fade <= 0) return;
    let limit = lerp(aidsT.angleLift, aidsT.anglePower, steering.throttle);
    limit = lerp(limit, aidsT.angleHand, steering.hand);
    const a = Math.abs(m.drift), over = a > limit ? (a - limit) * Math.sign(m.drift) : 0;
    const damping = aidsT.angleDamping * (1 - 0.85 * steering.hand);
    const align = aidsT.alignSpring * clamp(m.drift, -aidsT.alignLimit, aidsT.alignLimit) * (1 - Math.abs(steering.input)) * (1 - steering.hand);
    // Without steering input the car runs straight: bumps and one-sided landings hardly turn it.
    const straight = aidsT.straightDamping * m.yawRate * (1 - Math.abs(steering.input)) * (1 - clamp(a / 0.12, 0, 1)) * (1 - steering.hand);
    const accel = clamp(aidsT.angleSpring * over + align + straight + clamp(damping * m.driftRate, -aidsT.angleDampingLimit, aidsT.angleDampingLimit), -aidsT.maxYawAccel, aidsT.maxYawAccel);
    // Wheels hop on rough ground, so the help must not flicker with them.
    const torque = -fade * accel * body.iy * (contactCount > 1 ? 1 : 0.5);
    body.tx += torque * body.Yx; body.ty += torque * body.Yy; body.tz += torque * body.Yz;
  }

  // In the air the car slowly levels to the ground below, so jumps end on four wheels.
  function levelInAir() {
    const b = body, n0 = wheels[FL].normal, n1 = wheels[RR].normal;
    let nx = n0[0] + n1[0], ny = n0[1] + n1[1], nz = n0[2] + n1[2]; const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= l; ny *= l; nz *= l;
    const kx = b.Yy * nz - b.Yz * ny, ky = b.Yz * nx - b.Yx * nz, kz = b.Yx * ny - b.Yy * nx, I = b.ix;
    b.tx += I * (aidsT.airLevel * kx - aidsT.airDamping * b.wx); b.ty += I * (aidsT.airLevel * ky - 0.3 * b.wy); b.tz += I * (aidsT.airLevel * kz - aidsT.airDamping * b.wz);
  }

  function aero() {
    const b = body, q = 0.5 * tune.body.airDensity, v = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    const d = -q * tune.body.dragArea * v;
    b.fx += d * b.vx; b.fy += d * b.vy; b.fz += d * b.vz;
    const lift = -q * tune.body.downforceArea * m.forward * m.forward, f = tune.body.downforceFront;
    const arm = lift * (f * (spec.zFront - cgZ) + (1 - f) * (spec.zRear - cgZ));
    b.fx += lift * b.Yx; b.fy += lift * b.Yy; b.fz += lift * b.Yz;
    // Torque of a force along Y at the distance z ahead: z cross y = -x.
    b.tx -= arm * b.Xx; b.ty -= arm * b.Xy; b.tz -= arm * b.Xz;
  }

  function substep(h, input) {
    const b = body;
    prev[0] = b.px; prev[1] = b.py; prev[2] = b.pz; prev[3] = b.qx; prev[4] = b.qy; prev[5] = b.qz; prev[6] = b.qw;
    for (let i = 0; i < 4; i++) { const w = wheels[i]; w.prevTravel = w.travel; w.prevSpin = w.spin; w.prevSteer = w.steer; }

    readMotion(h);
    m.slide = clamp((Math.abs(m.drift) - aidsT.slideAngle[0]) / (aidsT.slideAngle[1] - aidsT.slideAngle[0]), 0, 1);
    drive.control(h, input, m);
    steering.filterPedals(h, drive, input);
    steering.update(h, input, m, aids);
    // Ackermann: the inner front wheel turns a bit more.
    const s = steering.angle, inner = tune.steering.ackermann * s * s * spec.trackFront / (2 * spec.wheelbase);
    wheels[FL].steer = s + inner; wheels[FR].steer = s - inner;

    b.clearForces();
    for (let i = 0; i < 4; i++) wheelStep(wheels[i], wheels[i ^ 1], h);
    const onGround = wheels[0].contact + wheels[1].contact + wheels[2].contact + wheels[3].contact;
    m.frontGrip = 0.5 * (wheels[FL].grip + wheels[FR].grip) * ty.mu; m.frontPeak = 0.5 * (wheels[FL].peakLat + wheels[FR].peakLat);

    // Straight ahead traction control keeps the rear tyres below their peak. Steering in on the throttle loosens it, a slide opens it.
    const turn = steering.input * steering.input, fast = clamp((m.forward - aidsT.tractionTurnSpeed[0]) / (aidsT.tractionTurnSpeed[1] - aidsT.tractionTurnSpeed[0]), 0, 1);
    m.tractionLimit = lerp(lerp(aidsT.tractionStraight, lerp(aidsT.tractionTurn[0], aidsT.tractionTurn[1], fast), turn), aidsT.tractionDrift, m.slide);
    drive.solve(h, wheels[RL], wheels[RR], steering.hand, m, aids);
    const brakes = tune.brakes, still = Math.abs(m.forward) < 0.35 && steering.throttle < 0.02;
    const pedal = Math.max(steering.brake, still ? brakes.hold : 0); // holds the car on slopes
    // Starting off uphill: until the clutch pulls, no wheel may roll against the gear.
    const starting = !still && m.forward * m.forward + m.side * m.side < 2 && steering.throttle >= 0.02, dir = drive.gear < 0 ? -1 : 1;
    const ease = 1 - brakes.absTurn * Math.abs(steering.input); // brakes ease off while turning, so the front can still steer
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], abs = aids.abs > 0 && Math.abs(m.forward) > 1.5 ? brakes.absSlip[w.axle] * ease : 1e3;
      if (w.front) w.omega -= h * w.forceLong * w.radius / (w.inertia + h * w.radius * w.slipSlope);
      const press = starting && w.omega * dir < 0 ? Math.max(pedal, brakes.hold) : pedal;
      drive.brakeWheel(h, w, press * (w.front ? brakes.front : brakes.rear), abs, brakes.absBand, w.front ? 0 : steering.hand * brakes.hand);
      w.omega = clamp(w.omega, -400, 400);
      w.spin += h * w.omega;
    }

    b.fy -= b.mass * g;
    aero();
    if (onGround === 0) { m.airTime += h; levelInAir(); } else m.airTime = 0;
    stabilise(onGround);

    // Acceleration as a driver feels it, and the turn rate of the travel direction for the next step.
    const lat = (b.fx * b.Xx + b.fy * b.Xy + b.fz * b.Xz) * b.invMass, long = (b.fx * b.Zx + b.fy * b.Zy + b.fz * b.Zz) * b.invMass;
    const k = h / (h + 0.06); m.accLat += (lat / g - m.accLat) * k; m.accLong += (long / g - m.accLong) * k;
    const v2 = m.forward * m.forward + m.side * m.side;
    m.travelTurn = v2 > 4 ? (m.forward * lat - m.side * long) / v2 : 0;

    b.integrateVelocity(h);
    updatePlane();
    contacts.ground(h, m);
    if (nearSolid) contacts.obstacles(h); else contacts.touching += h;
    b.integratePosition(h);
  }

  // Plane through the ground samples of the four wheels, in car coordinates.
  function updatePlane() {
    const a = wheels[FL].ground, c = wheels[FR].ground, d = wheels[RL].ground, e = wheels[RR].ground;
    m.planeX = 0.5 * ((a - c) / spec.trackFront + (d - e) / spec.trackRear);
    m.planeZ = 0.5 * (a + c - d - e) / spec.wheelbase;
    m.planeH = 0.25 * (a + c + d + e) + m.planeZ * cgZ;
  }

  function finite() {
    return Number.isFinite(body.px + body.py + body.pz + body.qx + body.qw + body.vx + body.vy + body.vz + body.wx + body.wy + body.wz + drive.omega + wheels[0].omega + wheels[1].omega + wheels[2].omega + wheels[3].omega);
  }

  function watch(dt, input) {
    const b = body, speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz), wants = drive.drive > 0.3; // the pedal that drives, also in reverse
    m.stuckTime = wants && speed < 0.8 && (input.handbrake || 0) < 0.5 ? m.stuckTime + dt : Math.max(0, m.stuckTime - 3 * dt);
    m.flipTime = b.Yy < 0.35 && speed < 4 ? m.flipTime + dt : 0;
    const lost = b.py < m.planeH - 3 || !(Math.abs(b.py) < 1e5);
    vehicle.isStuck = m.stuckTime > 1.8 || m.flipTime > 1.2 || lost;

    m.trailTimer += dt;
    if (m.trailTimer > 0.5 && b.Yy > 0.9 && m.airTime === 0 && contacts.touching > 1 && m.forward > 3 && Math.abs(m.drift) < 0.5) {
      m.trailTimer = 0;
      const i = (trailCount++ % TRAIL) * 3;
      trail[i] = b.px; trail[i + 1] = b.pz; trail[i + 2] = Math.atan2(b.Zx, b.Zz);
    }
  }

  function publish(alpha) {
    const b = body, s = state;
    let qx = b.qx, qy = b.qy, qz = b.qz, qw = b.qw;
    if (qx * prev[3] + qy * prev[4] + qz * prev[5] + qw * prev[6] < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
    qx = lerp(prev[3], qx, alpha); qy = lerp(prev[4], qy, alpha); qz = lerp(prev[5], qz, alpha); qw = lerp(prev[6], qw, alpha);
    const l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw); qx *= l; qy *= l; qz *= l; qw *= l;
    s.quat[0] = qx; s.quat[1] = qy; s.quat[2] = qz; s.quat[3] = qw;
    // Origin = centre of gravity minus its rotated offset (0, cgY, cgZ).
    s.pos[0] = lerp(prev[0], b.px, alpha) - 2 * (qx * qy - qw * qz) * cgY - 2 * (qx * qz + qw * qy) * cgZ;
    s.pos[1] = lerp(prev[1], b.py, alpha) - (1 - 2 * (qx * qx + qz * qz)) * cgY - 2 * (qy * qz - qw * qx) * cgZ;
    s.pos[2] = lerp(prev[2], b.pz, alpha) - 2 * (qy * qz + qw * qx) * cgY - (1 - 2 * (qx * qx + qy * qy)) * cgZ;
    s.vel[0] = b.vx; s.vel[1] = b.vy; s.vel[2] = b.vz;
    s.angVel[0] = b.wx; s.angVel[1] = b.wy; s.angVel[2] = b.wz;
    s.speed = m.forward; s.rpm = drive.rpm; s.gear = drive.gear;
    s.throttle = steering.throttle; s.brake = steering.brake; s.handbrake = steering.hand; s.steer = steering.angle;
    s.engineLoad = drive.load; s.shifting = drive.shiftTimer > 0 ? drive.shiftDir : 0; s.limiter = drive.cut > 0;
    s.reversing = drive.gear < 0; s.braking = steering.brake > 0.05; s.tractionCut = drive.traction;
    s.accelG[0] = m.accLat; s.accelG[1] = m.accLong;
    s.driftAngle = m.drift; s.airborne = m.airTime > 0.06; s.airTime = m.airTime;
    s.impact = contacts.hit; s.impactKind = contacts.hit > 0 ? contacts.hitKind : '';
    for (let i = 0; i < 3; i++) s.impactPos[i] = contacts.hitPos[i];
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], o = s.wheels[i];
      o.compression = lerp(w.prevTravel, w.travel, alpha); o.steer = lerp(w.prevSteer, w.steer, alpha);
      o.spin = lerp(w.prevSpin, w.spin, alpha); o.spinVel = w.omega;
      o.contact = w.contact; o.load = w.load; o.surface = w.surface;
      o.contactPoint[0] = w.hx; o.contactPoint[1] = w.hy; o.contactPoint[2] = w.hz;
      o.contactNormal[0] = w.normal[0]; o.contactNormal[1] = w.normal[1]; o.contactNormal[2] = w.normal[2];
      o.slipLong = w.slipLong; o.slipLat = w.slipLat; o.slideSpeed = w.slideSpeed;
      o.slipping = clamp((w.use - 0.8) / 1.4, 0, 1) * clamp(w.slideSpeed / 1.5, 0, 1);
    }
  }

  const vehicle = {
    state, aids, isStuck: false,

    reset(x, z, heading = 0, speed = 0) {
      const sin = Math.sin(heading), cos = Math.cos(heading), b = body, at = (lx, lz) => world.heightAt(x + cos * lx + sin * lz, z - sin * lx + cos * lz);
      const tx = spec.trackFront / 2, fl = at(tx, spec.zFront), fr = at(-tx, spec.zFront), rl = at(tx, spec.zRear), rr = at(-tx, spec.zRear);
      const slopeZ = (fl + fr - rl - rr) / (2 * spec.wheelbase), slopeX = (fl + rl - fr - rr) / (4 * tx);
      // Up vector of the plane through the four wheel points: -slopeX * left - slopeZ * forward + up.
      b.stop();
      b.setAxes(sin, slopeZ, cos, -slopeX * cos - slopeZ * sin, 1, slopeX * sin - slopeZ * cos);
      const lift = (fl + fr + rl + rr) / 4;
      b.px = x + b.Yx * cgY + b.Zx * cgZ; b.py = lift + b.Yy * cgY + b.Zy * cgZ; b.pz = z + b.Yz * cgY + b.Zz * cgZ;
      b.vx = b.Zx * speed; b.vy = b.Zy * speed; b.vz = b.Zz * speed;
      for (const w of wheels) { w.reset(); w.omega = speed / w.radius; }
      steering.reset(); drive.reset(speed); contacts.reset();
      m.rest = m.airTime = m.stuckTime = m.flipTime = m.drift = m.driftRate = m.yawRate = m.travelTurn = m.accLat = m.accLong = m.side = 0;
      m.forward = speed;
      m.trailTimer = 0; vehicle.isStuck = false;
      prev[0] = b.px; prev[1] = b.py; prev[2] = b.pz; prev[3] = b.qx; prev[4] = b.qy; prev[5] = b.qz; prev[6] = b.qw;
      for (const w of wheels) { w.hx = x; w.hz = z; sampleGround(w); }
      publish(1);
    },

    step(dt, input) {
      contacts.hit = 0;
      if (!(dt > 0)) dt = 0; // also NaN, which would stop the clock for good
      m.rest += Math.min(dt, 0.1);
      nearSolid = contacts.near(m.rest + H);
      while (m.rest >= H) { m.rest -= H; substep(H, input); }
      if (!finite()) vehicle.recover();
      watch(dt, input);
      publish(m.rest / H);
      return state;
    },

    // Back to the last good spot that is free of obstacles, or to the closest free place around the car.
    recover() {
      const free = (x, z) => !world.collide(x, z, 2.6, contacts.out);
      const newest = trailCount - 1, oldest = Math.max(0, trailCount - TRAIL);
      for (let k = newest; k >= oldest; k--) {
        const i = (k % TRAIL) * 3, x = trail[i], z = trail[i + 1];
        if (!free(x, z)) continue;
        trailCount = k; // a second call goes one step further back
        return vehicle.reset(x, z, trail[i + 2]);
      }
      const x0 = Number.isFinite(body.px) ? body.px : 0, z0 = Number.isFinite(body.pz) ? body.pz : 0, heading = Math.atan2(body.Zx, body.Zz) || 0;
      for (let r = 0; r < 40; r += 1.5) for (let a = 0; a < 12; a++) {
        const x = x0 + r * Math.sin(a * Math.PI / 6), z = z0 + r * Math.cos(a * Math.PI / 6);
        if (free(x, z)) return vehicle.reset(x, z, heading);
      }
      return vehicle.reset(x0, z0, heading);
    },

    // Forgets the driven track, for a new race start or a teleport.
    clearTrail() { trailCount = 0; },
  };
  vehicle.reset(0, 0, 0);
  return vehicle;
}
