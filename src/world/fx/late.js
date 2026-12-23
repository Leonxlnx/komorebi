// Late layer: rain, dust, flames and specks are drawn after the temporal filter and the motion blur, straight into the finished picture
// and before bloom. Both passes only know depth and speed of the opaque scene and would tear thin or fast things into blocks.
// The engine calls render() between motion blur and bloom, see Engine.render.
import * as THREE from 'three';
import { G } from '../../core/globals.js';
import { Pass, rt } from '../../core/pass.js';
import { v } from './common.js';

const OVER = { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export class LateLayer {
  constructor(engine) {
    this.engine = engine; this.last = null; // camera position of the frame before
    this.out = rt(1, 1); this.half = rt(1, 1); this.half2 = rt(1, 1); this.far = rt(1, 1, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.uniforms = { uSceneZ: v(null), uSoftZ: v(this.far.texture), uLate: v(new THREE.Vector3(1, 1, 0.01)), uLateJit: engine.post.taa.u.uJit, uLateZ: v(new THREE.Vector2(-1, -0.16)), uPixel: v(0.001), uCamVel: v(new THREE.Vector3()) };
    this.fineScene = new THREE.Scene(); this.softScene = new THREE.Scene(); this.fineScene.matrixWorldAutoUpdate = this.softScene.matrixWorldAutoUpdate = false;
    this.copy = new Pass('fx:latecopy', 'uniform sampler2D tS; void main(){ o=textureLod(tS,uv,0.); }', { tS: v(null) });
    // Depth in metres for the soft sprites, half size. Things narrower than the segment are left out: a flying stone is smeared away by the
    // motion blur, and dust that is tested against its sharp outline would show a hole there. Wide bodies keep their edge.
    this.open = new Pass('fx:latedepth', `uniform highp sampler2D uSceneZ; uniform vec4 uRes; uniform vec2 uLateJit,uLateZ;
      float zAt(vec2 p){ return uLateZ.y/(texelFetch(uSceneZ,clamp(ivec2(p),ivec2(0),ivec2(uRes.xy)-1),0).r*2.-1.+uLateZ.x); }
      void main(){ vec2 p=uv*uRes.xy+uLateJit; float z=1e9, r=max(3.,uRes.y*.024);
        for(int i=0;i<4;i++){ float a=float(i)*.7854+.2; vec2 d=vec2(cos(a),sin(a))*r; float a0=zAt(p-d), a1=zAt(p-d*.5), b1=zAt(p+d*.5), b0=zAt(p+d); z=min(z,min(max(a1,b1),min(max(a0,a1),max(b0,b1)))); }
        o=vec4(max(z,zAt(p))); }`, { uSceneZ: this.uniforms.uSceneZ, uRes: G.uRes, uLateJit: this.uniforms.uLateJit, uLateZ: this.uniforms.uLateZ });
    // The sprites hang in the air, so the shutter smears them like the ground behind them. Without this the sharp outline of a bush that
    // rushes past would be cut out of the dust. Pixels that move along with the camera, such as the car, neither give nor take.
    this.smear = new Pass('fx:latesmear', `uniform sampler2D tS,tPre; uniform float uShutter;
      void main(){ vec2 n=vec2(textureSize(tS,0)), v=textureLod(tPre,uv,0.).zw*uShutter; float l=length(v*n), cap=n.y*.055; o=texelFetch(tS,ivec2(gl_FragCoord.xy),0); if(l<.7) return; v*=min(1.,cap/l);
        vec4 s=vec4(0.); float w=0., j=ign(gl_FragCoord.xy); const int N=8;
        for(int i=0;i<N;i++){ vec2 q=uv+v*((float(i)+j)/float(N)-.5); float a=smoothstep(.02,.12,dot(textureLod(tPre,q,0.).zw*uShutter,v)/dot(v,v)); s+=a*textureLod(tS,q,0.); w+=a; }
        if(w>0.) o=s/w; }`, { tS: v(null), tPre: v(null), uShutter: v(0) });
    // Brings the half size sprites back to full size. Texels from the other side of a depth edge do not count. The answer is averaged over the
    // depth pixels around each point, otherwise every small leaf in front of the mist would get a stair-stepped rim.
    this.join = new Pass('fx:latejoin', `uniform sampler2D tS; uniform highp sampler2D uSceneZ,uSoftZ; uniform vec4 uRes; uniform vec2 uLateJit,uLateZ;
      void main(){ if(dot(textureLod(tS,uv,0.),vec4(1.))<.0005) discard; vec2 n=vec2(textureSize(tS,0)), p=uv*n-.5, f=fract(p); ivec2 b=ivec2(floor(p)), m=ivec2(n)-1; vec4 c[4]; vec4 z, w;
        for(int k=0;k<4;k++){ ivec2 e=ivec2(k&1,k>>1), q=clamp(b+e,ivec2(0),m); c[k]=texelFetch(tS,q,0); z[k]=texelFetch(uSoftZ,q,0).r; w[k]=(e.x>0?f.x:1.-f.x)*(e.y>0?f.y:1.-f.y)+.004; }
        o=vec4(0.); vec2 r=uv*uRes.xy+uLateJit; ivec2 lim=ivec2(uRes.xy)-1;
        for(int i=0;i<4;i++){ ivec2 q=clamp(ivec2(floor(r+vec2(i&1,i>>1)*1.3-.65)),ivec2(0),lim); float d=uLateZ.y/(texelFetch(uSceneZ,q,0).r*2.-1.+uLateZ.x); vec4 u=w/(.03+abs(z-d)/d); o+=(c[0]*u.x+c[1]*u.y+c[2]*u.z+c[3]*u.w)/(u.x+u.y+u.z+u.w)*.25; } }`, { tS: v(null), uSceneZ: this.uniforms.uSceneZ, uSoftZ: this.uniforms.uSoftZ, uRes: G.uRes, uLateJit: this.uniforms.uLateJit, uLateZ: this.uniforms.uLateZ }, OVER);
  }
  add(mesh, soft) { (soft ? this.softScene : this.fineScene).add(mesh); return mesh; }
  /** Starts the translation of all shaders in the background, so that the first flame or the first rain does not stall a frame. */
  warm() { const camera = new THREE.PerspectiveCamera(); for (const s of [this.fineScene, this.softScene]) this.engine.renderer.compile(s, camera); }
  reset() { this.last = null; this.uniforms.uCamVel.value.set(0, 0, 0); }
  /** Before the frame. dt = 0 keeps the last camera speed. */
  update(camera, position, dt) {
    const E = this.engine, u = this.uniforms, p = camera.projectionMatrix.elements, speed = u.uCamVel.value;
    if (dt > 0) { this.last ??= position.clone(); speed.copy(position).sub(this.last).divideScalar(dt); if (speed.length() > 120) speed.set(0, 0, 0); this.last.copy(position); }
    u.uPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / E.H; u.uLateZ.value.set(p[10], p[14]);
    u.uLate.value.z = Math.max(0.5, E.post.settings.motionBlur * 1.15) / 60;
  }
  /** Takes the finished picture as a texture and returns the one with the effects on it. */
  render(renderer, camera, picture) {
    const E = this.engine, u = this.uniforms;
    const shown = m => m.visible, fine = this.fineScene.children.some(shown), soft = this.softScene.children.some(shown); if (!fine && !soft) return picture;
    this.half.setSize(Math.ceil(E.W / 2), Math.ceil(E.H / 2)); this.half2.setSize(this.half.width, this.half.height); this.far.setSize(this.half.width, this.half.height);
    camera.updateProjectionMatrix(); u.uSceneZ.value = E.depth; // the projection comes back without the jitter
    // The motion blur target is ours to draw on, its input is already spent. Any other picture may be history of the temporal filter and is copied.
    const blurred = E.post.rMB, target = blurred?.texture === picture ? blurred : this.out;
    if (target === this.out) { target.setSize(E.W, E.H); this.copy.u.tS.value = picture; this.copy.render(renderer, target); }
    if (soft) {
      this.open.render(renderer, this.far);
      u.uLate.value.x = 1 / this.half.width; u.uLate.value.y = 1 / this.half.height;
      renderer.setRenderTarget(this.half); renderer.setClearColor(0, 0); renderer.clear(true, false, false); renderer.render(this.softScene, camera);
      let sprites = this.half; if (E.post.settings.motionBlur > 0) { const m = this.smear.u; m.tS.value = this.half.texture; m.tPre.value = E.rPre.texture; m.uShutter.value = E.post.mblur.u.uShutter.value; this.smear.render(renderer, sprites = this.half2); }
      this.join.u.tS.value = sprites.texture; this.join.render(renderer, target);
    }
    if (fine) { u.uLate.value.x = 1 / target.width; u.uLate.value.y = 1 / target.height; renderer.setRenderTarget(target); renderer.render(this.fineScene, camera); }
    return target.texture;
  }
  dispose() {
    for (const m of [...this.fineScene.children, ...this.softScene.children]) { m.geometry.dispose(); m.material.dispose(); }
    this.out.dispose(); this.half.dispose(); this.half2.dispose(); this.far.dispose(); this.copy.material.dispose(); this.open.material.dispose(); this.smear.material.dispose(); this.join.material.dispose();
  }
}
