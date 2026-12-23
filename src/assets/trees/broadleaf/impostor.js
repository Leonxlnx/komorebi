// Photographs the finished LOD0 trees from several sides into one texture array ("book"): colour, normal, depth and occlusion.
import * as THREE from 'three';
import { bakeArray, bakeMaterial } from '../../../core/bake.js';
import { geometry } from './foliage.js';
import { LEAF_SHADE, LEAF_TINT } from './materials.js';

const VIEWS = 8, WIDTH = 128, HEIGHT = 192;
const VERTEX = 'in vec4 tangent; flat out float vLayer; void displace(inout vec3 p,inout vec3 n){ vLayer=tangent.w; }';
// a normal that looks away from the camera is laid flat instead of mirrored, so crown tops stay lit from above
const FACE = 'vec3 face(vec3 n){ mat3 m=mat3(viewMatrix); vec3 q=m*normalize(n); q.z=max(q.z,.06); return transpose(m)*normalize(q); }';

/** trees: [{ sp, leaf: geometry, wood: geometry, cards, bark, height, radius }] -> { color, normal, width, height, pages } */
export function bakeBook(renderer, trees) {
  const trash = [], v3 = a => ({ value: new THREE.Vector3(...a) });
  const pages = trees.map((t, i) => { const base = -0.35, height = (t.height - base) * 1.02, width = t.radius * 2.04; return { first: i * VIEWS, views: VIEWS, base, width, height, depth: t.radius * 2.6 }; });
  const scenes = trees.map(({ sp, leaf, wood, cards, bark }) => {
    const leafMat = bakeMaterial(`flat in float vLayer; ${FACE} ${LEAF_SHADE} ${LEAF_TINT}
      void bake(inout Bake b){ vec3 q=vec3(vUv,floor(vLayer+.5)); vec4 c=texture(uCards,q),m=texture(uCardsN,q); b.alpha=c.a*1.05; b.albedo=leafTint(c.rgb,vColor.r,.5)/mix(.8,1.2,fract(.5*3.77)); b.ao=vColor.g*leafShade(m.a); b.normal=face(vNrm+vec3((m.xy-.5)*.5,0.)); }`,
    { vertex: VERTEX, uniforms: { uCards: { value: cards.color }, uCardsN: { value: cards.normal }, uTintLo: v3(sp.tintLo), uTintHi: v3(sp.tintHi), uAutumn: v3([0, 0, 0]) }, uniformsGLSL: 'uniform highp sampler2DArray uCards,uCardsN; uniform vec3 uTintLo,uTintHi,uAutumn;' });
    const woodMat = bakeMaterial(`flat in float vLayer; ${FACE} void bake(inout Bake b){ vec4 c=texture(uBark,vec3(vUv,floor(vLayer+.5))); b.albedo=mix(vec3(.04,.03,.021),c.rgb*uBarkTint,smoothstep(.0,.4,vPos.y)); b.albedo.r=max(b.albedo.r,b.albedo.g*1.06); b.ao=vColor.g; b.normal=face(vNrm); }`,
      { vertex: VERTEX, uniforms: { uBark: { value: bark.color }, uBarkTint: v3(sp.barkTint) }, uniformsGLSL: 'uniform highp sampler2DArray uBark; uniform vec3 uBarkTint;' });
    trash.push(leafMat, woodMat); const g = new THREE.Group(); for (const [geo, mat] of [[leaf, leafMat], [wood, woodMat]]) { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; g.add(m); } return g;
  });
  const tex = bakeArray(renderer, { width: WIDTH, height: HEIGHT, layers: trees.length * VIEWS, ss: 4, bleed: 20, layer: i => {
    const p = pages[Math.floor(i / VIEWS)], a = ((i % VIEWS) / VIEWS) * Math.PI * 2, d = p.depth, y = p.base + p.height / 2;
    const camera = new THREE.OrthographicCamera(-p.width / 2, p.width / 2, p.height / 2, -p.height / 2, 0, d); camera.position.set((Math.sin(a) * d) / 2, y, (Math.cos(a) * d) / 2); camera.lookAt(0, y, 0);
    return { object: scenes[Math.floor(i / VIEWS)], camera };
  } });
  trash.forEach(m => m.dispose()); return { ...tex, width: WIDTH, height: HEIGHT, layers: trees.length * VIEWS, pages };
}

/** Unit quad, the material builds the real corners. */
export function impostorQuad() {
  const f = a => new Float32Array(a);
  return geometry({ position: [f(12), 3], normal: [f([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3], uv: [f([0, 0, 1, 0, 1, 1, 0, 1]), 2], color: [f(16).fill(1), 4] }, new Uint16Array([0, 1, 2, 0, 2, 3]));
}
