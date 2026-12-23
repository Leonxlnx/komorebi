// Route choice and the choice of weather and light.
import { h, icon, time, points, dec } from '../dom.js';
import { t } from '../lang.js';
import { medal, ICONS } from '../brand.js';
import { sky } from '../skies.js';
import { MODES, MEDALS, CONDITIONS } from '../data.js';
import { entry, hints } from '../widgets.js';
import { routeDrawing, profile } from '../map.js';

const KINDS = ['gold', 'silver', 'bronze'];

/** Best medal for a result. Time: lower is better, drift: higher is better. */
export function medalFor(goals, value, mode) {
  if (value == null || !goals) return null;
  return KINDS.find(k => (mode === 'drift' ? value >= goals[k] : value <= goals[k])) || null;
}

/** data: { mode: 'time' | 'drift', route: id that gets the focus } */
export function routes(ctx, { mode = 'time', route } = {}) {
  const map = ctx.map(), bests = ctx.store.get('bests') || {}, drift = mode === 'drift';
  const all = map.routes.filter(r => !r.modes || r.modes.includes(mode));
  const show = v => (v == null ? (drift ? 'None yet' : 'None yet') : drift ? points(v) : time(v));
  const goals = r => (drift ? r.driftMedals : r.medals), bestOf = r => bests[r.id]?.[drift ? 'drift' : 'time'];
  const draw = h('div.drawing'), facts = h('dl.facts'), medals = h('div.medals'), note = h('p.note');

  function pick(r) {
    const best = bestOf(r), won = KINDS.indexOf(medalFor(goals(r), best, mode));
    const fact = (k, v) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
    note.textContent = t(r.text || '');
    draw.innerHTML = routeDrawing(map, r, { w: 620, h: 400, pad: 30 }) + profile(r);
    facts.replaceChildren(...[fact('Length', dec(r.length / 1000) + ' km'), r.climb ? fact('Climb', Math.round(r.climb) + ' m') : null, fact(drift ? 'Best score' : 'Best time', show(best))].filter(Boolean));
    medals.replaceChildren(...(goals(r) ? KINDS.map((k, i) => h('div.goal', { class: won >= 0 && i >= won ? 'goal is-won' : 'goal' }, icon(medal(k), 'coin'), h('span', {}, MEDALS[k]), h('b', {}, show(goals(r)[k])))) : []));
    ctx.emit('route', { id: r.id, preview: true });
  }

  let first = null;
  const list = h('nav.list', {}, all.map(r => {
    const best = bestOf(r), won = medalFor(goals(r), best, mode);
    const el = entry(r.name, () => ctx.go('conditions', { mode, route: r.id }), { focus: () => pick(r) });
    el.append(h('span.best', {}, best == null ? '' : show(best)), won ? icon(medal(won), 'coin') : h('span.coin'));
    if (!first || r.id === route) first = el;
    return el;
  }));
  const el = h('section.screen.s-routes', { 'aria-label': MODES[mode].name },
    h('header', {}, h('h1', {}, MODES[mode].name), h('p.sub', {}, MODES[mode].text)), list,
    h('div.detail', {}, draw, note, h('div.row', {}, facts, medals)), hints(['ok', 'Select'], ['back', 'Back']));
  return { el, first, back: () => ctx.go('menu', { focus: drift ? 2 : 1 }) };
}

/** data: { mode, route, from: 'pause' when opened during a drive } */
export function conditions(ctx, { mode = 'free', route, from } = {}) {
  let id = ctx.store.get('conditions') || CONDITIONS[0].id;
  const start = id, name = h('h1'), text = h('p.sub'), verb = from === 'pause' ? 'Keep driving' : 'Drive';
  const apply = () => (from === 'pause' ? ctx.emit('resume') : ctx.send('play', { mode, route, conditions: id }));
  function pick(c, first) {
    const change = id !== c.id;
    id = c.id;
    name.textContent = t(c.name); text.textContent = t(c.text);
    tiles.forEach((tile, i) => tile.setAttribute('aria-checked', CONDITIONS[i].id === id));
    if (first || !change) return;
    ctx.store.set('conditions', id);
    ctx.emit('conditions', { id });
  }
  const tiles = CONDITIONS.map(c => {
    // Pointer: a click chooses, the go button starts. Keys and gamepad: moving chooses, Enter starts.
    const el = h('button.sky', { type: 'button', role: 'radio', 'data-f': true, 'data-noh': true, 'data-group': 'sky', onclick: () => { if (ctx.input() === 'mouse' || ctx.input() === 'touch') pick(c); else apply(); } },
      icon(sky(c.id), 'scene'), h('span', {}, c.name), h('span.clock', {}, c.clock));
    el._focus = () => pick(c);
    return el;
  });
  pick(CONDITIONS.find(c => c.id === id) || CONDITIONS[0], true);
  const el = h('section.screen.s-conditions', { 'aria-label': 'Weather and light' },
    h('header', {}, name, text), h('div.skies', { role: 'radiogroup', 'aria-label': 'Weather and light' }, tiles),
    h('button.go', { type: 'button', 'data-f': true, onclick: apply }, h('span', {}, verb), icon(ICONS.arrow)),
    hints(['change', 'Choose'], ['ok', verb], ['back', 'Back']));
  return {
    el, first: tiles[Math.max(0, CONDITIONS.findIndex(c => c.id === id))],
    back: () => {
      if (from === 'pause') {
        if (id !== start) { ctx.store.set('conditions', start); ctx.emit('conditions', { id: start }); }
        ctx.go('pause', { mode });
      } else if (mode === 'free') ctx.go('menu'); else ctx.go('routes', { mode, route });
    },
  };
}
