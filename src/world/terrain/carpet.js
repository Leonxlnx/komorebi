// The loose top of the leaf litter as real geometry. The world is a grid of small cells; a cell is one instance that carries many
// leaves. Place, kind, colour and curl of a leaf come from a hash in the vertex shader, and the masks decide there whether it exists.
// The CPU only picks the visible cells and their level, so thousands of leaves cost next to nothing.
import * as THREE from 'three';
import { BAKE_GLSL } from '../../core/bake.js';
import { COMMON } from '../../core/glsl.js';
import { G } from '../../core/globals.js';
import { LAYER } from '../../core/layers.js';
import { applyMaterial, createMaterial } from '../../core/material.js';
import { LAYER_OF, LEAVES, PATTERN, TINTS } from './leaves.js';
import { ON_MESH } from './mesh.js';
import { MAPLE_WAY } from './surface.js';

const CELL = 0.5, DENSE = 36, SPARSE = 8, REACH = 20, MOST = 1.6, SPARSE_BELOW = 0.2, FADE = 7.6; // contact shade ends at FADE metres
// Leaf number n of N is drawn up to REACH * (1 - THIN * n / N) metres: the carpet thins out with distance, leaf by leaf.
const THIN = 0.62;

/** 64 entries in which every value appears as often as its weight says, for a pick with one hash. */
const table = list => { const sum = list.reduce((a, e) => a + e[1], 0), out = []; let c = 0; for (const [v, w] of list) { c += w; while (out.length < Math.round(c / sum * 64)) out.push(v); } return `int[64](${out.join(',')})`; };
const L = id => LAYER_OF[id], NAMES = Object.keys(TINTS), P = id => NAMES.indexOf(id);
const KINDS = table([['konara', 7], ['buna', 1.4], ['momiji', 2.8], ['sakura', 3.4], ['kuri', 5.5], ['hoo', 0.5], ['katsura', 0.5], ['konaraOld', 5.5], ['bunaOld', 1.2], ['momijiOld', 1.8], ['sakuraOld', 2.8], ['piece', 2], ['lace', 0.5]].map(([k, w]) => [L(k), w]));
const COLOURS = table([['tan', 3.6], ['orange', 2.4], ['rust', 5.0], ['brown', 5.0], ['pale', 1.2], ['ochre', 0.8], ['grey', 0.4], ['dark', 3.8]].map(([k, w]) => [P(k), w]));

const LEAF = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uMaskTex; uniform sampler2D uExtraTex; uniform vec4 uWorld; uniform float uReach;
${MAPLE_WAY}
const int KINDS[64]=${KINDS}; const int COLOURS[64]=${COLOURS}; const vec2 SIZES[${LEAVES.length}]=vec2[${LEAVES.length}](${LEAVES.map(l => `vec2(${l.size},${l.half})`).join(',')}); // length, half width
struct Leaf { vec2 at; vec4 h,g; float layer,size,half_,share,lane,grow,fall; }; // fall: colour of a fresh maple leaf, negative for a brown one
// Leaf n of the cell around c. grow is 0 where the forest has none, and shrinks to 0 at the end of its reach.
Leaf leafAt(vec3 c,float n,float N){
  Leaf l; vec2 id=floor(c.xz/${CELL})+vec2(n*19.19,n*7.37); l.h=vec4(hash32(id),0.); l.g=vec4(hash32(id+91.7),0.); vec3 k=hash32(id*1.37+5.1); l.h.w=k.x; l.g.w=k.y; l.at=c.xz+(l.h.xy-.5)*${CELL};
  vec2 uv=(l.at-uWorld.xy)*uWorld.z; vec4 r=textureLod(uMaskTex,vec3(uv,0.),0.),m=textureLod(uMaskTex,vec3(uv,1.),0.),e=textureLod(uExtraTex,uv,0.); float edge=r.a*32.-8., heap=.4+1.*vnoise(l.at*.62);
  float lane=.010+.70*m.r*(1.-r.b)*smoothstep(-2.6,-.3,edge), wood=.06+.94*m.r; l.lane=smoothstep(.35,.6,r.r); l.share=mix(wood,lane,l.lane)*heap*step(e.b,.4);
  bool spray=l.g.w<e.g*.8-.12; if(spray) l.share*=.45; l.layer=spray?13.+floor(l.h.z*2.99):float(KINDS[int(l.h.z*63.99)]);
  vec2 fall=mapleLitter(l.at,edge); l.fall=-1.; if(!spray&&fract(l.h.w*7.7)<fall.x*.82){ l.fall=saturate(fall.y+(l.g.z-.5)*.62+.04); if(l.g.z<.7) l.layer=${L('momiji').toFixed(1)}; } vec2 z=SIZES[int(l.layer)]; l.size=z.x*(.85+.6*l.g.x); l.half_=z.y;
  float far=uReach*(1.-${THIN}*(n+.5)/N); l.grow=k.z*N/${DENSE.toFixed(1)}<l.share?1.-smoothstep(far*.84,far,distance(vec3(l.at.x,c.y,l.at.y),uCam)):0.; return l; }`;

const VERTEX = /* glsl */`${ON_MESH}
vec3 vertexWorld(vec3 wp,Vertex v,float t){ if(wp!=v.origin) wp.y=meshHeight(wp.xz)+wp.y-v.origin.y; return wp; }
// Same sheet as leafSheet() in shapes.js. b: bend along the midrib, roll across it, twist, crease
vec3 sheet(float u,float s,vec4 b,float ph){ float k=abs(b.x)<.05?.05:b.x, rr=b.y*(.55+.9*s), r=abs(rr)<.05?.05:rr, phi=k*(s-.45);
  float a=sin(r*u)/r, h=(1.-cos(r*u))/r+b.w*abs(u)+.045*(sin(s*8.3+ph)*cos(u*9.1+ph*1.7)*.5+sin(s*15.7+u*13.1+ph*2.3)*.3), tw=b.z*(s-.45), ca=cos(tw), sa=sin(tw); vec2 c=vec2(a*ca-h*sa,a*sa+h*ca);
  return vec3(c.x,(1.-cos(phi))/k+cos(phi)*c.y,sin(phi)/k-sin(phi)*c.y); }
