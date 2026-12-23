// Surfaces of the conifers: bark (near and far), foliage cards, bamboo culms. Light and wetness come from the engine.
import { createMaterial } from '../../../core/material.js';
import { BAKE_GLSL } from '../../../core/bake.js';
import { TINT_GLSL } from './sprays.js';
import { RELIEF } from './bark.js';

/** Needles are less saturated than broad leaves; light that already passed the canopy adds enough green. */
export const LEAF_SAT = '.72';

// The whole tree leans with the gusts (weight grows with the height), branches and leaf tips add their own motion (vertex colour g).
// Everything depends only on position, so cards never detach from their branch. Trunk feet, roots and litter follow the ground (see mesh.js, tangent.w).
export const SWAY_GLSL = /* glsl */`
float groundHeight(vec2 p);
float hug(Vertex v){ return saturate((1.-abs(v.tan.w))*2.); }
void vertexObject(inout Vertex v){ // what lies on the ground is its own stem: the rule that lifts twigs off the lanes must not touch it
  if(hug(v)>.01){ float c=cos(iB.x), s=sin(iB.x); vec2 q=v.pos.xz*iA.w; v.origin.xz+=vec2(c*q.x+s*q.y,c*q.y-s*q.x); } }
vec3 vertexWorld(vec3 wp,Vertex v,float t){
  float k=hug(v); if(k>.01) wp.y+=k*(groundHeight(wp.xz)-v.origin.y);
  float h=max(wp.y-v.origin.y,0.); vec3 o=windOffset(v.origin,min(h*h*.00055,.5),0.,v.seed,t);
  return wp+o+windOffset(wp,v.col.g*.16,v.col.g*FLUTTER,v.seed,t);
}`;

/** Final tone of the bark, shared with the photographs of the distant trees. h: height in the relief 0..1 */
export const BARK_TONE_GLSL = /* glsl */`
vec3 barkTone(vec3 c,float h){ c*=mix(.42,1.08,smoothstep(.06,.40,h)); c*=mix(1.,.068/max(luma(c),.068),.55); return mix(luma(c)*vec3(1.12,1.,.86),c,.85); }`;

/**
 * near = true adds depth inside the furrows and single fibres. Both fade out before the first LOD ends, from there on the two variants are the same surface.
 * Vertex colour: r occlusion, g flex, b moss bias, a dead wood. The sign of tangent.w picks the bark kind.
 */
