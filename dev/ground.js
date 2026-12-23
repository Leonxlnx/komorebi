// Bench for the forest floor.
//   ?mode=atlas          baked leaves and tiles, flat
//   ?layout=real          the real world around the hero junction, otherwise a straight lane with every surface
//   shots: view, view+weather (wheel+regen), dispose
import { createLab, fail } from './lab.js';
import { groundChecks } from './ground.checks.js';
import { atlasView } from './ground.atlas.js';
import { standInLayout } from './ground.layout.js';
import { createTerrain, prepareTerrain } from '../src/world/terrain.js';

await new Promise(f => setTimeout(f, 50)); // let the page finish loading before the long bake
const q = new URLSearchParams(location.search);

const SHOTS = {
  chase: [[1.5, 1.55, -6.3], [-0.5, 0.75, 1.5], 48], chaseR: [[-1.9, 1.5, -5.9], [0.6, 0.7, 1.5], 48], front: [[2.6, 1.25, 5.6], [-0.4, 0.55, -0.6], 48],
  litter: [[-3.4, 1.5, -3], [-6.5, 0, 2.2], 48], wheel: [[-2.1, 0.42, -2.9], [-3.6, 0.0, 0.6], 48], down: [[-4.6, 1.5, -0.6], [-5.0, 0, 0.5], 48], edge: [[-1.2, 1.1, 6], [-3.6, 0, 9.5], 48],
  lane: [[0.2, 1.4, 5], [0.0, 0.2, 14], 48], far: [[0, 2.6, -28], [0, 1, 10], 48], hollow: [[4.6, 1.5, 15.5], [8.6, 0, 21], 48], grass: [[-3.2, 1.5, 15], [-7.5, 0, 21], 48], stony: [[4, 1.5, -14], [8.5, 0.2, -19], 48], high: [[0, 14, -34], [0, 0, 4], 48],
  j1: [[6, 1.6, -7], [-3, 0.6, 4], 48], j2: [[-7, 1.6, -5], [4, 0.6, 5], 48], j3: [[-2, 1.6, 9], [3, 0.4, -4], 48], j4: [[9, 5, 12], [-6, 0, -6], 48],
};

/** Places of the real map that need a look of their own: creek, asphalt, steepest bank. */
function addPlaces(shots, layout) {
  const m = layout.masks, n = m.extraSize, h = layout.half; let steep = 0, best = {};
  for (let j = 60; j < n - 60; j += 3) for (let i = 60; i < n - 60; i += 3) { const x = i - h + 0.5, z = j - h + 0.5, k = (j * n + i) * 4; if (m.extra[k] > 250 && !best.asphalt) best.asphalt = [x, z]; if (m.extra[k + 2] > 250 && !best.creek) best.creek = [x, z]; const g = Math.hypot(layout.terrainAt(x + 1, z) - layout.terrainAt(x - 1, z), layout.terrainAt(x, z + 1) - layout.terrainAt(x, z - 1)) / 2; if (g > steep) { steep = g; best.slope = [x, z]; } }
  for (const [name, [x, z]] of Object.entries(best)) shots[name] = [[x - 4, 1.9, z - 5], [x + 1, 0.1, z + 1.5], 50]; console.log('places', JSON.stringify(best), 'steepest', steep.toFixed(2));
}

// d0..d5: the same view moved on in small steps, the picture may only slide
for (let i = 0; i < 6; i++) SHOTS['d' + i] = [[-1.2, 0.9, i * 0.25 - 4], [-3.4, 0.1, i * 0.25 - 0.5], 48];

/** Metres to the lane edge at half the size of the road map, as the world hands it to the engine: crowns leave a gap of light above lanes. */
function laneEdges({ roadmap, size }) { const n = size / 2, o = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = (j * 2 * size + i * 2) * 4 + 3, b = a + size * 4; o[j * n + i] = Math.min(roadmap[a], roadmap[a + 4], roadmap[b], roadmap[b + 4]); } return [o, n]; }

async function bench() {
  const real = q.get('layout') === 'real', layout = real ? (await import('../src/world/layout.js')).createLayout(7, await (await import('../src/world/baked.js')).loadBaked()) : standInLayout();
  if (real) addPlaces(SHOTS, layout);
  const crowns = [], lab = await createLab({ crowns, shots: SHOTS, ground: false, height: layout.heightAt, stubTrees: !real, car: q.get('car') !== '0' }), E = lab.engine;
  const t0 = performance.now(), steps = [], baked = await prepareTerrain(E, () => steps.push(performance.now())), terrain = createTerrain(E, layout, baked); console.log('terrain ms', Math.round(performance.now() - t0), 'longest step', Math.round(Math.max(...steps.map((t, i) => t - (steps[i - 1] ?? t0)))));
  const lap = name => console.log(name, Math.round(performance.now() - t0));
  if (real) { (await import('./ground.trees.js')).placeTrunks(E, layout, crowns); lap('trunks'); }
  E.setLanes(...laneEdges(layout.masks)); lab.setCrowns(crowns); E.gl.finish(); lap('crowns ' + crowns.length / 7); window.T = terrain; window.lab = lab; window.C = groundChecks({ lab, terrain, layout });
  const draw = lab.draw; lab.draw = (k, dt) => { for (let i = 0; i < k; i++) { terrain.update(lab.camera); draw(1, dt); } };
  // Like the shot function of the lab, but it pauses between frames, so a busy GPU cannot block the page for minutes.
  let sky = q.get('w') || 'bedeckt'; const pause = () => new Promise(f => setTimeout(f, 0)), cam = lab.camera, H = layout.heightAt;
  window.__shot = async name => {
    if (name === 'dispose') { console.log('dispose', JSON.stringify(window.C.dispose())); return; }
    const [view, w = q.get('w') || 'bedeckt'] = name.split('+'), [p, t, f] = SHOTS[view]; if (w !== sky) E.setWeather(sky = w);
    cam.fov = f; cam.position.set(p[0], p[1] + H(p[0], p[2]), p[2]); cam.lookAt(t[0], t[1] + H(t[0], t[2]), t[2]); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); E.post.reset = true;
    for (let i = 0; i < 40; i++) { lab.draw(1); await pause(); }
  };
  return lab;
}
try { if (q.get('mode') === 'atlas') await atlasView(q); else { const lab = await bench(); { const c = lab.camera; c.position.set(0, 2, 0); c.updateMatrixWorld(); const t = performance.now(); T.update(c); console.log('first update ms', Math.round(performance.now() - t)); } await lab.ready(q.get('view') || 'chase'); console.log('terrain', JSON.stringify(T.stats)); } } catch (e) { fail(e); }
