/**
 * KOMOREBI user interface. Plain DOM, CSS, SVG and canvas 2D on top of the game picture.
 *
 *   const ui = createUI(root, { store, onAction })
 *
 * store   { get(key), set(key, value) }  any persistent key value store, values are JSON. The interface reads and writes:
 *           settings    see SETTINGS in data.js (missing keys are filled with the defaults)
 *           garage      { paint: id, rim: id }        see PAINTS and RIMS in data.js
 *           conditions  id                            see CONDITIONS in data.js
 *           starts      number, picks the loading tip
 *         and only reads:
 *           bests       { [routeId]: { time: seconds, drift: points } }   written by the game after a run
 *
 * ui.setScreen(name, data)   'loading' 'title' 'menu' 'routes' 'conditions' 'garage' 'settings' 'pause' 'result' 'photo', null = driving.
 *                            The data of each screen is described above its function in src/ui/screens/.
 * ui.setProgress(p, label)   real loading progress 0..1 with a short label. A label that ends with a full stop is shown as a message
 *                            instead of the bar (loading has stopped, for example without WebGL 2).
 * ui.showHud(kind, { route }) 'free' | 'time' | 'drift' | null. Closes an open screen when kind is set.
 * ui.setMap({ roads, routes, size, lanterns })   world metres, call again (or setLantern) when a lantern is found
 *           roads     [{ points, width, closed, kind }]   points: [[x,z]] [[x,y,z]] [{x,z}] flat arrays (stride 2 or 3) or { x: [], y: [], z: [] }
 *           routes    [{ id, name, text, points, closed, length, checkpoints, medals: { gold, silver, bronze }, driftMedals, modes }]
 *                     checkpoints: metres along the route or positions; on a loop the first one may be the start line. medals in seconds, driftMedals in points.
 *           lanterns  [{ id, x, z, found, hint }]   the pause screen shows the hint of the closest one that is not found yet
 * ui.setLantern(id)          marks one lantern as found on the map
 * ui.update(state)           every frame while driving. The object can be reused, nothing is kept.
 *           { speed m/s, rpm, rpmMax, redline, gear (-1 R, 0 N, 1..), x, z, heading (forward = (sin h, cos h)),
 *             time s, delta s | null, progress 0..1, checkpoint (index of the next one), countdown 3..0 | null (0 or the end shows "Go"), wrongWay,
 *             drift: { score, chain, multiplier, hold 0..1 (time left to continue the chain) } }
 * ui.toast(text, { kind, icon })   kind 'place' = large place name, icon 'lantern' | 'camera' | 'reset'
 * ui.setInfo({ autoQuality })  facts from the game for the settings screen: the level "Auto" runs at right now, as a word ("Medium")
 * ui.setPhoto(key, value)    moves a photo control from outside (for example a click to focus)
 * ui.screen, ui.settings     current state, read only
 * ui.destroy()
 *
 * onAction(name, payload):
 *   start                                   first key or tap on the title (a user gesture, unlock the sound here)
 *   screen      { name, data }              the player moved to another screen, move the camera if you like
 *   play        { mode: 'free' | 'time' | 'drift', route, conditions }
 *   pause                                   Esc, P, gamepad start or the touch button while driving. Answer with setScreen('pause', { mode, name })
 *                                           Also sent when a phone is held upright: the run waits behind a hint, turning the phone sends 'resume'.
 *   resume | restart | reset                from the pause or result screen. Answer with showHud(kind). reset = put the car back on the road
 *   quit        { to: 'menu' | 'routes' }   run is over, the interface has already moved on
 *   settings    { key, value, settings }    live, also while a slider is dragged
 *   garage      { paint, rim, changed }     live
 *   conditions  { id }                      live preview of weather and light
 *   route       { id, preview: true }       a route has the focus
 *   photo       { open } | { hidden } | { key, value, photo } | { reset, photo }    on open: setScreen('photo', values), on close: setScreen('pause')
 *   photoSave                               save the current picture
 *   touch       { steer -1..1 (right is +), throttle, brake, handbrake }   same object every time
 *   camera                                  next camera (touch button)
 *   sound       { name }                    'uiMove' | 'uiSelect' | 'uiBack', the names of audio.oneShot()
 *
 * Keys that the interface uses while a screen is open never reach the game. The picture stays free for the pointer (camera).
 */