export function barkMaterial({ bark, epi, near }) {
  return createMaterial({
    name: near ? 'conifer-bark' : 'conifer-bark-far', scatter: true, laneClear: 3.8, attrs: ['uv', 'color', 'tangent'], side: near ? 'double' : 'front', defines: { POROUS: 1, FLUTTER: '.004', ...(near ? { NEAR: 1 } : {}) },
    uniforms: { uBarkC: { value: bark.color }, uBarkN: { value: bark.normal }, uEpiC: { value: epi.color }, uEpiN: { value: epi.normal } },
    uniformsGLSL: 'uniform highp sampler2DArray uBarkC,uBarkN,uEpiC,uEpiN;',
    vertex: SWAY_GLSL,
    surface: /* glsl */`${BAKE_GLSL}${BARK_TONE_GLSL}
    void surface(inout Surface s){
      vec3 N=normalize(vN), T=normalize(vTan.xyz); if(dot(N,s.normal)<0.) N=-N; float kind=vTan.w>0.?0.:1., eye=distance(uCam,vWP); vec2 uv=vUV+vec2(vSeed*7.3,vSeed*3.1), dx=dFdx(uv), dy=dFdy(uv);
      #ifdef NEAR
      float depth=smoothstep(12.,6.,eye)*(1.-vCol.a);
      if(depth>0.){ // furrows with real depth: walk into the height map until the ray meets the bark
        vec3 V=normalize(uCam-vWP); vec2 run=-vec2(dot(V,T),dot(V,cross(N,T))*.5)/max(dot(V,N),.3)*${RELIEF.toFixed(3)}*depth; float d=0., prev=0., hp=1., off=ditherNoise();
        for(int i=0;i<10;i++){ d=(float(i)+off)/10.; float h=textureGrad(uBarkN,vec3(uv+run*d,kind),dx,dy).b; if(h>1.-d){ float a=h-(1.-d), b=(1.-prev)-hp; d=mix(d,prev,saturate(a/max(a+b,1e-3))); break; } prev=d; hp=h; }
        uv+=run*d;
      }
      #endif
      // two samples with a ragged border hide the repetition of the tile
      vec4 c=textureGrad(uBarkC,vec3(uv,kind),dx,dy), n=textureGrad(uBarkN,vec3(uv,kind),dx,dy);
      vec2 u2=uv+vec2(.37,.531); vec4 c2=textureGrad(uBarkC,vec3(u2,kind),dx,dy), n2=textureGrad(uBarkN,vec3(u2,kind),dx,dy);
      float pick=smoothstep(-.06,.06,(vnoise3(vWP*vec3(3.2,1.1,3.2)+vSeed*9.)-.5)*.7+(n2.b-n.b)*.35); c=mix(c,c2,pick); n=mix(n,n2,pick);
      #ifdef NEAR
      c.rgb*=mix(1.,.62+.72*vnoise(vUV*vec2(620.,17.)),.75*smoothstep(7.,2.5,eye));                              // single fibres, only visible from close by
      #endif
      float streak=vnoise3(vWP*vec3(6.5,.42,6.5)+vSeed*31.), broad=vnoise3(vWP*vec3(1.3,.5,1.3)+vSeed*13.), h=max(vRelH,0.);
      vec3 a=barkTone(c.rgb,n.b)*mix(.58,1.18,streak)*mix(.80,1.12,vSeed); a=mix(a,luma(a)*vec3(1.09,1.,.88),saturate(.25+.75*broad)*.5);
      a*=mix(.6,1.,smoothstep(-.05,1.1,h)); a=mix(vec3(.026,.018,.012),a,smoothstep(-.01,.05+.08*broad,h));     // damp foot, soil where it meets the ground
      a=mix(a,luma(a)*vec3(1.10,1.02,.94)*.62,vCol.a*.85);                                      // dead branches are dry and grey
      float ao=n.a*vCol.r*mix(.6,1.,smoothstep(.03,.4,n.b)), rough=.86;
      // the damp side: algae film first, then moss in the cracks and on the foot, crusts of lichen on the drier side
      float turn=2.24+(vSeed-.5)*1.3, side=dot(N.xz,vec2(cos(turn),sin(turn)))*.5+.5, patchN=vnoise3(vWP*vec3(2.6,1.5,2.6)+vSeed*5.), fine=vnoise3(vWP*vec3(19.,9.,19.));
      float film=smoothstep(.35,.95,side*.75+patchN*.5+vCol.b*.3)*(.3+.7*exp(-h*.3)); a=mix(a,a*vec3(.72,.82,.55)+vec3(.0015,.003,.0),film*.6);
      float mw=side*.62+patchN*.85+fine*.3+vCol.b*.5+exp(-h*2.1)*.42-n.b*.42-1.12-h*.05, moss=smoothstep(-.02,.2,mw)*(1.-vCol.a);
      float lw=smoothstep(.42,.66,vnoise3(vWP*vec3(1.3,.8,1.3)+vSeed*21.+3.)*.6+.4*(1.-side))*smoothstep(.15,1.2,h)*(1.-.5*smoothstep(4.,9.,h));
      vec2 eu=vUV*vec2(2.,4.); vec4 lc=texture(uEpiC,vec3(eu,1.)), ln=texture(uEpiN,vec3(eu,1.)), mc=texture(uEpiC,vec3(eu,0.)), mn=texture(uEpiN,vec3(eu,0.));
      float lichen=lc.a*lw; a=mix(a,lc.rgb*.42,lichen*.7); n.rg=mix(n.rg,mix(n.rg,ln.rg,.6),lichen);
      moss=smoothstep(.25,.75,moss*1.25-(1.-mn.b)*.45*(1.-moss)); a=mix(a,mix(luma(mc.rgb)*vec3(1.10,1.,.60),mc.rgb,.5)*mix(.45,.85,patchN),moss*.92); n.rg=mix(n.rg,mn.rg,moss*.85); ao=mix(ao,vCol.r*mix(.45,1.,mn.a),moss); s.sheen=moss*.5;
      s.albedo=a; s.roughness=mix(rough,.95,moss); s.f0=.03; s.ao=ao; s.normal=cardNormal(n.rg,N,T,1.5);
    }`,
  });
}

