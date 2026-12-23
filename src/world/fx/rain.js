// Rain: falling drops, drips from the crowns, splashes on ground and car, and a tileable map of ripples for puddles. All motion is a formula of time.
import * as THREE from 'three';
import { Pass, rt } from '../../core/pass.js';
import { airMesh, dotGeometry, v } from './common.js';

// Three nested boxes of drops around the view: a few close ones, and ever thinner ones that add up to a curtain in the distance.
const NEAR = 2600, MID = 4800, FAR = 6600, SPLASHES = 2500, CAR_SPLASHES = 200;

const VIEW = 'vec3 ahead(){ vec3 f=-vec3(viewMatrix[0][2],0.,viewMatrix[2][2]); return f/max(length(f),.001); }';

const DROP_VERTEX = /* glsl */`
in vec3 position; uniform float uAmount, uDrips;
${VIEW}
void main(){
  int id=gl_InstanceID, shell=id<${NEAR}?0:id<${NEAR + MID}?1:2; vec3 h=hash32(vec2(float(id),1.)), k=hash32(vec2(float(id),29.)); vP=position.xy; vGlow=vec4(0.); vBundle=vec3(0.); vMist=vec4(0.); gl_Position=vec4(2.,2.,2.,1.);
  bool drip=shell<2&&k.x<uDrips;
  vec3 B=shell==0?vec3(4.2,3.,4.2):shell==1?vec3(9.,5.5,9.):vec3(19.,9.,19.); vec3 c=uCam+ahead()*B.x*.78+vec3(0.,B.y*.3,0.);
  vec3 fall=vec3(uWind.x*uWind.z*1.4,-mix(5.6,8.6,k.z),uWind.y*uWind.z*1.4); if(drip) fall=vec3(0.,-6.5,0.);
  vec3 p=mod(h*2.*B+fall*uTime-c+B,2.*B)-B+c, e=abs(p-c)/B; float d=distance(p,uCam);
  float fade=(shell==0?smoothstep(1.3,2.4,d):shell==1?smoothstep(3.5,6.,d):smoothstep(8.,12.,d))*(1.-smoothstep(.72,1.,max(e.x,max(e.y,e.z)))); if(fade<=0.||p.y<groundHeight(p.xz)) return;
  // Below closed crowns no thin rain arrives, only heavy drips at fixed places. Gusts bring it in waves.
  Air a=airAt(p); float open=openSky(a), here=drip?1.-smoothstep(.25,.6,open):smoothstep(.06,.42,open)*(.45+.9*vnoise(p.xz*.13-uWind.xy*uTime*1.6)); if(k.y>uAmount*here) return;
  // The streak is the way of the drop past the camera while the shutter is open.
  vec3 toCam=(uCam-p)/d, way=(fall-uCamVel)*uLate.z*1.5; float len=length(way); vec3 ax=way/len, side=normalize(cross(ax,toCam)); len=clamp(len,.06,.36);
  float thick=drip?.0022:mix(.0009,.0016,k.z), w=max(thick,uPixel*d*.55), cover=thick/w, wide=w, tall=len*.5;
  // Further out every sprite carries a handful of streaks, see the fragment shader.
  if(shell>0&&!drip){ wide=shell==1?.10:.30; tall*=1.9; } vBundle=vec3(w/wide,h.x*37.,shell>0&&!drip?1.:0.);
  vec3 wp=p+ax*position.y*tall+side*position.x*wide;
  // A drop shows a small upside-down picture of everything above it, so it is about as bright as the sky it sees.
  vec3 light=a.up*(.25+.75*open)*.8+lampsAt(p)*1.6+uSunCol*a.sun*phaseHG(dot(-toCam,uSunDir),.7)*1.5;
  vGlow=vec4(light,fade*cover*(drip?.34:shell==0?.20:shell==1?.30:.42)); vMist=mistTo(p,a); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const DROP_FRAGMENT = /* glsl */`
