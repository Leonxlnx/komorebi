// Live reflection cube around the car. One or more faces per frame, mipmapped for rough reflections.
import * as THREE from 'three';
import { LAYER } from './layers.js';
export class Probe {
  constructor(size = 192) {
    this.rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }); this.rt.texture.colorSpace = THREE.NoColorSpace;
    this.uEnv = { value: this.rt.texture }; this.face = 0; this.pos = new THREE.Vector3(); this.warm = 0;
    // OpenGL cube map convention, so shaders can sample with the plain world direction
    const T = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], U = [[0, -1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
    this.cams = T.map((t, i) => { const c = new THREE.PerspectiveCamera(90, 1, 0.3, 400); c.layers.set(LAYER.PROBE); c.matrixAutoUpdate = false; c.userData.rot = new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(...t), new THREE.Vector3(...U[i])); return c; });
  }
  renderFace(renderer, scene, f, last) {
    const c = this.cams[f]; c.matrix.copy(c.userData.rot).setPosition(this.pos); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    this.onFace?.(this.pos, c); this.rt.texture.generateMipmaps = last; renderer.setRenderTarget(this.rt, f); renderer.clear(); renderer.render(scene, c);
  }
  update(renderer, scene, faces = 1) { if (this.warm < 6) faces = 6; for (let i = 0; i < faces; i++) { this.renderFace(renderer, scene, this.face, i === faces - 1); this.face = (this.face + 1) % 6; this.warm++; } }
}
