// Texture viewer for the conifer bakes: shows any layer of any array, lit from the upper left. Shots: <set>-<channel>-<layer>, for example bark-lit-0.
import * as THREE from 'three';
import { Pass } from '../src/core/pass.js';

export function atlasView(sets) {
  const canvas = document.getElementById('c'), renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true }); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.setSize(innerWidth, innerHeight, false);
  const maps = sets(renderer), pass = new Pass('atlas', `uniform sampler2DArray tC,tN; uniform float uL,uMode; uniform vec2 uAsp,uRep; vec3 enc(vec3 c){ return pow(max(c,0.),vec3(1./2.2)); }
    void main(){ vec2 q=uv*uAsp*uRep; if(q.x>uRep.x||q.y>uRep.y){ o=vec4(.1,.1,.12,1.); return; } vec4 c=texture(tC,vec3(q,uL)),n=texture(tN,vec3(q,uL)); vec2 t=n.rg*2.-1.; vec3 N=vec3(t,sqrt(max(1.-dot(t,t),0.))); vec3 bg=vec3(.35,.4,.45);
      if(uMode<.5) o=vec4(enc(c.rgb*2.2),1.); else if(uMode<1.5) o=vec4(mix(bg,enc(c.rgb*2.2),c.a),1.); else if(uMode<2.5) o=vec4(N*.5+.5,1.); else if(uMode<3.5) o=vec4(vec3(n.b),1.); else if(uMode<4.5) o=vec4(vec3(n.a),1.);
      else if(uMode>5.5){ c=textureLod(tC,vec3(q,uL),3.7); o=vec4(mix(bg,enc(c.rgb*2.2),saturate((c.a-.225)/.55)),1.); } else { vec3 L=normalize(vec3(-.6,.5,.75)); vec3 l=c.rgb*(saturate(dot(N,L))*2.2+.55)*n.a; o=vec4(mix(bg,enc(l*1.6),c.a),1.); } }`, { tC: { value: null }, tN: { value: null }, uL: { value: 0 }, uMode: { value: 0 }, uAsp: { value: new THREE.Vector2(1, 1) }, uRep: { value: new THREE.Vector2(1, 1) } });
  const modes = ['raw', 'color', 'normal', 'height', 'ao', 'lit', 'far'];
  window.__shot = async name => { const [set, mode, layer] = name.split('-'), m = maps[set], a = innerWidth / innerHeight; pass.u.tC.value = m.color; pass.u.tN.value = m.normal; pass.u.uL.value = +layer; pass.u.uMode.value = modes.indexOf(mode); const as = (m.aspect ?? 1) / a; pass.u.uAsp.value.set(as < 1 ? 1 / as : 1, as < 1 ? 1 : as); pass.u.uRep.value.setScalar(m.rep ?? 1); pass.render(renderer, null); };
  window.__ready = true;
}
