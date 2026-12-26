// Builds models/players.bin, the game's low-poly player: body, ten hairstyles and every
// accessory, with contact shading baked in. Run from anywhere after changing a shape:
//   node tools/build-players.mjs
// The shapes began as the approved sketch, sketches/lowpoly-3d.html.
import { writeFileSync } from 'node:fs';
import * as THREE from '../js/vendor/three.module.min.js';
import { JOINTS, makeSkeleton, applyPose } from '../js/lowpoly-pose.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI*2, smooth = THREE.MathUtils.smoothstep;
const rnd = (seed => () => { seed = (seed+0x6d2b79f5)|0; let t = Math.imul(seed^(seed>>>15), 1|seed); t = (t+Math.imul(t^(t>>>7), 61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; })(9);

// colour slots: js/lowpoly.js gives each one a colour and a material
const SLOTS = ['skin','skinLow','hair','brow','shaved','shirt','shirtPrint','shorts','socks','trim','cuff','hem','collar','boot','sole','lace','stud','eye','iris','pupil','glint','lip','teeth','sleeve','glove','gloveStrap','headband','wristbands','captain','captainMark','lens','frame','gem','chain','bead'];

// ---------- shapes ----------
// ring: { y, w, d, z?, x? } half-width, half-depth and offset. e < 1 squares the section off.
function loft(rings, n = 8, e = .85, open = false) {
  const R = rings.map(r => Array.isArray(r) ? { y:r[0], w:r[1], d:r[2], z:r[3]||0, x:r[4]||0 } : r).sort((a, b) => a.y-b.y);
  const sg = v => Math.sign(v)*Math.pow(Math.abs(v), e), P = [], put = (...v) => v.forEach(q => P.push(q.x, q.y, q.z));
  const pt = (r, i) => { const a = -Math.PI+TAU*(i%n)/n; return V(r.x+sg(Math.sin(a))*r.w, r.y, r.z+sg(Math.cos(a))*r.d); };
  for (let j = 0; j < R.length-1; j++) for (let i = 0; i < n; i++) {
    const a = pt(R[j], i), b = pt(R[j], i+1), c = pt(R[j+1], i+1), d = pt(R[j+1], i);
    (i+j)%2 ? put(a, b, c, a, c, d) : put(a, b, d, b, c, d);
  }
  if (!open) for (const top of [0, 1]) { const r = R[top ? R.length-1 : 0], c = V(r.x, r.y, r.z);
    for (let i = 0; i < n; i++) top ? put(c, pt(r, i), pt(r, i+1)) : put(c, pt(r, i+1), pt(r, i)); }
  return raw(P);
}
function raw(P) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g; }
// a lock of hair: a four-sided blade that bends once on its way to the tip
function shard(base, dir, side, len, w, th, bend = V(0, 0, 0)) {
  const d = dir.clone().normalize(), s = side.clone().addScaledVector(d, -side.dot(d)).normalize(), u = d.clone().cross(s), P = [];
  const at = (k, W, T) => { const c = base.clone().addScaledVector(d, len*k).addScaledVector(bend, k*k*len); return [[-1,0],[0,-1],[1,0],[0,1]].map(q => c.clone().addScaledVector(s, q[0]*W).addScaledVector(u, q[1]*T)); };
  const A = at(-.12, w*.8, th*.8), B = at(.45, w, th), tip = base.clone().addScaledVector(d, len).add(bend.clone().multiplyScalar(len)), put = (...v) => v.forEach(q => P.push(q.x, q.y, q.z));
  for (let i = 0; i < 4; i++) { const k = (i+1)%4; put(A[i], A[k], B[k], A[i], B[k], B[i], B[i], B[k], tip); }
  return raw(P);
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// ray against a flat triangle list; far picks the last hit rather than the first
function cast(o, d, T, far) {
  let best = far ? -1 : Infinity;
  for (let i = 0; i < T.length; i += 9) {
    const ax = T[i], ay = T[i+1], az = T[i+2], e1x = T[i+3]-ax, e1y = T[i+4]-ay, e1z = T[i+5]-az, e2x = T[i+6]-ax, e2y = T[i+7]-ay, e2z = T[i+8]-az;
    const px = d.y*e2z-d.z*e2y, py = d.z*e2x-d.x*e2z, pz = d.x*e2y-d.y*e2x, det = e1x*px+e1y*py+e1z*pz;
    if (Math.abs(det) < 1e-12) continue;
    const tx = o.x-ax, ty = o.y-ay, tz = o.z-az, u = (tx*px+ty*py+tz*pz)/det; if (u < -1e-5 || u > 1.00001) continue;
    const qx = ty*e1z-tz*e1y, qy = tz*e1x-tx*e1z, qz = tx*e1y-ty*e1x, v = (d.x*qx+d.y*qy+d.z*qz)/det; if (v < -1e-5 || u+v > 1.00001) continue;
    const t = (e2x*qx+e2y*qy+e2z*qz)/det; if (t > 0 && (far ? t > best : t < best)) best = t;
  }
  return best;
}


// ---------- the parts ----------
const j = makeSkeleton(THREE), root = j.root, parts = {}, STYLES = ['short','buzz','bald','curly','afro','mohawk','long','ponytail','bun','dreads'];
let faces;                                              // the part being built
const part = (name, fn) => { faces = parts[name] = []; fn(); };
const tmp = V(0, 0, 0);
const add = (jn, geo, slot, { at, rot, scale, vary = .045, group } = {}) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (scale) g.scale(...scale); if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, 'YXZ'))); if (at) g.translate(...at);
  if (group) g.applyMatrix4(group);
  if (!SLOTS.includes(slot)) throw new Error('unknown slot '+slot);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const v = [0, 1, 2].map(k => V(0,0,0).fromBufferAttribute(p, i+k)), n = v[1].clone().sub(v[0]).cross(tmp.copy(v[2]).sub(v[0]));
    if (n.lengthSq() < 1e-14) continue;
    faces.push({ j:jn, slot, v, n:n.normalize(), tone:(rnd()-.5)*2*vary });
  }
};
const sides = fn => { for (const s of [-1, 1]) fn(s, s < 0 ? 'L' : 'R'); };

