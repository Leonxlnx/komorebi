// Sky visibility volume: for every point of the world (2 m grid, 12 heights above ground) how much open sky is seen and from where (L1 SH),
// plus how much sunlight gets through the canopy. This gives the forest its light: bright lane, dark interior.
import * as THREE from 'three';
import { G } from './globals.js';
import { Pass } from './pass.js';

const N = 512, LAYERS = 12, DLAYERS = 18, HMAX = 36;
export class SkyVisibility {
  constructor() {
    const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
    const mk = (d, format) => { const t = new THREE.WebGL3DRenderTarget(N, N, d, { ...o, format, type: THREE.UnsignedByteType }); t.texture.wrapR = THREE.ClampToEdgeWrapping; t.texture.colorSpace = THREE.NoColorSpace; return t; };
    this.density = mk(DLAYERS, THREE.RedFormat); this.vis = mk(LAYERS, THREE.RGBAFormat); this.sun = mk(LAYERS, THREE.RedFormat);
    G.uVisTex.value = this.vis.texture; G.uSunVisTex.value = this.sun.texture; G.uVisH.value = HMAX;
    const common = `uniform sampler3D tD; uniform highp sampler2D uGroundTex; uniform sampler2D uLaneTex; uniform vec4 uVisRect,uGroundRect; uniform float uLayer; uniform vec3 uSunDir;
      float gh(vec2 p){ return texture(uGroundTex,(p-uGroundRect.xy)/uGroundRect.zw).r; }
      float dens(vec3 p,out float below){ float h=p.y-gh(p.xz); below=h; vec2 q=(p.xz-uVisRect.xy)/uVisRect.zw; if(h>${HMAX}.) return 0.;
        float lane=smoothstep(-1.5,4.5,texture(uLaneTex,(p.xz-uGroundRect.xy)/uGroundRect.zw).r*32.-8.); // crowns leave a gap of light above the lanes
        return texture(tD,vec3(q,h/${HMAX}.)).r*mix(.12,1.,lane); }`;
    const u = { tD: { value: this.density.texture }, uGroundTex: G.uGroundTex, uLaneTex: G.uLaneTex, uVisRect: G.uVisRect, uGroundRect: G.uGroundRect, uLayer: { value: 0 }, uSunDir: G.uSunDir };
    this.visPass = new Pass('skyvis', `${common}
      void main(){ vec2 xz=uVisRect.xy+uv*uVisRect.zw; float w=(uLayer+.5)/${LAYERS}.; float h=max(${HMAX}.*w*w,.35); vec3 p=vec3(xz.x,gh(xz)+h,xz.y);
        vec4 sum=vec4(0.); const int D=36;
        for(int i=0;i<D;i++){ float y=(float(i)+.5)/float(D), a=float(i)*2.399963, r=sqrt(1.-y*y); vec3 d=vec3(cos(a)*r,y,sin(a)*r);
          float T=1.,t=.6; for(int k=0;k<13;k++){ float st=.55+t*.3; t+=st; float b; float e=dens(p+d*(t-st*.5),b); T*=exp(-e*st); if(b<-.3) T*=exp(-st*2.); if(p.y+d.y*t>gh(p.xz)+70.) break; }
          sum+=vec4(d*T,T*.5); }
        sum/=float(D); o=vec4(sum.xyz*.5+.5,sum.w); }`, u);
    this.sunPass = new Pass('sunvis', `${common}
      void main(){ vec2 xz=uVisRect.xy+uv*uVisRect.zw; float w=(uLayer+.5)/${LAYERS}.; float h=max(${HMAX}.*w*w,.3); vec3 p=vec3(xz.x,gh(xz)+h,xz.y);
        float T=1.,t=.3; float len=min(150.,(${HMAX}.+20.)/max(uSunDir.y,.08)); for(int k=0;k<40;k++){ float st=len/40.; float b; float e=dens(p+uSunDir*(t+st*.5),b); T*=exp(-e*st*.9); if(b<-.6) T*=exp(-st*1.5); t+=st; }
        o=vec4(T); }`, u);
  }
  /** crowns: Float32Array, 7 per crown: x, z, centre height above ground, radius, half height, density (1/m), unused */
  bake(renderer, crowns) {
    const n = crowns.length / 7, g = new THREE.InstancedBufferGeometry(); g.instanceCount = n;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    const ib = new THREE.InstancedInterleavedBuffer(crowns, 7); g.setAttribute('a', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('b', new THREE.InterleavedBufferAttribute(ib, 3, 4));
    const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      uniforms: { uVisRect: G.uVisRect, uH: { value: 0 } },
      vertexShader: 'in vec3 position; in vec4 a; in vec3 b; uniform vec4 uVisRect; uniform float uH; out vec2 q; out float d; void main(){ q=position.xy; float y=(uH-a.z)/b.x; float s=1.-y*y; d=b.y; float r=a.w*sqrt(max(s,0.)); if(s<=0.) r=0.; vec2 p=(a.xy+position.xy*(r+(r>0.?1.:0.))-uVisRect.xy)/uVisRect.zw*2.-1.; gl_Position=vec4(p,0.,1.); }',
      fragmentShader: 'precision highp float; in vec2 q; in float d; out vec4 o; void main(){ float r=dot(q,q); if(r>1.) discard; o=vec4(d*(1.-r*r*.6)); }' });
    const s = new THREE.Scene(), mesh = new THREE.Mesh(g, m), c = new THREE.Camera(); mesh.frustumCulled = false; s.add(mesh);
    for (let i = 0; i < DLAYERS; i++) { m.uniforms.uH.value = ((i + 0.5) / DLAYERS) * HMAX; renderer.setRenderTarget(this.density, i); renderer.setClearColor(0, 0); renderer.clear(); if (n) renderer.render(s, c); }
    g.dispose(); m.dispose();
    for (let i = 0; i < LAYERS; i++) { this.visPass.u.uLayer.value = i; this.visPass.render(renderer, this.vis, i); }
    this.bakeSun(renderer);
  }
  bakeSun(renderer) { for (let i = 0; i < LAYERS; i++) { this.sunPass.u.uLayer.value = i; this.sunPass.render(renderer, this.sun, i); } }
}
