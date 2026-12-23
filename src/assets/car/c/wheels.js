// Placeholder wheels: tyre, barrel, five twisted spokes, disc and caliper.
import { CAR } from '../spec.js';
import { Bag } from './mesh.js';

export function wheels() {
  const make = (R, rim, w, side) => {
    const bag = new Bag(), turn = (mat, prof, n = 56, sign = 1) => bag.grid(mat, n, prof.length - 1, (s, t) => {
      const a = s * Math.PI * 2, k = Math.min(t * (prof.length - 1), prof.length - 1 - 1e-9), i = Math.floor(k), f = k - i, r = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * f, x = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * f;
      return [x * side, Math.sin(a) * r, Math.cos(a) * r];
    }, { sign: sign * side });
    const h = w / 2;
    turn('rubber', [[rim - .004, h - .022], [rim + .012, h - .004], [rim + .03, h + .002], [R - .03, h - .004], [R - .012, h - .014], [R - .003, h - .03], [R, h - .05], [R, -h + .05], [R - .003, -h + .03], [R - .03, -h], [rim, -h + .02]]);
    turn('rim', [[rim - .004, h - .022], [rim + .001, h - .012], [rim - .008, h - .010], [rim - .013, h - .02], [rim - .016, h - .05], [rim - .022, -h + .02]], 56, -1);
    turn('disc', [[.075, .02], [.195, .02], [.195, -.012]], 48);
    turn('dark', [[.0, -.05], [rim - .02, -.05]], 32);
    for (let k = 0; k < 5; k++) {
      const a0 = k / 5 * Math.PI * 2 + .3;
      bag.grid('rim', 10, 12, (s, t) => { // tapered blade with a spine
        const r = .03 + (rim - .045) * t, wd = .034 - .012 * Math.sin(t * Math.PI) + .012 * t * t, u = (s - .5) * 2, x = h - .045 + .02 * t * t - .012 * (1 - t) - Math.abs(u) ** 2.2 * .03, a = a0 + u * wd / r * .9;
        const lim = Math.PI / 5 * 1.02, aa = a0 + Math.max(-lim, Math.min(lim, a - a0));
        return [x * side, Math.sin(aa) * r, Math.cos(aa) * r];
      }, { sign: -side });
    }
    turn('rim', [[0, h - .036], [.02, h - .036], [.032, h - .042], [.036, h - .07]], 28, 1);
    bag.grid('caliper', 10, 4, (s, t) => { const a = 2.4 + s * 1.1, r = .125 + t * .085; return [(.045 - .012 * (2 * t - 1) ** 2) * side, Math.sin(a) * r, Math.cos(a) * r]; }, { sign: -side });
    return bag.parts('wheel');
  };
  const out = [];
  for (const [z, track, R, rim, w] of [[CAR.zFront, CAR.trackFront, CAR.wheelRadiusFront, CAR.rimRadiusFront, CAR.tyreWidthFront], [CAR.zRear, CAR.trackRear, CAR.wheelRadiusRear, CAR.rimRadiusRear, CAR.tyreWidthRear]])
    for (const s of [1, -1]) out.push({ position: [s * track / 2, R, z], parts: make(R, rim, w, s) });
  return out;
}