part('base', () => {
  add(j.chest, loft([[-.060,.200,.156],[.02,.186,.138],[.13,.180,.130,.004],[.26,.205,.144,.012],[.38,.226,.150,.014],[.46,.218,.128,.002],[.525,.140,.098,-.008],[.555,.078,.076,-.006]], 12, .80), 'shirtPrint', { vary:.05 });
  add(j.chest, loft([[.535,.090,.086,-.004],[.572,.078,.076,-.002]], 10, .9), 'collar');
  add(j.chest, loft([[.50,.060,.060,-.006],[.60,.056,.058,.0],[.68,.058,.062,.004]], 8), 'skin');
  add(j.body, loft([[-.105,.105,.105],[-.055,.172,.128],[.01,.140,.100]], 12, .8), 'shorts');
  sides((s, S) => {
    const hip = j['leg'+S], knee = j['knee'+S], ankle = j['foot'+S], sho = j['arm'+S], el = j['elbow'+S];
    add(hip, loft([[-.40,.050,.052,.004],[-.33,.058,.062,.008],[-.20,.072,.080,.006],[-.02,.080,.088]], 8), 'skin');
    add(hip, loft([[-.235,.106,.116],[-.12,.102,.112],[-.03,.090,.100],[.02,.058,.060]], 8, .82), 'shorts', { vary:.06 });
    add(hip, loft([[-.252,.108,.118],[-.232,.108,.118]], 8, .82), 'hem');
    add(knee, loft([[-.10,.050,.054,-.004],[-.02,.052,.056,.008],[.03,.050,.052,.010]], 8), 'skin');
    add(knee, loft([[-.335,.040,.044,-.002],[-.25,.047,.052,-.006],[-.155,.062,.074,-.018],[-.085,.059,.066,-.010]], 8, .88), 'socks', { vary:.06 });
    add(knee, loft([[-.108,.0655,.0735,-.012],[-.068,.062,.069,-.008]], 8, .88), 'cuff');
    add(knee, loft([[-.30,.024,.010,.044],[-.20,.034,.012,.050],[-.14,.026,.010,.052]], 6), 'socks', { vary:.08 });
    const lay = { rot:[Math.PI/2, 0, 0] };
    add(ankle, loft([[-.066,.026,.026,.036],[-.050,.040,.050,.018],[.0,.043,.056,.012],[.045,.046,.044,.026],[.105,.050,.030,.042],[.150,.041,.022,.050],[.174,.020,.013,.058]], 8, .78), 'boot', { ...lay, vary:.07 });
    add(ankle, loft([[-.072,.028,.010,.072],[-.045,.044,.011,.072],[.045,.048,.011,.072],[.108,.054,.011,.072],[.155,.044,.010,.071],[.182,.020,.008,.069]], 8, .78), 'sole', lay);
    add(ankle, loft([[.022,.046,.050],[.044,.044,.049]], 8), 'sole');
    for (const [x, z] of [[-.028,.105],[.028,.105],[-.03,.05],[.03,.05],[-.024,-.04],[.024,-.04]]) add(ankle, new THREE.ConeGeometry(.010, .018, 4), 'stud', { rot:[Math.PI, 0, 0], at:[x, -.090, z] });
    for (let k = 0; k < 3; k++) add(ankle, box(.044, .008, .012), 'lace', { rot:[.62, 0, 0], at:[0, .034-k*.0125, .030+k*.022] });
    for (const q of [-1, 1]) add(ankle, box(.006, .012, .060), 'lace', { rot:[-.62, 0, 0], at:[q*.0455, -.024, .030] });
    add(sho, loft([[-.29,.038,.042],[-.20,.047,.050,.004],[-.08,.052,.056]], 8), 'sleeve');
    add(sho, loft([[-.158,.078,.080],[-.075,.077,.082],[.0,.068,.078,0,-s*.004],[.045,.036,.050,0,-s*.020]], 8, .85), 'shirt', { vary:.055 });
    add(sho, loft([[-.172,.080,.082],[-.150,.080,.082]], 8, .85), 'trim');
    add(el, loft([[-.235,.027,.025],[-.15,.037,.034],[-.055,.049,.046,.002],[.02,.040,.043]], 8), 'sleeve');
  });
});

