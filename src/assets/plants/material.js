// One surface for every plant: leaves, stems and blades all read the atlas. Species differ by a few uniforms only, so they share one program.
import * as THREE from 'three';
import { createMaterial } from '../../core/material.js';
import { BAKE_GLSL } from '../../core/bake.js';
import { G } from '../../core/globals.js';
import { SIZE } from './atlas.js';

const v = value => ({ value });
const UNIFORMS = /* glsl */`
uniform highp sampler2DArray uPlantC, uPlantN;
uniform vec4 uTintA, uTintB; // rgb multiplier for shade-grown and light-grown plants, a = variation between leaves / between plants
uniform vec4 uGloss;         // roughness, strength of the light coming through, normal strength, ambient floor near the soil
uniform vec4 uMove;          // sway (m), flutter (m), 1 = follow the ground, 1 = soft normals
uniform vec4 uMore;          // growth of the coverage per mip level (low for feathery leaves), share of yellow-green plants, shine, wear
`;
const VERTEX = /* glsl */`
float groundHeight(vec2 p);
void vertexObject(inout Vertex v){
  float d=distance(iA.xyz,uCam);
  float open=textureLod(uSkyVis,vec3((iA.xz-uVisRect.xy)/uVisRect.zw,sqrt(saturate(.6/uVisH))),0.).w*2.; // open sky above the plant
  vPlant=vec3(open,vnoise(iA.xz*.23+3.7),hash11(v.seed*917.3)); vThin=1.;
  if(v.tan.w<.004){ // blades, stalks and stems never get thinner than a pixel. What they gain in width they lose in coverage, so nothing turns into a post and nothing flickers
    #ifdef PASS_SHADOW
    float px=d*.0007/v.scale;
    #else
    float px=d/(projectionMatrix[1][1]*uRes.y*v.scale); // half a pixel in metres
    #endif
    if(v.tan.w<0.){ // flat strips grow across the line of sight, so they do not vanish when seen edge-on
      float e=fract(v.uv.x*8.)-.5, hw=-v.tan.w*.0127, cy=cos(iB.x), sy=sin(iB.x); vec3 q=uCam-iA.xyz; q=vec3(cy*q.x-sy*q.z,q.y,sy*q.x+cy*q.z);
      vec3 a=cross(q,cross(v.nrm,v.tan.xyz)); float c=dot(a,v.tan.xyz)/max(length(a),1e-4); a*=(c<0.?-1.:1.)/max(length(a),1e-4);
      float seen=hw*abs(c); v.pos+=a*(abs(e)<.1?0.:sign(e))*max(px-seen,0.); vThin=clamp(seen*1.25/px,.55,1.);
    } else v.pos+=v.nrm*max(px-.0015,0.);
  }
  #ifdef LAST_LOD
  float k=1.-smoothstep(uLodRange.z-(uLodRange.w-uLodRange.z),uLodRange.w,d); v.pos*=mix(vec3(.55,.12,.55),vec3(1.),k);
  #endif
}
vec3 vertexWorld(vec3 wp,Vertex v,float t){
  float rel=max(wp.y-v.origin.y,0.);
  if(uMove.z>.5) wp.y=groundHeight(wp.xz)+v.pos.y*v.scale+(v.origin.y-groundHeight(v.origin.xz));
  float k=v.col.b*v.scale;
  wp+=windOffset(wp,k*uMove.x,k*uMove.y,fract(v.seed*7.13+v.col.a),t);
  if(uCarOn>.5){ // the car pushes plants aside and flattens what is below it
    vec3 p=(uCarInv*vec4(wp,1.)).xyz; vec2 q=abs(p.xz)-vec2(.98,2.3); float o=length(max(q,0.))+min(max(q.x,q.y),0.);
    float w=smoothstep(.38,-.12,o)*step(-1.5,p.y)*step(p.y,1.6)*step(.02,rel);
    vec3 away=q.x*1.6>q.y?vec3(sign(p.x),0.,0.):vec3(0.,0.,sign(p.z)); wp+=(transpose(mat3(uCarInv))*away)*w*min(rel,.5)*.55; wp.y-=max(rel-.05,0.)*w*.86;
  }
  return wp;
}`;
// Coverage: a little more solid with every mip level that is really read, then sharpened to an edge of about one pixel. Feathery fronds keep their soft coverage.
// The level follows the short axis of the footprint, as the anisotropic filter does. The long axis would grow leaves seen at a shallow angle into blurred cards.
const ALPHA = /* glsl */`${BAKE_GLSL}
const float BIAS=-.7; // the picture is reconstructed from a smaller one, so textures are read one step sharper
float atlasLayer(){ return max(0.,floor(vTan.w*127.+.5)); }
float alphaAt(){
  if(vTan.w<.004) return .225+.55*vThin; // solid strips, the core dithers between .225 and .775
  float a=texture(uPlantC,vec3(vUV,atlasLayer()),BIAS).a; vec2 dx=dFdx(vUV)*${SIZE}.,dy=dFdy(vUV)*${SIZE}.;
  float major=sqrt(max(dot(dx,dx),dot(dy,dy)))+1e-6, minor=max(abs(dx.x*dy.y-dx.y*dy.x)/major,major/8.); a*=1.+max(log2(minor)+BIAS,0.)*uMore.x;
  return mix(a,saturate((a-.5)/max(fwidth(a),.02)+.5),smoothstep(.1,.2,uMore.x));
}`;
const SURFACE = /* glsl */`
void surface(inout Surface s){
  vec3 uvw=vec3(vUV,atlasLayer()); vec4 c=texture(uPlantC,uvw,BIAS), m=texture(uPlantN,uvw,BIAS);
  vec3 N=normalize(vN), n=cardNormal(m.rg,N,vTan.xyz,uGloss.z); bool back=!gl_FrontFacing;
  if(back) n=uMove.w>.5?normalize(n+N*.4):-n; // clusters of leaves keep the normal of the whole crown
  vec3 V=uCam-vWP; float dist=length(V); V/=dist; n=normalize(n+V*max(0.,.22-dot(n,V))); // bent normals must not turn away from the viewer, or the leaf glares
  // colour: grown in shade or in light, cooler and warmer leaves, now and then a whole plant in fresh yellow-green
  float leaf=vCol.r, plant=vPlant.z, sun=saturate(vPlant.x*1.2+(vPlant.y-.5)*.9+(plant-.5)*.35);
  vec3 tint=mix(uTintA.rgb,uTintB.rgb,sun);
  tint*=1.+(leaf-.5)*uTintA.a+(fract(plant*7.7)-.5)*uTintB.a+(sun-.5)*.25; tint*=mix(vec3(.93,1.,1.12),vec3(1.12,1.,.82),saturate(leaf*.6+plant*.4));
  if(plant<uMore.y) tint*=vec3(1.32,1.17,.74);
  vec3 alb=c.rgb*tint; if(back) alb=mix(alb,vec3(luma(alb)),.22)*1.18; // the lower face is paler
  alb=mix(alb,luma(alb)*vec3(1.05,1.,.88),.19); // forest greens are never pure
  alb*=.72+.5*vCol.g; // young growth outside is lighter than old leaves inside
  // wear: brown blotches, more of them on a few old leaves, and splashed soil on everything close to the ground
  if(dist<16.&&uMore.w>0.){ vec2 q=vUV*42.+vec2(vCol.a*91.,leaf*53.); float n1=vnoise(q), n2=vnoise(q*3.9), old=step(.84,fract(vCol.a*13.7+leaf*5.3)), k=uMore.w*smoothstep(16.,9.,dist);
    alb=mix(alb,vec3(.115,.068,.03)*(.55+.9*n2),smoothstep(0.,.1,n1*.72+n2*.28-mix(.84,.63,old))*.85*k);
    alb*=1.+(n1-.5)*.3*k; alb=mix(alb,vec3(.07,.05,.034),smoothstep(.15,.01,vRelH)*(.12+.6*n2)*k); }
  float nv=saturate(dot(n,V)), outer=smoothstep(.4,.95,vCol.g), rough=uGloss.x+(m.a<.6?.1:0.)+(leaf-.5)*.14; if(back) rough=min(rough+.2,.95); rough=mix(rough,.24,uWet*.6);
  s.albedo=alb; s.normal=n; s.ao=m.a*vCol.g*mix(uGloss.w,1.,smoothstep(0.,.16,vRelH));
  // The core halves the reflection of every leaf, because neighbours hide the sky. Leaves on the outside of a plant see all of it, so they get their share back.
  s.f0=back?.03:.04*mix(.4,1.9,outer)*uMore.z;
  s.roughness=mix(rough,max(rough,.62),pow(1.-nv,3.)); // a pixel seen edge-on holds many directions
  s.trans=alb*vec3(1.22,1.2,.55)*uGloss.y*m.b*mix(.55,1.,vCol.g);
  // Undergrowth stands on the forest floor and gets the light that the crowns scatter down on it. The core lights every leaf like one deep inside a crown (.36 instead of 2.1 for the ground), so the rest is added here.
  float open=saturate(vPlant.x); vec2 eb=envBRDF(s.roughness,nv); float mir=(.3*(1.-open*.7)*outer*s.ao*uMore.z*smoothstep(-.1,.7,reflect(-V,n).y))*(.04*eb.x+eb.y)*(back?.4:1.); // mir: the same light mirrored, pale streaks on the outer fronds, from the small gaps between the crowns that the coarse visibility volume cannot hold
  #ifdef PASS_GBUF
  gUnder=vec3(uGloss.y*m.b*mix(.55,1.,vCol.g),open,mir); // the light pass does the sum
  #else
  s.emissive=alb*s.ao*skyRadiance(vec3(0.,1.,0.))*(uLeafBounce*1.74*(1.-open*.6)*(.6+.4*n.y)+.22*(1.-open)*smoothstep(-.2,.9,n.y)*saturate(.3+open*3.));
  s.emissive+=skyRadiance(vec3(0.,1.,0.))*mir;
  #ifdef RECEIVE_CAR_AO
  s.emissive*=carOcclusion(vWP,n);
  #endif
  #endif
}`;

