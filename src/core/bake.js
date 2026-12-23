// Bakes real geometry into texture arrays (leaf cards, litter, bark, impostors). Everything is modelled in code first, then photographed.
//   layer content = three.js Object3D whose meshes use bakeMaterial(), seen by an orthographic camera
//   color:  sRGB RGBA8, rgb = albedo (bled outwards behind cut-outs), a = coverage
//   normal: RGBA8, rg = tangent space normal xy (camera right / up), b = height (0 far plane .. 1 near plane) or free, a = ambient occlusion or free
import * as THREE from 'three';
import { COMMON } from './glsl.js';
import { Pass } from './pass.js';

const uMode = { value: 0 };
/** glsl: void bake(inout Bake b) with b.albedo, b.normal (object space, defaults to the mesh normal), b.alpha, b.extraB (<0 keeps height), b.ao. Reads vPos, vNrm, vUv, vColor. */
export function bakeMaterial(glsl = 'void bake(inout Bake b){ b.albedo=vColor.rgb; }', { uniforms = {}, uniformsGLSL = '', side = THREE.DoubleSide, vertex = '' } = {}) {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side, toneMapped: false, uniforms: { uMode, ...uniforms }, vertexShader: `precision highp float; in vec3 position,normal; in vec2 uv; in vec4 color; uniform mat4 modelViewMatrix,projectionMatrix,modelMatrix,viewMatrix; out vec3 vPos,vNrm,vWn; out vec2 vUv; out vec4 vColor; ${COMMON}${uniformsGLSL}${vertex || 'void displace(inout vec3 p,inout vec3 n){}'}
    void main(){ vec3 p=position,n=normal; displace(p,n); vPos=(modelMatrix*vec4(p,1.)).xyz; vWn=n; vUv=uv; vColor=color; vNrm=mat3(modelMatrix)*n; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `precision highp float; precision highp sampler2D; precision highp sampler2DArray; in vec3 vPos,vNrm,vWn; in vec2 vUv; in vec4 vColor; uniform int uMode; uniform mat4 viewMatrix; layout(location=0) out vec4 o; ${COMMON}
    struct Bake { vec3 albedo; vec3 normal; float alpha; float extraB; float ao; }; ${uniformsGLSL} ${glsl}
    void main(){ Bake b; b.albedo=vec3(.5); b.normal=normalize(vNrm); b.alpha=1.; b.extraB=-1.; b.ao=1.; bake(b); if(b.alpha<.5) discard; vec3 n=normalize(mat3(viewMatrix)*b.normal); if(n.z<0.) n=-n; if(uMode==0) o=vec4(b.albedo,1.); else o=vec4(n.xy*.5+.5,b.extraB<0.?1.-gl_FragCoord.z:b.extraB,b.ao); }` });
}
/** Fills missing attributes so every geometry works with bakeMaterial. */
export function prepareForBake(geo) { const n = geo.attributes.position.count; if (!geo.attributes.normal) geo.computeVertexNormals(); if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); const c = geo.attributes.color; if (!c || c.itemSize !== 4) { const a = new Float32Array(n * 4).fill(1); if (c) for (let i = 0; i < n; i++) { a[i * 4] = c.getX(i); a[i * 4 + 1] = c.getY(i); a[i * 4 + 2] = c.getZ(i); } geo.setAttribute('color', new THREE.BufferAttribute(a, 4)); } return geo; }

const resolveFrag = `uniform sampler2D tS,tC; uniform float uBleed,uSS; uniform int uIsColor; void main(){ vec2 px=1./vec2(textureSize(tS,0)); vec4 s=vec4(0.); float cov=0.; int n=int(uSS);
  for(int y=0;y<n;y++) for(int x=0;x<n;x++){ vec2 q=uv+(vec2(x,y)-float(n-1)*.5)*px; float c=textureLod(tC,q,0.).a; vec4 v=textureLod(tS,q,0.); s+=vec4(v.rgb,uIsColor==1?1.:v.a)*c; cov+=c; }
  float a=cov/float(n*n); vec4 r=s/max(cov,1e-4);
  if(cov<.5&&uBleed>0.){ vec4 t=vec4(0.); float w=0.; for(int k=1;k<=10;k++){ float rad=uBleed*float(k)/10.; for(int j=0;j<12;j++){ float an=6.28318*(float(j)+.5*float(k&1))/12.; vec2 q=uv+vec2(cos(an),sin(an))*rad*px*uSS; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) continue; float c=textureLod(tC,q,0.).a; vec4 v=textureLod(tS,q,0.); t+=v*c; w+=c; } if(w>1.) break; } if(w>0.) r=t/w; else r=uIsColor==1?vec4(.05,.06,.03,0.):vec4(.5,.5,0.,1.); }
  o=uIsColor==1?vec4(r.rgb,a):r; }`;

/**
 * bakeArray(renderer, { width, height, layers, ss: 3, bleed: 24 (pixels), wrap: false, background: null, layer(i) -> { object, camera } }) -> { color, normal } as sampler2DArray textures with mipmaps
 */
export function bakeArray(renderer, { width, height, layers, ss = 3, bleed = 24, wrap = false, anisotropy = 8, layer }) {
  const big = (srgb) => { const t = new THREE.WebGLRenderTarget(width * ss, height * ss, { type: srgb ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true }); return t; };
  const b0 = big(true), b1 = big(false);
  const arr = srgb => { const t = new THREE.WebGLArrayRenderTarget(width, height, layers, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); const x = t.texture; x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; x.wrapS = x.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; x.anisotropy = anisotropy; return t; };
  const color = arr(true), normal = arr(false), scene = new THREE.Scene();
  const res = new Pass('bakeResolve', resolveFrag, { tS: { value: null }, tC: { value: b0.texture }, uBleed: { value: bleed }, uSS: { value: ss }, uIsColor: { value: 1 } });
  const old = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
  for (let i = 0; i < layers; i++) {
    const { object, camera } = layer(i); scene.clear(); scene.add(object); scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    renderer.setClearColor(0, 0); for (const [m, t] of [[0, b0], [1, b1]]) { uMode.value = m; renderer.setRenderTarget(t); renderer.clear(true, true, false); renderer.render(scene, camera); }
    const last = i === layers - 1; color.texture.generateMipmaps = normal.texture.generateMipmaps = last;
    res.u.tS.value = b0.texture; res.u.uIsColor.value = 1; res.render(renderer, color, i); res.u.tS.value = b1.texture; res.u.uIsColor.value = 0; res.render(renderer, normal, i);
  }
  renderer.setClearColor(old, oldA); renderer.setRenderTarget(null); b0.dispose(); b1.dispose(); res.material.dispose();
  return { color: color.texture, normal: normal.texture };
}
/** Orthographic camera looking down -Z (card space) or straight down (ground space). */
export function bakeCamera(w, h, { down = false, near = 0, far = 1, x = 0, y = 0 } = {}) {
  const c = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0, far - near); if (down) { c.position.set(x, far, y); c.up.set(0, 0, -1); c.lookAt(x, near, y); } else { c.position.set(x, y, far); c.lookAt(x, y, near); } return c;
}
/** GLSL for materials that use baked arrays. */
export const BAKE_GLSL = /* glsl */`
float mipAlpha(float a,vec2 uv,vec2 size){ vec2 dx=dFdx(uv*size),dy=dFdy(uv*size); float m=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); return a*(1.+m*.22); }
vec3 cardNormal(vec2 rg,vec3 N,vec3 T,float strength){ vec2 t=(rg*2.-1.)*strength; vec3 B=normalize(cross(N,T)); return normalize(N*sqrt(max(1.-dot(t,t),.05))+normalize(T)*t.x+B*t.y); }
`;