const hand = (s, S, h, slot) => {
  const el = j['elbow'+S], group = new THREE.Matrix4().makeTranslation(0, -.235, 0).multiply(new THREE.Matrix4().makeRotationZ(-s*.06)), H = (g, o = {}) => add(el, g, slot, { ...o, group });
  H(loft([[-.082*h,.017*h,.040*h],[-.045*h,.021*h,.041*h],[.004,.019*h,.027*h]], 8, .75));
  for (let f = 0; f < 4; f++) { const z = (1.5-f)*.0205*h, L = [.044,.052,.049,.037][f]*h;            // fingers curl toward the palm
    H(loft([[-L*.55,.0105*h,.0098*h],[.004,.0115*h,.0102*h]], 5), { rot:[0, 0, -s*.18], at:[0, -.082*h, z] });
    H(loft([[-L*.55,.0075*h,.0075*h],[.004,.0105*h,.0098*h]], 5), { rot:[0, 0, -s*.62], at:[-s*L*.10, -.082*h-L*.53, z] }); }
  H(loft([[-.046*h,.009*h,.010*h],[-.02*h,.0125*h,.013*h],[.006,.013*h,.014*h]], 5), { rot:[-.62, 0, -s*.25], at:[-s*.004, -.026*h, .032*h] });
};
part('hands', () => sides((s, S) => hand(s, S, 1.08, 'skin')));
part('gloves', () => sides((s, S) => { hand(s, S, 1.34, 'glove'); add(j['elbow'+S], loft([[-.245,.044,.041],[-.185,.043,.040]], 8), 'gloveStrap'); }));

