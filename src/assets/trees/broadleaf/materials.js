// Surface descriptions for bark, leaf cards and impostors. Light is the job of the core.
//   vCol = tint, crown occlusion, flex (how far the wood below swings), phase      vTan.w = texture layer, below 0 for wood drawn by the leaf material
import * as THREE from 'three';
import { createMaterial } from '../../../core/material.js';
import { BAKE_GLSL } from '../../../core/bake.js';
import { FALL_CROWN } from './autumn.js';
import { GRAIN, grainTile } from './grain.js';

const v3 = a => ({ value: new THREE.Vector3(...a) });

/** Draws both sides without the automatic flip of the normal: leaves keep the normal of their pad, whichever side is seen. */
function bothSides(set) {
  for (const k of ['main', 'pre', 'probe']) if (set[k]) set[k].side = THREE.DoubleSide;
  return { ...set, withLod: range => bothSides(set.withLod(range)) };
}

/** Trunk, branches and leaves share the same swing, so nothing tears apart. */
const SWAY = /* glsl */`
vec3 sway(vec3 wp,vec3 local,float scale,float seed,float flex,float t){
  float h=max(local.y,0.)*scale; vec3 o=windOffset(wp,h*h*uBend,0.,seed,t); o.y-=dot(o.xz,o.xz)/max(h,1.)*.5;
  float a=t*1.7+seed*37.+dot(local,vec3(.9,.35,.7)); o+=vec3(sin(a*.83+1.),sin(a)*1.2,cos(a*.71))*flex*uWind.z*.05*(.6+.4*sin(t*.37+seed*9.)); return o; }
vec3 turn(vec3 v){ float c=cos(iB.x),s=sin(iB.x); return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z); }
vec3 turnBack(vec3 v){ float c=cos(iB.x),s=sin(iB.x); return vec3(c*v.x-s*v.z,v.y,s*v.x+c*v.z); }
`;
const bend = sp => 0.09 / (sp.height * sp.height) * Math.min(1, sp.height / 9) * (sp.supple ?? 1);

/** Roots and collar follow the slope the tree stands on. */
const SETTLE = /* glsl */`float groundHeight(vec2 p);
float settle(vec3 wp,Vertex v){ float k=1.-smoothstep(.1,.9,v.pos.y*v.scale); return k>0.?(groundHeight(wp.xz)-groundHeight(v.origin.xz))*k:0.; }`;

/** vLP: place on the tree in metres, shifted per tree. Patterns stay on the bark when the wind moves it. */
export function barkMaterial(name, sp, tex) {
  return createMaterial({
    name, scatter: true, laneClear: 3.8, attrs: ['uv', 'color', 'tangent'], defines: { POROUS: 1 }, varyings: 'vec3 vLP;',
    uniforms: { uBark: { value: tex.color }, uBarkN: { value: tex.normal }, uBend: { value: bend(sp) }, uCrust: { value: new THREE.Vector4(sp.moss, sp.lichen, sp.streaks, 0) }, uBarkTint: v3(sp.barkTint) },
    uniformsGLSL: 'uniform sampler2DArray uBark,uBarkN; uniform float uBend; uniform vec4 uCrust; uniform vec3 uBarkTint;',
    vertex: `${SWAY}${SETTLE} void vertexObject(inout Vertex v){ vLP=v.pos*iA.w+iB.w*vec3(57.,13.,31.); } vec3 vertexWorld(vec3 wp,Vertex v,float t){ wp.y+=settle(wp,v)-.13*smoothstep(.40,.0,v.pos.y*v.scale); return wp+sway(wp,v.pos,v.scale,v.seed,v.col.z,t); }`,
    surface: /* glsl */`${BAKE_GLSL}
    void surface(inout Surface s){
      vec3 N=normalize(vN),P=vLP; float big=vnoise3(P*vec3(2.1,.7,2.1)),mid=vnoise3(P*vec3(9.,6.5,9.)+7.),fine=vnoise3(P*vec3(37.,29.,37.));
      vec3 q=vec3(vUV+vSeed*vec2(3.7,7.1),floor(vTan.w+.5)),q2=vec3(vUV*vec2(1.,.71)+vec2(.43,.27),q.z); float k=smoothstep(.42,.58,vnoise3(P*vec3(3.1,2.3,3.1)+9.)+(fine-.5)*.3); // two scales in patches hide the tile
      vec4 c=mix(texture(uBark,q),texture(uBark,q2),k),m=mix(texture(uBarkN,q),texture(uBarkN,q2),k); s.normal=cardNormal(m.xy,N,normalize(vTan.xyz),1.);
      s.albedo=c.rgb*uBarkTint*mix(.6,1.35,big)*mix(.7,1.35,fract(vSeed*9.71)); s.roughness=.86;
      float run=vnoise3(vec3(N.xz*4.4,P.y*.3)+vSeed*31.),thread=vnoise3(vec3(N.xz*15.,P.y*.7)+3.); // rain runs down the same ways every time and leaves dark stripes
      s.albedo*=mix(1.,.4,smoothstep(.52,.74,run*.72+thread*.38)*uCrust.z);
      float spot=vnoise3(P*vec3(15.,12.,15.)+23.),crust=spot*.6+fine*.24+big*.26+(m.b-.5)*.3+fract(vSeed*6.13)*.06; float lichen=smoothstep(.69,.72,crust)*uCrust.y; // sharp edged crusts, a hand wide at most
      s.albedo=mix(s.albedo,mix(c.rgb*uBarkTint*1.25,vec3(.125,.13,.102),.45+.35*fine),lichen);
      float low=exp(-max(vRelH,0.)*1.3),damp=dot(N.xz,vec2(.62,-.78))*.2+low*.42+max(N.y,0.)*.3+mid*.34+fine*.12+(.5-m.b)*.4; // moss: on one side of the forest, on root tops, in cracks, and not on every tree
      float moss=smoothstep(0.,.09,damp-mix(.62,1.05,fract(vSeed*4.37)))*uCrust.x;
      vec3 bump=vec3(vnoise3(P*95.),vnoise3(P*95.+17.),vnoise3(P*95.+41.))-.5; s.albedo=mix(s.albedo,mix(vec3(.018,.024,.009),vec3(.042,.052,.018),fine),moss); s.normal=normalize(mix(s.normal,N+bump*.9,moss)); s.sheen=moss*.5; s.roughness=mix(s.roughness,.97,moss);
      float soil=smoothstep(.02,-.02,vRelH-.02-.12*mid-.05*fine); s.albedo=mix(s.albedo,vec3(.044,.032,.022)*(.6+.8*fine),soil*.8); // splashed soil and litter
      s.ao=min(1.,vCol.g*1.05)*m.a*mix(.3,1.,smoothstep(-.03,.26,vRelH)); }`,
  });
}

