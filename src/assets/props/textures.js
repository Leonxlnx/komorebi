// All prop surfaces, made in code and photographed into two texture arrays (albedo, normal + height + occlusion).
// Wood is cut out of a modelled log (growth rings, knots, checks), moss, straw and shingles are real geometry.
import * as THREE from 'three';
import { bakeArray, bakeCamera, bakeMaterial, prepareForBake } from '../../core/bake.js';
import { rng } from '../../core/rng.js';
import { L, LAYERS, SIZE } from './layers.js';

// Tiling noise: x counts cells, p is the (whole) number of cells per tile.
const TILE = /* glsl */`
float th(vec2 i,vec2 p,float s){ return hash12(mod(i,p)+s*17.31+.5); }
float tn(vec2 x,vec2 p,float s){ vec2 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(th(i,p,s),th(i+vec2(1,0),p,s),f.x),mix(th(i+vec2(0,1),p,s),th(i+vec2(1,1),p,s),f.x),f.y); }
float tf(vec2 x,vec2 p,float s){ float a=.533,r=0.; for(int i=0;i<4;i++){ r+=a*tn(x,p,s+float(i)*3.); x*=2.; p*=2.; a*=.5; } return r; }
// Long fibre cells need a different phase in every column, or they show up as rows of dots from afar.
float comb(vec2 uv,float n,float s){ return uv.y+(tn(vec2(uv.x*n,uv.y*2.),vec2(n,2.),s)-.5)*.34; }
vec4 tv(vec2 x,vec2 p,float s){ vec2 i=floor(x),f=fract(x); float a=9.,b=9.,id=0.; vec2 at=vec2(0.); for(int k=0;k<9;k++){ vec2 g=vec2(float(k%3)-1.,float(k/3)-1.),c=mod(i+g,p); vec2 o=g+hash22(c+s*7.7)-f; float d=dot(o,o); if(d<a){ b=a; a=d; id=hash12(c+s*3.1+.5); at=o; } else if(d<b) b=d; } return vec4(sqrt(a),sqrt(b),id,atan(at.y,at.x)); }
float line(float d,float w){ return 1.-smoothstep(w*.35,w,d); }
vec3 C(float r,float g,float b){ return srgb(vec3(r,g,b)/255.); }
`;

// Every flat layer gives height 0..1, colour and occlusion; the normal follows from the height.
const flat = (depth, size, glsl) => TILE + glsl + /* glsl */`
void bake(inout Bake b){ float h,hx,hy,o,t; vec3 c,d; const float e=1./2600.; surf(vUv,h,c,o); surf(vUv+vec2(e,0.),hx,d,t); surf(vUv+vec2(0.,e),hy,d,t);
  const float k=${(depth / size).toFixed(6)}/e; b.albedo=c; b.ao=o; b.extraB=saturate(h); b.normal=normalize(vec3((h-hx)*k,(h-hy)*k,1.)); }`;

