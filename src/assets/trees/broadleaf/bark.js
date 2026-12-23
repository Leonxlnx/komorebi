// Bark tiles: plates, fissures, lichen crusts as a tiling relief, photographed into arrays like the leaves.
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial, prepareForBake } from '../../../core/bake.js';

export const BARK = { evergreen: 0, maple: 1, beech: 2 };
/** Size of one tile in metres. */
export const BARK_TILE = [0.42, 0.63];

const RELIEF = /* glsl */`
uniform int uKind;
float h2(vec2 p,vec2 per){ return hash12(mod(p,per)+.37); }
vec2 h22(vec2 p,vec2 per){ return hash22(mod(p,per)+.71); }
float pn(vec2 p,vec2 per){ p*=per; vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i,per),h2(i+vec2(1,0),per),f.x),mix(h2(i+vec2(0,1),per),h2(i+vec2(1,1),per),f.x),f.y); }
float pf(vec2 p,vec2 per){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*pn(p,per); per*=2.; a*=.5; } return s; }
// distance to the border of a cell, and the id of the cell
vec3 plates(vec2 p,vec2 per,float jit){ p*=per; vec2 i=floor(p),f=fract(p); vec2 mg,mr; float md=8.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),r=g+.5+(h22(i+g,per)-.5)*jit-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; } }
  float e=8.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec2 g=mg+vec2(x,y),r=g+.5+(h22(i+g,per)-.5)*jit-f; if(dot(mr-r,mr-r)>1e-4) e=min(e,dot(.5*(mr+r),normalize(r-mr))); } return vec3(e,h2(i+mg,per),md); }
float relief(vec2 p){
  vec2 q=p+(vec2(pf(p,vec2(4,3)),pf(p+.4,vec2(3,4)))-.5)*vec2(.09,.05);
  float h; if(uKind==0){ // evergreen oak: long shallow fissures, plates split by short cross cracks
    q+=(vec2(pf(p,vec2(18,9)),pf(p+.7,vec2(14,12)))-.5)*vec2(.045,.03); vec3 a=plates(q,vec2(13,4),1.),b=plates(q+.31,vec2(23,13),1.); float deep=smoothstep(.3,.62,pf(p+.27,vec2(7,3))); h=mix(.75,smoothstep(.0,.13,a.x),.35+.65*deep)*.5+smoothstep(0.,.2,b.x)*.14+a.y*.1+b.y*.09+(pf(q,vec2(34,11))-.5)*.5+.08; }
  else if(uKind==1){ // maple: smooth, fine vertical grain with shallow splits
    float g=pf(q,vec2(14,2)),s=pf(q+.2,vec2(30,3)); float split=smoothstep(.56,.7,g); h=.62-split*.28+(s-.5)*.34+(pf(q,vec2(20,20))-.5)*.14; }
  else { // beech: skin with horizontal wrinkles and lenticels
  float w=pf(vec2(q.x,q.y+.02*sin(q.x*12.566)),vec2(3,34)),l=pn(q,vec2(12,44))*pn(q+.5,vec2(9,30)); h=.55+(w-.5)*.17-smoothstep(.62,.8,l)*.24+(pf(q,vec2(6,6))-.5)*.3+(pf(q+.2,vec2(26,20))-.5)*.16; }
  return h; }
void bake(inout Bake b){
  vec2 p=vUv; float e=1./640.; float h=relief(p),hx=relief(p+vec2(e,0))-relief(p-vec2(e,0)),hy=relief(p+vec2(0,e))-relief(p-vec2(0,e));
  float wide=0.; for(int k=0;k<12;k++){ float a=float(k)*2.39996,r=sqrt((float(k)+.5)/12.)*.045; wide+=relief(p+vec2(cos(a),sin(a))*r); } wide/=12.;
  float cav=clamp((h-wide)*2.6+.72,0.,1.); float depth=uKind==0?.030:uKind==1?.014:.011;
  float lich=pf(p+.13,vec2(7,6))+.35*(pf(p,vec2(28,24))-.5); vec3 c; float spots=pf(p+.6,vec2(9,7))+.3*(pf(p,vec2(40,40))-.5);
  if(uKind==0){ c=mix(vec3(.020,.016,.012),vec3(.088,.074,.057),smoothstep(.2,.85,h)); c=mix(c,vec3(.10,.105,.076),smoothstep(.6,.66,lich)*.5); c=mix(c,vec3(.045,.06,.025),smoothstep(.6,.72,spots)*.5); }
  else if(uKind==1){ c=mix(vec3(.024,.019,.015),vec3(.078,.066,.052),smoothstep(.2,.8,h)); c=mix(c,vec3(.105,.11,.084),smoothstep(.6,.65,lich)*.5); c=mix(c,vec3(.045,.058,.025),smoothstep(.58,.7,spots)*.4); }
  else { c=mix(vec3(.040,.035,.029),vec3(.096,.088,.075),smoothstep(.25,.75,h)); vec3 r1=plates(p+(vec2(pf(p,vec2(16,16)),pf(p+.3,vec2(16,16)))-.5)*.05,vec2(9,7),1.); float ring=r1.y>.62?1.-smoothstep(.06,.10,r1.z*(1.+r1.y)*.55+(pf(p,vec2(40,40))-.5)*.1):0.; float crust=max(ring,smoothstep(.6,.68,lich)*.8); c=mix(c,vec3(.135,.138,.112)*(.8+.4*pf(p,vec2(50,50))),crust*.55); c=mix(c,vec3(.034,.036,.024),smoothstep(.6,.7,spots)*.5); h+=crust*.1; }
  b.albedo=c*(.75+.5*pf(p+.8,vec2(3,2))); b.ao=mix(.35,1.,cav); b.extraB=clamp(h,0.,1.);
  b.normal=normalize(vec3(-hx*depth/(2.*e)*1.9,-hy*depth/(2.*e)*1.3,1.));
}`;

/** -> { color, normal } arrays, one layer per bark kind (see BARK) */
export function bakeBark(renderer) {
  const g = prepareForBake(new THREE.PlaneGeometry(1, 1)), trash = [];
  const tex = bakeArray(renderer, { width: 512, height: 512, layers: 3, ss: 2, bleed: 0, wrap: true, layer: i => { const m = bakeMaterial(RELIEF, { uniforms: { uKind: { value: i } } }); trash.push(m); return { object: new THREE.Mesh(g, m), camera: bakeCamera(1, 1, { near: -0.5, far: 0.5 }) }; } });
  trash.forEach(m => m.dispose()); g.dispose(); return tex;
}
