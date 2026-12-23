// Material factory. One description yields the four program variants the pipeline needs:
//   main   everything the light pass needs to know about a surface, drawn once (see light.js)
//   shadow depth only                                   probe  lit colour for the reflection cube, cheaper
// Lacquer, metal and glass of the car need more than fits into the buffer: they are lit while they are drawn and get
//   main   lit colour, reads the depth prepass          pre    depth + normal + motion vector
import * as THREE from 'three';
import { G } from './globals.js';
import { COMMON, GLOBAL_UNIFORMS, WIND, LIGHTING, SURFACE_OUT } from './glsl.js';

const ATTR = /* glsl */`
in vec3 position; in vec3 normal;
#ifdef USE_UV_ATTR
in vec2 uv;
#endif
#ifdef USE_COLOR_ATTR
in vec4 color;
#endif
#ifdef USE_TANGENT_ATTR
in vec4 tangent;
#endif
#ifdef SCATTER
in vec4 iA; // xyz, scale
in vec4 iB; // yaw, lean x, lean z, seed 0..1
#endif
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform mat4 uPrevModel; uniform highp sampler2D uGroundTex; uniform vec4 uLodRange; uniform sampler2D uLaneTex;
`;
const VARY = (io) => /* glsl */`
// The geometry pass draws millions of corners, and some cards send every value a corner hands on through main memory. So it hands on little:
// where a pixel lies follows from its place on the screen and its depth.
#ifdef PASS_GBUF
vec3 vWP; ${io} vec3 vPrev; // place in the picture before: x, y, w
#else
${io} vec3 vWP;
#endif
${io} vec3 vN; ${io} float vRelH; ${io} vec2 vUV; ${io} vec4 vCol; ${io} vec4 vTan; flat ${io} float vSeed; flat ${io} float vFade;
#ifdef PASS_PRE
${io} vec3 vPrev;
#endif
#ifdef KINDS
flat ${io} int vKind;
#endif
`;

const VERT = (d) => /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
${COMMON}${GLOBAL_UNIFORMS}${WIND}${ATTR}${VARY('out')}
struct Vertex { vec3 pos; vec3 nrm; vec2 uv; vec4 col; vec4 tan; float seed; float scale; vec3 origin; };
${d.uniformsGLSL}
${d.vertexDecl}
${d.varyings.replace(/\b(flat\s+)?(vec[234]|float|int|mat3)\s+/g, m => m.includes('flat') ? 'flat out ' + m.replace(/flat\s+/, '') : 'out ' + m)}
${d.vertex || ''}
#ifndef HAS_VERTEX_OBJECT
void vertexObject(inout Vertex v){}
#endif
#ifndef HAS_VERTEX_WORLD
vec3 vertexWorld(vec3 wp, Vertex v, float t){ return wp; }
#endif
float groundHeight(vec2 p){ return textureLod(uGroundTex,(p-uGroundRect.xy)/uGroundRect.zw,0.).r; }
#ifdef LANE_CLEAR
// Nobody drives a car through hanging twigs: whatever reaches over a lane is cut back until LANE_CLEAR metres are free. The stem itself stays.
out vec2 vClear; // height above the ground, height that has to stay free here
void clearLane(vec3 wp,vec2 stem){
  float e=textureLod(uLaneTex,(wp.xz-uGroundRect.xy)/uGroundRect.zw,0.).r*32.-8.; vClear=vec2(9.,0.); if(e>3.) return;
  vClear=vec2(wp.y-groundHeight(wp.xz),float(LANE_CLEAR)*smoothstep(1.3,-.3,e)*smoothstep(.45,1.3,distance(wp.xz,stem))); }
