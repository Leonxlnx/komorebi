// Loose things on the forest floor as real geometry: twigs, straw, chips, stones, dry branches, roots. The leaves are in carpet.js.
// The world is cut into 4 m tiles. A tile always yields the same things (seeded by its index, density from the masks), tiles around
// the camera are kept, visible ones are copied into the draw lists. Every piece has its own reach and shrinks away at its end.
import * as THREE from 'three';
import { LAYER } from '../../core/layers.js';
import { applyMaterial, createMaterial } from '../../core/material.js';
import { hash2, noise2, rng, smoothstep } from '../../core/rng.js';
import { G } from '../../core/globals.js';
import { Carpet } from './carpet.js';
import { ON_MESH } from './mesh.js';
import { Builder, chip, stoneShape, placeShape, tube, twigPath } from './shapes.js';

const T = 4, KEEP = 700;

// The fraction of a seed is the share of the full reach a piece gets. Tiles store pieces with the longest reach first.
const REACH = seed => `(.38+.62*fract(${seed}))`, reachOf = seed => 0.38 + 0.62 * (seed - Math.floor(seed));

// Shared vertex code: pieces follow the ground vertex by vertex and shrink at the end of their reach.
const FOLLOW = /* glsl */`
uniform float uReach; ${ON_MESH}
float presence(Vertex v){ float r=uReach*${REACH('v.seed')}; return 1.-smoothstep(r*.84,r,distance(v.origin,uCam)); }
vec3 vertexWorld(vec3 wp,Vertex v,float t){ wp.y+=meshHeight(wp.xz)-meshHeight(v.origin.xz); return wp; }`;

const WOOD_SURFACE = /* glsl */`
void surface(inout Surface s){ float r=hash11(fract(vSeed)*431.+9.); float round_=abs(vUV.x*2.-1.); vec2 q=vec2(round_*9.,vUV.y*13.*LENGTH_UV); float fib=vnoise(q+r*40.)*.65+vnoise(q*vec2(2.3,3.1)+r*70.)*.35, knot=vnoise(vec2(round_*3.+r*9.,vUV.y*22.*LENGTH_UV)), big=vnoise(vWP.xz*31.+vWP.y*47.);
  vec3 c=vCol.rgb*vTint*(.50+.62*fib+.30*knot); float li=vnoise(vWP.xz*110.+vWP.y*90.)*.6+big*.5; c=mix(c,vec3(.185,.185,.155)*(.7+.5*fib),smoothstep(.70,.90,li)*.55*LICHEN); float moss=smoothstep(.45,.85,normalize(vN).y*.75+big*.6-.25)*step(.62,r)*LICHEN; c=mix(c,vec3(.056,.058,.026)*(.5+fib),moss*.7*smoothstep(.35,.6,vnoise(vWP.xz*60.+vWP.y*40.)));
  s.albedo=c; vec3 N=normalize(vN), T=normalize(vTan.xyz); float crack=smoothstep(.42,.30,fib); c*=1.-crack*.45; s.albedo=c; s.normal=normalize(N+T*(fib-.5)*1.1+cross(N,T)*(knot-.5)*.5); s.roughness=mix(.86,.95,moss); s.ao=mix(.34,1.,saturate(vRelH/CONTACT)); }`;
const STONE_SURFACE = /* glsl */`
void surface(inout Surface s){ float r=fract(vSeed); vec3 q=vWP*190.; float n=vnoise3(q), m=vnoise3(q*.23+r*9.); vec3 c=mix(vec3(.225,.205,.182),mix(vec3(.140,.135,.128),vec3(.245,.205,.160),fract(r*7.)),fract(r*13.))*(.55+.45*n+.45*m);
  s.albedo=mix(c,vec3(.075,.056,.042),smoothstep(.012,.0,vRelH)*.8); s.normal=normalize(normalize(vN)+(vec3(n,vnoise3(q+7.),m)-.5)*.35); s.roughness=.82; s.ao=mix(.35,1.,saturate(vRelH/.022)); }`;

