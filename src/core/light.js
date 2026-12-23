// The two passes behind the geometry pass. unpack: normal and motion in the form that occlusion, temporal filter and motion blur read.
// light: everything lit once per pixel. Small leaves cost no more than a plain wall here, and nothing that is hidden gets lit.
import { G } from './globals.js';
import { GLOBAL_UNIFORMS, LIGHTING, SURFACE_IN } from './glsl.js';
import { Pass } from './pass.js';

const t = () => ({ value: null }), PLACE = 'uniform sampler2D tDepth; uniform mat4 uInvViewProj; vec3 placeAt(ivec2 p){ vec4 q=uInvViewProj*vec4(vec3(gl_FragCoord.xy*uRes.zw,texelFetch(tDepth,p,0).r)*2.-1.,1.); return q.xyz/q.w; }\n';

export function createUnpack(uInvViewProj) {
  return new Pass('unpack', `uniform vec4 uRes; uniform vec3 uCam; ${SURFACE_IN}${PLACE}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); uvec4 g=texelFetch(tG,p,0); vec3 n=openN(g.z);
  if(g.w>>30==2u) n=normalize(n*.45+normalize(uCam-placeAt(p))); // leaves look at the viewer here, otherwise the occlusion would turn half of them black
  o=vec4(octEnc(n),unpackHalf2x16(g.x));
}`, { uRes: G.uRes, uCam: G.uCam, uInvViewProj, tG: t(), tDepth: t() });
}
export function createLight(uEnvNear, uInvViewProj) {
  return new Pass('light', `${GLOBAL_UNIFORMS}${LIGHTING}${SURFACE_IN}${PLACE}
uniform sampler2D uGroundTex;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); uvec4 g=texelFetch(tG,p,0); uint k=g.w>>30, flag=(g.w>>28)&3u; if(k==0u) discard; // sky and car
  vec3 wp=placeAt(p); vec4 a=open8(g.y), m=open8(g.w); gLeaf=k==2u; gCar=flag==1u||flag==2u; gGround=flag==2u; bool under=flag==3u;
  Surface s; s.albedo=a.rgb*a.rgb; s.ao=a.a; s.normal=openN(g.z); s.roughness=float(g.z>>24)/255.; s.trans=vec3(0.); s.f0=.04; s.metallic=0.; s.sheen=0.; s.emissive=vec3(0.);
  if(under){ // Undergrowth stands on the forest floor and gets the light that the crowns scatter down on it. The light model treats every leaf like one deep inside a crown (.36 instead of 2.1 for the ground), so the rest is added here.
    float open=float((g.w>>12)&127u)/127., mir=float((g.w>>19)&511u)/511.; vec3 n=s.normal, up=skyRadiance(vec3(0.,1.,0.)); s.trans=s.albedo*vec3(1.22,1.2,.55)*float(g.w&127u)/127.*1.6; s.f0=float((g.w>>7)&31u)/31.*.16;
    s.emissive=(s.albedo*s.ao*up*(uLeafBounce*1.74*(1.-open*.6)*(.6+.4*n.y)+.22*(1.-open)*smoothstep(-.2,.9,n.y)*saturate(.3+open*3.))+up*mir*mir);
  } else if(gLeaf){ s.trans=m.rgb*m.rgb; s.f0=float((g.w>>24)&15u)/120.; } else if(k==1u){ s.f0=m.r*.125; s.metallic=m.g; s.sheen=m.b; } else { s.emissive=vec3(uvec3(g.w,g.w>>6,g.w>>12)&63u)/63.*exp2(float((g.w>>18)&511u)/511.*16.)/1024.; if(gGround) s.f0=.04*saturate((s.roughness-.05)/.3); if((g.w>>27&1u)==1u) s.trans=s.albedo*.75; } // the only ground that glows is water with its own mirror image
  s.clearcoat=0.; s.ccRough=.03; s.ccNormal=s.normal; s.opacity=1.;
  float h=wp.y-textureLod(uGroundTex,(wp.xz-uGroundRect.xy)/uGroundRect.zw,0.).r;
  o=vec4(min(max(shade(s,wp,normalize(uCam-wp),h,gl_FragCoord.xy),vec3(0.)),vec3(6e4)),1.);
}`, { ...G, uEnvNear, uInvViewProj, tG: t(), tDepth: t() }, { defines: { PASS_LIGHT: 1 } });
}
