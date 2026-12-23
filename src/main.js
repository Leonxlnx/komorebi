// Start: interface first, then world building with real progress, then the loop.
import { Engine } from './core/engine.js';
import { createUI } from './ui/index.js';
import { createWorld } from './world/world.js';
import { createFx, buildCarSet, createAudio } from './world/parts.js';
import { createCar } from './assets/car/index.js';
import { createGhost } from './assets/car/ghost.js';
import { createGame } from './game/game.js';
import { createQuality, guessLevel } from './game/quality.js';
import { store } from './game/store.js';

const canvas = document.getElementById('view'), root = document.getElementById('ui'), params = new URLSearchParams(location.search);
let game = null; const early = [];
// How often the graphics card dropped this page. Reading the storage can fail when the browser blocks it.
const losses = n => { try { if (n !== undefined) sessionStorage.setItem('lost', n); return +sessionStorage.getItem('lost') || 0; } catch { return n || 0; } };
const step = (p, label) => { if (window.__lost) return; performance.mark(label); ui.setProgress(p, label); }; // marks show in the profiler where the start spends its time
const ui = createUI(root, { store, onAction: (n, p) => (game ? game.onAction(n, p) : early.push([n, p])) });
ui.setScreen('loading', { progress: 0, label: 'Here we go' });

async function boot() {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) { ui.setProgress(0, 'This browser has no WebGL 2. Please use Chrome, Edge or Firefox.'); return; }
  const level = params.get('q') || (losses() > 1 ? 'low' : ui.settings.quality !== 'auto' ? ui.settings.quality : guessLevel(probe)); probe.getExtension('WEBGL_lose_context')?.loseContext();
  const engine = new Engine(canvas, { quality: level }), quality = createQuality(engine, canvas); quality.resize(); addEventListener('resize', () => quality.resize());
  const world = await createWorld(engine, (p, l) => step(p * 0.86, l));
  step(0.88, 'The car'); await new Promise(r => setTimeout(r, 0));
  const set = await buildCarSet(), car = createCar(engine, set), ghostCar = createGhost(engine, set), audio = createAudio(), fx = createFx(engine, world.layout); fx.setCar(car.root);
  const L = world.layout, found = new Set(store.get('lanterns') || []);
  ui.setMap({ size: L.size, roads: L.roads.map(r => ({ id: r.id, width: 6, closed: false, points: Array.from({ length: Math.ceil(r.n / 4) + 1 }, (_, i) => { const k = Math.min(r.n - 1, i * 4); return [r.x[k], r.z[k]]; }) })),
    routes: L.routes.map(r => ({ id: r.id, name: r.name, text: ROUTE_TEXT[r.id], length: r.lengthM, closed: true, climb: r.climb, points: Array.from({ length: Math.floor(r.line.x.length / 4) }, (_, i) => [r.line.x[i * 4], r.line.y ? r.line.y[i * 4] : 0, r.line.z[i * 4]]), checkpoints: r.checkpoints, medals: world.medals[r.id].time, driftMedals: world.medals[r.id].drift })),
    lanterns: L.lanterns.map((l, i) => ({ id: i, x: l.x, z: l.z, found: found.has(i), hint: l.hint })) });
  game = createGame({ engine, world, car, ghostCar, audio, ui, fx, canvas, quality }); window.__game = game; window.__engine = engine; window.__world = world; window.__car = car; window.__fx = fx;
  game.applyGarage(store.get('garage') || {}); if (losses() > 1) ui.settings.quality = 'auto'; game.applySettings(); if (losses() > 1) { quality.set('low'); quality.top = 1; } game.setConditions(store.get('conditions') || 'sun');
  step(0.90, 'Light and colour'); window.__programs = await engine.warm(k => window.__lost || ui.setProgress(0.90 + 0.07 * k, 'Light and colour'));
  step(0.97, 'The last leaves'); for (let i = 0; i < 3; i++) { game.frame(1 / 60); await new Promise(r => setTimeout(r, 0)); }
  step(1, 'Ready'); let last = performance.now(), label = '', busy = 0;
  const loop = now => { const dt = Math.max(0.001, (now - last) / 1000); last = now; if (!window.__manual) { quality.tick(dt, busy, game.state.mode === 'menu'); game.frame(dt); busy = performance.now() - now; if (quality.label !== label) ui.setInfo({ autoQuality: label = quality.label }); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop); await new Promise(r => setTimeout(r, 350));
  if (window.__lost) return; if (!params.has('play')) ui.setScreen('title'); for (const [n, p] of early) game.onAction(n, p); game.state.mode = 'menu'; engine.timing = true;
  if (params.has('play')) await game.play({ mode: params.get('play') || 'free', route: params.get('route'), conditions: params.get('w') || 'sun' });
  window.__ready = true; setTimeout(() => losses(0), 600000); // ten good minutes forgive old losses
}
const ROUTE_TEXT = { waldrunde: 'Fast bends through maples and cedars, then down to the creek and through the ford.', schreinpfad: 'Up to the shrine, through the red gates and back into the valley in tight hairpins.', bergkamm: 'A long climb, an old road on the ridge and a crest that lifts all four wheels.' };
// The graphics card can drop a page when it is overloaded. Then the game starts again by itself, one quality level lower after the second time.
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault(); if (window.__lost) return; window.__lost = true; const n = losses() + 1; losses(n);
  const text = n > 3 ? 'The graphics card keeps dropping out. Please close other programs and reload the page.' : 'The graphics card dropped out for a moment. The game is starting again.'; ui.setScreen('loading', { progress: 0, label: text }); ui.setProgress(0, text);
  if (n <= 3) setTimeout(() => location.reload(), 1500);
});
boot().catch(e => { console.error(e); window.__error = String(e.stack || e); ui.setProgress(0, 'Something went wrong at the start. Please reload the page.'); });
