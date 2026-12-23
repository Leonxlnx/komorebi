// The waterfall above the bridge of the Bachweg: a broken rock step across the creek, white veils in two stages and spray at the foot.
// Local frame: x across the creek, y above the pool, z downstream from the lip. The ground behind the rock is shaped by layout/creek.js.
import * as THREE from 'three';
import { rng, smoothstep } from '../core/rng.js';
import { createMaterial, applyMaterial } from '../core/material.js';
import { Kit, fbm3, noise3 } from '../assets/props/kit.js';
import { L } from '../assets/props/layers.js';
import { propKit } from '../assets/props/index.js';
import { pack } from '../assets/props/rocks.js';

const mix = (a, b, t) => a + (b - a) * t, bump = x => Math.exp(-x * x), n1 = (x, s) => noise3(x, s * 3.7, 1.3, 40 + s);
const HALF = 8.8; // half width of the rock face

/** The step at one place across the creek: ledge height, front of the upper and of the lower face, height of the rock at the lip. */
function shape(drop) {
  return {
    ledge: x => 2.3 + 0.3 * n1(x * 0.5, 1) + 0.28 * smoothstep(0.1, 0.5, x), upper: x => 0.3 + 0.3 * n1(x * 0.6, 2), lower: x => 1.75 + 0.4 * n1(x * 0.7, 3),
    // Two stones stand in the lip and split the water, shoulders close it on both sides.
    lip: x => drop - 0.1 + 0.5 * bump((x + 0.72) / 0.27) + 0.42 * bump((x - 1.18) / 0.22) + smoothstep(2.1, 3.1, Math.abs(x)) * (0.7 + 0.35 * n1(x * 0.8, 4)),
  };
}

/** Broken blocks: tilted beds of uneven thickness, cut by joints. Returns [push out of the face, depth of the crack]. */
function blocks(x, y) {
  const q = y + x * 0.09 + 0.12 * noise3(x * 0.9, y * 0.9, 0, 7), b = q / 0.56 + 0.5 * n1(q * 0.9, 5), row = Math.floor(b), fy = b - row, w = 0.9 + 0.75 * Math.abs(n1(row * 1.7, 6)), a = x / w + row * 0.37 + n1(row * 2.3, 8), col = Math.floor(a), fx = a - col;
  const push = 0.3 * noise3(row * 5.1 + 0.3, col * 3.3 + 0.7, 2, 9) + (fx - 0.5) * 0.16 * n1(row + col * 2.1, 10) + (0.5 - fy) * 0.07, rim = Math.min(fy, 1 - fy) * 0.56, side = Math.min(fx, 1 - fx) * w;
  return [push, 1 - smoothstep(0.02, 0.1, Math.min(rim, side))];
}

