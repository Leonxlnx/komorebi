// Small vector helpers on plain [x, y, z] arrays. The generators create many short-lived vectors, this keeps them readable.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); // several times faster than Math.hypot, and called a million times
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP = [0, 1, 0];
/** Rotates v around the unit axis k (Rodrigues). */
export const rotate = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
/** Unit vector perpendicular to d, horizontal where possible. */
export const sideOf = d => { const s = cross(d, UP); return len(s) > 1e-3 ? norm(s) : [1, 0, 0]; };
/** Interpolates a polyline of vectors at t = 0..1. */
export const along = (pts, t) => { const x = Math.min(Math.max(t, 0), 1) * (pts.length - 1), i = Math.min(Math.floor(x), pts.length - 2); return mix(pts[i], pts[i + 1], x - i); };
