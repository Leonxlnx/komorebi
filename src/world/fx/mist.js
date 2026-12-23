// Low mist: banks that lie in hollows and over water. Marched through the air above the ground at half size, so they have depth, no sprites.
import { airMesh, dotGeometry, v } from './common.js';

const REACH = 46, TOP = 1.5; // metres: how far from the camera, how high above the ground

const VERTEX = /* glsl */`
in vec3 position;
void main(){ // one triangle over the whole picture. vRay is one metre long along the view axis
  vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vMist=vec4(0.,0.,0.,1.); gl_Position=vec4(p,0.,1.);
  vRay=(vec4((p.x+projectionMatrix[2][0])/projectionMatrix[0][0],(p.y+projectionMatrix[2][1])/projectionMatrix[1][1],-1.,0.)*viewMatrix).xyz;
}`;
const FRAGMENT = /* glsl */`
uniform sampler2D tMap; uniform vec4 uMapRect; uniform float uPower;
const float REACH=${REACH.toFixed(1)}, TOP=${TOP.toFixed(1)}; const int N=16;
void main(){
  float far=min(texelFetch(uSoftZ,ivec2(gl_FragCoord.xy),0).r,REACH), len=length(vRay), near=0.;
  // Rays that end on the ground only meet mist on their last metres, so the steps are spent there.
  vec3 end=uCam+vRay*far; float he=end.y-groundHeight(end.xz); if(vRay.y<-.01&&he<TOP) near=max(0.,far-(TOP-he)/-vRay.y-4.);
  float dt=(far-near)/float(N), j=ign(gl_FragCoord.xy), T=1., way=0., sum=0.; vec3 L=vec3(0.);
  for(int i=0;i<N;i++){
    float t=near+dt*(float(i)+j); vec3 p=uCam+vRay*t; float h=p.y-groundHeight(p.xz); if(h>TOP||h<-.4) continue;
    vec4 m=textureLod(tMap,(p.xz-uMapRect.xy)/uMapRect.zw,1.); // g = water, a = hollow
    // Large slow shapes decide where a bank lies, whole stretches stay clear. Small ones pull its top and rim apart.
    float big=vnoise(p.xz*.052+uTime*.006)*.60+vnoise(p.xz*.15-uTime*.011)*.40, bank=smoothstep(.42,.70,big+m.a*.14+m.g*.12)*min(1.,.40+.60*m.a+m.g); if(bank<.01) continue;
    float wisp=vnoise3(vec3(p.x*.45+uTime*.05,h*1.5-uTime*.05,p.z*.45+uTime*.03))*.65+vnoise3(vec3(p.x*1.3-uTime*.07,h*3.,p.z*1.3))*.35, top=mix(.22,.85,bank);
    float dens=bank*smoothstep(.28,.72,wisp+.18*(1.-h/TOP))*exp(-sq(max(h,0.)/top))*smoothstep(REACH,REACH*.55,t)*smoothstep(1.,5.,t), a=1.-exp(-dens*uPower*.42*dt*len); if(a<.0005) continue;
    Air air=airAt(p); float phase=phaseHG(dot(vRay/len,uSunDir),.62)*.8+.016;
    L+=T*a*((uFogCol*(.10+.95*openSky(air))+uSunCol*air.sun*phase*2.4)*carShade(p)+lampsAt(p)*.35); way+=T*a*t; sum+=T*a; T*=1.-a;
  }
  if(sum<.003) discard; vec3 mid=uCam+vRay*(way/sum); vec4 f=mistTo(mid,airAt(mid)); o=vec4(L*f.a+f.rgb*sum,sum);
}`;

export class Mist {
  constructor(late, map) {
    this.power = v(0);
    this.mesh = airMesh(late, dotGeometry(1), { name: 'fx:mist', soft: true, order: 1, vertex: VERTEX, fragment: FRAGMENT, varyings: 'vec3 vRay', uniforms: { tMap: v(map.texture), uMapRect: v(map.rect), uPower: this.power } });
    this.show(0);
  }
  /** 0..1 */
  show(power) { this.power.value = power; this.mesh.visible = power > 0; }
}
