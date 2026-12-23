// Conifers and bamboo of the forest. Everything is modelled, photographed and assembled here at start-up.
//   buildConifers(engine) -> { cedar: [5], cedarYoung: [2], bamboo: [3] }, every entry can be spread into engine.scatter.add({ ...variant, instances })
import { bakeBark, bakeEpiphytes } from './conifer/bark.js';
import { bakeSprays, BOUGH, DEAD, TWIG } from './conifer/sprays.js';
import { CULM_GLSL, barkMaterial, culmMaterial, foliageMaterial } from './conifer/materials.js';
import { CEDARS, YOUNG, growConifer, meshConifer } from './conifer/cedar.js';
import { CLUMPS, growBamboo, meshBamboo } from './conifer/bamboo.js';
import { bakeImpostors } from './conifer/impostor.js';

// Ends of the LOD ranges in metres. The last level is the photographed one.
const DIST = { tall: [12, 32, 72, 600], young: [9, 24, 56, 420], bamboo: [10, 28, 66, 500] };
const LEVELS = [0, 1, 2];
/** Most instances of one variant that can be in view per LOD, at a spacing of about 2 m. Keeps the instance buffers of the near levels small. */
const CAP = [300, 1500, 6000, null];

/** Real extents of the finished meshes: radius around the axis and height. */
function extents(meshes) {
  let r = 0, h = 0; for (const m of meshes) for (const g of [m.wood, m.boughs, m.sprays]) { if (!g) continue; const p = g.attributes.position; for (let i = 0; i < p.count; i++) { h = Math.max(h, p.getY(i)); r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); } }
  return { radius: r, height: h };
}
/** Skeleton plus its three meshes and everything the placement and the sky visibility need to know about the plant. */
function conifer(o) {
  const T = growConifer(o), meshes = LEVELS.map(l => meshConifer(T, l));
  return { name: `${o.species}${o.seed}`, kind: T.habit.bark, meshes, dist: o.young ? DIST.young : DIST.tall, ...extents(meshes), trunkRadius: o.girth, crown: { centerH: o.crownBase + T.span * 0.42, radius: o.crownR * 0.85, halfHeight: T.span * 0.55, density: 0.42 } };
}
function bamboo(o) {
  const T = growBamboo(o), meshes = LEVELS.map(l => meshBamboo(T, l));
  return { name: `bamboo${o.seed}`, kind: 'culm', meshes, dist: DIST.bamboo, ...extents(meshes), trunkRadius: o.spread + o.girth, crown: { centerH: o.height * 0.68, radius: T.reach * 0.8, halfHeight: o.height * 0.4, density: 0.32 } };
}

export function buildConifers(engine) {
  const R = engine.renderer, bark = bakeBark(R), epi = bakeEpiphytes(R), { twigs, boughs } = bakeSprays(R);
  const twig = foliageMaterial({ name: 'conifer-twig', textures: twigs, size: TWIG.size, dead: DEAD.twigs, deadTint: 'vec3(1.18,.84,.58)' }), bough = foliageMaterial({ name: 'conifer-bough', textures: boughs, size: BOUGH.size, dead: DEAD.boughs, deadTint: 'vec3(.62,.52,.44)' });
  const barks = [barkMaterial({ bark, epi, near: true }), barkMaterial({ bark, epi, near: false })], culm = culmMaterial();
  const plants = { cedar: CEDARS.map(conifer), cedarYoung: YOUNG.map(conifer), bamboo: CLUMPS.map(bamboo) }, all = Object.values(plants).flat();
  const far = bakeImpostors(R, all.map(p => ({ wood: p.meshes[p.kind === 'culm' ? 1 : 2].wood, leaves: p.meshes[1].boughs, kind: p.kind, radius: p.radius, height: p.height })), { bark, boughs, culmGLSL: CULM_GLSL });
  const variant = p => ({
    name: p.name, radius: p.radius, height: p.height, trunkRadius: p.trunkRadius, crown: p.crown, shadow: { lods: [null, 2, 3] }, probe: { lod: 3, dist: 70 }, fade: 0.14, cap: CAP,
    lods: [...p.meshes.map((m, i) => ({ dist: p.dist[i], triangles: m.triangles, parts: [[m.wood, p.kind === 'culm' ? culm : barks[i ? 1 : 0]], [m.boughs, bough], [m.sprays, twig]].filter(([g]) => g).map(([geometry, material]) => ({ geometry, material })) })),
      { dist: p.dist[3], triangles: 14, parts: [{ geometry: far.geometry(all.indexOf(p)), material: far.material }] }],
  });
  return { ...Object.fromEntries(Object.entries(plants).map(([k, l]) => [k, l.map(variant)])), textures: { bark, epi, twigs, boughs, impostors: far.textures } };
}