/**
 * Light on needles, shared with the photographs of the distant trees.
 * A bent card may show its back while its normal still faces out of the crown: that is the shaded underside. It turns towards the ground and lets a little light through.
 */
export const NEEDLE_GLSL = /* glsl */`
vec3 facing(vec3 n,vec3 v){ float d=dot(n,v); return d<.16?normalize(n+v*(.16-d)):n; }
void needles(inout Surface s,vec3 a,vec3 n,float ao,float live,float under){
  vec3 v=normalize(uCam-vWP); a=mix(luma(a)*vec3(1.02,1.,.86),a,LEAF_SAT); a*=mix(1.,mix(1.1,2.3,smoothstep(.12,.8,ao)),live)*mix(1.,.72,under);
  s.albedo=a; s.trans=a*vec3(1.25,1.15,.55)*mix(.30,.85,under)*live; s.roughness=mix(.9,.62,live); s.f0=.026; s.ao=mix(ao,1.,.15); s.normal=facing(normalize(mix(n,-n*vec3(.8,1.,.8),under)),v);
}`;

/** Foliage cards. textures: { color, normal } arrays, size: pixels per layer, dead: first layer without green (gets no translucency), deadTint: GLSL colour for those. */
export function foliageMaterial({ name, textures, size, dead, deadTint }) {
  return createMaterial({
    name, scatter: true, laneClear: 3.8, side: 'double', attrs: ['uv', 'color', 'tangent'], defines: { FLUTTER: '.02', LEAF_SAT, MIP_BIAS: '-.7', DEAD_FROM: (dead - 0.5).toFixed(1) },
    uniforms: { uLeafC: { value: textures.color }, uLeafN: { value: textures.normal } }, uniformsGLSL: 'uniform highp sampler2DArray uLeafC,uLeafN;',
    vertex: SWAY_GLSL,
    alpha: /* glsl */`
    float layerAt(){ return floor(vCol.a*255.+.5); }
    float alphaAt(){
      // Needles are thinner than a pixel most of the time. The engine clips between .225 and .775 with a dither, so partial cover is mapped into that band
      // and the rim of a crown stays feathery at any distance. Deep inside, partial cover closes: a branch there has a dozen others behind it.
      vec2 q=vUV*${size.toFixed(1)}, dx=dFdx(q), dy=dFdy(q); float m=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))), far=smoothstep(.4,2.2,m);
      float a=texture(uLeafC,vec3(vUV,layerAt()),MIP_BIAS).a, close=layerAt()>=DEAD_FROM?2.6:mix(2.4,1.3,smoothstep(.2,.8,vCol.r)); a=mix(a,a<.03?0.:.225+.55*smoothstep(.0,1.,min(a*close,1.)),far);
      #ifndef PASS_SHADOW
      vec3 g=normalize(cross(dFdx(vWP),dFdy(vWP))); a*=smoothstep(.02,.2,abs(dot(g,normalize(uCam-vWP)))); // cards seen edge-on fade out
      #endif
      return a;
    }`,
    surface: /* glsl */`${TINT_GLSL}${NEEDLE_GLSL}
    void surface(inout Surface s){
      float l=layerAt(), live=step(l,DEAD_FROM), hand=sign(vTan.w); vec4 c=texture(uLeafC,vec3(vUV,l),MIP_BIAS), n=texture(uLeafN,vec3(vUV,l),MIP_BIAS); vec2 t=(n.rg*2.-1.)*.8;
      vec3 N=normalize(vN), T=normalize(vTan.xyz), B=normalize(cross(N,T))*hand;
      needles(s,mix(c.rgb*${deadTint},leafTint(c.rgb,saturate(.12+vCol.b*.5+vSeed*.35)),live),normalize(N*sqrt(max(1.-dot(t,t),.05))+T*t.x+B*t.y),vCol.r*mix(.35,1.05,n.a),live,gl_FrontFacing?0.:1.);
    }`,
  });
}

