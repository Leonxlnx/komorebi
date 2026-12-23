// Loading, title, main menu and pause.
import { h } from '../dom.js';
import { t } from '../lang.js';
import { wordmark } from '../brand.js';
import { MODES, TIPS } from '../data.js';
import { entry, hints } from '../widgets.js';
import { createLeaves } from '../leaves.js';

/** data: { progress, label, tip }. A label that ends like a sentence means that loading has stopped, it is then shown as a message. */
export function loading(ctx, { progress = 0, label = '', tip } = {}) {
  const canvas = h('canvas.leaves'), bar = h('i'), text = h('span', {}, label), num = h('span.num');
  // The tip changes with every start without needing randomness.
  const tips = TIPS.filter(tip => !tip.keys || ctx.input() !== 'touch').map(tip => tip.text || tip), n = (ctx.store.get('starts') || 0) % tips.length;
  ctx.store.set('starts', n + 1);
  const track = h('div.bar', { role: 'progressbar', 'aria-label': 'Loading progress' }, bar);
  const box = h('div.load', {}, h('div.word', { html: wordmark() }), track, h('p.state', {}, text, num), h('p.tip', {}, tip || tips[n]));
  const el = h('section.screen.s-loading', { 'aria-label': 'Loading' }, canvas, box);
  const leaves = createLeaves(canvas);
  const set = (p, l) => {
    bar.style.transform = `scaleX(${p})`;
    num.textContent = Math.round(p * 100) + ' %';
    track.setAttribute('aria-valuenow', Math.round(p * 100));
    if (l != null) { text.textContent = t(l); box.classList.toggle('is-stopped', /[.!]$/.test(l)); }
    leaves.set(p);
  };
  set(progress, label);
  return { el, progress: set, jump: leaves.jump, dispose: leaves.destroy };
}

export function title(ctx) {
  const el = h('section.screen.s-title', { 'aria-label': 'Title' },
    h('div.word', { html: wordmark() }),
    h('p.press', {}, h('span.no-touch', {}, 'Press any key'), h('span.for-touch', {}, 'Tap to start')));
  return { el, any: key => { if (key === 'Escape' || key === 'Tab') return false; ctx.emit('start'); ctx.go('menu'); return true; } };
}

function list(items, line) {
  return h('nav.list', {}, items.map(([label, fn, text]) => entry(label, fn, { focus: () => { if (line) line.textContent = t(text); } })));
}

/** data: { focus: index of the entry that gets the focus } */
export function menu(ctx, { focus = 0 } = {}) {
  const line = h('p.line'), l = ctx.lanterns();
  const nav = list([
    [MODES.free.name, () => ctx.go('conditions', { mode: 'free' }), l.total ? t('{0}. {1} of {2} lanterns found.', t(MODES.free.text), l.found, l.total) : t(MODES.free.text) + '.'],
    [MODES.time.name, () => ctx.go('routes', { mode: 'time' }), t(MODES.time.text) + '.'],
    [MODES.drift.name, () => ctx.go('routes', { mode: 'drift' }), t(MODES.drift.text) + '.'],
    ['Garage', () => ctx.go('garage'), 'Paint and rims for your Hayate.'],
    ['Settings', () => ctx.go('settings'), 'Graphics, camera, sound and controls.'],
  ], line);
  const el = h('section.screen.s-menu', { 'aria-label': 'Main menu' }, h('div.word', { html: wordmark() }), h('div.foot', {}, nav, line), hints(['ok', 'Select']));
  return { el, first: nav.children[focus], back: () => ctx.go('title') };
}

/** data: { mode, name } name = route or place shown under the title */
export function pause(ctx, { mode = 'free', name = '' } = {}) {
  const items = [
    ['Resume', () => ctx.emit('resume')],
    mode === 'free' ? ['Weather and light', () => ctx.go('conditions', { mode, from: 'pause' })] : ['Restart', () => ctx.send('restart')],
    ['Back to the lane', () => ctx.emit('reset')],
    ['Photo mode', () => ctx.emit('photo', { open: true })],
    ['Settings', () => ctx.go('settings', { from: 'pause' })],
    mode !== 'free' && ['Other route', () => { ctx.emit('quit', { to: 'routes' }); ctx.go('routes', { mode }); }],
    ['To the main menu', () => { ctx.emit('quit', { to: 'menu' }); ctx.go('menu'); }],
  ].filter(Boolean);
  const next = mode === 'free' && ctx.nextLantern()?.hint;
  const el = h('section.screen.s-pause', { 'aria-label': 'Pause' },
    h('header', {}, h('h1', {}, 'Pause'), h('p.sub', {}, name || MODES[mode].name), next && h('p.hint-line', {}, t('Next lantern: {0}', t(next)))), h('div.foot', {}, list(items)), hints(['ok', 'Select'], ['back', 'Resume']));
  return { el, back: () => ctx.emit('resume') };
}
