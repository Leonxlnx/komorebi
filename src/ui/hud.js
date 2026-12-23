// Head-up display. update() runs every frame: it compares with the last written value and touches the DOM only on change.
// Everything that moves continuously (revs, progress, chain timer) is a transform, so it never causes layout or paint.
import { h, icon, time, delta, points, clamp } from './dom.js';
import { ICONS } from './brand.js';
import { t, point } from './lang.js';
import { createMinimap } from './map.js';
import { createTouch } from './touch.js';

// The same query as in ui.css.
const SMALL = matchMedia('(max-height: 580px), (max-width: 900px)');
const TICKS = 48, REV_W = 280, REV_H = 24;

// Rev counter as a ruler of fine lines that grow towards the red line. Drawn twice: dim, and lit behind a moving edge.
function ruler(red) {
  let normal = '', hot = '';
  for (let i = 0; i < TICKS; i++) {
    const f = i / (TICKS - 1), x = (f * (REV_W - 1.5) + 0.75).toFixed(2), len = f >= red ? REV_H : 7 + 11 * f * f;
    const d = `M${x} ${REV_H}V${(REV_H - len).toFixed(2)}`;
    if (f >= red) hot += d; else normal += d;
  }
  return `<svg viewBox="0 0 ${REV_W} ${REV_H}" aria-hidden="true" focusable="false"><path d="${normal}"/><path class="hot" d="${hot}"/></svg>`;
}

