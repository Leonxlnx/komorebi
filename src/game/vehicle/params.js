// All numbers that shape the driving feel. SI units, angles in radians.
const DEG = Math.PI / 180;

// Default ground properties. A world can return these objects from surfaceAt() or its own with the same four fields.
// The numbers match the forest map, `grip` multiplies the tyre friction TUNE.tyre.mu.
//   grip       share of the tyre friction
//   roughness  0..1, strength of the fine bumps that only the suspension sees
//   drag       rolling resistance coefficient
export const SURFACES = {
  asphalt: { type: 'asphalt', grip: 1.12, roughness: 0.08, drag: 0.012 },
  wood:    { type: 'wood',    grip: 0.88, roughness: 0.38, drag: 0.016 },
  dirt:    { type: 'dirt',    grip: 0.94, roughness: 0.30, drag: 0.020 },
  gravel:  { type: 'gravel',  grip: 0.80, roughness: 0.55, drag: 0.040 },
  litter:  { type: 'litter',  grip: 0.70, roughness: 0.50, drag: 0.060 },
  grass:   { type: 'grass',   grip: 0.72, roughness: 0.42, drag: 0.055 },
  mud:     { type: 'mud',     grip: 0.58, roughness: 0.45, drag: 0.090 },
  rock:    { type: 'rock',    grip: 0.85, roughness: 0.90, drag: 0.050 },
  water:   { type: 'water',   grip: 0.55, roughness: 0.50, drag: 0.160 },
};

// Shape of the tyre curve per ground type. Loose ground peaks late and hardly drops when sliding, so slides stay controllable.
//   slipLong, slipLat  slip at peak force (lat = tangent of the slip angle)     slide  force left at full sliding
export const TYRE_CURVES = {
  asphalt: { slipLong: 0.115, slipLat: 0.150, slide: 0.84 },
  wood:    { slipLong: 0.130, slipLat: 0.170, slide: 0.84 },
  dirt:    { slipLong: 0.180, slipLat: 0.185, slide: 0.93 },
  gravel:  { slipLong: 0.220, slipLat: 0.225, slide: 0.96 },
  litter:  { slipLong: 0.210, slipLat: 0.215, slide: 0.93 },
  grass:   { slipLong: 0.210, slipLat: 0.215, slide: 0.90 },
  mud:     { slipLong: 0.250, slipLat: 0.260, slide: 0.94 },
  rock:    { slipLong: 0.140, slipLat: 0.180, slide: 0.86 },
  water:   { slipLong: 0.280, slipLat: 0.320, slide: 0.95 },
};

export const TUNE = {
  substep: 1 / 240,
  gravity: 9.81,

  body: {
    inertia: [2065, 2255, 595],        // pitch (x), yaw (y), roll (z)
    dragArea: 0.86, downforceArea: 0.95, downforceFront: 0.42, airDensity: 1.2,
  },

  suspension: {
    unsprungMass: 44,
    tyreStiffness: 270e3, tyreDamping: 900, tyreSink: 0.006,
    spring: [24e3, 28.5e3],            // front, rear wheel rate
    bump: [2300, 2600], rebound: [4000, 4500],
    damperKnee: 0.22, damperFast: 0.45, // above the knee speed the damper slope drops to this share
    antiRoll: [11e3, 5.5e3],
    bumpTravel: 0.105, droopTravel: 0.115, stopLength: 0.055, stopStiffness: 210e3,
    antiRollGeometry: 0.12, antiPitchGeometry: 0.25,
  },

  tyre: {
    mu: 1.00, muRear: 1.07,            // peak friction at grip 1, extra for the wide rear tyres
    driveBite: 1.12,                   // driven tyres dig in a bit better along than across
    loadSensitivity: 0.09,
    rearSlipLat: 0.90,                 // rear tyres reach their peak earlier, which gives a stable base balance
    falloff: 0.75,
    relaxLong: 0.22, relaxLat: 0.34,
    wheelInertia: [1.25, 1.55],
    maxLoad: 42e3,
  },

  brakes: { front: 2700, rear: 1500, hand: 3600, hold: 0.5, absSlip: [1.0, 0.8], absTurn: 0.75, absBand: 0.9 },

  engine: {
    // rpm, Nm at the crank
    curve: [[0, 175], [1000, 330], [2000, 440], [3000, 525], [4000, 585], [5000, 640], [6000, 672], [7000, 668], [7800, 650], [8500, 620], [9200, 490]],
    inertia: 0.15, efficiency: 0.90,
    idle: 950, redline: 8500, limiterCut: 0.045,
    friction: 38, frictionPerRpm: 0.0112, dragPedal: 0.12,
  },

  gearbox: {
    ratios: [3.34, 2.41, 1.85, 1.46, 1.18, 0.96, 0.79], reverse: 3.14, final: 4.10,
    reverseSpeed: 17,                  // m/s where reverse stops pulling, a car steers badly backwards
    upTime: 0.085, downTime: 0.125, minHold: 0.32,
    upshift: [3700, 8250], downshift: [1700, 4100],   // relaxed, sporty
    clutchTorque: 1500, launchTorque: 900, launchRpm: 3900,
    diffPreload: 90, diffLock: 0.38,
  },

  steering: {
    lowSpeedAngle: 36 * DEG,
    slipShare: 0.62,                   // how much of the front tyre peak a full input asks for
    minAngle: 3.6 * DEG,
    keyRate: [7.5, 4.8], keyRateSpeed: 42, returnBoost: 1.9,
    padRate: 13, follow: 19, smooth: 45, lead: 0.045,
    ackermann: 0.6,
  },

  aids: {
    // Countersteer: beyond the dead zone the front wheels follow the travel direction, the driver steers on top of that.
    counterDead: 2.5 * DEG, counterGain: 1.0, counterLead: 0.13,
    // Stability: soft limit for the drift angle, wider on the throttle, plus damping of the drift angle rate.
    angleLift: 14 * DEG, anglePower: 36 * DEG, angleHand: 95 * DEG,
    angleSpring: 9.0, angleDamping: 1.9, angleDampingLimit: 5.0, maxYawAccel: 9.0,
    // With released steering the nose returns to the travel direction.
    alignSpring: 14, alignLimit: 0.25, straightDamping: 3,
    // Traction control: allowed drive slip relative to the peak slip: straight ahead, with full steering, in a slide.
    // Turning in loosens it less at speed, so that fast bends stay calm on full throttle.
    tractionStraight: 0.55, tractionTurn: [1.0, 0.4], tractionTurnSpeed: [14, 40], tractionDrift: 2.0, tractionBand: 0.7,
    slideAngle: [7 * DEG, 20 * DEG],   // drift angle where grip driving ends, and where a slide is fully meant
    airLevel: 7.0, airDamping: 3.4,
  },

  // yawShare: a hit turns the car only by this share, spinLimit: and never faster than this, in rad/s.
  collision: { restitution: 0.24, friction: 0.30, yawShare: 0.5, spinLimit: 7.5, groundFriction: 0.28 },
};
