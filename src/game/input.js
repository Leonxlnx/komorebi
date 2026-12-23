// Keyboard, mouse, gamepad and touch merged into one input object. Digital steering is filtered by the vehicle itself.
const KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hand', KeyE: 'gearUp', KeyQ: 'gearDown', KeyV: 'look' };
const EVENTS = { KeyC: 'camera', KeyR: 'reset', KeyL: 'lights', KeyF: 'photo', KeyH: 'hud', Escape: 'pause', KeyP: 'pause' };
const PAD_EVENTS = { 3: 'camera', 8: 'photo', 9: 'pause', 13: 'lights', 12: 'reset' };
const dead = (v, d = 0.12) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

export function createInput(canvas, onEvent) {
  const down = new Set(), touch = { steer: 0, throttle: 0, brake: 0, handbrake: 0, active: false };
  const out = { throttle: 0, brake: 0, steer: 0, handbrake: 0, gearUp: false, gearDown: false, autoGears: true };
  const look = { x: 0, y: 0, active: false, idle: 9, zoom: 0 }; let enabled = false, lookOnly = false, padPrev = [], drag = null, device = 'keyboard';
  // Held keys are remembered even while driving is off, so gas pressed during a fade or a pause counts as soon as it goes on.
  const kd = e => { if (e.ctrlKey || e.metaKey || e.altKey) return; const k = KEYS[e.code], v = EVENTS[e.code]; if (k) down.add(k); if (!enabled || !(k || v)) return; e.preventDefault(); if (k) device = 'keyboard'; if (v && !e.repeat) onEvent(v); };
  const ku = e => { const k = KEYS[e.code]; if (k) down.delete(k); };
  const pd = e => { if (e.pointerType === 'touch' && e.clientY > innerHeight * 0.55) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); };
  const pm = e => { if (!drag || drag.id !== e.pointerId) return; look.x += (e.clientX - drag.x) * 0.0052; look.y += (e.clientY - drag.y) * 0.0042; drag.x = e.clientX; drag.y = e.clientY; look.idle = 0; };
  const pu = () => { drag = null; };
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', () => { down.clear(); if (enabled) onEvent('pause'); });
  canvas.addEventListener('pointerdown', pd); canvas.addEventListener('pointermove', pm); canvas.addEventListener('pointerup', pu); canvas.addEventListener('pointercancel', pu);
  canvas.addEventListener('wheel', e => { look.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false }); canvas.addEventListener('contextmenu', e => e.preventDefault());
  let gu = false, gd = false;
  return {
    look, touch, get device() { return device; }, get dragging() { return !!drag; },
    /** camera: the sticks still turn the camera while driving is off (photo mode) */
    enable(v, camera = false) { enabled = v; lookOnly = camera; if (!v) drag = null; },
    held: k => down.has(k),
    poll(dt) {
      const o = out; o.throttle = down.has('up') ? 1 : 0; o.brake = down.has('down') ? 1 : 0; o.steer = (down.has('left') ? 1 : 0) - (down.has('right') ? 1 : 0); o.handbrake = down.has('hand') ? 1 : 0;
      let up = down.has('gearUp'), dn = down.has('gearDown'); look.idle += dt;
      const pads = navigator.getGamepads?.() || []; const p = [...pads].find(x => x && x.connected);
      if (p) {
        const b = i => p.buttons[i]?.value || 0, lx = dead(p.axes[0] || 0), rx = dead(p.axes[2] || 0, 0.18), ry = dead(p.axes[3] || 0, 0.18);
        if (Math.abs(lx) > 0 || b(7) > 0.05 || b(6) > 0.05) device = 'gamepad';
        if (enabled) { o.throttle = Math.max(o.throttle, b(7)); o.brake = Math.max(o.brake, b(6)); if (lx) o.steer = -Math.sign(lx) * Math.pow(Math.abs(lx), 1.35); o.handbrake = Math.max(o.handbrake, b(0)); up ||= b(5) > 0.5; dn ||= b(4) > 0.5;
          for (const i in PAD_EVENTS) { const on = b(i) > 0.5; if (on && !padPrev[i]) onEvent(PAD_EVENTS[i]); padPrev[i] = on; } }
        if (enabled || lookOnly) { if (rx || ry) { look.x += rx * dt * 2.8; look.y += ry * dt * 1.7; look.idle = 0; } if (lookOnly) look.zoom += (b(6) - b(7)) * dt * 14; }
      }
      if (touch.active) { o.throttle = Math.max(o.throttle, touch.throttle); o.brake = Math.max(o.brake, touch.brake); o.handbrake = Math.max(o.handbrake, touch.handbrake); if (touch.steer) o.steer = -touch.steer; device = 'touch'; }
      if (!enabled) { o.throttle = o.brake = o.steer = o.handbrake = 0; up = dn = false; }
      o.gearUp = up && !gu; o.gearDown = dn && !gd; gu = up; gd = dn; return o;
    },
    rumble(strong, weak, ms = 90) { for (const p of navigator.getGamepads?.() || []) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {}); },
  };
}
