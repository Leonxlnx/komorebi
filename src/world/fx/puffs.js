// Dust, fine spray and vapour: soft sprites that are born by the CPU and move by formula on the GPU.
import { SpawnRing, airMesh, quadGeometry, v } from './common.js';
import { PUFF_FRAGMENT, PUFF_LAYERS, PUFF_VARYINGS, PUFF_VERTEX } from './puffbake.js';

const VERTEX = /* glsl */`
in vec3 position; in vec4 pA, pB, pC, pD; // birth place + time | start velocity + life | start size, end size, opacity, seed | albedo, air drag

${PUFF_VERTEX}
void main(){
  float age=uTime-pA.w, life=pB.w, k=age/life; vUv=vec2(0.); vLook=vec4(0.); vAlbedo=pD.rgb; vWp=vec3(0.); vSoft=0.; vMist=vec4(0.); gl_Position=vec4(2.,2.,2.,1.);
  if(k<0.||k>=1.) return;
  float seed=pC.w, drag=pD.w; vec3 wind=vec3(uWind.x,0.,uWind.y)*uWind.z;
  float carried=(1.-exp(-drag*age))/drag; float grow=1.-exp(-2.6*k);
  float size=mix(pC.x,pC.y,grow)*(.8+.4*hash11(seed*91.7));
  vec3 p=pA.xyz+pB.xyz*carried+wind*max(0.,age-.3)*.45;
  // Slow eddies, stronger once the puff has lost its own speed.
  vec3 q=p*.55+vec3(seed*13.,uTime*.22,seed*7.); p+=(vec3(vnoise3(q),vnoise3(q+19.),vnoise3(q+37.))-.5)*vec3(1.5,.7,1.5)*min(age,2.)*.75;
  float ground=groundHeight(p.xz); p.y=max(p.y,ground+size*.34);
  vec3 toCam=uCam-p; float dist=length(toCam); vec3 f=toCam/dist, r=normalize(cross(vec3(0.,1.,0.),f)), u=cross(f,r);
  // Each sprite is drawn out along its way past the camera, so that neighbours melt into one trail instead of a row of balls.
  vec3 past=pB.xyz*exp(-drag*age)-uCamVel; vec2 way=vec2(dot(past,r),dot(past,u)); float speed=length(way), smear=speed*uLate.z/size, an=(hash11(seed*37.3)-.5)*2.4+(seed-.5)*1.2*age; vec2 turned=vec2(cos(an),sin(an));
  if(speed>.3){ vec2 w=way/speed; turned=normalize(mix(turned*sign(dot(turned,w)+1e-4),w,smoothstep(.3,4.,speed))); }
  float draw=1.+1.4*smoothstep(.4,9.,speed)+smear; vec3 r2=r*turned.x+u*turned.y, u2=u*turned.x-r*turned.y;
  vec3 wp=p+(r2*position.x*draw+u2*position.y)*size; wp.y=p.y+(wp.y-p.y)*.78; // lies rather flat
  // There almost at once: a car at speed has left the place after a few hundredths of a second.
  float fadeIn=smoothstep(0.,.06,age), fadeOut=(1.-k)*(1.-k)*(1.+2.*k);
  float near=smoothstep(.7,3.2,dist-size*.35); // nothing big right in front of the lens
  vUv=position.xy*.5+.5; vLook=vec4(floor(fract(seed*7.77)*${PUFF_LAYERS}.),.34+k*.56,pC.z*fadeIn*fadeOut*near,size); vSoft=.6+log2(1.+smear*7.); vWp=wp;
  if(vLook.z<.002) return;
  vMist=mistTo(p,puffFrame(p,r2,u2,f));
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`;
const FRAGMENT = /* glsl */`
${PUFF_FRAGMENT}
void main(){
  float h=vWp.y-groundHeight(vWp.xz), soft=smoothstep(-.02,.06+vLook.w*.30,h)*saturate(clearance()/(.06+vLook.w*.45));
  if(soft<=.003) discard;
  vec4 c=puffShade(vUv,vLook.x,vAlbedo,vLook.y,vLook.z*soft,vSoft); c.rgb*=carShade(vWp); o=throughMist(c);
}`;

export class Puffs {
  constructor(late, baked, count) {
    const g = quadGeometry(count); this.ring = new SpawnRing(g, count, ['pA', 'pB', 'pC', 'pD']);
    this.mesh = airMesh(late, g, { name: 'fx:puffs', soft: true, order: 2, vertex: VERTEX, fragment: FRAGMENT, uniforms: { uPuffLight: v(baked.light), uPuffBody: v(baked.body) }, varyings: `vec2 vUv
      flat vec4 vLook
      flat float vSoft
      flat vec3 vAlbedo
      vec3 vWp
      ${PUFF_VARYINGS}` });
    this.mesh.visible = false;
  }
  add(x, y, z, vx, vy, vz, birth, life, size0, size1, opacity, seed, color, drag) {
    const i = this.ring.spawn(birth + life), d = this.ring.data;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = birth; d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life;
    d[i + 8] = size0; d[i + 9] = size1; d[i + 10] = opacity; d[i + 11] = seed; d[i + 12] = color[0]; d[i + 13] = color[1]; d[i + 14] = color[2]; d[i + 15] = drag;
  }
  update(now) { this.mesh.visible = this.ring.flush(now); }
}
