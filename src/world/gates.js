// Course markers: pairs of tall cloth banners (nobori) at the checkpoints. The next pair glows softly in vermilion, passed ones turn pale.
import * as THREE from 'three';
import { createMaterial } from '../core/material.js';
import { LAYER } from '../core/layers.js';

const MAX = 48;
export function createGates(engine, layout) {
  const uNext = { value: -1 }, uCount = { value: 0 };
  const inst = new Float32Array(MAX * 8), buf = new THREE.InstancedInterleavedBuffer(inst, 8); buf.setUsage(THREE.DynamicDrawUsage);
  const geo = base => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.instanceCount = 0; return g; };
  const pole = new THREE.CylinderGeometry(0.022, 0.03, 4.5, 10, 9).translate(0, 2.25, 0), arm = new THREE.CylinderGeometry(0.011, 0.011, 0.72, 8).rotateZ(Math.PI / 2).translate(0.34, 4.32, 0);
  const cloth = new THREE.PlaneGeometry(0.62, 3.1, 8, 26).translate(0.345, 2.74, 0);
  const wood = createMaterial({ name: 'bannerPole', scatter: true, attrs: ['uv'], surface: 'void surface(inout Surface s){ float k=smoothstep(.05,.0,abs(fract(vUV.y*9.)-.5)-.42); s.albedo=mix(vec3(.16,.13,.055),vec3(.09,.07,.03),k)*(.85+.3*vnoise(vec2(vUV.x*30.,vUV.y*6.))); s.roughness=.5; }' });
  const fabric = createMaterial({ name: 'banner', scatter: true, attrs: ['uv'], side: 'double', uniforms: { uNext }, uniformsGLSL: 'uniform float uNext;',
    vertex: `void vertexObject(inout Vertex v){} vec3 vertexWorld(vec3 wp,Vertex v,float t){ float k=v.uv.x; float f=t*(3.1+uWind.z*2.4)+v.seed*3.; float a=k*(.05+.13*uWind.z); vec3 d=vec3(uWind.x,0.,uWind.y); return wp+d*a*(sin(f-v.uv.y*5.-k*3.)+.45*sin(f*1.9+v.uv.y*9.)+.7*uWind.z)+vec3(0.,-.03*k*k*(1.-v.uv.y),0.); }`,
    surface: `void surface(inout Surface s){ float idx=floor(vSeed+.5), st=idx-uNext; vec3 red=vec3(.50,.045,.022), white=vec3(.62,.60,.55); vec2 u=vUV; float leaf=0.; // mark: one leaf in a circle
        vec2 p=(u-vec2(.5,.80))*vec2(.62,3.1)/.20; float c=smoothstep(1.02,.98,length(p)); float a=smoothstep(.02,-.02,length(vec2(abs(p.x)+.38,p.y))-.86)*step(.03,abs(p.x)); 
        float stripe=step(.93,u.y)+step(u.y,.05); vec3 col=mix(red,white,max(c*(1.-a),stripe)); if(st<-.5) col=mix(col,vec3(luma(col))*1.2,.75);
        float weave=vnoise(vec2(u.x*420.,u.y*2100.)); s.albedo=col*(.86+.22*weave); s.trans=s.albedo*.75; s.roughness=.9; s.sheen=.3; if(abs(st)<.5) s.emissive=col*(.55+.25*sin(uTime*3.)); }` });
  const meshes = [[pole, wood], [arm, wood], [cloth, fabric]].map(([g, set]) => { const m = new THREE.Mesh(geo(g), set.main); m.userData = { mats: { main: set.main, pre: set.pre, shadow: set.shadow, probe: set.probe }, castShadow: true, inProbe: true, cascades: [0, 1] }; m.frustumCulled = false; engine.addMesh(m); return m; });
  const api = {
    hide() { for (const m of meshes) { m.geometry.instanceCount = 0; m.visible = false; } },
    show(route) {
      let n = 0; route.checkpoints.forEach((c, i) => { for (const side of [1, -1]) { if (n >= MAX) return; const off = c.width / 2 + 0.75, x = c.x + Math.cos(c.heading) * off * side, z = c.z - Math.sin(c.heading) * off * side; inst.set([x, layout.heightAt(x, z) - 0.12, z, 1, c.heading + (side > 0 ? 0 : Math.PI), 0, 0, i], n * 8); n++; } });
      buf.needsUpdate = true; for (const m of meshes) { m.geometry.instanceCount = n; m.visible = true; } api.next(1, false);
    },
    next(i) { uNext.value = i; },
  };
  api.hide(); return api;
}
