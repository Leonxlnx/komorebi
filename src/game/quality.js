// Picks a quality level and keeps the frame rate up by scaling the internal resolution.
import { QUALITY } from '../core/engine.js';
import { createMaterial } from '../core/material.js';
const ORDER = ['low', 'medium', 'high', 'ultra'], NAMES = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };

export function createQuality(engine, canvas) {
  const q = { mode: 'auto', level: engine.quality.name, scale: 1, user: 1, target: 1 / 58, ema: 1 / 60, cool: 4, top: 2, get label() { return NAMES[this.level]; } };
  const size = () => { const dpr = Math.min(devicePixelRatio || 1, 2), W = Math.max(320, Math.round(innerWidth * dpr)), H = Math.max(240, Math.round(innerHeight * dpr)), cap = Math.min(1, Math.sqrt(({ ultra: 8.3e6, high: 2.6e6 }[q.level] ?? 1.5e6) / (W * H))); return [Math.round(W * cap), Math.round(H * cap)]; };
  q.resize = () => { const [W, H] = size(); engine.resize(W, H, Math.min(1, engine.quality.scale * q.scale * q.user)); };
  q.set = level => { if (q.level === level) return; q.level = level; Object.assign(engine.quality, QUALITY[level], { name: level }); q.resize(); };
  q.apply = s => { const user = s.renderScale / 100, mode = s.quality; if (user !== q.user || mode !== q.mode) { const back = mode === 'auto' && q.mode !== 'auto'; q.user = user; q.mode = mode; if (mode !== 'auto') { q.scale = 1; q.level = ''; q.set(mode); } else { if (back) { q.scale = 1; q.ema = 1 / 60; q.cool = 4; q.set(guessLevel(engine.gl)); } q.resize(); } } };
  const floor = () => { const [W, H] = size(); return Math.min(1, Math.sqrt(3.6e5 / (W * H)) / (engine.quality.scale * q.user)); }; // never fewer than 360 000 drawn pixels (800x450): below that the forest turns to mush, and it is the number of objects that costs time, not the pixels
  // slow control loop: first resolution, then the level itself
  q.tick = (dt, busy = 0) => {
    if (q.mode !== 'auto' || dt > 1.5 || document.hidden) return; const d = Math.min(dt, 0.05); /* one long hitch is no slow computer */ q.ema += (d - q.ema) * (1 - Math.exp(-d * 1.6)); q.cool -= dt; if (q.cool > 0) return;
    const i = ORDER.indexOf(q.level), gpu = engine.timerExt ? engine.gpuMs : 0, spare = gpu > 0 && gpu < 9 && busy < 14; // card and processor both have time left
    if (spare && i < q.top && q.scale >= 1 && q.ema < 1 / 40 && (q.up = (q.up || 0) + dt) > 15) { q.up = 0; q.cool = 4; q.set(ORDER[i + 1]); return; } // the card is bored
    if (spare && q.ema > 1 / 48) return; // the screen or the processor is the limit, less picture would not help
    if (q.ema > 1 / 26 && i > 0) { q.top = i - 1; /* never climb back to a level that was too much */ q.scale = 1; q.set(ORDER[i - 1]); q.cool = 2; } // far off: change the level at once
    else if (q.ema > (i > 1 ? 1 / 48 : i ? 1 / 38 : 1 / 33)) { /* the lower the level, the more a sharp picture is worth against the last frames per second */ if (q.scale > Math.max(0.8, floor() + 0.01)) q.scale = Math.max(0.78, floor(), q.scale * 0.9); else if (i > 0) { q.scale = 1; q.set(ORDER[i - 1]); } else if (q.scale > Math.max(0.6, floor()) + 0.01) q.scale = Math.max(0.6, floor(), q.scale * 0.92); else return; q.resize(); q.cool = 2.5; }
    else if (q.ema < 1 / 57 && q.scale < 1 && (q.calm = (q.calm || 0) + dt) > (q.patience || 8)) { q.calm = 0; q.tried = 6; q.scale = Math.min(1, q.scale * 1.08); q.resize(); q.cool = 2; } // steady for a while: try a sharper picture
    if (q.tried > 0) { q.tried -= dt; if (q.ema > 1 / 46) { q.patience = Math.min(240, (q.patience || 8) * 3); q.tried = 0; } } // it did not hold, so wait longer before the next try
  };
  return q;
}
/** Quick guess from the renderer string; the control loop corrects it while driving. */
export function guessLevel(gl) {
  const e = gl.getExtension('WEBGL_debug_renderer_info'), n = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; const mobile = /Mali|Adreno|PowerVR|Apple GPU/i.test(n) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  if (mobile || /SwiftShader|llvmpipe|Basic Render/i.test(n)) return 'low'; if (/RTX|RX (6[6-9]|[7-9])\d\d\d?|Arc|Apple M[2-9]|Apple M\d+ (Pro|Max|Ultra)/i.test(n)) return 'high'; if (/Radeon.*(7[68]0M|8[0-9]0M)|GTX 1[0-9]|RX 5|Iris|Apple M1/i.test(n)) return 'medium'; return /Intel|UHD|Vega/i.test(n) ? 'low' : 'medium';
}
