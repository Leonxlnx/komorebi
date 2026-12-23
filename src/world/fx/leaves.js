// Loose leaves: draws the simulated plates as curled, veined leaf blades. Opaque, so they get depth, motion vectors, shadows and forest light.
import * as THREE from 'three';
import { BAKE_GLSL } from '../../core/bake.js';
import { applyMaterial, createMaterial } from '../../core/material.js';
import { v } from './common.js';
import { LEAVES, LEAF_SIZE, bakeLeaves } from './leafbake.js';
import { FALLERS, LEAF_COUNT, LEAF_GRID, LeafSim } from './leafsim.js';

/** Blade as a 2 x 3 grid. It is bent in the vertex shader, every leaf in its own way. */
function bladeGrid() {
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [], nx = 2, ny = 3;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(i / nx - 0.5, 0, j / ny - 0.5);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; if ((i + j) & 1) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, b, b + 1, a, b + 1, a + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); g.instanceCount = LEAF_COUNT; return g;
}

const VERTEX = /* glsl */`
vec3 leafLocal; float leafSize;
vec3 turn(vec4 q,vec3 a){ return a+2.*cross(q.xyz,cross(q.xyz,a)+q.w*a); }
void vertexObject(inout Vertex v){
  ivec2 c=ivec2(gl_InstanceID%${LEAF_GRID},gl_InstanceID/${LEAF_GRID}); vec4 a=texelFetch(tNow0,c,0), b=texelFetch(tNow1,c,0), q=texelFetch(tNow2,c,0);
  vec3 h=hash32(vec2(c)+.5), k=hash32(vec2(c)*1.7+9.); int kind=int(k.x*${LEAVES.length}.); if(gl_InstanceID<${FALLERS}&&k.y<.5) kind=k.y<.2?6:k.y<.36?1:5; // fresh ones come from the green and yellow crowns
  leafSize=mix(.052,.098,h.x)*uSizes[kind].y*b.w*smoothstep(.6,2.0,distance(a.xyz,uCam)); // one leaf right at the lens would cover half the car
  float w=uSizes[kind].x; vec3 p=v.pos; v.uv=vec2(p.x*w+.5,.5-p.z); p.x*=w;
  // Dry leaves curl along the midrib and roll up at the tip.
  float cup=mix(.25,2.3,h.y*h.y)*(h.z<.2?-1.:1.), roll=(k.z-.3)*2.2; float y=cup*p.x*p.x+roll*p.z*p.z*.55+.10*sin(p.z*7.+h.x*20.)*p.x*2.; vec2 slope=vec2(2.*cup*p.x+.2*sin(p.z*7.+h.x*20.),1.1*roll*p.z);
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y)), t=normalize(vec3(1.,slope.x,0.));
  leafLocal=vec3(p.x*(1.-.10*abs(cup)*abs(p.x)*2.),y,p.z*(1.-.05*abs(roll)));
  v.pos=a.xyz+turn(q,leafLocal*leafSize); v.nrm=turn(q,n); v.tan=vec4(turn(q,t),1.); v.seed=h.z; v.origin=a.xyz;
  vLayer=float(kind); vTint=vec3(.64+.44*k.z,h.y,a.w<0.?1.:0.);
  if(b.w<.02||distance(a.xyz,uCam)<.22) v.pos=vec3(0.,-1e4,0.);
}
vec3 vertexWorld(vec3 wp,Vertex v,float t){ // the state before this frame gives the motion vector
  if(t>=uTime) return wp;
  ivec2 c=ivec2(gl_InstanceID%${LEAF_GRID},gl_InstanceID/${LEAF_GRID}); vec3 a=texelFetch(tOld0,c,0).xyz; if(distance(a,v.origin)>3.) return wp;
  return a+turn(texelFetch(tOld2,c,0),leafLocal*leafSize);
}`;

const SURFACE = /* glsl */`
void surface(inout Surface s){
  vec4 a=texture(uLeafC,vec3(vUV,vLayer)), b=texture(uLeafN,vec3(vUV,vLayer)); vec3 N=s.normal;
  s.normal=cardNormal(b.rg,N,vTan.xyz,1.1);
  s.albedo=a.rgb*vTint.x*(gl_FrontFacing?1.:.96)*vec3(1.04,.83,.64); s.albedo=mix(s.albedo,vec3(luma(s.albedo))*vec3(1.05,1.,.92),gl_FrontFacing?.0:.12); // paler below
  s.trans=uSunCol.r>1.?s.albedo*vec3(1.15,.90,.42)*.95:vec3(0.); // without sun they are lit like the litter they come from, not like leaves deep in a crown
  s.roughness=mix(.72,.52,vTint.y); s.ao=mix(mix(.45,1.,smoothstep(.0,.05,vRelH)),1.,vTint.z);
}`;

export class Leaves {
  constructor(engine, map) {
    this.engine = engine; const baked = this.baked = bakeLeaves(engine.renderer), sim = this.sim = new LeafSim(engine.renderer, map);
    const sizes = LEAVES.map(l => new THREE.Vector2(l.width, l.veins === 'palm' ? 0.92 : 1.12));
    this.material = createMaterial({ name: 'fx:leaves', side: 'double', probe: false, defines: { POROUS: 1, RECEIVE_CAR_AO: 1 }, varyings: 'flat float vLayer; flat vec3 vTint;',
      uniforms: { uLeafC: v(baked.color), uLeafN: v(baked.normal), uSizes: v(sizes), tNow0: sim.current[0], tNow1: sim.current[1], tNow2: sim.current[2], tOld0: sim.previous[0], tOld2: sim.previous[2] },
      uniformsGLSL: 'uniform highp sampler2DArray uLeafC, uLeafN;', vertexDecl: `uniform sampler2D tNow0, tNow1, tNow2, tOld0, tOld2; uniform vec2 uSizes[${LEAVES.length}];`,
      vertex: VERTEX, alpha: `${BAKE_GLSL} float alphaAt(){ return mipAlpha(texture(uLeafC,vec3(vUV,vLayer)).a,vUV,vec2(${LEAF_SIZE}.)); }`, surface: SURFACE });
    this.mesh = new THREE.Mesh(bladeGrid(), this.material.main); this.mesh.name = 'fx:leaves'; this.mesh.frustumCulled = false; this.mesh.userData.cascades = [0];
    applyMaterial(this.mesh, this.material, { probe: false }); engine.addMesh(this.mesh);
  }
  /** share: 0..1 of all leaves, the falling ones always stay */
  draw(share) { this.mesh.geometry.instanceCount = Math.round(LEAF_COUNT * share); }
  dispose() { this.sim.dispose(); this.mesh.geometry.dispose(); this.baked.color.dispose(); this.baked.normal.dispose(); }
}
