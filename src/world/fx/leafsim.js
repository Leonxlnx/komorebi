// Loose leaves as small rigid plates, simulated on the GPU. State per leaf (four float textures):
//   0: position, rest time (below 0 = in the air)   1: velocity, visibility 0..1   2: orientation   3: spin, fall timer
// The air they fly in: slow wind, the flow around the car body and its wake with two trailing vortices that lift leaves in the middle.
import * as THREE from 'three';
import { G } from '../../core/globals.js';
import { COMMON, GLOBAL_UNIFORMS } from '../../core/glsl.js';
import { v } from './common.js';

export const LEAF_GRID = 48, LEAF_COUNT = LEAF_GRID * LEAF_GRID, FALLERS = 288;

const SIM = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
${COMMON}${GLOBAL_UNIFORMS}
uniform sampler2D tS0,tS1,tS2,tS3,uGroundTex,tMap,tCar; uniform highp sampler3D uVisTex;
uniform vec4 uCenter, uMapRect, uWheelP[4], uWheelV[4]; // centre xyz + reset flag | wheel contact + strength | thrown soil velocity + reach
uniform mat4 uCarMat; uniform vec3 uCarVel, uCarSize; uniform float uDt, uNow, uFall, uGust, uTurn;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3;

float ground(vec2 p){ return textureLod(uGroundTex,(p-uGroundRect.xy)/uGroundRect.zw,0.).r; }
vec3 groundNormal(vec2 p){ const float e=.3; return normalize(vec3(ground(p-vec2(e,0.))-ground(p+vec2(e,0.)),2.*e,ground(p-vec2(0.,e))-ground(p+vec2(0.,e)))); }
vec3 rotate(vec4 q,vec3 a){ return a+2.*cross(q.xyz,cross(q.xyz,a)+q.w*a); }
vec4 mulQ(vec4 a,vec4 b){ return vec4(a.w*b.xyz+b.w*a.xyz+cross(a.xyz,b.xyz),a.w*b.w-dot(a.xyz,b.xyz)); }
vec4 turnTo(vec3 a,vec3 b){ vec4 q=vec4(cross(a,b),1.+dot(a,b)); return dot(q,q)<1e-6?vec4(1.,0.,0.,0.):normalize(q); }
vec3 eddies(vec3 p,float t){ vec3 q=p*1.15+vec3(0.,-t*1.3,0.); vec3 n=vec3(vnoise3(q),vnoise3(q+23.7),vnoise3(q+51.1)); q=p*2.9+vec3(t*2.1,0.,0.); return (n-.5)*2.+(vec3(vnoise3(q+7.),vnoise3(q+13.),vnoise3(q+71.))-.5)*1.1; }

vec3 airflow(vec3 p,float h){
  vec3 w=vec3(uWind.x,0.,uWind.y)*uWind.z*(.35+.9*saturate(h/3.))*(.6+.8*vnoise(p.xz*.07-uWind.xy*uNow*.5))+eddies(p*.6,uNow*.5)*.22*uGust*saturate(h*2.);
  if(uCarOn<.5) return w;
  vec3 q=(uCarInv*vec4(p,1.)).xyz; float V=length(uCarVel); if(V<.5||abs(q.x)>4.5||q.z>4.||q.z<-13.||q.y>3.) return w;
  float fwd=(uCarInv*vec4(uCarVel,0.)).z; vec3 a=vec3(0.); vec3 half_=vec3(uCarSize.x*.5,.5,uCarSize.z*.5);
  // Around the body: pushed away from the nose, dragged along the flanks.
  vec3 d=q-vec3(0.,.55,0.), e=max(abs(d)-half_,0.); float dist=length(e); vec3 outw=normalize(sign(d)*e+vec3(d.x*.05,.05,0.)); float shell=exp(-dist/.32);
  a+=outw*V*.32*shell*smoothstep(-.6,2.,q.z)+vec3(sign(q.x)*.10,.07,.30)*fwd*shell;
  // Wake: air follows the car, rolls up in two vortices and swirls.
  float s=-q.z-half_.z; if(s>-.5){
    s=max(s,0.); float wide=.95+.13*s, tall=.75+.07*s, body=exp(-sq(q.x/wide))*exp(-sq(max(q.y-.35,0.)/tall)), far=exp(-s/7.5)*smoothstep(-.1,.5,s+.2);
    a.z+=fwd*.42*body*far; a.y+=V*.22*body*exp(-s/3.);
    for(int i=0;i<2;i++){ float sd=i==0?1.:-1.; vec2 c=vec2(sd*(.72+.05*s),.52+.05*s), r=q.xy-c; float r2=dot(r,r); a.xy+=vec2(r.y,-r.x)*sd*V*.24/(r2+.16)*exp(-r2*.9)*far; }
    a+=eddies(q*vec3(1.,1.,.7)+vec3(0.,0.,uNow*fwd*.7),uNow)*V*.27*far*exp(-sq(q.x/(wide+.45)))*exp(-sq(max(q.y-.4,0.)/(tall+.3)));
  }
  return w+mat3(uCarMat)*a;
}
vec4 carTop(vec2 xz){ return textureLod(tCar,vec2(xz.x/uCarSize.x+.5,xz.y/uCarSize.z+.5),0.); } // height, 0/1 covered

