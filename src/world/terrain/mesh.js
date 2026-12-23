// Terrain geometry: a quadtree of patches (CDLOD). One 16 x 16 patch is instanced, the vertex shader lifts it onto the height
// texture and slides odd vertices onto the coarser grid before the level changes, so there are neither cracks nor pops.
import * as THREE from 'three';

const QUADS = 16, CELL = 0.5, LEVELS = 7; // level 0: 8 m patches with 0.5 m quads, level 6: 512 m patches with 32 m quads
/** Height of the drawn triangles, not of the smooth texture between them: thin things that lie flat must not flicker through the ground. */
export const ON_MESH = /* glsl */`
float meshHeight(vec2 p){ ivec2 n=textureSize(uGroundTex,0)-1; vec2 g=(p-uGroundRect.xy)/uGroundRect.zw*vec2(n+1)-.5; ivec2 i=clamp(ivec2(floor(g)),ivec2(0),n-1); vec2 f=clamp(g-vec2(i),0.,1.);
  float b=texelFetch(uGroundTex,i+ivec2(1,0),0).r, c=texelFetch(uGroundTex,i+ivec2(0,1),0).r; bool near=f.x+f.y<1.; float a=texelFetch(uGroundTex,near?i:i+1,0).r; if(!near) f=1.-f.yx; return a+f.x*(b-a)+f.y*(c-a); }`;
export const NODE = /* glsl */`
in vec4 aNode; uniform vec4 uMorph; float groundHeight(vec2 p);
vec3 terrainPoint(inout vec3 nrm){
  vec2 g=position.xz*${QUADS}.; float cell=aNode.z/${QUADS}.; vec2 p=aNode.xy+g*cell;
  float range=uMorph.x*exp2(aNode.w), k=clamp((distance(p,uCam.xz)/range-uMorph.y)/(1.-uMorph.y),0.,1.);
  p-=fract(g*.5)*2.*cell*k; float e=mix(cell,cell*2.,k); float y=groundHeight(p);
  nrm=normalize(vec3(groundHeight(p-vec2(e,0.))-groundHeight(p+vec2(e,0.)),2.*e,groundHeight(p-vec2(0.,e))-groundHeight(p+vec2(0.,e))));
  return vec3(p.x,y,p.y); }`;

export function patchGeometry(cap) {
  const g = new THREE.InstancedBufferGeometry(), n = QUADS + 1, pos = new Float32Array(n * n * 3), nrm = new Float32Array(n * n * 3).fill(0), idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3; pos[k] = i / QUADS; pos[k + 2] = j / QUADS; nrm[k + 1] = 1; }
  // All diagonals run the same way: a collapsed 2 x 2 block then equals one quad of the coarser level.
  for (let j = 0; j < QUADS; j++) for (let i = 0; i < QUADS; i++) { const a = j * n + i, b = a + 1, c = a + n; idx.push(a, c, b, b, c, c + 1); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setIndex(idx);
  const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aNode', a); g.instanceCount = 0; return g;
}