// ---------- head ----------
const hd = j.head;
const skullG = loft([[-.205,.040,.034,.088],[-.188,.070,.066,.066],[-.135,.106,.118,.034],[-.065,.134,.152,.012],[.005,.145,.166,.003],[.075,.150,.172,-.004],[.140,.140,.162,-.010],[.192,.102,.122,-.014],[.218,.042,.052,-.016]], 12, .88);
const ST = skullG.attributes.position.array, O = V(0, .02, -.005);
const face = (x, y) => 1-cast(V(x, y, 1), V(0, 0, -1), ST);                       // depth of the face at (x, y)
const skull = (v, k = 1) => { const d = v.clone().normalize(); return d.multiplyScalar(cast(O, d, ST, true)*k).add(O); };
const dir = (yaw, p) => V(Math.sin(yaw)*Math.cos(p), Math.sin(p), Math.cos(yaw)*Math.cos(p));
// a flat polygon laid onto the face with a little thickness
const decal = (pts, th, slot, vary = 0, jn = hd) => { const P = [], n = pts.length, cx = pts.reduce((a, p) => a+p[0], 0)/n, cy = pts.reduce((a, p) => a+p[1], 0)/n, F = (x, y, t) => [x, y, face(x, y)+t];
  for (let i = 0; i < n; i++) { const A = pts[i], B = pts[(i+1)%n]; P.push(...F(cx, cy, th), ...F(...A, th), ...F(...B, th), ...F(...A, -.004), ...F(...B, -.004), ...F(...B, th), ...F(...A, -.004), ...F(...B, th), ...F(...A, th)); }
  add(jn, raw(P), slot, { vary }); };
const gon = (cx, cy, rx, ry, n, a0 = 0) => Array.from({ length:n }, (_, i) => [cx+Math.cos(a0+i/n*TAU)*rx, cy+Math.sin(a0+i/n*TAU)*ry]);
const my = -.108, base = parts.base;
faces = base;
add(hd, skullG.clone(), 'skin', { vary:.03 });
sides(s => {
  const ex = s*.060, ey = .012, m = p => s > 0 ? p : p.map(q => [2*ex-q[0], q[1]]).reverse();
  decal(gon(ex, ey+.002, .036, .028, 8, Math.PI/8), .0035, 'skinLow');
  decal(gon(ex, ey, .031, .0225, 8, Math.PI/8), .0065, 'eye');
  decal(gon(ex-s*.003, ey-.001, .0165, .0190, 8, Math.PI/8), .0090, 'iris');
  decal(gon(ex-s*.003, ey-.001, .0088, .0110, 6), .0105, 'pupil');
  decal(gon(ex+.004, ey+.008, .0050, .0050, 4), .0125, 'glint');
  decal(m([[ex-.033, ey+.012], [ex+.030, ey+.014], [ex+.036, ey+.008], [ex+.026, ey+.024], [ex-.004, ey+.030], [ex-.026, ey+.023]]), .0125, 'skinLow');
  decal(m([[ex-.036, ey+.040], [ex+.020, ey+.050], [ex+.044, ey+.036], [ex+.022, ey+.066], [ex-.030, ey+.058]]), .0155, 'brow', .05);
  decal(gon(ex, ey, .034, .026, 8, Math.PI/8), .0150, 'skin', 0, j.lids);
  add(hd, loft([[-.036,.010,.014,.004],[-.012,.017,.026,-.002],[.022,.018,.032,-.006],[.040,.010,.020,-.008]], 6), 'skin', { rot:[.12, s*.35, -s*.10], at:[s*.150, -.004, -.014] });
  add(hd, loft([[-.014,.006,.010],[.018,.006,.016]], 5), 'skinLow', { rot:[0, s*.35, 0], at:[s*.164, 0, -.008] });
});
{ // nose: a wedge with a flat bridge and a lifted tip
  const z = y => face(0, y), bw = .011, P = [], a = [-bw, .040, z(.04)-.004], A = [bw, .040, z(.04)-.004], t = [-.013, -.040, z(-.04)+.034], TT = [.013, -.040, z(-.04)+.034], w = [-.031, -.058, z(-.058)-.002], WW = [.031, -.058, z(-.058)-.002], u = [0, -.066, z(-.066)+.008];
  for (const f of [[a, t, TT], [a, TT, A], [a, w, t], [A, TT, WW], [t, w, u], [TT, u, WW], [t, u, TT]]) P.push(...f.flat());
  add(hd, raw(P), 'skin', { vary:.035 });
}
decal([[-.044, my+.012], [-.024, my-.012], [0, my-.019], [.024, my-.012], [.044, my+.012], [0, my+.004]], .0050, 'lip');
decal([[-.034, my+.0075], [-.022, my-.004], [0, my-.008], [.022, my-.004], [.034, my+.0075], [0, my+.002]], .0072, 'teeth');

