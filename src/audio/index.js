/**
 * KOMOREBI sound. Everything is synthesised while playing, there is not a single recording.
 *
 *   const audio = createAudio();
 *   audio.prepare()                 computes the reverb (about 100 ms). Happens by itself right after createAudio(), so create it behind the loading screen
 *   await audio.resume()            from a user gesture. Creates the audio context, safe to call again. Resolves when the sound program is loaded.
 *                                   Without a gesture (gamepad, timer) the browser keeps quiet, then the next click or key press starts the sound
 *   audio.suspend()                 stops all sound and all CPU use
 *   audio.setMaster(0..1)           slider positions, the loudness curve is applied inside
 *   audio.setMix({ engine, world, music, ui })   0..1 each, missing keys stay
 *   audio.update(dt, s)             every frame, also in menus if the forest should be heard. The object can be reused
 *   audio.oneShot(name, amount?)    shift impact gravelHit checkpoint finish medal uiMove uiSelect uiBack lantern shutter countdown go, plus ignition
 *   audio.music.play(mood)          'menu' | 'roam' | 'night' | 'result'
 *   audio.music.stop()
 *   audio.state                     'off' | 'running' | 'suspended' | 'unavailable', audio.kind 'worklet' | 'script'
 *
 * s: { rpm, throttle 0..1, gear (-1 R, 0 N, 1..), speed m/s, impact m/s (velocity change of this frame), impactKind 'solid' | 'ground',
 *      wheels: [{ slipping 0..1, slideSpeed m/s, surface, load, contact }] in the order FL FR RL RR,
 *      cameraMode 'chase' | 'cockpit' | 'cinematic', forest 0..1, rain 0..1, wind 0..1, paused,
 *      condition 'overcast' | 'golden' | 'mist' | 'rain' | 'moon' (which animals are awake), water 0..1 (closeness of the creek), waterPan -1..1 }
 * Surfaces: asphalt wood dirt gravel litter grass mud water rock. The first rpm after silence starts the engine with the starter motor if the car stands still.
 * Gear changes, afterfire, landing thumps and crashes come from the state by themselves. oneShot('shift') only adds the paddle and gearbox click.
 */
import { buildGraph, prepareImpulses } from './graph.js';

// 35 ms of buffer: too short to notice, long enough to survive a busy frame.
const RATE = 48000, curve = v => Math.pow(Math.min(1, Math.max(0, +v || 0)), 1.2);
const NUMBERS = ['rpm', 'throttle', 'gear', 'speed', 'forest', 'rain', 'wind', 'water', 'waterPan'];

export function createAudio() {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  let ctx = null, graph = null, starting = null, wanted = false, volume = 1, mood = null, since = 1, hit = 0, hitKind = '';
  const mix = { engine: 1, world: 1, music: 1, ui: 1 }, packet = { wheels: [0, 1, 2, 3].map(() => ({})) };
  const send = m => graph?.post(m);

  async function start() {
    ctx = new Context({ sampleRate: RATE, latencyHint: 0.035 }); ctx.resume(); // still inside the gesture. Not awaited: without a gesture this promise stays open until unlock()
    graph = await buildGraph(ctx); graph.setVolume(curve(volume)); send({ type: 'mix', mix }); if (mood) send({ type: 'play', mood });
  }
  // A hidden tab gets no frames, so the engine would hang on its last note.
  const onVisibility = () => { if (!ctx || !wanted) return; if (document.hidden) ctx.suspend(); else ctx.resume(); };
  globalThis.document?.addEventListener('visibilitychange', onVisibility);
  if (Context) setTimeout(() => prepareImpulses(RATE), 0); // not in the click that starts the sound, there it would be a visible hitch
  // Browsers only start sound inside a click, tap or key press. If the first resume() came from elsewhere, the next one of these unlocks it.
  const GESTURES = ['pointerdown', 'pointerup', 'keydown'], unlock = () => { if (ctx && wanted && ctx.state !== 'running' && !document.hidden) ctx.resume(); };
  for (const g of GESTURES) globalThis.document?.addEventListener(g, unlock, true);

  return {
    get state() { return !Context ? 'unavailable' : !graph ? 'off' : ctx.state === 'running' ? 'running' : 'suspended'; },
    get kind() { return graph?.kind || null; },
    get context() { return ctx; },
    prepare() { if (Context) prepareImpulses(RATE); },
    async resume() {
      if (!Context) return; wanted = true;
      try { starting ||= start(); await starting; if (ctx.state !== 'running' && !globalThis.document?.hidden) ctx.resume(); } catch (e) { console.warn('Sound not available:', e.message); starting = null; graph = null; ctx?.close?.(); ctx = null; }
    },
    suspend() { wanted = false; return ctx?.suspend(); },
    setMaster(v) { volume = v; graph?.setVolume(curve(v)); },
    setMix(m) { const out = {}; for (const k in mix) if (m[k] != null) mix[k] = out[k] = curve(m[k]); send({ type: 'mix', mix: out }); },
    update(dt, s) {
      if (s.impact > hit) { hit = s.impact; hitKind = s.impactKind || ''; } since += dt; if (!graph || since < 0.0075) return; since = 0;
      for (const k of NUMBERS) packet[k] = s[k]; packet.cameraMode = s.cameraMode; packet.condition = s.condition; packet.paused = !!s.paused; packet.impact = hit; packet.impactKind = hitKind; hit = 0;
      for (let i = 0; i < 4; i++) { const a = packet.wheels[i], w = s.wheels?.[i]; if (!w) continue; a.slipping = +w.slipping; a.slideSpeed = w.slideSpeed; a.surface = w.surface; a.load = w.load; a.contact = w.contact; }
      send({ type: 'state', s: packet });
    },
    /** Connects an AnalyserNode or any other node to the finished signal. */
    tap(node) { graph?.output.connect(node); },
    oneShot(name, amount) { send({ type: 'shot', name, amount }); },
    music: { play(m = 'menu') { mood = m; send({ type: 'play', mood }); }, stop() { mood = null; send({ type: 'stop' }); } },
    destroy() { globalThis.document?.removeEventListener('visibilitychange', onVisibility); for (const g of GESTURES) globalThis.document?.removeEventListener(g, unlock, true); wanted = false; ctx?.close(); ctx = graph = null; },
  };
}