// Seeds of wooden pieces pick the tone: bark, pale straw, bleached grey, red cedar bark.
const WOOD_TINT = 'float r=hash11(fract(v.seed)*431.+9.); vTint=(r<.5?vec3(.118,.092,.071):r<.68?vec3(.185,.150,.118):r<.84?vec3(.225,.195,.160):vec3(.140,.099,.074))*(.75+.5*fract(r*31.));';
const TWIG_VERTEX = `${FOLLOW}
void vertexObject(inout Vertex v){ ${WOOD_TINT} float h=fract(r*57.), g=fract(r*91.), straw=step(.72,g); if(straw>.5) vTint=vec3(.42,.345,.245)*(.6+.6*h);
  float z=v.pos.z, rad=mix(mix(.0016,.0052,h*h),.0011,straw)*(1.05-z*.75)/v.scale; float b1=(h-.5)*.42,b2=(g-.5)*.30,k=presence(v);
  vec3 c=vec3(b1*(z*z-.25)+b2*sin(z*9.+r*50.)*.22+.04*sin(z*23.+g*30.),0.,z); c.y=rad*.7+(.5+.5*sin(z*7.+r*20.))*.035*g;
  v.pos=(c+vec3(v.pos.xy,0.)*rad)*k; v.tan=vec4(0.,1.,0.,1.); }`;
const PLAIN_VERTEX = `${FOLLOW}\nvoid vertexObject(inout Vertex v){ ${WOOD_TINT} v.pos*=presence(v); v.tan=vec4(normalize(cross(v.nrm,vec3(.31,.2,.93))),1.); }`;
const STONE_VERTEX = `${FOLLOW}\nvoid vertexObject(inout Vertex v){ vTint=vec3(1.); float r=hash11(fract(v.seed)*431.+9.); v.pos*=vec3(.8+.5*r,.62+.3*fract(r*17.),.8+.5*fract(r*5.)); v.pos.y+=.12; v.pos*=presence(v); }`;
const CHIP_VERTEX = `${FOLLOW}\nvoid vertexObject(inout Vertex v){ ${WOOD_TINT} if(fract(r*23.)<.5) vTint=vec3(.40,.300,.205)*(.7+.5*fract(r*61.)); v.pos.y+=.03; v.pos*=presence(v); v.tan=vec4(1.,0.,0.,1.); }`;