#endif
void main(){
  Vertex v; v.pos=position; v.nrm=normal; v.uv=vec2(0.); v.col=vec4(1.); v.tan=vec4(1.,0.,0.,1.); v.seed=0.; v.scale=1.; v.origin=vec3(0.);
  #ifdef USE_UV_ATTR
  v.uv=uv;
  #endif
  #ifdef USE_COLOR_ATTR
  v.col=color;
  #endif
  #ifdef USE_TANGENT_ATTR
  v.tan=tangent;
  #endif
  vFade=0.;
  #ifdef SCATTER
    v.seed=iB.w;
    #ifdef KINDS
    vKind=int(iB.w); v.seed=fract(iB.w); // the whole part of the seed says which kind of a family this is
    #endif
    v.scale=iA.w; v.origin=iA.xyz;
    vertexObject(v);
    float cy=cos(iB.x), sy=sin(iB.x);
    mat3 R=mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
    vec3 up=normalize(vec3(iB.y,1.,iB.z)); vec3 tx=normalize(cross(up,vec3(0.,0.,1.))); R=mat3(tx,up,cross(tx,up))*R;
    vec3 wp=R*(v.pos*iA.w)+iA.xyz; vec3 wn=R*v.nrm; vec3 wt=R*v.tan.xyz; vec3 wpPrev=wp;
    #ifdef LOD_FADE
      float cd=distance(iA.xyz,uCam); // 0 = fully there, below 0 fades out near, above 0 fades out far
      float fi=saturate((cd-uLodRange.x)/max(uLodRange.y-uLodRange.x,.001)), fo=saturate((cd-uLodRange.z)/max(uLodRange.w-uLodRange.z,.001));
      vFade=fo>0.?fo:fi-1.;
    #endif
  #else
    vertexObject(v);
    vec3 wp=(modelMatrix*vec4(v.pos,1.)).xyz; vec3 wn=normalize(mat3(modelMatrix)*v.nrm); vec3 wt=mat3(modelMatrix)*v.tan.xyz;
    #ifdef DYNAMIC
    vec3 wpPrev=(uPrevModel*vec4(v.pos,1.)).xyz;
    #else
    vec3 wpPrev=wp;
    #endif
  #endif
  vec3 w0=vertexWorld(wp,v,uTime);
  #ifdef LANE_CLEAR
  clearLane(w0,v.origin.xz);
  #endif
  vWP=w0; vN=wn; vTan=vec4(wt,v.tan.w); vUV=v.uv; vCol=v.col; vSeed=v.seed;
  vRelH=w0.y-groundHeight(w0.xz);
  #if defined(PASS_PRE)||defined(PASS_GBUF)
    #ifdef LOD_FADE
      vec3 before=cd<18.?vertexWorld(wpPrev,v,uPrevTime):w0; // further away the wind moves a plant by less than a pixel between two pictures
    #else
      vec3 before=vertexWorld(wpPrev,v,uPrevTime);
    #endif
    vPrev=(uPrevViewProj*vec4(before,1.)).xyw;
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(w0,1.);
}`;

const FRAG = (d) => /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
${COMMON}${GLOBAL_UNIFORMS}
${VARY('in')}
uniform mat4 viewMatrix;
#if defined(PASS_GBUF)||defined(PASS_PRE)
uniform mat4 projectionMatrix;
vec3 placeHere(){ vec2 n=gl_FragCoord.xy*uRes.zw*2.-1.; return vec3((n+projectionMatrix[2].xy)/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-1.)/gl_FragCoord.w*mat3(viewMatrix)+uCam; }
vec2 motionHere(){ vec4 c=uViewProj*vec4(vWP,1.); return (c.xy/c.w-vPrev.xy/vPrev.z)*.5; }
#endif
#ifndef PASS_SHADOW
${LIGHTING}
#endif
${d.uniformsGLSL}
${d.varyings.replace(/\b(flat\s+)?(vec[234]|float|int|mat3)\s+/g, m => m.includes('flat') ? 'flat in ' + m.replace(/flat\s+/, '') : 'in ' + m)}
#if defined(PASS_GBUF)||defined(PASS_PRE)
${SURFACE_OUT}
#else
layout(location=0) out highp vec4 oColor;
#endif
float ditherNoise(){ return fract(ign(gl_FragCoord.xy)+uFrame*.61803); }
void clipAlpha(float a){ if(a<.5+(ditherNoise()-.5)*.55) discard; }
#ifdef LANE_CLEAR
in vec2 vClear;
#endif
void clipFade(){
  #if defined(SCATTER)&&!defined(PASS_PROBE)
  // Nothing hides the car: plants between it and the camera are cut out along its outline.
  if(uSight.w>0.){ vec3 ap=vWP-uCam, ab=uSight.xyz-uCam; if(dot(ap,ab)<dot(ab,ab)*1.3){ // the ray through this point against the box around the car, its size varies per pixel for a soft rim
    vec3 o=(uCarInv*vec4(uCam,1.)).xyz-vec3(0.,.6,0.), d=(uCarInv*vec4(ap,0.)).xyz; d+=vec3(lessThan(abs(d),vec3(1e-5)))*1e-5; vec3 b=vec3(1.0,.64,2.36)+mix(.05,.42,ditherNoise()), a0=(-b-o)/d, a1=(b-o)/d, lo=min(a0,a1), hi=max(a0,a1);
    
    #if defined(LANE_CLEAR)&&!defined(HAS_ALPHA)
    lo.y=-1e9; hi.y=1e9; // a trunk goes as a whole, never leave its upper half hanging in the air
    #endif
    float tn=max(max(lo.x,lo.y),lo.z), tf=min(min(hi.x,hi.y),hi.z); if(tn>1.&&tf>tn) discard; }
    if(length(ap.xz)<mix(1.5,2.9,ditherNoise())) discard; } // what brushes past the lens would fill the picture
  #endif
  #ifdef LOD_FADE
  float dn=ign(gl_FragCoord.xy+17.); if(vFade>0.?dn<vFade:dn>=vFade+1.) discard;
  #endif
}
#ifdef HAS_ALPHA
${d.alpha || ''}
#endif
#if defined(PASS_MAIN)||defined(PASS_PROBE)||defined(PASS_GBUF)
${d.surface || ''}
#endif
void main(){
  #ifdef PASS_GBUF
  vWP=placeHere();
  #endif
  #ifdef LANE_CLEAR
  if(vClear.x<vClear.y*(.82+.36*hash12(floor(vWP.xz*3.)))) discard;
  #endif
  #ifndef PASS_SHADOW
  clipFade();
  #endif
  #ifdef HAS_ALPHA
    #ifdef PASS_SHADOW
    if(alphaAt()<.42) discard;
    #else
    clipAlpha(alphaAt());
    #endif
  #endif
  vec3 N=normalize(vN);
  #ifdef TWO_SIDED
  if(!gl_FrontFacing) N=-N;
  #endif
  #if defined(PASS_SHADOW)
    oColor=vec4(1.);
  #elif defined(PASS_PRE)
    writeNothing(N,motionHere());
  #else
    Surface s; s.albedo=vec3(.2); s.normal=N; s.roughness=.8; s.metallic=0.; s.f0=.04; s.ao=1.; s.trans=vec3(0.); s.clearcoat=0.; s.ccRough=.03; s.ccNormal=N; s.emissive=vec3(0.); s.sheen=0.; s.opacity=1.;
    surface(s);
    vec3 V=normalize(cameraPos()-vWP);
    #ifdef PASS_GBUF
    settle(s); writeSurface(s,motionHere());
    #else
    #ifdef BLEND
    s.albedo*=s.opacity; vec3 c=shade(s,vWP,V,vRelH,gl_FragCoord.xy); oColor=vec4(c,max(s.opacity,.04+.96*pow(1.-saturate(dot(s.normal,V)),5.)));
    #else
    oColor=vec4(shade(s,vWP,V,vRelH,gl_FragCoord.xy),1.);
    #endif
    oColor=min(max(oColor,vec4(0.)),vec4(6e4)); // a single broken pixel would grow into a black square on its way through the later passes
    #ifdef PASS_PROBE
    oColor.rgb=envPack(oColor.rgb);
    #endif
    #endif
  #endif
}`;

