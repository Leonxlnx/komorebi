// Materials for props (UV mapped parts, per instance parameters) and for natural stones (projected in world space).
import * as THREE from 'three';
import { createMaterial } from '../../core/material.js';
import { L, LAYERS, PART, SIZE } from './layers.js';

const f = n => n.toFixed(3);
// per layer: roughness, normal strength, relief that moss has to fill, sheen
const LOOK = { [L.board]: [0.74, 1.0, 0.5, 0], [L.pole]: [0.8, 1.1, 0.6, 0], [L.end]: [0.88, 1.0, 0.5, 0], [L.bark]: [0.93, 1.15, 0.9, 0], [L.granite]: [0.86, 1.2, 0.7, 0], [L.rock]: [0.84, 1.2, 0.8, 0], [L.moss]: [0.95, 0.9, 0, 0.5], [L.lacquer]: [0.46, 1.0, 0.3, 0], [L.straw]: [0.86, 0.8, 0.7, 0.1], [L.shingle]: [0.85, 1.0, 0.8, 0], [L.metal]: [0.5, 1.0, 0.2, 0], [L.cloth]: [0.92, 0.6, 0, 0.4] };
const TABLE = `const vec4 LOOK[${LAYERS}]=vec4[${LAYERS}](${Array.from({ length: LAYERS }, (_, i) => `vec4(${LOOK[i].map(f)})`).join(',')});`;

/** GLSL shared by both materials: tangent space, moss, soil at the foot, streaks. */
const COMMON = /* glsl */`
uniform sampler2DArray tCol,tNrm;
${TABLE}
vec3 bump(vec2 rg,vec3 N,vec3 T,float w,float k){ vec2 t=(rg*2.-1.)*k; vec3 X=normalize(T-N*dot(N,T)); return normalize(N*sqrt(max(1.-dot(t,t),.06))+X*t.x+cross(N,X)*w*t.y); }
vec2 wallUV(vec3 N){ float a=abs(N.x)>abs(N.z)?vWP.z:vWP.x; return N.y*N.y>.45?vWP.xz:vec2(a,vWP.y); }
// Water marks run down walls. Two projections, because a coordinate that follows the normal would draw contour lines.
float streak(vec3 G,float f,float g){ float w=smoothstep(.3,.7,G.x*G.x/(G.x*G.x+G.z*G.z+1e-4)); return mix(vnoise(vec2(vWP.x*f,vWP.y*g)),vnoise(vec2(vWP.z*f+9.,vWP.y*g)),w); }
// Moss is dull: mostly olive, brown and dark in patches.
vec3 mossTone(vec3 c){ c*=mix(vec3(.60,.62,.62),vec3(1.05,.98,.80),fbm(vWP.xz*.9+17.)); return mix(c,luma(c)*vec3(1.12,1.0,.70),.52)*(.36+.40*fbm(vWP.xz*9.+vWP.y*7.)); }
// Moss grows from hollows and top faces, keeps a ragged edge and swallows the relief below it.
void addMoss(inout Surface s,vec3 G,float amount,float h,float cavity){
  float up=smoothstep(-.15,.85,G.y), n=fbm(vWP.xz*2.3+vWP.y*1.7), n2=vnoise3(vWP*23.), n3=fbm(vWP.xz*9.+vWP.y*7.);
  float m=amount*(.14+1.15*up)+(1.-cavity)*.30*step(.01,amount)-.70+n*.55+(n3-.5)*.50+(n2-.5)*.24+(1.-h)*.22; m=smoothstep(.10,.34,m)*step(.004,amount);
  vec2 uv=wallUV(G)/${f(SIZE[L.moss])}; vec4 c=texture(tCol,vec3(uv,${f(L.moss)})), q=texture(tNrm,vec3(uv,${f(L.moss)}));
  vec3 col=mossTone(c.rgb);
  s.albedo=mix(s.albedo*mix(1.,.62,smoothstep(.0,.4,m)*(1.-m)),col,m); vec3 T=abs(G.y)>.67?vec3(1.,0.,0.):vec3(abs(G.x)>abs(G.z)?0.:1.,0.,abs(G.x)>abs(G.z)?1.:0.);
  s.normal=normalize(mix(s.normal,bump(q.rg,G,T,1.,.9),m)); s.roughness=mix(s.roughness,.95,m); s.ao*=mix(1.,.45+.55*q.a,m); s.sheen=mix(s.sheen,.5,m);
}
// Splashed soil, a damp dark line and algae close to the ground.
void addGround(inout Surface s,vec3 G,float reach,float green){
  float n=fbm(vWP.xz*5.+vWP.y*3.), k=smoothstep(reach,-.01,vRelH+(n-.5)*reach*1.3); vec3 soil=mix(vec3(.060,.043,.030),vec3(.105,.070,.042),n);
  float a=smoothstep(reach*5.,0.,vRelH+(n-.5)*.5*reach*5.)*green; s.albedo=mix(s.albedo,s.albedo*vec3(.66,.72,.48),a*.55);
  s.albedo=mix(s.albedo,soil*(.55+.9*fbm(vWP.xz*31.+vWP.y*27.)),k*(.55+.35*saturate(G.y))); s.roughness=mix(s.roughness,.95,k); s.ao*=mix(1.,.72,k);
}`;