/** Creates a plant material factory bound to one atlas. */
export function plantMaterials(atlas) {
  const shared = { uPlantC: v(atlas.color), uPlantN: v(atlas.normal), uSkyVis: G.uVisTex };
  /** shade / sun: colour multiplier for plants in the dark forest and in open light. odd: share of yellow-green plants. shine: mirror strength. wear: blotches and dirt. */
  return ({ name, shade = [0.86, 0.97, 1.04], sun = [1.12, 1.04, 0.8], leafVar = 0.35, plantVar = 0.3, roughness = 0.5, trans = 1, bump = 1, floor = 0.35, solid = 0.22, odd = 0, shine = 1, wear = 1, sway = 0.05, flutter = 0.012, hug = false, soft = false, last = false, shadow = true }) => createMaterial({
    name, scatter: true, side: 'double', attrs: ['uv', 'color', 'tangent'], probe: false, shadow, perKind: ['uTintA', 'uTintB', 'uGloss', 'uMove', 'uMore'],
    defines: { UNDERGROWTH: 1, ...(last ? { LAST_LOD: 1 } : {}) },
    uniforms: { ...shared, uTintA: v(new THREE.Vector4(...shade, leafVar)), uTintB: v(new THREE.Vector4(...sun, plantVar)), uGloss: v(new THREE.Vector4(roughness, trans, bump, floor)), uMove: v(new THREE.Vector4(sway, flutter, hug ? 1 : 0, soft ? 1 : 0)), uMore: v(new THREE.Vector4(solid, odd, shine, wear)) },
    uniformsGLSL: UNIFORMS, varyings: 'flat vec3 vPlant; float vThin;',
    vertexDecl: 'uniform highp sampler3D uSkyVis;',
    vertex: VERTEX, alpha: ALPHA, surface: SURFACE,
  });
}
