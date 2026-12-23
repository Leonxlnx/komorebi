// Touch controls. Left: one analog steering strip. Right: two pedals and the handbrake lever. Every control follows its own finger.
import { h, icon } from './dom.js';
import { ICONS } from './brand.js';

export function createTouch(emit, onPause) {
  // The same object is sent every time, so a moving finger creates no garbage.
  const out = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
  const send = () => emit('touch', out);
  const releases = [];

  function control(el, onMove, onUp) {
    let id = null;
    const up = e => { if (e && e.pointerId !== id) return; id = null; el.classList.remove('is-down'); onUp(); send(); };
    el.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; el.setPointerCapture(id); el.classList.add('is-down'); onMove(e); send(); e.preventDefault(); });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) { onMove(e); send(); } });
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
    releases.push(() => { if (id !== null) { id = null; el.classList.remove('is-down'); onUp(); } });
    return el;
  }

  const knob = h('i.knob');
  const steer = control(h('div.steer', { 'aria-label': 'Steer' }, icon(ICONS.chevronLeft), h('span.rail', {}, knob), icon(ICONS.chevronRight)), e => {
    const r = steer.getBoundingClientRect(), v = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width * 0.4)));
    out.steer = Math.abs(v) < 0.06 ? 0 : v; // -1 left, +1 right
    knob.style.transform = `translateX(${v * 100}%)`;
  }, () => { out.steer = 0; knob.style.transform = 'none'; });

  const pedal = (name, label, key, body) => control(h('div.pedal.is-' + name, { 'aria-label': label }, body), () => { out[key] = 1; }, () => { out[key] = 0; });
  const ribs = n => h('span.ribs', {}, Array.from({ length: n }, () => h('i')));
  const tap = (name, label, svg, fn) => h('button.tap.is-' + name, { type: 'button', 'aria-label': label, onclick: fn }, icon(svg));

  const el = h('div.touch', {}, steer,
    pedal('hand', 'Handbrake', 'handbrake', icon(ICONS.handbrake)), pedal('brake', 'Brake', 'brake', ribs(3)), pedal('gas', 'Throttle', 'throttle', ribs(5)),
    tap('camera', 'Change camera', ICONS.camera, () => emit('camera')), tap('pause', 'Pause', ICONS.pause, onPause));

  // Only a control that is really held sends something, so a desktop is never taken for a touch device.
  const reset = () => { const used = out.steer || out.throttle || out.brake || out.handbrake; releases.forEach(f => f()); if (used) send(); };
  return { el, reset, destroy() { releases.length = 0; } };
}
