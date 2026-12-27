// Footballer rig, derived from the newgamani hero: same joints and spring feel, football kit and poses.
// Faces -z. +x on an arm or leg swings it forward, knees are negative, torso forward lean is negative.
import * as THREE from 'three';
import { Builder, toonMat, inkMat, inked, atlas, G } from '../kit/toon.js';
import { damp, lerp, clamp, Spring } from '../kit/motion.js';
const S = Math.sin, C = Math.cos, PI = Math.PI, INK = '#16123a';

// [hipY, pelvisX, torsoX, torsoY, torsoZ, headX, | aLx,aLz,eL, aRx,aRz,eR, | lLx,kL, lRx,kR, fL,fR, lLz,lRz]
const run = (t, p) => { const a = S(p), b = S(p + PI), k = (x) => -.18 - 1.75 * Math.max(0, C(x + .55)); return [.05 * C(2 * p + .4) - .03, 0, -.22, a * .24, 0, .1, -.2 - a * 1.05, -.34, 1.55, -.2 - b * 1.05, .34, 1.55, .22 + a * 1.02, k(p), .22 + b * 1.02, k(p + PI), a > 0 ? .1 : -.5, b > 0 ? .1 : -.5, -.02, .02]; };
const POSE = {
  idle: (t) => [0, 0, S(t * 2.4) * .025, .12, 0, .03, -.1, -.5, .9 + S(t * 2.4) * .05, .1, .34, .4, .08, -.08, -.06, -.06, 0, 0, -.14, .16],
  run,
  turbo: (t, p) => { const r = run(t, p); r[2] = -.6; r[5] = .45; r[6] = -1.25 + S(t * 40) * .04; r[7] = -.6; r[8] = .12; r[9] = -1.25 - S(t * 40) * .04; r[10] = .6; r[11] = .12; return r; },
  jump: (t, p, u) => [.02, 0, lerp(-.3, .12, u), .15, 0, 0, 2.2 - u * 1.2, -.75, .5, 1.7 - u, .8, .5, lerp(1.5, .5, u), lerp(-1.7, -.4, u), lerp(-.5, .75, u), lerp(-1.1, -.5, u), -.4, -.3, -.05, .08],
  hit: () => [.1, 0, .5, 0, 0, .5, 1.6, -1.2, .4, 1.6, 1.2, .4, 1, -.4, .5, -.9, 0, 0, -.5, .5],
  crash: () => [-.68, 0, .12, 0, 0, -.5, -.9, -.6, .25, -.9, .6, .25, 1.5, -.35, 1.35, -.75, .3, .3, -.35, .38],
  // striking: right leg cocked back, then through the ball
  wind: () => [-.04, 0, .08, -.5, 0, -.1, 1.3, -.9, .4, -.9, .7, .5, .25, -.3, -1.15, -1.5, 0, -.5, -.08, .1],
  kick: () => [.05, 0, .3, .55, 0, -.3, -.8, -.9, .4, 1.2, .8, .4, -.3, -.12, 1.75, -.12, -.3, -.5, -.08, 0],
  // celebrating
  fly: (t) => [0, 0, .12, S(t * 7) * .15, S(t * 7) * .12, .1, .1, -1.75, .1, .1, 1.75, .1, .3 + S(t * 14) * .8, -.7, .3 - S(t * 14) * .8, -.7, 0, 0, -.05, .05],
  knees: (t) => [-.5, 0, .42, 0, 0, .35, .35, -2.3 + S(t * 9) * .1, .25, .35, 2.3 - S(t * 9) * .1, .25, .35, -2.0, .35, -2.0, -.5, -.5, -.3, .3],
  sad: (t) => [-.03, 0, -.4, 0, 0, -.5, 2.3, .25, 2.1, 2.3, -.25, 2.1, .1, -.1, -.05, -.1, 0, 0, -.12, .12],
  // opponents
  guard: (t) => [-.2 + S(t * 9) * .02, 0, -.32, S(t * 4.5) * .1, 0, .3, .5, -1.05, .7, .5, 1.05, .7, .75, -.95, .55, -.9, 0, 0, -.3, .3],
  tackle: () => [-.68, 0, .75, .3, 0, -.5, -1.2, -.6, .2, .9, 1.4, .4, 1.6, -.05, 1.1, -1.5, -.2, -.2, -.1, .3],
  wall: () => [0, 0, -.05, 0, 0, .05, .45, .28, .75, .45, -.28, .75, 0, 0, 0, 0, 0, 0, -.05, .05],
  ready: (t) => [-.2 + S(t * 8) * .035, 0, -.3, 0, 0, .25, .9, -.75, .5, .9, .75, .5, .7, -.95, .7, -.95, 0, 0, -.32, .32],
  dive: () => [.05, 0, .08, 0, 0, .15, 2.95, -.12, .08, 2.95, .12, .08, .35, -.5, -.25, -.9, -.5, -.5, -.1, .1],
};