const PARAMS = /* glsl */`in vec4 aMat; in vec4 aTxt; uniform sampler2D tParam; uniform vec4 uBase; float groundHeight(vec2 p);`;
const VERTEX = /* glsl */`
void stretchAlong(inout float x,float base,float want,float keep){ float c=base*.5-keep, w=want*.5-keep, a=abs(x); x=sign(x)*(a<c?a*w/c:a+w-c); }
void vertexObject(inout Vertex v){
  vMat=aMat; vTxt=aTxt; vPar=vec4(0.); vRow=vec4(-1.); int part=int(aMat.w+.5);
  #ifdef PER_INSTANCE
  int id=int(v.seed*4096.)*3; vec4 a=texelFetch(tParam,ivec2(id%96,id/96),0); vPar=texelFetch(tParam,ivec2(id%96+1,id/96),0); vRow=texelFetch(tParam,ivec2(id%96+2,id/96),0);
  if(uBase.x>0.) stretchAlong(v.pos.x,uBase.x,a.x,.42);
  if(uBase.y>0.){ float y=v.pos.y; v.pos.y=y<.7?y:y<uBase.y*.7?.7+(y-.7)*(a.y-uBase.y*.3-.7)/(uBase.y*.7-.7):y+a.y-uBase.y; }
  if(uBase.z>0.){ v.pos.z*=a.z/uBase.z; v.pos.y+=v.pos.z*a.w; }
  int off=int(vPar.w+.5); bool hide=part>=${PART.endpost}&&part<=${PART.notch}&&((off>>(part==${PART.ropeCloth}?${PART.rope - PART.endpost}:part-${PART.endpost}))&1)==0; if(hide) v.pos=vec3(0.,-3.,0.);
  #endif
}
vec3 vertexWorld(vec3 wp,Vertex v,float t){
  int part=int(aMat.w+.5);
  if(part==${PART.cloth}||part==${PART.ropeCloth}) wp+=windOffset(wp,.05*aMat.y/255.,.014*aMat.y/255.,v.seed+aTxt.x,t);
  #ifdef CONFORM
  float k=CONFORM; wp.y+=(groundHeight(wp.xz)-v.origin.y)*k;
  #endif
  return wp;
}`;

