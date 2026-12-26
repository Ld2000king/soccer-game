// newgamani kit / toon.js - cel shading, ink outlines, merged-geometry Builder, text atlas.
// One uber material + one ink material draw the whole world, so a full street costs ~2 draw calls per chunk.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Work directly in display colors: the hex you pick is the hex on screen. No tone mapping, no gamma surprises.
THREE.ColorManagement.enabled = false;

// Shared uniforms. Change them once and every object follows (biome changes, slow-mo dimming, resize).
export const G = {
  uTime: { value: 0 }, uRes: { value: new THREE.Vector2(400, 800) },
  uLight: { value: new THREE.Vector3(-0.45, 0.75, 0.5).normalize() }, // VIEW space: hero always reads the same after turns
  uShade: { value: new THREE.Color('#a79fdc') },   // multiplied into shadow side. Never grey: hue-shifted.
  uFog: { value: new THREE.Color('#a9dcff') }, uFogR: { value: new THREE.Vector2(55, 150) },
  uInk: { value: new THREE.Color('#16123a') }, uInkPx: { value: 2.2 },
  uCurve: { value: new THREE.Vector2(0, 0.0007) }, // world bends away from the camera
  uDim: { value: 0 }, uDimC: { value: new THREE.Color('#4a3f78') }, // finisher dim: world only, hero is excluded
  uMap: { value: null },
};

// ---------- text / decal atlas (Hebrew and Latin). Cell 0 is white, used by all untextured geometry ----------
class Atlas {
  constructor(size = 2048) {
    this.s = size; this.c = document.createElement('canvas'); this.c.width = this.c.height = size;
    this.g = this.c.getContext('2d'); this.g.fillStyle = '#fff'; this.g.fillRect(0, 0, 16, 16);
    this.x = 20; this.y = 0; this.row = 0; this.cache = new Map();
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.NoColorSpace; this.tex.anisotropy = 4;
    this.white = [8 / size, 1 - 8 / size]; G.uMap.value = this.tex;
  }
  cell(key, w, h, draw) {
    if (this.cache.has(key)) return this.cache.get(key);
    if (this.x + w + 4 > this.s) { this.x = 0; this.y += this.row + 4; this.row = 0; }
    if (this.y + h > this.s) throw new Error('Atlas full: use fewer or smaller labels');
    const g = this.g; g.save(); g.translate(this.x, this.y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore();
    const s = this.s, r = { u0: (this.x + 3) / s, u1: (this.x + w - 3) / s, v0: 1 - (this.y + h - 3) / s, v1: 1 - (this.y + 3) / s };
    this.x += w + 4; this.row = Math.max(this.row, h); this.cache.set(key, r); this.tex.needsUpdate = true; return r;
  }
  text(t, { bg = '#fff', fg = '#16123a', w = 256, h = 96, font = 'Rubik', border = 0 } = {}) {
    return this.cell([t, bg, fg, w, h].join('|'), w, h, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      if (border) { g.strokeStyle = fg; g.lineWidth = border; g.strokeRect(border, border, w - 2 * border, h - 2 * border); }
      let px = h * 0.66; g.font = `900 ${px}px ${font}, sans-serif`; const m = g.measureText(t).width;
      if (m > w * 0.86) { px *= w * 0.86 / m; g.font = `900 ${px}px ${font}, sans-serif`; }
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = /[\u0590-\u05ff]/.test(t) ? 'rtl' : 'ltr';
      g.fillText(t, w / 2, h * 0.53);
    });
  }
}
export let atlas; export const initAtlas = (s) => (atlas = new Atlas(s));

// ---------- shaders ----------
const VERT_COMMON = `
attribute vec3 color; attribute vec3 aHull; attribute vec4 aAnim; // aAnim: phase, hop, sway, gloss
uniform float uTime; uniform vec2 uCurve;
vec3 animate(vec3 p){
  float t=uTime*7.0+aAnim.x*6.283;
  p.y+=abs(sin(t))*aAnim.y;                       // crowd hop
  p.x+=sin(uTime*2.2+aAnim.x*6.283+p.y*.35)*aAnim.z*p.y*.12; // palms, bunting
  return p; }
vec4 toView(vec3 p){
  vec4 q=vec4(animate(p),1.0);
  #ifdef USE_INSTANCING
  q=instanceMatrix*q;
  #endif
  q=modelViewMatrix*q; q.y-=uCurve.y*q.z*q.z; q.x+=uCurve.x*q.z*q.z; return q; }
mat3 nrm(){
  #ifdef USE_INSTANCING
  return mat3(modelViewMatrix)*mat3(instanceMatrix);
  #else
  return mat3(modelViewMatrix);
  #endif
}`;
const DITHER = `
float bayer(vec2 p){ vec2 a=floor(mod(p,4.0)); float x=a.x,y=a.y;
  float m=mod(x,2.0)*2.0+mod(y,2.0)*3.0-4.0*mod(x,2.0)*mod(y,2.0);
  float n=floor(x/2.0)*2.0+floor(y/2.0)*3.0-4.0*floor(x/2.0)*floor(y/2.0);
  return (m*4.0+n+.5)/16.0; }`;