export function createHud({ emit, settings, onPause }) {
  // Speed, gear, revs
  const num = document.createTextNode('0'), unit = document.createTextNode('km/h'), gear = document.createTextNode('N');
  const lit = h('div.lit'), dim = h('div.dim'), edge = h('div.edge', {}, lit), gearEl = h('span.gear', {}, gear);
  const speed = h('div.speed', { 'aria-hidden': 'true' }, h('p', {}, gearEl, h('span.kmh', {}, num), h('span.unit', {}, unit)), h('div.revs', {}, dim, edge));

  // Timed run
  const clock = document.createTextNode(time(0)), diff = document.createTextNode(''), run = h('i.run'), notches = h('span.notches');
  const diffEl = h('span.diff', {}, diff), deltaEl = h('p.delta', {}, diffEl);
  const race = h('div.race', { 'aria-hidden': 'true' }, h('p.clock', {}, clock), h('div.way', {}, run, notches), deltaEl);

  // Drift
  const total = document.createTextNode('0'), chain = document.createTextNode(''), mult = document.createTextNode(''), left = h('i');
  const totalEl = h('p.total', {}, total), chainEl = h('p.chain', {}, h('span', {}, chain), h('b', {}, mult)), hold = h('div.hold', {}, left);
  const drift = h('div.drift', { 'aria-hidden': 'true' }, totalEl, chainEl, hold);

  const count = h('p.count', { 'aria-live': 'assertive' }), wrong = h('p.wrong', {}, icon(ICONS.turn), h('span', {}, 'Wrong way'));
  const mini = createMinimap(184), pad = createTouch(emit, onPause);
  const el = h('div.hud', {}, h('i.shade'), mini.el, speed, race, drift, count, wrong, pad.el);

  // Last written values
  let kind = null, map = null, red = 0, kmh = -1, gearNow = '', hot = null, cs = -1, dcs = NaN, mode = '', chainNow = -1, multNow = -1, scoreNow = -1;
  let revs = -1, prog = -1, holdNow = -1, wrongNow = false, countNow = null, slow = null, tShown = 0, lastT = 0, turn = false, units = '', compact = null, active = null, carX = 0, carZ = 0;

  function setRed(r) { red = r; dim.innerHTML = lit.innerHTML = ruler(r); }
  setRed(0.88);

  function fit() {
    const small = SMALL.matches;
    if (small === compact) return;
    compact = small;
    mini.resize(small ? 104 : parseFloat(getComputedStyle(document.documentElement).fontSize) * 11.5);
  }
  const onResize = () => { compact = null; fit(); };
  window.addEventListener('resize', onResize);
  fit();

  return {
    el, minimap: mini,
    setMap(m) { map = m; mini.setMap(m); },
    resetTouch: pad.reset,

    /** kind: 'free' | 'time' | 'drift'. data: { route: id } */
    show(k, data = {}) {
      kind = k;
      el.dataset.kind = k || '';
      const r = map?.routes.find(r => r.id === data.route) || null;
      mini.setRoute(k === 'free' ? null : r?.id);
      notches.replaceChildren(...(r ? r.marks.filter(m => m.s > 5 && m.s < r.length - 5).map(m => h('i', { style: `left:${(m.s / r.length * 100).toFixed(2)}%` })) : []));
      // Start from known values, so nothing of the last run flashes up.
      cs = dcs = chainNow = multNow = scoreNow = prog = -1; mode = ''; countNow = null; slow = null; active = null;
      deltaEl.classList.remove('is-on'); drift.classList.remove('is-chain'); wrong.classList.remove('is-on'); wrongNow = false; count.textContent = '';
      total.data = '0'; clock.data = time(0); run.style.transform = 'scaleX(0)';
    },

    update(s) {
      if (!kind) return;
      // Text and map take turns while the game runs fast: 30 updates a second are enough for both, and the cost per frame halves.
      const now = performance.now(), slowFrame = now - lastT > 24;
      lastT = now; turn = !turn;
      const first = slowFrame || turn, second = slowFrame || !turn;

      // Digits of the speed change at most 16 times a second, otherwise they blur into each other.
      const u = settings.units;
      if (u !== units) { units = u; unit.data = u === 'mph' ? 'mph' : 'km/h'; kmh = -1; }
      const v = Math.round(Math.abs(s.speed) * (u === 'mph' ? 2.23694 : 3.6)) || 0;
      if (v !== kmh && second && (now - tShown > 60 || v === 0 || kmh < 0)) { tShown = now; kmh = v; num.data = v; }
      const g = s.gear === 0 ? 'N' : s.gear < 0 ? 'R' : s.gear;
      if (g !== gearNow) { gearNow = g; gear.data = g; }

      const max = s.rpmMax || 9000, r = (s.redline || max * 0.9) / max;
      if (Math.abs(r - red) > 0.01) setRed(r);
      const p = Math.round(clamp(s.rpm / max, 0, 1) * 400) / 4;
      if (p !== revs) { revs = p; edge.style.transform = `translateX(${p - 100}%)`; lit.style.transform = `translateX(${100 - p}%)`; }
      const isHot = p >= r * 100 - 2;
      if (isHot !== hot) { hot = isHot; gearEl.classList.toggle('is-hot', hot); }

      carX = s.x; carZ = s.z;
      if (first) mini.update(s.x, s.z, s.heading, clamp(Math.abs(s.speed) / 60, 0, 1), s.checkpoint || 0);

      if (kind === 'time' && second) {
        const c = Math.max(0, Math.floor((s.time || 0) * 100));
        if (c !== cs) { cs = c; clock.data = time(c / 100); }
        const on = s.delta != null;
        if (on !== slow) { slow = on; deltaEl.classList.toggle('is-on', on); }
        if (on) {
          const d = Math.round(s.delta * 100);
          if (d !== dcs) {
            if ((d > 0) !== (dcs > 0) || dcs === -1) deltaEl.classList.toggle('is-slow', d > 0);
            dcs = d; diff.data = delta(s.delta);
          }
        }
        const q = Math.round(clamp(s.progress || 0, 0, 1) * 1000) / 1000;
        if (q !== prog) { prog = q; run.style.transform = `scaleX(${q})`; }
      }

      // A chain also shows up in free driving, only without the total.
      const d = s.drift;
      if (d && kind !== 'time') {
        const on = d.chain > 0;
        if (on !== active) {
          active = on; drift.classList.toggle('is-chain', on);
          if (!on && kind === 'drift' && d.score > scoreNow) totalEl.animate([{ transform: 'scale(1.06)' }, { transform: 'none' }], { duration: 240, easing: 'ease-out' });
        }
        const sc = Math.round(d.score || 0);
        if (sc !== scoreNow) { scoreNow = sc; total.data = points(sc); }
        if (on) {
          const c = Math.round(d.chain / 10) * 10, m = d.multiplier || 1;
          if (c !== chainNow) { chainNow = c; chain.data = points(c); }
          if (m !== multNow) { multNow = m; mult.data = '× ' + ('' + m).replace('.', point()); }
          const k = Math.round(clamp(d.hold == null ? 1 : d.hold, 0, 1) * 100) / 100;
          if (k !== holdNow) { holdNow = k; left.style.transform = `scaleX(${k})`; }
        }
      }

      const w = !!s.wrongWay;
      if (w !== wrongNow) { wrongNow = w; wrong.classList.toggle('is-on', w); }

      // 3, 2, 1, then "Go" at zero or as soon as the countdown ends.
      const n = s.countdown == null ? null : Math.ceil(s.countdown);
      if (n !== countNow) {
        const go = n === 0 || (n === null && countNow > 0);
        countNow = n;
        if (go || (n > 0 && n <= 3)) {
          count.textContent = go ? t('Go') : n;
          count.classList.toggle('is-go', go);
          // A digit stays until the next one replaces it: with slow frames the game clock runs behind real time.
          count.getAnimations().forEach(a => a.cancel());
          count.animate([{ opacity: 0, transform: 'scale(1.18)' }, { opacity: 1, transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
          if (go) count.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 800, duration: 220, fill: 'forwards' });
        }
      }
    },
    /** The unfound lantern closest to the car, if there is one. */
    nearestLantern() {
      let best = null, bd = Infinity;
      for (const l of map?.lanterns || []) { const d = (l.x + carX) ** 2 + (l.y + carZ) ** 2; if (!l.found && d < bd) { bd = d; best = l; } }
      return best;
    },
    destroy() { window.removeEventListener('resize', onResize); pad.destroy(); },
  };
}