const WOOD = /* glsl */`
// Cross-section through a log: distance to the pith decides the figure, late wood is dark and stands proud when weathered.
float rings(float r,float s,out float yr){ yr=floor(r); float f=r-yr; return smoothstep(.25,.86,f)*smoothstep(1.,.94,f)*(.55+.45*hash11(yr+s*31.)); }
void timber(vec2 q,vec2 uv,float k,float fine,out float h,out vec3 c,out float o){ // q metres (0..w, 0..1.6), k board number
  vec3 R=hash32(vec2(k*7.3+1.7,3.1)), R2=hash32(vec2(k*3.1+9.2,8.4)); float yr, yc=comb(uv,90.,41.);
  float bend=(tn(vec2(uv.y*2.,k),vec2(2.,64.),1.)-.5)*.055+(tn(vec2(uv.y*7.,k),vec2(7.,64.),2.)-.5)*.012;
  float x=q.x-(.1+(R.x-.5)*.15)+bend, d=.008+R.y*R.y*.11+(tn(vec2(uv.y*2.,k),vec2(2.,64.),5.)-.5)*.05;
  float r=sqrt(x*x+d*d);
  vec2 dk=q-vec2(.035+.13*R2.x,1.6*R2.y); dk.y-=1.6*floor(dk.y/1.6+.5); float kr=R2.z>.42?.005+.011*R.z:.0001, rk=length(dk*vec2(1.,.62));
  float near=exp(-rk*rk/(kr*kr*9.)); r+=near*kr*1.5+(tn(vec2(uv.x*110.,yc*14.),vec2(110.,14.),7.)-.5)*.0011;
  float late=rings(r/(.0032+R.z*.0022),k,yr);
  float knot=1.-smoothstep(kr*.86,kr*1.04,rk); float kl=rings(rk/.0016,k+5.,yr);
  float fib=tn(vec2(uv.x*1500.,yc*26.),vec2(1500.,26.),11.), fib2=tn(vec2(uv.x*520.,yc*9.),vec2(520.,9.),12.), blot=tf(vec2(uv.x*16.,uv.y*5.),vec2(16.,5.),13.);
  float crack=0.; for(int j=0;j<3;j++){ float J=float(j); float xc=.02+.16*hash12(vec2(k*5.+J,2.7)); float m=smoothstep(.5,.72,tn(vec2(uv.y*3.+J*.37,k*3.+J),vec2(3.,192.),21.)); float w=(.0006+.0016*fine)*m; crack=max(crack,m>.02?line(abs(x+.1-xc-(fib2-.5)*.002),w)*min(1.,m*2.):0.); }
  h=.62+late*.17+(fib-.5)*.10+(fib2-.5)*.14+knot*(.1-kl*.1)-crack*.6;
  c=mix(C(186.,140.,86.),C(128.,80.,40.),late*.8); c*=.80+.24*fib+.20*fib2; c*=mix(vec3(.78,.74,.70),vec3(1.12,1.1,1.05),blot);
  c=mix(c,mix(C(104.,60.,32.),C(58.,32.,18.),kl),knot); c*=mix(1.,.55,near*(1.-knot)*step(.001,kr)*.6);
  c*=mix(vec3(1.),vec3(.86,.80,.74)+.10*R+.10*R.x,.75); c*=1.-crack*.82; o=1.-crack*.8-(1.-late)*.08;
}`;

