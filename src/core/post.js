// Screen-space passes: ambient occlusion, atmosphere, temporal upsampling, motion blur, depth of field, bloom, exposure, final grade.
import * as THREE from 'three';
import { G } from './globals.js';
import { Pass, rt } from './pass.js';

const DEPTH = `uniform mat4 uInvProj; float linZ(float d){ vec4 p=uInvProj*vec4(0.,0.,d*2.-1.,1.); return -p.z/p.w; } vec3 vpos(vec2 u,float d){ vec4 p=uInvProj*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; }`;

export class Post {
  constructor() {
    const t = () => ({ value: null }); this.invProj = { value: new THREE.Matrix4() }; this.proj = { value: new THREE.Matrix4() }; this.view = { value: new THREE.Matrix4() }; this.invViewProj = { value: new THREE.Matrix4() };
    this.shared = { uInvProj: this.invProj, uProj: this.proj, uView: this.view, uInvViewProj: this.invViewProj, uFrame: G.uFrame, uRes: G.uRes };
    this.settings = { ao: true, aoRadius: 0.75, motionBlur: 0.34, dof: null, bloom: 0.045, volumetric: true, grain: 0.028, vignette: 0.32, sharpen: 0.35, saturation: 1.06, contrast: 1.21, exposure: 1, autoExposure: 0.66 };

    this.gtao = new Pass('gtao', `uniform sampler2D tDepth,tPre; uniform mat4 uProj,uView; uniform vec4 uRes; uniform float uFrame,uRadius; ${DEPTH}
      float arc(float h,float n){ return .25*(-cos(2.*h-n)+cos(n)+2.*h*sin(n)); }
      vec2 snap(vec2 u){ return (floor(u*uRes.xy)+.5)*uRes.zw; } // position and depth must belong to the same texel, or flat ground far away shades itself
      void main(){ vec2 u0=snap(uv); float d=textureLod(tDepth,u0,0.).r; if(d>=1.){ o=vec4(1.,6e4,0.,0.); return; }
        vec3 P=vpos(u0,d), V=normalize(-P), N=normalize(mat3(uView)*octDec(textureLod(tPre,u0,0.).xy)); P+=N*.002*-P.z;
        float px=clamp(uRadius*uProj[1][1]*.5*uRes.y/-P.z,3.,110.);
        vec2 fc=gl_FragCoord.xy; float n1=fract(ign(fc)+uFrame*.61803), n2=fract(ign(fc+37.)+uFrame*.7548777); float vis=0.; const int SL=2, ST=5;
        for(int s=0;s<SL;s++){ float phi=(float(s)+n1)*PI/float(SL); vec2 om=vec2(cos(phi),sin(phi)); vec3 dv=vec3(om,0.), od=normalize(dv-V*dot(dv,V)), ax=normalize(cross(od,V)); vec3 pn=N-ax*dot(N,ax); float pl=length(pn)+1e-5;
          float n=sign(dot(od,pn))*acos(clamp(dot(pn,V)/pl,-1.,1.)); float lowA=cos(n+PI*.5), lowB=cos(n-PI*.5), c2=lowA, c1=lowB; // c2: horizon on the side of +om, open down to the surface itself
          for(int j=0;j<ST;j++){ float t=(float(j)+n2)/float(ST); t=t*t+.012; vec2 off=om*t*px*uRes.zw;
            vec2 ua=snap(u0+off), ub=snap(u0-off); vec3 A=vpos(ua,textureLod(tDepth,ua,0.).r)-P, B=vpos(ub,textureLod(tDepth,ub,0.).r)-P; float la=length(A), lb=length(B);
            // Leaves and twigs are thin: what lies far in front of the point (seen from the camera) hides little of its sky.
            float ta=length(vec3(A.xy,A.z*(A.z>0.?3.2:1.))), tb=length(vec3(B.xy,B.z*(B.z>0.?3.2:1.)));
            float wa=saturate(1.3-1.3*ta/uRadius), wb=saturate(1.3-1.3*tb/uRadius);
            c2=max(c2,mix(lowA,dot(A,V)/la,wa)); c1=max(c1,mix(lowB,dot(B,V)/lb,wb)); }
          float h2=n+min(acos(clamp(c2,-1.,1.))-n,PI*.5), h1=n+max(-acos(clamp(c1,-1.,1.))-n,-PI*.5);
          vis+=pl*(arc(h1,n)+arc(h2,n)); }
        o=vec4(vis/float(SL),-P.z,textureLod(tPre,u0,0.).xy); }`, { ...this.shared, tDepth: t(), tPre: t(), uRadius: { value: 1.1 } });
    // To full size: only half size texels on the same plane with the same direction count, so a leaf never shares its shade with the soil below.
    this.aoBlur = new Pass('aoblur', `uniform sampler2D tAO,tDepth,tPre; uniform mat4 uView; uniform vec4 uRes; ${DEPTH}
      void main(){ ivec2 fc=ivec2(gl_FragCoord.xy); float d=texelFetch(tDepth,fc,0).r; if(d>=1.){ o=vec4(1.); return; }
        float z=linZ(d); vec2 k=vec2(uInvProj[0][0],uInvProj[1][1]), n=vec2(textureSize(tAO,0)), p=uv*n-.5, b=floor(p); vec3 N=octDec(texelFetch(tPre,fc,0).xy), Nv=mat3(uView)*N, P=vec3((uv*2.-1.)*k*z,-z); float s=0., w=0.;
        for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){ vec2 c=b+vec2(x,y); vec4 a=texelFetch(tAO,clamp(ivec2(c),ivec2(0),ivec2(n)-1),0); vec2 q=c-p; vec3 Q=vec3(((floor((c+.5)/n*uRes.xy)+.5)*uRes.zw*2.-1.)*k*a.y,-a.y);
          float e=exp(-dot(q,q)*.32-abs(dot(Q-P,Nv))/(.012+z*.0025)-abs(a.y-z)/(.15+z*.06))*pow(saturate(dot(N,octDec(a.zw))),6.)+1e-5; s+=e*a.x; w+=e; }
        o=vec4(s/w); }`, { ...this.shared, tAO: t(), tDepth: t(), tPre: t() });

    // light scattered by the air, marched through the sky visibility volume (gives shafts and dark forest interior)
    const vol = { uVisTex: G.uVisTex, uSunVisTex: G.uSunVisTex, uGroundTex: G.uGroundTex, uVisRect: G.uVisRect, uGroundRect: G.uGroundRect, uVisH: G.uVisH, uSunDir: G.uSunDir, uSunCol: G.uSunCol, uCam: G.uCam, uFogDensity: G.uFogDensity, uFogHeight: G.uFogHeight, uFogCol: G.uFogCol, uFogBase: G.uFogBase, uShadowTex: G.uShadowTex, uShadowMat: G.uShadowMat, uShadowInfo: G.uShadowInfo, uShadowPx: G.uShadowPx };
    this.volume = new Pass('volume', `uniform sampler2D tDepth,uGroundTex; uniform highp sampler3D uVisTex,uSunVisTex; uniform highp sampler2DShadow uShadowTex; uniform mat4 uInvViewProj,uShadowMat[3]; uniform vec4 uVisRect,uGroundRect,uShadowInfo[3],uShadowPx; uniform float uVisH,uFrame,uFogDensity,uFogHeight,uFogBase; uniform vec3 uSunDir,uSunCol,uCam,uFogCol;
      void main(){ float d=textureLod(tDepth,uv,0.).r; vec4 q=uInvViewProj*vec4(vec3(uv,d)*2.-1.,1.); vec3 wp=q.xyz/q.w, rd=wp-uCam; float len=length(rd); rd/=len; if(d>=1.) len=900.; 
        float mu=dot(rd,uSunDir); float g=.62; float ph=.25/PI*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.8+.25/PI*.2;
        float L=min(len,150.); const int N=18; float T=1.; vec3 S=vec3(0.); float j=fract(ign(gl_FragCoord.xy)+uFrame*.61803); float t0=0.;
        for(int i=0;i<N;i++){ float f=(float(i)+1.)/float(N); float t1=L*f*f; float dt=t1-t0; float t=t0+dt*j; vec3 p=uCam+rd*t; vec2 g2=(p.xz-uGroundRect.xy)/uGroundRect.zw; float h=max(p.y-textureLod(uGroundTex,g2,0.).r,0.);
          float den=uFogDensity*mix(.10,1.,smoothstep(6.,55.,t))*(.35+.65*exp(-h/uFogHeight*2.))*exp(-max(p.y-uFogBase,0.)/140.); vec3 vc=vec3((p.xz-uVisRect.xy)/uVisRect.zw,sqrt(saturate(h/uVisH))); float sv=textureLod(uSunVisTex,vc,0.).r; float av=textureLod(uVisTex,vc,0.).a*2.;
          vec3 s1=(uShadowMat[1]*vec4(p,1.)).xyz; if(all(lessThan(abs(s1-.5),vec3(.48)))) sv=min(sv*1.6,1.)*textureLod(uShadowTex,vec3((clamp(s1.xy,.002,.998)*uShadowPx.w+uShadowInfo[1].xy)/uShadowPx.xy,s1.z-.002),0.);
          vec3 e=uSunCol*ph*sv*2.2+uFogCol*(.06+.94*av); float a=1.-exp(-den*dt); S+=T*a*e; T*=1.-a; t0=t1; }
        if(len>L){ float a=1.-exp(-uFogDensity*.55*(len-L)*exp(-max(uCam.y+rd.y*L-uFogBase,0.)/140.)/(1.+max(rd.y,0.)*18.)); S+=T*a*(uFogCol+uSunCol*ph*.7); T*=1.-a; }
        o=vec4(S,T); }`, { ...this.shared, ...vol, tDepth: t() });
    this.atmos = new Pass('atmos', `uniform sampler2D tCol,tVol,tDepth; uniform vec4 uRes; ${DEPTH}
      void main(){ vec3 c=textureLod(tCol,uv,0.).rgb; float z=linZ(textureLod(tDepth,uv,0.).r); vec2 hp=2.*uRes.zw; vec4 s=vec4(0.); float w=0.; vec2 b=(floor(uv/hp-.5)+.5)*hp; vec2 f=(uv-b)/hp;
        for(int k=0;k<4;k++){ vec2 k2=vec2(k&1,k>>1); vec2 q=b+k2*hp; float zq=linZ(textureLod(tDepth,q,0.).r); float wk=(k2.x>0.?f.x:1.-f.x)*(k2.y>0.?f.y:1.-f.y)+.01; wk*=1./(.02+abs(zq-z)/max(z,.1)); s+=textureLod(tVol,q,0.)*wk; w+=wk; } s/=w; o=vec4(c*s.a+s.rgb,1.); }`, { ...this.shared, tCol: t(), tVol: t(), tDepth: t() });

    this.taa = new Pass('taa', `uniform sampler2D tCol,tHist,tPre,tDepth; uniform vec4 uRes; uniform vec2 uOut,uJit; uniform float uReset;
      vec3 toY(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 fromY(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
      vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 itm(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),1e-4); }
      vec3 hist(vec2 u){ vec2 p=u*uOut, c=floor(p-.5)+.5, f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f); vec2 w12=w1+w2, p0=(c-1.)/uOut, p3=(c+2.)/uOut, p12=(c+w2/w12)/uOut;
        vec4 r=vec4(texture(tHist,vec2(p12.x,p0.y)).rgb,1.)*w12.x*w0.y+vec4(texture(tHist,vec2(p0.x,p12.y)).rgb,1.)*w0.x*w12.y+vec4(texture(tHist,p12).rgb,1.)*w12.x*w12.y+vec4(texture(tHist,vec2(p3.x,p12.y)).rgb,1.)*w3.x*w12.y+vec4(texture(tHist,vec2(p12.x,p3.y)).rgb,1.)*w12.x*w3.y; return max(r.rgb/r.a,0.); }
      void main(){ vec2 p=uv*uRes.xy+uJit; ivec2 ip=ivec2(floor(p)), mx=ivec2(uRes.xy)-1; vec3 sum=vec3(0.),m1=vec3(0.),m2=vec3(0.),mn=vec3(1e9),mxc=vec3(-1e9); float ws=0.,near=2.,wmax=0.; ivec2 np=ip;
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 q=clamp(ip+ivec2(x,y),ivec2(0),mx); vec3 c=toY(tm(texelFetch(tCol,q,0).rgb)); vec2 dl=vec2(ip+ivec2(x,y))+.5-p; float w=exp(-2.4*dot(dl,dl)); sum+=c*w; ws+=w; wmax=max(wmax,w); m1+=c; m2+=c*c; mn=min(mn,c); mxc=max(mxc,c); float z=texelFetch(tDepth,q,0).r; if(z<near){ near=z; np=q; } }
        vec3 cur=sum/ws; m1/=9.; m2/=9.; vec3 sd=sqrt(max(m2-m1*m1,0.)); vec2 vel=texelFetch(tPre,np,0).zw; vec2 hu=uv-vel; 
        if(uReset>.5||any(lessThan(hu,vec2(0.)))||any(greaterThan(hu,vec2(1.)))){ o=vec4(itm(max(fromY(cur),0.)),0.); return; }
        vec3 h=toY(tm(hist(hu))); float speed=length(vel*uOut); float gam=mix(1.35,.95,saturate(speed*.06)); vec3 lo=max(m1-sd*gam,mn), hi=min(m1+sd*gam,mxc); vec3 ce=.5*(lo+hi), ex=.5*(hi-lo)+1e-4, dv=(h-ce)/ex; float mv=max(abs(dv.x),max(abs(dv.y),abs(dv.z))); vec3 hc=mv>1.?ce+(h-ce)/mv:h;
        float a=mix(.055,.16,saturate(speed*.03))*mix(.45,1.,wmax); a=max(a,saturate(abs(hc.x-h.x)*.6)*.12); 
        float wc=a/(1.+cur.x), wh=(1.-a)/(1.+hc.x); vec3 r=(cur*wc+hc*wh)/(wc+wh); o=vec4(itm(max(fromY(r),0.)),1.); }`, { ...this.shared, tCol: t(), tHist: t(), tPre: t(), tDepth: t(), uOut: { value: new THREE.Vector2() }, uJit: { value: new THREE.Vector2() }, uReset: { value: 1 } });

    this.tileMax = new Pass('tilemax', `uniform sampler2D tPre; uniform vec2 uTiles; void main(){ vec2 best=vec2(0.); float bl=-1.; for(int y=0;y<6;y++) for(int x=0;x<6;x++){ vec2 v=textureLod(tPre,uv+((vec2(x,y)+.5)/6.-.5)/uTiles,0.).zw; float l=dot(v,v); if(l>bl){ bl=l; best=v; } } o=vec4(best,0.,1.); }`, { tPre: t(), uTiles: { value: new THREE.Vector2() } });
    this.neighMax = new Pass('neighmax', `uniform sampler2D tT; uniform vec2 uTiles; void main(){ vec2 best=vec2(0.); float bl=-1.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 v=textureLod(tT,uv+vec2(x,y)/uTiles,0.).xy; float l=dot(v,v); if(l>bl){ bl=l; best=v; } } o=vec4(best,0.,1.); }`, { tT: t(), uTiles: { value: new THREE.Vector2() } });
    this.mblur = new Pass('mblur', `uniform sampler2D tCol,tPre,tDepth,tN; uniform vec4 uRes; uniform vec2 uOut,uTiles,uJit; uniform float uShutter,uFrame; ${DEPTH}
      float cone(float d,float v){ return saturate(1.-d/max(v,1e-4)); } float cyl(float d,float v){ return 1.-smoothstep(.95*v,1.05*v,d); }
      void main(){ vec3 c0=textureLod(tCol,uv,0.).rgb; float n=fract(ign(gl_FragCoord.xy)+uFrame*.61803)-.5; vec2 vm=textureLod(tN,uv+vec2(n,ign(gl_FragCoord.yx+11.)-.5)*.6/uTiles,0.).xy*uShutter*uOut; float lm=length(vm); if(lm<.8){ o=vec4(c0,1.); return; } float cap=uOut.y*.042; if(lm>cap){ vm*=cap/lm; lm=cap; }
        // Depth and speed exist only at render size and are shifted by the jitter. Where something slow stands before the rushing background (the car), its share of the pixel is
        // taken from the four closest samples: the background is blurred on its own and the smooth edge of the finished picture is laid over it.
        vec2 pp=uv*uRes.xy+uJit-.5, fr=fract(pp); ivec2 ib=ivec2(floor(pp)), mx=ivec2(uRes.xy)-1; float zc=-1., lc=.5, lz[4], lv[4], lw[4], cov=0.;
        for(int i=0;i<4;i++){ ivec2 e=ivec2(i&1,i>>1), q=clamp(ib+e,ivec2(0),mx); lw[i]=(e.x==1?fr.x:1.-fr.x)*(e.y==1?fr.y:1.-fr.y); lz[i]=linZ(texelFetch(tDepth,q,0).r); lv[i]=length(texelFetch(tPre,q,0).zw*uShutter*uOut); if(lz[i]>zc){ zc=lz[i]; lc=lv[i]; } }
        for(int i=0;i<4;i++) if(lz[i]<zc*.93&&lv[i]<lc*.6) cov+=lw[i];
        lc=clamp(lc,.5,cap); float w=1./max(lc,1.)*1.2; vec3 s=c0*w; const int N=MB_TAPS;
        for(int i=0;i<N;i++){ float t=mix(-1.,1.,(float(i)+n+1.)/float(N+1)); vec2 off=vm*t*.5; vec2 q=uv+off/uOut; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) continue; float dl=length(off); float zs=linZ(textureLod(tDepth,q,0.).r); float ls=clamp(length(textureLod(tPre,q,0.).zw*uShutter*uOut),.5,cap)*.5; float lcc=lc*.5; float k=max(.04*zc,.05);
          float f=saturate(1.-(zs-zc)/k), b=saturate(1.-(zc-zs)/k); float a=f*cone(dl,ls)+b*cone(dl,lcc)+cyl(dl,ls)*cyl(dl,lcc)*2.; w+=a; s+=a*textureLod(tCol,q,0.).rgb; }
        o=vec4(mix(s/w,c0,saturate(cov*1.5)),1.); }`, { ...this.shared, uJit: this.taa.u.uJit, tCol: t(), tPre: t(), tDepth: t(), tN: t(), uOut: { value: new THREE.Vector2() }, uTiles: { value: new THREE.Vector2() }, uShutter: { value: 0.5 } }, { defines: { MB_TAPS: 18 } });

    this.dof = new Pass('dof', `uniform sampler2D tCol,tDepth; uniform vec2 uOut; uniform float uFocus,uAperture,uFrame; ${DEPTH}
      float coc(float z){ return clamp(uAperture*(z-uFocus)/max(z,.05)*uOut.y*.012,-uOut.y*.02,uOut.y*.02); }
      void main(){ float z=linZ(textureLod(tDepth,uv,0.).r), c=coc(z); vec3 s=textureLod(tCol,uv,0.).rgb; float w=1.; const int N=48; float rot=ign(gl_FragCoord.xy)*6.283; float R=uOut.y*.02;
        for(int i=0;i<N;i++){ float r=sqrt((float(i)+.5)/float(N)), a=float(i)*2.39996+rot; vec2 off=vec2(cos(a),sin(a))*r*R; vec2 q=uv+off/uOut; float zs=linZ(textureLod(tDepth,q,0.).r), cs=coc(zs); float ac=abs(cs); if(zs>z) ac=min(ac,abs(c)*1.2); float k=smoothstep(r*R-1.,r*R+1.,ac); k/=max(ac*ac*.12,1.); vec3 sc=textureLod(tCol,q,0.).rgb; s+=min(sc,vec3(24.))*k*6.; w+=k*6.; } o=vec4(s/w,1.); }`, { ...this.shared, tCol: t(), tDepth: t(), uOut: { value: new THREE.Vector2() }, uFocus: { value: 5 }, uAperture: { value: 1 } });

    this.down = new Pass('down', `uniform sampler2D tS; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 q){ vec3 c=textureLod(tS,uv+q*uPx,0.).rgb; return min(c,vec3(40.)); }
      void main(){ vec3 a=s(vec2(-1,-1)),b=s(vec2(1,-1)),c=s(vec2(-1,1)),d=s(vec2(1,1)),e=s(vec2(0)); vec3 r; if(uFirst>.5){ float wa=1./(1.+luma(a)),wb=1./(1.+luma(b)),wc=1./(1.+luma(c)),wd=1./(1.+luma(d)),we=1./(1.+luma(e)); r=(a*wa+b*wb+c*wc+d*wd+e*we*2.)/(wa+wb+wc+wd+we*2.); } else r=(a+b+c+d)*.2+e*.2; o=vec4(r,1.); }`, { tS: t(), uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = new Pass('up', `uniform sampler2D tS,tB; uniform vec2 uPx; uniform float uMix; void main(){ vec3 r=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) r+=textureLod(tS,uv+vec2(x,y)*uPx,0.).rgb*(x==0?2.:1.)*(y==0?2.:1.)/16.; o=vec4(mix(textureLod(tB,uv,0.).rgb,r,uMix),1.); }`, { tS: t(), tB: t(), uPx: { value: new THREE.Vector2() }, uMix: { value: 0.62 } });
    this.expo = new Pass('expo', `uniform sampler2D tS,tPrev; uniform float uRate; void main(){ float s=0.,w=0.; for(int y=0;y<12;y++) for(int x=0;x<12;x++){ vec2 q=(vec2(x,y)+.5)/12.; float k=exp(-dot(q-vec2(.5,.45),q-vec2(.5,.45))*3.5); s+=k*log2(max(luma(textureLod(tS,q,0.).rgb),1e-4)); w+=k; } float l=s/w; float p=texelFetch(tPrev,ivec2(0),0).r; o=vec4(uRate>=1.?l:mix(p,l,uRate)); }`, { tS: t(), tPrev: t(), uRate: { value: 1 } });

    this.final = new Pass('final', `uniform sampler2D tCol,tBloom,tExpo; uniform vec2 uOut; uniform float uFrame,uBloom,uExposure,uAuto,uGrain,uVig,uSharp,uSat,uCon,uFade; uniform vec3 uTintLo,uTintHi;
      const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      const mat3 AI=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
      vec3 agx(vec3 c){ c=A*max(c,0.); c=clamp(log2(max(c,1e-10)),-12.47393,4.026069); c=(c+12.47393)/16.5; vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
        float l=luma(c); c=pow(max(c,0.),vec3(1.12*uCon)); c=mix(vec3(luma(c)),c,1.28*uSat); return clamp(AI*c,0.,1.); }
      float ex; vec3 g(vec2 q){ return agx(textureLod(tCol,q,0.).rgb*ex); }
      void main(){ ex=uExposure*exp2(-(texelFetch(tExpo,ivec2(0),0).r+2.6)*uAuto); vec2 px=1./uOut; vec3 raw=textureLod(tCol,uv,0.).rgb; vec3 bl=textureLod(tBloom,uv,0.).rgb; vec3 c=agx(mix(raw,bl,uBloom)*ex);
        if(uSharp>0.){ vec3 n=g(uv+vec2(0,px.y)),s=g(uv-vec2(0,px.y)),e=g(uv+vec2(px.x,0)),w=g(uv-vec2(px.x,0)); vec3 mn=min(c,min(min(n,s),min(e,w))),mx=max(c,max(max(n,s),max(e,w))); vec3 am=sqrt(saturate(min(mn,1.-mx)/max(mx,1e-3))); float k=-uSharp*.19*min(am.r,min(am.g,am.b)); c=saturate((c+(n+s+e+w)*k)/(1.+4.*k)); }
        float l=luma(c); c*=mix(uTintLo,uTintHi,smoothstep(0.,.75,l));
        vec2 q=(uv-.5)*vec2(uOut.x/uOut.y,1.)/1.2; c*=1.-uVig*smoothstep(.12,1.05,dot(q,q)*1.35);
        float gn=hash12(gl_FragCoord.xy+fract(uFrame*.7548)*431.)+hash12(gl_FragCoord.xy*1.3+fract(uFrame*.569)*217.)-1.; c+=gn*uGrain*(1.-l*.75)*.7; c*=uFade; o=vec4(c+(hash12(gl_FragCoord.xy+.5)-.5)/255.,1.); }`,
    { tCol: t(), tBloom: t(), tExpo: t(), uOut: { value: new THREE.Vector2() }, uFrame: G.uFrame, uBloom: { value: 0.04 }, uExposure: { value: 1 }, uAuto: { value: 0.5 }, uGrain: { value: 0.03 }, uVig: { value: 0.3 }, uSharp: { value: 0.3 }, uSat: { value: 1 }, uCon: { value: 1 }, uFade: { value: 1 }, uTintLo: { value: new THREE.Vector3(1, 1, 1) }, uTintHi: { value: new THREE.Vector3(1, 1, 1) } });
    this.exp = [rt(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), rt(1, 1, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })]; this.ei = 0;
  }
  resize(w, h, W, H) { // internal and output size
    for (const k of ['rAO', 'rAO2', 'rVol', 'rAtm', 'rTile', 'rNeigh', 'rMB', 'rDof']) this[k]?.dispose(); this.hist?.forEach(r => r.dispose()); this.mips?.forEach(m => { m.a.dispose(); m.b.dispose(); });
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), R = { format: THREE.RedFormat, type: THREE.UnsignedByteType };
    this.rAO = rt(hw, hh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.rAO2 = rt(w, h, R); this.rVol = rt(hw, hh); this.rAtm = rt(w, h); this.hist = [rt(W, H), rt(W, H)]; this.hi = 0; this.reset = true;
    const tw = Math.ceil(W / 24), th = Math.ceil(H / 24), N = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.rTile = rt(tw, th, N); this.rNeigh = rt(tw, th, N); this.rMB = rt(W, H); this.rDof = rt(W, H);
    this.mips = []; let mw = W / 2, mh = H / 2; for (let i = 0; i < 6 && mh > 6; i++) { this.mips.push({ a: rt(mw, mh), b: rt(mw, mh) }); mw /= 2; mh /= 2; }
    this.taa.u.uOut.value.set(W, H); this.mblur.u.uOut.value.set(W, H); this.dof.u.uOut.value.set(W, H); this.final.u.uOut.value.set(W, H); this.tileMax.u.uTiles.value.set(tw, th); this.neighMax.u.uTiles.value.set(tw, th); this.mblur.u.uTiles.value.set(tw, th);
  }
}