// ---------- hair ----------
const shell = (fn, det) => { const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) { const v = V(0,0,0).fromBufferAttribute(p, i), key = v.toArray().map(q => q.toFixed(4)).join(); if (!seen.has(key)) seen.set(key, fn(v.normalize())); const q = seen.get(key); p.setXYZ(i, q.x, q.y, q.z); } return g; };
const rise = (d, k) => .90+(k-.90)*smooth(d, -.06, .10), lineY = v => { const f = (v.z+1)/2; return -.40+f*f*.96-Math.abs(v.x)*.12*f; };
const T1 = { vary:.13 };
const cap = (k, slot = 'hair', o = T1, det = 3) => add(hd, shell(v => skull(v, rise(v.y-lineY(v), typeof k === 'function' ? k(v) : k)), det), slot, o);
const lock = (yaw, p, len, w, d, bend) => add(hd, shard(skull(dir(yaw, p), .99), d, V(Math.cos(yaw), 0, -Math.sin(yaw)), len, w, w*.42, bend), 'hair', T1);
const HAIR = {
  bald() {},
  buzz() { cap(1.022, 'shaved', { vary:.05 }); },
  short() {
    cap(v => 1.09+Math.max(0, v.y)*.05);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6-r%2; i++) { const yaw = (i-(5-r%2)/2)*(.36+r*.10), p = .70+r*.24, l = .125-r*.013+rnd()*.02;
      lock(yaw, p, l, .040, dir(yaw*.8, .72).add(V(-.18, .55, r*.05-.02)), V(-.22, .10, -.55)); }
    sides(s => { for (let i = 0; i < 3; i++) lock(s*(1.05+i*.40), .56-i*.07, .10, .038, V(s*.22, .30, -1), V(-s*.10, -.45, 0)); });
  },
  curly() {
    cap(1.12);
    for (let i = 0; i < 64; i++) { const y = 1-(i+.5)/64*1.25, r = Math.sqrt(Math.max(0, 1-y*y)), a = i*2.39996, v = V(Math.cos(a)*r, y, Math.sin(a)*r); if (v.y < lineY(v)+.10) continue;
      const q = skull(v, 1.15), k = .034+rnd()*.014; add(hd, new THREE.IcosahedronGeometry(k, 0), 'hair', { vary:.20, rot:[rnd()*3, rnd()*3, 0], at:q.toArray() }); }
  },
  afro() { add(hd, shell(v => { const n = 1+(rnd()-.5)*.12, k = .9+(.62*n)*smooth(v.y-lineY(v), -.08, .20), q = skull(v, k); q.y += .018; return q; }, 3), 'hair', { vary:.22 }); },
  mohawk() {
    cap(1.022, 'shaved', { vary:.05 });
    for (let i = 0; i < 11; i++) { const a = .66+i*.215, q = skull(V(0, Math.sin(a), Math.cos(a)), .98), L = .155-.0042*(i-4)*(i-4);
      sides(s => add(hd, shard(q.clone().add(V(s*.013, 0, 0)), V(s*.10, Math.sin(a)+.25, Math.cos(a)), V(0, -Math.cos(a), Math.sin(a)), L+rnd()*.02, .036, .017, V(0, 0, -.30)), 'hair', T1)); }
  },
  long() {
    cap(1.095);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 13; i++) { const yaw = 1.12+(i+(r%2)*.5)/13*(TAU-2.24); if (yaw > TAU-1.08) continue;                      // a curtain round the back and sides
      const q = skull(dir(yaw, .30-r*.22), 1.03); add(hd, shard(q, V(Math.sin(yaw)*.16, -1, Math.cos(yaw)*.16), V(Math.cos(yaw), 0, -Math.sin(yaw)), .33-r*.05+rnd()*.03, .058, .026, V(-Math.sin(yaw)*.10, 0, -Math.cos(yaw)*.10)), 'hair', T1); }
    sides(s => { for (let i = 0; i < 4; i++) lock(s*(.08+i*.25), .84-i*.05, .16, .042, V(s*.72, .02-i*.12, .24-i*.2), V(s*.02, -.75, -.25)); });
  },
  ponytail() {
    cap(1.075);
    sides(s => { for (let i = 0; i < 4; i++) lock(s*(.10+i*.24), .82-i*.05, .15, .040, V(s*.62, .05-i*.10, .30-i*.22), V(s*.05, -.65, -.25)); lock(s*1.12, .34, .13, .017, V(s*.10, -1, .16), V(-s*.12, 0, 0)); });
    add(j.tail, loft([[-.018,.040,.036],[.018,.040,.036]], 7), 'trim', { rot:[1.1, 0, 0] });
    add(j.tail, loft([[-.30,.006,.006,-.020],[-.23,.034,.026,-.050],[-.13,.052,.040,-.070],[-.04,.046,.036,-.055],[.025,.022,.022,-.012]], 6), 'hair', T1);
    add(j.tail, shard(V(.02, -.16, -.075), V(.35, -1, -.1), V(1, 0, 0), .11, .022, .012), 'hair', T1);
  },
  bun() {
    cap(1.075);
    const at = skull(V(0, .82, -.42), 1.18).toArray();
    add(hd, new THREE.IcosahedronGeometry(.070, 1), 'hair', { vary:.18, at });
    add(hd, loft([[-.012,.046,.046],[.012,.046,.046]], 8), 'trim', { rot:[-.47, 0, 0], at:skull(V(0, .82, -.42), 1.07).toArray() });
  },
  dreads() {
    cap(1.09);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 10; i++) { const yaw = 1.02+(i+(r%2)*.5)/10*(TAU-2.04); if (yaw > TAU-1.0) continue;
      const q = skull(dir(yaw, .62-r*.34), 1.05), L = .255-r*.030+rnd()*.03, k = .30-r*.08;
      const group = new THREE.Matrix4().makeTranslation(q.x, q.y, q.z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.cos(yaw)*k, 0, Math.sin(yaw)*k)));
      add(hd, loft([[-L,.009,.009],[-L*.72,.017,.017],[-L*.45,.0145,.0145],[-L*.2,.019,.019],[.014,.015,.015]], 5), 'hair', { vary:.18, group });
      if (rnd() < .42) add(hd, loft([[-L*.80,.0215,.0215],[-L*.68,.0215,.0215]], 5), 'bead', { group }); }
  },
};
for (const s of STYLES) part('hair_'+s, HAIR[s]);
part('beard', () => {
  add(hd, shell(v => skull(v, rise(Math.min(v.z+.12, -.36+Math.abs(v.x)*.42-Math.max(0, .30-Math.abs(v.x))*.42-v.y), 1.065)), 3), 'hair', { vary:.16 });
  decal([[-.050, my+.012], [-.026, my+.030], [0, my+.024], [.026, my+.030], [.050, my+.012], [.020, my+.017], [-.020, my+.017]], .0105, 'hair');
});

