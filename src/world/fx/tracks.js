// Tyre tracks. A square map that follows the car in whole texels: r = soil pressed or swept bare, g = fresh sliding mark.
// The ground material reads it with engine.trackTex and engine.trackRect, see TRACK_GLSL.
import * as THREE from 'three';
import { COMMON } from '../../core/glsl.js';
import { Pass, rt } from '../../core/pass.js';
import { v } from './common.js';

const RES = 1536, SPAN = 48, CELL = SPAN / RES, MARGIN = 8; // 3.1 cm per texel, the map moves on after 8 m

/** For the ground material: needs `uniform sampler2D uTrackTex; uniform vec4 uTrackRect;`. */
export const TRACK_GLSL = /* glsl */`
vec2 trackAt(vec2 xz){ vec2 q=(xz-uTrackRect.xy)/uTrackRect.zw, e=min(q,1.-q); return texture(uTrackTex,q).rg*smoothstep(0.,.04,min(e.x,e.y)); }
/** Loose soil that the tyre pushed aside: a crumbly rim 3 to 5 cm wide next to the print, 0..1. press = trackAt(xz).r */
float trackRim(vec2 xz,float press){ const float e=.052; float near=max(max(trackAt(xz+vec2(e,0.)).r,trackAt(xz-vec2(e,0.)).r),max(trackAt(xz+vec2(0.,e)).r,trackAt(xz-vec2(0.,e)).r)); return saturate((near-press)*1.7-.25)*(1.-press); }`;

