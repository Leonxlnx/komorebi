// Test bench for props and stones.
//   ?mode=tex surfaces, ?mode=row&t=a,b one row of props on the verge, ?mode=rocks&t=rock,log stones and dead wood, ?mode=site&at=bridge a place of the map, ?h=512 texture size
import { createLab, fail } from './lab.js';
import { Engine } from '../src/core/engine.js';
import { Pass } from '../src/core/pass.js';
import { bakePropTextures } from '../src/assets/props/textures.js';
import { buildProps, buildRocks } from '../src/assets/props/index.js';

const q = new URLSearchParams(location.search), size = +(q.get('h') || 512);
async function textures() {
  const E = new Engine(document.getElementById('c'), { quality: q.get('q') || 'high' }); E.quality.propTexture = size; E.resize(innerWidth, innerHeight);
  const t0 = performance.now(), t = bakePropTextures(E); E.gl.finish(); console.log('bake ms', Math.round(performance.now() - t0), 'MB', (t.bytes / 1e6).toFixed(0));
  const view = new Pass('texview', `uniform sampler2DArray tC,tN; uniform float uLayer; void main(){ vec2 p=uv; vec4 r;
    if(uLayer<0.){ vec2 g=p*vec2(4.,3.); float i=floor(g.x)+4.*(2.-floor(g.y)); vec2 f=fract(g); r=f.x<.66?texture(tC,vec3(f,i)):vec4(texture(tN,vec3(f,i)).rgb,1.); }
    else if(p.x<.6) r=texture(tC,vec3(p*vec2(1.5,1.),uLayer)); else { vec4 n=texture(tN,vec3(p*vec2(1.5,1.),uLayer)); r=p.x<.8?vec4(n.rgb,1.):vec4(n.bbb*n.a,1.); }
    o=vec4(pow(r.rgb,vec3(1./2.2)),1.); }`, { tC: { value: t.color }, tN: { value: t.normal }, uLayer: { value: -1 } });
  window.__shot = async n => { view.u.uLayer.value = n === 'all' ? -1 : +n.slice(1); view.render(E.renderer, null); };
  await window.__shot('all'); window.__ready = true;
}