// ---------- accessories (ids as in js/data.js) ----------
part('headband', () => add(hd, loft([[-.021,.165,.189,-.003],[.0,.170,.194,-.003],[.021,.165,.188,-.005]], 12, .88), 'headband', { vary:.03, rot:[-.10, 0, 0], at:[0, .098, 0] }));
part('sunglasses', () => {
  sides(s => { const ex = s*.062, ey = .010; decal(gon(ex, ey, .049, .036, 8, Math.PI/8), .0190, 'frame'); decal(gon(ex, ey, .042, .029, 8, Math.PI/8), .0215, 'lens'); decal([[ex-.022, ey+.004], [ex-.010, ey+.004], [ex+.004, ey+.021], [ex-.008, ey+.021]], .0230, 'glint');
    add(hd, box(.010, .014, .150), 'frame', { rot:[0, -s*.27, 0], at:[s*.139, .016, .064] }); });
  add(hd, box(.040, .010, .014), 'frame', { at:[0, .020, face(0, .02)+.020] });
});
part('earring', () => add(hd, new THREE.OctahedronGeometry(.014), 'gem', { at:[.170, -.050, -.004] }));
part('chain', () => { const n = 14; for (let i = 0; i < n; i++) { const a = -1.9+3.8*i/(n-1); add(j.chest, new THREE.OctahedronGeometry(.0125), 'chain', { at:[Math.sin(a)*.098, .555-Math.max(0, Math.cos(a))*.055, Math.cos(a)*.098+.012] }); }
  add(j.chest, new THREE.CylinderGeometry(.024, .024, .012, 6), 'chain', { rot:[Math.PI/2-.25, 0, 0], at:[0, .478, .142] }); });
