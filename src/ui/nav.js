// Focus and input for keyboard, gamepad and pointer. Works on the real DOM focus, so screen readers follow along.
// Focusable elements carry data-f. An element may own `_dir(dir)` (return true when it used the direction) and belongs to a
// group through data-group; entering a group lands on its chosen member.

const DIR = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
// Browser, system and modifier keys: never taken, never an answer to "press a key".
const FOREIGN = /^(F\d+|Shift|Control|Alt|AltGraph|Meta|ContextMenu|CapsLock|NumLock|ScrollLock|PrintScreen|Pause|Insert|Dead|Unidentified|Audio.*|Media.*|Volume.*|Browser.*|Launch.*)$/;
const PAD = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];

export function createNav(root, { onBack, onPause, onTab, onAny, onSound }) {
  let scope = null, mode = '', padOn = false, raf = 0, lastFocus = null;
  const held = new Map(); // gamepad button or stick direction -> time of the next repeat
  const live = () => scope && scope.isConnected;

  const setMode = m => { if (m !== mode) { mode = m; root.dataset.input = m; } };
  const visible = el => el.offsetParent !== null && !el.disabled;
  const items = () => [...scope.querySelectorAll('[data-f]')].filter(visible);

  function focus(el, scroll = true) {
    if (!el) return;
    el.focus({ preventScroll: true });
    if (scroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function move(dir) {
    const cur = scope.contains(document.activeElement) && document.activeElement.matches('[data-f]') ? document.activeElement : null;
    const all = items();
    if (!all.length) return;
    if (!cur) return focus(all.includes(lastFocus) ? lastFocus : all[0]);
    if (cur._dir?.(dir)) return onSound('uiMove');
    const a = cur.getBoundingClientRect(), vert = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1;
    let best = null, score = Infinity, far = null, farScore = Infinity;
    for (const el of all) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const along = vert ? (b.top + b.bottom - a.top - a.bottom) / 2 * sign : (b.left + b.right - a.left - a.right) / 2 * sign;
      const off = vert ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom);
      if (!vert && off > 0) continue; // sideways never jumps to another row
      if (along > 4) { const s = along + off * 3; if (s < score) { score = s; best = el; } }
      else if (off === 0 && along < farScore) { farScore = along; far = el; } // wrap around
    }
    let next = best || far;
    if (!next) return;
    const g = next.dataset.group;
    if (g && g !== cur.dataset.group) next = all.find(e => e.dataset.group === g && e.getAttribute('aria-checked') === 'true') || next;
    focus(next);
    onSound('uiMove');
  }

  function activate() {
    const el = document.activeElement;
    if (scope.contains(el) && el.matches('[data-f]')) el.click(); else move('down');
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || FOREIGN.test(e.key)) return;
    if (!live()) {
      if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && !e.repeat && onPause()) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    setMode('keys');
    const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (onAny?.(e.key)) return take();
    if (DIR[e.key]) { take(); move(DIR[e.key]); }
    else if (e.key === 'Enter' || (e.key === ' ' && !e.repeat)) { take(); if (!e.repeat) activate(); }
    else if (e.key === 'Escape' || e.key === 'Backspace') { take(); if (!e.repeat) onBack(); }
    else if (e.key === 'Tab') { take(); if (!onTab(e.shiftKey ? -1 : 1)) move(e.shiftKey ? 'up' : 'down'); }
    else if (/^[qe]$/i.test(e.key)) { if (onTab(e.key.toLowerCase() === 'q' ? -1 : 1)) take(); }
  }

  const onFocus = e => {
    lastFocus?.classList.remove('is-focus');
    const el = e.target.closest?.('[data-f]');
    if (el && scope?.contains(el)) { lastFocus = el; el.classList.add('is-focus'); el._focus?.(); }
  };
  const onMove = e => {
    if (e.pointerType === 'touch') return;
    if (e.movementX || e.movementY) setMode('mouse');
    if (mode !== 'mouse' || !live()) return;
    const el = e.target.closest?.('[data-f]');
    if (el && el !== document.activeElement && scope.contains(el) && !el.hasAttribute('data-noh')) focus(el, false);
  };
  const onClick = e => { if (mode === 'touch' && live() && onAny?.('Pointer')) { e.stopPropagation(); return; } if (live() && e.target.closest?.('[data-f]:not(.slider)')) onSound('uiSelect'); };
  const onDown = e => { setMode(e.pointerType === 'touch' ? 'touch' : 'mouse'); if (mode !== 'touch' && live() && onAny?.('Pointer')) e.preventDefault(); }; // a finger answers on release, so its tap cannot hit the menu below

  // Gamepad: polled only while one is connected. Down edges fire at once, directions repeat.
  // The clock for repeats counts at most 50 ms per frame, so a hitch never turns a short press into a long one.
  let now = 0, seen = 0;
  function button(id, down, fn, repeat) {
    const next = held.get(id);
    if (!down) { if (next !== undefined) held.delete(id); return; }
    if (next === undefined) { held.set(id, now + 380); setMode('pad'); if (!live() || !onAny?.('Pad')) fn(); }
    else if (repeat && now > next) { held.set(id, now + 110); fn(); }
  }
  function poll(t) {
    now += Math.min(50, t - seen); seen = t;
    raf = padOn ? requestAnimationFrame(poll) : 0;
    if (!live() && document.hidden) return;
    for (const p of navigator.getGamepads()) {
      if (!p || !p.connected) continue;
      const b = i => !!p.buttons[i]?.pressed;
      if (!live()) { button('start', b(9), onPause); continue; }
      const x = p.axes[0] || 0, y = p.axes[1] || 0, st = { up: y < -0.6, down: y > 0.6, left: x < -0.6, right: x > 0.6 };
      for (const [i, d] of PAD) button(d, b(i) || st[d], () => move(d), true);
      button('a', b(0), activate);
      button('b', b(1), onBack);
      button('lb', b(4), () => onTab(-1));
      button('rb', b(5), () => onTab(1));
      // On release, otherwise the game would see the same press again and pause at once.
      if (held.get('start') < Infinity && !b(9)) onBack();
      button('start', b(9), () => {});
      return;
    }
  }
  // Buttons that are already down when a screen opens must not trigger anything on it.
  function swallow() {
    if (padOn) for (const p of navigator.getGamepads()) if (p?.connected) {
      for (const [id, i] of [['a', 0], ['b', 1], ['lb', 4], ['rb', 5], ['start', 9], ...PAD.map(([i, d]) => [d, i])]) if (p.buttons[i]?.pressed) held.set(id, Infinity);
      const x = p.axes[0] || 0, y = p.axes[1] || 0;
      if (Math.abs(x) > 0.6) held.set(x > 0 ? 'right' : 'left', Infinity);
      if (Math.abs(y) > 0.6) held.set(y > 0 ? 'down' : 'up', Infinity);
    }
  }
  const padChange = () => {
    padOn = [...navigator.getGamepads()].some(Boolean);
    if (padOn && !raf) raf = requestAnimationFrame(poll);
  };

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('gamepadconnected', padChange);
  window.addEventListener('gamepaddisconnected', padChange);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('click', onClick, true);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerdown', onDown, true);
  padChange();

  return {
    get mode() { return mode; },
    setMode,
    focus,
    setScope(el, first) { scope = el; swallow(); lastFocus?.classList.remove('is-focus'); lastFocus = null; if (el) focus(first || items()[0]); else document.activeElement?.blur?.(); },
    destroy() {
      padOn = false; cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('gamepadconnected', padChange);
      window.removeEventListener('gamepaddisconnected', padChange);
    },
  };
}
