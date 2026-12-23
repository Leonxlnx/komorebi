// Brush-type tyre with combined slip. Slip is normalised by its peak value per direction, so the friction ellipse
// falls out of the vector length: k = 1 is the peak, k > 1 is sliding.
//   rise    1 - (1 - k)^3                     (exact brush model)
//   slide   slide + (1 - slide) / (1 + (f (k - 1))^2)

export const FX = 0, FY = 1, DFX = 2, USE = 3;
export const tyreOut = new Float64Array(4); // long force, lat force, d(long force)/d(long slip), k

export function tyreForces(slipLong, slipLat, peakForce, peakLong, peakLat, slide, falloff) {
  const x = slipLong / peakLong, y = slipLat / peakLat;
  const k = Math.sqrt(x * x + y * y);
  if (k < 1e-9) {
    tyreOut[FX] = 0; tyreOut[FY] = 0; tyreOut[DFX] = 3 * peakForce / peakLong; tyreOut[USE] = 0;
    return;
  }
  let share, slope;
  if (k < 1) {
    const r = 1 - k;
    share = 1 - r * r * r; slope = 3 * r * r;
  } else {
    const d = falloff * (k - 1);
    share = slide + (1 - slide) / (1 + d * d); slope = 0;
  }
  const nx = x / k, ny = y / k;
  tyreOut[FX] = peakForce * share * nx;
  tyreOut[FY] = peakForce * share * ny;
  tyreOut[DFX] = peakForce / peakLong * (slope * nx * nx + share / k * ny * ny);
  tyreOut[USE] = k;
}

// Inverse of the rising branch: normalised slip that gives the wanted share (0..1) of the peak force.
export const slipForShare = s => 1 - Math.cbrt(1 - s);
