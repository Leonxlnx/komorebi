// Generated impulse responses. The forest answers with thousands of trunks and no walls, the hall is a warm wooden room for the music.
import { rng } from '../core/rng.js';

function finish(ch, fs, startHz, endHz, highpass) {
  // The top end dies first: a low-pass that closes with time, plus a high-pass because nothing out here holds deep bass.
  const n = ch[0].length;
  for (const x of ch) {
    let a = 0, b = 0, h = 0, e = 0; const kh = 1 - Math.exp(-6.2832 * highpass / fs);
    for (let i = 0; i < n; i++) { const k = 1 - Math.exp(-6.2832 * startHz * Math.pow(endHz / startHz, Math.sqrt(i / n)) / fs); a += (x[i] - a) * k; b += (a - b) * k; h += (b - h) * kh; x[i] = b - h; }
    for (let i = 0; i < 480; i++) x[n - 1 - i] *= i / 480; for (const v of x) e += v * v; const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) x[i] *= g; // unit energy
  }
  return ch;
}

export function forestImpulse(fs, seed = 'forest') {
  const r = rng(seed), n = Math.round(fs * 1.7), ch = [new Float32Array(n), new Float32Array(n)], T60 = 1.45;
  for (let k = 0; k < 5200; k++) { // single trunks: few near ones, more and more with distance
    const t = 0.011 + 1.6 * Math.pow(r(), 0.62), i = t * fs | 0; if (i >= n - 2) continue; const a = (r() < 0.5 ? -1 : 1) * Math.pow(10, -3 * t / T60) * (0.25 + 0.75 * r() * r()) * Math.min(1, 0.35 + t * 5), p = r(), width = r.int(1, 3);
    for (let w = 0; w < width; w++) { ch[0][i + w] += a * Math.sqrt(1 - p) / width; ch[1][i + w + (r() * 9 | 0) < n ? i + w : 0] += a * Math.sqrt(p) / width; }
  }
  for (const x of ch) for (let i = 0; i < n; i++) { const t = i / fs; x[i] += (r() * 2 - 1) * 0.055 * (1 - Math.exp(-t / 0.07)) * Math.pow(10, -3 * t / T60); } // leaves and undergrowth
  return finish(ch, fs, 9500, 1100, 140);
}

export function hallImpulse(fs, seed = 'hall') {
  const r = rng(seed), n = Math.round(fs * 3.4), ch = [new Float32Array(n), new Float32Array(n)], T60 = 3.1, pre = 0.019;
  for (const x of ch) {
    for (let i = pre * fs | 0; i < n; i++) { const t = i / fs - pre; x[i] = (r() * 2 - 1) * (1 - Math.exp(-t / 0.035)) * Math.pow(10, -3 * t / T60); }
    for (let k = 0; k < 14; k++) x[(pre + 0.006 + 0.075 * r()) * fs | 0] += (r() < 0.5 ? -1 : 1) * r.range(0.8, 2.2);
  }
  return finish(ch, fs, 7200, 1300, 110);
}