const SURFACE = COMMON + /* glsl */`
uniform sampler2D tText; uniform float uNight; uniform vec2 uFire;
void surface(inout Surface s){
  int layer=int(vMat.x+.5), part=int(vMat.w+.5); vec4 look=LOOK[layer]; vec3 G=s.normal, uvw=vec3(vUV,float(layer)); float dist=distance(uCam,vWP), wear=vMat.y/255., moss=vMat.z/255., age=vTxt.w, ao=min(vCol.a*2.,1.);
  vec4 c=texture(tCol,uvw), n=texture(tNrm,uvw); vec2 rg=n.rg; rg+=(texture(tNrm,vec3(vUV*4.7+.37,float(layer))).rg-.5)*.45*smoothstep(7.,2.,dist);
  s.albedo=c.rgb; s.roughness=look.x; s.sheen=look.w; s.ao=n.a*ao; s.normal=bump(rg,G,vTan.xyz,vTan.w,look.y);
  bool wood=layer<=${L.end}, stone=layer==${L.granite}||layer==${L.rock}; float big=fbm(vWP.xz*1.3+vWP.y*.9+vSeed*37.);
  if(wood){ // sun and rain bleach the raised grain to silver, sheltered faces stay honey coloured
    float open=saturate(age*(.55+.9*saturate(G.y*.8+.25)+(big-.5)*.9)*(.45+.75*ao)); float l=luma(s.albedo);
    s.albedo=mix(s.albedo,vec3(l)*vec3(1.07,1.06,.95)*1.12,open*.88); s.albedo*=mix(1.,.72+.5*n.b,open); s.roughness=mix(s.roughness,.9,open); s.albedo=mix(s.albedo,s.albedo*1.28,wear*.35*(1.-open*.5));
  }
  if(layer==${L.cloth}&&age>0.){ s.albedo=mix(s.albedo,vec3(.50)*(.84+.26*big+.10*c.g),age); s.normal=normalize(mix(s.normal,G,age*.8)); s.ao=mix(s.ao,ao,age); s.sheen=0.; } // plaster and paper: hardly any weave
  if(layer==${L.lacquer}){ float paint=smoothstep(.5,.62,n.b); s.roughness=mix(.84,.42+.25*big,paint); float bare=smoothstep(.55,.95,wear*.75+big*.55)*paint; s.albedo=mix(s.albedo,vec3(.105,.066,.042)*(.6+.8*n.b),bare*.8); s.albedo=mix(s.albedo,vec3(luma(s.albedo))*vec3(1.5,.92,.72),age*.45); s.roughness=mix(s.roughness,.85,bare); }
  if(layer==${L.metal}){ s.metallic=0.; s.roughness=mix(.86,.48,smoothstep(.45,.58,n.b)); }
  if(part==${PART.metal}){ s.metallic=.85; s.albedo=mix(vec3(.16,.13,.10),vec3(.075,.105,.085),smoothstep(.35,.7,big)); s.roughness=.42+.3*big; }
  if(stone) s.albedo=mix(s.albedo,s.albedo*1.18,wear*.5);
  if(layer==${L.moss}) s.albedo=mossTone(s.albedo)*1.12;
  s.albedo*=vCol.rgb*2.; s.albedo*=mix(vec3(1.),vec3(.88,.90,.94)+vec3(.26,.20,.12)*vSeed,.6);
  if(layer!=${L.moss}&&layer!=${L.cloth}){ // rain streaks on upright faces, dirt in the corners
    float side=1.-smoothstep(.35,.75,abs(G.y)); float st=streak(G,21.,1.1)*.6+streak(G,67.,2.3)*.4; float upright=wood?smoothstep(.5,.9,abs(cross(G,vTan.xyz).y)):1.; s.albedo*=1.-side*upright*smoothstep(.52,.80,st)*(wood?.26:stone?.20:.12); s.albedo*=mix(vec3(.52,.48,.42),vec3(1.),smoothstep(.12,.62,ao));
  }
  if(vRow.x>=0.&&part==${PART.text}||part>=${PART.arm1}&&part<=${PART.arm3}&&vTxt.x+vTxt.y>0.){ // carved and inked lettering
    float slot=floor(vTxt.z*8.+.5), row=slot<1.?vRow.x:slot<2.?vRow.y:slot<3.?vRow.z:vRow.w; if(row>=0.){ vec2 t=vTxt.xy; vec4 R=row>999.?vec4(0.,2./3.,1.,1./3.):vec4(mod(row,2.)*.5,floor(row*.5)/24.,.5,1./24.); vec2 g=R.xy+t*R.zw; vec2 ink=texture(tText,g).rg; float keep=smoothstep(.12,.45,n.b+(big-.5)*.5+.12); float k=ink.r*keep*.86, r=ink.g*keep*.8; s.albedo=mix(s.albedo,vec3(.020,.017,.015),k); s.albedo=mix(s.albedo,vec3(.26,.045,.025),r); s.roughness=mix(s.roughness,.6,k); s.ao*=1.-.25*k; }
  }
  if(layer!=${L.moss}&&moss>0.) addMoss(s,G,moss,n.b*look.z+1.-look.z,ao);
  #ifdef GROUND_REACH
  addGround(s,G,GROUND_REACH,stone?1.:.45);
  #endif
  float lit=vPar.x*(.82+.18*sin(uFire.x*7.+vSeed*50.)*sin(uFire.x*3.1+vSeed*90.)); vec3 warm=vec3(1.,.47,.15);
  if(part==${PART.fire}){ vec2 q=vTxt.xy; float core=exp(-dot(q-vec2(.5,.36),q-vec2(.5,.36))*7.); s.albedo=mix(s.albedo,vec3(.55,.42,.27),.6); s.trans=vec3(.30,.20,.11); s.emissive=warm*lit*uFire.y*(.55+3.2*core); }
  if(part==${PART.inner}) s.emissive=s.albedo*warm*lit*uFire.y*2.6*ao;
  if(part==${PART.window}){ // paper; the lattice is also drawn here, so that thin bars do not break up far away
    vec2 q=vTxt.xy-vec2(.5,.45), cells=vec2(mod(vMat.y+.5,16.),(vMat.y+.5)/16.); cells=floor(cells); vec2 at=((vTxt.xy-.5)*1.6+.5)*cells, w=fwidth(at)+1e-5, d=abs(fract(at+.5)-.5), bar=clamp((.026-d)/w+.5,vec2(0.),vec2(1.))*step(.5,cells); float open=(1.-bar.x)*(1.-bar.y), paper=.22+.78*saturate(luma(s.albedo)*1.8); // a dark doorway only glimmers
    if(cells.x<.5) paper*=mix(.38,1.05,abs(dot(G,normalize(uCam-vWP)))); s.albedo=mix(vec3(.05,.036,.026),s.albedo,open); s.trans=vec3(.24,.20,.14)*open; s.roughness=.85; s.emissive=open*paper*vec3(1.,.50,.19)*uNight*uFire.y*.21*(.35+.9*exp(-dot(q,q)*3.))*(.86+.28*big); }
  if(part==${PART.cloth}||part==${PART.ropeCloth}) s.trans=s.albedo*.45;
}`;

