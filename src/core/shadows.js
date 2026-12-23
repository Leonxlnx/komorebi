// Three shadow cascades in one atlas. The fine one holds the car and what stands close, it is drawn every frame. The two coarse ones hold the forest:
// thousands of leaf cards on top of each other are expensive, but trees stand still, so they are only drawn again after some metres or some time.
import * as THREE from 'three';
import { G, MAX_CASCADES } from './globals.js';
import { LAYER } from './layers.js';

const FINE = 2048, COARSE = 1024; // texels per side of the first cascade and of the other two at scale 1
export class Shadows {
  constructor() {
    this.setScale(1);
    this.cams = Array.from({ length: MAX_CASCADES }, (_, i) => { const c = new THREE.OrthographicCamera(); c.layers.set(LAYER.SHADOW0 + i); c.matrixAutoUpdate = false; return c; });
    // radius of the covered sphere, distance of its centre in front of the camera, drawn again after so many metres or frames, but never more often than every `rest` frames
    this.cfg = [{ r: 9, d: 5.5, move: 0, every: 1, rest: 1 }, { r: 30, d: 22, move: 3, every: 10, rest: 4 }, { r: 90, d: 68, move: 12, every: 60, rest: 12 }];
    this.centers = this.cfg.map(() => new THREE.Vector3(1e9, 0, 0)); this.age = this.cfg.map(() => 1e9); this.enabled = true; this.force = true;
    this.onBeforeCascade = null; // (index, centre, radius) lets the scatter system fill its caster lists
  }
  /** Sharper forest shadows for the high quality levels. Only the two coarse maps grow: they are redrawn rarely, so it costs next to nothing. */
  setScale(k = 1) {
    if (this.k === k) return; this.k = k; this.rt?.depthTexture.dispose(); this.rt?.dispose(); const c = COARSE * k; this.size = [FINE, c, c]; this.offset = [[0, 0], [FINE, 0], [FINE, c]]; const W = FINE + c, H = Math.max(FINE, c * 2);
    const dt = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
    this.rt = new THREE.WebGLRenderTarget(W, H, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: dt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.rt.scissorTest = true; G.uShadowTex.value = dt; G.uShadowPx.value.set(W, H, FINE, c); this.force = true;
  }
  update(renderer, scene, camera, frame, passHook) {
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y *= 0.4; f.normalize(); let forest = false; // at most one of the two expensive ones per frame
    const L = G.uSunDir.value, up = Math.abs(L.y) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), S = G.uSight.value, toCar = Math.hypot(S.x - camera.position.x, S.y - camera.position.y, S.z - camera.position.z);
    for (let i = 0; i < MAX_CASCADES; i++) {
      const c = this.cfg[i], ctr = camera.position.clone().addScaledVector(f, i === 0 && S.w > 0 && toCar > 10 && toCar < 60 ? toCar : c.d); this.age[i]++;
      if (!this.force && i > 0) { if (forest || this.age[i] < c.rest || (this.age[i] < c.every && ctr.distanceTo(this.centers[i]) < c.move)) continue; forest = true; }
      this.age[i] = 0;
      const cam = this.cams[i], back = 70;
      cam.left = -c.r; cam.right = c.r; cam.top = c.r; cam.bottom = -c.r; cam.near = 0; cam.far = back + c.r * 1.6 + 12; cam.updateProjectionMatrix();
      const m = new THREE.Matrix4().lookAt(L, new THREE.Vector3(), up); // rotation only
      const inv = m.clone().invert(), p = ctr.clone().applyMatrix4(inv), t = (2 * c.r) / this.size[i]; // snap to whole texels so edges do not swim
      p.x = Math.round(p.x / t) * t; p.y = Math.round(p.y / t) * t; p.applyMatrix4(m);
      cam.matrix.copy(m).setPosition(p.addScaledVector(L, back)); cam.matrixWorld.copy(cam.matrix); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      G.uShadowMat.value[i].copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      G.uShadowInfo.value[i].set(...this.offset[i], t, cam.far);
      this.centers[i].copy(ctr);
      this.onBeforeCascade?.(i, ctr, c.r);
      this.rt.viewport.set(...this.offset[i], this.size[i], this.size[i]); this.rt.scissor.copy(this.rt.viewport);
      renderer.setRenderTarget(this.rt); renderer.clear(true, true, false);
      if (this.enabled) { passHook(i); renderer.render(scene(i), cam); }
    }
    this.force = false;
  }
}