void main(){
  if(abs(vP.x)>=1.||abs(vP.y)>=1.) discard; float a=0.;
  if(vBundle.z<.5) a=sq(1.-vP.x*vP.x)*smoothstep(1.,.2,abs(vP.y));
  else for(int i=0;i<5;i++){ vec3 r=hash32(vec2(float(i)*5.3+1.,vBundle.y)); float x=(vP.x-(r.x*1.9-.95)*(1.-vBundle.x))/vBundle.x, y=vP.y*1.9-(r.y*2.-1.)*.9; if(abs(x)<1.) a+=sq(1.-x*x)*smoothstep(1.,.2,abs(y))*(.45+.55*r.z); }
  a*=vGlow.a*seen(.04); if(a<.002) discard; o=throughMist(vec4(vGlow.rgb*uGain*a,a*.75)); }`;

// A hit: part 0 lies flat on the ground (a ring that opens on water film, or just a wet glint), part 1 stands up and shows the drops that jump out.
const SPLASH_VERTEX = /* glsl */`
in vec3 position; in float part; uniform float uAmount; uniform vec3 uCarSize; uniform mat4 uCarMat; uniform sampler2D uCarTop;
${VIEW}
void main(){
  float id=float(gl_InstanceID); vP=vec2(0.); vGlow=vec4(0.); vHit=vec4(0.); vMist=vec4(0.); gl_Position=vec4(2.,2.,2.,1.); bool car=gl_InstanceID<${CAR_SPLASHES};
  vec3 k=hash32(vec2(id,3.)); float T=mix(.16,.30,k.x), run=uTime/T+k.y, n=floor(run), t=fract(run); vec3 h=hash32(vec2(id*1.37,mod(n,977.)+5.)); if(k.z>uAmount) return;
  vec3 p, up=vec3(0.,1.,0.); float size=mix(.55,1.3,h.z*h.z);
  if(car){
    if(uCarOn<.5) return; vec2 q=(h.xy-.5)*uCarSize.xz*.96; vec4 c=textureLod(uCarTop,q/uCarSize.xz+.5,0.); if(c.y<.5) return;
    vec2 e=vec2(.05,0.); vec2 s=vec2(textureLod(uCarTop,(q+e.xy)/uCarSize.xz+.5,0.).x-textureLod(uCarTop,(q-e.xy)/uCarSize.xz+.5,0.).x,textureLod(uCarTop,(q+e.yx)/uCarSize.xz+.5,0.).x-textureLod(uCarTop,(q-e.yx)/uCarSize.xz+.5,0.).x); if(dot(s,s)>.02) return;
    p=(uCarMat*vec4(q.x,c.x+.004,q.y,1.)).xyz; up=normalize(mat3(uCarMat)*vec3(-s.x,.1,-s.y)); size*=.55;
  } else {
    const float R=5.; vec2 q=h.xy*2.*R, c=uCam.xz+ahead().xz*R*.86; p.xz=mod(q-c+R,2.*R)-R+c; p.y=groundHeight(p.xz)+.006; vec2 e=vec2(.25,0.); up=normalize(vec3(groundHeight(p.xz-e.xy)-groundHeight(p.xz+e.xy),.5,groundHeight(p.xz-e.yx)-groundHeight(p.xz+e.yx)));
    if(uCarOn>.5){ vec3 b=(uCarInv*vec4(p,1.)).xyz; if(abs(b.x)<uCarSize.x*.5&&abs(b.z)<uCarSize.z*.5) return; } }
  Air a=airAt(p+up*.1); float open=openSky(a); if(hash12(vec2(id,n))>open*1.7+.22) return;
  float d=distance(p,uCam); if(d<.5) return; vec3 toCam=(uCam-p)/d; float px=uPixel*d; bool burst=car||h.z>.30, ring=car||h.y>.62; vec3 wp;
  float run2=car?0.:length(uCamVel)*uLate.z, calm=1./(1.+run2*28.); // what rushes past while the shutter is open is spread too thin to see
  float alpha=calm*smoothstep(${(5 * 1.8).toFixed(1)},6.,d); if(alpha<.02) return;
  if(part<.5){
    float r=ring?mix(.006,.030,sqrt(t))*size:.009+.006*h.x, w=max(ring?r*.30:r,px*.9), R=r+w*2.2; vec3 x=normalize(cross(up,vec3(.13,0.,.99))), y=cross(up,x); vP=position.xy*R; wp=p+x*vP.x+y*vP.y;
    vHit=vec4(ring?r:0.,w,t,h.x); alpha*=(1.-t)*(1.-t)*(ring?.25:.21);
  } else { if(!burst) return;
    float S=.062*size; vec3 side=normalize(cross(vec3(0.,1.,0.),toCam)); vP=vec2(position.x*1.05,position.y+.92)*S; wp=p+side*vP.x+normalize(up+vec3(0.,.6,0.))*vP.y; vHit=vec4(-sqrt(size),max(.0011*size,px*.55),t*T,h.x+h.y*7.); alpha*=.42*min(1.,.0011*size/(px*.55)*1.9)*(1.-t*.6);
  }
  vec3 light=a.up*(.25+.75*open)*.8+lampsAt(p)*1.5; vGlow=vec4(light,alpha); vMist=mistTo(p,a); gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const SPLASH_FRAGMENT = /* glsl */`
void main(){
  float a=0.;
  if(vHit.x>=0.) a=exp(-sq((length(vP)-vHit.x)/vHit.y)*1.4)*(.62+.38*vnoise(vP*160.+vHit.w*40.));
  else for(int i=0;i<6;i++){ // each droplet flies its own arc, seen from the side
    vec3 r=hash32(vec2(float(i)*3.7+1.,vHit.w*31.)); vec2 v0=vec2((r.x*2.-1.)*.60,.25+.95*r.y*r.y)*-vHit.x; float s=vHit.z*(.85+.3*r.z), s0=max(s-.011,0.);
    vec2 A=vec2(v0.x*s0,v0.y*s0-4.9*s0*s0), B=vec2(v0.x*s,v0.y*s-4.9*s*s); if(B.y<0.) continue; vec2 ab=B-A; float dist=length(vP-A-ab*saturate(dot(vP-A,ab)/max(dot(ab,ab),1e-8))); a=max(a,(1.-smoothstep(vHit.y*.35,vHit.y*1.25,dist))*(.25+.75*r.z)); }
  a*=vGlow.a*seen(.03); if(a<.004) discard; o=throughMist(vec4(vGlow.rgb*uGain*a,a*.6)); }`;

function splashGeometry(count) { // two of the round triangles, told apart by `part`
  const g = dotGeometry(count), p = g.attributes.position.array; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...p, ...p]), 3)); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1]), 1)); return g;
}
/** Triangle that covers a streak from -1..1 in x and y. */
function streakGeometry(count) { const g = dotGeometry(count); g.attributes.position.array.set([-1, -1, 0, 3, -1, 0, -1, 3, 0]); return g; }

