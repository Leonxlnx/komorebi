// Scripted drives shared by the offline renderer (tools/audio-render.mjs) and the test page (dev/audio.html).
const ramp = (t, pts) => { for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [t0, a] = pts[i - 1], [t1, b] = pts[i]; return a + (b - a) * (t - t0) / (t1 - t0); } return pts[pts.length - 1][1]; };
const pickAt = (t, list) => { let v = list[0][1]; for (const [at, x] of list) if (t >= at) v = x; return v; };
const wheels = (surface, slipping = 0, load = 3800) => [0, 1, 2, 3].map(() => ({ slipping, slideSpeed: slipping * 9, surface, load, contact: true }));
const base = { rpm: 950, throttle: 0, gear: 1, speed: 0, wheels: wheels('dirt'), impact: 0, cameraMode: 'chase', forest: 0.8, rain: 0, wind: 0.35, condition: 'overcast', paused: false };
const GEAR = [0, 3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69], rpmAt = (v, g) => v / 0.36 * GEAR[g] * 4.44 * 9.549;

// A lap in the forest: standing start, up through the gears, lift, drift on litter, bump, bridge, gravel, stop.
export function lap(t, extra = {}) {
  const speed = ramp(t, [[0, 0], [3, 0], [5.4, 17], [8.0, 29], [11.5, 41], [12.2, 41], [14.6, 20], [16.5, 17], [18.5, 21], [21, 31], [23, 34], [26, 14], [28.5, 0], [32, 0]]);
  const gear = pickAt(t, [[0, 1], [5.35, 2], [7.9, 3], [11.2, 4], [13.0, 3], [14.0, 2], [19.8, 3], [24.4, 2], [26.2, 1]]);
  const throttle = pickAt(t, [[0, 0], [1.6, 0.5], [1.8, 0], [3, 1], [12, 0], [14.6, 0.75], [17.0, 0.55], [18.5, 1], [23, 0]]), slip = ramp(t, [[0, 0], [3, 0], [3.1, 0.8], [4.4, 0.2], [5, 0], [14.2, 0], [14.8, 0.9], [16.8, 0.8], [17.4, 0], [24, 0], [24.5, 0.4], [25.5, 0]]);
  const surface = pickAt(t, [[0, 'dirt'], [14.2, 'litter'], [17.6, 'dirt'], [19.2, 'wood'], [20.2, 'gravel'], [24, 'dirt']]), idle = 950 + (t > 1.6 && t < 2.6 ? 3600 * Math.exp(-Math.pow((t - 1.95) / 0.22, 2)) : 0), bump = Math.abs(t - 9.5) < 0.02 || Math.abs(t - 21.6) < 0.02;
  return { ...base, speed, gear, throttle, rpm: Math.max(idle, Math.min(8550, rpmAt(speed, gear) * (1 + 0.25 * slip))), wheels: wheels(surface, slip, bump ? 9500 : 3800), impact: Math.abs(t - 27.9) < 0.01 ? 3 : 0, ...extra };
}

export const SCENARIOS = {
  steps: { seconds: 18, state: t => { const k = Math.min(5, t / 3 | 0); return { ...base, rpm: [950, 2000, 3500, 5000, 6800, 8400][k], throttle: k ? 1 : 0, gear: 3, speed: k ? 20 : 0 }; } },
  sweep: { seconds: 12, state: t => ({ ...base, gear: 3, speed: 20, rpm: ramp(t, [[0, 1000], [1, 1000], [8, 8450], [9, 8450], [11.5, 1800], [12, 1500]]), throttle: t < 1 ? 0 : t < 9 ? 1 : 0 }) },
  lap: { seconds: 32, state: t => lap(t) },
  cockpit: { seconds: 32, state: t => lap(t, { cameraMode: 'cockpit' }) },
  tyres: { seconds: 32, state: t => { const k = Math.min(7, t / 4 | 0), u = t % 4; return { ...base, rpm: 2500, speed: 20, wheels: wheels(['dirt', 'gravel', 'litter', 'grass', 'wood', 'asphalt', 'mud', 'water'][k], u > 2.6 ? 0.9 : 0) }; } },
  wind: { seconds: 12, state: t => ({ ...base, speed: ramp(t, [[0, 0], [6, 50], [12, 50]]), wheels: wheels('dirt').map(w => ({ ...w, contact: false })), cameraMode: t > 9 ? 'cockpit' : 'chase' }) },
  forest: { seconds: 24, state: () => base },
  golden: { seconds: 18, state: () => ({ ...base, condition: 'golden', wind: 0.25 }) },
  night: { seconds: 18, state: () => ({ ...base, condition: 'moon', wind: 0.15 }) },
  rain: { seconds: 10, state: () => ({ ...base, condition: 'rain', rain: 1, wind: 0.9 }) },
  hits: { seconds: 8, state: t => ({ ...base, speed: 12, impact: pickAt(t, [[0, 0], [1, 2], [1.02, 0], [3, 6], [3.02, 0], [5, 14], [5.02, 0]]), wheels: wheels('dirt', 0, Math.abs(t - 6.8) < 0.02 ? 12000 : 3800) }) },
  menu: { seconds: 60, state: () => ({ ...base, rpm: 0, paused: true }), events: [[0.1, { type: 'play', mood: 'menu' }]] },
  roam: { seconds: 40, state: () => ({ ...base, rpm: 0 }), events: [[0.1, { type: 'play', mood: 'roam' }]] },
  shots: { seconds: 34, state: () => ({ ...base, rpm: 0, paused: true }), events: ['uiMove', 'uiMove', 'uiSelect', 'uiBack', 'countdown', 'countdown', 'go', 'checkpoint', 'finish', 'medal', 'lantern', 'shutter', 'shift', 'gravelHit', 'impact'].map((name, i) => [0.5 + i * 2.2, { type: 'shot', name }]) },
  drive: { seconds: 32, state: t => lap(t), events: [[0.1, { type: 'play', mood: 'roam' }], [0.4, { type: 'shot', name: 'countdown' }], [1.4, { type: 'shot', name: 'countdown' }], [3.0, { type: 'shot', name: 'go' }], [12.4, { type: 'shot', name: 'checkpoint' }], [28.6, { type: 'shot', name: 'finish' }]] },
};

/** Timeline of [seconds, message] for a scenario, one state per frame at 60 Hz. */
export function timeline(name) {
  const sc = SCENARIOS[name], out = (sc.events || []).slice(); for (let i = 0; i < sc.seconds * 60; i++) out.push([i / 60, { type: 'state', s: sc.state(i / 60) }]); return out.sort((a, b) => a[0] - b[0]);
}