void vertexObject(inout Vertex v){
  Leaf l=leafAt(v.origin,v.col.x,LEAVES_PER_CELL); if(l.grow<=0.){ v.pos=vec3(0.); vLayer=0.; vTint=vec3(0.); vLift=0.; return; }
  bool spray=l.layer>12.5; vec4 h=l.h,g=l.g; float ph=g.y*6.283; vec4 b=vec4((h.w+g.z-1.)*2.4,(fract(g.y*7.3)<.76?1.:-.7)*(.22+1.35*g.z*g.z)/l.half_,(fract(h.w*13.7)-.5)*2.2,0.); b.w=sign(b.y)*.6*fract(g.x*9.1); if(spray) b*=vec4(.6,.12,.6,0.);
  float u=(v.uv.x*2.-1.)*l.half_, s=v.uv.y; v.uv.x=clamp(u+.5,.002,.998); const float e=.04; vec3 p=sheet(u,s,b,ph), pu=sheet(u+e,s,b,ph)-p, ps=sheet(u,s+e,b,ph)-p, n=normalize(cross(ps,pu));
  // Most leaves lie, some stand on their edge against their neighbours.
  float yaw=ph+h.x*6.283, stand=fract(h.y*31.)<.16*smoothstep(.3,.7,l.share)?.9:.2, ly=(fract(h.x*17.)-.5)*2.; vec3 up=normalize(vec3((fract(h.y*23.)-.5)*2.*stand,1.,ly*stand)), z=vec3(sin(yaw),0.,cos(yaw)); z=normalize(z-up*dot(up,z)); mat3 R=mat3(cross(up,z),up,z);
  float w=l.half_*.75, low=min(min(sheet(w,.25,b,ph).y,sheet(-w,.25,b,ph).y),min(min(sheet(w*.8,.85,b,ph).y,sheet(-w*.8,.85,b,ph).y),0.)), sink=(stand>.5?.14:.01)-low; // the lowest edge touches the soil
  vec3 q=R*(p*l.size*l.grow); q.y+=(sink*l.size+.004+.0004*distance(v.origin,uCam)+.022*fract(h.z*37.)*smoothstep(.35,.9,l.share))*l.grow;
  v.pos=vec3(l.at.x-v.origin.x,0.,l.at.y-v.origin.z)+q; v.nrm=R*n; v.tan=vec4(R*normalize(pu),1.); vLayer=l.layer; vLift=q.y;
  vec3 c=uTints[spray?(fract(h.w*5.)<.7?${P('rust')}:${P('brown')}):COLOURS[int(g.x*63.99)]]*mix(.38,1.22,fract(g.w*11.))*vec3(1.+(h.w-.5)*.18,1.,1.-(h.w-.5)*.18)*mix(.70,1.,max(l.lane,smoothstep(.08,.55,l.share))); c=mix(vec3(dot(c,vec3(.2126,.7152,.0722)))*vec3(1.05,.99,.95),c,.84)*vec3(1.12,1.03,1.0); if(l.fall>=0.) c=fallColour(l.fall)*mix(.62,1.25,fract(g.w*11.)); vTint=c/(1.+max(c-.12,0.)*1.5)/${PATTERN}; vLift+=l.lane*.02; }`;

const ALPHA = 'float alphaAt(){ return mipAlpha(texture(tLeafC,vec3(vUV,vLayer)).a,vUV,vec2(256.)); }';
const SURFACE = /* glsl */`
void surface(inout Surface s){ vec4 c=texture(tLeafC,vec3(vUV,vLayer),uMip), n=texture(tLeafN,vec3(vUV,vLayer),uMip); vec3 N=normalize(vN); bool back=!gl_FrontFacing; if(back) N=-N;
  float up=saturate(vLift/.034); s.albedo=c.rgb*vTint*(back?vec3(1.12,1.1,1.08):vec3(1.))*mix(.56,1.18,smoothstep(.05,.95,up)); // rims that curl up are dry and light, what lies on the soil is damp
  s.normal=cardNormal(vec2(n.r,1.-n.g),N,normalize(vTan.xyz),back?-.7:1.); s.roughness=.9; s.f0=.025;
  s.ao=mix(back?.24:.36,1.,up); }`; // no light through the blade: the core would treat it like a leaf deep in a crown

// Soft darkness below each leaf. Multiplies what is already there, before the air pass.
const CONTACT_VERT = /* glsl */`in vec3 position; in vec4 color; in vec4 iA,iB; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D uGroundTex; uniform vec4 uGroundRect; uniform vec3 uCam; out vec2 q; out float vA;
${ON_MESH}`;
const CONTACT_MAIN = /* glsl */`void main(){ Leaf l=leafAt(iA.xyz,color.x,LEAVES_PER_CELL); float yaw=l.g.y*6.283+l.h.x*6.283,c=cos(yaw),s=sin(yaw); q=position.xz; vec2 o=position.xz*vec2(l.half_*1.35,.54)*l.size*l.grow+vec2(0.,.05*l.size), p=l.at+vec2(o.x*c+o.y*s,-o.x*s+o.y*c); float d=distance(iA.xyz,uCam);
  vA=l.grow*.62*(1.-smoothstep(FADE*.55,FADE,d)); gl_Position=projectionMatrix*viewMatrix*vec4(p.x,meshHeight(p)+.0012+d*.0002,p.y,1.); }`;
const CONTACT_FRAG = 'precision highp float; in vec2 q; in float vA; layout(location=0) out vec4 o; void main(){ float a=max(0.,1.-dot(q,q)); o=vec4(vec3(1.-a*a*vA),1.); }';

/** count leaves of nu x nv quads in one geometry. The number of the leaf sits in the colour. */
function leaves(count, nu, nv) {
  const pos = [], uv = [], col = [], idx = [], W = nu + 1;
  for (let n = 0; n < count; n++) {
    const v = pos.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(i / nu * 2 - 1, 0, j / nv * 2 - 1); uv.push(Math.min(0.998, Math.max(0.002, i / nu)), j / nv); col.push(n, 0, 0, 0); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = v + j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); return g;
}

export class Carpet {
  /** makeList: the draw list class of the debris. masks: uniforms { uMaskTex, uExtraTex, uWorld }. */
  constructor(engine, List, { heightAt, maskAt, half, leaves: atlas, masks }) {
    Object.assign(this, { engine, heightAt, maskAt, half }); this.uReach = { value: REACH }; const n = this.side = Math.ceil(REACH * MOST / CELL) * 2 + 2; this.key = new Int32Array(n * n).fill(-1); this.kind = new Uint8Array(n * n); this.y = new Float32Array(n * n); this.m = {};
    // levels: leaves drawn, quads per leaf, end of the range in metres
    const levels = { leaf: [DENSE, [[36, 4, 4, 2.4, 80], [36, 2, 3, 4.6, 130], [36, 2, 2, 7.6, 240], [24, 2, 1, 11.8, 420], [12, 2, 1, REACH, 1200]]], stray: [SPARSE, [[8, 4, 6, 3, 90], [8, 2, 3, 7.6, 300], [6, 2, 1, REACH, 1400]]] };
    this.kinds = Object.entries(levels).map(([name, [per, lods]]) => {
      const shared = { ...masks, uReach: this.uReach }, defines = { LEAVES_PER_CELL: per.toFixed(1) };
      const mat = createMaterial({ name, scatter: true, side: 'double', attrs: ['uv', 'color'], varyings: 'flat vec3 vTint; flat float vLayer; float vLift;', uniforms: { ...shared, tLeafC: { value: atlas.color }, tLeafN: { value: atlas.normal }, uTints: { value: Object.values(TINTS).map(t => new THREE.Vector3(...t)) } }, uniformsGLSL: 'precision highp sampler2DArray; uniform sampler2DArray tLeafC,tLeafN;', vertexDecl: `uniform vec3 uTints[${NAMES.length}]; ${LEAF}`, vertex: VERTEX, alpha: BAKE_GLSL + ALPHA, surface: SURFACE, defines: { POROUS: 1, RECEIVE_CAR_AO: 1, ...defines }, probe: false, shadow: false });
      let from = 0; const lists = lods.map(([count, nu, nv, to, cap], i) => {
        const list = new List(Math.ceil(cap * MOST ** 2 * 1.15)), geometry = leaves(count, nu, nv); Object.assign(list, { from, to, tris: geometry.index.count / 3 }); from = to;
        const mesh = applyMaterial(new THREE.Mesh(list.geometry(geometry)), mat, { probe: false, shadow: false }); mesh.frustumCulled = false; mesh.name = `debris:${name}:${i}`; mesh.renderOrder = 6 + i; engine.addMesh(mesh); list.meshes.push(mesh);
        if (to <= FADE) list.meshes.push(this._contact(list, leaves(count, 1, 1), shared, defines)); return list; });
      return { name, lists, reach: REACH };
    });
  }
  _contact(list, geometry, uniforms, defines) {
    const m = new THREE.Mesh(list.geometry(geometry), new THREE.RawShaderMaterial({ name: 'leafContact', glslVersion: THREE.GLSL3, defines: { ...defines, FADE: FADE.toFixed(2) }, vertexShader: `precision highp float; precision highp int; precision highp sampler2D; ${COMMON}${CONTACT_VERT}${LEAF}${CONTACT_MAIN}`, fragmentShader: CONTACT_FRAG, uniforms: { ...uniforms, uGroundTex: G.uGroundTex, uGroundRect: G.uGroundRect, uCam: G.uCam }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor }));
    m.frustumCulled = false; m.userData.mats = { blend: true }; m.layers.set(LAYER.TRANSPARENT); m.matrixAutoUpdate = false; this.engine.scene.add(m); return m;
  }
  /** What a cell holds: 0 nothing, 1 a few single leaves (lane), 2 the full carpet. */
  _cell(k, i, j) {
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, m = this.m; let most = 0; this.y[k] = this.heightAt(x, z); if (Math.abs(x) > this.half - 2 || Math.abs(z) > this.half - 2) { this.kind[k] = 0; return; }
    for (const [dx, dz] of [[0, 0], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { this.maskAt(x + dx, z + dz, m); const e = Math.min(1, Math.max(0, (m.edge + 2.6) / 2.3)); most = Math.max(most, m.core > 0.5 ? 0.01 + 0.7 * m.litter * (1 - m.rut) * e * e * (3 - 2 * e) : 0.06 + 0.94 * m.litter); }
    this.kind[k] = most * 1.4 > SPARSE_BELOW ? 2 : 1;
  }
  /** planes: the four side planes of the view. q scales all ranges. */
  update(cx, cy, cz, planes, q) {
    const n = this.side, R = this.uReach.value = REACH * q, r = Math.ceil(R / CELL), ci = Math.floor(cx / CELL), cj = Math.floor(cz / CELL); for (const k of this.kinds) for (const l of k.lists) l.n = 0;
    const [A, B, C, D] = planes.map(p => p.normal), out = (p, x, y, z) => p.x * x + p.y * y + p.z * z < -0.5;
    for (let j = cj - r; j <= cj + r; j++) { const z = (j + 0.5) * CELL - cz, w = (R + 0.4) ** 2 - z * z; if (w <= 0) continue; const wide = Math.sqrt(w); for (let i = Math.floor((cx - wide) / CELL), e = Math.ceil((cx + wide) / CELL); i <= e; i++) {
      const x = (i + 0.5) * CELL - cx;
      const k = (((j % n) + n) % n) * n + (((i % n) + n) % n), id = (i + 8192) * 16384 + j + 8192; if (this.key[k] !== id) { this.key[k] = id; this._cell(k, i, j); }
      const kind = this.kind[k]; if (!kind) continue; const y = this.y[k] - cy, d = Math.sqrt(x * x + z * z + y * y); if (out(A, x, y, z) || out(B, x, y, z) || out(C, x, y, z) || out(D, x, y, z)) continue;
      for (const l of this.kinds[kind === 2 ? 0 : 1].lists) if (d >= l.from * q && (d < l.to * q || l.to === REACH)) { if (l.n < l.cap) { const o = l.n++ * 8, a = l.data; a[o] = x + cx; a[o + 1] = this.y[k]; a[o + 2] = z + cz; a[o + 3] = 1; a[o + 4] = a[o + 5] = a[o + 6] = a[o + 7] = 0; } break; }
    } }
  }
}