let uid = 0, ids = 0;
const named = new WeakMap(), idOf = x => { if (!named.has(x)) named.set(x, ++ids); return named.get(x); };
/**
 * createMaterial({
 *   name, uniforms: { uFoo: {value} }, uniformsGLSL: 'uniform sampler2D uFoo;', varyings: 'vec2 vFoo; flat float vBar;',
 *   vertexDecl: vertex-only declarations (own attributes, vertex samplers),
 *   vertex:  GLSL with optional `void vertexObject(inout Vertex v)` and `vec3 vertexWorld(vec3 wp, Vertex v, float t)` (animation, t = time),
 *   alpha:   GLSL with `float alphaAt()` (enables alpha testing),
 *   surface: GLSL with `void surface(inout Surface s)`; reads vWP vN vUV vCol vTan vSeed vRelH uCam,
 *   attrs: ['uv','color','tangent'], scatter: bool, dynamic: bool (moving object), side: 'front'|'double'|'back',
 *   blend: true (glass: set s.opacity, reflections stay),
 *   laneClear: metres that twigs of a scattered plant keep free above the lanes (see Engine.setLanes),
 *   defines: { CLEARCOAT, ENV_IS_PROBE, POROUS, RECEIVE_CAR_AO, ... }, shadow: bool, probe: bool,
 * }) -> { main, pre, shadow, probe, deferred, withLod(range) }; deferred: main and pre are the same one, drawn in the geometry pass
 */