const ROWS = [[3, 14, 2, 8, 13, 2, 6, 3], [1, 7, 1, 4, 7, 1, 3, 2], [1, 3, 1, 2, 3, 1, 1, 1]], STEP = [0.14, 0.28, 0.6];
function rockFace(lod, S, drop, ground) {
  const k = new Kit(1, lod); k.b = { ...k.b, layer: L.rock }; const cols = [], us = Math.round(HALF * 2 / STEP[lod]), rows = ROWS[lod], nv = rows.reduce((a, b) => a + b, 0);
  for (let i = 0; i <= us; i++) {
    const x = (i / us * 2 - 1) * HALF, ax = Math.abs(x), M = S.ledge(x), a0 = S.upper(x), a1 = S.lower(x), top = S.lip(x);
    const mid = [[a1 + 1.1, -1], [a1 + 0.45, -0.1], [a1, M - 0.1], [a1 - 0.14, M], [a0 + 0.24, M + 0.05], [a0 + 0.02, top - 0.12], [a0 - 0.16, top], [a0 - 1.1, top - 0.04], [a0 - 2.4, top - 0.9]];
    // Beside the water the face follows the ground and disappears into it at both ends.
    const w = smoothstep(2.5, 4.3, ax); let pts = mid;
    if (w > 0) {
      const thick = 0.55 - 1.15 * smoothstep(5.6, HALF, ax), crest = ground(x, -2.5) + 0.35 * thick + 0.35 * n1(x * 0.7, 11) * (1 - smoothstep(6, 8, ax)); let far = 9; while (far > 0 && ground(x, far) < crest - 1.3) far -= 0.2; const base = ground(x, far + 2.2) - 0.5;
      const at = y => { let a = far + 2.2; while (a > -2 && ground(x, a) < y) a -= 0.12; return a + thick; };
      pts = [0, 0.12, 0.45, 0.5, 0.56, 0.93, 1].map(f => { const y = mix(base, crest, f); return [at(y - 0.05), y]; }); pts.push([pts[6][0] - 1, crest - 0.12], [pts[6][0] - 2.2, crest - 0.9]);
      pts = pts.map((p, j) => [mix(mid[j][0], p[0], w), mix(mid[j][1], p[1], w)]);
    }
    const line = [pts[0]]; rows.forEach((n, j) => { for (let q = 1; q <= n; q++) line.push([mix(pts[j][0], pts[j + 1][0], q / n), mix(pts[j][1], pts[j + 1][1], q / n)]); }); cols.push(line);
  }
  const info = [], m = k.mark();
  k.grid(us, nv, (u, v) => {
    const x = (u * 2 - 1) * HALF, [z, y] = cols[Math.round(u * us)][Math.round(v * nv)], [push, crack] = blocks(x, y + z * 0.35), keep = 1 - smoothstep(drop - 0.35, drop - 0.05, y) * (1 - smoothstep(1.9, 2.6, Math.abs(x))) * 0.75;
    const rough = 0.09 * fbm3(x * 2.1, y * 2.1, z * 2.1, 12, 3) + 0.03 * noise3(x * 8, y * 8, z * 8, 13), d = (push - crack * 0.13) * keep + rough;
    const stream = (1 - smoothstep(1.9, 3.0, Math.abs(x))), under = smoothstep(-0.2, 0.5, S.ledge(x) - 0.12 - y) * (1 - smoothstep(0.3, 1.1, S.ledge(x) - y));
    info.push([mix(0.56, 0.06, stream), (1 - 0.62 * crack) * (1 - 0.25 * under) * mix(0.72, 1, smoothstep(-0.3, 0.12, push))]);
    return [x + 0.35 * d * n1(y * 2, 14), y + d * 0.45, z + d];
  }, () => [0, 0], { crease: 42 });
  for (let i = 0; i < info.length; i++) { const o = (m[0] + i) * 4; k.col[o] = info[i][0]; k.col[o + 3] = info[i][1]; }
  return pack(k);
}

/** The stone material of the forest, but soaked by the spray in every weather. */
function soaked(set, wet) { for (const m of [set.main, set.probe]) if (m) m.uniforms = { ...m.uniforms, uWet: { value: wet } }; return { ...set, withLod: r => soaked(set.withLod(r), wet) }; }

