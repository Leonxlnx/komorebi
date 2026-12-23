// Small clouds of dust, ray marched once into a texture array. For every pixel the light arriving from six directions is stored,
// so a puff is shaded correctly for any sun and sky without marching at run time.
//   a: light from the right, left, top, bottom      b: light from the viewer, from behind, coverage, wisp noise for erosion
import * as THREE from 'three';
import { Pass } from '../../core/pass.js';

export const PUFF_LAYERS = 6;
const SIZE = 128;

export function bakePuffs(renderer) {
  const pass = new Pass('puffbake', `uniform float uSeed; uniform int uMode;
    float fbm3(vec3 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vnoise3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }
    float dens(vec3 p){ // lumpy ball that frays towards the rim
      vec3 q=p+uSeed*17.3; vec3 w=vec3(vnoise3(q*1.6),vnoise3(q*1.6+31.),vnoise3(q*1.6+57.))-.5; float n=fbm3((q+w*.9)*2.6);
      float r=length(p*vec3(1.,1.12,1.)); return saturate((n-.30-.62*smoothstep(.12,.98,r))*3.4)*smoothstep(1.,.80,r); }
    float shade(vec3 p,vec3 d){ float t=0.; for(int k=0;k<5;k++){ float s=(float(k)+.5)*.17; t+=dens(p+d*s)*.17; } return exp(-t*3.6); }
    void main(){
      vec2 xy=uv*2.-1.; float T=1.; vec4 A=vec4(0.),B=vec4(0.); float wsum=0.; const int N=20;
      for(int i=0;i<N;i++){ vec3 p=vec3(xy,1.-(float(i)+.5)*2./float(N)); if(dot(p,p)>1.) continue; float d=dens(p); if(d<=.001) continue;
        float a=1.-exp(-d*4.2*2./float(N)*1.6), w=T*a; wsum+=w;
        if(uMode==0) A+=w*vec4(shade(p,vec3(1.,0.,0.)),shade(p,vec3(-1.,0.,0.)),shade(p,vec3(0.,1.,0.)),shade(p,vec3(0.,-1.,0.)));
        else B.xy+=w*vec2(T,shade(p,vec3(0.,0.,-1.)));
        T*=1.-a; }
      if(uMode==0) o=wsum>.002?A/wsum:vec4(.6);
      else { vec2 q=xy*2.2+uSeed*7.; float n=fbm(q+fbm(q*1.7+3.)*1.4); o=vec4(wsum>.002?B.xy/wsum:vec2(.7),1.-T,saturate((n-.2)*1.55)); }
    }`, { uSeed: { value: 0 }, uMode: { value: 0 } });
  const make = () => { const t = new THREE.WebGLArrayRenderTarget(SIZE, SIZE, PUFF_LAYERS, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); t.texture.colorSpace = THREE.NoColorSpace; return t; };
  const light = make(), body = make();
  for (let i = 0; i < PUFF_LAYERS; i++) {
    pass.u.uSeed.value = i + 1; light.texture.generateMipmaps = body.texture.generateMipmaps = i === PUFF_LAYERS - 1;
    pass.u.uMode.value = 0; pass.render(renderer, light, i); pass.u.uMode.value = 1; pass.render(renderer, body, i);
  }
  renderer.setRenderTarget(null); pass.material.dispose();
  return { light: light.texture, body: body.texture, dispose() { light.dispose(); body.dispose(); } };
}

// Lights a sprite in its own frame. Vertex: puffFrame() fills the varyings. Fragment: puffShade() returns premultiplied colour.
export const PUFF_VARYINGS = `
  vec3 vPx
  vec3 vNx
  vec3 vPy
  vec3 vNy
  vec3 vPz
  vec3 vNz
`;
export const PUFF_VERTEX = /* glsl */`
void sunSplit(vec3 L,vec3 axis,vec3 c,inout vec3 p,inout vec3 n){ float d=dot(L,axis); if(d>0.) p+=c*d; else n-=c*d; }
/** r, u, f: right, up and towards the viewer. Returns the air at the place. */
Air puffFrame(vec3 wp,vec3 r,vec3 u,vec3 f){
  Air a=airAt(wp); vec3 lamp=lampsAt(wp)*.8;
  vPx=ambientFrom(a,r)+lamp; vNx=ambientFrom(a,-r)+lamp; vPy=ambientFrom(a,u)+lamp; vNy=ambientFrom(a,-u)+lamp; vPz=ambientFrom(a,f)+lamp; vNz=ambientFrom(a,-f)+lamp;
  // The six light maps carry the sun as well: split it over the axes, stronger when looking towards it.
  float mu=dot(-f,uSunDir); vec3 sun=uSunCol*a.sun*(phaseHG(mu,.55)*2.2+.06)*3.; vec3 L=uSunDir;
  sunSplit(L,r,sun,vPx,vNx); sunSplit(L,u,sun,vPy,vNy); sunSplit(L,f,sun,vPz,vNz); return a;
}`;
export const PUFF_FRAGMENT = /* glsl */`
uniform sampler2DArray uPuffLight, uPuffBody;
/** blur: mip level, for puffs that rush past. The round window keeps the blurred coverage away from the sprite border. */
vec4 puffShade(vec2 uv,float layer,vec3 albedo,float erode,float opacity,float blur){
  vec4 a=textureLod(uPuffLight,vec3(uv,layer),blur), b=textureLod(uPuffBody,vec3(uv,layer),blur); vec2 q=uv*2.-1.;
  float cov=saturate(b.z*(1.+erode)-erode*(.35+b.w*.9))*(1.-smoothstep(.35,1.,length(q)))*opacity;
  vec3 e=(vPx*a.x+vNx*a.y+vPy*a.z+vNy*a.w+vPz*b.x+vNz*b.y)/6.;
  return vec4(e*albedo*cov*1.7,cov);
}`;
