// Small DOM and number helpers.
import { t, point, thousands } from './lang.js';

/** h('button.item', { type: 'button', onclick }, child, 'text') */
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'html') el.innerHTML = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : k === 'aria-label' ? t(v) : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false).map(k => (typeof k === 'string' ? t(k) : k)));
  return el;
}
export const icon = (markup, cls = 'icon') => h('span.' + cls, { html: markup, 'aria-hidden': 'true' });

const two = n => (n < 10 ? '0' + n : '' + n);
/** 83.456 -> "1:23.45" */
export function time(s) {
  if (s == null || !isFinite(s)) return t('No time');
  const c = Math.floor(s * 100 + 1e-6), m = Math.floor(c / 6000);
  return m + ':' + two(Math.floor(c / 100) % 60) + point() + two(c % 100);
}
/** Signed seconds. The en dash is the minus sign here, Bahnschrift has no U+2212. */
export function delta(s) {
  const c = Math.round(Math.abs(s) * 100);
  return (c === 0 ? '±' : s < 0 ? '–' : '+') + Math.floor(c / 100) + point() + two(c % 100);
}
/** 12480 -> "12,480" */
export function points(n) {
  let s = '' + Math.round(n), out = '';
  while (s.length > 3) { out = thousands() + s.slice(-3) + out; s = s.slice(0, -3); }
  return s + out;
}
export const dec = (n, d = 1) => (n < 0 && +n.toFixed(d) !== 0 ? '–' : '') + Math.abs(n).toFixed(d).replace('.', point());
export const signed = (n, d = 1) => (+n.toFixed(d) > 0 ? '+' : '') + dec(n, d);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
