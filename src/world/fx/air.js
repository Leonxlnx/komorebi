// What floats in the air: dust and midges where the sun gets in, fireflies near water. No state, places come from the world grid.
import { airMesh, dotGeometry, v } from './common.js';

const MOTES = 1800, MIDGES = 160, FIREFLIES = 220;

// Specks: dust, midges, fireflies. A fixed cloud around the camera that wraps at its borders. Every speck is a soft dot, drawn out along its way past the camera.
const SPECK_VERTEX = /* glsl */`
in vec3 position; uniform mat4 uShadowMat[3]; uniform vec4 uShadowInfo[3], uShadowPx; uniform sampler2D tMap; uniform vec4 uMapRect; uniform float uDust, uMidges, uFlies;
// The coarse volume says where sun gets in at all, the shadow map cuts the sharp shafts out of it. It can only be read per fragment.
float sunAt(vec3 p,float coarse){ vec3 s=(uShadowMat[1]*vec4(p,1.)).xyz; if(any(greaterThan(abs(s-.5),vec3(.48)))) return coarse; vShaft=vec4((s.xy*uShadowPx.w+uShadowInfo[1].xy)/uShadowPx.xy,s.z-.002,1.); return min(coarse*1.6,1.); }
void main(){
  int id=gl_InstanceID; vec3 h=hash32(vec2(float(id),11.)), k=hash32(vec2(float(id),47.)); vP=position.xy; vGlow=vec4(0.); vSpot=vec4(0.); vShaft=vec4(0.); vMist=vec4(0.,0.,0.,1.); gl_Position=vec4(2.,2.,2.,1.);
  vec3 p, gone=uCamVel*uLate.z; float t=uTime, d, w; // w: radius in metres
  if(id<${MOTES}){ if(uDust<=0.) return;
    const vec3 B=vec3(6.,2.8,6.); vec3 f=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]), c=uCam+f*4.2; vec3 q=h*2.*B+vec3(uWind.x,0.,uWind.y)*uWind.z*.22*t; q+=vec3(sin(t*.31+k.x*40.),sin(t*.23+k.y*40.)*.8,cos(t*.27+k.z*40.))*.45+vec3(sin(t*1.3+k.y*60.),cos(t*1.1+k.z*50.),sin(t*.9+k.x*70.))*.05;
    p=mod(q-c+B,2.*B)-B+c; if(p.y<groundHeight(p.xz)+.05) return; d=distance(p,uCam); Air a=airAt(p); float sun=sunAt(p,a.sun), mu=dot(normalize(p-uCam),uSunDir), size=mix(.0007,.0022,k.x*k.x*k.x), tumble=.30+.70*sq(sin(t*(.7+k.y*2.4)+k.z*30.));
    // Close ones are out of focus and turn into large pale discs, far ones never get thinner than the pixels can hold. The light stays the same.
    w=max(size+.0035*max(1./d-.45,0.),uPixel*d*1.6); vec3 light=uSunCol*sun*(phaseHG(mu,.74)*2.2+.02)*tumble+a.up*openSky(a)*.02, e=abs(p-c)/B;
    vGlow.rgb=light*uDust*(.08+1.4*k.y*k.y*k.y)*min(1.,sq(size/w)*20.)*smoothstep(.25,.7,d)*(1.-smoothstep(.7,1.,max(e.x,max(e.y,e.z)))); if(luma(vGlow.rgb)<.002) return; vMist=mistTo(p,a);
  } else if(id<${MOTES + MIDGES}){ if(uMidges<=0.) return; // dancing swarms, each tied to one place
    float swarm=floor(float(id-${MOTES})/20.); vec3 s=hash32(vec2(swarm,5.)); const float R=11.; vec2 at=mod(s.xy*2.*R-uCam.xz+R,2.*R)-R+uCam.xz; float g=groundHeight(at);
    vec3 a=vec3(k.x*3.+2.2,k.y*4.+3.,k.z*3.+2.); p=vec3(at.x,g+1.4+s.z*.9,at.y)+vec3(sin(t*a.x+h.x*40.)+.6*sin(t*a.y*1.7+h.y*9.),(sin(t*a.y+h.y*40.)+.5*sin(t*a.z*2.3))*1.2,cos(t*a.z+h.z*40.)+.5*cos(t*a.x*1.9))*.24*(.6+h.z);
    d=distance(p,uCam); Air air=airAt(p); float sun=sunAt(p,air.sun), mu=dot(normalize(p-uCam),uSunDir), lit=smoothstep(.10,.4,air.sun); if(lit<=0.) return; const float size=.0024; w=max(size,uPixel*d*1.1); float cover=min(1.,sq(size/w)*3.);
    vGlow=vec4(uSunCol*sun*(phaseHG(mu,.6)*1.4+.04)*cover,cover*.75)*uMidges*lit*smoothstep(.6,1.6,d)*smoothstep(R,R*.7,distance(at,uCam.xz)); vMist=mistTo(p,air);
  } else { if(uFlies<=0.) return; // slow curves low above grass and water, all of one bank blink nearly together
    const float R=24.; vec2 at=mod(h.xy*2.*R-uCam.xz+R,2.*R)-R+uCam.xz; vec4 m=textureLod(tMap,(at-uMapRect.xy)/uMapRect.zw,2.); if(k.y>(.85+m.g*5.)*(1.-.85*m.b)) return;
    float s=t*.21+k.z*50.; vec3 move=vec3(sin(s)+.5*sin(s*2.3+k.x*9.),.45*sin(s*1.7+k.y*20.)+.2*sin(s*3.9),cos(s*.9)+.5*sin(s*1.9+4.))*1.5; p=vec3(at.x,0.,at.y)+move; p.y+=max(groundHeight(p.xz),groundHeight(at))+.62+1.2*k.x;
    d=distance(p,uCam); float beat=fract(t/3.1+dot(at,vec2(.011,.017))+k.x*.13), glow=smoothstep(0.,.16,beat)*smoothstep(.62,.26,beat)*smoothstep(R,R*.6,distance(at,uCam.xz)); if(glow<=0.) return;
    w=max(.0045,uPixel*d*1.5); vGlow.rgb=vec3(.42,1.,.07)*uFlies*glow*mix(.35,1.,k.x)*min(1.,sq(.0045/w)*3.5)*2.2; vMist=mistTo(p,airAt(p));
    // Its light reaches the plants and the ground around it. The place that is lit comes from the scene depth, so the dot has to cover it.
    const float POOL=.55; vSpot=vec4(p,glow*uFlies); vec4 vp=viewMatrix*vec4(p,1.); vP=position.xy*POOL/w; vp.xy+=position.xy*POOL; vRay=(vec4(vp.xyz,0.)*viewMatrix).xyz; gl_Position=projectionMatrix*vp; return;
  }
  vec4 vp=viewMatrix*vec4(p,1.); vec2 way=(mat3(viewMatrix)*gone).xy; float len=length(way), grow=len*.5/w; vec2 ax=len>1e-6?way/len:vec2(1.,0.); vGlow/=1.+grow*1.2;
  vp.xy+=(ax*position.x*(1.+grow)+vec2(-ax.y,ax.x)*position.y)*w*1.6; vP=position.xy*1.6; gl_Position=projectionMatrix*vp;
}`;
const SPECK_FRAGMENT = /* glsl */`
uniform highp sampler2DShadow uShadowTex;
void main(){
  float r2=dot(vP,vP); vec4 c=vGlow*exp(-r2*1.7);
  if(vSpot.w>0.){ // a small hard point, a wide faint halo, and its light on whatever stands next to it
    c.rgb=(c.rgb+vGlow.rgb*(.055*exp(-r2*.16)+.006*exp(-r2*.04)))*seen(.05); vec3 d=uCam+vRay*(sceneMetres(ivec2(scenePixel()))/metres(gl_FragCoord.z))-vSpot.xyz; float q=dot(d,d); c.rgb+=vec3(.42,1.,.10)*vSpot.w*.0005*smoothstep(.30,0.,q)/(.02+q)*seen(.12); }
  else { c*=seen(.05); if(vShaft.w>.5) c.rgb*=.04+.96*textureLod(uShadowTex,vShaft.xyz,0.); }
  if(luma(c.rgb)+c.a<.0008) discard; o=throughMist(c); }`;

export class AirLife {
  constructor(late, map) {
    this.look = { dust: v(0), midges: v(0), flies: v(0) };
    this.specks = airMesh(late, dotGeometry(MOTES + MIDGES + FIREFLIES), { name: 'fx:specks', order: 4, vertex: SPECK_VERTEX, fragment: SPECK_FRAGMENT, varyings: 'vec2 vP\nflat vec4 vGlow\nflat vec4 vSpot\nflat vec4 vShaft\nvec3 vRay', uniforms: { tMap: v(map.texture), uMapRect: v(map.rect), uDust: this.look.dust, uMidges: this.look.midges, uFlies: this.look.flies } });
    this.show({});
  }
  show({ dust = 0, midges = 0, flies = 0 }) { const l = this.look; l.dust.value = dust; l.midges.value = midges; l.flies.value = flies; this.specks.visible = dust + midges + flies > 0; }
}