const SURFACES = {
  [L.board]: [0.0022, WOOD + /* glsl */`void surf(vec2 uv,out float h,out vec3 c,out float o){ uv=fract(uv); float k=floor(uv.x*8.); timber(vec2(fract(uv.x*8.)*.2,uv.y*1.6),uv,k,.6,h,c,o); }`],
  // Surface of a debarked round log: straight fibres, long drying checks.
  [L.pole]: [0.005, /* glsl */`void surf(vec2 uv,out float h,out vec3 c,out float o){
    float wob=(tn(vec2(uv.x*6.,uv.y*3.),vec2(6.,3.),1.)-.5)*.045+(tn(vec2(uv.x*18.,uv.y*9.),vec2(18.,9.),4.)-.5)*.007; float x=uv.x+wob;
    float yc=comb(uv,60.,41.), a=tn(vec2(x*260.,yc*6.),vec2(260.,6.),2.), b=tn(vec2(x*900.,yc*18.),vec2(900.,18.),3.), blot=tf(uv*vec2(9.,4.),vec2(9.,4.),6.);
    float crack=0.; for(int j=0;j<3;j++){ float n=9.+float(j)*13., id=floor(x*n), H=th(vec2(id,float(j)),vec2(n,99.),8.), y0=th(vec2(id,float(j)),vec2(n,99.),9.), len=.10+.30*H; float dy=uv.y-y0; dy-=floor(dy+.5); float m=saturate(1.-abs(dy)/len); float w=(.0016+.0035*H/(1.+float(j)*1.4))*sqrt(m)*step(.35,H); float dx=abs(fract(x*n)-.5-.22*(H-.5))/n+(b-.5)*.0012; crack=max(crack,m>0.?line(dx,max(w,1e-5)):0.); }
    vec4 kv=tv(uv*vec2(5.,3.),vec2(5.,3.),4.); float kn=step(.72,kv.z)*(1.-smoothstep(.05,.075,kv.x));
    h=.7+(a-.5)*.16+(b-.5)*.10-crack*.75+kn*.12; c=mix(C(112.,84.,56.),C(168.,132.,92.),a*.6+b*.4); c*=mix(vec3(.72,.70,.68),vec3(1.15,1.12,1.08),blot); c=mix(c,C(78.,48.,28.),kn*.8); c*=1.-crack*.9; o=1.-crack*.9; }`],
  // Cross-cut end: rings, radial checks, saw marks.
  [L.end]: [0.0035, /* glsl */`void surf(vec2 uv,out float h,out vec3 c,out float o){ vec2 p=uv-.5; float a=atan(p.y,p.x), r=length(p)*.5; float wob=(vnoise(vec2(cos(a),sin(a))*1.6+4.)-.5)*.05+(vnoise(vec2(cos(a),sin(a))*5.+9.)-.5)*.008; r*=1.+wob*2.2;
    float t=r/.0042, yr=floor(t), f=t-yr, late=smoothstep(.3,.86,f)*smoothstep(1.,.93,f)*(.5+.5*hash11(yr+3.)); float heart=1.-smoothstep(.10,.135,r+wob*.1); float saw=vnoise(vec2(dot(uv,vec2(.96,.28))*420.,dot(uv,vec2(-.28,.96))*7.)), g=vnoise(uv*900.);
    float crack=0.; for(int j=0;j<2;j++){ float n=j==0?7.:19., s=(a/6.28318+.5)*n+(vnoise(vec2(r*70.,3.+float(j)*7.))-.5)*.16, id=floor(s), H=hash11(mod(id,n)+float(j)*41.+2.); float d=abs(fract(s)-.5)/n*6.28318*r; float r0=j==0?.0:.09; crack=max(crack,line(d,(.0004+.0028*H*smoothstep(r0,r0+.12,r))*step(.3,H)*step(r0,r)+1e-6)); }
    h=.65+late*.16+(saw-.5)*.12+(g-.5)*.1-crack*.65; c=mix(C(168.,132.,92.),C(116.,78.,48.),late*.75); c=mix(c,c*C(226.,196.,170.)*1.05,heart); c*=.8+.25*g+.15*saw; c*=.72+.45*vnoise(uv*9.); c*=1.-crack*.88; o=1.-crack*.85; }`],
  // Furrowed bark: long plates that split and overlap, fibres, crusts of lichen.
  [L.bark]: [0.016, /* glsl */`void surf(vec2 uv,out float h,out vec3 c,out float o){
    vec2 w=uv+vec2((tf(uv*vec2(7.,4.),vec2(7.,4.),1.)-.5)*.060,(tn(uv*vec2(9.,4.),vec2(9.,4.),2.)-.5)*.14); w.x+=(tn(uv*vec2(40.,14.),vec2(40.,14.),14.)-.5)*.010;
    vec4 a=tv(w*vec2(17.,3.),vec2(17.,3.),3.), b=tv(w*vec2(46.,7.),vec2(46.,7.),5.); float da=a.y-a.x, fur=mix(smoothstep(.015,.13,da),1.,smoothstep(.70,.97,abs(sin(a.w)))*.8), rise=smoothstep(.03,.75,da), sp=smoothstep(.0,.12,b.y-b.x);
    float fib=tn(vec2(w.x*420.,w.y*16.),vec2(420.,16.),7.), fib2=tn(vec2(w.x*130.,w.y*9.),vec2(130.,9.),8.), g=tf(uv*60.,vec2(60.),9.), big=tf(uv*4.,vec2(4.),10.);
    h=.05+fur*(.34+.26*rise+.18*(a.z-.5))+sp*fur*(.09+.12*b.z)+(fib-.5)*.10*fur+(fib2-.5)*.14*fur+(g-.5)*.08;
    c=mix(C(50.,38.,30.),C(116.,97.,80.),fur*(.55+.45*sp)); c=mix(c,c*C(250.,206.,176.)*1.12,b.z*.6); c=mix(c,C(134.,122.,106.),rise*smoothstep(.45,.75,g)*.4); c*=.72+.32*fib+.28*fib2; c*=mix(.72,1.2,big);
    vec4 li=tv(uv*17.+(g-.5)*1.2,vec2(17.),12.); float lm=smoothstep(.42,.20,li.x+(g-.5)*.6)*step(.66,li.z)*smoothstep(.35,.7,h)*smoothstep(.45,.6,big); c=mix(c,mix(C(116.,124.,98.),C(150.,152.,130.),g),lm*.65); h+=lm*.02; o=mix(.32,1.,smoothstep(.0,.55,h)); }`],
  // Carved granite after a few hundred winters: crystals, pits, lichen.
  [L.granite]: [0.0035, /* glsl */`float n2l(vec2 uv){ return smoothstep(.3,.7,tf(uv*90.,vec2(90.),19.)); }
    void surf(vec2 uv,out float h,out vec3 c,out float o){
    vec4 a=tv(uv*250.,vec2(250.),1.), b=tv(uv*88.,vec2(88.),2.); float g=tf(uv*34.,vec2(34.),3.), big=tf(uv*5.,vec2(5.),4.), pit=smoothstep(.30,.12,b.x)*step(.80,b.z);
    c=mix(C(112.,109.,103.),C(158.,154.,146.),a.z); c=mix(c,C(66.,64.,62.),step(.87,a.z)*.62); c=mix(c,C(176.,170.,160.),step(a.z,.10)*.7); c*=.74+.45*g; c*=mix(vec3(.74,.75,.72),vec3(1.12,1.10,1.05),big);
    h=.62+(g-.5)*.40+(a.z-.5)*.10+(big-.5)*.35-pit*.35; c*=1.-pit*.5; o=1.-pit*.6;
    float n=tf(uv*46.,vec2(46.),9.); vec4 li=tv(uv*vec2(6.)+(n-.5)*.55,vec2(6.),6.), l2=tv(uv*15.+(n-.5)*.7,vec2(15.),7.); float r1=.20+.22*fract(li.z*7.), m1=smoothstep(r1,r1-.06,li.x+(n-.5)*.22)*step(.62,li.z), m2=smoothstep(.34,.24,l2.x+(n-.5)*.3)*step(.66,l2.z);
    float rim=smoothstep(r1-.14,r1-.03,li.x+(n-.5)*.22); vec3 lc=mix(C(126.,132.,112.),C(168.,170.,150.),rim*.8+n*.3); float thin=.45+.4*n2l(uv); c=mix(c,lc*(.75+.5*g),m1*thin); c=mix(c,mix(C(140.,140.,120.),C(140.,124.,80.),step(.94,l2.z))*(.75+.5*g),m2*thin); h+=m1*(.05+.10*(n-.5))+m2*.06; }`],
  // Broken natural stone: tilted cleavage faces, steps, hairline cracks, weathering skin.
  [L.rock]: [0.020, /* glsl */`
    float face(vec2 uv,float n,float s,out float id,out float edge){ vec4 v=tv(uv*n,vec2(n),s); vec2 t=hash22(vec2(v.z*97.,s))*2.-1.; id=v.z; edge=v.y-v.x; return .5+dot(t,vec2(cos(v.w),sin(v.w))*v.x)*.55+(v.z-.5)*.5; }
    void surf(vec2 uv,out float h,out vec3 c,out float o){ float g=tf(uv*64.,vec2(64.),1.), m=tf(uv*13.,vec2(13.),2.), big=tf(uv*4.,vec2(4.),3.); vec2 w=uv+vec2(tf(uv*7.,vec2(7.),5.)-.5,tf(uv*7.,vec2(7.),6.)-.5)*.09; float i1,i2,i3,e1,e2,e3;
      float f1=face(w,5.,11.,i1,e1), f2=face(w+.03*(m-.5),14.,12.,i2,e2), f3=face(w,41.,13.,i3,e3);
      h=f1*.44+f2*.22+f3*.08+(m-.5)*.24+(g-.5)*.16+.12; float hair=line(e1,.010+.022*m)*smoothstep(.5,.7,big)*.7+line(e2,.014)*step(.7,i2)*.4; h-=hair*.12;
      c=mix(C(84.,80.,74.),C(140.,133.,122.),saturate(f2*.35+m*.55+g*.25)); c=mix(c,C(128.,106.,82.),smoothstep(.52,.78,tf(uv*6.,vec2(6.),21.))*.55); c*=.74+.5*g; c*=1.-hair*.40; o=saturate(1.-hair*.5-(1.-smoothstep(.12,.5,h))*.35);
      float n=tf(uv*70.,vec2(70.),9.); vec4 li=tv(uv*9.+(n-.5)*.6,vec2(9.),16.); float lm=smoothstep(.40,.22,li.x+(n-.5)*.7)*step(.70,li.z)*smoothstep(.25,.75,tf(uv*100.,vec2(100.),23.)+.12); c=mix(c,mix(C(122.,126.,106.),C(160.,160.,142.),n),lm*.7); h+=lm*.02; }`],
  // Vermilion lacquer over cedar: sun-dulled, crazed, flaked off in places. Height above .5 means the paint is still there.
  [L.lacquer]: [0.0022, WOOD + /* glsl */`void surf(vec2 uv,out float h,out vec3 c,out float o){ uv=fract(uv); float k=floor(uv.x*8.),wh,wo; vec3 wc; timber(vec2(fract(uv.x*8.)*.2,uv.y*1.6),uv,k+20.,1.,wh,wc,wo);
    float n=tf(uv*vec2(26.,9.),vec2(26.,9.),31.), n2=tf(uv*vec2(110.,40.),vec2(110.,40.),32.), big=tf(uv*vec2(5.,2.),vec2(5.,2.),33.); vec4 a=tv(uv*vec2(70.,26.)+(n2-.5)*.9,vec2(70.,26.),34.);
    float chip=smoothstep(.70,.735,n*.52+n2*.30+big*.30+(a.z-.5)*.10), rim=smoothstep(.655,.70,n*.52+n2*.30+big*.30+(a.z-.5)*.10)*(1.-chip), craze=line(a.y-a.x,.07)*smoothstep(.40,.66,big+n*.25);
    vec3 paint=mix(C(152.,44.,24.),C(182.,64.,34.),big*.7+n*.4); paint=mix(paint,paint*vec3(.62,.60,.62),smoothstep(.5,.75,tf(uv*vec2(38.,3.),vec2(38.,3.),36.))*.55); paint*=.86+.26*n2; paint*=1.-craze*.45; paint=mix(paint,C(196.,120.,84.),rim*.35);
    float ph=.80+(wh-.6)*.22+(n2-.5)*.05-craze*.07+rim*.05; h=mix(ph,wh*.42,chip); c=mix(paint,wc*vec3(.62,.58,.56),chip); o=mix(1.-craze*.25,wo*.85,chip); }`],
  // Zinc-coated or painted steel with rust that starts in pits and runs down.
  [L.metal]: [0.0012, /* glsl */`void surf(vec2 uv,out float h,out vec3 c,out float o){ float g=tf(uv*80.,vec2(80.),1.), big=tf(uv*5.,vec2(5.),2.), run=tf(uv*vec2(44.,3.),vec2(44.,3.),3.); vec4 v=tv(uv*26.,vec2(26.),4.);
    float rust=smoothstep(.60,.76,big*.55+g*.30+run*.32), sp=smoothstep(.26,.06,v.x+(g-.5)*.5)*step(.86,v.z); rust=max(rust,sp); c=mix(C(150.,153.,150.),C(176.,178.,172.),v.z*.5+g*.4); c*=.80+.24*run; c=mix(c,C(142.,106.,78.),smoothstep(.5,.8,run)*.35); vec3 rc=mix(C(70.,38.,24.),C(140.,78.,42.),g); c=mix(c,rc,rust); h=.6-rust*.25+rust*(g-.5)*.8+(g-.5)*.06; o=1.-rust*.15; }`],
  // Plain weave, also used for paper with less relief.
  [L.cloth]: [0.0007, /* glsl */`void surf(vec2 uv,out float h,out vec3 c,out float o){ vec2 p=uv*90.; vec2 i=floor(p),f=fract(p)-.5; float over=mod(i.x+i.y,2.); float a=over>.5?cos(f.x*3.1416)*(.6+.4*cos(f.y*6.28)):cos(f.y*3.1416)*(.6+.4*cos(f.x*6.28)); float n=tf(uv*12.,vec2(12.),2.), t=th(vec2(over>.5?i.x:i.y,over),vec2(90.),4.); h=.3+a*.5+(t-.5)*.1; c=vec3(.62)*(.72+.25*a+.18*t)*(.84+.3*n); o=.75+.25*a; }`],
};

