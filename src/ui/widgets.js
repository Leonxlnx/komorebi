// Controls shared by the screens. All of them work with pointer, keyboard and gamepad through nav.js.
import { h, clamp } from './dom.js';
import { t } from './lang.js';

/** Text entry of a menu list. The accent line that marks the focus is drawn in CSS. */
export function entry(label, onclick, { cls = 'entry', focus, ...props } = {}) {
  const el = h('button.' + cls, { type: 'button', 'data-f': true, onclick, ...props }, h('span', {}, label));
  el._focus = focus;
  return el;
}

/**
 * Thin slider. Pointer drag or arrows, one step per press.
 * opts: { label, min, max, step, value, format, onInput(value), onCommit(value) }
 */
export function slider({ label, min, max, step, value, format = String, onInput, onCommit }) {
  const fill = h('i.fill'), thumb = h('i.thumb'), out = h('span.value'), track = h('span.track', {}, fill, thumb);
  const el = h('div.slider', { role: 'slider', tabindex: '0', 'data-f': true, 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max }, track, out);
  let v = value, timer = 0;
  const paint = () => {
    const p = (v - min) / (max - min);
    // A range through zero fills from zero, so the neutral position stays readable.
    const zero = min < 0 && max > 0 ? -min / (max - min) : 0;
    fill.style.left = Math.min(p, zero) * 100 + '%';
    fill.style.width = Math.abs(p - zero) * 100 + '%';
    thumb.style.left = p * 100 + '%';
    const text = t(format(v));
    out.textContent = text;
    el.setAttribute('aria-valuenow', v);
    el.setAttribute('aria-valuetext', text);
  };
  const set = (n, user) => {
    n = clamp(+(min + Math.round((n - min) / step) * step).toFixed(4), min, max);
    if (n === v) return;
    v = n; paint();
    if (user) { onInput?.(v); clearTimeout(timer); timer = setTimeout(() => onCommit?.(v), 160); }
  };
  el._dir = dir => { if (dir === 'left' || dir === 'right') { set(v + (dir === 'right' ? step : -step), true); return true; } return false; };
  const at = e => { const r = track.getBoundingClientRect(); set(min + clamp((e.clientX - r.left) / r.width, 0, 1) * (max - min), true); };
  track.addEventListener('pointerdown', e => { track.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); at(e); });
  track.addEventListener('pointermove', e => { if (track.hasPointerCapture(e.pointerId)) at(e); });
  el._set = n => set(n, false);
  paint();
  return el;
}

/** One choice out of a few words. options: [[value, label], ...] */
export function choice({ label, options, value, onInput }) {
  let i = Math.max(0, options.findIndex(o => o[0] === value));
  const words = options.map(([, text], n) => h('button', { type: 'button', role: 'radio', tabindex: '-1', onclick: e => { e.stopPropagation(); el.focus({ preventScroll: true }); set(n); } }, text));
  const el = h('div.choice', { role: 'radiogroup', tabindex: '0', 'data-f': true, 'aria-label': label, onclick: e => { if (e.target === el) set((i + 1) % options.length); } }, words);
  const paint = () => words.forEach((w, n) => w.setAttribute('aria-checked', n === i));
  const set = n => { if (n === i || !options[n]) return; i = n; paint(); onInput(options[i][0]); };
  el._dir = dir => { if (dir === 'left' || dir === 'right') { set(i + (dir === 'right' ? 1 : -1)); return true; } return false; };
  el._set = v => { i = Math.max(0, options.findIndex(o => o[0] === v)); paint(); };
  paint();
  return el;
}

/** Row of key hints. pairs: [[action, text], ...]; the glyph follows the input device through CSS. The way back also works as a click. */
const GLYPHS = {
  ok: ['Enter', 'A'], back: ['Esc', 'B'], tabs: ['Q E', 'LB RB'], change: ['← →', 'D-pad'],
};
export const hints = (...pairs) => h('div.hints', {}, pairs.map(([k, text]) => {
  const g = GLYPHS[k] || [k, k];
  const glyph = [h('b.for-keys', {}, g[0]), h('b.for-pad', {}, g[1])];
  return k === 'back' ? h('button.hint', { type: 'button', tabindex: '-1', onclick: goBack }, glyph, text) : h('span.hint', {}, glyph, text);
}));
export const goBack = e => e.currentTarget.dispatchEvent(new CustomEvent('ui-back', { bubbles: true }));
