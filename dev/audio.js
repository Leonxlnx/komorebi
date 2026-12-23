// Sound test bench: drive a tiny car model by keyboard, hear every one-shot, watch the spectrum. window.__render gives exact offline renders of the real graph.
import { createAudio } from '../src/audio/index.js';
import { buildGraph } from '../src/audio/graph.js';
import { Host } from '../src/audio/dsp/core.js';
import { SCENARIOS, timeline } from './audio-scenarios.js';

const $ = id => document.getElementById(id), audio = createAudio(), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const RATIO = [0, 3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69], rpmAt = (v, g) => v / 0.36 * RATIO[g] * 4.44 * 9.549;
const car = { rpm: 950, throttle: 0, gear: 1, speed: 0, impact: 0, cameraMode: 'chase', forest: 0.8, rain: 0, wind: 0.35, water: 0, condition: 'overcast', paused: false, wheels: [0, 1, 2, 3].map(() => ({ slipping: 0, slideSpeed: 0, surface: 'dirt', load: 3800, contact: true })) };
const keys = new Set(); addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); }); addEventListener('keyup', e => keys.delete(e.code));

const slider = (name, get, set, max = 1) => { const l = document.createElement('label'), i = document.createElement('input'); l.textContent = name; Object.assign(i, { type: 'range', min: 0, max, step: 0.01, value: get }); i.oninput = () => set(+i.value); l.append(i); $('sliders').append(l); };
slider('Gesamt', 1, v => audio.setMaster(v)); for (const [k, n] of [['engine', 'Motor'], ['world', 'Umgebung'], ['music', 'Musik'], ['ui', 'Signale']]) slider(n, 1, v => audio.setMix({ [k]: v }));
for (const [k, n] of [['forest', 'Wald'], ['wind', 'Wind'], ['rain', 'Regen'], ['water', 'Bach']]) slider(n, car[k], v => { car[k] = v; });
const pick = (items, set) => { const s = document.createElement('select'); for (const [v, n] of items) s.add(new Option(n, v)); s.onchange = () => { set(s.value); s.blur(); }; $('picks').append(s); };
pick([['chase', 'Verfolgerkamera'], ['cockpit', 'Cockpit'], ['cinematic', 'Kino']], v => { car.cameraMode = v; });
pick([['dirt', 'Erde'], ['gravel', 'Kies'], ['litter', 'Laub'], ['grass', 'Gras'], ['wood', 'Holzbrücke'], ['asphalt', 'Asphalt'], ['mud', 'Matsch'], ['water', 'Furt']], v => { for (const w of car.wheels) w.surface = v; });
pick([['overcast', 'Bedeckt'], ['golden', 'Goldene Stunde'], ['mist', 'Morgennebel'], ['rain', 'Regen'], ['moon', 'Mondnacht']], v => { car.condition = v; });
pick([['', 'Keine Musik'], ['menu', 'Musik: Menü'], ['roam', 'Musik: Freie Fahrt'], ['night', 'Musik: Nacht'], ['result', 'Musik: Ergebnis']], v => { if (v) audio.music.play(v); else audio.music.stop(); });
for (const n of ['uiMove', 'uiSelect', 'uiBack', 'countdown', 'go', 'checkpoint', 'finish', 'medal', 'lantern', 'shutter', 'shift', 'gravelHit', 'impact', 'ignition']) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => audio.oneShot(n); $('shots').append(b); }

const c = $('view').getContext('2d'); let analyser = null, bins = null;
$('start').onclick = async () => { await audio.resume(); $('start').classList.add('on'); $('start').textContent = `Ton läuft (${audio.kind})`; if (!analyser && audio.context) { analyser = audio.context.createAnalyser(); analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0; bins = new Uint8Array(analyser.frequencyBinCount); audio.tap(analyser); } };