const quad = () => prepareForBake(new THREE.PlaneGeometry(1, 1));
const flatLayer = i => ({ object: new THREE.Mesh(quad(), bakeMaterial(flat(SURFACES[i][0], SIZE[i], SURFACES[i][1]))), camera: bakeCamera(1, 1, { near: -1, far: 1 }) });

/** Collects small coloured triangles; every item is repeated across the tile border so that the picture tiles. */
class Heap {
  constructor(size, margin) { this.size = size; this.margin = margin; this.p = []; this.n = []; this.c = []; }
  item(x, y, draw) { const s = this.size / 2, m = this.margin, off = v => (v > s - m ? [0, -2 * s] : v < m - s ? [0, 2 * s] : [0]); for (const ox of off(x)) for (const oy of off(y)) draw(x + ox, y + oy); }
  tri(a, b, c, na, nb, nc, ca, cb = ca, cc = ca) { this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); this.c.push(...ca, 1, ...cb, 1, ...cc, 1); }
  mesh() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4)); return prepareForBake(g); }
}
const lin = (r, g, b) => [r, g, b].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Carpet of feather moss: thousands of small shoots with pointed leaflets on soft cushions. */
function mossLayer() {
  const S = 1, r = rng(61), H = new Heap(S, 0.05), cushions = Array.from({ length: 46 }, () => [r() - 0.5, r() - 0.5, r.range(0.09, 0.2), r()]);
  const wrap = d => d - Math.round(d), relief = (x, y) => { let h = 0, t = 0.5; for (const [cx, cy, cr, ct] of cushions) { const d = Math.hypot(wrap(x - cx), wrap(y - cy)) / cr; if (d < 1) { const k = Math.sqrt(1 - d * d) * cr * 1.5; if (k > h) { h = k; t = ct; } } } return [h, t]; };
  const deep = lin(26, 34, 14), mid = lin(66, 78, 32), tip = lin(128, 134, 62), dry = lin(118, 100, 56);
  for (let k = 0; k < 9500; k++) {
    const x = r() - 0.5, y = r() - 0.5, [h, tone] = relief(x, y), z = 0.12 + h * 1.4 + r() * 0.035, len = r.range(0.011, 0.024), n = 7, a0 = r() * 6.28, old = r() < 0.04 + tone * tone * 0.16;
    const body = mix3(mix3(deep, mid, 0.5 + r() * 0.5), old ? dry : tip, 0.02 + tone * 0.42 + r() * 0.2), end = mix3(body, old ? dry : tip, 0.55 + r() * 0.3);
    H.item(x, y, (px, py) => { for (let j = 0; j < n; j++) { const a = a0 + j * 6.283 / n + r.range(-0.3, 0.3), c = Math.cos(a), s = Math.sin(a), w = len * 0.24, up = r.range(-0.4, 0.5); H.tri([px - s * w, py + c * w, z], [px + s * w, py - c * w, z], [px + c * len, py + s * len, z + up * len], [-s * 0.6 + c * 0.2, c * 0.6 + s * 0.2, 0.75], [s * 0.6 + c * 0.2, -c * 0.6 + s * 0.2, 0.75], [c * 0.5, s * 0.5, 0.85], mix3(body, deep, 0.45), mix3(body, deep, 0.45), end); } });
  }
  const g = new THREE.Group(), base = prepareForBake(new THREE.PlaneGeometry(1.2, 1.2)); g.add(new THREE.Mesh(H.mesh(), bakeMaterial('void bake(inout Bake b){ b.albedo=vColor.rgb; b.ao=smoothstep(.10,.36,vPos.z); b.extraB=saturate(vPos.z*2.); }')), new THREE.Mesh(base, bakeMaterial('void bake(inout Bake b){ b.albedo=vec3(.012,.013,.006); b.ao=.25; b.extraB=0.; }')));
  return { object: g, camera: bakeCamera(1, 1, { near: -0.2, far: 1 }) };
}