function face(L) { return atlas.cell('face' + L.skin + L.hair, 512, 320, (g, w, h) => {
  g.fillStyle = L.skin; g.fillRect(0, 0, w, h);
  const eye = (x, k) => { g.save(); g.translate(x, 138); g.scale(k, 1);
    g.beginPath(); g.ellipse(0, 0, 45, 46, 0, 0, 7); g.fillStyle = '#fff'; g.fill(); g.save(); g.clip();
    g.fillStyle = '#7a4a2a'; g.beginPath(); g.ellipse(-9, 4, 30, 40, 0, 0, 7); g.fill(); g.fillStyle = INK; g.beginPath(); g.ellipse(-9, 2, 17, 25, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-9 + 12 * k, -15, 10, 12, 0, 0, 7); g.fill(); g.restore();
    g.strokeStyle = INK; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 15; g.beginPath(); g.moveTo(-50, -14); g.quadraticCurveTo(-18, -54, 34, -44); g.lineTo(58, -30); g.stroke();
    g.strokeStyle = L.hair; g.lineWidth = 23; g.beginPath(); g.moveTo(-46, -60); g.quadraticCurveTo(12, -98, 60, -90); g.stroke(); g.restore(); };
  eye(w / 2 + 84, 1); eye(w / 2 - 84, -1);
  g.strokeStyle = '#00000055'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(w / 2 + 4, 206); g.lineTo(w / 2 - 8, 214); g.stroke();
  g.fillStyle = '#7d2b30'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(w / 2 - 44, 246); g.quadraticCurveTo(w / 2 + 6, 258, w / 2 + 52, 236); g.quadraticCurveTo(w / 2 + 26, 292, w / 2 - 14, 284); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w / 2 - 32, 251); g.quadraticCurveTo(w / 2 + 6, 260, w / 2 + 42, 244); g.lineTo(w / 2 + 34, 258); g.quadraticCurveTo(w / 2, 268, w / 2 - 26, 262); g.fill(); }); }

const HAIR = {
  spikes(b, L) { for (const [x, y, z, rx, rz, l] of [[-.1, .1, .13, -1.25, -.3, .2], [0, .08, .15, -1.2, 0, .24], [.1, .1, .13, -1.25, .3, .2], [-.15, .13, .05, -.6, -.35, .17], [.15, .13, .05, -.6, .35, .17]]) b.geo(new THREE.ConeGeometry(.085, l, 7), L.hair, { x, y, z, rx: rx + PI, rz });
    for (const [x, z, rx, rz] of [[-.09, -.11, -.5, .35], [.03, -.13, -.55, -.05], [.12, -.08, -.4, -.45], [-.12, .02, .1, .45], [0, 0, .15, 0], [.12, .04, .2, -.45], [0, .12, .7, 0]]) b.geo(new THREE.ConeGeometry(.085, .23, 6), L.hair, { x, y: .4, z, rx, rz }); },
  crop() {},
  flat(b, L) { b.box(.3, .14, .32, L.hair, 0, .4, .02, { ch: .04 }); },
  curls(b, L) { for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .06 + .012 * i; b.sph(.085, L.hair, C(a) * r, .39 - i * .008, S(a) * r + .03, { seg: 8, rows: 6 }); } },
};

