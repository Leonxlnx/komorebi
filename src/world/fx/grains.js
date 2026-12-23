// Clods, small stones, chips of wood and leaves, crumbs and drops thrown by the tyres. Real little bodies on ballistic paths: one bounce, then they roll out and lie still.
import * as THREE from 'three';
import { applyMaterial, createMaterial } from '../../core/material.js';
import { rng } from '../../core/rng.js';
import { SpawnRing } from './common.js';

function lump(detail, rough, seed) { // broken bit of soil: an uneven icosahedron with hard edges
  const g = detail ? new THREE.IcosahedronGeometry(1, 0) : new THREE.OctahedronGeometry(1, 0), p = g.attributes.position, r = rng(seed), seen = new Map();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!seen.has(k)) seen.set(k, 1 + (r() - 0.5) * rough); const s = seen.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); }
  g.deleteAttribute('uv'); g.computeVertexNormals(); return g;
}

const VERTEX = /* glsl */`
vec3 grainLocal; float grainSize;
// Flight with linear air drag. k: drag, g: fall speed limit from it.
vec3 fly(vec3 p,vec3 v0,float k,float t){ float e=(1.-exp(-k*t))/k; vec3 vt=vec3(0.,-9.81/k,0.); return p+vt*t+(v0-vt)*e; }
vec3 speedAt(vec3 v0,float k,float t){ vec3 vt=vec3(0.,-9.81/k,0.); return vt+(v0-vt)*exp(-k*t); }
float landing(vec3 p,vec3 v0,float k,float lift){ // time of touch down on the height field
  float h=max(p.y-groundHeight(p.xz)-lift,0.), t=(v0.y+sqrt(v0.y*v0.y+19.62*h))/9.81; t=max(t,.02);
  for(int i=0;i<4;i++){ vec3 q=fly(p,v0,k,t), s=speedAt(v0,k,t); t=max(.01,t+(q.y-groundHeight(q.xz)-lift)/max(-s.y,.8)); } return t; }
vec3 path(float age,out float turn){
  float k=gC.y, lift=gC.x*.45; vec3 p=gA.xyz, v0=gB.xyz; float t1=landing(p,v0,k,lift); turn=min(age,t1);
  if(age<t1) return fly(p,v0,k,age);
  vec3 q=fly(p,v0,k,t1), s=speedAt(v0,k,t1); q.y=groundHeight(q.xz)+lift; vec3 b=vec3(s.x*.38,min(-s.y*.24,1.4),s.z*.38); float a2=age-t1, t2=landing(q,b,k,lift); turn+=min(a2,t2)*1.4;
  if(a2<t2) return fly(q,b,k,a2);
  vec3 e=fly(q,b,k,t2); float a3=a2-t2; vec2 slide=speedAt(b,k,t2).xz*.5; e.xz+=slide*(1.-exp(-a3*7.))/7.; turn+=(1.-exp(-a3*7.))/7.*1.2; e.y=groundHeight(e.xz)+lift; return e;
}
mat3 spinMat(vec3 a,float t){ float c=cos(t), s=sin(t); vec3 k=a*(1.-c); return mat3(k.x*a.x+c,k.x*a.y+a.z*s,k.x*a.z-a.y*s, k.y*a.x-a.z*s,k.y*a.y+c,k.y*a.z+a.x*s, k.z*a.x+a.y*s,k.z*a.y-a.x*s,k.z*a.z+c); }
mat3 pose(float age,float turn){
  if(gC.w>1.5&&gC.w<2.5){ vec3 y=normalize(speedAt(gB.xyz,gC.y,max(age,0.))), x=normalize(cross(y,vec3(.31,.1,.94))); return mat3(x,y,cross(x,y)); }
  vec3 ax=normalize(hash32(vec2(gC.z*311.,7.))-.5); return spinMat(ax,gC.z*40.+turn*(6.+22.*fract(gC.z*17.)));
}
void vertexObject(inout Vertex v){
  float age=uTime-gA.w, life=gB.w; vec3 h=hash32(vec2(gC.z*97.,3.)); vGrain=vec2(gC.z,gC.w); v.seed=gC.z;
  grainSize=gC.x*(1.-smoothstep(life*.75,life,age)); if(age<0.||age>life||grainSize<=0.){ v.pos=vec3(0.,-1e4,0.); grainSize=0.; return; }
  // Never thinner than the pixel grid can hold, otherwise far crumbs flicker.
  float turn; vec3 at=path(age,turn); float d=distance(at,uCam); grainSize=max(grainSize,min(d*uPixel*.55,gC.x*2.2)); if(d<.3) grainSize=0.;
  // Chips are flat splinters, drops are drawn out along their way, everything else is a lump.
  vec3 shape=mix(vec3(.65),vec3(1.15),h); if(gC.w>2.5) shape*=vec3(1.,.16,.34); else if(gC.w>1.5) shape=vec3(.7,1.+min(length(gB.xyz)*.5,3.),.7);
  mat3 M=pose(age,turn); grainLocal=v.pos*shape; v.pos=at+M*grainLocal*grainSize; v.nrm=M*v.nrm; v.origin=at;
}
vec3 vertexWorld(vec3 wp,Vertex v,float t){ if(t>=uTime||grainSize==0.) return wp; float turn; vec3 at=path(max(t-gA.w,0.),turn); return at+pose(t-gA.w,turn)*grainLocal*grainSize; }`;

