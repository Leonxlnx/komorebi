// Test page for the broadleaf trees.
//   ?scene=forest  lane with a junction, trees on both sides like in R03, R05 and R07
//   ?scene=lineup&set=maple  all variants of a species side by side  (&lod=2 forces a LOD)
//   ?scene=lods&set=beech,maple&v=0  one tree per species in all LODs side by side
//   ?scene=cards   contact sheet of the baked textures (&map=normal|ao|height, &tex=near|far|bark|book)
import * as THREE from 'three';
import { createLab, fail } from './lab.js';
import { Pass } from '../src/core/pass.js';
import { createMaterial } from '../src/core/material.js';
import { rng, noise2, smoothstep } from '../src/core/rng.js';
import { buildBroadleaf } from '../src/assets/trees/broadleaf.js';
import { bakeLeafCards } from '../src/assets/trees/broadleaf/leaves.js';
import { bakeBark } from '../src/assets/trees/broadleaf/bark.js';
import { LEAVES } from '../src/assets/trees/broadleaf/species.js';

const q = new URLSearchParams(location.search), scene = q.get('scene') || 'forest', set = q.get('set');

const place = (E, name, v, list) => list.length && E.scatter.add({ name, instances: new Float32Array(list.flat()), ...v });
const pushCrowns = (out, v, list) => { for (const [x, , z, s] of list) out.push(x, z, v.crown.centerH * s, v.crown.radius * s, v.crown.halfHeight * s, v.crown.density, 0); };

// distance to the border of the open ground: lane plus a clearing ahead
const open = (x, z) => { const lane = Math.abs(x + Math.sin(z * 0.05) * 1.2) - 4.4, e = Math.hypot((x + 3) / 15, (z - 22) / 8.5), clearing = (e - 1) * 9; return Math.min(lane, clearing) + (noise2(x * 0.35, z * 0.35, 4) - 0.5) * 1.6; };

function plantForest(T, H) {
  const r = rng(21), lists = {}, spots = [], cell = new Map(), key = (x, z) => Math.floor(x / 4) * 5000 + Math.floor(z / 4);
  const free = (x, z, d) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of cell.get(key(x + a * 4, z + b * 4)) || []) if (Math.hypot(s[0] - x, s[1] - z) < Math.min(d, 4)) return false; return true; };
  const add = (kind, x, z, s, sink = 0.05) => { const i = Math.floor(r() * T[kind].length), k = `${kind}:${i}`; (lists[k] ||= []).push([x, H(x, z) - sink, z, s, r() * 6.283, r.gauss() * 0.025, r.gauss() * 0.025, r()]); const c = key(x, z); if (!cell.has(c)) cell.set(c, []); cell.get(c).push([x, z]); };
  const R = +(q.get('range') || 125);
  for (let k = 0; k < 9000; k++) { // trees
    const x = r.range(-R, R), z = r.range(-R, R), c = open(x, z); if (c < 1.3 || !free(x, z, 3.1)) continue;
    const n = noise2(x * 0.045 + 3, z * 0.045, 9), left = smoothstep(-4, 6, x) * smoothstep(40, 14, z); // maples on the left, evergreen wall ahead and right
    const kind = r() < left * 0.75 ? (r() < 0.7 ? 'maple' : 'beech') : n > 0.62 ? 'beech' : r() < 0.1 ? 'maple' : 'broadleaf'; add(kind, x, z, r.range(0.82, 1.15));
  }
  for (let k = 0; k < 26000; k++) { // bushes close the edge, saplings fill the gaps
    const x = r.range(-R, R), z = r.range(-R, R), c = open(x, z); if (c < 0.7) continue; const left = smoothstep(0, 5, x) * smoothstep(30, 12, z), edge = smoothstep(7, 2, c);
    if (r() < edge * (1 - left * 0.93) * 0.9 + 0.03 && free(x, z, 1.5)) add('bushwall', x, z, r.range(0.75, 1.25), 0.1); else if (r() < 0.06 + left * 0.06 && free(x, z, 1.4)) add('sapling', x, z, r.range(0.7, 1.3));
  }
  return lists;
}

