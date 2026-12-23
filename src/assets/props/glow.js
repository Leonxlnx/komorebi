// Warm light of lanterns and lit windows. Each light is a sphere around the flame; for every pixel inside it the place on the
// surface comes from the scene depth, so ground, steps, plants and walls are lit alike. The light multiplies the finished picture,
// which keeps the texture of what it falls on. One instanced draw call for all lights.
import * as THREE from 'three';
import { COMMON } from '../../core/glsl.js';
import { Pass, rt } from '../../core/pass.js';

const VERTEX = /* glsl */`precision highp float; in vec3 position; in vec4 iPos,iAxis,iShape; in float iPower;
uniform mat4 viewMatrix,projectionMatrix; uniform vec3 cameraPosition; uniform float uT; flat out vec3 vAt; flat out vec4 vAxis,vShape; flat out float vPow;
void main(){
  vAt=iPos.xyz-cameraPosition; vAxis=iAxis; vShape=iShape; float far=length(vAt);
  vPow=iPower*smoothstep(95.,70.,far)*(.88+.12*sin(uT*7.+iPos.x*9.)*sin(uT*3.1+iPos.z*5.));
  gl_Position=vPow<=0.?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(iPos.xyz+position*(iPos.w*1.25+iAxis.z),1.);
}`;
const FRAGMENT = /* glsl */`precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray;
${COMMON}
flat in vec3 vAt; flat in vec4 vAxis,vShape; flat in float vPow; layout(location=0) out vec4 o;
uniform sampler2D tDepth,tPre; uniform mat4 uInvProj,viewMatrix; uniform float uStrength;
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy); float z=texelFetch(tDepth,q,0).r; if(z>=1.) discard;
  vec4 v=uInvProj*vec4(gl_FragCoord.xy/vec2(textureSize(tDepth,0))*2.-1.,z*2.-1.,1.); vec3 l=vAt-(v.xyz/v.w)*mat3(viewMatrix); // surface to flame
  vec2 front=vAxis.xy, side=vec2(front.y,-front.x); l.xz+=side*clamp(-dot(l.xz,side),-vAxis.z,vAxis.z); // a row of windows is a line of light
  float d2=dot(l,l), d=sqrt(d2), flat2=max(length(l.xz),.05), c=-dot(l.xz,front)/flat2, steep=l.y/flat2;
  float beam=vAxis.w>.5?smoothstep(-.02,.40,c):.22+.78*smoothstep(.35,.92,abs(c)); // windows shine to the front, fire boxes to front and back
  if(vAxis.w<.5) beam*=smoothstep(2.7,1.5,steep)*smoothstep(-1.1,-.4,steep); // roof and pedestal of the lantern are in the way
  float e=vShape.x*vShape.x/(d2+.06)*clamp(dot(octDec(texelFetch(tPre,q,0).xy),l)/d*.88+.12,0.,1.)*beam*smoothstep(vShape.y,vShape.y*.35,d)*smoothstep(vShape.z,vShape.z*1.5+.001,flat2);
  o=vec4(vec3(1.,.50,.17)*e*vPow*uStrength,1.);
}`;

export class GlowPools {
  constructor(engine) { this.engine = engine; this.lights = []; this.mesh = null; this.uniforms = { tDepth: { value: null }, tPre: { value: null }, uInvProj: engine.post.invProj, uStrength: { value: 0 }, uT: { value: 0 } }; }
  /** light: { x, y, z: flame, rot, h: height above the ground, r: reach, half: half length of a row of windows, windows: true = only to the front, core: dark radius, power } -> index */
  add(light) { this.lights.push({ power: 0, half: 0, windows: false, core: 0, ...light }); return this.lights.length - 1; }
  set(i, power) { this.lights[i].power = power; if (this.power) { this.power.setX(i, power); this.power.needsUpdate = true; } }
  build() {
    if (!this.lights.length) return;
    const g = new THREE.InstancedBufferGeometry(), at = (size, f) => new THREE.InstancedBufferAttribute(new Float32Array(this.lights.flatMap(f)), size); g.setAttribute('position', new THREE.IcosahedronGeometry(1, 1).attributes.position);
    g.setAttribute('iPos', at(4, l => [l.x, l.y, l.z, l.r])); g.setAttribute('iAxis', at(4, l => [Math.sin(l.rot), Math.cos(l.rot), l.half, +l.windows])); g.setAttribute('iShape', at(4, l => [l.h, l.r, l.core, 0]));
    this.power = at(1, l => [l.power]); this.power.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPower', this.power); g.instanceCount = this.lights.length;
    const material = new THREE.RawShaderMaterial({ name: 'glow', glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = -10; this.mesh.onBeforeRender = r => this.readScene(r); this.engine.addTransparent(this.mesh);
  }
  /** The depth buffer belongs to the target that is being drawn, so the lights read a copy. */
  readScene(renderer) {
    const { depth, rPre, w, h } = this.engine, target = renderer.getRenderTarget();
    this.copy ||= new Pass('glowDepth', 'uniform sampler2D tS; void main(){ o=vec4(texelFetch(tS,ivec2(gl_FragCoord.xy),0).r); }', { tS: { value: null } });
    this.depth ||= rt(w, h, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); if (this.depth.width !== w || this.depth.height !== h) this.depth.setSize(w, h);
    this.copy.u.tS.value = depth; this.copy.render(renderer, this.depth); renderer.setRenderTarget(target); this.uniforms.tDepth.value = this.depth.texture; this.uniforms.tPre.value = rPre.texture;
  }
  update(dt, night) { this.uniforms.uT.value += dt; this.uniforms.uStrength.value = night * 26; if (this.mesh) this.mesh.visible = night > 0.01; }
}