const SURFACE = /* glsl */`
void surface(inout Surface s){
  float kind=vGrain.y, n=hash11(vGrain.x*53.);
  if(kind<.5){ s.albedo=mix(vec3(.050,.036,.025),vec3(.105,.078,.055),n); s.roughness=.95; }                                     // soil
  else if(kind<1.5){ s.albedo=mix(vec3(.13,.125,.115),vec3(.24,.225,.20),n)*(n>.85?1.5:1.); s.roughness=.7; }                   // stone
  else if(kind>2.5){ s.albedo=mix(vec3(.17,.105,.055),vec3(.30,.235,.155),n)*(.8+.4*hash11(vGrain.x*91.)); s.roughness=.85; }      // fresh wood and dry leaf
  else { s.albedo=vec3(.030,.030,.029); s.roughness=.12; s.f0=.055; s.trans=vec3(.16); s.normal=normalize(s.normal+normalize(uCam-vWP)*.6); } // muddy water
}`;

/** One pool: `count` bodies from the same lump. */
export class Grains {
  constructor(engine, { count, fine, name }) {
    const base = lump(!fine, fine ? 0.5 : 0.7, 11), g = new THREE.InstancedBufferGeometry(); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); if (base.index) g.setIndex(base.index);
    this.pixel = { value: 0.001 }; this.ring = new SpawnRing(g, count, ['gA', 'gB', 'gC']);
    this.material = createMaterial({ name: `fx:${name}`, probe: false, defines: { POROUS: 1, RECEIVE_CAR_AO: 1 }, varyings: 'flat vec2 vGrain;', uniforms: { uPixel: this.pixel },
      vertexDecl: 'in vec4 gA, gB, gC; uniform float uPixel; float groundHeight(vec2 p);', vertex: VERTEX, surface: SURFACE });
    this.mesh = new THREE.Mesh(g, this.material.main); this.mesh.name = `fx:${name}`; this.mesh.frustumCulled = false; this.mesh.userData.cascades = [0];
    applyMaterial(this.mesh, this.material, { probe: false, shadow: !fine }); engine.addMesh(this.mesh); this.mesh.visible = false;
  }
  /** kind: 0 soil, 1 stone, 2 water, 3 chip */
  add(x, y, z, vx, vy, vz, birth, life, size, drag, seed, kind) {
    const i = this.ring.spawn(birth + life), d = this.ring.data;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = birth; d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life; d[i + 8] = size; d[i + 9] = drag; d[i + 10] = seed; d[i + 11] = kind;
  }
  update(now, pixel) { this.pixel.value = pixel; this.mesh.visible = this.ring.flush(now); }
  dispose() { this.mesh.geometry.dispose(); }
}
