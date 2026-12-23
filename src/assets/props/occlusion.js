// Sky occlusion per vertex: each mesh is photographed as a depth map from many directions, every vertex checks what it sees.
// All meshes share one result texture, so there is a single read-back.
import * as THREE from 'three';
import { Pass } from '../../core/pass.js';

const W = 512, MAP = 256, DIRS = 36;
const depthMat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, toneMapped: false,
  vertexShader: 'in vec3 position; uniform mat4 modelViewMatrix,projectionMatrix; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'precision highp float; layout(location=0) out vec4 o; void main(){ o=vec4(gl_FragCoord.z); }' });
const gather = /* glsl */`uniform sampler2D tPos,tNrm,tDepth; uniform mat4 uCamera; uniform vec3 uDir; uniform vec4 uGround; uniform float uBias;
void main(){ ivec2 q=ivec2(gl_FragCoord.xy); vec4 P=texelFetch(tPos,q,0); vec3 n=normalize(texelFetch(tNrm,q,0).xyz); float w=dot(n,uDir); if(P.w<.5||w<=0.){ o=vec4(0.); return; }
  w*=uDir.y>0.?.55+.45*uDir.y:.34; vec3 p=P.xyz+n*uBias*1.6; vec4 c=uCamera*vec4(p,1.); vec3 s=c.xyz*.5+.5; float vis=0.; vec2 px=1./vec2(textureSize(tDepth,0));
  for(int i=0;i<4;i++){ vec2 u=s.xy+(vec2(i&1,i>>1)-.5)*px*1.4; vis+=textureLod(tDepth,u,0.).r>s.z-uBias*uGround.w?.25:0.; }
  if(uDir.y<0.&&uGround.y>-1e3&&p.y<uGround.y+.05) vis*=.4; o=vec4(w*vis,w,0.,1.); }`;

/** entries: [{ geometry, ground: height of the floor or null, strength }]; writes the result into the alpha channel of the color attribute (0.5 = open). */
export function bakeOcclusion(renderer, entries) {
  let rows = 0; for (const e of entries) { e.row = rows; e.rows = Math.ceil(e.geometry.attributes.position.count / W); rows += e.rows; }
  const pos = new Float32Array(W * rows * 4), nrm = new Float32Array(W * rows * 4);
  for (const e of entries) { const p = e.geometry.attributes.position, n = e.geometry.attributes.normal; for (let i = 0; i < p.count; i++) { const k = (e.row * W + i) * 4; pos[k] = p.getX(i); pos[k + 1] = p.getY(i); pos[k + 2] = p.getZ(i); pos[k + 3] = 1; nrm[k] = n.getX(i); nrm[k + 1] = n.getY(i); nrm[k + 2] = n.getZ(i); } }
  const tex = d => { const t = new THREE.DataTexture(d, W, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }, tPos = tex(pos), tNrm = tex(nrm);
  const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, map = new THREE.WebGLRenderTarget(MAP, MAP, { type: THREE.FloatType, format: THREE.RedFormat, ...near }), sum = new THREE.WebGLRenderTarget(W, rows, { type: THREE.HalfFloatType, depthBuffer: false, ...near }), out = new THREE.WebGLRenderTarget(W, rows, { depthBuffer: false, ...near });
  const pass = new Pass('occlusion', gather, { tPos: { value: tPos }, tNrm: { value: tNrm }, tDepth: { value: map.texture }, uCamera: { value: new THREE.Matrix4() }, uDir: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector4() }, uBias: { value: 0.01 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), depthMat), cam = new THREE.OrthographicCamera(); mesh.frustumCulled = false; scene.add(mesh); cam.matrixAutoUpdate = false;
  const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setClearColor(0, 0); renderer.setRenderTarget(sum); renderer.clear(true, false, false); renderer.setClearColor(0xffffff, 1);
  for (const e of entries) {
    e.geometry.computeBoundingSphere(); const { center, radius: r } = e.geometry.boundingSphere; mesh.geometry = e.geometry; sum.viewport.set(0, e.row, W, e.rows);
    for (let i = 0; i < DIRS; i++) {
      const y = 1 - (i + 0.5) / DIRS * 1.62, s = Math.sqrt(1 - y * y), a = i * 2.39996, d = pass.u.uDir.value.set(Math.cos(a) * s, y, Math.sin(a) * s);
      cam.left = cam.bottom = -r * 1.02; cam.right = cam.top = r * 1.02; cam.near = 0; cam.far = r * 4; cam.updateProjectionMatrix();
      cam.matrix.lookAt(d, new THREE.Vector3(), Math.abs(y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).setPosition(center.x + d.x * r * 2, center.y + d.y * r * 2, center.z + d.z * r * 2); cam.matrixWorld.copy(cam.matrix); cam.matrixWorldInverse.copy(cam.matrix).invert();
      renderer.setRenderTarget(map); renderer.clear(true, true, false); renderer.render(scene, cam);
      pass.u.uCamera.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const texel = 2 * r / MAP; pass.u.uBias.value = texel * 1.1; pass.u.uGround.value.set(0, e.ground ?? -1e4, 0, 1.6 / (4 * r)); pass.render(renderer, sum);
    }
  }
  renderer.setClearColor(color, alpha); sum.viewport.set(0, 0, W, rows);
  new Pass('occlusionOut', 'uniform sampler2D tS; void main(){ vec4 s=texelFetch(tS,ivec2(gl_FragCoord.xy),0); o=vec4(vec3(s.g>0.?s.r/s.g:1.),1.); }', { tS: { value: sum.texture } }).render(renderer, out);
  const px = new Uint8Array(W * rows * 4); renderer.readRenderTargetPixels(out, 0, 0, W, rows, px); renderer.setRenderTarget(null);
  for (const e of entries) { const c = e.geometry.attributes.color; for (let i = 0; i < c.count; i++) { const v = px[(e.row * W + i) * 4] / 255; c.array[i * 4 + 3] = Math.round(127.5 * (1 - (1 - Math.min(1, v * 1.08)) * (e.strength ?? 1))); } c.needsUpdate = true; }
  for (const o of [tPos, tNrm, map, sum, out]) o.dispose();
}
