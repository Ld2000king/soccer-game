// The ground: pitch, goal with a live net, stands with a hopping crowd, ball, star pickups, sky.
// Goal line is z = 0 and the attack runs toward -z. Metres, real box and goal sizes.
import * as THREE from 'three';
import { Builder } from '../kit/toon.js';
export const LANE = 2.5, GW = 7.32, GH = 2.44, HALF = 27, LEN = 105;
const PI = Math.PI, S = Math.sin, C = Math.cos;

export function makePitch() {
  const b = new Builder(), o = { ch: 0, ink: 0 }, line = (w, d, x, z) => b.box(w, .012, d, '#f7fff4', x, .012, z, o);
  b.box(150, .2, 190, '#3da04a', 0, -.115, 50, o);
  for (let i = 0; i < 20; i++) b.box(HALF * 2, .02, 5.25, i % 2 ? '#5cc653' : '#4db64b', 0, -.008, 2.625 + i * 5.25, o);
  const L = .16; line(HALF * 2, L, 0, 0); line(HALF * 2, L, 0, LEN); line(L, LEN, -HALF, LEN / 2); line(L, LEN, HALF, LEN / 2); line(HALF * 2, L, 0, LEN / 2);
  for (const [w, d] of [[40.3, 16.5], [18.3, 5.5]]) { line(w, L, 0, d); line(L, d, -w / 2, d / 2); line(L, d, w / 2, d / 2); }
  const arc = (r, z, a0, a1) => { const g = new THREE.RingGeometry(r - .08, r + .08, 48, 1, a0, a1 - a0); b.geo(g, '#f7fff4', { y: .02, z, rx: -PI / 2, ink: 0 }); };
  arc(9.15, LEN / 2, 0, PI * 2); arc(9.15, 11, PI + .645, PI * 2 - .645);
  for (const z of [11, LEN / 2]) b.geo(new THREE.CircleGeometry(.2, 16), '#f7fff4', { y: .021, z, rx: -PI / 2, ink: 0 });
  // tufts give the ground readable speed
  for (let i = 0; i < 260; i++) { const x = (Math.random() - .5) * 24, z = 2 + Math.random() * 100; b.geo(new THREE.ConeGeometry(.05, .16, 3), i % 3 ? '#39993f' : '#8fe07a', { x, y: .05, z, ry: i, rz: .3, ink: 0 }); }
  for (const k of [-1, 1]) { b.cyl(.035, .035, 1.6, 6, '#ffffff', k * HALF, .8, 0); b.geo(new THREE.ConeGeometry(.2, .5, 3), '#ffc233', { x: k * HALF - .24, y: 1.42, z: 0, rz: PI / 2, sz: .15, anim: [0, 0, .25] }); }
  return b.build();
}

export function makeGoalFrame() {
  const b = new Builder(), r = .075, D = 2.1, o = { gloss: .6 };
  for (const k of [-1, 1]) { b.cyl(r, r, GH, 12, '#ffffff', k * GW / 2, GH / 2, 0, o); b.cyl(.04, .04, D, 8, '#dfe4f7', k * GW / 2, .05, -D / 2, { rx: PI / 2 }); b.cyl(.04, .04, 2.75, 8, '#dfe4f7', k * GW / 2, GH / 2, -D * .72, { rx: .38 }); }
  b.cyl(r, r, GW + .15, 12, '#ffffff', 0, GH, 0, { rz: PI / 2, ...o }); b.cyl(.04, .04, GW, 8, '#dfe4f7', 0, .05, -D, { rz: PI / 2 });
  return b.build();
}
// Net: grid of points, drawn as lines, pushed out by a decaying ripple where the ball lands.
export class Net {
  constructor() {
    const pts = [], add = (P, nu, nv) => { const g = []; for (let i = 0; i <= nu; i++) { g.push([]); for (let j = 0; j <= nv; j++) g[i].push(P(i / nu, j / nv)); } for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { if (i < nu && j < nv) { pts.push(...g[i][j], ...g[i + 1][j + 1], ...g[i + 1][j], ...g[i][j + 1]); } } };
    const w = GW / 2; add((u, v) => [-w + u * GW, v * GH, -2.1 + v * .95], 26, 10); add((u, v) => [-w + u * GW, GH, -1.15 * v], 26, 5); for (const k of [-1, 1]) add((u, v) => [k * w, v * GH, -u * (2.1 - v * .95)], 7, 10);
    this.base = new Float32Array(pts); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3)); this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .72 })); this.mesh.frustumCulled = false; this.t = 9; this.p = [0, 1];
  }
  hit(x, y) { this.t = 0; this.p = [x, y]; }
  step(dt) { if (this.t > 1.6) return; this.t += dt; const a = this.mesh.geometry.attributes.position, B = this.base, amp = 1.15 * Math.exp(-this.t * 3.2) * C(this.t * 13); for (let i = 0; i < a.count; i++) { const d = Math.hypot(B[i * 3] - this.p[0], B[i * 3 + 1] - this.p[1]), e = amp * Math.exp(-d * d * .55); a.setXYZ(i, B[i * 3], B[i * 3 + 1] + Math.abs(e) * .12, B[i * 3 + 2] - e); } a.needsUpdate = true; }
}

