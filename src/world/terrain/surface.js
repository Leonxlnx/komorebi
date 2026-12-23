// The ground material. Masks decide which layers may appear, the height channels decide who lies on top, texel by texel.
import { BAKE_GLSL } from '../../core/bake.js';
import { createMaterial } from '../../core/material.js';
import { FALL_GLSL } from '../../assets/trees/broadleaf/autumn.js';
import { TRACK_GLSL } from '../fx/tracks.js';
import { WAY } from '../layout/mapleway.js';
import { NODE } from './mesh.js';
import { GROUND, LAYER_DEPTH, TILE } from './tiles.js';

const L = Object.fromEntries(Object.entries(GROUND).map(([k, v]) => [k, `${v}`])), N = LAYER_DEPTH.length;

export const GROUND_UNIFORMS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uGC,uGD,uMaskTex; uniform sampler2D uExtraTex,uMacro,uTrackTex; uniform vec4 uTrackRect,uWorld; uniform vec3 uProbePos; uniform vec2 uRelief;
`;

/** Fallen maple leaves on the Maple Lane, also used by the loose leaves in carpet.js. */
// x = how thick, y = colour. The lane is a line z over x (layout/mapleway.js), the distance to its edge comes from the road mask.
export const MAPLE_WAY = /* glsl */`${FALL_GLSL}
const float WAY_Z[${WAY.z.length}]=float[${WAY.z.length}](${WAY.z.map(v => v.toFixed(1)).join(',')});
vec2 mapleLitter(vec2 P,float edge){
  float g=(${WAY.east.toFixed(1)}-P.x)/${WAY.step.toFixed(1)}; if(g<=0.||g>=${(WAY.z.length - 1).toFixed(1)}||edge>17.) return vec2(0.);
  int i=int(g); float z=mix(WAY_Z[i],WAY_Z[i+1],fract(g)), t=saturate((${WAY.from.toFixed(1)}-P.x)/${(WAY.from - WAY.to).toFixed(1)});
  float h=t<.25?mix(.02,.30,t*4.):t<.5?mix(.30,.58,t*4.-1.):t<.75?mix(.58,.72,t*4.-2.):mix(.72,.95,t*4.-3.);
  return vec2(smoothstep(17.,5.,edge)*smoothstep(27.,20.,abs(P.y-z))*smoothstep(-.02,.05,(${WAY.from.toFixed(1)}-P.x)/${(WAY.from - WAY.to).toFixed(1)})*smoothstep(${(WAY.z.length - 1).toFixed(1)},${(WAY.z.length - 1.8).toFixed(1)},g),h); }