/** Bundled straw, stalks run along v. Used for thatch and rope. */
function strawLayer() {
  const r = rng(77), H = new Heap(1, 0.42), a = lin(150, 122, 78), b = lin(98, 76, 48), c = lin(120, 112, 92), up = [0, 0, 1];
  for (let k = 0; k < 5200; k++) {
    const x = r() - 0.5, y = r() - 0.5, z = 0.1 + (k / 5200) * 0.4 + r() * 0.05, l = r.range(0.12, 0.36), w = r.range(0.0022, 0.0052), an = r.gauss() * 0.045, dx = Math.sin(an) * l, dy = Math.cos(an) * l, col = mix3(mix3(a, b, r()), c, r() * 0.7), t = 0.55 + 0.45 * (k / 5200), cc = col.map(v => v * t);
    H.item(x, y, (px, py) => { const L0 = [px - dx - w, py - dy, z], L1 = [px + dx - w, py + dy, z + 0.02], M0 = [px - dx, py - dy, z + w], M1 = [px + dx, py + dy, z + 0.02 + w], R0 = [px - dx + w, py - dy, z], R1 = [px + dx + w, py + dy, z + 0.02], nl = [-0.8, 0, 0.6], nr = [0.8, 0, 0.6]; H.tri(L0, M0, M1, nl, up, up, cc); H.tri(L0, M1, L1, nl, up, nl, cc); H.tri(M0, R0, R1, up, nr, nr, cc); H.tri(M0, R1, M1, up, nr, up, cc); });
  }
  const g = new THREE.Group(); g.add(new THREE.Mesh(H.mesh(), bakeMaterial('void bake(inout Bake b){ b.albedo=vColor.rgb*(.8+.4*vnoise(vPos.xy*vec2(400.,30.))); b.ao=smoothstep(.12,.48,vPos.z); b.extraB=saturate(vPos.z*1.7); }')), new THREE.Mesh(prepareForBake(new THREE.PlaneGeometry(1.2, 1.2)), bakeMaterial('void bake(inout Bake b){ b.albedo=vec3(.03,.022,.013); b.ao=.3; b.extraB=0.; }')));
  return { object: g, camera: bakeCamera(1, 1, { near: -0.2, far: 1 }) };
}

