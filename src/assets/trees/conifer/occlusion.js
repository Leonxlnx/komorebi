// Turns the baked height channel into ambient occlusion, so cracks in bark and gaps between needles darken by themselves.
import * as THREE from 'three';
import { Pass } from '../../../core/pass.js';

const FRAG = /* glsl */`
uniform sampler2DArray tN,tC; uniform float uLayer,uWrap,uGain; uniform vec2 uStep,uAspect; uniform vec2 uFloor;
float hAt(vec2 q){ if(uWrap<.5) q=clamp(q,0.,1.); vec3 c=vec3(q,uLayer); float a=textureLod(tC,c,0.).a; return mix(uFloor.x,textureLod(tN,c,0.).b,uFloor.y>.5?a:1.); }
void main(){
  vec4 n=textureLod(tN,vec3(uv,uLayer),0.); float h=n.b, occ=0.; float rot=hash12(gl_FragCoord.xy)*.8;
  for(int i=0;i<10;i++){ float a=(float(i)+rot)*.6283185, best=0.; vec2 d=vec2(cos(a),sin(a))*uAspect;
    for(int k=1;k<=6;k++){ float t=float(k)/6.; t*=t; float s=(hAt(uv+d*t*uStep)-h)*uGain/(t+.06); best=max(best,s*(1.-t*.55)); }
    occ+=best/(1.+best); }
  o=vec4(n.rgb,n.a*saturate(1.-occ*.1)); }`;

/**
 * textures: result of bakeArray. radius: reach in uv units, gain: height range divided by reach (how steep the relief is), wrap: tiling layer,
 * floor: null or the height that empty texels stand for. Returns the same shape with a new normal array, the old one is freed.
 */
export function bakeOcclusion(renderer, textures, { radius, gain, wrap = false, floor = null, aspect = 1 }) {
  const src = textures.normal, { width, height, depth } = src.image;
  const target = new THREE.WebGLArrayRenderTarget(width, height, depth, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }), t = target.texture;
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = src.wrapS; t.anisotropy = src.anisotropy;
  const pass = new Pass('bakeOcclusion', FRAG, { tN: { value: src }, tC: { value: textures.color }, uLayer: { value: 0 }, uWrap: { value: wrap ? 1 : 0 }, uGain: { value: gain }, uStep: { value: new THREE.Vector2(radius, radius) }, uAspect: { value: new THREE.Vector2(1, aspect) }, uFloor: { value: new THREE.Vector2(floor ?? 0, floor === null ? 0 : 1) } });
  for (let i = 0; i < depth; i++) { t.generateMipmaps = i === depth - 1; pass.u.uLayer.value = i; pass.render(renderer, target, i); }
  renderer.setRenderTarget(null); pass.material.dispose(); src.dispose();
  return { color: textures.color, normal: t };
}