`;

const WEIGHTS = /* glsl */`${TRACK_GLSL}${MAPLE_WAY}
const float DEPTH[${N}]=float[${N}](${LAYER_DEPTH.map(d => d.toFixed(4)).join(',')});
struct Site { float w[${N}]; float core,rut,rim,edge,litter,moss,rock,wet,water,needle,skid,press; vec2 fall; vec4 m1,m2,m3,m4; };
// What the ground is made of at a place. The lookup is bent by noise, so no border follows the mask texels.
Site siteAt(vec2 P){
  Site s; s.m1=texture(uMacro,P*.0113); s.m2=texture(uMacro,vec2(P.x*.8-P.y*.6,P.x*.6+P.y*.8)*.047); s.m3=texture(uMacro,vec2(P.x*.6+P.y*.8,P.y*.6-P.x*.8)*.21); s.m4=texture(uMacro,P*.83+.31);
  vec2 q=P+(s.m3.rg-.5)*1.5+(s.m4.rg-.5)*.42; vec2 uv=(q-uWorld.xy)*uWorld.z;
  vec4 r=texture(uMaskTex,vec3(uv,0.)),g=texture(uMaskTex,vec3(uv,1.)),e=texture(uExtraTex,uv);
  s.core=r.r; s.rim=r.g; s.edge=r.a*32.-8.; float way=s.core*(1.-e.r); s.rut=texture(uMaskTex,vec3((mix(P,q,.22)-uWorld.xy)*uWorld.z,0.)).b*s.core; // wheels run straight, so the tracks are bent less than the borders
  s.litter=g.r; s.moss=g.g; s.rock=g.b; s.wet=g.a; s.water=e.b; s.needle=e.g;
  s.fall=mapleLitter(P,s.edge); if(s.fall.x>0.){ s.litter=mix(s.litter,1.,s.fall.x*mix(.30,.92,smoothstep(-2.3,-.1,s.edge)*(.55+.45*s.m3.g))); s.moss*=1.-.6*s.fall.x; s.needle*=1.-.8*s.fall.x; } // drifts at the edge of the lane, single leaves on it
  // On the lane leaves gather in a torn seam of 20 to 80 cm along the border and in drifts on the strip no wheel touches.
  float torn=.18+.62*smoothstep(.28,.72,s.m3.g*.55+s.m4.r*.45), calm=1.-smoothstep(.06,.42,s.rut);
  s.litter=max(s.litter,way*max(smoothstep(-torn-.12,-torn+.14,s.edge)*.84,smoothstep(-1.9,-2.6,s.edge)*calm*smoothstep(.42,.62,s.m2.b*.45+s.m3.g*.55)*.70));
  vec2 tk=trackAt(P+(s.m4.rg-.5)*.05); s.press=tk.r; s.skid=tk.g*.7;
  float off=1.-s.core, n=smoothstep(.30,.70,s.needle+(s.m1.g-.5)*.9+(s.m2.r-.5)*.7), clump=smoothstep(.25,.75,s.m2.b*.6+s.m3.g*.4+(s.m1.r-.5)*.8);
  float lit=s.litter*(1.-s.press*.40), dry=1.-e.r;
  float cover=smoothstep(.18,.95,lit*(1.-s.rut*.75)+(clump-.5)*.30+(s.m4.r-.5)*.20), on=s.core*cover; // drifts that close over the lane, with a torn border
  s.w[${L.dirt}]=s.core*dry*(1.-s.water)*(1.-.35*cover)+off*e.a*.35*(1.-lit)*smoothstep(3.,.4,s.edge);
  s.w[${L.asphalt}]=s.core*e.r;
  s.w[${L.litter}]=off*lit*(1.-n)*mix(.82,1.25,clump)+on*1.18*(1.-n*.6);
  s.w[${L.oldLitter}]=off*(.30+.42*lit)*mix(1.12,.80,clump)*(1.-n*.35)+on*.72+s.core*dry*(.40+.34*clump*smoothstep(-3.0,-.3,s.edge))*(1.-s.rut*.85);
  s.w[${L.needles}]=off*(.25+.8*lit)*n*mix(1.1,.85,clump)+on*n*.95;
  s.w[${L.humus}]=off*(.34+.62*(1.-lit)+.25*s.press)+s.rim*.12+s.press*.2*off;
  float open=smoothstep(.62,.25,s.litter); float green=smoothstep(.30,.95,s.moss+(s.m3.b-.5)*.55+(s.m2.g-.5)*.5)*(1.-s.press*.8);
  float tuft=smoothstep(.22,.60,s.m4.b*.35+s.m3.g*.65); s.w[${L.grass}]=(off+s.core*.55)*green*mix(.55,1.25,open)*mix(.62,1.06,tuft);
  s.w[${L.moss}]=off*smoothstep(.45,.95,s.moss*.75+s.wet*.35+(s.m2.b-.5)*.6)*smoothstep(.30,.62,s.m4.g*.45+s.m3.r*.55)*mix(1.05,.5,open); // small tufts, not one blot
  s.w[${L.gravel}]=s.rim*(.62+.55*s.m2.g)*(1.-s.press*.2)*(1.-.72*smoothstep(.45,.85,s.litter))+off*e.b*.6+s.core*dry*(1.-s.rut*.9)*(1.-.6*cover)*(.50+.34*smoothstep(.36,.66,s.m2.g*.55+s.m3.r*.45))+way*s.rut*(1.-s.rut)*.55; // grit, thickest where the wheels push it aside
  s.w[${L.stony}]=max(off*smoothstep(.25,.85,s.rock+(s.m3.r-.5)*.6)*1.2,s.water*1.3);
  return s; }