// Strands of the two stages: [centre, width, density].
const UPPER = [[-1.5, 1.15, 0.95], [0.25, 1.45, 1], [1.85, 0.7, 0.75], [-2.2, 0.35, 0.4], [0.95, 0.35, 0.45]], LOWER = [[-1.95, 0.8, 0.6], [-0.95, 1.5, 1], [0.35, 0.7, 0.5], [1.35, 1.25, 0.9], [2.15, 0.45, 0.4], [-0.25, 0.5, 0.5]];
const ACROSS = 8, G = 9.81;
function veils(S, drop, r) {
  const p = [], uv = [], col = [], idx = [];
  const strand = ([cx, w, dens], stage) => {
    const seed = r(), start = p.length / 3, lines = [], N = 5 + 15;
    for (let i = 0; i <= ACROSS; i++) {
      const e = i / ACROSS * 2 - 1, x = cx + e * w / 2, top = stage ? S.ledge(x) + 0.1 : drop + 0.02, bottom = stage ? -0.06 : S.ledge(x) + 0.03, z0 = (stage ? S.lower(x) : S.upper(x)) + 0.02, back = stage ? 0.9 : 1.3, total = Math.sqrt(2 * (top - bottom) / G), v0 = 1.05 + 0.25 * n1(x * 1.3 + stage * 5, 15);
      lines.push(Array.from({ length: N + 1 }, (_, j) => { if (j < 5) return [x, top + 0.02 * n1(x * 3 + j, 16), z0 - back * (1 - j / 5), -back * (1 - j / 5) / 1.6, 0]; const f = (j - 5) / 15, t = total * f; return [cx + (x - cx) * (0.8 + 0.75 * f) + 0.16 * f * n1(cx * 4 + stage, 17), top - 0.5 * G * t * t, z0 + v0 * t, t, f]; }));
    }
    for (let j = 0; j <= N; j++) for (let i = 0; i <= ACROSS; i++) { const q = lines[i][j]; p.push(q[0], q[1], q[2]); uv.push(q[0], q[3]); col.push(i / ACROSS, j < 5 ? (j / 5 - 1) : q[4], dens, seed); }
    for (let j = 0; j < N; j++) for (let i = 0; i < ACROSS; i++) { const a = start + j * (ACROSS + 1) + i, b = a + ACROSS + 1; idx.push(b, b + 1, a + 1, b, a + 1, a); }
  };
  for (const s of UPPER) strand(s, 0); for (const s of LOWER) strand(s, 1);
  // Spray: a few soft sprites that rise from the pool and from the ledge.
  const spray = (x, y, z, size) => { const seed = r(), o = p.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(x, y, z); uv.push(a, b); col.push(size, 0, 2, seed); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (const [x, , d] of LOWER) if (d > 0.7) for (let q = 0; q < 3; q++) spray(x + r.range(-0.4, 0.4), 0.2, S.lower(x) + 0.95 + r.range(-0.1, 0.5), r.range(0.55, 0.95));
  for (const [x, , d] of UPPER) if (d > 0.7) spray(x, S.ledge(x) + 0.15, S.upper(x) + 0.75, r.range(0.35, 0.5));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const veilMaterial = () => createMaterial({
  name: 'cascade', blend: true, side: 'double', attrs: ['uv', 'color'], varyings: 'float vLife;',
  vertex: /* glsl */`vec3 vertexWorld(vec3 wp,Vertex v,float t){
    vLife=0.; if(v.col.z<1.5) return wp+vec3(vnoise(vec2(wp.x*2.+wp.y,t*2.))-.5,0.,vnoise(vec2(wp.z*2.+wp.y,t*2.3))-.5)*.05*saturate(v.col.y);
    vLife=fract(t*(.32+.2*v.col.w)+v.col.w*7.); vec3 f=normalize(uCam-wp), x=normalize(cross(vec3(0.,1.,0.),f)), y=cross(f,x); float k=v.col.x*(.45+.75*vLife);
    return wp+vec3(0.,.75*vLife*v.col.x,0.)+(x*v.uv.x+y*v.uv.y)*k+f*.25; }`,
  surface: /* glsl */`
    void surface(inout Surface s){
      vec3 V=normalize(uCam-vWP); float sd=vCol.w, t=uTime; s.normal=normalize(V+vec3(0.,.9,0.)); s.roughness=.9; s.f0=0.; s.ao=1.;
      if(vCol.z>1.5){ float d=dot(vUV,vUV), n=fbm(vUV*1.3+vec2(sd*31.,-t*.5)); s.opacity=.34*pow(saturate(1.-d),1.5)*smoothstep(.25,.75,n)*sin(3.1416*vLife); if(s.opacity<.012) discard; s.albedo=vec3(.62,.66,.67); return; }
      // uv.y is the time since the lip, so the pattern speeds up and stretches while it falls.
      float f=vCol.y, k=saturate(f), v=vUV.y-t, far=smoothstep(22.,60.,distance(uCam,vWP));
      float a=vnoise(vec2(vUV.x*6.+sd*40.,v*4.3)), b=vnoise(vec2(vUV.x*19.+sd*17.,v*8.)), c=vnoise(vec2(vUV.x*52.+sd*9.,v*15.)), body=a*.42+mix(b*.36+c*.22,.29,far*.5);
      // Each strand has a dense core and frays into threads towards its sides, more so the farther it has fallen.
      float e=1.-abs(vCol.x*2.-1.+(vnoise(vec2(v*2.6,sd*23.))-.5)*.7*k+(vnoise(vec2(vUV.x*8.,v*3.))-.5)*.35), rim=smoothstep(.0,.85,e);
      float veil=smoothstep(.40-.05*k,.80,body*.75+rim*.50-.10*k)*smoothstep(.0,.25,e)*smoothstep(-1.,-.45,f);
      s.opacity=veil*vCol.z*mix(.55,.86,smoothstep(.0,.3,k)); if(s.opacity<.045) discard;
      s.albedo=mix(vec3(.17,.21,.20),vec3(.62,.66,.67),saturate(smoothstep(-.1,.35,f)*(.45+.9*body))); }`,
});

/** boulders: scatter variants of buildRocks().boulder. */
export function createCascade(engine, layout, boulders) {
  const f = layout.creek.fall; if (!f) return null;
  const S = shape(f.drop), X = (x, z) => f.x + f.tz * x + f.tx * z, Z = (x, z) => f.z - f.tx * x + f.tz * z, ground = (x, z) => layout.terrainAt(X(x, z), Z(x, z)) - f.pool, yaw = Math.atan2(f.tx, f.tz), r = rng(77);
  const stone = soaked(propKit(engine).mats.stone({ name: 'fall' }), 0.85), lods = [0, 1, 2].map(l => ({ parts: [{ geometry: rockFace(l, S, f.drop, ground), material: stone }], dist: [30, 80, 260][l] }));
  engine.scatter.add({ name: 'fallrock', instances: new Float32Array([f.x, f.pool, f.z, 1, yaw, 0, 0, 0.62]), radius: HALF + 5, height: f.drop + 2, lods, fade: 0.12, shadow: { lods: [1, 1, 2] }, probe: { lod: 2, dist: 60 } });
  // Wet blocks that fell from the step: below the veils, around the pool and at its outflow. [across, downstream, size]
  const lists = boulders.map(() => []);
  [[-3.4, 3.4, 1.15], [3.3, 3.2, 1.35], [0.2, 3.1, 0.62], [-1.75, 3.5, 0.5], [2.1, 3.9, 0.55], [-4.3, 5.6, 0.9], [4.4, 5.9, 0.75], [-3.5, 8.6, 0.6], [3.9, 9.3, 1.05], [-1.2, 10.2, 0.55], [1.3, 11.4, 0.7], [-2.7, 12.2, 1.0], [-3.1, -1.6, 0.8], [3.0, -1.9, 0.7]].forEach(([x, z, s], i) => {
    lists[i % lists.length].push(X(x, z), f.pool + Math.max(ground(x, z), -0.75) - 0.12 * s, Z(x, z), s, r() * 6.28, r.range(-0.15, 0.15), r.range(-0.15, 0.15), r()); });
  boulders.forEach((v, i) => engine.scatter.add({ ...v, name: `fallstone${i}`, instances: new Float32Array(lists[i]), lods: v.lods.map(l => ({ ...l, parts: l.parts.map(p => ({ ...p, material: soaked(p.material, 0.85) })) })) }));
  const mesh = new THREE.Mesh(veils(S, f.drop, r)); mesh.name = 'cascade'; mesh.position.set(f.x, f.pool, f.z); mesh.rotation.y = yaw; mesh.renderOrder = 1; mesh.updateMatrixWorld(true);
  applyMaterial(mesh, veilMaterial(), { shadow: false, probe: false }); engine.addMesh(mesh); return mesh;
}