// The alpha test is dithered, so averaged coverage in the mips is nearly right already. Only thin parts need a little help.
const COVER = /* glsl */`float cover(float a,vec2 uv,vec2 size){ vec2 x=dFdx(uv*size),y=dFdy(uv*size); return a*(1.+.045*clamp(.5*log2(max(dot(x,x),dot(y,y))),0.,4.)); }`;

const CARD_ALPHA = /* glsl */`${COVER}${GRAIN}
float alphaAt(){
  if(vTan.w<-.5) return 1.;
  float a=cover(texture(uCards,vec3(vUV,floor(vTan.w+.5)),-1.).a,vUV,vec2(uCardPx));
  #ifndef PASS_SHADOW
  vec3 g=normalize(cross(dFdx(vWP),dFdy(vWP))); a*=smoothstep(.1,.36,abs(dot(g,normalize(uCam-vWP)))); // cards seen from the edge melt away
  leafGrain(vUV*uLeaves,vec2(vCol.w,fract(vCol.w*7.3))); float cut=mix(.34,.66,smoothstep(.45,1.02,2.*length(vUV-.5))); a*=mix(1.,smoothstep(cut-.13,cut+.13,gGrain.g),mix(.25,1.,gFar)); // gaps between the leaves, more of them towards the rim of the card
  #endif
  return a; }`;

