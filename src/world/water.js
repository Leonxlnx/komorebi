// The creek: a ribbon along the layout's creek line. Depth comes from the ground below, so banks, stones and the ford shape the shore by themselves.
import * as THREE from 'three';
import { createMaterial, applyMaterial } from '../core/material.js';
import { smoothstep } from '../core/rng.js';
import { RIPPLE_GLSL } from './fx/rain.js';

const ACROSS = 10, LIMIT = 496;
const SPAN = 12, TEXEL = 0.2; // foam map: metres across and size of a texel

/** Where stones break the surface: a collar on the upstream side and two arms of a wake behind each one. x across, y along the creek. */
function foamMap(C, rocks) {
  const w = SPAN / TEXEL, h = Math.ceil(C.length / TEXEL) + 1, d = new Uint8Array(w * h), cell = new Map(), key = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
  for (let i = 0; i < C.n; i++) { const k = key(C.x[i], C.z[i]); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(i); }
  for (let j = 0; j < rocks.count; j++) {
    const x = rocks.x[j], z = rocks.z[j], r = rocks.scale[j] * 0.72; if (r < 0.14) continue; let i = -1, best = 64;
    for (const a of [-8, 0, 8]) for (const b of [-8, 0, 8]) for (const q of cell.get(key(x + a, z + b)) || []) { const e = (C.x[q] - x) ** 2 + (C.z[q] - z) ** 2; if (e < best) { best = e; i = q; } }
    if (i < 0 || (C.fall && i > C.fall.lip && i < C.fall.foot)) continue; const dx = x - C.x[i], dz = z - C.z[i], lat = dx * C.tz[i] - dz * C.tx[i], at = C.s[i] + dx * C.tx[i] + dz * C.tz[i];
    if (Math.abs(lat) > C.width[i] / 2 + r || rocks.y[j] + r * 0.9 < C.y[i]) continue; // stones that stay below the surface leave no trace
    const reach = r * 4 + 0.8;
    for (let b = Math.max(0, Math.floor((at - r - 0.4) / TEXEL)); b <= Math.min(h - 1, (at + reach) / TEXEL); b++) for (let a = Math.max(0, Math.floor((lat - r * 2 - 0.6 + SPAN / 2) / TEXEL)); a <= Math.min(w - 1, (lat + r * 2 + 0.6 + SPAN / 2) / TEXEL); a++) {
      const u = a * TEXEL - SPAN / 2 - lat, v = b * TEXEL - at, e = Math.hypot(u, v) - r, collar = Math.exp(-((e / 0.13) ** 2)) * smoothstep(r * 0.5, -r * 0.6, v), fade = 1 - smoothstep(0, reach, v), arm = v > 0 ? Math.exp(-(((Math.abs(u) - r * 0.85 - v * 0.12) / (0.1 + v * 0.07)) ** 2)) * fade * 0.85 : 0;
      d[b * w + a] = Math.max(d[b * w + a], 255 * Math.max(collar, arm));
    }
  }
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return { t, w: w * TEXEL, h: h * TEXEL };
}