part('wristbands', () => sides((s, S) => add(j['elbow'+S], loft([[-.215,.036,.033],[-.165,.042,.038]], 8), 'wristbands')));
part('captain', () => { add(j.armR, loft([[-.128,.082,.086],[-.070,.081,.086]], 8, .85), 'captain'); add(j.armR, box(.008, .034, .030), 'captainMark', { at:[.083, -.099, 0] }); });

// ---------- contact shading, baked per corner in the standing pose ----------
// Rays from every corner of every face. Where they meet another part nearby (under the
// chin, inside a sleeve, below the hair) the game deepens the colour toward a warm shadow.
applyPose(j, 'idle', 0); root.updateMatrixWorld(true);
const RAYS = Array.from({ length:18 }, (_, i) => { const u = (i+.5)/18, r = Math.sqrt(u), a = i*2.39996; return [r*Math.cos(a), r*Math.sin(a), Math.sqrt(1-u)]; });
function bake(targets, around) {
  const nm = new THREE.Matrix3(), FAR = .20, CELL = .1, grid = new Map(), key = (x, y, z) => (x+64)*16384+(y+64)*128+(z+64);
  for (const f of new Set([...targets, ...around])) { f.w = f.v.map(p => p.clone().applyMatrix4(f.j.matrixWorld)); f.wn = f.n.clone().applyMatrix3(nm.getNormalMatrix(f.j.matrixWorld)).normalize(); f.o = f.w[0].clone().add(f.w[1]).add(f.w[2]).divideScalar(3);
    const k = key(...f.o.toArray().map(q => Math.floor(q/CELL))); if (f.j !== j.lids) (grid.get(k) || grid.set(k, []).get(k)).push(f); }
  const t = V(0,0,0), u = V(0,0,0), o = V(0,0,0), d = V(0,0,0);
  for (const f of targets) {
    f.ao = [1, 1, 1]; if (f.j === j.lids) continue;
    const [cx, cy, cz] = f.o.toArray().map(q => Math.floor(q/CELL)), T = [];
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) for (const q of grid.get(key(cx+x, cy+y, cz+z)) || []) {
      if (q === f || f.wn.dot(t.copy(q.w[0]).sub(f.o)) < 1e-4 && f.wn.dot(t.copy(q.w[1]).sub(f.o)) < 1e-4 && f.wn.dot(t.copy(q.w[2]).sub(f.o)) < 1e-4) continue;
      T.push(q); }
    if (!T.length) continue;
    t.set(Math.abs(f.wn.x) > .8 ? 0 : 1, Math.abs(f.wn.x) > .8 ? 1 : 0, 0).cross(f.wn).normalize(); u.copy(f.wn).cross(t);
    for (let i = 0; i < 3; i++) {
      o.copy(f.w[i]).lerp(f.o, .12).addScaledVector(f.wn, .0025); let occ = 0;
      for (const r of RAYS) { d.set(0, 0, 0).addScaledVector(t, r[0]).addScaledVector(u, r[1]).addScaledVector(f.wn, r[2]); let best = FAR;
        for (const q of T) { const dn = d.dot(q.wn); if (dn > -.02) continue;                        // only surfaces that face the ray block it
          const h = ((q.w[0].x-o.x)*q.wn.x+(q.w[0].y-o.y)*q.wn.y+(q.w[0].z-o.z)*q.wn.z)/dn; if (h <= 0 || h >= best) continue;
          const px = o.x+d.x*h, py = o.y+d.y*h, pz = o.z+d.z*h; let ok = true;
          for (let e = 0; e < 3 && ok; e++) { const A = q.w[e], B = q.w[(e+1)%3], ex = B.x-A.x, ey = B.y-A.y, ez = B.z-A.z, vx = px-A.x, vy = py-A.y, vz = pz-A.z;
            ok = (ey*vz-ez*vy)*q.wn.x+(ez*vx-ex*vz)*q.wn.y+(ex*vy-ey*vx)*q.wn.z >= -1e-7; }
          if (ok) best = h; }
        occ += 1-best/FAR; }
      f.ao[i] = 1-Math.min(1, occ/RAYS.length*1.35);
    }
  }
  return Uint8Array.from(targets.flatMap(f => f.ao.map(a => Math.round(a*255))));
}

