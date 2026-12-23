// Shared base of all particle systems: light and air for see-through things, spawn rings, small helpers.
import * as THREE from 'three';
import { G } from '../../core/globals.js';
import { COMMON, GLOBAL_UNIFORMS } from '../../core/glsl.js';

export const v = value => ({ value });

// Light for things in the air. Same data and same units as shade() in src/core/glsl.js.
export const AIR_LIGHT = /* glsl */`
uniform highp sampler3D uVisTex, uSunVisTex; uniform highp sampler2D uGroundTex; uniform vec3 uSkySH[9];
uniform vec3 uHeadPos[2]; uniform vec3 uHeadDir, uHeadCol, uBrakePos, uBrakeCol, uFogCol, uCamVel; uniform float uFogDensity, uFogHeight, uFogBase, uPixel;
uniform vec3 uLate; // 1 / size of the target, exposure time in seconds
float groundHeight(vec2 p){ return textureLod(uGroundTex,(p-uGroundRect.xy)/uGroundRect.zw,0.).r; }
vec3 skyRadiance(vec3 n){
  return max(vec3(0.),uSkySH[0]*.282095+.488603*(uSkySH[1]*n.y+uSkySH[2]*n.z+uSkySH[3]*n.x)
   +1.092548*(uSkySH[4]*n.x*n.y+uSkySH[5]*n.y*n.z+uSkySH[7]*n.x*n.z)+uSkySH[6]*.315392*(3.*n.z*n.z-1.)+uSkySH[8]*.546274*(n.x*n.x-n.y*n.y));
}
struct Air { vec4 vis; float sun; vec3 up; };
Air airAt(vec3 wp){
  float h=max(wp.y-groundHeight(wp.xz),.05); vec3 c=vec3((wp.xz-uVisRect.xy)/uVisRect.zw,sqrt(saturate(h/uVisH)));
  vec4 t=textureLod(uVisTex,c,0.); Air a; a.vis=vec4(t.xyz*2.-1.,t.w); a.sun=textureLod(uSunVisTex,c,0.).r; a.up=skyRadiance(vec3(0.,1.,0.)); return a;
}
float openSky(Air a){ return saturate(a.vis.w*2.); }
// Light arriving from direction d on a surface that faces d (albedo * this = radiance).
vec3 ambientFrom(Air a,vec3 d){
  float open=openSky(a), vi=max(0.,a.vis.w+dot(a.vis.xyz,d)); vec3 bent=normalize(a.vis.xyz+d*.35+vec3(0.,.25,0.));
  vi+=(1.-vi)*.34*smoothstep(.1,.9,d.y)*saturate(.3+a.vis.w*6.); // what trickles through the crowns
  return skyRadiance(bent)*vi+a.up*uLeafBounce*2.1*(1.-open*.6)*(.6+.4*d.y)+a.up*uGroundBounce*open*(.5-.5*d.y);
}
float phaseHG(float mu,float g){ return .25/PI*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5); }
// Car lamps as plain irradiance at a point in the air.
vec3 lampsAt(vec3 wp){
  vec3 sum=vec3(0.);
  if(uHeadCol.x>0.) for(int i=0;i<2;i++){ vec3 d=wp-uHeadPos[i]; float r2=dot(d,d); vec3 l=d/sqrt(r2+1e-4); float up=l.y-uHeadDir.y; sum+=uHeadCol*smoothstep(.72,.97,dot(l,uHeadDir))*(.25+.75*smoothstep(.09,-.02,up))/(1.+r2*.9); }
  if(uBrakeCol.x>0.){ vec3 d=wp-uBrakePos; sum+=uBrakeCol*2./(1.+dot(d,d)*2.2); }
  return sum/PI;
}
// Below the floor of the car and close to its flanks hardly any sky is left.
float carShade(vec3 wp){
  if(uCarOn<.5) return 1.; vec3 q=(uCarInv*vec4(wp,1.)).xyz; vec2 d=abs(q.xz)-vec2(.90,2.15); float o=length(max(d,0.))+min(max(d.x,d.y),0.);
  return 1.-.90*smoothstep(.80,.18,q.y)*smoothstep(.55,-.20,o);
}
// Mist between the camera and a point: rgb is added, a is the share of its light that gets through.
vec4 mistTo(vec3 wp,Air a){
  vec3 d=wp-uCam; float len=length(d), h=max(wp.y-groundHeight(wp.xz),0.), T=exp(-uFogDensity*(.35+.65*exp(-h/uFogHeight*2.))*exp(-max(wp.y-uFogBase,0.)/140.)*len), phase=phaseHG(dot(d/max(len,.01),uSunDir),.62)*.8+.016;
  return vec4((1.-T)*(uFogCol*(.06+.94*openSky(a))+uSunCol*a.sun*phase*2.2),T);
}
`;