export function createWater(engine, { creek: C, rocks }) {
  const p = [], uv = [], idx = [], f = C.fall; let row = -1;
  for (let i = 0; i < C.n; i++) {
    if (Math.max(Math.abs(C.x[i]), Math.abs(C.z[i])) > LIMIT || (f && i === f.lip + 1)) { row = -1; continue; } // the fall itself belongs to cascade.js
    const base = p.length / 3, half = C.width[i] / 2 + 0.8;
    for (let k = 0; k <= ACROSS; k++) { const lat = (k / ACROSS * 2 - 1) * half; p.push(C.x[i] + C.tz[i] * lat, C.y[i], C.z[i] - C.tx[i] * lat); uv.push(lat, C.s[i]); }
    if (row >= 0) for (let k = 0; k < ACROSS; k++) { const a = row + k, b = base + k; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    row = base;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal; if (N.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
  const foam = foamMap(C, rocks);
  const material = createMaterial({
    name: 'creek', blend: true, attrs: ['uv'], uniforms: { uRippleTex: { get value() { return engine.rippleTex?.value ?? null; } }, uRain: { get value() { return engine.rain?.value ?? 0; } }, uFoamTex: { value: foam.t }, uProbePos: { get value() { return engine.probe.pos; } }, uFoam: { value: new THREE.Vector3(1 / foam.w, 1 / foam.h, f ? C.s[f.foot] : -1e4) } }, // the rain is created after the world
    varyings: 'float vDepth;', vertexDecl: 'float groundHeight(vec2 p);', uniformsGLSL: `uniform sampler2D uRippleTex, uFoamTex; uniform vec3 uFoam, uProbePos; uniform float uRain; ${RIPPLE_GLSL}`,
    vertex: 'vec3 vertexWorld(vec3 wp, Vertex v, float t){ vDepth=wp.y-groundHeight(wp.xz); return wp; }',
    surface: /* glsl */`
      // Stream coordinates: x across, y along in metres. Water runs slower at the banks, waves are stretched along the current.
      float waves(vec2 q,float t){ return vnoise(vec2(q.x*2.3,(q.y-t*.85)*1.15))+.55*vnoise(vec2(q.x*4.9+3.,(q.y-t*1.25)*2.7))+.26*vnoise(vec2(q.x*11.+7.,(q.y-t*1.05)*7.)); }
      void surface(inout Surface s){
        float depth=max(vDepth,0.); vec2 q=vUV; float t=uTime, e=.045, h=waves(q,t); vec2 d=vec2(waves(q+vec2(e,0.),t)-h,waves(q+vec2(0.,e),t)-h)/e;
        float riffle=smoothstep(.52,.78,vnoise(vec2(q.y*.09,2.))), dist=distance(uCam,vWP), far=smoothstep(60.,12.,dist);
        // Below the waterfall the pool boils: white where the veils land, long ragged tongues that drift out, calm at the outflow.
        float below=q.y-uFoam.z, foot=below>-3.&&below<12.?1.:0., boil=foot*exp(-max(below-.6,0.)*.55)*smoothstep(3.6,2.2,abs(q.x));
        d*=(.026+.060*riffle+.08*boil)*mix(.25,1.,far)*smoothstep(0.,.12,depth);
        vec3 along=normalize(dFdx(vWP)*dFdy(q.x)-dFdy(vWP)*dFdx(q.x)), side=normalize(cross(vec3(0.,1.,0.),along)); if(dot(along,dFdx(vWP)*dFdx(q.y)+dFdy(vWP)*dFdy(q.y))<0.) along=-along;
        if(dot(side,dFdx(vWP)*dFdx(q.x)+dFdy(vWP)*dFdy(q.x))<0.) side=-side; vec2 rings=rippleAt(vWP.xz)*.35*far;
        s.normal=normalize(s.normal-side*d.x-along*d.y+vec3(rings.x,0.,rings.y));
        // Foam hangs on stones and shallow riffles and is drawn out into fine threads by the current.
        float wake=texture(uFoamTex,vec2(q.x*uFoam.x+.5,q.y*uFoam.y)).r, shallow=smoothstep(.24,.05,depth)*(.25+.75*riffle), src=max(wake,max(max(shallow*.52,smoothstep(.030,.006,depth)*.55),foot*(.95*boil+.45*exp(-max(below,0.)*.22))));
        float bend=vnoise(vec2(q.x*1.7,(q.y-t*.6)*.7))*1.6, a=vnoise(vec2(q.x*13.+bend*3.,(q.y-t*.8)*1.9)), b=vnoise(vec2(q.x*31.+bend*5.,(q.y-t*.85)*5.)), c=vnoise(vec2(q.x*70.,(q.y-t*.9)*21.));
        float thread=1.-abs(a*2.-1.)*1.25, grain=thread*.50+b*.32+mix(.5,c,far)*.18, foam=smoothstep(.80,1.22,src*.78+grain*.72)*smoothstep(.06,.22,src)*smoothstep(.004,.03,depth);
        s.albedo=mix(vec3(.012,.019,.015),vec3(.46,.49,.48),foam); s.roughness=.95; /* rough for the core, which would add its own bright reflection at flat angles */ s.ao=1.;
        // Calm water is a mirror. The core blurs reflections on purpose, here the probe is read directly and corrected for the distance to its centre.
        vec3 V=normalize(uCam-vWP), n=normalize(mix(s.normal,vec3(0.,1.,0.),.35*(1.-riffle))), r=reflect(-V,n); r.y=abs(r.y)+.02; vec3 o=vWP-uProbePos; float bq=dot(o,r), rad=18.; vec3 hit=length(o)<rad?o+r*(-bq+sqrt(max(bq*bq-dot(o,o)+rad*rad,0.))):r;
        hit.y=max(hit.y,.10*length(hit.xz)); vec4 vis=skyVisSH(vWP+vec3(0.,.25,0.),vRelH+.25); // under the crowns the water mirrors leaves, not the open sky
        vec3 sky=mix(skyRadiance(vec3(0.,1.,0.))*uLeafBounce*vec3(.17,.16,.17),envAt(hit,1.1+dist*.03)*.8,.15+.85*smoothstep(.10,.9,visRadiance(vis,r))); float fr=.02+.98*pow(1.-saturate(dot(V,n)),5.);
        // The current breaks the mirror into long bright and dark bands, so moving water never looks like a paved plane.
        float band=vnoise(vec2(q.x*3.1+bend*1.2,(q.y-t*.75)*.62))*.6+vnoise(vec2(q.x*9.+bend*2.,(q.y-t*.9)*1.9))*.4; sky*=mix(.10,1.15,smoothstep(.42,.92,band+(h-.9)*.30));
        s.emissive=mix(vec3(luma(sky)),sky,.75)*min(fr,.34)*(1.-foam)*smoothstep(.0,.05,depth); s.f0=0.;
        s.opacity=max(1.-exp(-depth*8.5),foam*.85)*smoothstep(0.,.02,vDepth);
      }`,
  });
  const mesh = new THREE.Mesh(g); mesh.name = 'creek'; mesh.renderOrder = -1; applyMaterial(mesh, material, { shadow: false, probe: false }); mesh.frustumCulled = false; engine.addMesh(mesh); return mesh;
}