import css from './ui.css';
import { h, icon } from './dom.js';
import { t, setLanguage } from './lang.js';
import { ICONS } from './brand.js';
import { goBack } from './widgets.js';
import { createNav } from './nav.js';
import { createHud } from './hud.js';
import { normalizeMap } from './map.js';
import { SETTINGS, PAINTS, RIMS } from './data.js';
import { loading, title, menu, pause } from './screens/start.js';
import { routes, conditions } from './screens/route.js';
import { garage } from './screens/garage.js';
import { settings } from './screens/settings.js';
import { result } from './screens/result.js';
import { photo } from './screens/photo.js';

export * from './data.js';
export { medalFor } from './screens/route.js';

// Screens that show a way back next to their title on touch devices.
const BACK = ['routes', 'conditions', 'garage', 'settings'];
const SCREENS = { loading, title, menu, routes, conditions, garage, settings, pause, result, photo };

export function createUI(root, { store, onAction = () => {} } = {}) {
  const memory = new Map(), db = store || { get: k => memory.get(k), set: (k, v) => memory.set(k, v) };
  const style = h('style'); style.textContent = css; document.head.append(style);
  document.documentElement.classList.add('ui-root');

  const stage = h('div.stage'), feed = h('div.feed', { role: 'status' }), place = h('p.place');
  const turnHint = () => h('div.rotate', {}, icon(ICONS.rotate), h('p', {}, 'Turn your device sideways'), h('button', { type: 'button', tabindex: '-1', onclick: () => hold(false) }, 'To the pause menu'));
  const ui = h('div.ui');
  const saved = db.get('settings'); if (saved && !saved.version) { saved.version = 2; saved.quality = { medium: 'auto', high: 'medium', ultra: 'high' }[saved.quality] ?? saved.quality; } // the first version had four levels, and each of them drew less
  const prefs = { ...SETTINGS, ...saved }, car = { paint: PAINTS[0].id, rim: RIMS[0].id, ...db.get('garage') };
  setLanguage(prefs.language);
  let turn = turnHint();
  let map = normalizeMap({}), cur = null, name = null, hudKind = null, leaving = null;
  const info = {};
  const last = {}; // data of the last visit, so that going back restores a screen

  const emit = (action, payload) => { if (action === 'settings' && payload.key === 'language') { setLanguage(payload.value); turn.replaceWith(turn = turnHint()); } onAction(action, payload); };
  // For actions the game answers after a fade: hide the screen at once and ignore further presses until it answers.
  let sent = 0;
  const send = (action, payload) => { if (sent) return; sent = setTimeout(settle, 4000); stage.classList.add('is-sent'); emit(action, payload); };
  const settle = () => { clearTimeout(sent); sent = 0; stage.classList.remove('is-sent'); };
  const askPause = () => { if (hudKind && !cur) { emit('pause'); return true; } return false; };
  // Upright phones: the run waits behind a hint until the phone is turned. The button leads to the pause menu instead.
  const upright = matchMedia('(pointer: coarse) and (orientation: portrait) and (max-width: 900px)');
  let held = false;
  const hold = on => { held = on; ui.classList.toggle('is-held', on); };
  const checkUpright = () => {
    if (upright.matches && hudKind && !cur) { hold(true); emit('pause'); }
    else if (!upright.matches && held) { hold(false); if (name === 'pause') emit('resume'); }
  };
  const hud = createHud({ emit, settings: prefs, onPause: askPause });

  const sound = n => emit('sound', { name: n });
  const back = () => { if (!sent && cur?.back) { sound('uiBack'); cur.back(); } };
  const nav = createNav(ui, {
    onBack: back, onSound: sound, onPause: askPause, onTab: d => !!cur?.tab?.(d), onAny: k => !!sent || !!cur?.any?.(k),
  });

  const ctx = {
    store: db, emit, send, settings: prefs, map: () => map, garage: () => car, input: () => nav.mode,
    info: () => info, nextLantern: () => hud.nearestLantern(),
    lanterns: () => ({ found: map.lanterns.filter(l => l.found).length, total: map.lanterns.length }),
    go(n, data) { const d = data || (n === 'pause' ? last.pause : undefined); setScreen(n, d); emit('screen', { name: n, data: d }); },
  };

  function setScreen(n, data) {
    if (n === 'hud') n = null;
    if (n === 'loading' && name === 'loading') return;
    settle();
    if (held && n !== 'pause') hold(false);
    leaving?.remove();
    if (cur) {
      const old = leaving = cur.el;
      cur.dispose?.();
      old.inert = true; old.classList.add('is-leaving');
      setTimeout(() => { old.remove(); if (leaving === old) leaving = null; }, name === 'loading' ? 600 : 140);
    }
    if (name === null && n) hud.resetTouch();
    if (n && data) last[n] = data;
    name = n;
    cur = n ? SCREENS[n](ctx, data) : null;
    ui.dataset.screen = n || 'none';
    ui.classList.toggle('is-driving', !n && !!hudKind);
    if (BACK.includes(n)) cur.el.prepend(h('button.back', { type: 'button', tabindex: '-1', 'aria-label': 'Back', onclick: goBack }, icon(ICONS.chevronLeft)));
    if (cur) stage.append(cur.el);
    nav.setScope(cur?.el || null, cur?.first);
  }

  function toast(text, { kind, icon: ic } = {}) {
    if (kind === 'place') {
      place.textContent = t(text);
      place.getAnimations().forEach(a => a.cancel());
      place.animate([{ opacity: 0, transform: 'translateX(-10px)', easing: 'ease-out' }, { opacity: 1, transform: 'none', offset: 0.06 }, { opacity: 1, transform: 'none', offset: 0.92 }, { opacity: 0, transform: 'none' }], { duration: 3600, fill: 'forwards' });
      return;
    }
    const el = h('p.toast', {}, ic && ICONS[ic] ? icon(ICONS[ic]) : null, h('span', {}, text));
    feed.append(el);
    while (feed.children.length > 3) feed.firstChild.remove();
    el.animate([{ opacity: 0, transform: 'translateY(8px)', easing: 'ease-out' }, { opacity: 1, transform: 'none', offset: 0.06 }, { opacity: 1, transform: 'none', offset: 0.93 }, { opacity: 0, transform: 'none' }], { duration: 3200 }).finished.then(() => el.remove(), () => {});
  }

  const touchFirst = matchMedia('(pointer: coarse)').matches;
  nav.setMode(touchFirst ? 'touch' : 'keys');
  stage.addEventListener('ui-back', back);
  upright.addEventListener('change', checkUpright);
  ui.append(hud.el, place, stage, feed, turn);
  root.append(ui);

  return {
    setScreen, toast,
    get screen() { return name; },
    settings: prefs,
    showHud(kind, data) {
      hudKind = kind || null;
      hud.show(hudKind, data);
      if (hudKind && cur) setScreen(null);
      ui.classList.toggle('is-driving', !!hudKind && !cur);
      if (hudKind && upright.matches) setTimeout(checkUpright); // after the game has finished its own start
    },
    update(state) { if (!cur && hudKind) hud.update(state); },
    setProgress(p, label) { if (name === 'loading') cur.progress(Math.min(1, Math.max(0, p)), label); },
    setMap(m) { map = normalizeMap(m); hud.setMap(map); },
    setInfo(o) { Object.assign(info, o); },
    setLantern(id) { const l = map.lanterns.find(l => l.id === id); if (l) { l.found = true; hud.minimap.redraw(); } },
    setPhoto(key, value) { if (name === 'photo') cur.set(key, value); },
    /** For stills: jump a running animation to its end. */
    settle(p = 1) { cur?.jump?.(p); },
    destroy() { upright.removeEventListener('change', checkUpright); cur?.dispose?.(); hud.destroy(); nav.destroy(); ui.remove(); style.remove(); document.documentElement.classList.remove('ui-root'); },
  };
}