/** For puddles and the creek: needs `uniform sampler2D uRippleTex; uniform float uRain;`. Returns the slope to add to a flat water normal. */
export const RIPPLE_GLSL = /* glsl */`
vec2 rippleAt(vec2 xz){ return ((texture(uRippleTex,xz*.83).rg-.5)+(texture(uRippleTex,xz.yx*1.31+.37).rg-.5)*.7)*uRain; }`;

export class Rain {
  constructor(engine, late, car) {
    this.renderer = engine.renderer; this.amount = v(0); const uniformsGLSL = 'uniform float uGain;';
    this.drops = airMesh(late, streakGeometry(NEAR + MID + FAR), { name: 'fx:rain', order: 6, vertex: DROP_VERTEX, fragment: DROP_FRAGMENT, varyings: 'vec2 vP\nflat vec4 vGlow\nflat vec3 vBundle', uniformsGLSL, uniforms: { uAmount: this.amount, uGain: v(1.25), uDrips: v(0.16) } });
    this.splashes = airMesh(late, splashGeometry(SPLASHES + CAR_SPLASHES), { name: 'fx:splash', order: 5, vertex: SPLASH_VERTEX, fragment: SPLASH_FRAGMENT, varyings: 'vec2 vP\nflat vec4 vGlow\nflat vec4 vHit', uniformsGLSL, uniforms: { uAmount: this.amount, uGain: v(1.4), uCarSize: car.size, uCarMat: car.matrix, uCarTop: car.map } });
    // Rings of falling drops as a slope map, 1.2 m tile. Three generations overlap so that no beat is visible.
    this.map = rt(256, 256, { format: THREE.RGFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    this.pass = new Pass('fx:ripples', `uniform float uT; void main(){ vec2 sum=vec2(0.); const float C=5.;
      for(int g=0;g<3;g++){ vec2 p=uv*C+hash22(vec2(float(g),3.))*C, ip=floor(p); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 cell=ip+vec2(x,y), id=mod(cell,C); float run=uT*1.35+hash12(id+float(g)*17.), n=mod(floor(run),64.), t=fract(run); vec2 h=hash22(id*1.7+n*3.1+float(g)*9.);
        vec2 d=p-cell-h; float r=length(d), w=t*1.05; float ring=sin((r-w)*34.)*exp(-sq((r-w)*7.5))*(1.-t)*(1.-t)*smoothstep(0.,.08,t); sum+=d/max(r,.02)*ring; } }
      o=vec4(saturate(sum*.42+.5),0.,1.); }`, { uT: v(0) });
    this.ripples = v(this.map.texture); this.show(0); this.still = false;
  }
  show(amount) { this.amount.value = amount; this.drops.visible = this.splashes.visible = amount > 0.01; }
  update(time) {
    if (this.amount.value > 0.01) { this.pass.u.uT.value = time; this.still = false; } else if (this.still) return; else this.still = true;
    this.pass.render(this.renderer, this.map); this.renderer.setRenderTarget(null);
  }
  dispose() { this.amount.value = 0; this.ripples.value = null; this.map.dispose(); this.pass.material.dispose(); }
}
