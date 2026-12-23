// Height map of the car seen from above, in car space. Leaves slide over it and rain splashes on it, whatever the car looks like.
import * as THREE from 'three';
import { rt } from '../../core/pass.js';
import { v } from './common.js';

const W = 64, H = 144;

export class CarShape {
  constructor(renderer, spec) {
    this.renderer = renderer; this.size = v(new THREE.Vector3(spec.width, spec.height, spec.length)); this.map = v(this.simple(spec)); this.target = null;
  }
  /** Rough speedster body until the real one is known: long bonnet, open cockpit, two humps, falling tail. */
  simple(spec) {
    const d = new Float32Array(W * H * 4);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = ((i + 0.5) / W - 0.5) * 2, z = ((j + 0.5) / H - 0.5) * 2, r = Math.abs(x) ** 3.2 + Math.abs(z) ** 5, k = (j * W + i) * 4, hump = Math.exp(-(((Math.abs(x) - 0.38) / 0.17) ** 2)) * Math.exp(-(((z + 0.34) / 0.26) ** 2));
      d[k] = 0.60 + 0.24 * (1 - Math.min(1, z + 0.45) ** 2) * (1 - x * x * 0.5) + hump * 0.32 - 0.16 * Math.max(0, r - 0.4); d[k] = Math.min(d[k], spec.height); d[k + 1] = r < 1 ? 1 : 0;
    }
    const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }
  /** Photographs the given car object from above. Its own matrixWorld is taken as car space. */
  capture(root) {
    const s = this.size.value, scene = new THREE.Scene(), inv = root.matrixWorld.clone().invert();
    const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: 'precision highp float; in vec3 position; uniform mat4 modelMatrix; uniform vec3 uSize; out float vY; void main(){ vec4 p=modelMatrix*vec4(position,1.); vY=p.y; gl_Position=vec4(p.x/uSize.x*2.,p.z/uSize.z*2.,1.-p.y*.8,1.); }', fragmentShader: 'precision highp float; in float vY; out vec4 o; void main(){ o=vec4(vY,1.,0.,1.); }', uniforms: { uSize: this.size } });
    root.traverse(m => { if (!m.isMesh) return; const c = new THREE.Mesh(m.geometry, mat); c.frustumCulled = false; c.matrixAutoUpdate = false; c.matrix.multiplyMatrices(inv, m.matrixWorld); scene.add(c); });
    scene.updateMatrixWorld(true); this.target?.dispose(); this.target = rt(W, H, { depthBuffer: true });
    const r = this.renderer; r.setRenderTarget(this.target); r.setClearColor(0, 0); r.clear(true, true, false); r.render(scene, new THREE.Camera()); r.setRenderTarget(null); mat.dispose(); this.map.value.dispose(); this.map.value = this.target.texture;
  }
  dispose() { this.map.value.dispose(); this.target?.dispose(); }
}
