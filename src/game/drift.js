// Drift scoring: angle times speed, chained while the car keeps sliding or starts again within the hold time.
export function createDrift() {
  const HOLD = 3, s = { score: 0, chain: 0, multiplier: 1, hold: 0, angle: 0, best: 0, longest: 0, maxAngle: 0, active: false }; let len = 0, grace = 0;
  return {
    state: s,
    reset() { Object.assign(s, { score: 0, chain: 0, multiplier: 1, hold: 0, angle: 0, best: 0, longest: 0, maxAngle: 0, active: false }); len = 0; grace = 0; },
    update(dt, st) {
      const v = Math.abs(st.speed), a = Math.abs(st.driftAngle || 0) * 57.2958; s.angle = a;
      const sliding = v > 8 && a > 11 && a < 100 && !st.airborne;
      if (sliding) { grace = 0.25; s.active = true; } else { grace -= dt; if (grace <= 0) s.active = false; }
      if (s.active) { const gain = dt * v * (0.6 + Math.min(a, 60) / 18) * 3.2; s.chain += gain; len += v * dt; s.multiplier = Math.min(5, 1 + Math.floor(len / 60) * 0.5); s.hold = 1; s.longest = Math.max(s.longest, len); s.maxAngle = Math.max(s.maxAngle, a); }
      else if (s.chain > 0) { s.hold -= dt / HOLD; if (s.hold <= 0) this.bank(); }
      if (st.impact > 3.5 && st.impactKind === 'solid' && s.chain > 0) { s.chain = 0; len = 0; s.multiplier = 1; s.hold = 0; return 'lost'; }
      return null;
    },
    bank() { const p = Math.round(s.chain * s.multiplier); s.score += p; s.best = Math.max(s.best, p); s.chain = 0; s.multiplier = 1; s.hold = 0; len = 0; return p; },
  };
}
