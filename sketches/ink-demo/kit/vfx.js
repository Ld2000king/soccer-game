// newgamani kit / vfx.js - drawn (not blurry) effects: ink puffs, rings, slashes, shards, stars + full-screen overlay.
// All sprites live in one instanced draw call. Shapes are painted with an ink outline and swap frames as they age.
import * as THREE from 'three'; import { G } from './toon.js'; import { ease, clamp } from './motion.js';
const N = 420, C = 256;
export const F = { puff0: 0, puff1: 1, puff2: 2, star: 3, ring0: 4, ring1: 5, ring2: 6, slash: 7, shard: 8, burst: 9, glow: 10, bolt: 11, plus: 12, drop: 13, streak: 14, note: 15 };
function paint() {
  const c = document.createElement('canvas'); c.width = c.height = C * 4; const g = c.getContext('2d'), ink = '#5a62a8';
  const at = (i, f) => { g.save(); g.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2); f(); g.restore(); };
  const cloud = (bs, hole) => { const p = (o) => { g.beginPath(); bs.forEach(([x, y, r]) => { g.moveTo(x + r + o, y); g.arc(x, y, r + o, 0, 7); }); g.fill(); };
    g.fillStyle = ink; p(7); g.fillStyle = '#c5cbf0'; p(0); g.fillStyle = '#fff'; g.beginPath(); bs.forEach(([x, y, r]) => { g.moveTo(x + r, y - r * .22); g.arc(x - r * .06, y - r * .22, r * .8, 0, 7); }); g.fill();
    if (hole) { g.globalCompositeOperation = 'destination-out'; g.beginPath(); hole.forEach(([x, y, r]) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); }); g.fill(); } };
  at(0, () => cloud([[-46, 20, 42], [6, -8, 58], [58, 24, 38], [0, 34, 44]]));
  at(1, () => cloud([[-60, 22, 34], [0, -18, 44], [62, 20, 32], [14, 36, 32]], [[2, 26, 24]]));
  at(2, () => cloud([[-74, 14, 18], [-8, -40, 20], [70, 6, 20], [22, 52, 13]]));
  const poly = (n, R, r, rot = 0) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, q = i % 2 ? r : R; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
  at(3, () => { poly(4, 116, 26); g.fillStyle = '#fff'; g.fill(); });
  [26, 13, 5].forEach((w, i) => at(4 + i, () => { g.strokeStyle = '#fff'; g.lineWidth = w; g.beginPath(); g.arc(0, 0, 108, 0, 7); g.stroke(); }));
  at(7, () => { g.beginPath(); g.arc(0, 0, 112, -1.25, 1.25); g.arc(-34, 0, 118, 1.02, -1.02, true); g.closePath(); g.fillStyle = '#fff'; g.fill(); });
  at(8, () => { g.beginPath(); g.moveTo(-14, 70); g.lineTo(26, 40); g.lineTo(0, -104); g.closePath(); g.fillStyle = '#fff'; g.fill(); });
  at(9, () => { poly(13, 120, 62, .2); g.fillStyle = '#16123a'; g.fill(); poly(13, 104, 58, .2); g.fillStyle = '#fff'; g.fill(); });
  at(10, () => { const r = g.createRadialGradient(0, 0, 0, 0, 0, 120); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-128, -128, 256, 256); });
  at(11, () => { g.beginPath(); [[-6, -118], [18, -50], [2, -14], [26, 34], [-2, 118], [4, 44], [-22, 6], [-4, -40]].forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fillStyle = '#fff'; g.fill(); });
  at(12, () => { g.fillStyle = '#16123a'; g.fillRect(-46, -110, 92, 220); g.fillRect(-110, -46, 220, 92); g.fillStyle = '#fff'; g.fillRect(-32, -96, 64, 192); g.fillRect(-96, -32, 192, 64); });
  at(13, () => { g.beginPath(); g.arc(0, 34, 44, 0, Math.PI); g.lineTo(0, -108); g.closePath(); g.fillStyle = '#fff'; g.fill(); });
  at(14, () => { g.beginPath(); g.moveTo(0, -122); g.quadraticCurveTo(15, 0, 0, 122); g.quadraticCurveTo(-15, 0, 0, -122); g.fillStyle = '#fff'; g.fill(); });
  at(15, () => { g.beginPath(); g.arc(0, 0, 84, 0, 7); g.fillStyle = '#fff'; g.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
const col = new THREE.Color();
export class Vfx {
  constructor(scene) {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const mk = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = { p: mk('iP', 3), d: mk('iD', 4), c: mk('iC', 4), m: mk('iM', 1) }; g.instanceCount = 0; this.g = g; this.list = [];
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uCurve: G.uCurve, uT: { value: paint() } },
      vertexShader: `attribute vec3 iP; attribute vec4 iD; attribute vec4 iC; attribute float iM; uniform vec2 uCurve; varying vec2 vU; varying vec4 vC;
        void main(){ float f=iD.w; vU=(uv+vec2(mod(f,4.),3.-floor(f/4.)))/4.; vC=iC; float s=sin(iD.z),c=cos(iD.z); vec2 k=position.xy*iD.xy; k=vec2(c*k.x-s*k.y,s*k.x+c*k.y);
          vec4 q; if(iM>.5) q=viewMatrix*vec4(iP+vec3(k.x,0.,k.y),1.); else { q=viewMatrix*vec4(iP,1.); q.xy+=k; }
          q.y-=uCurve.y*q.z*q.z; q.x+=uCurve.x*q.z*q.z; gl_Position=projectionMatrix*q; }`,
      fragmentShader: `precision mediump float; uniform sampler2D uT; varying vec2 vU; varying vec4 vC; void main(){ vec4 t=texture2D(uT,vU); if(t.a*vC.a<.02) discard; gl_FragColor=vec4(t.rgb*vC.rgb,t.a*vC.a); }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  // o: frame|frames, p:Vector3, v:Vector3, g gravity, life, s0,s1 size, asp, rot, vr, color, a, flat, delay, fade(0..1 when fading starts), follow: Object3D-like {position}
  add(o) { if (this.list.length >= N) this.list.shift(); const e = { t: 0, life: .4, s0: .4, s1: 1, asp: 1, rot: 0, vr: 0, g: 0, color: '#fff', a: 1, flat: 0, fade: .6, delay: 0, ...o, p: o.p.clone(), v: o.v ? o.v.clone() : null }; this.list.push(e); return e; }
  step(dt) {
    const { p, d, c, m } = this.a; let n = 0; this.list = this.list.filter((e) => e.t < e.life);
    for (const e of this.list) {
      if (e.delay > 0) { e.delay -= dt; continue; } e.t += dt; const k = clamp(e.t / e.life);
      if (e.v) { e.v.y -= e.g * dt; e.p.addScaledVector(e.v, dt); } e.rot += e.vr * dt;
      const s = e.s0 + (e.s1 - e.s0) * ease.out3(k), f = e.frames ? e.frames[Math.min(e.frames.length - 1, Math.floor(k * e.frames.length))] : e.frame;
      const P = e.follow ? _t.copy(e.follow.position).add(e.p) : e.p; p.setXYZ(n, P.x, P.y, P.z); d.setXYZW(n, s, s * e.asp, e.rot, f); col.set(e.color); c.setXYZW(n, col.r, col.g, col.b, e.a * (k < e.fade ? 1 : 1 - (k - e.fade) / (1 - e.fade))); m.setX(n, e.flat); n++;
    }
    this.g.instanceCount = n; for (const a of [p, d, c, m]) { a.needsUpdate = true; }
  }
  // ----- recipes: each one layers 2-4 shapes with different lifetimes. A single particle type never sells an action -----
  puffs(p, n, spread, up = .6, size = .55, back = null) { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random() * .5; this.add({ frames: [0, 0, 1, 2], p, v: V(Math.cos(a) * spread, up * (.4 + Math.random()), Math.sin(a) * spread).add(back || Z), g: -.4, life: .34 + Math.random() * .16, s0: size * .55, s1: size * (1 + Math.random() * .5), rot: Math.random() * .6 - .3, fade: .8 }); } }
  ring(p, r, color, life = .42, flat = 1, frames = [4, 5, 6]) { this.add({ frames, p, s0: r * .35, s1: r * 2.2, life, color, flat, fade: .5 }); }
  stars(p, n, color = '#fff', r = 1) { for (let i = 0; i < n; i++) this.add({ frame: 3, p: p.clone().add(V(rnd(r), rnd(r), rnd(r) * .3)), life: .28 + Math.random() * .25, s0: .5 * Math.random() + .15, s1: .02, color, delay: Math.random() * .12, fade: .9 }); }
  shards(p, n, colors, sp = 7, size = .5) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = sp * (.5 + Math.random()); this.add({ frame: 8, p, v: V(Math.cos(a) * v, Math.sin(a) * v + 2, rnd(2)), g: 15, life: .5 + Math.random() * .3, s0: size, s1: size * .3, rot: a - 1.57, vr: rnd(9), color: colors[i % colors.length], fade: .85 }); } }
  slash(p, dir, color = '#4c8dff') { this.add({ frame: 7, p, life: .2, s0: 1.7, s1: 2.5, asp: 1.15, rot: dir > 0 ? Math.PI : 0, color, fade: .35 }); this.add({ frame: 7, p, life: .15, s0: 1.4, s1: 2.2, asp: 1.1, rot: dir > 0 ? Math.PI : 0, color: '#fff', fade: .4 }); this.add({ frame: 7, p: p.clone().add(V(-dir * .8, -.1, 0)), delay: .05, life: .18, s0: .9, s1: 1.4, rot: dir > 0 ? Math.PI : 0, color, a: .8, fade: .3 }); }
  confetti(p, n, colors, back) { for (let i = 0; i < n; i++) this.add({ frame: 15, p: p.clone().add(V(rnd(3.5), Math.random() * 2, rnd(2))), v: V(rnd(5), 4 + Math.random() * 6, rnd(3)).add(back || Z), g: 11, life: 1 + Math.random() * .5, s0: .22, s1: .18, asp: .35, rot: Math.random() * 6, vr: rnd(16), color: colors[i % colors.length], fade: .85 }); }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z), Z = V(0, 0, 0), _t = V(0, 0, 0), rnd = (r) => (Math.random() - .5) * 2 * r;

// ---------- one full-screen quad for speed lines, impact frame, danger edge, flash ----------
export class Overlay {
  constructor(scene) {
    this.u = { uRes: G.uRes, uT: { value: 0 }, uSpeed: { value: 0 }, uImpact: { value: 0 }, uC: { value: new THREE.Vector2(.5, .62) }, uDanger: { value: 0 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color('#ffc233') }, uTint2: { value: new THREE.Color('#ff4f64') } };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `precision highp float; varying vec2 v; uniform vec2 uRes,uC; uniform float uT,uSpeed,uImpact,uDanger,uFlash; uniform vec3 uTint,uTint2;
        float h(float n){ return fract(sin(n*127.1)*43758.5453); }
        vec4 o; void put(vec3 c,float a){ float A=a+o.a*(1.-a); o=vec4((c*a+o.rgb*o.a*(1.-a))/max(A,.001),A); }
        void main(){ vec2 d=(v-uC)*vec2(uRes.x/uRes.y,1.); float r=length(d),a=atan(d.y,d.x); o=vec4(0.);
          float tk=floor(uT*18.);                                            // lines are redrawn 18 times a second: hand-drawn boil
          if(uDanger>0.){ vec2 e=min(v,1.-v); float g=min(e.x,e.y*1.6); float x=1.-smoothstep(0.,.11+.015*sin(uT*9.),g); put(uTint2,x*x*.6*uDanger); }
          for(int i=0;i<2;i++){ float n=i==0?64.:39.; float id=floor(a/6.28318*n); float q=h(id+tk*7.3+float(i)*31.); float w=abs(fract(a/6.28318*n)-.5);
            float start=mix(.24,.55,h(id*3.1+tk)); float t=smoothstep(start,start+.5,r); float on=step(.52,q)*step(w,.15*t)*step(start,r);
            put(q>.95?uTint:(q>.88?vec3(.17,.36,.92):vec3(1.)),on*uSpeed*.9); }
          if(uImpact>0.){ float n=34.; float id=floor(a/6.28318*n); float w=abs(fract(a/6.28318*n)-.5)*2.; float s=mix(.16,.34,h(id+tk)); float k=step(s,r)*step(w,.92*smoothstep(s,s+.35,r)+.1);
            put(mod(id,2.)<1.?vec3(.09,.07,.23):vec3(1.),k); }
          put(vec3(1.),uFlash); if(o.a<.01) discard; gl_FragColor=o; }`,
    })); m.frustumCulled = false; m.renderOrder = 99; scene.add(m);
  }
}
