// Six light studies for the choice of weather: always the same forest lane, only the light changes. Drawn as SVG, 200 x 88 units.
import { rng } from '../core/rng.js';

const W = 200, H = 88, HORIZON = 56, f = n => +n.toFixed(1);

// Colours from the opening in the back to the trunks in front. `veil` = haze between the layers, 0..1.
const LIGHT = {
  sun: { sky: ['#e9f3f2', '#a9cbd6'], far: '#8fae6a', mid: '#4d6a2c', near: '#1a2412', ground: ['#8a7146', '#33281a'], lane: ['#efe2b6', '#a28a5c'], veil: 0.12 },
  overcast: { sky: ['#e2e6df', '#aab4a6'], far: '#7b8b76', mid: '#46543f', near: '#1b231a', ground: ['#6d6452', '#322d23'], lane: ['#c4bba6', '#7a705c'], veil: 0.16 },
  golden: { sky: ['#ffe9b4', '#f0ae58'], far: '#b98a42', mid: '#61441f', near: '#20170d', ground: ['#94602c', '#35220f'], lane: ['#ffd48a', '#a8672d'], veil: 0.2 },
  mist: { sky: ['#e3e8e6', '#c9d1ce'], far: '#b6c1bd', mid: '#8b9894', near: '#45504c', ground: ['#aab1ab', '#59615b'], lane: ['#d3d8d2', '#8f978f'], veil: 0.62 },
  rain: { sky: ['#9aa9aa', '#6f7f7f'], far: '#556565', mid: '#304040', near: '#10191a', ground: ['#3d4a48', '#141c1c'], lane: ['#a9babb', '#4b5d5f'], veil: 0.22 },
  moon: { sky: ['#41597a', '#22324a'], far: '#1a293d', mid: '#101b2a', near: '#050a11', ground: ['#1a2838', '#070d14'], lane: ['#5d7593', '#1d2b3d'], veil: 0.1 },
};

// One forest for all pictures.
const r = rng('lichtstudie');
const fir = (x, h, w) => {
  const n = 5, y = i => f(HORIZON - h + h * i / n), half = i => w * i / n;
  let d = `M${f(x)} ${y(0)}`;
  for (let i = 1; i <= n; i++) d += `L${f(x + half(i))} ${y(i)}h${f(-half(i) * 0.45)}`;
  d += `V${HORIZON + 2}H${f(x - half(n) * 0.55)}V${y(n)}`;
  for (let i = n; i >= 1; i--) d += `h${f(-half(i) * 0.45)}L${f(x - half(i - 1) * 0.55)} ${y(i - 1)}`;
  return d + 'Z';
};
const trunk = (x, base, w, lean) => `M${f(x - w * 0.34 + lean)} -2L${f(x - w * 0.5)} ${f(base - w)}Q${f(x - w * 0.55)} ${f(base)} ${f(x - w * 1.1)} ${f(base + 1)}H${f(x + w * 1.1)}Q${f(x + w * 0.55)} ${f(base)} ${f(x + w * 0.5)} ${f(base - w)}L${f(x + w * 0.34 + lean)} -2Z`;
// Leaves hanging into the picture from above: round tufts, deep at the sides, open above the lane.
const canopy = (deep, gap, size) => {
  let d = 'M-4 -4H206V6', y = 6;
  for (let x = 206; x > -4;) {
    const s = r.range(0.6, 1.25) * size, open = Math.min(1, Math.abs(x - 110) / gap), to = 1 + deep * open * open * r.range(0.55, 1.1);
    d += `Q${f(x - s * 0.1)} ${f(Math.max(y, to) + s * 0.75)} ${f(x - s * 0.6)} ${f((y + to) / 2 + s * 0.35)}T${f(x - s)} ${f(to)}`;
    x -= s; y = to;
  }
  return d + 'V-4Z';
};
// Undergrowth that hides the straight horizon, lower next to the lane.
const scrub = (from, to, high, size) => {
  let d = `M${from} ${HORIZON + 4}`;
  for (let x = from; x < to;) { const s = r.range(0.7, 1.3) * size, h = high * Math.min(1, 0.25 + Math.abs(x - 110) / 50) * r.range(0.6, 1.1); d += `Q${f(x + s * 0.1)} ${f(HORIZON - h)} ${f(x + s * 0.55)} ${f(HORIZON - h * 0.9)}T${f(x + s)} ${f(HORIZON + 1)}`; x += s; }
  return d + `V${HORIZON + 4}Z`;
};

