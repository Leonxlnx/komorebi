// Settings. One list per topic, topics change with Q / E, LB / RB or a click.
import { h } from '../dom.js';
import { t, LANGUAGES } from '../lang.js';
import { QUALITY } from '../data.js';
import { slider, choice, hints } from '../widgets.js';

const off = v => (v === 0 ? 'Off' : v + ' %');
// Action, keyboard, gamepad, touch. This is the control scheme the game input follows.
export const KEYS = [
  ['Steer', 'A D, arrows', 'Left stick', 'Strip on the left'],
  ['Throttle', 'W, up arrow', 'RT', 'Right pedal'],
  ['Brake, reverse', 'S, down arrow', 'LT', 'Left pedal'],
  ['Handbrake', 'Space', 'A', 'Lever'],
  ['Shift by hand', 'E up, Q down', 'RB up, LB down', 'Automatic'],
  ['Camera', 'C', 'Y', 'Camera button'],
  ['Look around', 'Drag the mouse, V looks back', 'Right stick', 'Swipe across the upper picture'],
  ['Back to the lane', 'R', 'D-pad up', 'Pause menu'],
  ['Lights', 'L', 'D-pad down', 'Automatic'],
  ['Photo mode', 'F', 'View', 'Pause menu'],
  ['Hide the display', 'H', '–', '–'],
  ['Pause', 'Esc', 'Start', 'Pause button'],
];

/** data: { from: 'pause' | undefined, tab: index } */
export function settings(ctx, { from, tab = 0 } = {}) {
  const s = ctx.settings, { autoQuality } = ctx.info();
  const set = (key, value) => { s[key] = value; ctx.store.set('settings', { ...s }); ctx.emit('settings', { key, value, settings: s }); };
  const row = (label, note, control) => h('div.set', {}, h('p', {}, label, note && h('small', {}, note)), control);
  const pick = (key, label, options, note) => row(label, note, choice({ label, options, value: s[key], onInput: v => set(key, v) }));
  const slide = (key, label, note, opt) => row(label, note, slider({ label, min: 0, max: 100, step: 5, format: off, value: s[key], onInput: v => set(key, v), ...opt }));

  const tabs = [
    ['Graphics', () => [
      pick('quality', 'Quality', QUALITY, s.quality !== 'auto' ? 'Some details follow with the next start' : autoQuality ? t('Auto runs on {0} right now', t(autoQuality)) : 'Auto adapts to the frame rate'),
      slide('renderScale', 'Resolution', 'Lower is faster, the picture is scaled up', { min: 50 }),
      slide('motionBlur', 'Motion blur'),
      row('Language', null, choice({ label: 'Language', options: LANGUAGES, value: s.language, onInput: v => { set('language', v); ctx.go('settings', { from }); } })),
    ]],
    ['Camera', () => [
      pick('cameraDistance', 'Distance', [['near', 'Near'], ['mid', 'Medium'], ['far', 'Far']]),
      slide('cameraShake', 'Shake', 'Bumps and speed in the camera'),
    ]],
    ['Sound', () => [slide('volumeEngine', 'Engine'), slide('volumeForest', 'Forest and ground'), slide('volumeMusic', 'Music')]],
    ['Driving', () => [
      pick('steerHelp', 'Steering help', [['off', 'Off'], ['light', 'Light'], ['strong', 'Strong']], 'Catches the tail and makes drifts easier to hold'),
      pick('gears', 'Gearbox', [['auto', 'Automatic'], ['manual', 'Manual']]),
      pick('units', 'Speed in', [['kmh', 'km/h'], ['mph', 'mph']]),
    ]],
    ['Controls', () => [h('table.keys', {},
      h('thead', {}, h('tr', {}, h('td'), ['Keyboard', 'Gamepad', 'Touch'].map(c => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, KEYS.map(r => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, c))))))]],
  ];

  let cur = -1;
  const body = h('div.sets'), keys = hints(['tabs', 'Section'], ['change', 'Change'], ['back', 'Back']);
  const heads = tabs.map(([name], i) => h('button.tab', { type: 'button', role: 'tab', 'data-f': true, 'data-noh': true, 'data-group': 'tabs', onclick: () => open(i) }, name));
  heads.forEach((b, i) => { b._focus = () => open(i); });
  function open(i) {
    if (i === cur) return;
    cur = i;
    // aria-checked lets nav.js return to the open topic when the focus moves up into the row.
    heads.forEach((b, n) => { b.setAttribute('aria-selected', n === i); b.setAttribute('aria-checked', n === i); });
    body.replaceChildren(...tabs[i][1]());
    keys.classList.toggle('is-plain', !body.querySelector('[data-f]')); // nothing to change in the overview of the controls
  }
  open(Math.min(tab, tabs.length - 1));
  const el = h('section.screen.s-settings', { 'aria-label': 'Settings' },
    h('header', {}, h('h1', {}, 'Settings'), h('div.tabs', { role: 'tablist' }, heads)), body, keys);
  return {
    el, first: body.querySelector('[data-f]') || heads[cur],
    tab: d => { open((cur + d + tabs.length) % tabs.length); (body.querySelector('[data-f]') || heads[cur]).focus({ preventScroll: true }); return true; },
    back: () => (from === 'pause' ? ctx.go('pause') : ctx.go('menu', { focus: 4 })),
  };
}