export class TerrainTree {
  /** ground: grid from buildGround. range: distance in metres up to which level 0 is used, doubles per level.
   *  morph: where inside the range the slide starts. Distances are
   *  horizontal, so slopes cannot open a seam: it is closed while 2 * morph * range > range + 22.6 (diagonal of a split patch). */
  constructor(ground, { range = 44, morph = 0.78, cap = 1200 } = {}) {
    this.ground = ground; this.range = this.baseRange = range; this.cap = cap; this.geometry = patchGeometry(cap); this.uMorph = { value: new THREE.Vector4(range, morph, 0, 0) };
    this.frustum = new THREE.Frustum(); this.m4 = new THREE.Matrix4(); this.box = new THREE.Box3(); this.stats = { patches: 0, tris: 0, perLevel: new Array(LEVELS).fill(0) };
    // Height bounds per patch: level 0 from the grid, every other level from its four children.
    const side = Math.round(ground.size / (QUADS * CELL)), n = ground.n, sub = (n - 1) / side; this.bounds = [];
    let s = side, lo = new Float32Array(s * s), hi = new Float32Array(s * s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { let a = 1e9, b = -1e9; for (let y = 0; y <= sub; y++) { const row = Math.round(j * sub + y) * n; for (let x = 0; x <= sub; x++) { const v = ground.data[row + Math.round(i * sub + x)]; if (v < a) a = v; if (v > b) b = v; } } lo[j * s + i] = a; hi[j * s + i] = b; }
    this.bounds.push({ s, lo, hi }); this.top = 0;
    while (s > 1 && this.top < LEVELS - 1) { const h = s >> 1, l2 = new Float32Array(h * h), h2 = new Float32Array(h * h); for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) { const q = [0, 1, s, s + 1].map(o => j * 2 * s + i * 2 + o); l2[j * h + i] = Math.min(...q.map(k => lo[k])); h2[j * h + i] = Math.max(...q.map(k => hi[k])); } s = h; lo = l2; hi = h2; this.bounds.push({ s, lo, hi }); this.top++; }
  }
  _node(level, i, j, inside) {
    const b = this.bounds[level], size = QUADS * CELL * 2 ** level, x = this.ground.x0 + i * size, z = this.ground.z0 + j * size, k = j * b.s + i, lo = b.lo[k], hi = b.hi[k], c = this.cam;
    if (!inside) { this.box.min.set(x, lo - 0.1, z); this.box.max.set(x + size, hi + 0.1, z + size); if (!this.frustum.intersectsBox(this.box)) return; }
    if (level > 0) {
      const r = this.range * 2 ** (level - 1), dx = Math.max(x - c.x, 0, c.x - x - size), dz = Math.max(z - c.z, 0, c.z - z - size);
      if (dx * dx + dz * dz < r * r) { const near = (c.x > x + size / 2 ? 1 : 0) + (c.z > z + size / 2 ? 2 : 0); for (const f of [0, 1, 2, 3]) { const q = near ^ f; this._node(level - 1, i * 2 + (q & 1), j * 2 + (q >> 1), false); } return; } // near before far
    }
    if (this.n >= this.cap) return; const a = this.geometry.attributes.aNode.array, o = this.n++ * 4; a[o] = x; a[o + 1] = z; a[o + 2] = size; a[o + 3] = level; this.stats.perLevel[level]++;
  }
  update(camera, scale = 1) {
    this.cam = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld); this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4);
    this.uMorph.value.x = this.range = this.baseRange * Math.max(1, scale); this.n = 0; this.stats.perLevel.fill(0);
    const s = this.bounds[this.top].s, size = QUADS * CELL * 2 ** this.top, far = k => Math.hypot(this.ground.x0 + (k % s + 0.5) * size - this.cam.x, this.ground.z0 + (Math.floor(k / s) + 0.5) * size - this.cam.z); this.roots ??= Array.from({ length: s * s }, (_, k) => k);
    for (const k of this.roots.sort((a, b) => far(a) - far(b))) this._node(this.top, k % s, Math.floor(k / s), false);
    const at = this.geometry.attributes.aNode; at.clearUpdateRanges(); at.addUpdateRange(0, this.n * 4); at.needsUpdate = true; this.geometry.instanceCount = this.n; this.stats.patches = this.n; this.stats.tris = this.n * QUADS * QUADS * 2;
  }
}

/** Static disc for the reflection probe: fine at the car, coarse far away, moved along with the probe. */
export function probeDisc(radius = 160, rings = 26, segments = 40) {
  const pos = [0, 0, 0], idx = []; for (let r = 1; r <= rings; r++) for (let s = 0; s < segments; s++) { const d = radius * (r / rings) ** 2.6 + r * 0.25, a = s / segments * Math.PI * 2; pos.push(Math.cos(a) * d, 0, Math.sin(a) * d); }
  for (let s = 0; s < segments; s++) { const t = (s + 1) % segments; idx.push(0, 1 + t, 1 + s); for (let r = 0; r < rings - 1; r++) { const a = 1 + r * segments, b = a + segments; idx.push(a + s, a + t, b + s, a + t, b + t, b + s); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); return g;
}
