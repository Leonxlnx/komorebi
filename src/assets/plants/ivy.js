// Ivy that creeps over the ground: runners with alternate lobed leaves, held a few centimetres above the soil.
import { rng } from '../../core/rng.js';
import { PlantMesh, polar, frame, roll } from './mesh.js';
import { pick } from './herb.js';

const { sin, min, max, hypot } = Math;
const clamp = x => min(1, max(0, x));

function patch(cells, seed, { runners, len, R, wander }) {
  const r = rng(seed), lines = [], leaves = [], leaf = pick(cells, 'ivy', 4);
  for (let i = 0; i < runners; i++) { // runners start at scattered points, not all in the middle
    let a = i * 2.4 + r.gauss() * 0.6, turn = 0, p = polar(r() * 6.28, 0, R * 0.45 * Math.sqrt(r())); const pts = [], ph = r(), n = Math.round(len / 0.05);
    for (let k = 0; k <= n; k++) {
      pts.push(p.clone().setY(0.006 + 0.006 * sin(k * 1.7))); turn = turn * 0.6 + r.gauss() * wander * 0.6; a += turn; if (hypot(p.x, p.z) > R * 0.85) a += 0.5;
      for (const s of k % 2 ? [1] : [-1]) { const la = a + s * r.range(0.5, 1.5), h = r.range(0.025, 0.09), q = p.clone().add(polar(la, 0, r.range(0.015, 0.05))).setY(h), young = k / n; leaves.push({ q, d: polar(la + r.gauss() * 0.4, r.gauss() * 0.35 - 0.2), L: r.range(0.05, 0.085) * (1 - 0.45 * young), roll: r.gauss() * 0.5, c: r.int(0, 3), tint: clamp(0.3 + 0.55 * young + r.gauss() * 0.13), ph, ao: clamp(0.5 + h * 6) }); }
      p = p.clone().add(polar(a, 0, 0.05));
    }
    lines.push({ pts, ph });
  }
  return [0, 1, 2].map(lod => {
    const M = new PlantMesh();
    if (!lod) for (const l of lines) M.ribbon(l.pts.filter((_, i) => i % 2 === 0).map((p, i, a) => { const f = frame(a[min(i + 1, a.length - 1)].clone().sub(a[max(i - 1, 0)])); return { p, side: f.side, normal: f.normal, w: 0.0014, ao: 0.5 }; }), cells.stemCane, { phase: l.ph });
    leaves.forEach((l, i) => {
      if ((lod === 1 && i % 2) || (lod === 2 && i % 4)) return; const c = leaf[l.c], L = l.L * [1, 1.3, 1.9][lod];
      M.leaf(l.q.clone().addScaledVector(l.d, -L * c.base), roll(frame(l.d), l.roll), L, L * c.hw, c, { segs: 1, wide: lod ? 1 : 2, fold: 0.18, tint: l.tint, ao: l.ao * 0.85, ao1: l.ao, flex: 0.15, flex1: 0.25, phase: l.ph });
    });
    return M;
  });
}
export function buildIvy({ cells }) {
  const mat = { shade: [1.15, 1.16, 0.95], sun: [1.45, 1.3, 0.82], roughness: 0.42, shine: 0.55, sway: 0.012, flutter: 0.008, hug: true, trans: 0.7 }, common = { dists: [12, 27, 60], shadow: [1, null, null], sink: 0, mat };
  return [
    { name: 'ivy-patch', meshes: patch(cells, 5, { runners: 10, len: 0.7, R: 0.55, wander: 0.4 }), ...common },
    { name: 'ivy-runner', meshes: patch(cells, 12, { runners: 5, len: 0.95, R: 0.95, wander: 0.22 }), ...common },
    { name: 'ivy-dense', meshes: patch(cells, 19, { runners: 13, len: 0.6, R: 0.45, wander: 0.45 }), ...common },
  ];
}
