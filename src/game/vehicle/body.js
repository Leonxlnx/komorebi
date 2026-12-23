// Rigid body around its centre of gravity. Position, velocity and spin are in world space, the inertia tensor is diagonal in car space.
export class RigidBody {
  constructor(mass, inertia) {
    this.mass = mass; this.invMass = 1 / mass;
    this.ix = inertia[0]; this.iy = inertia[1]; this.iz = inertia[2];
    this.px = 0.0; this.py = 0.0; this.pz = 0.0;
    this.qx = 0.0; this.qy = 0.0; this.qz = 0.0; this.qw = 1.0;
    this.vx = 0.0; this.vy = 0.0; this.vz = 0.0;
    this.wx = 0.0; this.wy = 0.0; this.wz = 0.0;
    this.fx = 0.0; this.fy = 0.0; this.fz = 0.0;
    this.tx = 0.0; this.ty = 0.0; this.tz = 0.0;
    // Car axes in world space: X left, Y up, Z forward.
    this.Xx = 1.0; this.Xy = 0.0; this.Xz = 0.0;
    this.Yx = 0.0; this.Yy = 1.0; this.Yz = 0.0;
    this.Zx = 0.0; this.Zy = 0.0; this.Zz = 1.0;
  }

  updateAxes() {
    const { qx: x, qy: y, qz: z, qw: w } = this;
    this.Xx = 1 - 2 * (y * y + z * z); this.Xy = 2 * (x * y + w * z); this.Xz = 2 * (x * z - w * y);
    this.Yx = 2 * (x * y - w * z); this.Yy = 1 - 2 * (x * x + z * z); this.Yz = 2 * (y * z + w * x);
    this.Zx = 2 * (x * z + w * y); this.Zy = 2 * (y * z - w * x); this.Zz = 1 - 2 * (x * x + y * y);
  }

  // Orientation from a forward direction and an up direction (up wins, forward is made orthogonal).
  setAxes(fx, fy, fz, ux, uy, uz) {
    let l = 1 / Math.hypot(ux, uy, uz); ux *= l; uy *= l; uz *= l;
    const d = fx * ux + fy * uy + fz * uz; fx -= d * ux; fy -= d * uy; fz -= d * uz;
    l = 1 / Math.hypot(fx, fy, fz); fx *= l; fy *= l; fz *= l;
    const lx = uy * fz - uz * fy, ly = uz * fx - ux * fz, lz = ux * fy - uy * fx;
    const t = lx + uy + fz;
    let x, y, z, w;
    if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); w = 0.25 / s; x = (uz - fy) * s; y = (fx - lz) * s; z = (ly - ux) * s; }
    else if (lx > uy && lx > fz) { const s = 2 * Math.sqrt(1 + lx - uy - fz); w = (uz - fy) / s; x = 0.25 * s; y = (ux + ly) / s; z = (fx + lz) / s; }
    else if (uy > fz) { const s = 2 * Math.sqrt(1 + uy - lx - fz); w = (fx - lz) / s; x = (ux + ly) / s; y = 0.25 * s; z = (fy + uz) / s; }
    else { const s = 2 * Math.sqrt(1 + fz - lx - uy); w = (ly - ux) / s; x = (fx + lz) / s; y = (fy + uz) / s; z = 0.25 * s; }
    this.qx = x; this.qy = y; this.qz = z; this.qw = w;
    this.updateAxes();
  }

  stop() {
    this.vx = this.vy = this.vz = this.wx = this.wy = this.wz = 0;
    this.clearForces();
  }

  clearForces() { this.fx = this.fy = this.fz = this.tx = this.ty = this.tz = 0; }

  // Force at the offset r from the centre of gravity.
  addForce(fx, fy, fz, rx, ry, rz) {
    this.fx += fx; this.fy += fy; this.fz += fz;
    this.tx += ry * fz - rz * fy; this.ty += rz * fx - rx * fz; this.tz += rx * fy - ry * fx;
  }

  integrateVelocity(h) {
    this.vx += h * this.fx * this.invMass; this.vy += h * this.fy * this.invMass; this.vz += h * this.fz * this.invMass;
    // Spin in car space, with the gyroscopic term.
    const { ix, iy, iz } = this;
    let a = this.wx * this.Xx + this.wy * this.Xy + this.wz * this.Xz;
    let b = this.wx * this.Yx + this.wy * this.Yy + this.wz * this.Yz;
    let c = this.wx * this.Zx + this.wy * this.Zy + this.wz * this.Zz;
    const ta = this.tx * this.Xx + this.ty * this.Xy + this.tz * this.Xz - (iz - iy) * b * c;
    const tb = this.tx * this.Yx + this.ty * this.Yy + this.tz * this.Yz - (ix - iz) * c * a;
    const tc = this.tx * this.Zx + this.ty * this.Zy + this.tz * this.Zz - (iy - ix) * a * b;
    a += h * ta / ix; b += h * tb / iy; c += h * tc / iz;
    this.wx = a * this.Xx + b * this.Yx + c * this.Zx;
    this.wy = a * this.Xy + b * this.Yy + c * this.Zy;
    this.wz = a * this.Xz + b * this.Yz + c * this.Zz;
  }

  integratePosition(h) {
    this.px += h * this.vx; this.py += h * this.vy; this.pz += h * this.vz;
    const { qx, qy, qz, qw, wx, wy, wz } = this, k = 0.5 * h;
    let x = qx + k * (wx * qw + wy * qz - wz * qy);
    let y = qy + k * (wy * qw + wz * qx - wx * qz);
    let z = qz + k * (wz * qw + wx * qy - wy * qx);
    let w = qw - k * (wx * qx + wy * qy + wz * qz);
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    this.qx = x * l; this.qy = y * l; this.qz = z * l; this.qw = w * l;
  }

  // Inverse effective mass at the offset r along the unit direction n. spinShare < 1 makes the body harder to spin.
  invMassAt(rx, ry, rz, nx, ny, nz, spinShare) {
    const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
    const a = cx * this.Xx + cy * this.Xy + cz * this.Xz, b = cx * this.Yx + cy * this.Yy + cz * this.Yz, c = cx * this.Zx + cy * this.Zy + cz * this.Zz;
    return this.invMass + spinShare * (a * a / this.ix + b * b / this.iy + c * c / this.iz);
  }

  applyImpulse(j, nx, ny, nz, rx, ry, rz, spinShare) {
    const jx = j * nx, jy = j * ny, jz = j * nz;
    this.vx += jx * this.invMass; this.vy += jy * this.invMass; this.vz += jz * this.invMass;
    const cx = ry * jz - rz * jy, cy = rz * jx - rx * jz, cz = rx * jy - ry * jx;
    const a = spinShare * (cx * this.Xx + cy * this.Xy + cz * this.Xz) / this.ix;
    const b = spinShare * (cx * this.Yx + cy * this.Yy + cz * this.Yz) / this.iy;
    const c = spinShare * (cx * this.Zx + cy * this.Zy + cz * this.Zz) / this.iz;
    this.wx += a * this.Xx + b * this.Yx + c * this.Zx;
    this.wy += a * this.Xy + b * this.Yy + c * this.Zy;
    this.wz += a * this.Xz + b * this.Yz + c * this.Zz;
  }
}
