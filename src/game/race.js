// One run on a closed route: checkpoints, sections, delta to the best run, ghost recording, wrong-way detection.
const RATE = 0.1; // ghost sample distance in seconds
export function createRace(route, best) {
  const cps = route.checkpoints, L = route.line, n = L.x.length, step = route.lengthM / n; // line samples are evenly spaced on the closed loop
  const cpS = cps.map(c => { let b = 0, bd = 1e9; for (let i = 0; i < n; i++) { const d = (L.x[i] - c.x) ** 2 + (L.z[i] - c.z) ** 2; if (d < bd) { bd = d; b = i; } } return b; });
  const race = {
    route, time: 0, next: 1, running: false, finished: false, sections: [], delta: null, progress: 0, wrongWay: false, idx: cpS[0], splits: [], ghost: [], best,
    start() { this.time = 0; this.next = 1 % cps.length; this.running = true; this.finished = false; this.splits = []; this.ghost = []; this.delta = null; this._ga = 0; this._wrong = 0; },
    /** returns 'checkpoint' | 'finish' | null */
    update(dt, x, z, heading, speed) {
      if (!this.running) return null; this.time += dt; this._ga -= dt; if (this._ga <= 0) { this._ga += RATE; this.ghost.push(+x.toFixed(2), +z.toFixed(2), +heading.toFixed(3)); }
      let bi = this.idx, bd = 1e9; for (let k = -25; k <= 60; k++) { const i = (this.idx + k + n) % n, d = (L.x[i] - x) ** 2 + (L.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } this.idx = bi; this.off = Math.sqrt(bd);
      const total = n; const from = cpS[0]; this.progress = (((bi - from + total) % total) / total); if (this.next === 1 && this.progress > 0.9) this.progress = 0;
      const a = (bi + 1) % n, h = Math.atan2(L.x[a] - L.x[bi], L.z[a] - L.z[bi]), dh = Math.abs(Math.atan2(Math.sin(h - heading), Math.cos(h - heading))); this._wrong = dh > 2 && speed > 3 ? this._wrong + dt : 0; this.wrongWay = this._wrong > 1;
      const c = cps[this.next], dx = x - c.x, dz = z - c.z, along = dx * Math.sin(c.heading) + dz * Math.cos(c.heading), side = Math.abs(dx * Math.cos(c.heading) - dz * Math.sin(c.heading));
      if (along > 0 && along < 14 && side < c.width / 2 + 9) {
        const was = this.next; this.next = (this.next + 1) % cps.length; this.splits.push(this.time); if (best?.splits) { const b = best.splits[this.splits.length - 1]; this.delta = b === undefined ? null : this.time - b; }
        if (was === 0) { this.running = false; this.finished = true; return 'finish'; } return 'checkpoint';
      }
      return null;
    },
    /** past the next gate without having gone through it */
    get missed() { const p = (this.idx - cpS[this.next] + n) % n; return this.running && p > 15 / step && p < n / 2; },
    /** nearest point of the route, or a run-up to the gate that was missed */
    resetPose() { if (this.missed) this.idx = (cpS[this.next] - Math.round(22 / step) + n) % n; const i = this.idx, a = (i + 2) % n; return { x: L.x[i], z: L.z[i], heading: Math.atan2(L.x[a] - L.x[i], L.z[a] - L.z[i]) }; },
  };
  return race;
}
export function ghostPose(ghost, t, out) { // ghost = flat array x, z, heading every RATE seconds
  const f = t / RATE, i = Math.floor(f), m = ghost.length / 3; if (m < 2 || i >= m - 1) return false; const k = f - i, a = i * 3, b = a + 3; let dh = ghost[b + 2] - ghost[a + 2]; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  out.x = ghost[a] + (ghost[b] - ghost[a]) * k; out.z = ghost[a + 1] + (ghost[b + 1] - ghost[a + 1]) * k; out.heading = ghost[a + 2] + dh * k; return true;
}
