// Garage: paint and rim colours. Every step is applied to the live car at once.
import { h } from '../dom.js';
import { t } from '../lang.js';
import { hayate } from '../brand.js';
import { PAINTS, RIMS, MODEL } from '../data.js';
import { hints } from '../widgets.js';

export function garage(ctx) {
  const now = ctx.garage();
  function shelf(title, all, key) {
    const name = h('b'), line = h('span.line');
    const chips = all.map(c => {
      const el = h('button.chip', { type: 'button', role: 'radio', 'data-f': true, 'data-noh': true, 'data-group': key, 'data-id': c.id, 'aria-label': c.name, style: `--c:${c.srgb};--f:${c.flake || c.srgb}`, onclick: () => pick(c) }, h('i'));
      el._focus = () => pick(c);
      return el;
    });
    function pick(c, first) {
      name.textContent = t(c.name); line.textContent = t(c.text || '');
      chips.forEach(e => e.setAttribute('aria-checked', e.dataset.id === c.id));
      if (first || now[key] === c.id) return;
      now[key] = c.id;
      ctx.store.set('garage', { ...now });
      ctx.emit('garage', { paint: now.paint, rim: now.rim, changed: key });
    }
    pick(all.find(c => c.id === now[key]) || all[0], true);
    return h('div.shelf', { role: 'radiogroup', 'aria-label': title }, h('p.pick', {}, h('span', {}, title), name, line), h('div.chips', { 'data-n': all.length }, chips));
  }
  const paint = shelf('Paint', PAINTS, 'paint'), rim = shelf('Rims', RIMS, 'rim');
  const el = h('section.screen.s-garage', { 'aria-label': 'Garage' },
    h('header', {}, h('div.badge', { html: hayate() }), h('h1', {}, MODEL.name), h('dl.facts', {}, MODEL.specs.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))))),
    h('div.shelves', {}, paint, rim), hints(['change', 'Colour'], ['back', 'Done']));
  return { el, first: paint.querySelector('[aria-checked=true]'), back: () => ctx.go('menu', { focus: 3 }) };
}