// One 12 m block of stand. Crowd colours are slots, so a club change only repaints vertices.
const SKIN = ['#fbd0a8', '#e3a97f', '#c0864f', '#8a5530'], CLOTH = ['A', 'A', 'A', 'B', 'W', 'A'];
const BANNERS = [['אמא, אני בטלוויזיה', '#ffffff'], ['השופט צריך משקפיים', '#ffc233'], ['מספר 9 שלנו', '#ffffff']];
export function makeStand(v, r) {
  const b = new Builder(), slots = [], put = (slot, fn) => { const a = b.C.length / 3; fn(); slots.push([slot, a, b.C.length / 3]); };
  put('B', () => b.box(12, 1.1, .3, '#ffffff', 0, .55, 0, { ch: 0 }));
  const ad = [['STAR STRIKER', '#16123a', '#ffc233'], ['פלאפל הקורה', '#ff5a3c', '#ffffff'], ['ביטוח קרסוליים', '#2f62f0', '#ffffff']][v % 3]; b.label(ad[0], 7.2, .82, 0, .55, .17, { bg: ad[1], fg: ad[2] });
  for (let i = 0; i < 9; i++) { const y = .9 + i * .85, z = -1.4 - i * 1.25; b.box(12, .85, 1.25, i % 2 ? '#8d93c9' : '#a3a9da', 0, y - .1, z, { ch: 0, ink: 0 });
    for (let j = 0; j < 11; j++) { if (r() < .1) continue; const x = -5.5 + j * 1.1 + (r() - .5) * .3, h = y + .3, an = [r(), .1 + r() * .3, 0], sl = CLOTH[Math.floor(r() * 6)], sk = SKIN[Math.floor(r() * 4)], up = r() < .4;
      put(sl, () => b.box(.62, .8, .4, '#ffffff', x, h + .4, z, { ch: 0, anim: an })); b.box(.42, .42, .4, sk, x, h + 1.02, z, { ch: 0, anim: an }); b.box(.46, .16, .44, ['#2b1b18', '#6b3a1e', '#16123a', '#d9a441'][Math.floor(r() * 4)], x, h + 1.26, z, { ch: 0, ink: 0, anim: an });
      if (up) for (const k of [-1, 1]) b.box(.15, .6, .15, sk, x + k * .36, h + 1, z, { ch: 0, rz: -k * .3, anim: an }); } }
  const t = BANNERS[v % 3]; b.box(5.8, 1.1, .06, '#16123a', (v - 1) * 1.6, 5.35, -4.72, { ch: 0, rz: .03 }); b.label(t[0], 5.6, .92, (v - 1) * 1.6, 5.35, -4.67, { bg: t[1], fg: '#16123a', rz: .03 });
  put('A', () => b.box(12, 1.5, .5, '#ffffff', 0, 9.4, -12.4, { ch: 0 })); b.box(12, 9, .6, '#5b62a8', 0, 12, -13.4, { ch: 0, ink: 0 }); b.box(12.05, .6, 11, '#ffffff', 0, 16, -8.6, { ch: 0, rx: .1 }); for (const k of [-1, 1]) b.cyl(.14, .14, 15, 8, '#ffffff', k * 5.9, 8, -12);
  const g = b.build(); g.userData.slots = slots; return g;
}
const c = new THREE.Color();
export function paintStand(g, A, B) { const a = g.attributes.color, map = { A, B, W: '#ffffff' }; for (const [s, i0, i1] of g.userData.slots) { c.set(map[s]); for (let i = i0; i < i1; i++) a.setXYZ(i, c.r, c.g, c.b); } a.needsUpdate = true; }
export const lightGeo = () => { const b = new Builder(); b.cyl(.35, .5, 26, 8, '#ffffff', 0, 13, 0); b.box(7, 4, .7, '#5b62a8', 0, 27, 0); for (let i = 0; i < 8; i++) b.cyl(.62, .62, .3, 12, '#fff6c8', -2.5 + (i % 4) * 1.66, 26.1 + Math.floor(i / 4) * 1.8, .4, { rx: PI / 2 }); return b.build(); };