const SAMPLE = { signpost: { text: ['Zedernweg', 'Laubgabel', 'Aussicht'] }, milestone: { number: 3 }, torii: { w: 6.8, h: 4.5 }, fence: { length: 3.1, ends: 3 }, guardrail: { length: 3.1, ends: 3 }, lantern: { lit: true }, bridge: { w: 4.7, length: 21, water: -4 }, stairs: { w: 2.8, length: 23, rise: 6.3, steps: 37 }, shrine: { w: 5.2, d: 4.4, h: 5.6 }, teahouse: { w: 7.2, d: 5.4, h: 4.1 } };
const AIM = { lantern: 1.05, jizo: 0.4, milestone: 0.35, bench: 0.35, fence: 0.45, bambooFence: 0.45, guardrail: 0.5, torii: 2.4, stairs: 1.6, shrine: 2.2, teahouse: 1.7, bridge: 0.6 }, aim = t => +(q.get('y') || AIM[t] || 1.0);
/** One row of props along the left verge, 2.6 m apart, plus close cameras for each. */
async function row() {
  const types = (q.get('t') || 'signShelter,signpost,milestone,mailbox,bench').split(','), step = +(q.get('step') || 2.6), rot = +(q.get('rot') || -Math.PI / 2), shots = {}, X = +(q.get('x') || 3.9), D = +(q.get('d') || 2.6);
  types.forEach((t, i) => { const z = (i - (types.length - 1) / 2) * step; for (const [n, a, d, y] of [['', 0.45, 1, 1.25], ['L', -0.75, 1, 0.9], ['close', 0.35, 0.42, 1.3], ['back', 2.6, 1, 1.5], ['low', 0.5, 0.75, 0.35], ['farther', 0.5, 5, 1.6]]) shots[t + n] = [[X + Math.sin(rot + a) * D * d, y * Math.max(0.55, aim(t)), z + Math.cos(rot + a) * D * d], [X, aim(t), z], 42]; });
  shots.row = [[-2.6, 1.6, -step * types.length * 0.55], [X, 0.8, 0.5], 60];
  const lab = await createLab({ shots, car: false, stubTrees: q.get('trees') !== '0' }), E = lab.engine; E.quality.propTexture = size; window.lab = lab;
  const t0 = performance.now(), props = window.props = buildProps(E); console.log('build ms', Math.round(performance.now() - t0));
  const t1 = performance.now(); props.place(types.map((type, i) => { const z = (i - (types.length - 1) / 2) * step; return { type, x: X, y: lab.H(X, z), z, rot, scale: 1, seed: i / 10, ...SAMPLE[type] }; }), { lanterns: q.get('collect') ? [{ id: 0, x: X, y: lab.H(X, 0), z: 0, rot }] : [] }); if (q.get('collect')) props.setLantern(0, 1); props.update(0, {}); console.log('place ms', Math.round(performance.now() - t1), JSON.stringify(props.stats));
  await lab.ready(types[0]);
}
/** Variants of stones and dead wood in five slots per kind. */
async function rocks() {
  const kinds = (q.get('t') || 'rock,boulder').split(','), step = +(q.get('step') || 2.4), scale = +(q.get('s') || 1), X = +(q.get('x') || 4.2), D = +(q.get('d') || 3), at = (k, i) => (k * 5 + i) * step, shots = {};
  kinds.forEach((kind, k) => { for (let i = 0; i < 5; i++) { const z = at(k, i); shots[kind + i] = [[X - D, 1.15, z - D * 0.35], [X, 0.2, z], 42]; shots[`${kind}${i}close`] = [[X - D * 0.42, 0.75, z - D * 0.2], [X, 0.2, z], 42]; shots[`${kind}${i}far`] = [[X - D * 3, 1.6, z - D * 2], [X, 0.3, z], 42]; } shots[kind + 's'] = [[-1.6, 1.7, at(k, 0) - 2.5], [X, 0.1, at(k, 2.2)], 55]; });
  const lab = await createLab({ shots, car: false, stubTrees: q.get('trees') !== '0' }), E = lab.engine; E.quality.propTexture = size; const t0 = performance.now(), R = buildRocks(E); console.log('rocks ms', Math.round(performance.now() - t0));
  kinds.forEach((kind, k) => R[kind].forEach((v, i) => { const z = at(k, i); E.scatter.add({ name: kind + i, instances: new Float32Array([X, lab.H(X, z), z, scale, +(q.get('rot') || 0.6) + i, 0, 0, (i * 0.37 + 0.2) % 1]), ...v }); console.log(kind, i, v.kind, v.length || '', v.tris.join('/'), 'r', v.radius.toFixed(2), 'h', v.height.toFixed(2)); }));
  await lab.ready(`${kinds[0]}s`);
}
/** Shot names may end in -noao or -nosun to find out where a pattern comes from. */
function switches(E) { const shot = window.__shot; window.__shot = n => { const [name, off] = n.split('-'); E.post.settings.ao = off !== 'noao'; E.shadows.enabled = off !== 'nosun'; E.shadows.force = true; return shot(name); }; }
/** A place of the real map: ?mode=site&at=bridge&n=0 moves the n-th prop of that kind to the middle and shows everything around it. */
async function site() {
  const [{ createLayout }, { loadBaked }] = await Promise.all([import('../src/world/layout.js'), import('../src/world/baked.js')]), layout = createLayout(7, await loadBaked()), at = q.get('at') || 'bridge', all = at === 'collect' ? layout.lanterns : layout.props.filter(p => p.type === at), o = all[+(q.get('n') || 0)], rot = o.rot || 0, D = +(q.get('d') || 9), Y = +(q.get('y') || aim(at)), base = layout.terrainAt(o.x, o.z), near = p => Math.hypot(p.x - o.x, p.z - o.z) < 120, move = p => ({ ...p, x: p.x - o.x, z: p.z - o.z }), shots = {};
  for (const [n, a, d, y] of [['front', 0.4, 1, 1.6], ['left', -0.9, 1, 1.4], ['side', 1.57, 1, 1.6], ['back', 2.7, 1, 2], ['close', 0.25, 0.4, 1.4], ['low', 0.6, 0.6, 0.5], ['far', 0.3, 4, 2.2], ['far2', 0.3, 3.96, 2.2], ['axis', 0, 1, 1.5], ['deep', 1.2, 1, -2.6]]) shots[n] = [[Math.sin(rot + a) * D * d, y, Math.cos(rot + a) * D * d], [0, Y + o.y - base, 0], 46];
  Object.assign(shots, { lane: [[3.4, 1.25, 27], [-0.2, 2.6, 0], 50], chase: [[2.6, 1.9, 15], [0, 2.6, 0], 55], top: [[4, 17, 12], [0, 1, 0], 50] }); // hero junction: from the south lane and from above
  const lab = await createLab({ shots, car: false, stubTrees: false, height: (x, z) => layout.terrainAt(x + o.x, z + o.z) }), E = lab.engine; E.quality.propTexture = size; window.lab = lab;
  if (q.get('maple')) { // the real maples of the layout around the place
    const { buildBroadleaf } = await import('../src/assets/trees/broadleaf.js'), vs = buildBroadleaf(E, { only: ['maple'] }).maple, T = layout.trees, lists = vs.map(() => []);
    for (let i = 0; i < T.count; i++) if (T.names[T.species[i]] === 'maple' && near({ x: T.x[i], z: T.z[i] })) { const k = T.seed[i] % vs.length, lean = Math.tan(T.lean[i]); lists[k].push(T.x[i] - o.x, T.y[i], T.z[i] - o.z, T.scale[i] * Math.min(1.25, Math.max(0.75, T.specs.maple.height / vs[k].height)), T.rot[i], lean * Math.sin(T.leanDir[i]), lean * Math.cos(T.leanDir[i]), ((T.seed[i] * 7919) % 65535) / 65535); }
    vs.forEach((v, k) => E.scatter.add({ name: `maple${k}`, ...v, instances: new Float32Array(lists[k]) }));
  }
  const props = window.props = buildProps(E); props.place(layout.props.filter(near).map(move), { lanterns: layout.lanterns.map(move), heightAt: (x, z) => layout.heightAt(x + o.x, z + o.z), terrainAt: (x, z) => layout.terrainAt(x + o.x, z + o.z) }); if (at === 'collect') props.setLantern(o.id, 1); props.update(0, {}); switches(E);
  console.log(JSON.stringify(o), JSON.stringify(props.stats)); await lab.ready('front');
}
try { await { tex: textures, row, rocks, site }[q.get('mode') || 'row'](); } catch (e) { fail(e); }
