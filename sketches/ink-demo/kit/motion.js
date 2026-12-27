// newgamani kit / motion.js - time control, springs, curves. Every animated value goes through one of these.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));          // frame-rate independent follow
export const ease = {
  out3: (t) => 1 - (1 - t) ** 3, out5: (t) => 1 - (1 - t) ** 5, in2: (t) => t * t, in3: (t) => t ** 3,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t, s = 1.9) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2,
};
export class Spring { // k stiffness, c damping. c < 2*sqrt(k) overshoots, which is what gives weight.
  constructor(x = 0, k = 180, c = 16) { this.x = x; this.v = 0; this.t = x; this.k = k; this.c = c; }
  kick(v) { this.v += v; return this; }
  step(dt) { let n = Math.ceil(dt / 0.008); const h = dt / n; while (n--) { this.v += ((this.t - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; }
}
export class Clock { // hitstop beats slow-mo beats normal. Effects that must survive a freeze use real dt.
  constructor() { this.stop = 0; this.slowT = 0; this.slow = 1; this.scale = 1; }
  hitstop(ms) { this.stop = Math.max(this.stop, ms / 1000); }
  slowmo(scale, ms) { this.slow = scale; this.slowT = ms / 1000; }
  step(dt) {
    if (this.stop > 0) { this.stop -= dt; return 0; }
    this.slowT -= dt; this.scale = damp(this.scale, this.slowT > 0 ? this.slow : 1, this.slowT > 0 ? 40 : 7, dt); return dt * this.scale;
  }
}
export class Shake { // trauma model: shake = trauma^2, so small hits whisper and big hits roar
  constructor() { this.t = 0; this.n = 0; } add(a) { this.t = Math.min(1, this.t + a); }
  step(dt) { this.t = Math.max(0, this.t - dt * 1.9); this.n += dt * 34; const s = this.t * this.t; return [Math.sin(this.n * 1.7) * s, Math.sin(this.n * 2.3 + 1) * s, Math.sin(this.n * 1.1 + 2) * s]; }
}
export class Timeline { // sequence of [atSeconds, fn]
  constructor() { this.q = []; } at(t, fn) { this.q.push({ t, fn }); return this; } clear() { this.q.length = 0; }
  step(dt) { for (const e of this.q) e.t -= dt; const r = this.q.filter((e) => e.t <= 0); this.q = this.q.filter((e) => e.t > 0); r.forEach((e) => e.fn()); }
}
export const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