void main(){
  ivec2 c=ivec2(gl_FragCoord.xy); int id=c.y*${LEAF_GRID}+c.x; bool faller=id<${FALLERS}; vec2 key=vec2(float(id)*.731+.5,float(id)*.117+3.);
  vec4 s0=texelFetch(tS0,c,0), s1=texelFetch(tS1,c,0), s2=texelFetch(tS2,c,0), s3=texelFetch(tS3,c,0);
  vec3 r0=hash32(key), r1=hash32(key+floor(uNow*7.)+17.3); float R=faller?28.:18.;
  if(uCenter.w>.5){ // first frame: the whole window is filled at once
    s0=vec4(uCenter.x+(r0.x*2.-1.)*R,0.,uCenter.z+(r0.y*2.-1.)*R,1.); s0.y=ground(s0.xz)+.01; s1=vec4(0.); s2=vec4(0.,0.,0.,1.); s3=vec4(0.);
  }
  vec3 p=s0.xyz, vel=s1.xyz, spin=s3.xyz; vec4 q=s2; float rest=s0.w, seen=s1.w, timer=s3.w; bool fresh=uCenter.w>.5;

  // Endless window: leaves that drop out on one side come back on the other.
  vec2 off=p.xz-uCenter.xz; vec2 jump=step(vec2(R),off)-step(vec2(R),-off);
  if(jump!=vec2(0.)){ p.xz-=jump*2.*R; if(any(greaterThan(abs(p.xz-uCenter.xz),vec2(R)))) p.xz=uCenter.xz+(r1.xy*2.-1.)*R;
    // On the move most leaves come back on the way ahead, where the car will stir them up.
    float V=length(uCarVel.xz); if(!faller&&V>3.&&r1.z<.72){ vec2 dir=uCarVel.xz/V, left=vec2(dir.y,-dir.x); float d=R*(.55+.55*r1.x), bend=clamp(.5*uTurn*d*d,-R*.6,R*.6);
      p.xz=(uCarMat*vec4(0.,0.,0.,1.)).xz+dir*sqrt(max(d*d-bend*bend,1.))+left*(bend+(r1.y-.5)*4.4); p.xz=clamp(p.xz,uCenter.xz-R*.99,uCenter.xz+R*.99); } fresh=true; }
  if(fresh){ vel=vec3(0.); spin=vec3(0.); seen=0.; rest=1.; p.y=ground(p.xz)+.012; timer=!faller||uCenter.w>.5&&r0.z<.55?0.:r0.z*3.;
    vec3 n=normalize(groundNormal(p.xz)+(hash32(key+floor(p.xz)*.37)-.5)*vec3(1.1,0.,1.1)); float yaw=r0.z*6.283+p.x; q=mulQ(turnTo(vec3(0.,1.,0.),n),vec4(0.,sin(yaw*.5),0.,cos(yaw*.5))); }

  vec4 map=textureLod(tMap,(p.xz-uMapRect.xy)/uMapRect.zw,0.); // litter, water, lane
  float want=1.;
  if(faller){
    // Falls, lies for a while, fades and starts again somewhere below a crown.
    if(rest>=0.){ timer-=uDt; want=timer>0.||distance(p,uCam)<7.&&seen>.5?1.:0.;
      if(seen<.02&&timer<=0.){ want=0.; vec2 at=uCenter.xz+(r1.xy*2.-1.)*R; float g=ground(at); vec3 vc=vec3((at-uVisRect.xy)/uVisRect.zw,sqrt(1.5/uVisH)); float open=saturate(textureLod(uVisTex,vc,0.).a*2.);
        bool go=uCenter.w>.5||hash12(key+uNow)<uDt*.30*uFall*(1.15-open);
        if(go){ p=vec3(at.x,g+mix(uCenter.w>.5?.3:4.5,13.,r1.z),at.y); vel=vec3(0.,-.6,0.); rest=-1.; seen=0.; want=1.; q=normalize(hash32(key+uNow).xyzx-vec4(.5,.5,.5,.2)); spin=(hash32(key-uNow)-.5)*9.; timer=2.+7.*r1.x; }
        else timer=0.; } }
  } else want=step(hash12(key+floor(p.xz*.5)),map.r*sqrt(map.r)*1.25)*step(map.g,.4);
  if(rest<0.) want=max(want,step(.02,seen)); // never vanish in flight
  seen=mix(seen,want,1.-exp(-uDt*5.)); if(uCenter.w>.5) seen=want; if(rest<0.&&want>.5) seen=max(seen,min(1.,seen+uDt*3.));

  float heavy=.75+.6*hash12(key+5.1), eps=.006+.018*r0.x; vec3 side=normalize(hash32(key+2.7)-.5);
  const int SUB=2; float dt=uDt/float(SUB);
  for(int k=0;k<SUB;k++){
    float g=ground(p.xz), h=p.y-g; vec3 air=airflow(p+vec3(0.,.06,0.),h+.06); float gust=length(air);
    // Wheels: whatever lies under the tyre is thrown the way the tread moves the soil.
    for(int i=0;i<4;i++){ vec3 d=p-uWheelP[i].xyz; if(uWheelP[i].w>0.&&dot(d.xz,d.xz)<.085&&abs(d.y)<.16){ vec3 j=hash32(key+float(i)*3.1+floor(uNow*13.)); if(j.x<uWheelP[i].w){
      vel=uWheelV[i].xyz*(.35+.75*j.y)+vec3(j.z-.5,.35+j.y,j.x-.5)*uWheelV[i].w; spin=(j-.5)*46.; rest=-1.; p.y=max(p.y,g+.05); } } }
    if(rest>=0.){
      rest+=dt; p.y=g+eps; vel=vec3(0.); float hold=1.2+2.8*hash12(key+9.3);
      if(gust>hold){ rest=-1.; float lift=min((gust-hold)*.35,2.2); vel=air*.36+vec3(0.,.5+lift*(.5+1.*r1.y),0.); spin=(r1-.5)*22.; p.y+=.02; }
    } else {
      vec3 n=rotate(q,vec3(0.,1.,0.)), u=vel-air; float un=dot(u,n), sp=length(u);
      // Broadside the leaf stops at once, edge-on it slices. That difference is what makes it swing and glide.
      float kn=6.4/heavy, kt=.42; vec3 across=n*un, along=u-across; across/=1.+kn*sp*dt; along/=1.+kt*sp*dt; vel=air+across+along; vel.y-=9.81*dt;
      float cu=min(sp,6.); spin+=(cross(n,u/max(sp,.05))*(un/max(sp,.05))*92.*cu*cu/heavy+rotate(q,side)*3.6*cu*cu)*dt; spin/=1.+dt*(1.0+1.25*cu); float sl=length(spin); if(sl>42.) spin*=42./sl;
      p+=vel*dt; q=normalize(q+.5*dt*mulQ(vec4(spin,0.),q));
      if(uCarOn>.5){ vec3 b=(uCarInv*vec4(p,1.)).xyz; if(abs(b.x)<uCarSize.x*.5&&abs(b.z)<uCarSize.z*.5&&b.y>.1&&b.y<1.4){ vec4 t=carTop(b.xz); if(t.y>.5&&b.y<t.x+.015){ // lands on the body and slides off with the airstream
        if(t.x-b.y<.30){ b.y=t.x+.016; p=(uCarMat*vec4(b,1.)).xyz; vel=mix(vel,uCarVel*.82,.35); vel.y=max(vel.y,.1); spin*=.8; } else { vec3 o=(uCarMat*vec4(sign(b.x),0.,0.,0.)).xyz; p+=o*.05; vel+=o*.6; } } } }
      g=ground(p.xz); if(p.y<g+eps){ // touches down, skids and turns flat
        p.y=g+eps; float slide=exp(-dt*(5.+4.*heavy)); vel.xz*=slide; vel.y=max(-vel.y*.12,0.); spin*=exp(-dt*16.);
        vec3 gn=normalize(groundNormal(p.xz)+(hash32(key+11.)-.5)*vec3(.75,0.,.75)); vec3 nn=rotate(q,vec3(0.,1.,0.)); if(dot(nn,gn)<0.) gn=-gn; vec4 dq=turnTo(nn,normalize(mix(nn,gn,1.-exp(-dt*13.)))); q=normalize(mulQ(dq,q));
        if(length(vel.xz)<.22&&dot(nn,gn)>.985&&gust<1.4) { rest=0.; } }
    }
  }
  o0=vec4(p,rest); o1=vec4(vel,seen); o2=q; o3=vec4(spin,timer);
}`;

export class LeafSim {
  constructor(renderer, map) {
    this.renderer = renderer; this.at = 0;
    const make = () => { const t = new THREE.WebGLRenderTarget(LEAF_GRID, LEAF_GRID, { count: 4, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }); t.textures.forEach(x => { x.colorSpace = THREE.NoColorSpace; }); return t; };
    this.states = [make(), make()];
    this.u = { ...G, tS0: v(null), tS1: v(null), tS2: v(null), tS3: v(null), tMap: v(map.texture), uMapRect: v(map.rect), tCar: v(null), uCarSize: v(new THREE.Vector3(1.98, 1.16, 4.66)), uCarMat: v(new THREE.Matrix4()), uCarVel: v(new THREE.Vector3()), uCenter: v(new THREE.Vector4(0, 0, 0, 1)), uDt: v(0), uNow: v(0), uFall: v(1), uGust: v(1), uTurn: v(0),
      uWheelP: v([0, 1, 2, 3].map(() => new THREE.Vector4())), uWheelV: v([0, 1, 2, 3].map(() => new THREE.Vector4())) };
    this.material = new THREE.RawShaderMaterial({ name: 'fx:leafsim', glslVersion: THREE.GLSL3, uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'in vec3 position; void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: SIM });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new THREE.Mesh(g, this.material); m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.camera = new THREE.Camera();
    this.current = [v(null), v(null), v(null)]; this.previous = [v(null), v(null), v(null)]; // position, velocity + visibility, orientation for the draw shader
    this.publish();
  }
  publish() { const a = this.states[this.at].textures, b = this.states[this.at ^ 1].textures; for (let i = 0; i < 3; i++) { this.current[i].value = a[i]; this.previous[i].value = b[i]; } }
  reset() { this.u.uCenter.value.w = 1; }
  step(dt) {
    const u = this.u, src = this.states[this.at].textures; u.uDt.value = Math.min(dt, 1 / 30); u.tS0.value = src[0]; u.tS1.value = src[1]; u.tS2.value = src[2]; u.tS3.value = src[3];
    this.at ^= 1; this.renderer.setRenderTarget(this.states[this.at]); this.renderer.render(this.scene, this.camera); this.renderer.setRenderTarget(null); this.publish();
    u.uCenter.value.w = 0;
  }
  dispose() { this.states.forEach(s => s.dispose()); this.material.dispose(); this.scene.children[0].geometry.dispose(); }
}