// Only for fragments. The target has no depth buffer, everything is tested against the depth picture of the finished scene.
const SCENE_DEPTH = /* glsl */`
uniform highp sampler2D uSceneZ, uSoftZ; uniform vec2 uLateJit, uLateZ;
float metres(float d){ return uLateZ.y/(d*2.-1.+uLateZ.x); }
float sceneMetres(ivec2 p){ return metres(texelFetch(uSceneZ,clamp(p,ivec2(0),textureSize(uSceneZ,0)-1),0).r); }
vec2 scenePixel(){ return gl_FragCoord.xy*uLate.xy*uRes.xy+uLateJit; }
/** For soft sprites: free way behind this fragment in metres along the view axis. */
float clearance(){ return texelFetch(uSoftZ,ivec2(gl_FragCoord.xy),0).r-metres(gl_FragCoord.z); }
/** 0 behind the scene, 1 in front of it. Smooth over edges, because the depth picture is smaller than the screen. */
float seen(float ease){
  vec2 p=scenePixel()-.5, f=fract(p); ivec2 i=ivec2(floor(p)); float z=metres(gl_FragCoord.z);
  vec4 s=saturate((vec4(sceneMetres(i),sceneMetres(i+ivec2(1,0)),sceneMetres(i+ivec2(0,1)),sceneMetres(i+ivec2(1,1)))-z)/ease);
  return mix(mix(s.x,s.y,f.x),mix(s.z,s.w,f.x),f.y);
}
vec4 throughMist(vec4 c){ return vec4(c.rgb*vMist.a+vMist.rgb*c.a,c.a); }
`;

const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;';

/**
 * Mesh with a see-through material, drawn in the late layer. Output is premultiplied, so alpha 0 adds light.
 * The vertex shader sets vMist = mistTo(...), the fragment shader ends with o = throughMist(colour).
 * soft: large blurry sprites, drawn at half size.
 */
export function airMesh(late, geometry, { name, vertex, fragment, varyings = '', uniforms = {}, uniformsGLSL = '', order = 0, soft = false }) {
  const vary = io => `flat vec4 vMist\n${varyings}`.trim().split('\n').map(s => s.trim()).filter(Boolean).map(s => (s.startsWith('flat ') ? `flat ${io} ${s.slice(5)};` : `${io} ${s};`)).join('\n');
  const material = new THREE.RawShaderMaterial({
    name, glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...G, ...late.uniforms, ...uniforms },
    vertexShader: `${HEAD}${COMMON}${GLOBAL_UNIFORMS}uniform mat4 viewMatrix, projectionMatrix;\n${AIR_LIGHT}\n${uniformsGLSL}\n${vary('out')}\n${vertex}`,
    fragmentShader: `${HEAD}${COMMON}${GLOBAL_UNIFORMS}uniform mat4 viewMatrix;\n${AIR_LIGHT}\n${uniformsGLSL}\n${vary('in')}\nlayout(location=0) out vec4 o;\n${SCENE_DEPTH}\n${fragment}`,
  });
  material.toneMapped = false;
  const m = new THREE.Mesh(geometry, material); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; return late.add(m, soft);
}

const instanced = (count, position, index) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3)); if (index) g.setIndex(index); g.instanceCount = count; return g; };
/** Quad with corners -1..1 in `position.xy`, drawn once per instance. */
export const quadGeometry = count => instanced(count, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);
/** One triangle around the unit circle: half the triangles of a quad for thousands of tiny things. */
export const dotGeometry = count => instanced(count, [0, 2, 0, -1.7321, -1, 0, 1.7321, -1, 0]);

/** Ring of particles whose whole life is a formula in the vertex shader. The CPU only writes a particle once, when it is born. */
export class SpawnRing {
  constructor(geometry, count, names) {
    this.count = count; this.stride = names.length * 4; this.data = new Float32Array(count * this.stride); this.buffer = new THREE.InstancedInterleavedBuffer(this.data, this.stride); this.buffer.setUsage(THREE.DynamicDrawUsage);
    names.forEach((n, i) => geometry.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.geometry = geometry; this.next = 0; this.first = -1; this.high = 0; this.lastDeath = -1; this.wrapped = false; geometry.instanceCount = 0;
  }
  /** Returns the write offset of the next particle, which must live until `death` at most. */
  spawn(death) {
    const i = this.next; this.next = (i + 1) % this.count; if (this.first < 0) this.first = i; else if (i < this.first) this.wrapped = true;
    this.lastDeath = Math.max(this.lastDeath, death); this.high = Math.max(this.high, i + 1); return i * this.stride;
  }
  /** Uploads what is new. Returns false when nothing is alive, then the mesh can be hidden. */
  flush(now) {
    const b = this.buffer;
    if (this.first >= 0) {
      b.clearUpdateRanges(); if (this.wrapped) b.addUpdateRange(0, this.high * this.stride); else b.addUpdateRange(this.first * this.stride, (this.next > this.first ? this.next - this.first : this.count - this.first) * this.stride);
      b.needsUpdate = true; this.first = -1; this.wrapped = false;
    } else if (now > this.lastDeath && this.high) { this.high = 0; this.next = 0; }
    this.geometry.instanceCount = this.high; return this.high > 0;
  }
  clear() { this.high = 0; this.next = 0; this.first = -1; this.wrapped = false; this.lastDeath = -1; this.geometry.instanceCount = 0; }
}
