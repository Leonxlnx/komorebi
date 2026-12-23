// Pictures of the vehicle physics.
//   dev/physics.html           plots of the most important manoeuvres (shots: lane, slides, traces)
//   dev/physics.html?drive=1   top view sandbox: arrow keys or WASD, space = handbrake, R = recover
import * as P from './physics.scenarios.js';

const canvas = document.getElementById('c'), g = canvas.getContext('2d'), { KMH, DEG } = P;
const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; }; size();
const INK = '#d8dcd6', DIM = '#6d756f', ROAD = '#2b2a26', EDGE = '#4b4840';
const heat = d => { const k = Math.min(1, Math.abs(d) * DEG / 40); return `hsl(${150 - 135 * k} 70% ${52 + 8 * k}%)`; }; // green = grip, orange = 40 degrees of drift

function carShape(x, z, heading, steer, colour, px) {
  g.save(); g.translate(x, z); g.rotate(-heading);
  g.fillStyle = colour; g.beginPath(); g.roundRect(-0.99, -2.3, 1.98, 4.66, 0.55); g.fill();
  g.fillStyle = '#0008'; g.fillRect(-0.7, -0.5, 1.4, 0.9);
  g.fillStyle = '#111'; for (const s of [-1, 1]) { g.save(); g.translate(0.84 * s, 1.36); g.rotate(-steer); g.fillRect(-0.14, -0.35, 0.28, 0.7); g.restore(); g.fillRect(0.83 * s - 0.16, -1.72, 0.32, 0.72); }
  g.lineWidth = px; g.restore();
}

// World metres into a panel: x points left in car space at heading 0, so the view is mirrored to look from above with z up.
function view(panel, box, draw) {
  const [px, py, pw, ph] = panel, [x0, z0, x1, z1] = box, s = Math.min(pw / (x1 - x0), ph / (z1 - z0));
  g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip();
  g.translate(px + pw / 2, py + ph / 2); g.scale(-s, -s); g.translate(-(x0 + x1) / 2, -(z0 + z1) / 2);
  draw(1 / s); g.restore();
}
const label = (text, x, y, colour = INK, font = '500 17px system-ui') => { g.fillStyle = colour; g.font = font; g.fillText(text, x, y); };
const bounds = (trace, pad) => [Math.min(...trace.map(q => q.x)) - pad, Math.min(...trace.map(q => q.z)) - pad, Math.max(...trace.map(q => q.x)) + pad, Math.max(...trace.map(q => q.z)) + pad];

function cars(trace, every, px) {
  g.strokeStyle = '#ffffff30'; g.lineWidth = px; g.beginPath(); trace.forEach((q, i) => (i ? g.lineTo(q.x, q.z) : g.moveTo(q.x, q.z))); g.stroke();
  for (let i = 0; i < trace.length; i += every) { const q = trace[i]; carShape(q.x, q.z, q.heading, q.steer, heat(q.drift), px); }
}