`;

const SURFACE = /* glsl */`
struct Pick { vec2 uv; mat2 rot; float tone; float gap; };
mat2 rot2(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
void hexCell(vec2 v,vec2 p,out vec2 uv,out mat2 r,out float tone){ vec3 h=hash32(v+31.7); r=rot2(h.x*6.28318); uv=r*p+h.yz*7.31; tone=hash12(v+7.3)-.5; }
// Hexagonal cells, each shows the tile turned and shifted. The two closest cells fight for a texel with their heights.
Pick hexPick(vec2 p,vec2 bend,float layer,vec2 gx,vec2 gy){
  vec2 k=mat2(1.,0.,-.57735,1.1547)*((p+bend)*1.18), b=floor(k); vec3 t=vec3(k-b,0.); t.z=1.-t.x-t.y;
  vec2 v[3]; vec3 w; if(t.z>0.){ w=vec3(t.z,t.y,t.x); v[0]=b; v[1]=b+vec2(0,1); v[2]=b+vec2(1,0); } else { w=vec3(-t.z,1.-t.y,1.-t.x); v[0]=b+1.; v[1]=b+vec2(1,0); v[2]=b+vec2(0,1); }
  int i=w.x>w.y?(w.x>w.z?0:2):(w.y>w.z?1:2); int j=i==0?(w.y>w.z?1:2):i==1?(w.x>w.z?0:2):(w.x>w.y?0:1); float gap=w[i]-w[j];
  Pick a,c; hexCell(v[i],p,a.uv,a.rot,a.tone); hexCell(v[j],p,c.uv,c.rot,c.tone); a.gap=c.gap=gap;
  if(gap<.16){ float lo=max(0.,.5*log2(max(dot(gx,gx),dot(gy,gy))*sq(float(textureSize(uGC,0).x)))-1.), ha=textureLod(uGC,vec3(a.uv,layer),lo).a, hc=textureLod(uGC,vec3(c.uv,layer),lo).a; if(hc-ha>gap*5.) a=c; }
  return a; }
// The tile is laid on from above or, on steep banks, from the side. Where two directions are equally good, the higher texel wins, so stones stay whole.
Pick project(vec3 N,vec2 bend,float layer,float jit,inout vec3 Tu,inout vec3 Tv,out vec2 gx,out vec2 gy){
  vec3 px=dFdx(vWP)/${(TILE / 0.7).toFixed(4)}, py=dFdy(vWP)/${(TILE / 0.7).toFixed(4)}; float fit[3]; fit[0]=N.y-.07+jit; fit[1]=abs(N.x); fit[2]=abs(N.z); int i=0,j=1; if(fit[1]>fit[0]){ i=1; j=0; } if(fit[2]>fit[i]){ j=i; i=2; } else if(fit[2]>fit[j]) j=2;
  Pick best; float hb=0., gap=fit[i]-fit[j];
  for(int k=0;k<2;k++){ int d=k==0?i:j; vec3 U=d==1?vec3(0.,sign(N.x),0.):vec3(1.,0.,0.), W=d==2?vec3(0.,sign(N.z),0.):vec3(0.,0.,-1.); vec2 a=vec2(dot(px,U),dot(px,W)),b=vec2(dot(py,U),dot(py,W));
    Pick p=hexPick(vec2(dot(vWP,U),dot(vWP,W))/${TILE.toFixed(2)},bend,layer,a,b); if(k==0&&gap>.10){ best=p; Tu=U; Tv=W; gx=a; gy=b; break; }
    float h=textureGrad(uGC,vec3(p.uv,layer),p.rot*a,p.rot*b).a-float(k)*gap*8.; if(k==0||h>hb){ hb=h; best=p; Tu=U; Tv=W; gx=a; gy=b; } }
  return best; }

void top3(float w[${N}],out ivec3 id,out vec3 v,out float rest){ id=ivec3(0); v=vec3(-1.); rest=0.;
  for(int i=0;i<${N};i++){ float x=w[i]; if(x>v.x){ rest=v.z; v.yz=v.xy; id.yz=id.xy; v.x=x; id.x=i; } else if(x>v.y){ rest=v.z; v.z=v.y; id.z=id.y; v.y=x; id.y=i; } else if(x>v.z){ rest=v.z; v.z=x; id.z=i; } else rest=max(rest,x); } v=max(v,0.); rest=max(rest,0.); }

#ifdef PASS_PROBE
void surface(inout Surface s){ // the car only mirrors broad colour
  Site a=siteAt(vWP.xz); ivec3 id; vec3 v; float rest; top3(a.w,id,v,rest); vec2 p=vWP.xz/${TILE.toFixed(2)};
  vec3 c=textureLod(uGC,vec3(p,id.x),5.).rgb*v.x+textureLod(uGC,vec3(p,id.y),5.).rgb*v.y*.6; s.albedo=c/(v.x+v.y*.6)*(.8+.4*a.m1.r)*(1.-.4*saturate(a.core-a.w[${L.asphalt}])); s.roughness=.9; }
#else
// Rings die before they reach the border of their cell.
float ripples(vec2 p,float t){ float h=0.; for(int k=0;k<2;k++){ vec2 q=p*(1.7+float(k)*.9)+float(k)*7.3, i=floor(q); vec2 f=fract(q)-.5; float r=hash12(i+float(k)*19.); float ph=fract(t*(.9+.5*r)+r*7.); vec2 c=(hash22(i+floor(t*(.9+.5*r)+r*7.))-.5)*.5; float d=length(f-c)-ph*.19; h+=sin(d*52.)*exp(-sq(d*15.))*(1.-ph)*.7; } return h; }
void surface(inout Surface s){
  vec2 P=vWP.xz; float dist=distance(vWP,uCam); Site a=siteAt(P); vec3 N=normalize(vN), V=(uCam-vWP)/dist;
  // Steep banks: leaves slide off, soil and stones show, and the tile is laid on from the side so it does not stretch.
  float steep=smoothstep(.90,.70,N.y+(a.m3.r-.5)*.18); a.w[1]*=1.-steep*.75; a.w[2]*=1.-steep*.35; a.w[3]*=1.-steep*.55; a.w[7]*=1.-steep*.5; a.w[4]+=steep*.35; a.w[8]+=steep*(.25+.5*a.m2.g);
  ivec3 id; vec3 v; float rest; top3(a.w,id,v,rest); v.z*=smoothstep(20.,9.,dist); // far away two layers are enough, nobody can tell them apart
  vec3 Tu,Tv; vec2 gx,gy; Pick k=project(N,(a.m4.rg-.5)*.22+(a.m3.gr-.5)*.25,float(id.x),(a.m4.r-.5)*.08,Tu,Tv,gx,gy); float sharp=mix(.65,1.,smoothstep(2.,6.,dist))*exp2(uMip); gx=k.rot*gx*sharp; gy=k.rot*gy*sharp; vec2 uv=k.uv;
  if(a.core>.05&&dist<46.){ // the ruts are not in the mesh, light and shade show them
    vec2 m=(P-uWorld.xy)*uWorld.z; vec2 e=vec2(.45*uWorld.z,0.); vec2 d=vec2(texture(uMaskTex,vec3(m+e,0.)).b-texture(uMaskTex,vec3(m-e,0.)).b,texture(uMaskTex,vec3(m+e.yx,0.)).b-texture(uMaskTex,vec3(m-e.yx,0.)).b);
    N=normalize(N+vec3(d.x,0.,d.y)*.38*a.core*(1.-dist/46.)); }

  // Tyre tracks: the print is pressed in, loose soil lies beside it.
  float berm=0.; if(dist<17.&&uTrackRect.z>1.){ const float e=.05; vec2 o=(a.m4.rg-.5)*.05; vec4 t=vec4(trackAt(P+o+vec2(e,0.)).r,trackAt(P+o-vec2(e,0.)).r,trackAt(P+o+vec2(0.,e)).r,trackAt(P+o-vec2(0.,e)).r);
    float near=max(max(t.x,t.y),max(t.z,t.w)); berm=saturate((near-a.press)*1.7-.25)*(1.-a.press); N=normalize(N+vec3(t.x-t.y,0.,t.z-t.w)*.42*(1.-dist/17.)); }

  // Relief near the camera: march the height of the leading layer. Fades out where two layers are equally strong and with distance.
  float wall=0.; float relief=smoothstep(.02,.22,v.x-v.y)*(1.-smoothstep(uRelief.x*.55,uRelief.x,dist))*(1.-a.press*.6)*smoothstep(.10,.42,dot(V,N));
  if(relief>.01){
    float vn=max(dot(V,N),.20), D=DEPTH[id.x]*relief/${TILE.toFixed(2)}; vec3 Vt=V-N*dot(V,N); vec2 dir=k.rot*vec2(dot(Vt,Tu),dot(Vt,Tv))/vn*D; float lay=float(id.x), lod=max(0.,.5*log2(max(dot(gx,gx),dot(gy,gy))*sq(float(textureSize(uGC,0).x)))-1.); const float piv=.55; // plain mip reads do for the march, only the final look-up is anisotropic
    int n=int(mix(uRelief.y,min(6.,uRelief.y),vn)); float st=1./float(n), t=st*fract(ign(gl_FragCoord.xy)+uFrame*.61803), pt=0., ph=1., skin=max(st*1.6,.10); bool hit=false;
    // Leaves are thin: a ray that is already well below an edge passes under it instead of smearing the edge downwards.
    for(int i=0;i<=n;i++){ float d=(1.-t)-textureLod(uGC,vec3(uv+dir*(1.-t-piv),lay),lod).a; if(d<=0.&&d>-skin){ t=mix(t,pt,saturate(-d/max(max(ph,0.)-d,1e-4))); hit=true; break; } pt=t; ph=d; t=min(t+st,1.); if(d<=-skin) wall=max(wall,.5); }
    wall*=relief; if(!hit) wall=max(wall,relief*.6);
    uv+=dir*(1.-t-piv);
  }

  // Three layers, weighted by mask strength plus height; the narrow band keeps whole leaves whole.
  // Only the leading colour is read with the costly filter for flat angles. The other reads take one plain sample at the level such a filter would pick; the picture is averaged over time anyway.
  float ga=dot(gx,gx), gb=dot(gy,gy), plain=max(0.,.5*log2(max(min(ga,gb),max(ga,gb)/16.)*sq(float(textureSize(uGC,0).x)))+.5);
  vec3 alb=vec3(0.); vec4 det=vec4(0.); float sum=0., top=-9., hgt=0.; vec3 sc; vec4 c[3]; float leafy=0.;
  for(int i=0;i<3;i++){ c[i]=vec4(0.); if(v[i]>1e-3) c[i]=i==0?textureGrad(uGC,vec3(uv,float(id[i])),gx,gy):textureLod(uGC,vec3(uv,float(id[i])),plain); float dp=DEPTH[id[i]]; sc[i]=v[i]>1e-3?v[i]+(c[i].a-.5)*clamp(dp*9.,.18,.72)-(i==2?1.-smoothstep(0.,.1,v.z-rest):0.):-9.; top=max(top,sc[i]); }
  for(int i=0;i<3;i++){ float band=id[i]==${L.moss}||id[i]==${L.grass}?.17:.07, b=max(0.,sc[i]-top+band)/band*(i==2?smoothstep(0.,.1,v.z-rest):1.)*step(1e-3,v[i]); if(b>0.){ vec4 d=textureLod(uGD,vec3(uv,float(id[i])),plain); alb+=c[i].rgb*b; det+=d*b; sum+=b; hgt+=c[i].a*b; leafy+=(id[i]>=1&&id[i]<=3)?b:0.; } }
  sum=max(sum,1e-4); alb/=sum; det/=sum; hgt/=sum; leafy/=sum; float nv=saturate(dot(N,V)), ao=mix(det.b,1.,.55*pow(1.-nv,3.))*(1.-wall*.8), gloss=det.a; // a flat look hides the pits; rays that end inside a leaf edge look into the shade below it

  alb*=mix(1.,mix(.17,1.33,smoothstep(.12,.90,ao)),leafy*.62+.38); alb*=mix(vec3(.64,.615,.62),vec3(.83,.765,.67),leafy); // dirt and shade collect in the gaps
  // Wet and rotten leaves lie in dark drifts of half a metre to four metres between the fresh ones.
  float old=smoothstep(.40,.66,a.m3.b*.40+a.m2.r*.42+a.m4.g*.18); alb*=mix(vec3(1.),mix(vec3(1.10,1.07,1.02),vec3(.52,.53,.56),old),leafy*.8);
  // Broad variation: whole areas lean to rust, straw or grey, so a hundred metres of forest never look like one tile.
  float vis=saturate(dist/40.); vec3 hue=mix(vec3(.92,.96,1.0),vec3(1.07,1.0,.92),smoothstep(.2,.8,a.m1.g*.5+a.m2.r*.5));
  alb*=mix(vec3(1.),hue,.35+.5*leafy)*(.74+.52*a.m1.r)*(mix(.84,.72,leafy)+mix(.32,.56,leafy)*a.m2.g)*(1.+k.tone*.16);
  alb*=1.+((a.m3.g-.5)*.55+(a.m4.a-.5)*.35)*(.35+.65*vis);
  // Under the maples the leaves of the tile turn gold, orange and red. Rusty leaves of the tile become the deeper ones, pale ones stay brown, so every leaf keeps its outline.
  if(a.fall.x>.01){ float rust=saturate(alb.r/max(alb.g,.004)*.8-.9), one=vnoise(P*17.)*.6+vnoise(P*41.+9.)*.4, h=saturate(a.fall.y+(rust-.5)*.24+(one-.5)*.5+.07+(a.m3.g-.5)*.16);
    alb=mix(alb,fallColour(h)*min(luma(alb)*6.,1.15),a.fall.x*leafy*smoothstep(.10,.42,one+(a.m2.g-.5)*.4)*.86); }
  // The lane: wheels polish the tracks and grind the leaves, the border stays dark and damp.
  float edge=smoothstep(-.9,-.1,a.edge)*smoothstep(1.4,.1,a.edge); alb*=1.-edge*.16; float way=saturate(a.core-a.w[${L.asphalt}]), track=smoothstep(.10,.60,a.rut)*way;
  float soil=max(way,max(a.rim*.8,steep*.65)*(1.-saturate(a.w[${L.asphalt}])))*(1.-leafy);
  alb*=mix(vec3(1.),vec3(.64,.575,.495),soil); alb*=1.-track*mix(.36,.44,leafy); ao=mix(ao,1.,a.rut*.35); // damp brown earth, darker where it is rolled hard
  if(dist>14.) alb*=1.-.50*smoothstep(14.,42.,dist)*(1.-saturate(max(a.core,a.rim)))*(1.-.85*saturate(skyVisSH(vWP,.3).w*2.2-.25));
  // Tyre tracks: high grains stay dry, so the print breaks up at its edge.
  float print=smoothstep(.10,.72,a.press+(.5-hgt)*.55*step(.02,a.press)), skid=smoothstep(.08,.75,a.skid+(.5-hgt)*.5*step(.02,a.skid));
  alb*=1.-print*mix(.16,.30,leafy); alb=mix(alb,alb*vec3(.66,.62,.58),skid*.8); alb*=1.+berm*.20; ao=mix(ao,mix(ao,1.,.5),print)*(1.-berm*.15);

  // Water: soaked ground turns dark and smooth, hollows fill up with rain.
  float low=(a.m3.r-.5)*1.0+(a.m2.g-.5)*.7, flat_=smoothstep(.955,.99,N.y);
  float soak=saturate(uWet*(.55+.75*a.wet+.2*a.core)+a.wet*.35-.08);
  float level=uWet*1.05+a.wet*.42*uWet+a.rut*.5*uWet+low*.62-1.21-(hgt-.5)*.08*(1.-smoothstep(6.,12.,dist))-leafy*.34-saturate(a.w[7])*.16;
  float pud=smoothstep(.04,.12,level)*flat_*(1.-a.water); soak=max(soak,smoothstep(-.18,.02,level)*flat_*uWet); // a dark wet margin, then the mirror
  alb*=mix(1.,.46,soak*(1.-.12*leafy)); alb=max(mix(vec3(dot(alb,vec3(.2126,.7152,.0722))),alb,1.+.40*soak),0.); float rough=mix(.97,.42,gloss); rough=mix(rough,mix(.34,.36,leafy),soak*.85*smoothstep(.05,.9,soak));
  vec2 nn=(det.xy*2.-1.)*mix(1.15,.75,vis); nn*=1.-a.rut*.45; nn*=1.-a.press*.4;
  vec2 g=vec2(nn.x,nn.y)*k.rot; // transposed turn: back from the tile to the world
  vec3 wn=normalize(N*sqrt(max(1.-dot(g,g),.06))+normalize(Tu-N*dot(Tu,N))*g.x+normalize(Tv-N*dot(Tv,N))*g.y);
  if(pud>0.){
    alb=mix(alb,alb*vec3(.38,.34,.28),pud); ao=mix(ao,1.,pud); vec3 wnW=N;
    if(uWet>.55&&dist<14.){ float e=.012; float r0=ripples(P,uTime); wnW=normalize(N+vec3(r0-ripples(P+vec2(e,0.),uTime),0.,r0-ripples(P+vec2(0.,e),uTime))*.08*smoothstep(.55,1.,uWet)*(1.-dist/14.)); }
    wn=normalize(mix(wn,wnW,pud)); rough=mix(rough,.05,pud);
    // The core blurs ground reflections on purpose, a puddle needs a clear one: probe lookup corrected for its position.
    vec3 r=reflect(-V,wn); r.y=abs(r.y)+.02; vec3 o=vWP-uProbePos; float bq=dot(o,r), rad=16.; vec3 hit=length(o)<rad?o+r*(-bq+sqrt(max(bq*bq-dot(o,o)+rad*rad,0.))):r;
    hit.y=max(hit.y,.08*length(hit.xz)); // below the horizon the probe only holds the lane itself
    vec3 sky=envAt(hit,.8+dist*.04); float f=.02+.98*pow(1.-saturate(dot(V,wn)),5.); s.emissive=mix(vec3(dot(sky,vec3(.2126,.7152,.0722))),sky,.45)*vec3(.94,.93,.90)*f*pud; s.f0=mix(.04,.0,pud); // silt in the water takes the green out
  } else s.f0=mix(.028,.04,max(gloss*1.5,soak));
  s.sheen=mix(.45,.6,a.core)*(1.-soak)*(1.-pud); // dust and dry fibres catch the light at a flat angle
  s.albedo=alb; s.normal=wn; s.roughness=rough; s.ao=ao;
}
#endif`;

/** Material for the terrain. uRelief: reach in metres and steps of the relief, from the quality level. */
export function createGroundMaterial(uniforms, { disc = false } = {}) {
  const vertex = disc
    ? 'float groundHeight(vec2 p); void vertexObject(inout Vertex v){ vec2 p=v.pos.xz+uProbePos.xz; float e=1.; v.nrm=normalize(vec3(groundHeight(p-vec2(e,0.))-groundHeight(p+vec2(e,0.)),2.*e,groundHeight(p-vec2(0.,e))-groundHeight(p+vec2(0.,e)))); v.pos=vec3(p.x,groundHeight(p),p.y); }'
    : 'void vertexObject(inout Vertex v){ v.pos=terrainPoint(v.nrm); }';
  return createMaterial({ name: disc ? 'groundProbe' : 'ground', uniforms: { uRelief: { value: { x: 0.01, y: 1 } }, ...uniforms }, uniformsGLSL: GROUND_UNIFORMS, vertexDecl: disc ? '' : NODE, vertex, surface: BAKE_GLSL + WEIGHTS + SURFACE, defines: { RECEIVE_CAR_AO: 1, GROUND: 1 }, shadow: false, probe: disc });
}
