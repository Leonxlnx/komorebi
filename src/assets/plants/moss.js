// Moss cushions for stones, roots and soil: a lumpy skin with a photographed carpet of shoots, frayed at the border, with shoots standing at the rim.
// Cushions follow the lean of their instance, so they can sit on rocks and trunks.
import * as THREE from 'three';
import { createMaterial } from '../../core/material.js';
import { rng, noise2 } from '../../core/rng.js';
import { PlantMesh, V, UP, frame } from './mesh.js';

const { sin, cos, PI, pow, max, min } = Math;
// The skin has no atlas cell, it is textured from its position. color.b is the distance to the border.

function skin({ a, b, h, seed, lumps, pillows }, rings, steps) {
  const M = new PlantMesh(), rows = [], ns = seed * 3.1;
  const edge = t => 1 + 0.5 * (noise2(cos(t) * 1.4 + ns, sin(t) * 1.4 + 7, seed) - 0.5) + 0.34 * (noise2(cos(t) * 3.5 + ns, sin(t) * 3.5, seed) - 0.5);
  // several round pillows grown together, and a long flat skirt that runs out into the litter
  const r = rng(seed * 17), pillow = Array.from({ length: pillows }, (_, i) => { const t = i * 2.39996 + r(), d = i ? 0.62 * Math.sqrt((i + 0.2) / pillows) : 0.08, k = r.range(0.75, 1.15) * (1 - 0.35 * d); return { x: cos(t) * a * d, z: sin(t) * b * d, r: (0.5 * (a + b) * k * 1.15) / Math.sqrt(pillows * 0.55), h: h * k }; });
  const at = (q, t) => {
    const e = edge(t), x = cos(t) * a * q * e, z = sin(t) * b * q * e; let y = 0;
    for (const c of pillow) { const d2 = ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.r * c.r); if (d2 < 1) y = Math.hypot(y * 0.55, c.h * Math.sqrt(1 - d2) * 0.95) ; }
    const skirt = h * 0.42 * pow(max(0, 1 - q * q), 1.3) * (0.6 + 0.8 * noise2(x * lumps + 20 + ns, z * lumps + 20, seed));
    return V(x, max(y * min(1, (1 - q) * 5), skirt) - 0.007 * pow(q, 5), z);
  };
  for (let j = 0; j <= rings; j++) {
    const q = pow(j / rings, 0.85), row = [];
    for (let i = 0; i <= (j ? steps : 0); i++) {
      const t = (i / steps) * 2 * PI, p = at(q, t), e = 0.012, dA = at(min(1, q + e), t).sub(at(max(0, q - e), t)), dB = at(q, t + e).sub(at(q, t - e)), n = q < 0.03 ? UP : V().crossVectors(dB, dA).normalize();
      if (n.y < 0) n.negate();
      row.push(M.vert(p, n, V(1, 0, 0), 0, 0, 0, { tint: noise2(p.x * 9 + ns, p.z * 9, seed), ao: 0.4 + 0.6 * min(1, p.y / (h * 0.6)), flex: 1 - q, phase: 0 }));
    }
    if (j === 1) for (let i = 0; i < steps; i++) M.idx.push(rows[0][0], row[i + 1], row[i]);
    if (j > 1) for (let i = 0; i < steps; i++) M.quad(rows[j - 1][i], rows[j - 1][i + 1], row[i + 1], row[i]);
    rows.push(row);
  }
  return { mesh: M, at };
}
/** Shoots that stand up at the border and on the lumps, so the outline is soft. */
function rim(cells, at, r, n, size) {
  const M = new PlantMesh();
  for (let i = 0; i < n; i++) {
    const t = r() * 6.283, q = i % 5 < 2 ? r.range(0.7, 1.02) : 0.72 * Math.sqrt(r()), p = at(min(q, 1), t), c = cells['mossRim' + (i % 2)], d = V(cos(t) * q * 0.7 + r.gauss() * 0.25, 1, sin(t) * q * 0.7 + r.gauss() * 0.25).normalize(), L = size * r.range(0.6, 1.3), a = r() * 6.28;
    p.y = max(p.y - L * 0.4, -0.012); const f = frame(d, V(cos(a), 0.2, sin(a))); f.normal.addScaledVector(UP, 1.2).normalize();
    M.leaf(p, f, L, L * c.hw, c, { segs: 1, tint: r(), ao: 0.45, ao1: 1, flex: 0, flex1: 0.05, phase: r(), puff: 0.1 });
  }
  return M;
}

