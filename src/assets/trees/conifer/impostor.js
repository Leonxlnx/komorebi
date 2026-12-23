// Distant trees: every variant is photographed from VIEWS directions (albedo, normal, depth, occlusion). The shader turns a flat strip towards
// the camera, corrects the two nearest photographs with their depth and cross-fades them, then the engine lights the result like the real tree.
import * as THREE from 'three';
import { bakeArray, bakeMaterial } from '../../../core/bake.js';
import { createMaterial } from '../../../core/material.js';
import { DEAD, TINT_GLSL } from './sprays.js';
import { BARK_TONE_GLSL, LEAF_SAT, NEEDLE_GLSL } from './materials.js';

export const VIEWS = 8;
const FRAME = { w: 96, h: 384 };

// Normals are kept in front of the camera; a card that shows its underside gets the darker colour and the downward normal of an underside (see needles() in materials.js).
const LEAF_BAKE = /* glsl */`
void bake(inout Bake b){
  float l=floor(vColor.a*255.+.5), live=step(l,uDead-.5); vec4 c=texture(uC,vec3(vUv,l)), n=texture(uN,vec3(vUv,l)); b.alpha=c.a*mix(2.4,1.3,smoothstep(.2,.8,vColor.r))>.03+.94*hash12(gl_FragCoord.xy+vPos.xz*7.)?1.:0.;
  vec3 v=transpose(mat3(viewMatrix))*vec3(0.,0.,1.), N=normalize(vNrm); float under=step(dot(N,v),-.08); N=mix(N,-N*vec3(.8,1.,.8),under); float d=dot(N,v); b.normal=d<.16?normalize(N+v*(.16-d)):N;
  b.albedo=mix(c.rgb,leafTint(c.rgb,saturate(.295+vColor.b*.5)),live)*mix(1.,.72,under); b.ao=mix(.35,1.05,n.a)*vColor.r;
}`;
const WOOD_BAKE = /* glsl */`
void bake(inout Bake b){ vec4 c=texture(uC,vec3(vUv,uKind)), n=texture(uN,vec3(vUv,uKind)); vec3 a=barkTone(c.rgb,n.b)*.84; b.albedo=mix(a,luma(a)*vec3(1.09,1.,.88),.31); b.ao=n.a*vColor.r*mix(.6,1.,smoothstep(.03,.4,n.b)); }`;
const CULM_BAKE = 'void bake(inout Bake b){ b.albedo=culmColor(vUv,vColor.b,vColor.a)*.92*mix(.35,1.,smoothstep(.15,.95,vColor.r)); b.ao=mix(vColor.r,1.,.5); }';

/** trees: [{ wood, leaves, kind: bark layer | 'culm', radius, height }] -> { textures, material, geometry(i) } */
export function bakeImpostors(renderer, trees, { bark, boughs, culmGLSL }) {
  const leaf = bakeMaterial(LEAF_BAKE, { uniforms: { uC: { value: boughs.color }, uN: { value: boughs.normal }, uDead: { value: DEAD.boughs } }, uniformsGLSL: 'uniform highp sampler2DArray uC,uN; uniform float uDead;' + TINT_GLSL });
  const woods = [0, 1].map(k => bakeMaterial(WOOD_BAKE, { uniforms: { uC: { value: bark.color }, uN: { value: bark.normal }, uKind: { value: k } }, uniformsGLSL: 'uniform highp sampler2DArray uC,uN; uniform float uKind;' + BARK_TONE_GLSL })), culm = bakeMaterial(CULM_BAKE, { uniformsGLSL: culmGLSL });
  const groups = trees.map(t => { const g = new THREE.Group(); g.add(new THREE.Mesh(t.wood, t.kind === 'culm' ? culm : woods[t.kind]), new THREE.Mesh(t.leaves, leaf)); return g; });
  const camera = (t, k) => { const a = (k / VIEWS) * Math.PI * 2, c = new THREE.OrthographicCamera(-t.radius, t.radius, t.height / 2, -t.height / 2, 0, t.radius * 2); c.position.set(Math.sin(a) * t.radius, t.height / 2, Math.cos(a) * t.radius); c.lookAt(0, t.height / 2, 0); return c; };
  const textures = bakeArray(renderer, { width: FRAME.w, height: FRAME.h, layers: trees.length * VIEWS, ss: 4, bleed: 10, anisotropy: 4, layer: i => { const t = Math.floor(i / VIEWS); return { object: groups[t], camera: camera(trees[t], i % VIEWS) }; } });
  for (const m of [leaf, culm, ...woods]) m.dispose();
  return { textures, material: impostorMaterial(textures), geometry: i => stripGeometry(trees[i], i * VIEWS) };
}

/**
 * Vertical strip that follows the outline of the tree, so few empty pixels are shaded. uv.x is -1..1 across the photograph.
 * tangent.w switches the depth correction: bamboo culms are thinner than its steps and would break into pieces.
 */