export class Tracks {
  constructor(engine) {
    this.renderer = engine.renderer;
    const o = { format: THREE.RGFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.maps = [rt(RES, RES, o), rt(RES, RES, o)]; this.at = 0;
    this.rect = new THREE.Vector4(-SPAN / 2, -SPAN / 2, SPAN, SPAN);
    // The ground may have been built first with its own empty holders. Those stay, only their content changes.
    engine.trackRect ??= v(null); engine.trackRect.value = this.rect; this.texture = engine.trackTex ??= v(null); this.placed = false; this.age = 0;
    this.shift = new Pass('trackshift', `uniform sampler2D tOld; uniform vec2 uShift,uFade; void main(){ ivec2 p=ivec2(gl_FragCoord.xy+uShift); vec2 c=all(greaterThanEqual(p,ivec2(0)))&&all(lessThan(p,textureSize(tOld,0)))?texelFetch(tOld,p,0).rg:vec2(0.); o=vec4(max(c-uFade,0.),0.,1.); }`,
      { tOld: v(null), uShift: v(new THREE.Vector2()), uFade: v(new THREE.Vector2()) });
    // One capsule per wheel and frame, from the last contact point to the new one: x, z, x, z | half width | pressure and skid at both ends.
    this.seg = new THREE.InstancedBufferAttribute(new Float32Array(16), 4); this.wide = new THREE.InstancedBufferAttribute(new Float32Array(4), 1); this.look = new THREE.InstancedBufferAttribute(new Float32Array(16), 4);
    const g = this.geometry = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('sA', this.seg.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('sW', this.wide.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('sB', this.look.setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.RawShaderMaterial({ name: 'fx:tracks', glslVersion: THREE.GLSL3, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uRect: v(this.rect) },
      vertexShader: `precision highp float; in vec3 position; in vec4 sA, sB; in float sW; uniform vec4 uRect; out vec2 vP; flat out vec4 vA, vB; flat out float vW;
        void main(){ vec2 d=sA.zw-sA.xy; float l=length(d); d=l>1e-4?d/l:vec2(1.,0.); vec2 n=vec2(-d.y,d.x); float r=sW+.12;
          vP=mix(sA.xy,sA.zw,step(0.,position.x))+d*position.x*r+n*position.y*r; vA=sA; vB=sB; vW=sW; gl_Position=vec4((vP-uRect.xy)/uRect.zw*2.-1.,0.,1.); if(sW<=0.) gl_Position=vec4(2.,2.,0.,1.); }`,
      fragmentShader: `precision highp float; in vec2 vP; flat in vec4 vA, vB; flat in float vW; out vec4 o; ${COMMON}
        void main(){ vec2 d=vA.zw-vA.xy; float l=dot(d,d); vec2 q=vP-vA.xy; float t=l>1e-6?clamp(dot(q,d)/l,0.,1.):0.; float r=length(q-d*t); vec2 k=mix(vB.xy,vB.zw,t);
          // Loose soil never leaves a ruler-straight edge, and the tread leaves lighter bars where it did not press.
          float ragged=(vnoise(vP*9.)-.5)*.05+(vnoise(vP*31.)-.5)*.03; float inside=1.-smoothstep(vW-.022,vW+.018,r+ragged);
          float grit=.72+.5*vnoise(vP*vec2(23.,27.)); o=vec4(saturate(k.x*inside*grit),saturate(k.y*inside*(.55+.75*vnoise(vP*14.+7.))),0.,1.); }` });
    const mesh = new THREE.Mesh(g, this.material); mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(mesh); this.camera = new THREE.Camera();
    this.last = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, press: 0, skid: 0, on: false }));
    this.texture.value = this.maps[0].texture; this.clear();
  }
  clear() { const r = this.renderer; for (const m of this.maps) { r.setRenderTarget(m); r.setClearColor(0, 0); r.clear(true, false, false); } r.setRenderTarget(null); this.last.forEach(w => { w.on = false; }); this.placed = false; }
  /** wheels: from the vehicle state. halfWidth: half the tyre width of front and rear. */
  update(dt, x, z, wheels, halfWidth) {
    const r = this.renderer, R = this.rect; this.age += dt;
    const cx = R.x + SPAN / 2, cz = R.y + SPAN / 2;
    if (!this.placed || Math.abs(x - cx) > MARGIN || Math.abs(z - cz) > MARGIN) {
      const nx = Math.round((x - SPAN / 2) / CELL), nz = Math.round((z - SPAN / 2) / CELL), ox = Math.round(R.x / CELL), oz = Math.round(R.y / CELL), u = this.shift.u;
      u.tOld.value = this.maps[this.at].texture; u.uShift.value.set(nx - ox, nz - oz);
      // Fresh marks dry and crumble within a minute, pressed soil stays for several. Whole 8 bit steps, the rest of the time is kept.
      const fresh = Math.floor(this.age * 5), old = Math.floor(this.age * 0.8); u.uFade.value.set(old / 255, fresh / 255); if (fresh > 0) this.age = 0;
      this.at ^= 1; this.shift.render(r, this.maps[this.at]); R.x = nx * CELL; R.y = nz * CELL; this.texture.value = this.maps[this.at].texture; this.placed = true;
    }
    let any = false;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], l = this.last[i], p = w.contactPoint, k = i * 4, S = this.seg.array, L = this.look.array;
      const jump = Math.abs(p[0] - l.x) + Math.abs(p[2] - l.z), loose = LOOSE[w.surface] ?? 0.6, slip = Math.min(1, (w.slideSpeed ?? (w.slipping || 0) * 6) / 5);
      const on = w.contact && l.on && jump < 4 && jump > 0.002 && loose > 0, load = Math.min(1.4, (w.load || 3700) / 3700); this.wide.array[i] = 0;
      if (on) {
        // Eased over about 30 cm, otherwise every frame would leave its own step in the track.
        const ease = 1 - Math.exp(-jump / 0.3), press = Math.min(1, loose * (0.42 + 0.16 * load + 0.55 * slip)), skid = Math.min(1, Math.max(0, slip * 1.25 - 0.12)) * loose;
        S[k] = l.x; S[k + 1] = l.z; S[k + 2] = p[0]; S[k + 3] = p[2]; L[k] = l.press; L[k + 1] = l.skid; l.press += (press - l.press) * ease; l.skid += (skid - l.skid) * ease; L[k + 2] = l.press; L[k + 3] = l.skid;
        this.wide.array[i] = halfWidth[i < 2 ? 0 : 1] * (1 + 0.25 * l.skid); any = true;
      } else if (!w.contact || loose === 0) l.press = l.skid = 0;
      if (jump > 0.002 || !w.contact) { l.x = p[0]; l.z = p[2]; } l.on = w.contact;
    }
    if (!any) return;
    this.seg.needsUpdate = this.wide.needsUpdate = this.look.needsUpdate = true; r.setRenderTarget(this.maps[this.at]); r.render(this.scene, this.camera); r.setRenderTarget(null);
  }
  dispose() { this.texture.value = null; this.maps.forEach(m => m.dispose()); this.geometry.dispose(); this.material.dispose(); this.shift.material.dispose(); }
}
// How well a surface takes a print.
const LOOSE = { asphalt: 0, wood: 0, rock: 0, water: 0, dirt: 0.85, gravel: 0.6, litter: 0.8, grass: 0.55, mud: 1 };