// ---------- write ----------
const names = Object.keys(parts), index = {}, ao = {}, chunks = []; let at = 0, tri = 0;
const push = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = at; chunks.push(b); at += b.length; if (at%2) { chunks.push(Buffer.alloc(1)); at++; } return o; };
const all = names.flatMap(n => { index[n] = [tri, parts[n].length]; tri += parts[n].length; return parts[n]; });
const JN = JOINTS.map(q => q[0]), jointOf = new Map(JN.map((n, i) => [j[n], i]));
const layout = { pos: push(Int16Array.from(all.flatMap(f => f.v.flatMap(p => p.toArray().map(q => Math.round(q*20000)))))), joint: push(Uint8Array.from(all.map(f => jointOf.get(f.j)))), slot: push(Uint8Array.from(all.map(f => SLOTS.indexOf(f.slot)))), tone: push(Int8Array.from(all.map(f => Math.round(f.tone*500)))) };
// the body and face are shaded once per hairstyle, everything else on its own
for (const s of STYLES) { const h = parts['hair_'+s], ctx = [...base, ...parts.hands, ...h]; ao['base_'+s] = push(bake(base, ctx)); if (h.length) ao['hair_'+s] = push(bake(h, ctx)); }
for (const n of names) if (n !== 'base' && !n.startsWith('hair_')) ao[n] = push(bake(parts[n], [...base, ...(n === 'hands' || n === 'gloves' ? [] : parts.hands), ...parts[n]]));
let head = Buffer.from(JSON.stringify({ slots:SLOTS, tris:tri, index, layout, ao })); while (head.length%2) head = Buffer.concat([head, Buffer.from(' ')]);
const size = Buffer.alloc(4); size.writeUInt32LE(head.length);
writeFileSync(new URL('../models/players.bin', import.meta.url), Buffer.concat([size, head, ...chunks]));
console.log(tri, 'triangles', Object.fromEntries(names.map(n => [n, parts[n].length])), 4+head.length+at, 'bytes');