/** Colour of a bamboo culm. uv.y counts nodes, age 0 fresh green .. 1 dead and tan, part 0 culm, .5 twig, 1 dry sheath. */
export const CULM_GLSL = /* glsl */`
vec3 culmColor(vec2 uv,float age,float part){
  float p=fract(uv.y), st=vnoise(vec2(uv.x*46.,uv.y*1.7+age*40.)), bl=vnoise(vec2(uv.x*7.,uv.y*2.3+age*70.));
  vec3 a=mix(vec3(.080,.084,.044),vec3(.140,.123,.069),smoothstep(.0,.6,age)); a=mix(a,vec3(.25,.195,.115),smoothstep(.85,1.,age));
  a*=.82+.34*st; a=mix(a,a*vec3(1.35,1.2,.95),smoothstep(.55,.9,bl)*.5);
  a=mix(a,vec3(.23,.25,.20),(smoothstep(.84,.98,p)*(.06+.30*hash11(age*91.7))+smoothstep(.07,.0,p)*.06)*(1.-part)); // waxy bloom below the node, worn off on most culms
  a*=1.-.62*(smoothstep(.012,.0,abs(p-.0))+smoothstep(.014,.0,1.-p))*(1.-part);                                 // dark scar at the node
  a=mix(a,mix(vec3(.13,.088,.055),vec3(.235,.17,.105),st*.7+.3*bl),step(.9,part)); return a;
}`;
export function culmMaterial() {
  return createMaterial({
    name: 'bamboo-culm', scatter: true, side: 'double', attrs: ['uv', 'color', 'tangent'], defines: { POROUS: 1, FLUTTER: '.02' }, vertex: SWAY_GLSL,
    surface: /* glsl */`${CULM_GLSL}
    void surface(inout Surface s){
      vec3 N=normalize(vN); if(dot(N,s.normal)<0.) N=-N; float sheath=step(.9,vCol.a), age=vCol.b; vec3 a=culmColor(vUV,saturate(age+(vSeed-.5)*.12*step(age,.9)),vCol.a);
      float h=max(vRelH,0.), blot=vnoise3(vWP*vec3(23.,9.,23.)+vSeed*11.), broad=vnoise3(vWP*vec3(2.1,.8,2.1)+vSeed*7.);
      a=mix(a,vec3(.040,.040,.026),smoothstep(.55,.8,blot)*.62*(1.-sheath)); a*=mix(.72,1.15,vnoise3(vWP*vec3(4.,.9,4.)+vSeed*19.)); a=mix(a,vec3(.2,.215,.17),smoothstep(.6,.85,vnoise3(vWP*vec3(31.,17.,31.)+5.))*smoothstep(.45,.7,broad)*.55*(1.-sheath));
      a=mix(luma(a)*vec3(1.16,1.,.70),a,.45); a*=1.05*mix(.35,1.,smoothstep(.15,.95,vCol.r)); a=mix(vec3(.046,.033,.021),a,smoothstep(-.02,.03+.09*blot,h));  // soil stain at the foot
      s.albedo=a; s.roughness=mix(mix(.46,.66,max(broad,blot)),.85,sheath); s.f0=.036; s.ao=mix(vCol.r,1.,.5); s.trans=vec3(0.);
      float e=.35*(vnoise(vec2(vUV.x*90.,vUV.y*2.))-.5); s.normal=normalize(N+normalize(vTan.xyz)*e*.22);
    }`,
  });
}