function lines(panel, trace, series) {
  const [x, y, w, h] = panel, end = trace.at(-1).t;
  g.strokeStyle = '#ffffff18'; g.lineWidth = 1;
  for (let t = 0; t <= end; t++) { g.beginPath(); g.moveTo(x + w * t / end, y); g.lineTo(x + w * t / end, y + h); g.stroke(); }
  series.forEach(([name, f, low, high, colour, unit], k) => {
    const row = h / series.length, top = y + k * row, at = v => top + row - 6 - (v - low) / (high - low) * (row - 12);
    g.strokeStyle = '#ffffff18'; g.beginPath(); g.moveTo(x, at(0)); g.lineTo(x + w, at(0)); g.stroke();
    g.strokeStyle = colour; g.lineWidth = 2; g.beginPath(); trace.forEach((q, i) => { const X = x + w * q.t / end, Y = at(Math.max(low, Math.min(high, f(q)))); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke();
    label(`${name}, ${low} to ${high} ${unit}`, x + 8, top + 18, colour, '500 13px system-ui');
  });
}

const dirt = P.makeWorld({ surface: 'dirt' });
const SHOTS = {
  lane() {
    const lane = P.FOREST_LANE, d = P.keyboardDriver(lane, { grip: 0.6, delay: 0.16 });
    const { trace } = P.run({ world: P.makeWorld({ height: P.laneHeight }), heading: lane[0].dir, seconds: 120, drive: d.drive });
    view([0, 0, canvas.width, canvas.height], bounds(trace, 12), px => {
      for (const [w, c] of [[6.4, EDGE], [5.8, ROAD]]) { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); lane.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z))); g.stroke(); }
      cars(trace, 24, px);
    });
    label(`Keyboard driver with 160 ms reaction on a 5.8 m lane, ${lane.length} m in ${trace.at(-1).t.toFixed(1)} s, one car every 0.4 s`, 24, 34);
    label(`mean distance to centre ${(d.result.sum / d.result.n).toFixed(2)} m, largest ${d.result.worst.toFixed(2)} m, colour = drift angle (green 0, orange 40 degrees)`, 24, 58, DIM);
  },
  slides() {
    const W = canvas.width / 2, H = canvas.height / 2;
    const show = (i, title, note, options, every) => {
      const { trace } = P.run({ world: dirt, ...options }), x = (i % 2) * W, y = Math.floor(i / 2) * H;
      view([x + 10, y + 60, W - 20, H - 70], bounds(trace, 5), px => cars(trace, every, px));
      label(title, x + 20, y + 32); label(note(trace), x + 20, y + 54, DIM, '500 14px system-ui');
    };
    const most = t => `largest angle ${(Math.max(...t.map(q => Math.abs(q.drift))) * DEG).toFixed(0)} degrees, end speed ${(t.at(-1).v * KMH).toFixed(0)} km/h`;
    show(0, 'Left and full throttle held from 80 km/h, released after 4 s', most, { speed: 80 / KMH, seconds: 6, drive: (t, i) => { i.throttle = 1; i.steer = t > 0.3 && t < 4 ? 1 : 0; } }, 18);
    show(1, 'Handbrake turn from 65 km/h, throttle after 2 s', most, { speed: 65 / KMH, seconds: 5, drive: (t, i) => { i.steer = t < 1.9 ? 1 : 0; i.handbrake = t > 0.25 && t < 1.9 ? 1 : 0; i.throttle = t > 2 ? 1 : 0; } }, 12);
    show(2, 'Slalom with keys at 80 km/h', most, { heading: -Math.PI / 2, speed: 80 / KMH, seconds: 6, drive: (t, i, s) => { i.throttle = s.speed < 80 / KMH ? 1 : 0; i.steer = t < 0.43 ? 1 : Math.sign(Math.sin((t + 0.43) * 2 * Math.PI / 1.7)); } }, 15);
    show(3, 'Drift linked left, right, left on the throttle', most, { speed: 75 / KMH, seconds: 9, drive: (t, i) => { i.throttle = 1; i.steer = t < 0.3 ? 0 : t < 2.6 ? 1 : t < 5.6 ? -1 : 1; } }, 15);
  },
  traces() {
    const { trace } = P.run({ world: dirt, speed: 75 / KMH, seconds: 11, drive: (t, i) => { i.throttle = 1; i.steer = t < 0.3 ? 0 : t < 2.6 ? 1 : t < 5.6 ? -1 : t < 8 ? 1 : 0; } });
    label('Linked drift on the throttle: left, right, left, release', 24, 34);
    lines([24, 60, canvas.width - 48, canvas.height - 84], trace, [
      ['speed', q => q.v * KMH, 0, 140, '#e8e4d8', 'km/h'], ['key', q => q.input, -1.2, 1.2, '#8f9a93', ''], ['front wheel angle', q => q.steer * DEG, -40, 40, '#7fc4ff', 'deg'],
      ['drift angle', q => q.drift * DEG, -50, 50, '#ff9b54', 'deg'], ['turn rate', q => q.yaw * DEG, -90, 90, '#c6a5ff', 'deg/s'], ['side force', q => q.lat, -1, 1, '#83d6a0', 'g'],
      ['roll', q => q.roll * DEG, -5, 5, '#f2d16b', 'deg'], ['engine speed', q => q.rpm, 0, 9000, '#ff7a7a', 'rpm'],
    ]);
  },
};