// Soft darkness where a piece touches the ground. Multiplies what is already there, before the air pass.
const CONTACT_VERT = /* glsl */`precision highp float; precision highp sampler2D;
in vec3 position; in vec4 iA,iB; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D uGroundTex; uniform vec4 uGroundRect; uniform vec3 uCam; uniform vec4 uShape; uniform float uReach; out vec2 q; out float vA;
${ON_MESH}
void main(){ float r=uReach*${REACH('iB.w')}, d=distance(iA.xyz,uCam); vA=(1.-smoothstep(r*.7,r*.9,d))*uShape.z; q=position.xz; vec2 l=position.xz*uShape.xy*iA.w+vec2(0.,uShape.w*iA.w); float c=cos(iB.x),s=sin(iB.x); vec2 p=iA.xz+vec2(l.x*c+l.y*s,-l.x*s+l.y*c);
  vec3 w=vec3(p.x,meshHeight(p)+.0012+d*.0002,p.y); // just above the soil and below the thinnest leaf
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const CONTACT_FRAG = 'precision highp float; in vec2 q; in float vA; layout(location=0) out vec4 o; void main(){ float d=dot(q,q); float a=max(0.,1.-d); o=vec4(vec3(1.-a*a*vA),1.); }';

const tubeGeometry = (sides, rows) => { const B = new Builder(200, 300); tube(B, Array.from({ length: rows + 1 }, (_, i) => [0, 0, i / rows - 0.5, 1]), sides, [1, 1, 1, 1], { ridge: 0.35, seed: 5, capStart: sides > 3, capEnd: sides > 3 }); return B.geometry(); };
const stoneGeometry = (seed, detail) => { const B = new Builder(200, 400); placeShape(B, stoneShape(seed, detail, 0.12), 0, 0, 0, 1, 1, 1, 0, 0, 0, [1, 1, 1, 1]); return B.geometry(); };
const chipGeometry = () => { const B = new Builder(40, 40), R = rng(77); chip(B, R, { x: 0, y: 0, z: 0, yaw: 0, length: 1, width: 0.24, thick: 0.035, cup: 0.8, color: [1, 1, 1, 1] }); return B.geometry(); };

/** A dry fallen branch, about 1.4 m long: crooked limb, side shoots that spring up a little, broken tips. */
function branchGeometry(seed, sides, fine) {
  const R = rng(seed), B = new Builder(2000, 3000), white = [1, 1, 1, 1], main = twigPath(R, { z: -0.7, length: 1.45, r0: 0.019, r1: 0.006, steps: fine ? 12 : 6, bend: 0.75, kink: 0.55 });
  const lift = p => { p[1] = Math.max(p[1], 0) + p[3] * 0.75; return p; }; main.forEach(lift); tube(B, main, sides, white, { ridge: 0.35, seed });
  const n = fine ? 7 : 4;
  for (let i = 0; i < n; i++) {
    const at = 1 + Math.floor((main.length - 2) * (0.12 + 0.82 * i / n)), p = main[at], q = main[at + 1], yaw = Math.atan2(q[0] - p[0], q[2] - p[2]) + (i & 1 ? 1 : -1) * R.range(0.45, 1.0), len = R.range(0.22, 0.62) * (1.1 - at / main.length * 0.6);
    const side = twigPath(R, { x: p[0], y: p[1], z: p[2], yaw, length: len, r0: p[3] * 0.62, r1: 0.002, steps: fine ? 6 : 3, bend: 0.8, kink: 0.5, lift: R.range(-0.05, 0.42) }); side.forEach(v => { v[1] = Math.max(v[1], v[3]); }); tube(B, side, Math.max(3, sides - 2), white, { ridge: 0.3, seed: seed + i });
    if (fine && len > 0.3) for (let k = 0; k < 2; k++) { const s = side[2 + k], t = side[3 + k]; tube(B, twigPath(R, { x: s[0], y: s[1], z: s[2], yaw: Math.atan2(t[0] - s[0], t[2] - s[2]) + (k ? 0.7 : -0.7), length: len * 0.4, r0: s[3] * 0.6, r1: 0.0014, steps: 3, bend: 0.7, lift: 0.15 }), 3, white, { capStart: false }); }
  }
  return B.geometry();
}
/** A surface root that dives in and out of the soil, 2 m long, forked. */
function rootGeometry(seed, sides, rows) {
  const R = rng(seed), B = new Builder(1500, 2400), white = [1, 1, 1, 1];
  const run = (o, wave) => { const p = twigPath(R, o), n = p.length - 1; p.forEach((v, i) => { const s = i / n; v[1] = v[3] * (-0.25 + 0.7 * Math.sin(s * wave + seed)) - 0.05 * smoothstep(0.78, 1, s) - 0.06 * smoothstep(0.14, 0, s) * (o.fork ? 0 : 1); }); tube(B, p, sides, white, { ridge: 0.45, seed, capStart: false, capEnd: false }); return p; };
  const m = run({ z: -1, length: 2.1, r0: 0.030, r1: 0.010, steps: rows, bend: 1.1, kink: 0.5 }, 5.5);
  for (const [k, s] of [[0.3, 1], [0.55, -1]]) { const i = Math.round(k * rows), p = m[i], q = m[i + 1]; run({ x: p[0], z: p[2], yaw: Math.atan2(q[0] - p[0], q[2] - p[2]) + s * R.range(0.4, 0.75), length: R.range(0.7, 1.2), r0: p[3] * 0.7, r1: 0.007, steps: Math.max(4, rows >> 1), bend: 1, fork: true }, 4); }
  return B.geometry();
}

/** Draw list: one instance buffer shared by the geometry and its contact quads. */
class List {
  constructor(cap) { this.cap = cap; this.data = new Float32Array(cap * 8); this.buf = new THREE.InstancedInterleavedBuffer(this.data, 8); this.buf.setUsage(THREE.DynamicDrawUsage); this.n = 0; this.geos = []; this.meshes = []; }
  geometry(src) { const g = new THREE.InstancedBufferGeometry(); g.index = src.index; for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.buf, 4, 4)); g.instanceCount = 0; this.geos.push(g); return g; }
  push(src, o) { if (this.n >= this.cap) return; const k = this.n++ * 8, d = this.data; for (let i = 0; i < 8; i++) d[k + i] = src[o + i]; }
  block(src, count) { const n = Math.min(count, this.cap - this.n); if (n <= 0) return; this.data.set(n * 8 === src.length ? src : src.subarray(0, n * 8), this.n * 8); this.n += n; }
  end() { this.buf.clearUpdateRanges(); if (this.n) { this.buf.addUpdateRange(0, this.n * 8); this.buf.needsUpdate = true; } for (const g of this.geos) g.instanceCount = this.n; for (const m of this.meshes) m.visible = this.n > 0; }
}

export class Debris {
  /** heightAt(x, z), maskAt(x, z, out), masks: uniforms { uMaskTex, uExtraTex, uWorld } for the leaf carpet */
  constructor(engine, { heightAt, maskAt, waterAt = () => 0, half, leaves, masks, seed = 11 }) {
    Object.assign(this, { engine, heightAt, maskAt, waterAt, half, seed }); this.tiles = new Map(); this.kinds = []; this.frustum = new THREE.Frustum(); this.m4 = new THREE.Matrix4(); this.sph = new THREE.Sphere(); this.last = new THREE.Vector3(1e9, 0, 0); this.stats = { tris: 0, instances: 0 }; this.trash = [];
    const solid = (name, vertex, surface, reach, defines, shadow = false) => createMaterial({ name, scatter: true, attrs: ['uv', 'color'], varyings: 'flat vec3 vTint;', uniforms: { uReach: { value: reach } }, vertex, surface, defines: { POROUS: 1, RECEIVE_CAR_AO: 1, ...defines }, probe: false, shadow });
    const wood = (len, lichen, contact) => ({ LENGTH_UV: len.toFixed(2), LICHEN: lichen.toFixed(2), CONTACT: contact.toFixed(3) });
    this._kind({ name: 'twig', reach: 15, cap: [240, 2200], lods: [[tubeGeometry(5, 7), 3], [tubeGeometry(3, 3), 15]], material: solid('debrisTwig', TWIG_VERTEX, WOOD_SURFACE, 15, wood(0.35, 0.3, 0.008)), contact: [0.07, 0.52, 0.5, 0], contactLods: 1 });
    this._kind({ name: 'chip', reach: 8, cap: [1100], lods: [[chipGeometry(), 8]], material: solid('debrisChip', CHIP_VERTEX, WOOD_SURFACE, 8, wood(0.12, 0.15, 0.007)), contact: [0.24, 0.62, 0.5, 0], contactLods: 1 });
    this._kind({ name: 'stone', reach: 14, cap: [240, 1500], lods: [[stoneGeometry(301, 1), 3.2], [stoneGeometry(302, 0), 14]], material: solid('debrisStone', STONE_VERTEX, STONE_SURFACE, 14, {}, true), contact: [1.7, 1.7, 0.75, 0], contactLods: 2, shadow: true });
    for (let i = 0; i < 3; i++) this._kind({ name: 'branch' + i, reach: 60, fade: 0.16, cap: [40, 260], lods: [[branchGeometry(410 + i * 7, 6, true), 14], [branchGeometry(410 + i * 7, 4, false), 60]], material: solid('debrisBranch', PLAIN_VERTEX, WOOD_SURFACE, 60, wood(1, 1, 0.022), true), contact: [0.16, 0.85, 0.5, 0], contactLods: 2, shadow: true });
    for (let i = 0; i < 2; i++) this._kind({ name: 'root' + i, reach: 42, fade: 0.16, cap: [40, 200], lods: [[rootGeometry(520 + i * 5, 7, 16), 13], [rootGeometry(520 + i * 5, 4, 8), 42]], material: solid('debrisRoot', PLAIN_VERTEX, WOOD_SURFACE, 42, wood(1.4, 0.8, 0.03), true), contact: [0.2, 1.05, 0.4, 0], contactLods: 2, shadow: true });
    this.id = Object.fromEntries(this.kinds.map((k, i) => [k.name, i])); this.reach = Math.max(...this.kinds.map(k => k.reach)); this.small = 15; this.placed = this.kinds.slice();
    this.carpet = new Carpet(engine, List, { heightAt, maskAt, half, leaves, masks }); this.kinds.push(...this.carpet.kinds);
  }
  _key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  _kind(o) {
    let from = 0; const f = o.fade ?? 0; o.lists = o.lods.map(([geometry, to], i) => {
      const list = new List(o.cap[i]), last = i === o.lods.length - 1; list.range = new THREE.Vector4(i ? from * (1 - f) : -2, i ? from : -1, last ? 1e8 : to * (1 - f), last ? 1e9 : to); list.base = list.range.clone(); from = to; list.tris = geometry.index.count / 3;
      // Small pieces switch levels at once, a dithered fade would show as dots on them. Big ones fade.
      const m = applyMaterial(new THREE.Mesh(list.geometry(geometry)), f ? o.material.withLod(list.range) : o.material, { probe: false, shadow: !!o.shadow }); m.userData.cascades = [0]; m.frustumCulled = false; m.name = `debris:${o.name}:${i}`; this.engine.addMesh(m); list.meshes.push(m);
      if (i < (o.contactLods ?? 0)) list.meshes.push(this._contact(list, o)); return list; });
    o.margin = o.fade ? 3 : 0.3; this.kinds.push(o);
  }
  _contact(list, o) {
    const quad = new THREE.PlaneGeometry(2, 2, 1, o.contact[1] / o.contact[0] > 3 ? 6 : 1).rotateX(-Math.PI / 2), m = new THREE.Mesh(list.geometry(quad), new THREE.RawShaderMaterial({ name: 'debrisContact', glslVersion: THREE.GLSL3, vertexShader: CONTACT_VERT, fragmentShader: CONTACT_FRAG, uniforms: { uGroundTex: G.uGroundTex, uGroundRect: G.uGroundRect, uCam: G.uCam, uShape: { value: new THREE.Vector4(...o.contact) }, uReach: { value: o.reach } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor }));
    m.frustumCulled = false; m.userData.mats = { blend: true }; m.layers.set(LAYER.TRANSPARENT); m.matrixAutoUpdate = false; this.engine.scene.add(m); return m;
  }
  /** Everything that lies in tile (i, j), one flat array per kind. Large pieces are generated for all tiles, small ones only near the camera. */
  _generate(i, j, small) {
    const out = this.placed.map(() => []), R = rng((hash2(i, j, this.seed) * 4294967296) >>> 0), m = {}, x0 = i * T, z0 = j * T, area = T * T, id = this.id;
    const put = (k, x, z, scale, yaw, lx, lz, seed, dy = 0) => out[k].push(x, this.heightAt(x, z) + dy, z, scale, yaw, lx, lz, seed);
    if (Math.abs(x0 + 2) < this.half - 3 && Math.abs(z0 + 2) < this.half - 3) {
      if (!small) this._large(i, j, R.fork(3), put, m);
      else {
        const spread = (count, fn) => { for (let n = 0; n < count; n++) { const x = x0 + R() * T, z = z0 + R() * T; fn(x, z, R(), (1 - (n + R()) / count) * 0.998); } }; // far: 1 to 0, see REACH
        // Of the small stuff the large pieces are seen from further away.
        spread(9 * area, (x, z, a, far) => { this.maskAt(x, z, m); if (a > (m.core > 0.45 ? 0.05 * smoothstep(-1.6, 0, m.edge) : 0.35 + 0.65 * m.litter)) return; const s = R() * 0.5 + far * 0.5; put(id.twig, x, z, 0.06 + 0.36 * s * s, R() * 6.283, 0, 0, far); });
        spread((4 + 14 * smoothstep(0.55, 0.8, noise2(x0 * 0.09, z0 * 0.09, 9))) * area, (x, z, a, far) => { this.maskAt(x, z, m); if (a > (m.core > 0.45 ? 0.04 : 0.25 + 0.6 * m.litter)) return; const s = R() * 0.5 + far * 0.5; put(id.chip, x, z, 0.016 + 0.06 * s * s, R() * 6.283, R.gauss() * 0.12, R.gauss() * 0.12, far); });
        spread(16 * area, (x, z, a, far) => { this.maskAt(x, z, m); if (a > (m.core > 0.45 ? 0.13 * (1 - m.rut) : 0.05) + 0.8 * m.rim + 0.75 * m.rock) return; const s = R() * 0.62 + far * 0.38; put(id.stone, x, z, (0.006 + 0.022 * s ** 4) * (1 + m.rock * 1.2), R() * 6.283, 0, 0, far, -0.002); });
      }
    }
    return out.map((a, k) => (a.length ? this._sorted(a, this.kinds[k].reach) : null));
  }
  /** Longest reach first: everything a tile shows at some distance is then one block from the start of the array. */
  _sorted(a, reach) {
    const n = a.length / 8, all = new Float32Array(a), far = new Float32Array(n); let ordered = true;
    for (let i = 0; i < n; i++) { far[i] = reach * reachOf(a[i * 8 + 7]) + 0.02; if (i && far[i] > far[i - 1]) ordered = false; }
    if (!ordered) { const at = Array.from(far, (_, i) => i).sort((x, y) => far[y] - far[x]), f = far.slice(); at.forEach((s, i) => { far[i] = f[s]; for (let k = 0; k < 8; k++) all[i * 8 + k] = a[s * 8 + k]; }); }
    return { all, far };
  }
  _large(i, j, R, put, m) {
    const id = this.id;
    if (R() < 0.34) { // brushwood; the big placed branches of the layout belong to the props
      const x = (i + R()) * T, z = (j + R()) * T; this.maskAt(x, z, m); if (m.edge > 0 && this.waterAt(x, z) < 0.3 && R() < 0.2 + m.litter * 0.8) put(id['branch' + R.int(0, 2)], x, z, R.range(0.35, 0.95), R() * 6.283, 0, 0, R()); }
    for (let n = 0; n < 2; n++) { // roots cross the lane border roughly at a right angle
      const x = (i + R()) * T, z = (j + R()) * T; this.maskAt(x, z, m); if (m.edge < -0.35 || m.edge > 1.3 || m.rim > 0.6 || R() > 0.42) continue; const e = 0.8, a = {}, ex = this.maskAt(x + e, z, a).edge - this.maskAt(x - e, z, a).edge, ez = this.maskAt(x, z + e, a).edge - this.maskAt(x, z - e, a).edge;
      put(id['root' + R.int(0, 1)], x, z, R.range(0.55, 1.05), Math.atan2(-ex, -ez) + R.gauss() * 0.5, 0, 0, R());
    }
  }
  update(camera) {
    const q = Math.min(1.25, Math.max(0.6, this.engine.quality.lod)), e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], jump = Math.hypot(cx - this.last.x, cz - this.last.z) > 12; this.last.set(cx, cy, cz);
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4); this.frame = (this.frame || 0) + 1; let budget = jump ? 1e9 : 2;
    const ty = 1 / camera.projectionMatrix.elements[5], tx = 1 / camera.projectionMatrix.elements[0]; this.view = { x: -e[8], y: -e[9], z: -e[10], cos: 1 / Math.hypot(1, tx, ty) };
    for (const k of this.placed) for (const l of k.lists) { l.n = 0; if (l.base.x >= 0) { l.range.x = l.base.x * q; l.range.y = l.base.y * q; } if (l.base.w < 1e8) { l.range.z = l.base.z * q; l.range.w = l.base.w * q; } }
    const n = Math.ceil(this.reach / T), ci = Math.floor(cx / T), cj = Math.floor(cz / T); this.order ??= this._order(n);
    for (const [di, dj, d] of this.order) {
      const i = ci + di, j = cj + dj, key = this._key(i, j), near = d < this.small + T; let t = this.tiles.get(key);
      if (!t) { if (budget <= 0) continue; if (!near) budget -= 0.05; else budget--; t = { big: this._generate(i, j, false), near: null, y: this.heightAt((i + 0.5) * T, (j + 0.5) * T) }; this.tiles.set(key, t); }
      if (near && !t.near) { if (budget <= 0 && !jump) continue; budget--; t.near = this._generate(i, j, true); }
      t.used = this.frame; this.sph.center.set((i + 0.5) * T, t.y + 0.2, (j + 0.5) * T); this.sph.radius = T * 0.95 + 1; if (!this.frustum.intersectsSphere(this.sph)) continue;
      const ax = Math.abs(cx - (i + 0.5) * T), az = Math.abs(cz - (j + 0.5) * T), low = Math.hypot(Math.max(0, ax - T / 2), Math.max(0, az - T / 2)), high = Math.hypot(ax + T / 2, az + T / 2, Math.abs(cy - t.y) + T);
      for (const set of near ? [t.big, t.near] : [t.big]) for (let k = 0; k < set.length; k++) if (set[k]) this._collect(this.kinds[k], set[k], low, high, cx, cy, cz);
    }
    this.carpet.update(cx, cy, cz, this.frustum.planes.slice(0, 4), q); // the side planes pass through the camera
    let tris = 0, count = 0; for (const k of this.kinds) for (const l of k.lists) { l.end(); tris += l.n * l.tris; count += l.n; } this.stats.tris = tris; this.stats.instances = count;
    if (this.tiles.size > KEEP * 2) for (const [k, t] of this.tiles) if (this.frame - t.used > 240) this.tiles.delete(k);
  }
  /** low, high: bounds of the distance to anything in the tile. */
  _collect(kind, { all, far }, low, high, cx, cy, cz) {
    let n = 0, end = far.length; while (n < end) { const m = (n + end) >> 1; if (far[m] > low) n = m + 1; else end = m; } if (!n) return;
    if (low > 7) for (const l of kind.lists) if (l.range.y <= low && high < l.range.z) { l.block(all, n); return; }
    // Tiles around the camera and on the border between two levels go piece by piece, against a cone around the view.
    const v = this.view; for (let k = 0, o = 0; k < n; k++, o += 8) {
      const x = all[o] - cx, y = all[o + 1] - cy, z = all[o + 2] - cz, d = Math.sqrt(x * x + y * y + z * z); if (d > far[k] || x * v.x + y * v.y + z * v.z < d * v.cos - kind.margin) continue;
      for (const l of kind.lists) if (d >= l.range.x && d < l.range.w) l.push(all, o);
    }
  }
  _order(n) { const o = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const d = Math.max(0, Math.hypot(i, j) - 0.71) * T; if (d < this.reach) o.push([i, j, d]); } return o.sort((a, b) => a[2] - b[2]); }
  dispose() { for (const k of this.kinds) for (const l of k.lists) for (const m of l.meshes) { this.engine.scene.remove(m); const i = this.engine.meshes.indexOf(m); if (i >= 0) this.engine.meshes.splice(i, 1); m.geometry.dispose(); } }
}