const FRAG = `
precision highp float; varying vec3 vC; varying vec2 vUv2; varying vec3 vN; varying float vZ; varying float vG; varying vec3 vP;
uniform vec3 uLight,uShade,uFog,uDimC,uFlashC; uniform vec2 uFogR; uniform float uDim,uFlash,uHero,uNear; uniform sampler2D uMap;
${DITHER}
void main(){
  if(uNear>0.0 && smoothstep(uNear*.45,uNear,vZ)<bayer(gl_FragCoord.xy)) discard; // screen-door fade: never block the hero
  vec3 b=vC*texture2D(uMap,vUv2).rgb; vec3 n=normalize(vN); float nl=dot(n,uLight);
  float w=fwidth(nl)*.75+.004; float lit=smoothstep(.06-w,.06+w,nl);
  vec3 c=mix(b*uShade,b,lit);
  float deep=smoothstep(-.45-w,-.45+w,nl); c=mix(c*vec3(.86,.84,.95),c,deep);   // third, darker band
  vec3 h=normalize(uLight+normalize(-vP)); c=mix(c,mix(c,vec3(1.),.75),step(.965,dot(n,h))*vG); // hard specular patch
  float rim=step(.72,1.0-max(dot(n,normalize(-vP)),0.0))*lit; c=mix(c,vec3(1.),rim*.35*uHero);   // hero rim
  if(uHero<.5){ float g=dot(c,vec3(.3,.59,.11)); c=mix(c,mix(vec3(g),c,.45)*uDimC*1.5,uDim); }
  c=mix(c,uFog,smoothstep(uFogR.x,uFogR.y,vZ)*(1.0-uHero));
  c=mix(c,uFlashC,uFlash); gl_FragColor=vec4(c,1.0); }`;

export function toonMat({ hero = 0, near = 0, side = THREE.FrontSide } = {}) {
  return new THREE.ShaderMaterial({
    side, uniforms: { ...G, uFlash: { value: 0 }, uFlashC: { value: new THREE.Color('#fff') }, uHero: { value: hero }, uNear: { value: near } },
    vertexShader: `${VERT_COMMON} varying vec3 vC; varying vec2 vUv2; varying vec3 vN; varying float vZ; varying float vG; varying vec3 vP;
      void main(){ vec4 q=toView(position); vP=q.xyz; vZ=-q.z; vN=normalize(nrm()*normal); vC=color; vUv2=uv; vG=aAnim.w; gl_Position=projectionMatrix*q; }`,
    fragmentShader: FRAG,
  });
}
// Inverted-hull ink. Width is in SCREEN pixels, thinning with distance so far props stay clean instead of turning black.
export function inkMat({ px = 1, color = null, near = 0, ref = 9 } = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { ...G, uInk: color ? { value: new THREE.Color(color) } : G.uInk, uW: { value: px }, uRef: { value: ref }, uNear: { value: near }, uFlash: { value: 0 } },
    vertexShader: `${VERT_COMMON} uniform vec2 uRes; uniform float uInkPx,uW,uRef; varying float vZ;
      void main(){ vec4 q=toView(position); vZ=-q.z; float has=length(aHull); vec3 n=has>.01?normalize(nrm()*aHull)*has:vec3(0.); vec4 c=projectionMatrix*q;
        vec2 d=n.xy/max(length(n.xy),.35); float w=uInkPx*uW*clamp(uRef/max(vZ,.1),.22,1.35);
        c.xy+=d*w*2.0/uRes*c.w; c.z+=(has>.01?.00025:.004)*c.w; gl_Position=c; }`,
    fragmentShader: `precision highp float; uniform vec3 uInk,uFog; uniform vec2 uFogR; uniform float uNear,uFlash; varying float vZ; ${DITHER}
      void main(){ if(uNear>0.0 && smoothstep(uNear*.45,uNear,vZ)<bayer(gl_FragCoord.xy)) discard;
        gl_FragColor=vec4(mix(mix(uInk,uFog,smoothstep(uFogR.x*.6,uFogR.y*.9,vZ)),vec3(1.),uFlash),1.0); }`,
  });
}