export const ballGeo = () => { const b = new Builder(), R = .21; b.sph(R, '#ffffff', 0, 0, 0, { seg: 20, rows: 14, gloss: .5 }); const p = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const k = v.toArray().map((n) => n.toFixed(2)).join(); if (seen.has(k)) continue; seen.add(k); e.setFromQuaternion(q.setFromUnitVectors(z, v)); b.geo(new THREE.ConeGeometry(.088, .02, 5, 1).rotateX(PI / 2), '#16123a', { x: v.x * (R - .004), y: v.y * (R - .004), z: v.z * (R - .004), rx: e.x, ry: e.y, rz: e.z, ink: 0 }); } return b.build(); };
export const starGeo = () => { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * PI / 5 + PI / 2, q = i % 2 ? .19 : .4; i ? sh.lineTo(C(a) * q, S(a) * q) : sh.moveTo(C(a) * q, S(a) * q); } sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: .12, bevelEnabled: false }); g.translate(0, 0, -.06); const b = new Builder(); b.geo(g, '#ffc233', { gloss: 1 }); return b.build(); };
// red danger strip under every opponent; chevrons mean "jump"
export const padGeo = (jump) => { const b = new Builder(), o = { ch: 0, ink: 0 }; b.box(1.9, .02, 1.05, '#ff8a9a', 0, .03, .15, o); b.box(1.9, .03, .14, '#e01f45', 0, .035, .74, o); if (jump) for (const k of [-1, 0, 1]) for (const s of [-1, 1]) b.box(.42, .03, .13, '#ffffff', k * .68 + s * .14, .045, .15, { ...o, ry: -s * .75 }); return b.build(); };

export function skyTexture(r) { const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const g = cv.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 1024); q.addColorStop(.1, '#1f6fe0'); q.addColorStop(.42, '#63b6f7'); q.addColorStop(.62, '#d5f1ff'); g.fillStyle = q; g.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 26; i++) { const x = (i + r()) * 79, y = 190 + r() * 250, s = .5 + r() * .7, bs = Array.from({ length: 6 }, (_, j) => [(j - 2.5) * 34 * s, -S(j / 5 * PI) * 26 * s * (1 + r()), (22 + r() * 20) * s]); g.save(); g.translate(x, y); g.scale(.6, 1); g.beginPath(); g.rect(-300, -200, 600, 206); g.clip(); for (const [col, dy] of [['#c7dcf8', 0], ['#ffffff', -8 * s]]) { g.fillStyle = col; g.beginPath(); bs.forEach(([a, h, R]) => { g.moveTo(a + R, h + dy); g.arc(a, h + dy, R, 0, 7); }); g.fill(); } g.restore(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t; }