export class PropMaterials {
  constructor(tex) {
    this.uniforms = { tCol: { value: tex.color }, tNrm: { value: tex.normal }, tText: { value: null }, tParam: { value: null }, uNight: { value: 0 }, uFire: { value: new THREE.Vector2(0, 1) } };
  }
  /** Prop surface. base: nominal size [w, h, length] that instances stretch; reach: height of soil splashes; conform: 0..1 follows the ground. */
  prop({ name, base = null, perInstance = false, reach = 0.09, conform = 0, side } = {}) {
    const defines = { POROUS: 1, ...(perInstance ? { PER_INSTANCE: 1 } : {}), ...(reach ? { GROUND_REACH: f(reach) } : {}), ...(conform ? { CONFORM: f(conform) } : {}) };
    return createMaterial({ name: `prop:${name}`, scatter: true, attrs: ['uv', 'color', 'tangent'], defines, side, uniforms: { ...this.uniforms, uBase: { value: new THREE.Vector4(...(base || [0, 0, 0]), 0) } }, vertexDecl: PARAMS, varyings: 'vec4 vMat; vec4 vTxt; flat vec4 vPar; flat vec4 vRow;', vertex: VERTEX, surface: SURFACE });
  }
  /** Natural stone: two projections picked by the normal, so every instance shows other parts of the texture. color: tint, occlusion. */
  stone({ name, conform = 0, scale = 1 } = {}) {
    return createMaterial({ name: `stone:${name}`, scatter: true, attrs: ['uv', 'color'], defines: { POROUS: 1, RECEIVE_CAR_AO: 1, ...(conform ? { CONFORM: f(conform) } : {}) }, uniforms: this.uniforms, uniformsGLSL: '', vertexDecl: 'float groundHeight(vec2 p);',
      vertex: conform ? 'vec3 vertexWorld(vec3 wp,Vertex v,float t){ wp.y+=(groundHeight(wp.xz)-v.origin.y)*CONFORM; return wp; }' : '',
      surface: COMMON + /* glsl */`
      void side3(vec3 p,vec3 G,float k,float layer,out vec4 c,out vec4 n,out vec3 N){ // the two strongest axes, blended
        vec3 a=abs(G); vec2 u0,u1; vec3 T0,B0,T1,B1; float w0,w1; float o=vSeed*7.;
        if(a.x<a.y&&a.x<a.z){ u0=p.xz+o; T0=vec3(1.,0.,0.); B0=vec3(0.,0.,1.); w0=a.y; u1=p.xy+o; T1=vec3(1.,0.,0.); B1=vec3(0.,1.,0.); w1=a.z; }
        else if(a.y<a.z){ u0=p.zy+o; T0=vec3(0.,0.,1.); B0=vec3(0.,1.,0.); w0=a.x; u1=p.xy+o; T1=vec3(1.,0.,0.); B1=vec3(0.,1.,0.); w1=a.z; }
        else { u0=p.zy+o; T0=vec3(0.,0.,1.); B0=vec3(0.,1.,0.); w0=a.x; u1=p.xz+o; T1=vec3(1.,0.,0.); B1=vec3(0.,0.,1.); w1=a.y; }
        w0=pow(w0,6.); w1=pow(w1,6.); w0/=w0+w1; w1=1.-w0; vec3 px=dFdx(p),py=dFdy(p); vec2 x0=vec2(dot(px,T0),dot(px,B0))*k,y0=vec2(dot(py,T0),dot(py,B0))*k,x1=vec2(dot(px,T1),dot(px,B1))*k,y1=vec2(dot(py,T1),dot(py,B1))*k; vec3 q0=vec3(u0*k,layer),q1=vec3(u1*k,layer);
        c=textureGrad(tCol,q0,x0,y0)*w0+textureGrad(tCol,q1,x1,y1)*w1; vec4 n0=textureGrad(tNrm,q0,x0,y0),n1=textureGrad(tNrm,q1,x1,y1); n=n0*w0+n1*w1; vec2 t0=(n0.rg*2.-1.)*w0,t1=(n1.rg*2.-1.)*w1; N=T0*t0.x+B0*t0.y+T1*t1.x+B1*t1.y; }
      void surface(inout Surface s){ vec3 G=s.normal; vec4 c,n,c2,n2; vec3 d,d2; float ao=min(vCol.a*2.,1.), edge=vUV.x, dist=distance(uCam,vWP); side3(vWP,G,${f(1 / (SIZE[L.rock] * 0.9 * scale))},${f(L.rock)},c,n,d); side3(vWP,G,${f(4.1 / SIZE[L.rock])},${f(L.rock)},c2,n2,d2);
        float big=fbm(vWP.xz*.8+vWP.y+vSeed*31.); s.albedo=c.rgb*mix(1.,.55+luma(c2.rgb)*3.1,.55); s.albedo*=mix(vec3(.62,.66,.70),vec3(1.10,1.02,.90),saturate(vSeed*.8+big*.5-.15)); s.normal=normalize(G+d*1.25+d2*.55*smoothstep(12.,3.,dist)); s.roughness=.86-.14*n2.b; s.ao=ao*n.a;
        s.albedo*=mix(vec3(.50,.46,.40),vec3(1.),smoothstep(.15,.7,ao)); s.albedo=mix(s.albedo,s.albedo*1.35,edge*.6*n.b);
        float wall=1.-smoothstep(.3,.7,abs(G.y)); s.albedo*=1.-wall*smoothstep(.5,.8,streak(G,17.,1.6))*.32;
        addMoss(s,G,vCol.r*2.*(.55+.75*vSeed),n.b,ao); addGround(s,G,.07,.8); }` });
  }
}