/** Forest floor in the colours of the reference: single dry leaves on dark soil beside a brown lane. The ground of the lab is too bright, it pulls the exposure of the trees down. */
function addLitter(E, H, lane) {
  const n = 385, size = 256, g = new THREE.PlaneGeometry(size, size, n - 1, n - 1).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, H(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  E.add(g, createMaterial({ name: 'litter', defines: { POROUS: 1, RECEIVE_CAR_AO: 1 }, surface: `
    vec4 leaves(vec2 p,float seed){ vec2 i=floor(p),f=fract(p)-.5; vec3 h=hash32(i+seed); float a=h.x*6.283,c=cos(a),s=sin(a); vec2 q=mat2(c,-s,s,c)*(f-(h.yz-.5)*.5); float d=length(q*vec2(1.,2.1)); return vec4(mix(vec3(.05,.03,.018),mix(vec3(.17,.085,.035),vec3(.14,.10,.06),h.y),h.z)*(.7+.5*smoothstep(-.3,.3,q.y)),smoothstep(.42,.38,d)); }
    void surface(inout Surface s){ vec2 p=vWP.xz; float far=smoothstep(6.,26.,distance(vWP,uCam)),l=${lane ? 'smoothstep(2.4,3.4,abs(p.x+sin(p.y*.05)*1.2)+fbm(p*3.)*.9)' : '1.'}; vec3 c=mix(vec3(.022,.016,.011),vec3(.05,.036,.025),fbm(p*7.)); vec3 mean=mix(vec3(.05,.033,.021),vec3(.085,.052,.03),fbm(p*2.1));
      vec4 a=leaves(p*13.,1.),b=leaves(p*11.+.4,7.),d=leaves(p*16.+.7,3.); c=mix(c,d.rgb,d.a); c=mix(c,a.rgb,a.a); c=mix(c,b.rgb,b.a); c=mix(c,mean,far); s.albedo=mix(vec3(.075,.058,.043)*(.8+.4*fbm(p*4.)),c,l); s.roughness=.92; }` }));
}

/** Contact sheet of one texture array. */
function sheet(E, tex, layers, cols, aspect) {
  const map = q.get('map') || 'color', p = new Pass('sheet', `uniform sampler2DArray t; uniform vec4 g; uniform int m; void main(){ vec2 c=vec2(uv.x,1.-uv.y)*g.xy; vec2 f=fract(c); float l=floor(c.x)+floor(c.y)*g.x+g.w; if(l>=g.z){ o=vec4(0.); return; } f.y=1.-f.y; vec4 v=texture(t,vec3(f,l)); vec3 k=m==0?mix(vec3(.18),v.rgb,step(.5,v.a)):m==1?vec3(v.rg,1.):m==2?vec3(v.a):m==3?vec3(v.b):vec3(v.a); if(m!=1) k=pow(k,vec3(1./2.2)); o=vec4(k,1.); }`,
    { t: { value: map === 'color' || map === 'alpha' ? tex.color : tex.normal }, g: { value: new THREE.Vector4(cols, Math.round((cols * aspect * innerHeight) / innerWidth) || 1, layers, +(q.get('from') || 0)) }, m: { value: { color: 0, normal: 1, ao: 2, height: 3, alpha: 4 }[map] } });
  E.renderer.setViewport(0, 0, innerWidth, innerHeight); p.render(E.renderer, null);
}

try {
  await new Promise(r => setTimeout(r, 30)); // lets the page finish loading before the long build
  const flat = scene !== 'forest', shots = {
    chase: [[-1.0, 1.7, -5.2], [1.4, 1.15, 3], 48], wall: [[1.2, 1.7, 1], [-4.5, 1.7, 20], 48], maple: [[-1.5, 1.6, -4], [6.5, 1.9, 9], 48], tall: [[0.5, 1.6, 4], [1.5, 4.2, 22], 52],
    edge: [[-1.6, 1.5, 8], [-6.5, 1.5, 12], 45], close: [[2.2, 1.6, 2], [7.5, 2.6, 7.5], 38], up: [[0, 1.6, 6], [5, 9, 14], 60], far: [[0, 2.2, -40], [0, 5, 30], 40],
  };
  const lab = await createLab({ ground: false, stubTrees: false, car: q.get('car') !== '0' && !flat, shots, ...(flat ? { height: () => 0 } : {}) }), E = lab.engine, t0 = performance.now(), tex = q.get('tex') || 'near'; if (scene !== 'cards') addLitter(E, lab.H, !flat);
  if (scene === 'cards' && tex !== 'book') { // textures only, no trees
    const a = tex === 'bark' ? { ...bakeBark(E.renderer), layers: 3 } : bakeLeafCards(E.renderer, set ? { [set]: LEAVES[set] } : LEAVES)[tex];
    window.__shot = async () => sheet(E, a, a.layers, +(q.get('cols') || 4), 1); await window.__shot(); window.__ready = true; throw null;
  }
  const T = window.T = buildBroadleaf(E, { only: set ? set.split(',') : null }); E.gl.finish(); console.log(`build ${(performance.now() - t0).toFixed(0)} ms`, JSON.stringify(T.info.textureMB));
  for (const k in T) if (Array.isArray(T[k])) console.log(k, T[k].map(v => `${v.tris.join('/')} h${v.height.toFixed(1)} r${v.radius.toFixed(1)} d${v.crown.density.toFixed(2)}`).join(' | '));

  if (scene === 'cards') {
    const b = T.info.book; window.__shot = async () => sheet(E, b, b.layers, +(q.get('cols') || 8), b.width / b.height); await window.__shot(); window.__ready = true;
  } else {
    const crowns = [], names = Object.keys(T).filter(k => Array.isArray(T[k])), base = window.__shot;
    if (scene === 'lods') { // the same tree in all four LODs, left to right, no fading; every species has its own place
      window.__lineup = names.map((n, k) => {
        const v = T[n][+(q.get('v') || 0)], gap = v.radius * 2 + 1.2, x = k * 160; v.lods.forEach((l, i) => { const list = [[x + gap * (1.5 - i), 0, 0, 1, +(q.get('yaw') || 0), 0, 0, +(q.get('seed') || 0.31)]]; place(E, `${n}-lod${i}`, { ...v, lods: [{ ...l, dist: 900 }], shadow: null, probe: null, cap: null }, list); pushCrowns(crowns, v, list); });
        return { x, top: v.height, D: gap * 2.6 }; });
    } else if (scene === 'forest') { for (const [k, list] of Object.entries(plantForest(T, lab.H))) { const [n, i] = k.split(':'); place(E, k, T[n][i], list); pushCrowns(crowns, T[n][i], list); } }
    else { let x = 0; const row = names.flatMap(n => T[n].map((v, i) => [n, i, v])), at = row.map(([, , v]) => { x += v.radius + 1; const c = x; x += v.radius + 1; return c; }), W = x, top = Math.max(...row.map(o => o[2].height)), only = q.get('lod'), D = Math.max(W * 0.62, top * 1.35);
      row.forEach(([n, i, v], k) => { let u = v; if (only !== null) u = { ...v, lods: [{ ...v.lods[+only], dist: 900 }], shadow: null, probe: null, cap: null }; const list = [[W / 2 - at[k], 0, 0, 1, +(q.get('yaw') || 0), 0, 0, +(q.get('seed') || 0.31)]]; place(E, `${n}${i}`, u, list); pushCrowns(crowns, v, list); });
      window.__lineup = [{ x: 0, top, D }]; }
    lab.setCrowns(crowns);
    window.__shot = async s => { // "move:<shot>:<frames>:<dx>,<dz>" drives the camera and stops on the last frame; "row<dist>~<species>" looks at a lineup, "at_x_y_z_x_y_z_fov" from anywhere to anywhere
      const cam = lab.camera; if (s.startsWith('row')) { const [far, k] = s.slice(3).split(/[:~]/), { x, top, D } = window.__lineup[+(k || 0)], d = +far || D; cam.fov = 48; cam.position.set(x, 1.7, -d); cam.lookAt(x, top * 0.46, 0); cam.updateMatrixWorld(); E.post.reset = true; return lab.draw(40); }
      if (s.startsWith('at')) { const [x, y, z, a, b, c, fov] = s.slice(3).split('_').map(Number); cam.fov = fov; cam.position.set(x, y, z); cam.lookAt(a, b, c); cam.updateMatrixWorld(); E.post.reset = true; return lab.draw(30); }
      if (s.startsWith('move')) { const [, shot, n, d] = s.split(':'), [dx, dz] = d.split('_').map(Number); await base(shot); for (let k = 0; k < +n; k++) { cam.position.x += dx; cam.position.z += dz; cam.updateMatrixWorld(); lab.draw(1); } return; }
      if (s === 'chase' || q.get('full')) return base(s);
      const draw = lab.draw; lab.draw = () => draw(30); await base(s); lab.draw = draw;
    };
    if (scene === 'forest') await lab.ready('chase'); else { await window.__shot('row'); window.__ready = true; }
  }
} catch (e) { if (e) fail(e); }