/** cards: { color, normal, size }. pre pass normals look at the viewer, otherwise screen space AO turns half of the leaves black. */
export function leafMaterial(name, sp, cards) {
  return bothSides(createMaterial({
    name, scatter: true, laneClear: 3.8, attrs: ['uv', 'color', 'tangent'],
    uniforms: { uCards: { value: cards.color }, uCardsN: { value: cards.normal }, uCardPx: { value: cards.size }, uLeaves: { value: cards.across }, uGrain: { value: grainTile() }, uBend: { value: bend(sp) }, uTintLo: v3(sp.tintLo), uTintHi: v3(sp.tintHi), uAutumn: v3(sp.autumn || [0, 0, 0]), uGlow: v3(sp.trans), uGloss: { value: new THREE.Vector2(sp.gloss, sp.shine) }, uWood: v3(sp.farWood) },
    uniformsGLSL: 'uniform sampler2DArray uCards,uCardsN; uniform sampler2D uGrain; uniform float uCardPx,uLeaves,uBend; uniform vec2 uGloss; uniform vec3 uTintLo,uTintHi,uAutumn,uGlow,uWood;',
    vertex: /* glsl */`${SWAY}
    void vertexObject(inout Vertex v){
      #ifdef PASS_PRE
      vec3 see=normalize(uCam-(iA.xyz+turn(v.pos)*iA.w)); if(v.tan.w>-.5) v.nrm=turnBack(normalize(turn(v.nrm)*.45+see));
      #endif
    }
    vec3 vertexWorld(vec3 wp,Vertex v,float t){ float loose=v.tan.w<-.5?0.:v.uv.y; return wp+sway(wp,v.pos,v.scale,v.seed,v.col.z,t)+windOffset(wp,0.,loose*.022,v.col.w,t); }`,
    alpha: CARD_ALPHA,
    surface: LEAF_SHADE + LEAF_TINT + /* glsl */`
    void surface(inout Surface s){
      if(vTan.w<-.5){ s.albedo=uWood*mix(.75,1.25,vnoise(vWP.xz*3.+vWP.y)); s.normal=normalize(vN); s.ao=vCol.g; s.roughness=.9; return; }
      vec3 q=vec3(vUV,floor(vTan.w+.5)); vec4 c=texture(uCards,q,-1.),m=texture(uCardsN,q,-1.); vec3 T=normalize(vTan.xyz),V=normalize(uCam-vWP),G=normalize(cross(dFdx(vWP),dFdy(vWP)));
      bool front=gl_FrontFacing; if(!front) G=-G; vec2 t=m.xy*2.-1.; vec3 leaf=normalize(T*t.x+cross(G,T)*t.y+G*sqrt(max(1.-dot(t,t),.04))),pad=normalize(vN);
      vec3 n=normalize(leaf*.85+pad*.4); float nv=dot(n,V); if(nv<.3) n=normalize(n+V*(.3-nv)); // no mirror like rims on leaves that are seen flat
      float a=leafShade(m.a),k=mix(.4,1.,gFar),deep=smoothstep(.25,.8,gGrain.g); s.normal=normalize(n+(T*(gGrain.r-.5)+cross(G,T)*(gGrain.b-.5))*1.4*k); s.ao=vCol.g*a*mix(1.,mix(.4,1.12,deep),k); // every leaf has its own value and lets its own share of the sun through, the ones deeper in the pile are dark
      s.albedo=leafTint(c.rgb,vCol.r+(gGrain.b-.5)*.5*k,vSeed)*mix(1.,mix(.55,1.45,gGrain.r),k); s.trans=s.albedo*leafGlow(uGlow,vSeed)*mix(.4,1.,m.a)*mix(1.,mix(.25,1.6,gGrain.b)*mix(.3,1.15,deep),k);
      s.roughness=front?uGloss.x*mix(.88,1.16,saturate(luma(c.rgb)*9.)):.74; s.f0=front?uGloss.y:.018; // young leaves are duller
      float wet=uWet*(front?1.:.45); s.albedo*=mix(1.,.74,wet); s.roughness=mix(s.roughness,.24,wet*.85); s.f0=mix(s.f0,.055,wet); }`,
  }));
}
/** Baked shade between the leaves of one card. */
export const LEAF_SHADE = 'float leafShade(float a){ return min(1.,.1+1.08*a); }';
/** Colour differences per tree, per pad and cluster, shared by cards and impostors. */
export const LEAF_TINT = /* glsl */`${FALL_CROWN}
vec3 leafTint(vec3 c,float tint,float seed){
  float a=fract(seed*7.31); vec3 k=mix(uTintLo,uTintHi,saturate(tint*.75+a*.5-.12)); c*=k*mix(.8,1.2,fract(seed*3.77)); if(inFullColour(seed)) return fallCrown(c,tint,seed);
  float turning=smoothstep(.89,1.03,fract(seed*5.13))*smoothstep(.1,.9,tint+.2)*step(.001,uAutumn.x); vec3 gold=vec3(1.45,.98,.55); return mix(c*mix(vec3(1.),gold,saturate(turning*2.)),uAutumn*(luma(c)*9.),saturate(turning*2.-1.)*.9); }`;