// ---------- Builder: everything static becomes one geometry with vertex colors ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _nm = new THREE.Matrix3(), _c = new THREE.Color();
export class Builder {
  constructor() { this.P = []; this.N = []; this.C = []; this.H = []; this.U = []; this.A = []; }
  // o: {x,y,z, rx,ry,rz, sx,sy,sz, anim:[phase,hop,sway], gloss, uv}
  geo(g, color, o = {}) {
    if (g.index) g = g.toNonIndexed();
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, k = p.count;
    _m.compose(_v.set(o.x || 0, o.y || 0, o.z || 0), _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0)), new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    _nm.getNormalMatrix(_m);
    const sm = new Map(), key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; // smooth hull normals: no gaps at hard corners
    for (let i = 0; i < k; i++) { const s = key(i), a = sm.get(s) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); sm.set(s, a); }
    _c.set(color); const an = o.anim || [0, 0, 0];
    for (let i = 0; i < k; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(_m); this.P.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); this.N.push(_v.x, _v.y, _v.z);
      const h = sm.get(key(i)); _v.set(h[0], h[1], h[2]).applyMatrix3(_nm).normalize().multiplyScalar(o.ink ?? 1); this.H.push(_v.x, _v.y, _v.z); // ink:0 = no outline (ground, tiles, painted lines)
      this.C.push(_c.r, _c.g, _c.b); this.A.push(an[0], an[1], an[2], o.gloss || 0);
      if (o.uv && uv) this.U.push(o.uv.u0 + (o.uv.u1 - o.uv.u0) * uv.getX(i), o.uv.v0 + (o.uv.v1 - o.uv.v0) * uv.getY(i)); else this.U.push(...atlas.white);
    }
    return this;
  }
  box(w, h, d, color, x = 0, y = 0, z = 0, o = {}) { const c = o.ch ?? Math.min(w, h, d) * 0.12; return this.geo(c > 0.004 ? new RoundedBoxGeometry(w, h, d, 1, c) : new THREE.BoxGeometry(w, h, d), color, { x, y, z, ...o }); }
  cyl(r0, r1, h, seg, color, x = 0, y = 0, z = 0, o = {}) { return this.geo(new THREE.CylinderGeometry(r0, r1, h, seg), color, { x, y, z, ...o }); }
  sph(r, color, x = 0, y = 0, z = 0, o = {}) { return this.geo(new THREE.SphereGeometry(r, o.seg || 14, o.rows || 10), color, { x, y, z, ...o }); }
  // Tapered limb hanging down -y from its joint, with round ends that overlap neighbours (so joints show no ink line).
  limb(r0, r1, len, color, o = {}) {
    const pts = []; for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r1 * (i === 5 ? 0 : 1) , -len - Math.sin(a) * r1)); }
    pts.reverse(); if (o.bulge) pts.push(new THREE.Vector2(Math.max(r0, r1) * o.bulge, -len * 0.45));
    for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; pts.push(new THREE.Vector2(i === 5 ? 0 : Math.cos(a) * r0, Math.sin(a) * r0)); }
    return this.geo(new THREE.LatheGeometry(pts, 14), color, o);
  }
  label(text, w, h, x, y, z, o = {}) { const r = atlas.text(text, { w: Math.round(96 * w / h), h: 96, ...o }); return this.geo(new THREE.PlaneGeometry(w, h), '#fff', { x, y, z, ...o, uv: r }); }
  // Angry or worried eyes. Any object with a face becomes a character: cheapest charm in the style.
  face(x, y, z, s = 1, mood = 'angry') {
    for (const k of [-1, 1]) {
      this.sph(0.2 * s, '#ffffff', x + k * 0.26 * s, y, z, { sz: 0.45, seg: 12 });
      this.sph(0.1 * s, '#16123a', x + k * 0.21 * s, y - 0.02 * s, z + 0.075 * s, { sz: 0.4, seg: 10 });
      this.sph(0.035 * s, '#ffffff', x + k * 0.21 * s - 0.035 * s, y + 0.03 * s, z + 0.115 * s, { sz: 0.4, seg: 6 });
      this.box(0.42 * s, 0.1 * s, 0.1 * s, '#16123a', x + k * 0.27 * s, y + 0.2 * s, z + 0.08 * s, { rz: k * (mood === 'angry' ? 0.45 : -0.35), ch: 0 });
    } return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.P, 3)); g.setAttribute('normal', f(this.N, 3)); g.setAttribute('color', f(this.C, 3));
    g.setAttribute('aHull', f(this.H, 3)); g.setAttribute('uv', f(this.U, 2)); g.setAttribute('aAnim', f(this.A, 4)); g.computeBoundingSphere(); return g;
  }
}
// Mesh + ink twin sharing the geometry.
export function inked(geo, mat, ink) { const o = new THREE.Group(); o.add(new THREE.Mesh(geo, mat)); if (ink) o.add(new THREE.Mesh(geo, ink)); return o; }