const wait = () => new Promise(r => requestAnimationFrame(r));
const show = async name => { size(); g.fillStyle = '#14171a'; g.fillRect(0, 0, canvas.width, canvas.height); SHOTS[name](); await wait(); };

function sandbox() {
  const random = P.rng(5), trees = []; for (let k = 0; k < 700; k++) { const x = random.range(-200, 200), z = random.range(-200, 200); if (Math.abs(x) > 6 && Math.abs(z) > 6) trees.push({ x, z, r: random.range(0.12, 0.4) }); }
  const vehicle = P.createVehicle({ spec: P.CAR, world: P.makeWorld({ obstacles: trees, surface: (x, z) => (Math.abs(x) < 4 || Math.abs(z) < 4 ? 'dirt' : 'litter') }) }), input = P.pedals(), held = new Set(), trail = [];
  addEventListener('keydown', e => { held.add(e.code); if (e.code === 'KeyR') vehicle.recover(); }); addEventListener('keyup', e => held.delete(e.code)); addEventListener('resize', size);
  const on = (...k) => (k.some(c => held.has(c)) ? 1 : 0); let last = performance.now();
  const frame = now => {
    Object.assign(input, { throttle: on('KeyW', 'ArrowUp'), brake: on('KeyS', 'ArrowDown'), steer: on('KeyA', 'ArrowLeft') - on('KeyD', 'ArrowRight'), handbrake: on('Space'), gearUp: !!on('KeyE'), gearDown: !!on('KeyQ') });
    const s = vehicle.step(Math.min(0.1, (now - last) / 1000), input); last = now;
    for (const i of [2, 3]) if (s.wheels[i].slipping > 0.1) trail.push([s.wheels[i].contactPoint[0], s.wheels[i].contactPoint[2]]); while (trail.length > 1500) trail.shift();
    g.fillStyle = '#3a2f24'; g.fillRect(0, 0, canvas.width, canvas.height);
    const r = 34, a = canvas.width / canvas.height, [x, , z] = s.pos;
    view([0, 0, canvas.width, canvas.height], [x - r * a, z - r, x + r * a, z + r], px => {
      g.fillStyle = '#5a4c3d'; g.fillRect(-4, z - 80, 8, 160); g.fillRect(x - 80, -4, 160, 8);
      g.fillStyle = '#221a13'; for (const p of trail) g.fillRect(p[0] - 0.12, p[1] - 0.12, 0.24, 0.24);
      g.fillStyle = '#6f8f4a'; for (const o of trees) if (Math.abs(o.x - x) < 80 && Math.abs(o.z - z) < 50) { g.beginPath(); g.arc(o.x, o.z, o.r, 0, 7); g.fill(); }
      carShape(x, z, P.headingOf(s), s.steer, heat(s.driftAngle), px);
    });
    label(`${Math.abs(s.speed * KMH).toFixed(0)} km/h   Gang ${s.gear < 0 ? 'R' : s.gear}   ${s.rpm.toFixed(0)} U/min   Driftwinkel ${(s.driftAngle * DEG).toFixed(0)} Grad${vehicle.isStuck ? '   R: zuruecksetzen' : ''}`, 24, 36);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

if (new URLSearchParams(location.search).has('drive')) sandbox(); else { window.__shot = show; await show('slides'); }
window.__ready = true;