/** Courses of split cedar shingles, v points up the roof. */
function shingleLayer() {
  const r = rng(91), ROWS = 9, g = new THREE.Group(), p = [], n = [], c = [], u = [];
  const quad4 = (P, N, col) => { for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...P[i]); n.push(...N); c.push(...col, 1); u.push((i === 1 || i === 2) ? 1 : 0, i > 1 ? 1 : 0); } };
  for (let row = -2; row < ROWS + 1; row++) {
    const R = rng(1000 + ((row + ROWS) % ROWS)), y0 = row / ROWS - 0.5, xs = []; let x = -0.5; while (x < 0.5 - 0.03) { const w = Math.min(0.5 - x, R.range(0.055, 0.135)); xs.push([x, w]); x += w; } if (0.5 - x > 0) xs[xs.length - 1][1] += 0.5 - x;
    for (const [x0, w] of xs) {
      const drop = R.range(-0.012, 0.014), th = R.range(0.018, 0.034), tilt = R.range(-0.006, 0.006), v = R.range(0.6, 1.15), hue = R(), col = mix3(lin(118, 98, 78), lin(142, 134, 120), hue).map(q => q * v), gap = 0.0022, len = 0.2, z0 = 0.2;
      for (const ox of [-1, 0, 1]) { const a = x0 + ox + gap, b = x0 + ox + w - gap; if (b < -0.52 || a > 0.52) continue; const lo = y0 + drop, hi = y0 + len, zl = z0 + th, zh = z0 - 0.055;
        quad4([[a, lo, zl + tilt], [b, lo, zl - tilt], [b, hi, zh], [a, hi, zh]], [tilt * 6, 0.12, 1], col); quad4([[a, lo - 0.004, 0.1], [b, lo - 0.004, 0.1], [b, lo, zl - tilt], [a, lo, zl + tilt]], [0, -0.96, 0.28], col.map(q => q * 0.6)); }
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  g.add(new THREE.Mesh(geo, bakeMaterial(TILE + /* glsl */`void bake(inout Bake b){ vec2 w=vPos.xy+.5; float a=tn(vec2(w.x*620.,w.y*13.),vec2(620.,13.),1.), f=tn(vec2(w.x*170.,w.y*7.),vec2(170.,7.),2.), g=tf(w*18.,vec2(18.),3.); float low=smoothstep(.0,.5,vUv.y); b.albedo=vColor.rgb*(.62+.4*a+.35*f)*(.75+.5*g)*mix(1.12,.62,low); float e=min(vUv.x,1.-vUv.x); b.ao=smoothstep(0.,.05,e)*mix(1.,.45,smoothstep(.25,.6,vUv.y)); b.normal=normalize(vNrm+vec3((tn(vec2(w.x*620.+.6,w.y*13.),vec2(620.,13.),1.)-a)*.9+(tn(vec2(w.x*170.+.6,w.y*7.),vec2(170.,7.),2.)-f)*.7,0.,0.)); b.extraB=saturate((vPos.z-.1)*5.); }`)),
    new THREE.Mesh(prepareForBake(new THREE.PlaneGeometry(1.2, 1.2)), bakeMaterial('void bake(inout Bake b){ b.albedo=vec3(.02,.016,.012); b.ao=.2; b.extraB=0.; }')));
  return { object: g, camera: bakeCamera(1, 1, { near: -0.2, far: 1 }) };
}

/** -> { color, normal, bytes } as sampler2DArray textures, layers as in layers.js */
export function bakePropTextures(engine) {
  const size = engine.quality.propTexture ?? { low: 512, medium: 512 }[engine.quality.name] ?? 1024, special = { [L.moss]: mossLayer, [L.straw]: strawLayer, [L.shingle]: shingleLayer };
  const t = bakeArray(engine.renderer, { width: size, height: size, layers: LAYERS, ss: 2, bleed: 0, wrap: true, layer: i => (special[i] ? special[i]() : flatLayer(i)) });
  return { ...t, size, bytes: Math.round(size * size * 4 * 2 * LAYERS * 4 / 3) };
}