let last = performance.now(), hold = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; const gas = keys.has('KeyW') ? 1 : 0, brake = keys.has('KeyS') ? 1 : 0, slip = keys.has('Space') ? 0.9 : 0; hold -= dt;
  car.throttle = gas; car.speed = clamp(car.speed + (gas * 11 / (0.6 + car.gear * 0.4) - brake * 12 - 0.35 - car.speed * 0.02) * dt, 0, 75); const road = rpmAt(car.speed, car.gear) * (1 + 0.2 * slip);
  if (hold < 0 && road > 8250 && car.gear < 7) { car.gear++; hold = 0.35; } else if (hold < 0 && road < 3600 && car.gear > 1) { car.gear--; hold = 0.35; }
  const goal = Math.max(950 + gas * 1500 * (car.speed < 6), Math.min(8550, rpmAt(car.speed, car.gear) * (1 + 0.2 * slip))); car.rpm += clamp(goal - car.rpm, -22000 * dt, 16000 * dt); for (const w of car.wheels) { w.slipping = slip; w.slideSpeed = slip * 8; }
  audio.update(dt, car); $('read').textContent = `${Math.round(car.rpm)} U/min, Gang ${car.gear}, ${Math.round(car.speed * 3.6)} km/h`;
  if (analyser) { analyser.getByteFrequencyData(bins); c.drawImage(c.canvas, -2, 0); for (let y = 0; y < 300; y++) { const v = bins[Math.floor(Math.pow(y / 300, 2) * 1360) + 2] / 255; c.fillStyle = `hsl(${40 + 90 * v} 60% ${v * v * 72}%)`; c.fillRect(1078, 299 - y, 2, 1); } }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exact render of the whole browser graph. Returns interleaved 32 bit float samples as base64, plus the time it took.
window.__render = async (name, { fallback = false } = {}) => {
  const sc = SCENARIOS[name], rate = 48000, ctx = new OfflineAudioContext(2, Math.round(sc.seconds * rate), rate), g = await buildGraph(ctx, { timeline: timeline(name), forceFallback: fallback }), t0 = performance.now(), out = await ctx.startRendering();
  const ms = performance.now() - t0, L = out.getChannelData(0), R = out.getChannelData(1), d = new Float32Array(L.length * 2); for (let i = 0; i < L.length; i++) { d[2 * i] = L[i]; d[2 * i + 1] = R[i]; } const u = new Uint8Array(d.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { kind: g.kind, ms, seconds: sc.seconds, data: btoa(s) };
};
// CPU cost of the sound program in this browser. Tiny slices are timed, the lower quarter was not interrupted by other processes.
window.__bench = (name = 'drive', seconds = 16) => {
  const host = new Host(48000), line = timeline(name), ch = Array.from({ length: 6 }, () => new Float32Array(128)), times = []; let at = 0;
  for (let i = 0; i < seconds * 375; ) { const t0 = performance.now(); for (let k = 0; k < 16; k++, i++) { while (at < line.length && line[at][0] <= i / 375) host.message(line[at++][1]); host.process(ch, 128); } times.push((performance.now() - t0) / (16 / 375 * 10)); }
  times.sort((a, b) => a - b); return [0.1, 0.25, 0.5, 0.9].map(q => +times[times.length * q | 0].toFixed(2));
};
// Control for __live: how far does a context with one plain oscillator fall behind on this machine?
window.__control = async (seconds = 8) => {
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 0.035 }), osc = ctx.createOscillator(), quiet = ctx.createGain(); quiet.gain.value = 0.001; osc.connect(quiet).connect(ctx.destination); osc.start();
  await ctx.resume(); await new Promise(r => setTimeout(r, 500)); const a0 = ctx.currentTime, t0 = performance.now(); await new Promise(r => setTimeout(r, seconds * 1000));
  const out = { wall: (performance.now() - t0) / 1000, audio: ctx.currentTime - a0 }; await ctx.close(); return out;
};
// Runs the live graph and compares the audio clock with the wall clock. A clock that falls behind means dropouts.
window.__live = async (seconds = 10) => {
  await audio.resume(); const ctx = audio.context; await new Promise(r => setTimeout(r, 500)); const a0 = ctx.currentTime, t0 = performance.now(), line = timeline('drive'); let at = 0; audio.setMaster(1); audio.music.play('roam');
  const node = ctx.createAnalyser(); audio.tap(node); const buf = new Float32Array(2048); let peak = 0, frames = 0;
  while (performance.now() - t0 < seconds * 1000) { const t = (performance.now() - t0) / 1000 + 3; let s = null; while (at < line.length && line[at][0] <= t) { const m = line[at++][1]; if (m.type === 'state') s = m.s; } if (s) audio.update(1 / 60, s); node.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); frames++; await new Promise(r => setTimeout(r, 16)); }
  return { kind: audio.kind, state: audio.state, wall: (performance.now() - t0) / 1000, audio: ctx.currentTime - a0, peak, frames, latency: ctx.baseLatency };
};
window.__ready = true;