function stripGeometry(t, layer) {
  const bands = 7, half = new Float32Array(bands + 1), H = t.height;
  for (const g of [t.wood, t.leaves]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / H, d = Math.hypot(p.getX(i), p.getZ(i)) / t.radius, f = Math.max(0, Math.min(bands - 1e-3, y * bands)), k = Math.floor(f); half[k] = Math.max(half[k], d); half[k + 1] = Math.max(half[k + 1], d); } }
  const pos = [], uv = [], tan = [], idx = []; for (let i = 0; i <= bands; i++) for (const s of [-1, 1]) { pos.push(s * half[i] * t.radius, (i / bands) * H, 0); uv.push(s * Math.min(1, half[i] * 1.03), i / bands); tan.push(t.radius, H, layer, t.kind === 'culm' ? 0 : 1); }
  for (let i = 0; i < bands; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(), n = pos.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(0.5), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('tangent', new THREE.Float32BufferAttribute(tan, 4)); g.setIndex(idx); return g;
}

function impostorMaterial(textures) {
  return createMaterial({
    name: 'conifer-impostor', scatter: true, side: 'double', attrs: ['uv', 'tangent'], defines: { LEAF_SAT },
    uniforms: { uImpC: { value: textures.color }, uImpN: { value: textures.normal } }, uniformsGLSL: 'uniform highp sampler2DArray uImpC,uImpN;',
    varyings: 'flat vec4 vImp; flat vec4 vImpR; vec2 vImpP; flat float vImpD;',
    vertex: /* glsl */`
    void vertexObject(inout Vertex v){
      #ifdef PASS_SHADOW
      vec2 d=normalize(uSunDir.xz+vec2(1e-4,0.)); // the light sees the tree from the sun
      #else
      vec2 d=normalize(uCam.xz-iA.xz+vec2(1e-4,0.));
      #endif
      float cy=cos(iB.x), sy=sin(iB.x); vec3 f=vec3(cy*d.x-sy*d.y,0.,sy*d.x+cy*d.y), r=vec3(f.z,0.,-f.x);
      vImp=vec4(fract(atan(f.x,f.z)/6.2831853)*${VIEWS}.,v.tan.x,v.tan.y,v.tan.z); vImpR=vec4(d.y,-d.x,d); vImpP=v.uv; vImpD=v.tan.w;
      v.pos=r*v.uv.x*v.tan.x+vec3(0.,v.uv.y*v.tan.y,0.); v.nrm=f;
    }`,
    alpha: /* glsl */`
    vec4 iC=vec4(0.), iN=vec4(0.); vec3 iW=vec3(0.);
    void view(float k,float w){
      float dl=(k-vImp.x)*6.2831853/${VIEWS}., c=cos(dl), s=sin(dl), R=vImp.y, u=vImpP.x*R, t=0., uk=u, layer=vImp.w+mod(k,${VIEWS}.); vec4 n;
      for(int i=0;i<3;i++){ uk=u*c-t*s; n=texture(uImpN,vec3(uk/R*.5+.5,vImpP.y,layer)); float z=n.b<.02?0.:(n.b*2.-1.)*R; t=(z*c-uk*s)*vImpD; }
      vec2 q=vec2(uk/R*.5+.5,vImpP.y); vec4 a=texture(uImpC,vec3(q,layer)); a.a*=smoothstep(.12,.04,abs(u*c-t*s-uk)/R)*step(abs(uk),R); // no surface found there: would be a loose speck
      vec2 e=n.rg*2.-1.; float nz=sqrt(max(1.-dot(e,e),0.)); vec3 r0=vec3(vImpR.x,0.,vImpR.y), f0=vec3(vImpR.z,0.,vImpR.w), rk=r0*c-f0*s, fk=r0*s+f0*c;
      float m=a.a*w; iC+=vec4(a.rgb*m,m); iN+=n*m; iW+=(rk*e.x+vec3(0.,e.y,0.)+fk*nz)*m;
    }
    float alphaAt(){ float k=floor(vImp.x), w=mix(smoothstep(.4,.6,vImp.x-k),vImp.x-k,vImpD); iC=vec4(0.); iN=vec4(0.); iW=vec3(0.); view(k,1.-w); view(k+1.,w);
      vec2 q=vImpP*vec2(${FRAME.w / 2}.,${FRAME.h}.), dx=dFdx(q), dy=dFdy(q); float m=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); return iC.a<.16?0.:.225+.55*min(iC.a*(1.12+.09*m),1.); }`,
    surface: /* glsl */`${NEEDLE_GLSL}
    void surface(inout Surface s){
      vec3 a=iC.rgb/max(iC.a,1e-3); float leaf=smoothstep(-.03,.09,(a.g-a.r)/(a.g+a.r)), d=(vSeed-.5)*.35; a*=mix(vec3(mix(.86,1.12,vSeed)),1.+d*vec3(.6,.376,-.2),leaf);
      needles(s,a,normalize(iW+vec3(0.,1e-4,0.)),iN.a/max(iC.a,1e-3),leaf,0.); s.trans*=1.5;
    }`,
  });
}