/** Skin material: the carpet is projected along one of three axes, picked per pixel and averaged over time, so nothing stretches on the flanks. Two scales hide the repetition. */
export function mossMaterial(tile) {
  const v = value => ({ value });
  return ({ name, last }) => createMaterial({
    name, scatter: true, attrs: ['uv', 'color'], side: 'front', probe: false, defines: { POROUS: 1, ...(last ? { LAST_LOD: 1 } : {}) },
    uniforms: { uMossC: v(tile.color), uMossN: v(tile.normal), uMossK: v(1 / tile.size) }, uniformsGLSL: 'uniform highp sampler2DArray uMossC,uMossN; uniform float uMossK;',
    varyings: 'vec3 vObj; vec3 vObjN;',
    vertex: 'void vertexObject(inout Vertex v){ vObj=v.pos*v.scale; vObjN=v.nrm;\n#ifdef LAST_LOD\nv.pos.y*=1.-smoothstep(uLodRange.z*.8,uLodRange.w,distance(iA.xyz,uCam));\n#endif\n}',
    alpha: /* glsl */`
      int mossAxis(){ vec3 w=pow(abs(normalize(vObjN)),vec3(5.)); float r=ditherNoise()*(w.x+w.y+w.z); return r<w.y?1:r<w.y+w.x?0:2; }
      vec2 mossUV(int k){ vec3 p=vObj+vSeed*3.; vec2 q=k==1?p.xz:k==0?p.zy:p.xy; return q*uMossK+vec2(vnoise(q*2.),vnoise(q*2.+40.))*.2; }
      float alphaAt(){ vec2 g=vObj.xz+vSeed*7.; float h=texture(uMossN,vec3(mossUV(1),0.)).b; return .5+(vCol.b*3.6-.95+(h-.5)*1.2+(vnoise(g*34.)-.5)*1.7+(vnoise(g*120.)-.5)*1.3)*1.2; }`,
    surface: /* glsl */`
      void surface(inout Surface s){
        int k=mossAxis(); vec2 p=mossUV(k), g=vObj.xz+vSeed*7.; vec4 a=texture(uMossC,vec3(p,0.)), n=texture(uMossN,vec3(p,0.)), b=texture(uMossC,vec3(p*.31+.4,0.));
        vec3 N=normalize(vN), T=normalize(vec3(1.,0.,0.)-N*N.x), B=cross(N,T); vec2 t=(n.rg*2.-1.)*.9;
        float patchy=vnoise(g*9.), age=smoothstep(.6,.9,vnoise(g*15.+30.)), rim=smoothstep(.34,.06,vCol.b+(vnoise(g*50.)-.5)*.2);
        vec3 c=a.rgb*mix(vec3(1.),b.rgb/max(luma(b.rgb),.01)*.6+luma(b.rgb)*7.,.35); c*=mix(vec3(.55,.74,.8),vec3(1.10,1.06,.82),patchy*.6+hash11(vSeed*331.)*.4); c=mix(c,luma(c)*vec3(1.6,1.03,.5),age*.45); c=mix(c,vec3(luma(c)),.30)*vec3(.98,.88,.8);
        c=mix(c,vec3(.06,.044,.028)*(.6+.8*n.a),rim*.75);
        s.albedo=c*(.75+.5*vCol.r); s.normal=normalize(N+T*t.x-B*t.y); s.roughness=.88; s.ao=mix(.25,1.,n.a*n.b*1.4)*vCol.g*(1.-.35*rim); s.sheen=.9; }`,
  });
}

const KINDS = [
  { name: 'moss-cushion', a: 0.17, b: 0.15, h: 0.07, seed: 2, lumps: 13, pillows: 4, n: 120, size: 0.021 },
  { name: 'moss-mat', a: 0.42, b: 0.27, h: 0.035, seed: 5, lumps: 9, pillows: 9, n: 140, size: 0.02 },
  { name: 'moss-hummock', a: 0.28, b: 0.25, h: 0.11, seed: 9, lumps: 11, pillows: 6, n: 150, size: 0.024 },
];
/** parts: skin plus rim shoots near, skin only further away. */
export function buildMoss({ cells }) {
  return KINDS.map(k => {
    const near = skin(k, 8, 24), mid = skin(k, 4, 13), far = skin(k, 2, 8);
    return { name: k.name, meshes: [near.mesh, mid.mesh, far.mesh], extra: [rim(cells, near.at, rng(k.seed), k.n, k.size), null, null], moss: true, dists: [9, 24, 60], shadow: [null, null, null], sink: 0.004, cap: [400, 1200, 3000], mat: { shade: [0.95, 1, 1], sun: [1.15, 1.05, 0.85], roughness: 0.7, sway: 0, flutter: 0.002 } };
  });
}