/** One upright quad per tree, two neighbouring views blended over a short range (longer and thin stems show twice at half strength), shifted by the baked depth so that they line up. */
export function impostorMaterial(name, sp, book, page) {
  return createMaterial({
    name, scatter: true, attrs: ['uv', 'color'], shadow: false, probe: false, varyings: 'flat vec4 vView; flat vec3 vRight; flat vec3 vFront;',
    uniforms: { uBook: { value: book.color }, uBookN: { value: book.normal }, uPage: { value: new THREE.Vector4(page.first, page.views, page.width, page.height) }, uDepth: { value: page.depth }, uBase: { value: page.base }, uBend: { value: bend(sp) }, uBookPx: { value: new THREE.Vector2(book.width, book.height) }, uGrain: { value: grainTile() },
      uTintLo: v3(sp.tintLo), uTintHi: v3(sp.tintHi), uAutumn: v3(sp.autumn || [0, 0, 0]), uGlow: v3(sp.trans), uGloss: { value: sp.gloss } },
    uniformsGLSL: 'uniform sampler2DArray uBook,uBookN; uniform sampler2D uGrain; uniform vec4 uPage; uniform vec2 uBookPx; uniform float uDepth,uBase,uBend,uGloss; uniform vec3 uTintLo,uTintHi,uAutumn,uGlow;',
    vertex: /* glsl */`${SWAY}
    void vertexObject(inout Vertex v){
      vec3 d=turnBack(uCam-iA.xyz); d.y=0.; d=normalize(d); float a=atan(d.x,d.z)/6.2831853*uPage.y; float i=floor(a),w=a-i;
      vec3 r=vec3(d.z,0.,-d.x); v.pos=r*(v.uv.x-.5)*uPage.z+vec3(0.,uBase+v.uv.y*uPage.w,0.); v.nrm=d;
      vView=vec4(uPage.x+mod(i,uPage.y),uPage.x+mod(i+1.,uPage.y),smoothstep(.3,.7,w),w*6.2831853/uPage.y); vRight=turn(r); vFront=turn(d); }
    vec3 vertexWorld(vec3 wp,Vertex v,float t){ return wp+sway(wp,v.pos,v.scale,v.seed,0.,t); }`,
    alpha: COVER + LEAF_TINT + GRAIN + /* glsl */`
    vec2 shiftView(float layer,float ang){ vec3 q=vec3(vUV,layer); float z=clamp(textureLod(uBookN,q,3.5).b-.5,-.4,.4)*uDepth*smoothstep(.0,.5,textureLod(uBook,q,3.5).a); // coarse depth: whole pads move together, single pixels would tear
      float x=(vUV.x-.5)*uPage.z; return vec2(clamp((x+z*sin(ang))/cos(ang)/uPage.z+.5,0.,1.),vUV.y); }
    void views(out vec3 a,out vec3 b){ a=vec3(shiftView(vView.x,vView.w),vView.x); b=vec3(shiftView(vView.y,vView.w-6.2831853/uPage.y),vView.y); }
    float alphaAt(){ vec3 a,b; views(a,b); vec4 c=mix(texture(uBook,a,-.5),texture(uBook,b,-.5),vView.z); leafGrain(vec2(vUV.x-.5,vUV.y)*uPage.zw*20.,vec2(vSeed,fract(vSeed*7.3))); gFar*=1.-smoothstep(.0,.02,c.r*1.02-c.g); // no holes in the wood
      return smoothstep(.22,.78,c.a)*mix(1.,smoothstep(.1,.36,gGrain.g),gFar); }` /* half covered texels decide sooner, otherwise the dither shows as a hatch */,
    surface: /* glsl */`
    vec3 bookNormal(vec3 q,float ang){ vec2 t=texture(uBookN,q).xy*2.-1.; float c=cos(ang),s=sin(ang); vec3 r=vRight*c-vFront*s,f=vFront*c+vRight*s; return normalize(r*t.x+vec3(0.,1.,0.)*t.y+f*sqrt(max(1.-dot(t,t),.02))); }
    void surface(inout Surface s){ vec3 a,b; views(a,b); vec4 ca=texture(uBook,a),cb=texture(uBook,b); float w=mix(ca.a,cb.a,vView.z)>.001?saturate(vView.z*cb.a/mix(ca.a,cb.a,vView.z)):vView.z; vec3 c=mix(ca.rgb,cb.rgb,w);
      s.normal=normalize(mix(bookNormal(a,-vView.w),bookNormal(b,6.2831853/uPage.y-vView.w),w)); s.ao=mix(texture(uBookN,a).a,texture(uBookN,b).a,w);
      float wood=smoothstep(.0,.02,c.r*1.02-c.g); float deep=smoothstep(.15,.8,gGrain.g); s.ao*=mix(1.,mix(.6,1.12,deep),gFar); s.albedo=mix(leafTint(c/mix(uTintLo,uTintHi,.505),.5+(gGrain.b-.5)*.5*gFar,vSeed)*mix(1.,mix(.66,1.34,gGrain.r),gFar),c,wood); // the book already holds the tint of a neutral tree
      s.albedo*=mix(1.,.78,uWet); s.trans=s.albedo*leafGlow(uGlow,vSeed)*(1.-wood)*.8*mix(1.,mix(.45,1.4,gGrain.b)*mix(.5,1.1,deep),gFar); s.roughness=mix(uGloss+.12-.25*uWet,.9,wood); }`,
  });
}