const FAR = Array.from({ length: 24 }, (_, i) => { const x = i * 8.8 - 2 + r.range(-2, 2), open = Math.min(1, Math.abs(x - 110) / 42); return fir(x, 10 + 34 * open * r.range(0.7, 1.1), r.range(4, 7)); }).join('');
const MID = [[36, 61, 3.2, 1], [52, 60, 2.4, -1], [73, 59, 2, 0.6], [138, 60, 2.6, -0.8], [152, 62, 3.4, 1], [127, 58.5, 1.6, 0.4]].map(a => trunk(...a)).join('');
const NEAR = [[13, 80, 8, 2], [178, 84, 9.5, -2.5], [196, 70, 5, 0]].map(a => trunk(...a)).join('');
const SCRUB = scrub(-4, 106, 7, 9) + scrub(113, 206, 7, 9), LEAVES_MID = canopy(22, 66, 6), LEAVES = canopy(16, 84, 8);
// The lane winds towards the opening and gets narrow quickly.
const LANE = `M109 ${HORIZON + 1}C104 60 103 61.5 108 64.5 113 68 97 74 60 ${H + 2}H141C137 78 130 72 121 66.5 113 62 109 60.5 111.5 ${HORIZON + 1}Z`;
const LANTERN = 'M158 74.5V67H156.4V65.6H168.6V67H167V74.5ZM155 65.2 162.5 59.8 170 65.2ZM155.6 60ZM160.6 74.5H164.4V81H160.6ZM157.4 81H167.6V83H157.4Z';

// What only one kind of light has.
const EXTRA = {
  overcast: () => '',
  sun: id => `<defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fffbe0" stop-opacity=".72"/><stop offset="1" stop-color="#fff3c0" stop-opacity="0"/></linearGradient></defs>` +
    [[70, 7, 34], [84, 4, 38], [98, 9, 42], [118, 5, 46], [132, 8, 50]].map(([x, w, s]) => `<path fill="url(#${id}b)" d="M${x} -2H${x + w}L${x + w * 1.8 + s} 84H${x + s}Z"/>`).join(''),
  golden: id => `<defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffe2a0" stop-opacity=".78"/><stop offset="1" stop-color="#ffc766" stop-opacity="0"/></linearGradient></defs>` +
    [[116, 9, -46], [130, 6, -52], [98, 5, -40], [146, 8, -58]].map(([x, w, s]) => `<path fill="url(#${id}b)" d="M${x} -2H${x + w}L${x + w * 1.9 + s} 84H${x + s}Z"/>`).join(''),
  mist: id => `<defs><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e6ebe9" stop-opacity="0"/><stop offset=".5" stop-color="#e6ebe9" stop-opacity=".8"/><stop offset="1" stop-color="#e6ebe9" stop-opacity="0"/></linearGradient></defs><rect y="36" width="${W}" height="44" fill="url(#${id}b)"/>`,
  rain: () => { const q = rng('regen'); let d = ''; for (let i = 0; i < 46; i++) { const x = q.range(-4, 206), y = q.range(-6, 78), l = q.range(6, 13); d += `M${f(x)} ${f(y)}l${f(-l * 0.2)} ${f(l)}`; } let p = ''; for (let i = 0; i < 7; i++) p += `M${f(q.range(76, 116))} ${f(q.range(74, 86))}h${f(q.range(5, 14))}`; return `<path stroke="#dfeaea" stroke-width=".7" stroke-opacity=".6" d="${d}"/><path stroke="#dfeaea" stroke-width=".9" stroke-opacity=".7" d="${p}"/>`; },
  moon: () => '<circle cx="117" cy="22" r="6.5" fill="#edeee0"/>',
};

/** Picture of one condition as SVG text. */
export function sky(id) {
  const c = LIGHT[id] || LIGHT.overcast, u = 'sky-' + id, two = (n, [a, b], y0, y1) => `<linearGradient id="${u}${n}" gradientUnits="userSpaceOnUse" x1="0" y1="${y0}" x2="0" y2="${y1}"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const night = id === 'moon', veil = `<path fill="${c.sky[1]}" fill-opacity="${c.veil}" d="M0 0H${W}V${H}H0Z"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false"><defs>${two('s', c.sky, 0, HORIZON)}${two('g', c.ground, HORIZON, H)}${two('l', c.lane, HORIZON, H)}</defs>` +
    `<path fill="url(#${u}s)" d="M0 0H${W}V${HORIZON + 2}H0Z"/>${night ? EXTRA.moon() : ''}<path fill="${c.far}" d="${FAR}"/>${veil}` +
    `<path fill="url(#${u}g)" d="M0 ${HORIZON}H${W}V${H}H0Z"/><path fill="url(#${u}l)" d="${LANE}"/><path fill="${c.mid}" d="${SCRUB}"/><path fill="${c.mid}" d="${MID}"/><path fill="${c.mid}" d="${LEAVES_MID}"/>${night ? '' : EXTRA[id]?.(u) || ''}` +
    `<path fill="${c.near}" d="${NEAR}${LANTERN}"/><path fill="${c.near}" d="${LEAVES}"/>${night ? '<path fill="#ffb65c" d="M159.6 68.2H165.4V73H159.6Z"/><path fill="#ffb65c" fill-opacity=".26" d="M144 83.2C152 81 173 81 181 83.2 174 85.2 151 85.2 144 83.2Z"/>' : ''}</svg>`;
}