export function createMaterial(o) {
  const d = { uniformsGLSL: '', vertexDecl: '', varyings: '', ...o };
  if (d.varyings) d.varyings = d.varyings.trim().replace(/;?$/, ';');
  const defs = { ...(o.defines || {}) };
  if (o.attrs?.includes('uv')) defs.USE_UV_ATTR = 1;
  if (o.attrs?.includes('color')) defs.USE_COLOR_ATTR = 1;
  if (o.attrs?.includes('tangent')) defs.USE_TANGENT_ATTR = 1;
  if (o.scatter) defs.SCATTER = 1;
  if (o.laneClear) defs.LANE_CLEAR = o.laneClear.toFixed(2);
  if (o.dynamic) defs.DYNAMIC = 1;
  if (o.alpha) defs.HAS_ALPHA = 1;
  if (o.side === 'double') defs.TWO_SIDED = 1;
  if (/void\s+vertexObject/.test(o.vertex || '')) defs.HAS_VERTEX_OBJECT = 1;
  if (/vec3\s+vertexWorld/.test(o.vertex || '')) defs.HAS_VERTEX_WORLD = 1;
  const side = o.side === 'double' ? THREE.DoubleSide : o.side === 'back' ? THREE.BackSide : THREE.FrontSide;
  const vert = VERT(d), frag = FRAG(d).replace('cameraPos()', 'uCam');
  const id = `${o.name || 'mat'}#${uid++}`;
  const make = (pass, extra = {}, lod = null) => {
    const defines = { SHADOW_TAPS: createMaterial.shadowTaps, ...defs, ['PASS_' + pass]: 1, ...(lod && pass !== 'SHADOW' && pass !== 'PROBE' ? { LOD_FADE: 1 } : {}) };
    const m = new THREE.RawShaderMaterial({
      name: `${id}:${pass}`, glslVersion: THREE.GLSL3, vertexShader: vert, fragmentShader: frag, defines, side,
      uniforms: { ...G, uPrevModel: { value: new THREE.Matrix4() }, uLodRange: { value: lod || new THREE.Vector4(-2, -1, 1e8, 1e9) }, ...(o.uniforms || {}) }, ...extra,
    });
    m.toneMapped = false; return m;
  };
  if (o.blend) { // see-through surfaces: drawn after the opaque scene, premultiplied, no prepass
    defs.BLEND = 1; const main = make('MAIN', { depthFunc: THREE.LessEqualDepth, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    return { name: id, main, blend: true, pre: null, shadow: null, probe: null };
  }
  // Materials with the same key differ at most in their `perKind` uniforms (vec4), so several can become one that reads them from an array.
  const own = o.perKind || [], family = o.scatter && { uniforms: o.uniforms, get key() { return (this._key ??= [vert, frag, JSON.stringify(defs), side, o.shadow, o.probe, o.shadowSide, ...Object.keys(o.uniforms || {}).filter(k => !own.includes(k)).map(k => k + idOf(o.uniforms[k]))].join('|')); },
    join: sets => createMaterial({ ...o, name: `${o.name}*${sets.length}`, defines: { ...o.defines, KINDS: sets.length }, uniforms: { ...o.uniforms, ...(own.length ? { uKinds: { value: Float32Array.from(sets.flatMap(s => own.flatMap(k => s.family.uniforms[k].value.toArray()))) } } : {}) },
      uniformsGLSL: (o.uniformsGLSL || '') + (own.length ? `\nuniform vec4 uKinds[${sets.length * own.length}];\n${own.map((k, i) => `#define ${k} uKinds[vKind*${own.length}+${i}]`).join('\n')}\n` : '') }) };
  const deferred = !defs.ENV_IS_PROBE && !defs.CLEARCOAT;
  const build = lod => ({
    name: id, lod, deferred,
    ...(deferred ? (m => ({ main: m, pre: m }))(make('GBUF', {}, lod)) : { main: make('MAIN', { depthFunc: THREE.LessEqualDepth, depthWrite: false }, lod), pre: make('PRE', { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 3 }, lod) }),
    shadow: o.shadow === false ? null : make('SHADOW', { side: o.shadowSide ?? THREE.DoubleSide, colorWrite: false }),
    probe: o.probe === false ? null : make('PROBE', {}),
    withLod: range => build(range), family,
  });
  return build(null);
}
createMaterial.shadowTaps = 8;

/** Assigns a material set to a mesh and registers its passes. flags: { shadow: bool, probe: bool } */
export function applyMaterial(mesh, set, flags = {}) {
  mesh.userData.mats = set; mesh.userData.castShadow = flags.shadow !== false && !!set.shadow; mesh.userData.inProbe = flags.probe !== false && !!set.probe;
  mesh.material = set.main;
  if (set.main.defines.DYNAMIC) {
    mesh.userData.prevMatrix = mesh.userData.prevMatrix || new THREE.Matrix4().copy(mesh.matrixWorld);
    mesh.onBeforeRender = (r, s, c, g, mat) => { if (mat.uniforms?.uPrevModel && (mat.defines.PASS_PRE || mat.defines.PASS_GBUF)) { mat.uniforms.uPrevModel.value = mesh.userData.prevMatrix; mat.uniformsNeedUpdate = true; } };
  }
  return mesh;
}