export class Player {
  // look: shirt, trim, shorts, socks, boots, skin, hair, style, num, gloves; star = headband tails and heavier ink
  constructor(look, { star = false, redInk = false } = {}) {
    const L = (this.look = look); this.star = star; this.mat = toonMat({ hero: star ? 1 : 0 }); this.ink = inkMat({ px: star ? 1.25 : 1.05, color: redInk ? '#7a0f2c' : null });
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    const J = (par, x, y, z, fn) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); if (fn) { const b = new Builder(); fn(b); g.add(inked(b.build(), this.mat, this.ink)); } return g; };
    this.pelvis = J(this.body, 0, .92, 0, (b) => { b.sph(.18, L.shorts, 0, 0, 0, { sx: 1.08, sz: .84 }); });
    this.torso = J(this.pelvis, 0, .06, 0, (b) => {
      b.limb(.222, .172, .3, L.shirt, { y: .36, sz: .78 }); b.cyl(.182, .19, .08, 14, L.shirt, 0, .0, 0, { sz: .84 }); b.cyl(.1, .15, .07, 12, L.trim, 0, .53, 0, { sz: .9 });
      b.label(String(L.num), .27, .27, 0, .31, .205, { bg: L.shirt, fg: L.numInk || L.trim, w: 128, h: 128, rx: -.02, ink: 0 });
      b.geo(new THREE.CircleGeometry(.036, 12), L.trim, { x: -.1, y: .4, z: -.178, ry: PI, ink: 0 });
    });
    this.head = J(this.torso, 0, .56, 0, (b) => {
      b.cyl(.06, .07, .12, 10, L.skin, 0, .01, 0); b.sph(.195, L.skin, 0, .2, -.012, { sx: .95, sy: 1.02, seg: 16, rows: 12 }); for (const k of [-1, 1]) b.sph(.036, L.skin, k * .188, .17, 0, { seg: 8, rows: 6 });
      b.sph(.204, L.hair, 0, .235, .035, { seg: 14 }); HAIR[L.style || 'crop'](b, L);
      if (star) b.cyl(.208, .206, .052, 20, L.band, 0, .275, .006, { rx: .1 });
      b.geo(new THREE.SphereGeometry(.2, 18, 14, PI * 1.13, PI * .74, PI * .34, PI * .42), '#ffffff', { y: .2, z: -.012, sx: .955, sy: 1.025, ink: 0, uv: face(L) });
    });
    const arm = (k) => { const u = J(this.torso, k * .232, .43, 0, (b) => { b.limb(.094, .084, .15, L.shirt, { bulge: 1.12 }); b.cyl(.09, .092, .04, 12, L.trim, 0, -.17, 0); b.limb(.056, .05, .19, L.skin, { y: -.04 }); if (star && k < 0) b.cyl(.098, .096, .06, 12, '#ffc233', 0, -.1, 0); });
      const l = J(u, 0, -.23, 0, (b) => { b.limb(L.gloves ? .06 : .052, .042, .19, L.gloves ? L.shirt : L.skin); const h = L.gloves ? 1.55 : 1; b.box(.082 * h, .12 * h, .1 * h, L.gloves || L.skin, 0, -.26, 0, { ch: .025 }); }); return [u, l]; };
    const leg = (k) => { const u = J(this.pelvis, k * .098, -.02, 0, (b) => { b.limb(.124, .118, .2, L.shorts, { bulge: 1.05 }); b.limb(.08, .066, .37, L.skin, { y: -.03 }); });
      const l = J(u, 0, -.4, 0, (b) => { b.limb(.068, .06, .1, L.skin); b.limb(.08, .058, .24, L.socks, { y: -.11, bulge: 1.14 }); b.cyl(.086, .086, .045, 12, L.trim, 0, -.1, 0); });
      const f = J(l, 0, -.42, 0, (b) => { b.box(.14, .12, .32, L.boots, 0, .005, -.06, { ch: .045 }); b.box(.15, .05, .35, L.sole || '#ffc233', 0, -.06, -.055, { ch: .02 }); }); return [u, l, f]; };
    [this.aL, this.eL] = arm(-1); [this.aR, this.eR] = arm(1); [this.lL, this.kL, this.fL] = leg(-1); [this.lR, this.kR, this.fR] = leg(1);
    this.cur = POSE.idle(0).slice(); this.state = 'idle'; this.t = Math.random() * 9; this.ph = Math.random() * 6; this.stT = 0; this.roll = 0; this.spin = 0;
    this.squash = new Spring(0, 420, 17); this.lean = new Spring(0, 260, 19); this.lastSin = 0; this.onStep = null; if (star) this.#tails(); this.shadow = this.#shadow();
  }
  #shadow() { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uA: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform float uA; void main(){ gl_FragColor=vec4(.04,.2,.16,uA*.6*step(length(v),.45)); }' })); m.rotation.x = -PI / 2; m.position.y = .03; m.renderOrder = 2; this.root.add(m); return m; }
  // two headband ribbons: the soft thing that trails the hero
  #tails() { this.tails = [-1, 1].map((k) => { const n = 8, mk = (ink) => { const g = new THREE.BufferGeometry(), c = new THREE.Color(this.look.band), cA = [], ix = [], hull = [], an = [], uv = [];
      for (let i = 0; i < n; i++) { for (let j = 0; j < 2; j++) { cA.push(c.r, c.g, c.b); hull.push(0, 0, 0); an.push(0, 0, 0, 0); uv.push(...atlas.white); } if (i < n - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
      const f = (a, s) => new THREE.Float32BufferAttribute(a, s); g.setIndex(ix); g.setAttribute('position', f(new Float32Array(n * 6), 3)); g.setAttribute('normal', f(new Float32Array(n * 6).fill(.6), 3)); g.setAttribute('color', f(cA, 3)); g.setAttribute('aHull', f(hull, 3)); g.setAttribute('aAnim', f(an, 4)); g.setAttribute('uv', f(uv, 2));
      const m = new THREE.Mesh(g, ink ? new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 30 }) : toonMat({ hero: 1, side: THREE.DoubleSide })); m.frustumCulled = false; this.head.add(m); return m; };
    return { k, n, f: mk(false), b: mk(true) }; }); this.wind = 0; this.sv = 0; this.lv = 0; }
  #cloth(dt, vx, vy, speed) { this.wind = damp(this.wind, clamp(speed / 10, .2, 1.6), 5, dt); this.sv = damp(this.sv, vx, 7, dt); this.lv = damp(this.lv, vy, 9, dt); const w = this.wind, t = this.t;
    for (const T of this.tails) { const pf = T.f.geometry.attributes.position, pb = T.b.geometry.attributes.position;
      for (let i = 0; i < T.n; i++) { const u = i / (T.n - 1), wave = S(t * (8 + w * 5) - u * 5.2 + T.k) * .07 * u * (.6 + w * .5), x = T.k * (.04 + u * lerp(.12, .42, clamp(w))) - this.sv * u * u * .06, y = .27 + wave + u * (.1 * clamp(w) - .42 * (1 - clamp(w))) - this.lv * u * u * .05, z = .2 + u * .3 * w, hw = .035 + u * .03, wr = S(t * 7 - u * 6) * .5 * u;
        for (let j = 0; j < 2; j++) { const s = j ? 1 : -1, o = i * 2 + j, e = hw + .015; pf.setXYZ(o, x, y + s * hw * C(wr), z + s * hw * S(wr)); pb.setXYZ(o, x + (i === T.n - 1 ? T.k * .016 : 0), y + s * e * C(wr), z + s * e * S(wr)); } }
      pf.needsUpdate = pb.needsUpdate = true; T.f.material.uniforms.uFlash.value = this.mat.uniforms.uFlash.value; } }
  set(state) { if (state !== this.state) { this.state = state; this.stT = 0; } return this; }
  snap(state) { this.set(state); this.cur = POSE[state](this.t, this.ph, 0).slice(); this.roll = 0; return this; }
  // s: speed, vx, vy, y (height), air (jump progress 0..1), roll (target sideways fall, for dives)
  step(dt, { speed = 0, vx = 0, vy = 0, y = 0, air = 0, roll = 0 } = {}) {
    this.t += dt; this.stT += dt; this.ph += dt * clamp(speed / 10, .7, 1.5) * 2.5 * PI * 2; const st = this.state, moving = st === 'run' || st === 'turbo';
    const T = POSE[st](this.t, this.ph, clamp(air)), k = moving ? (this.stT < .12 ? 24 : 60) : st === 'idle' || st === 'sad' ? 9 : st === 'kick' ? 42 : 24, c = this.cur; for (let i = 0; i < T.length; i++) c[i] = damp(c[i], T[i], k, dt);
    this.pelvis.position.y = .92 + c[0]; this.torso.rotation.set(c[2], c[3], c[4]); this.head.rotation.set(c[5] - c[2] * .55, -c[3] * .8, -c[4] * .7); this.pelvis.rotation.set(c[1], -c[3] * .55, 0);
    this.aL.rotation.set(c[6], 0, c[7]); this.eL.rotation.x = c[8]; this.aR.rotation.set(c[9], 0, c[10]); this.eR.rotation.x = c[11]; this.lL.rotation.set(c[12], 0, c[18]); this.kL.rotation.x = c[13]; this.lR.rotation.set(c[14], 0, c[19]); this.kR.rotation.x = c[15]; this.fL.rotation.x = c[16]; this.fR.rotation.x = c[17];
    const q = clamp(this.squash.step(dt), -.3, .3); this.body.scale.set(1 + q * .5, 1 - q, 1 + q * .5); this.lean.t = clamp(-vx * .034, -.38, .38); this.roll = damp(this.roll, roll, 11, dt); const ln = this.lean.step(dt) + this.roll;
    this.body.rotation.set(0, this.spin - (ln - this.roll) * .5, ln); this.body.position.y = y; const h = 1 - clamp(y / 2.4), s = .95 * (.5 + .5 * h); this.shadow.scale.set(s, s * .8, 1); this.shadow.material.uniforms.uA.value = .35 + .65 * h;
    if (this.star) this.#cloth(dt, vx, vy, speed); const sg = Math.sign(S(this.ph + .2)); if (sg !== this.lastSin && moving) this.onStep?.(sg); this.lastSin = sg;
  }
  flash(v) { this.mat.uniforms.uFlash.value = v; }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
