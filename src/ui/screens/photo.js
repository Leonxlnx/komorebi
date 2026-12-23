// Photo mode: one row of lens controls at the bottom edge, everything else is picture.
import { h, dec, signed } from '../dom.js';
import { PHOTO } from '../data.js';
import { slider } from '../widgets.js';

const DIALS = [
  ['fov', 'Field of view', { min: 14, max: 90, step: 1, format: n => n + '°' }],
  ['focus', 'Focus', { min: 0.5, max: 40, step: 0.1, format: n => dec(n) + ' m' }],
  ['aperture', 'Aperture', { min: 1.4, max: 16, step: 0.1, format: n => 'f/' + dec(n) }],
  ['exposure', 'Exposure', { min: -3, max: 3, step: 0.1, format: n => signed(n) }],
  ['tilt', 'Tilt', { min: -30, max: 30, step: 1, format: n => dec(n, 0) + '°' }],
];

/** data: start values { fov, focus, aperture, exposure, tilt } */
export function photo(ctx, data = {}) {
  const start = { ...PHOTO, ...data }, v = { ...start }, dial = {};
  for (const [key, label, opt] of DIALS) {
    const el = dial[key] = slider({ label, value: v[key], onInput: n => { v[key] = n; ctx.emit('photo', { key, value: n, photo: v }); }, ...opt });
    el.prepend(h('span.name', {}, label));
  }
  const btn = (label, fn) => h('button.act', { type: 'button', 'data-f': true, onclick: fn }, h('span', {}, label));
  const hide = on => { el.classList.toggle('is-hidden', on); ctx.emit('photo', { hidden: on }); };
  const close = () => ctx.emit('photo', { open: false });
  const put = (key, n) => { v[key] = n; dial[key]._set(n); };
  const reset = () => { for (const k in dial) put(k, start[k]); ctx.emit('photo', { reset: true, photo: v }); };
  const el = h('section.screen.s-photo', { 'aria-label': 'Photo mode' }, h('i.thirds'),
    h('div.deck', {},
      h('div.dials', {}, Object.values(dial)),
      h('div.acts', {}, btn('Save picture', () => ctx.emit('photoSave')), btn('Hide the controls', () => hide(true)), btn('Reset', reset), btn('Done', close),
        h('p.hints', {}, h('span.hint.for-keys', {}, h('b', {}, 'Mouse'), 'Turn'), h('span.hint.for-keys', {}, h('b', {}, 'Wheel'), 'Distance'), h('span.hint.for-keys', {}, h('b', {}, 'H'), 'Hide'),
          h('span.hint.for-pad', {}, h('b', {}, 'B'), 'Done')))));
  // The picture stays free for the camera, so a short tap (not a drag) brings the controls back.
  let down = null;
  const press = e => { down = { x: e.clientX, y: e.clientY, t: e.timeStamp }; };
  const lift = e => { if (down && el.classList.contains('is-hidden') && e.timeStamp - down.t < 300 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) hide(false); down = null; };
  window.addEventListener('pointerdown', press); window.addEventListener('pointerup', lift);
  return {
    el, first: dial.fov, back: close, set: put,
    dispose() { window.removeEventListener('pointerdown', press); window.removeEventListener('pointerup', lift); },
    // Hidden interface: the pointer still turns the camera, any key brings the controls back.
    any: key => {
      if (el.classList.contains('is-hidden')) { if (key === 'Pointer') return false; hide(false); return true; }
      if (key === 'h' || key === 'H') { hide(true); return true; }
      return false;
    },
  };
}
