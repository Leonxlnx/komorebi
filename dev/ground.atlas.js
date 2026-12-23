// Flat view of the baked leaf atlas and ground tiles, for judging them without scene light.
import * as THREE from 'three';
import { Pass } from '../src/core/pass.js';
import { prepareTerrain } from '../src/world/terrain.js';
import { GROUND } from '../src/world/terrain/tiles.js';
import { LEAVES, TINTS } from '../src/world/terrain/leaves.js';

export async function atlasView(q) {
  const canvas = document.getElementById('c'), r = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true });
  r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setSize(innerWidth, innerHeight, false); r.autoClear = false;
  const t0 = performance.now(), { leaves, tiles } = await prepareTerrain({ renderer: r, quality: { name: q.get('q') || 'high' } }); r.setRenderTarget(null); r.setViewport(0, 0, innerWidth, innerHeight);
  const names = Object.keys(TINTS), tint = LEAVES.map((_, i) => new THREE.Vector3(...TINTS[names[i % names.length]]));
  const show = new Pass('atlas', `uniform sampler2DArray tC,tN; uniform vec3 uTint[${LEAVES.length}]; uniform float uMode,uAspect; void main(){ vec2 g=vec2(4.*uAspect,4.), p=uv*g; ivec2 c=ivec2(p); int k=(3-c.y)*int(4.*uAspect+.01)+c.x; if(k>=${LEAVES.length}){ o=vec4(0.); return; } vec2 f=fract(p); vec4 a=texture(tC,vec3(f,k)),n=texture(tN,vec3(f,k)); vec3 N=vec3(n.xy*2.-1.,0.); N.z=sqrt(max(0.,1.-dot(N.xy,N.xy))); float l=.35+.75*max(0.,dot(N,normalize(vec3(-.5,.6,.6)))); vec3 col=uMode<.5?a.rgb*uTint[k]*l*2.2:uMode<1.5?a.rgb:n.xyz; col=mix(vec3(.02),col,a.a); o=vec4(pow(col,vec3(1./2.2)),1.); }`,
    { tC: { value: leaves.color }, tN: { value: leaves.normal }, uTint: { value: tint }, uMode: { value: 0 }, uAspect: { value: innerWidth / innerHeight } });
  const tile = new Pass('tile', `uniform sampler2DArray tC,tD; uniform float uL,uMode; void main(){ vec3 p=vec3(uv,uL); vec4 a=texture(tC,p),d=texture(tD,p); vec3 N=vec3(d.xy*2.-1.,0.); N.z=sqrt(max(0.,1.-dot(N.xy,N.xy))); float l=(.55+.45*dot(N,normalize(vec3(-.4,.55,.7))))*d.b; vec3 c=uMode<.5?a.rgb*l*2.6:uMode<1.5?a.rgb:uMode<2.5?vec3(a.a):uMode<3.5?vec3(d.b):d.xyz*vec3(1,1,0); o=vec4(uMode>1.5?c:pow(c,vec3(1./2.2)),1.); }`, { tC: { value: tiles.color }, tD: { value: tiles.detail }, uL: { value: 0 }, uMode: { value: 0 } });
  window.__shot = async s => {
    const [name, mode] = s.split('_'); if (name in GROUND) { tile.u.uL.value = GROUND[name]; tile.u.uMode.value = { albedo: 1, height: 2, ao: 3, normal: 4 }[mode] ?? 0; tile.render(r, null); return; } show.u.uMode.value = { lit: 0, pattern: 1, normal: 2 }[s] ?? 0; show.render(r, null); };
  console.log('bake ms', Math.round(performance.now() - t0)); await window.__shot(q.get('view') || 'lit'); window.__ready = true;
}
