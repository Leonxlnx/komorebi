// Exhaust: short flames when unburnt fuel lights up in the hot pipes, and the light they throw on bumper and ground.
import * as THREE from 'three';
import { G } from '../../core/globals.js';
import { airMesh, quadGeometry, v } from './common.js';

const VERTEX = /* glsl */`
in vec3 position; uniform mat4 uCarMat; uniform vec3 uPipes[4]; uniform vec4 uPops[4]; // start, life, length, seed
void main(){
  int i=gl_InstanceID; vec4 f=uPops[i]; float k=(uTime-f.x)/f.y; gl_Position=vec4(2.,2.,2.,1.); vRay=vec3(0.); vEye=vec3(0.); vFlame=vec3(k,f.z,f.w); vMist=vec4(0.,0.,0.,1.); if(k<0.||k>=1.) return;
  vec3 c=(uCarMat*vec4(uPipes[i]-vec3(0.,0.,f.z*.5),1.)).xyz; vec3 toCam=uCam-c; float d=length(toCam); toCam/=d; vec3 r=normalize(cross(vec3(0.,1.,0.),toCam)), u=cross(toCam,r); float R=f.z*.62+.09;
  vec3 wp=c+(r*position.x+u*position.y)*R+toCam*R; vRay=mat3(uCarInv)*(wp-uCam); vEye=(uCarInv*vec4(uCam,1.)).xyz-uPipes[i]; gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const FRAGMENT = /* glsl */`
