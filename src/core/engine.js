// Frame graph: scatter lists, shadows, reflection probe, geometry, AO, light, car and sky, transparents, air, temporal upsampling, blur, grade.
import * as THREE from 'three';
import { G } from './globals.js';
import { LAYER } from './layers.js';
import { Shadows } from './shadows.js';
import { SkyVisibility } from './skyvis.js';
import { Sky } from './sky.js';
import { Probe } from './probe.js';
import { Post } from './post.js';
import { rt, Pass } from './pass.js';
import { Scatter } from './scatter.js';
import { applyMaterial, createMaterial } from './material.js';
import { createLight, createUnpack } from './light.js';

// scale: drawn pixels per side, the rest comes from earlier frames. pixels: most pixels of the finished picture. lod: how far every level of detail reaches.
// grove: share of the extra undergrowth between the plants of the layout. litter: reach of the loose leaves. shadow: texels of the shadow maps per side.
export const QUALITY = {
  low:    { scale: 0.50, pixels: 1.5e6, shadowTaps: 4, probeFaces: 1, probeRest: 2, probeSize: 96, lod: 0.6, litter: 0.6, shadow: 1, grove: 0, relief: 0, volumetric: true, mb: true },
  medium: { scale: 0.67, pixels: 2.1e6, shadowTaps: 6, probeFaces: 1, probeRest: 1, probeSize: 192, lod: 1.0, litter: 1.0, shadow: 1, grove: 0, relief: 10, volumetric: true, mb: true },
  high:   { scale: 0.80, pixels: 8.3e6, shadowTaps: 10, probeFaces: 1, probeRest: 1, probeSize: 256, lod: 1.5, litter: 1.25, shadow: 1, grove: 0, relief: 18, volumetric: true, mb: true },
  ultra:  { scale: 0.72, pixels: 8.3e6, shadowTaps: 10, probeFaces: 1, probeRest: 1, probeSize: 256, lod: 2.4, litter: 1.4, shadow: 1.5, grove: 0.5, relief: 18, volumetric: true, mb: true },
  max:    { scale: 0.70, pixels: 8.3e6, shadowTaps: 12, probeFaces: 1, probeRest: 1, probeSize: 256, lod: 3.6, litter: 1.6, shadow: 2, grove: 1, relief: 22, volumetric: true, mb: true },
};
export const LEVELS = Object.keys(QUALITY);
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Engine {
  constructor(canvas, { quality = 'high' } = {}) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!new URLSearchParams(location.search).get('keep') });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false; r.setPixelRatio(1); r.sortObjects = true;
    // Draw calls with the same program follow each other: changing it costs the driver more than the draw itself.
    const rank = m => (m.rank ||= r.properties.get(m).currentProgram?.id || 0); r.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || rank(a.material) - rank(b.material) || a.material.id - b.material.id || a.z - b.z || a.id - b.id);
    this.gl = r.getContext(); this.quality = { ...QUALITY[quality], name: quality }; createMaterial.shadowTaps = this.quality.shadowTaps;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false;
    this.sky = new Sky(); this.skyvis = new SkyVisibility(); this.shadows = new Shadows(); this.probe = new Probe(this.quality.probeSize); this.post = new Post(); this.light = createLight(this.probe.uEnv, this.post.invViewProj); this.unpack = createUnpack(this.post.invViewProj); G.uTaps.value = this.quality.shadowTaps; this.shadows.setScale(this.quality.shadow);
    this.scatter = new Scatter(this); this.frame = 0; this.time = 0; this.meshes = []; this.timers = {}; this.pending = []; this.timing = false; this.timerExt = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.beforeProbe = null; this.hideInProbe = [];
    G.uNoise.value = makeNoise(); this.setLanes(new Uint8Array([255]), 1); // no lanes yet
    this.addMesh(this.sky.mesh);
    this.shadows.onBeforeCascade = (i, c, rad) => this.scatter.fillShadow(i, c, rad);
    this.probe.onFace = (p, cam) => this.scatter.fillProbe(p, cam);
    G.uGroundTex.value = flatGround(); this.setLanes(new Uint8Array([255]), 1);
  }
  /** Registers a mesh that carries material sets from applyMaterial. */
  addMesh(mesh, parent = this.scene) {
    if (parent) parent.add(mesh);
    mesh.traverse(o => { if (!o.isMesh || !o.userData.mats) return; const u = o.userData; if (u.mats.blend) { o.layers.set(LAYER.TRANSPARENT); this.meshes.push(o); return; } o.layers.set(u.only ?? (u.mats.deferred ? LAYER.PRE : LAYER.MAIN)); if (u.castShadow) for (const i of u.cascades || [0, 1, 2]) o.layers.enable(LAYER.SHADOW0 + i); if (u.inProbe) o.layers.enable(LAYER.PROBE); this.meshes.push(o); });
    mesh.updateMatrixWorld(true); return mesh;
  }
  add(geometry, set, flags) { const m = new THREE.Mesh(geometry, set.main); applyMaterial(m, set, flags); return this.addMesh(m); }
  addTransparent(obj) { obj.traverse(o => o.layers.set(LAYER.TRANSPARENT)); this.scene.add(obj); obj.updateMatrixWorld(true); return obj; }
  /** Everything of a quality level that can change while the game runs. */
  setLevel(name) { Object.assign(this.quality, QUALITY[name], { name }); G.uTaps.value = this.quality.shadowTaps; this.shadows.setScale(this.quality.shadow); this.shadows.force = true; this.onLevel?.(this.quality); }
  /** ground: { data: Float32Array n*n row-major in z, n, x0, z0, size } */
  setGround({ data, n, x0, z0, size }) {
    this.ground = { data, n, x0, z0, size };
    const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; G.uGroundTex.value = t;
    const s = size / (n - 1); G.uGroundRect.value.set(x0 - s * 0.5, z0 - s * 0.5, size + s, size + s); // samples sit on texel centres
  }
  /** edge: Uint8Array n*n over the same square as the ground, metres to the lane edge = v / 255 * 32 - 8. Twigs of materials with laneClear stay above the lanes. */
  setLanes(edge, n) { const t = new THREE.DataTexture(edge, n, n, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; G.uLaneTex.value = t; }
  setWeather(p) { this.sky.apply(this.renderer, p); this.shadows.force = true; if (this.skyBaked) this.skyvis.bakeSun(this.renderer); this.probe.warm = 0; this.post.reset = true; }
  /** Keeps plants out of the line from the camera to this point. */
  sight(x, y, z, on) { G.uSight.value.set(x, y, z, on); }
  bakeVisibility(crowns) { for (let i = 5; i < crowns.length; i += 7) crowns[i] *= 0.5; /* light scatters from leaf to leaf, so a crown swallows less than its leaves cover */ this.skyvis.bake(this.renderer, crowns); this.skyBaked = true; this.shadows.force = true; this.probe.warm = 0; }
  resize(W, H, scale = this.quality.scale) {
    this.W = W; this.H = H; const w = Math.max(64, Math.round(W * scale / 2) * 2), h = Math.max(64, Math.round(H * scale / 2) * 2); this.w = w; this.h = h; G.uMip.value = Math.max(-1, Math.min(0, Math.log2(h / H)));
    this.renderer.setSize(W, H, false);
    this.depth?.dispose(); this.rGeo?.dispose(); this.rPre?.dispose(); this.rLit?.dispose(); this.rMain?.dispose();
    this.depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); const N = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.rGeo = rt(w, h, { ...N, type: THREE.UnsignedIntType, format: THREE.RGBAIntegerFormat, depthBuffer: true, depthTexture: this.depth }); this.rGeo.texture.internalFormat = 'RGBA32UI'; // see TARGETS in glsl.js
    this.rPre = rt(w, h, N); this.rLit = rt(w, h); this.rMain = rt(w, h, { depthBuffer: true, depthTexture: this.depth }); this.rMain.texture = this.rLit.texture; this.renderer.initRenderTarget(this.rLit); this.renderer.initRenderTarget(this.rMain); /* both now: setting up the second one empties the shared picture */ // the car is drawn into the picture of the light pass, which itself has to read the depth
    G.uRes.value.set(w, h, 1 / w, 1 / h); this.post.resize(w, h, W, H); this.post.reset = true;
  }
  /** Hands every shader to the driver at once, so that its threads translate them side by side. Without this the first picture waits for one after the other. */
  async warm(progress = () => {}, only) {
    const r = this.renderer, camera = new THREE.PerspectiveCamera(), stage = new THREE.Scene(), seen = new Set(), dot = new THREE.BufferGeometry(); dot.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const add = m => { if (!m?.isMaterial) return; const key = `${m.vertexShader}|${m.fragmentShader}|${JSON.stringify(m.defines || 0)}`; if (seen.has(key)) return; seen.add(key); const o = new THREE.Mesh(dot, m); o.frustumCulled = false; stage.add(o); };
    const take = o => { if (!o.isMesh) return; for (const m of Object.values(o.userData.mats || {})) add(m); add(o.material); }; if (only) only.forEach(take); else this.scene.traverse(take);
    if (!only) for (const owner of [this, this.post, this.late, this.probe, this.shadows]) for (const x of Object.values(owner || {})) if (x instanceof Pass) add(x.material);
    r.compile(stage, camera); const all = stage.children.map(o => r.properties.get(o.material).currentProgram).filter(Boolean), t0 = performance.now();
    for (;;) { const done = all.filter(p => p.isReady()).length; progress(done / Math.max(1, all.length)); if (done === all.length || performance.now() - t0 > 240000) break; await new Promise(f => setTimeout(f, 60)); }
    dot.dispose(); return all.length;
  }
  /** The part of the scene a pass can see. Walking past a thousand objects of other passes would cost more than drawing. */
  _seen(...layers) {
    const list = this.scene.children, mask = layers.reduce((a, l) => a | (1 << l), 0); if (!this._lists || this._listed !== list.length || this.frame - this._listAt > 240) { this._lists = new Map(); this._listed = list.length; this._listAt = this.frame; }
    let s = this._lists.get(mask); if (!s) { s = new THREE.Scene(); s.matrixWorldAutoUpdate = false; s.children = list.filter(c => !c.isMesh || c.children.length || (c.layers.mask & mask)); this._lists.set(mask, s); } return s;
  }
  _pass(kind) { for (const m of this.meshes) { const s = m.userData.mats; const x = s[kind]; if (x) m.material = x; } }
  _t(name, fn) {
    (this.ran ??= {})[name] = this.frame;
    if (!this.timing || !this.timerExt) return fn();
    const gl = this.gl, q = gl.createQuery(); gl.beginQuery(this.timerExt.TIME_ELAPSED_EXT, q); fn(); gl.endQuery(this.timerExt.TIME_ELAPSED_EXT); this.pending.push([name, q]);
  }
  _collect() { const gl = this.gl; this.pending = this.pending.filter(([n, q]) => { if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true; const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); const o = this.timers[n]; this.timers[n] = o === undefined ? ms : o * 0.92 + ms * 0.08; return false; }); }
  get gpuMs() { let s = 0; for (const n in this.timers) if (this.frame - (this.ran?.[n] ?? this.frame) < 30) s += this.timers[n]; return s; } // passes that no longer run do not count

  render(camera, dt) {
    const r = this.renderer, P = this.post, S = P.settings; r.info.reset(); if (this.pending.length) this._collect();
    this.frame++; G.uPrevTime.value = this.time; this.time += dt; G.uTime.value = this.time; G.uFrame.value = this.frame % 1024;
    this.scene.updateMatrixWorld();
    camera.updateMatrixWorld(); camera.aspect = this.W / this.H; camera.updateProjectionMatrix();
    G.uCam.value.setFromMatrixPosition(camera.matrixWorld);
    G.uPrevViewProj.value.copy(G.uViewProj.value); G.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (this.frame === 1 || P.reset) G.uPrevViewProj.value.copy(G.uViewProj.value);
    this.scatter.update(camera);

    // shadows and probe use their own cameras
    this._t('shadow', () => this.shadows.update(r, i => this._seen(LAYER.SHADOW0 + i), camera, this.frame, () => this._pass('shadow')));
    if (this.probe.enabled !== false && (this.probe.warm < 6 || this.frame % (this.quality.probeRest || 1) === 0)) this._t('probe', () => { this._pass('probe'); this.beforeProbe?.(true); const c = G.uCam.value.clone(); G.uCam.value.copy(this.probe.pos); this.probe.update(r, this._seen(LAYER.PROBE), this.quality.probeFaces); G.uCam.value.copy(c); this.beforeProbe?.(false); });

    const n = (this.frame % 32) + 1, jx = halton(n, 2) - 0.5, jy = halton(n, 3) - 0.5; P.taa.u.uJit.value.set(jx, jy);
    camera.projectionMatrix.elements[8] -= (2 * jx) / this.w; camera.projectionMatrix.elements[9] -= (2 * jy) / this.h; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    P.invProj.value.copy(camera.projectionMatrixInverse); P.proj.value.copy(camera.projectionMatrix); P.view.value.copy(camera.matrixWorldInverse); P.invViewProj.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    const solid = this._seen(LAYER.MAIN, LAYER.PRE, LAYER.LIT); camera.layers.set(LAYER.MAIN); camera.layers.enable(LAYER.PRE);
    this._t('geometry', () => { this._pass('pre'); r.setRenderTarget(this.rGeo); r.setClearColor(0, 0); r.clear(true, true, false); r.render(solid, camera); }); camera.layers.set(LAYER.MAIN); camera.layers.enable(LAYER.LIT);
    this._t('unpack', () => { const u = this.unpack.u; u.tG.value = this.rGeo.texture; u.tDepth.value = this.depth; this.unpack.render(r, this.rPre); });
    G.uAOStrength.value = +S.ao;
    if (S.ao) this._t('ao', () => { const g = P.gtao.u; g.tDepth.value = this.depth; g.tPre.value = this.rPre.texture; g.uRadius.value = S.aoRadius; P.gtao.render(r, P.rAO); const b = P.aoBlur.u; b.tAO.value = P.rAO.texture; b.tDepth.value = this.depth; b.tPre.value = this.rPre.texture; P.aoBlur.render(r, P.rAO2); G.uAO.value = P.rAO2.texture; });
    this._t('light', () => { const u = this.light.u; u.tG.value = this.rGeo.texture; u.tDepth.value = this.depth; r.setRenderTarget(this.rLit); r.clear(true, false, false); this.light.render(r, this.rLit); });
    this._t('car', () => { this._pass('main'); r.setRenderTarget(this.rMain); r.render(solid, camera); });
    this._t('alpha', () => { camera.layers.set(LAYER.TRANSPARENT); r.render(this._seen(LAYER.TRANSPARENT), camera); camera.layers.set(LAYER.MAIN); });

    let src = this.rMain.texture;
    if (S.volumetric && this.quality.volumetric) this._t('air', () => { P.volume.u.tDepth.value = this.depth; P.volume.render(r, P.rVol); const a = P.atmos.u; a.tCol.value = src; a.tVol.value = P.rVol.texture; a.tDepth.value = this.depth; P.atmos.render(r, P.rAtm); src = P.rAtm.texture; });
    this._t('taa', () => { const t = P.taa.u, out = P.hist[P.hi], prev = P.hist[1 - P.hi]; t.tCol.value = src; t.tHist.value = prev.texture; t.tPre.value = this.rPre.texture; t.tDepth.value = this.depth; t.uReset.value = P.reset ? 1 : 0; P.taa.render(r, out); P.hi = 1 - P.hi; src = out.texture; });
    if (S.dof) this._t('dof', () => { const d = P.dof.u; d.tCol.value = src; d.tDepth.value = this.depth; d.uFocus.value = S.dof.focus; d.uAperture.value = S.dof.aperture; P.dof.render(r, P.rDof); src = P.rDof.texture; });
    if (S.motionBlur > 0) this._t('blur', () => { P.tileMax.u.tPre.value = this.rPre.texture; P.tileMax.render(r, P.rTile); P.neighMax.u.tT.value = P.rTile.texture; P.neighMax.render(r, P.rNeigh); const m = P.mblur.u; m.tCol.value = src; m.tPre.value = this.rPre.texture; m.tDepth.value = this.depth; m.tN.value = P.rNeigh.texture; m.uShutter.value = S.motionBlur * Math.min(2, (1 / 60) / Math.max(dt, 1 / 240)) * 1.15; P.mblur.render(r, P.rMB); src = P.rMB.texture; });
    if (this.late) this._t('late', () => { src = this.late.render(r, camera, src); }); // rain, dust and flames of world/fx/late.js, drawn sharp over the finished picture
    this._t('bloom', () => {
      let s = src, w = this.W, h = this.H; P.mips.forEach((m, i) => { P.down.u.tS.value = s; P.down.u.uPx.value.set(1 / w, 1 / h); P.down.u.uFirst.value = i ? 0 : 1; P.down.render(r, m.a); s = m.a.texture; w = m.a.width; h = m.a.height; });
      let b = P.mips[P.mips.length - 1].a; for (let i = P.mips.length - 2; i >= 0; i--) { const m = P.mips[i]; P.up.u.tS.value = b.texture; P.up.u.tB.value = m.a.texture; P.up.u.uPx.value.set(1 / b.width, 1 / b.height); P.up.render(r, m.b); b = m.b; }
      const e = P.expo.u; e.tS.value = P.mips[Math.min(3, P.mips.length - 1)].a.texture; e.tPrev.value = P.exp[1 - P.ei].texture; e.uRate.value = P.reset ? 1 : 1 - Math.exp(-dt * 1.6); P.expo.render(r, P.exp[P.ei]);
      const f = P.final.u; f.tCol.value = src; f.tBloom.value = b.texture; f.tExpo.value = P.exp[P.ei].texture; f.uBloom.value = S.bloom; f.uExposure.value = S.exposure * (this.sky.preset?.exposure ?? 1); f.uAuto.value = S.autoExposure; f.uGrain.value = S.grain; f.uVig.value = S.vignette; f.uSharp.value = S.sharpen; f.uSat.value = S.saturation; f.uCon.value = S.contrast; P.final.render(r, null); P.ei = 1 - P.ei; });
    P.reset = false;
    for (const m of this.meshes) if (m.userData.prevMatrix) m.userData.prevMatrix.copy(m.matrixWorld);
  }
}

function makeNoise() { // cheap high-passed noise, tiles at 128
  const n = 128, a = new Float32Array(n * n * 4); let s = 12345; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917 | 0) >>> 0) / 4294967296; for (let i = 0; i < a.length; i++) a[i] = rnd();
  const b = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) { let m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) m += a[(((y + j + n) % n) * n + ((x + i + n) % n)) * 4 + c]; b[(y * n + x) * 4 + c] = Math.max(0, Math.min(255, (0.5 + (a[(y * n + x) * 4 + c] - m / 9) * 0.9) * 255)); }
  const t = new THREE.DataTexture(b, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function flatGround() { const t = new THREE.DataTexture(new Float32Array(4), 2, 2, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t; }
