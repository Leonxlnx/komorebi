// Single source of truth for the car's hard points. Car space: +Z forward, +X left, +Y up, origin on the ground between the axles.
export const CAR = {
  length: 4.66, width: 1.98, height: 1.16, wheelbase: 2.72,
  zFront: 1.36, zRear: -1.36,           // axle positions
  noseZ: 2.36, tailZ: -2.30,            // body ends
  trackFront: 1.68, trackRear: 1.66,
  wheelRadiusFront: 0.352, wheelRadiusRear: 0.360,
  tyreWidthFront: 0.275, tyreWidthRear: 0.330,
  rimRadiusFront: 0.275, rimRadiusRear: 0.280,
  archRadiusFront: 0.385, archRadiusRear: 0.395, // wheel opening in the body side
  groundClearance: 0.115,
  mass: 1460, cgHeight: 0.42, frontWeight: 0.48,
};