void main(){ // marched in the space of the pipe, so the flame has volume from every side
  float slant=length(vRay), k=vFlame.x, L=vFlame.y, seed=vFlame.z; vec3 rd=vRay/slant;
  // Only the part of the ray inside a thin cylinder around the flame counts. It starts a hand's width inside the pipe.
  float a=max(dot(rd.xy,rd.xy),1e-5), b=dot(vEye.xy,rd.xy), D=b*b-a*(dot(vEye.xy,vEye.xy)-.0064); if(D<=0.) discard; D=sqrt(D); float z0=(.06-vEye.z)/rd.z, z1=(-L*1.05-vEye.z)/rd.z;
  float t0=max(max((-b-D)/a,min(z0,z1)),.02), t1=min(min((-b+D)/a,max(z0,z1)),sceneMetres(ivec2(scenePixel()))*slant/metres(gl_FragCoord.z)); if(t1<=t0) discard;
  const int N=24; float dt=(t1-t0)/float(N), t=t0+dt*ign(gl_FragCoord.xy+uFrame*5.), age=k*.09; vec3 sum=vec3(0.);
  float tip=L*mix(.35,1.,smoothstep(0.,.25,k)), tail=L*.75*smoothstep(.35,1.,k);
  for(int i=0;i<N;i++){ vec3 p=vEye+rd*t; t+=dt; float m=-p.z, z=max(m,0.)/tip; if(z>1.) continue;
    vec3 q=vec3(p.xy*30.,(p.z+age*11.)*7.5)+seed*vec3(37.,61.,23.); float n=vnoise3(q), n2=vnoise3(q*2.3+9.); // tongues, drawn out four to one along the pipe
    float wide=mix(.034,.047,smoothstep(0.,.3,z))*(1.-pow(z,1.7))*(.55+.9*n), r=length(p.xy-(vec2(n2,vnoise3(q.yzx*.8+5.))-.5)*.075*z);
    float d=smoothstep(wide,wide*.12,r)*smoothstep(tail-.03,tail+.05,m)*smoothstep(1.,.55,z+.35*(1.-n2));
    // White-yellow only in the heart, then orange and dark red. The root burns blue.
    float hot=d*(1.-.8*z)*(1.-.75*k)*(.6+.8*n); vec3 col=mix(vec3(.85,.20,.016),vec3(1.,.36,.05),smoothstep(.06,.34,hot)); col=mix(col,vec3(1.3,.92,.46),smoothstep(.34,.8,hot))*(.25+1.5*hot);
    sum+=(col+vec3(.03,.07,.34)*exp(-max(m,0.)/.03)*smoothstep(.2,.9,r/wide))*d*dt; }
  o=vec4(sum*(1.-k)*uGain,0.); if(luma(o.rgb)<.002) discard;
}`;

/** Two flame points in each of the two flat outlets, in car space, read from the metal lips of the car. null if there are none. */
export function findPipes(root) {
  const pts = [], p = new THREE.Vector3(), inv = root.matrixWorld.clone().invert();
  root.traverse(m => { if (m.name !== 'steel' || !m.isMesh) return; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); if (p.z < -1.85 && p.y > 0.22 && p.y < 0.44 && p.x > 0.3 && p.x < 0.95) pts.push([p.x, p.y, p.z]); } });
  if (pts.length < 40) return null; const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y = (Math.min(...ys) + Math.max(...ys)) / 2, flip = ([x, h, z]) => [-x, h, z];
  const end = x => [x, y, Math.min(...pts.filter(q => Math.abs(q[0] - x) < 0.03).map(q => q[2]))], inner = end(x0 + 0.27 * (x1 - x0)), outer = end(x1 - 0.27 * (x1 - x0));
  return [outer, inner, flip(inner), flip(outer)];
}

export class Exhaust {
  /** pipes: four [x, y, z] in car space, the open ends of the tail pipes. */
  constructor(late, carMatrix, pipes) {
    this.pipes = v(pipes.map(p => new THREE.Vector3(...p))); this.pops = v(pipes.map(() => new THREE.Vector4(-10, 1, 0, 0))); this.carMatrix = carMatrix; this.spot = new THREE.Vector3(); this.gain = v(1);
    this.mesh = airMesh(late, quadGeometry(4), { name: 'fx:flames', order: 3, vertex: VERTEX, fragment: FRAGMENT, varyings: 'vec3 vRay\nflat vec3 vEye\nflat vec3 vFlame', uniformsGLSL: 'uniform float uGain;', uniforms: { uCarMat: carMatrix, uPipes: this.pipes, uPops: this.pops, uGain: this.gain } });
    this.mesh.visible = false; this.load = 0; this.next = 0; this.popUntil = 0; this.litUntil = 0; this.shift = 0;
  }
  setPipes(pipes) { pipes.forEach((p, i) => this.pipes.value[i].set(...p)); }
  /** One pop. side: 0 left pair, 1 right pair. The two pipes of a pair never fire alike. */
  pop(now, side, power, r) {
    const long = r() < 0.5 ? 0 : 1; let start = now;
    for (let j = 0; j < 2; j++) {
      const p = this.pops.value[side * 2 + j]; if (j && r() < 0.3) continue; const reach = (0.20 + 0.20 * r()) * (0.6 + 0.7 * power) * (j === long ? 1 : 0.55);
      p.set(start, 0.06 + 0.05 * r() + 0.03 * power, reach, r()); start += 0.015 + 0.025 * r(); this.litUntil = Math.max(this.litUntil, start + 0.2);
    }
  }
  update(dt, now, s, r) {
    const load = s.engineLoad ?? s.throttle ?? 0, hot = Math.min(1, Math.max(0, ((s.rpm || 0) - 4200) / 3200));
    // The throttle closes at high revs: a handful of pops in uneven steps. Upshifts give one short bang.
    if (this.load > 0.45 && load < 0.05 && hot > 0) this.popUntil = now + 0.25 + 0.65 * hot * r();
    if (s.shifting > 0 && this.shift <= 0 && hot > 0.25 && r() < 0.75) { this.pop(now, r() < 0.5 ? 0 : 1, 0.5 + 0.5 * hot, r); }
    if (now < this.popUntil && now > this.next && load < 0.1) { this.pop(now, r() < 0.5 ? 0 : 1, 0.35 + 0.65 * hot * r(), r); this.next = now + 0.04 + 0.17 * r() * r(); }
    this.shift = s.shifting || 0; this.load += (load - this.load) * Math.min(1, dt * 14); if (load > this.load) this.load = load;
    this.mesh.visible = now < this.litUntil; if (this.mesh.visible) this.light(now);
  }
  /** Flames shine through the rear lamp light of the renderer, which the car writes anew every frame before the effects run. */
  light(now) {
    const level = Math.sqrt(0.28 * G.uSkySH.value[0].y); // the eye opens up in the dark, but not as far as the renderer does
    this.gain.value = 95 * level; let sum = 0, x = 0, y = 0, z = 0;
    this.pops.value.forEach((f, i) => { const k = (now - f.x) / f.y; if (k < 0 || k >= 1) return; const p = this.pipes.value[i], burn = (1 - k) * Math.min(1, 0.35 + k * 4) * f.z * 3; sum += burn; x += p.x * burn; y += p.y * burn; z += (p.z - f.z * 0.4) * burn; });
    if (sum < 0.01) return;
    G.uBrakePos.value.copy(this.spot.set(x / sum, y / sum, z / sum).applyMatrix4(this.carMatrix.value)); const c = G.uBrakeCol.value; sum *= level; c.x += 0.28 * sum; c.y += 0.115 * sum; c.z += 0.026 * sum;
  }
}
