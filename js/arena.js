// ===== The 3D world around the players =====
// Low-poly pitch, goals, crowd and stadiums for the same renderer and style as js/lowpoly.js.
// World units are metres: x runs across the pitch (0 is the middle), z along it (0 is the goal
// line you attack, positive toward the viewer), y is up. So pitch (px, py) is (px-34, 0, py).
import * as THREE from "./vendor/three.module.min.js";

const HW = 34, L = 105, TAU = Math.PI*2;
const rand = seed=>()=>{ seed = (seed+0x6d2b79f5)|0; let t = Math.imul(seed^(seed>>>15), 1|seed); t = (t+Math.imul(t^(t>>>7), 61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; };

export const STADIUMS = {
  local:   { name:"המגרש השכונתי", sky:["#58aef0", "#d8f0ff"], haze:"#cfe8f5", sun:"#fff0d2", sunAt:[-30, 52, 46], power:3.2 },
  classic: { name:"האצטדיון הקלאסי", sky:["#4ea4ec", "#dff2ff"], haze:"#d5eaf6", sun:"#ffedcc", sunAt:[-34, 58, 44], power:3.2 },
  sea:     { name:"אצטדיון החוף", sky:["#4a86d8", "#ffd3a0"], haze:"#ffd9b0", sun:"#ffd8a6", sunAt:[-58, 34, 30], power:3.7 },
  bowl:    { name:"הארנה הגדולה", sky:["#3f9bea", "#e4f5ff"], haze:"#d9ecf8", sun:"#fff1d8", sunAt:[-26, 62, 40], power:3.2 },
  night:   { name:"הארנה בלילה", sky:["#0a1238", "#2c4a8c"], haze:"#22386e", sun:"#eaf2ff", sunAt:[-24, 60, 48], power:3.5, night:true },
};

// ---------- geometry collector: flat-shaded faces, each in its own slightly different tone ----------
class Build{
  constructor(seed = 1){ this.p = []; this.c = []; this.r = rand(seed); this.cache = new Map(); }
  rgb(c){ let v = this.cache.get(c); if(!v){ const q = new THREE.Color(c); this.cache.set(c, v = [q.r, q.g, q.b]); } return v; }
  tri(a, b, c, col, vary = .05){ if(this.keep && !this.keep((a[0]+b[0]+c[0])/3, (a[2]+b[2]+c[2])/3)) return; const q = this.rgb(col), k = 1+(this.r()-.5)*2*vary; this.p.push(...a, ...b, ...c); for(let i=0;i<3;i++) this.c.push(q[0]*k, q[1]*k, q[2]*k); }
  quad(a, b, c, d, col, vary){ this.tri(a, b, c, col, vary); this.tri(a, c, d, col, vary); }
  geo(g, col, { at = [0,0,0], rot, scale, vary = .06 } = {}){
    g = g.index ? g.toNonIndexed() : g;
    if(scale) g.scale(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
    if(rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, "YXZ")));
    const p = g.attributes.position.array;
    for(let i=0;i<p.length;i+=9){ const v = k=>[p[i+k]+at[0], p[i+k+1]+at[1], p[i+k+2]+at[2]]; this.tri(v(0), v(3), v(6), col, vary); }
  }
  box(x, y, z, w, h, d, col, o = {}){ this.geo(new THREE.BoxGeometry(w, h, d), col, { ...o, at:[x, y+h/2, z] }); }
  // a beam between two points
  bar(a, b, r, col, n = 5){ const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), n).toNonIndexed();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); this.geo(g, col, { at:A.add(B).multiplyScalar(.5).toArray(), vary:.03 }); }
  mesh(mat, { cast = true, receive = true } = {}){
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = receive; return m;
  }
}
const std = o=> new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.82, side:THREE.DoubleSide, ...o });

// ---------- paths a stand follows: nodes with an outward direction ----------
function line(x0, z0, x1, z1, nx, nz, step = 4){ const n = Math.max(1, Math.round(Math.hypot(x1-x0, z1-z0)/step)); return Array.from({ length:n+1 }, (_, i)=>({ x:x0+(x1-x0)*i/n, z:z0+(z1-z0)*i/n, nx, nz })); }
function ring(hx, z0, z1, r, step = 5, seg = 7){
  const out = [], arc = (cx, cz, a0)=>{ for(let i=0;i<=seg;i++){ const a = a0+Math.PI/2*i/seg; out.push({ x:cx+Math.cos(a)*r, z:cz+Math.sin(a)*r, nx:Math.cos(a), nz:Math.sin(a) }); } };
  const mid = (a)=> out.push(...a.slice(1, -1));
  arc(hx-r, z1-r, 0); mid(line(hx-r, z1, -hx+r, z1, 0, 1, step)); arc(-hx+r, z1-r, Math.PI/2); mid(line(-hx, z1-r, -hx, z0+r, -1, 0, step));
  arc(-hx+r, z0+r, Math.PI); mid(line(-hx+r, z0, hx-r, z0, 0, -1, step)); arc(hx-r, z0+r, Math.PI*1.5); mid(line(hx, z0+r, hx, z1-r, 1, 0, step));
  out.push({ ...out[0] }); return out;
}
const pt = (n, d, h)=>[n.x+n.nx*d, h, n.z+n.nz*d];
// sweep a cross-section (points [out, up]) along a path; pleat lifts every other node
function sweep(B, path, prof, col, { vary = .05, pleat = 0, caps = false } = {}){
  const H = (i, k)=> prof[k][1]+(pleat && i%2 ? pleat*(prof[k][2] ?? 1) : 0);
  for(let i=0;i<path.length-1;i++) for(let k=0;k<prof.length-1;k++) B.quad(pt(path[i], prof[k][0], H(i, k)), pt(path[i+1], prof[k][0], H(i+1, k)), pt(path[i+1], prof[k+1][0], H(i+1, k+1)), pt(path[i], prof[k+1][0], H(i, k+1)), typeof col==="function" ? col(k, i) : col, vary);
  if(caps) for(const n of [path[0], path[path.length-1]]) for(let k=1;k<prof.length-1;k++) B.tri(pt(n, ...prof[0]), pt(n, ...prof[k]), pt(n, ...prof[k+1]), typeof caps==="string" ? caps : "#aab0b8", vary);
}

// ---------- crowd ----------
class Crowd{
  // seen(x, z): in the game only the fans a camera can see are made
  constructor(kits, seen, seed = 5){ this.seen = seen; this.r = rand(seed); this.kits = kits; this.list = []; }
  // rows of fans on a tier; fill 0..1
  seat(path, d, h, fill, away){
    let run = 0;
    for(let i=0;i<path.length-1;i++){
      const a = pt(path[i], d, h), b = pt(path[i+1], d, h), len = Math.hypot(b[0]-a[0], b[2]-a[2]), n = Math.floor(len/.74);
      for(let k=0;k<n;k++){
        const u = (k+.5+(this.r()-.5)*.25)/n; run += len/n;
        if(run%15 < 1.3 || this.r() > fill) continue;               // aisles and empty seats
        const x = a[0]+(b[0]-a[0])*u, z = a[2]+(b[2]-a[2])*u, nx = path[i].nx+(path[i+1].nx-path[i].nx)*u, nz = path[i].nz+(path[i+1].nz-path[i].nz)*u;
        if(this.seen && !this.seen(x, z)) continue;
        this.list.push({ x, y:h, z, yaw:Math.atan2(-nx, -nz)+(this.r()-.5)*.5, away: away && away(x, z) });
      }
    }
  }
  // light: fewer faces per fan. part 0 or 1 is every other fan, so the two halves can move apart
  meshes(mat, light, part){
    const list = part==null ? this.list : this.list.filter((_, i)=> i%2===part), n = list.length, r = this.r, B = new Build(3), g = new THREE.Group();
    const torso = new THREE.CylinderGeometry(.17, .25, .62, light ? 4 : 6, 1, light).toNonIndexed(); torso.scale(1.12, 1, .75); torso.translate(0, .42, 0);
    const arms = new Build(4); for(const s of [-1, 1]) arms.bar([s*.2, .66, 0], [s*.36, 1.24, .08], .055, "#ffffff", light ? 3 : 4);
    const head = new THREE.IcosahedronGeometry(.165, 0); head.translate(0, .92, .01);
    let hair = new THREE.IcosahedronGeometry(.178, 0);
    if(light){ // only the top half of the hair can be seen
      const a = hair.attributes.position.array, keep = []; for(let i=0;i<a.length;i+=9) if(a[i+1]+a[i+4]+a[i+7] > .02) keep.push(...a.slice(i, i+9));
      hair = new THREE.BufferGeometry(); hair.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3)); }
    hair.scale(1, .8, 1); hair.translate(0, .985, -.035);
    const make = (geo, count)=>{ if(!geo.attributes.normal) geo.computeVertexNormals(); const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count)); m.count = count; m.receiveShadow = true; m.frustumCulled = false; g.add(m); return m; };
    const up = list.map(()=> r() < .2), flat = q=>{ const f = q.index ? q.toNonIndexed() : q; f.computeVertexNormals(); return f; };
    const bodies = make(flat(torso), n), heads = make(flat(head), n), hairs = make(flat(hair), n), raised = make(arms.mesh(mat).geometry.deleteAttribute("color"), up.filter(Boolean).length);
    const o = new THREE.Object3D(), c = new THREE.Color(), skin = ["#f2caa4", "#e3a97f", "#c0864f", "#8a5530", "#5a3822"], hc = ["#2a2019", "#4a3021", "#1e1611", "#7a5230", "#c99a4a", "#9a9a9a"];
    const pick = a=> a[(r()*a.length)|0]; let u = 0;
    list.forEach((f, i)=>{
      const k = f.away ? this.kits.away : this.kits.home, s = .92+r()*.2, tone = .82+r()*.26;
      const shirt = r() < .62 ? (r() < .8 ? k.shirt : k.trim) : pick(["#ffffff", "#e8e8ea", "#30343c", "#4d6b8f", "#c9c2b4", "#7b3b3b"]);
      o.position.set(f.x, f.y+(up[i] ? .1 : 0), f.z); o.rotation.set(0, f.yaw, 0); o.scale.setScalar(s); o.updateMatrix();
      const sk = pick(skin); bodies.setMatrixAt(i, o.matrix); bodies.setColorAt(i, c.set(shirt).multiplyScalar(tone)); heads.setMatrixAt(i, o.matrix); heads.setColorAt(i, c.set(sk)); hairs.setMatrixAt(i, o.matrix); hairs.setColorAt(i, c.set(r() < .16 ? k.shirt : pick(hc)));
      if(up[i]){ raised.setMatrixAt(u, o.matrix); raised.setColorAt(u++, c.set(sk)); }
    });
    return g;
  }
}

// ---------- pitch ----------
function pitch(group, r, mat, light){
  const B = new Build(11), A = "#74b83c", D = "#5da531", edge = "#3f9322";
  const cell = 1.75, x0 = -HW-7, nx = Math.ceil((HW*2+14)/cell), z0 = -5.25*2, nz = Math.ceil((L+21)/cell);
  const P = []; for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++) P.push([x0+i*cell+(i%nx ? (r()-.5)*.9 : 0), 0, z0+j*cell+(j%3 ? (r()-.5)*.8 : 0)]);
  for(let j=0;j<nz;j++) for(let i=0;i<nx;i++){
    const q = j*(nx+1)+i, a = P[q], b = P[q+1], c = P[q+nx+2], d = P[q+nx+1], col = Math.floor(j/3)%2 ? A : D;
    if(r() < .5) B.quad(a, b, c, d, col, .075); else { B.tri(a, b, d, col, .075); B.tri(b, c, d, col, .075); }
  }
  group.add(B.mesh(mat, { cast:false }));
  // worn grass in the goal mouths and on the spots
  const worn = new Build(12); for(const [x, z, w, d] of [[0, 1.6, 4.6, 1.5], [0, 11, .9, .7], [0, L-1.6, 4.6, 1.5], [0, L-11, .9, .7]]) for(let i=0;i<9;i++){ const a = i/9*TAU, b = (i+1)/9*TAU, k = .8+r()*.35; worn.tri([x, .006, z], [x+Math.cos(b)*w*k, .006, z+Math.sin(b)*d*k], [x+Math.cos(a)*w*k, .006, z+Math.sin(a)*d*k], "#8fb95a", .06); }
  group.add(worn.mesh(std({ transparent:true, opacity:.55, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1 }), { cast:false }));
  // chalk
  const C = new Build(13), w = .075, h = .014, white = "#fbfdf6";
  const bar = (a, b, c, d)=> C.quad([a-w, h, b-w], [c+w, h, b-w], [c+w, h, d+w], [a-w, h, d+w], white, .01);
  const box = (a, b, c, d)=>{ bar(a, b, c, b); bar(a, d, c, d); bar(a, b, a, d); bar(c, b, c, d); };
  const arc = (x, z, R, a0, a1)=>{ const n = Math.ceil(R*(a1-a0)*2.2)+6, q = (i, s)=>{ const a = a0+(a1-a0)*i/n; return [x+Math.cos(a)*s, h, z+Math.sin(a)*s]; }; for(let i=0;i<n;i++) C.quad(q(i, R-w), q(i, R+w), q(i+1, R+w), q(i+1, R-w), white, .01); };
  box(-HW, 0, HW, L); bar(-HW, L/2, HW, L/2); arc(0, L/2, 9.15, 0, TAU); arc(0, L/2, .16, 0, TAU);
  const a = Math.asin(5.5/9.15);
  box(-20.16, 0, 20.16, 16.5); box(-9.16, 0, 9.16, 5.5); arc(0, 11, 9.15, a, Math.PI-a); arc(0, 11, .12, 0, TAU);
  box(-20.16, L-16.5, 20.16, L); box(-9.16, L-5.5, 9.16, L); arc(0, L-11, 9.15, Math.PI+a, TAU-a); arc(0, L-11, .12, 0, TAU);
  arc(-HW, 0, 1, 0, Math.PI/2); arc(HW, 0, 1, Math.PI/2, Math.PI); arc(HW, L, 1, Math.PI, Math.PI*1.5); arc(-HW, L, 1, Math.PI*1.5, TAU);
  group.add(C.mesh(std({ roughness:.95, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2 }), { cast:false }));
  // tufts catch the light and break up the flat ground
  // three thin blades fanning out, lit like the ground they stand on
  const blade = new THREE.BufferGeometry(), bp = []; for(const [a, tilt, h] of [[0, .07, .15], [2.1, .09, .12], [4.2, .05, .17]]){ const s = Math.sin(a), q = Math.cos(a); const l = [-q*.018, 0, s*.018], r2 = [q*.018, 0, -s*.018], t = [s*tilt, h, q*tilt]; bp.push(...l, ...r2, ...t, ...r2, ...l, ...t); }   // both sides, so neither goes dark
  blade.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3)); blade.setAttribute("normal", new THREE.Float32BufferAttribute(bp.map((_, i)=> i%3===1 ? 1 : 0), 3));
  const n = light ? 6500 : 22000, T = new THREE.InstancedMesh(blade, new THREE.MeshLambertMaterial(), n), o = new THREE.Object3D(), c = new THREE.Color();
  for(let i=0;i<n;i++){ const x = (r()-.5)*(HW*2+12), z = -9+r()*(light ? 50 : 62); o.position.set(x, 0, z); o.rotation.set((r()-.5)*.7, r()*TAU, (r()-.5)*.7); o.scale.set(1+r(), .5+r()*.75, 1+r()); o.updateMatrix(); T.setMatrixAt(i, o.matrix); T.setColorAt(i, c.set(Math.floor((z-z0)/5.25)%2 ? A : D).multiplyScalar(1+r()*.3)); }
  T.receiveShadow = true; group.add(T);
}

// ---------- goal, ball, flags ----------
export function makeGoal(){
  const g = new THREE.Group(), B = new Build(21), x = 3.66, h = 2.44, d = 2.2, top = .9, w = "#ffffff";
  B.bar([-x, 0, 0], [-x, h, 0], .105, w, 8); B.bar([x, 0, 0], [x, h, 0], .105, w, 8); B.bar([-x-.08, h, 0], [x+.08, h, 0], .105, w, 8);
  for(const s of [-1, 1]){ B.bar([s*x, h, 0], [s*x, h-.12, -top], .04, "#d5dae0"); B.bar([s*x, h-.12, -top], [s*x, 0, -d], .04, "#d5dae0"); B.bar([s*x, .03, 0], [s*x, .03, -d], .04, "#d5dae0"); }
  B.bar([-x, .03, -d], [x, .03, -d], .04, "#d5dae0"); g.add(B.mesh(std({ roughness:.35 })));
  const p = [], face = (o, u, v, nu, nv, sag)=>{ const q = (i, k)=>{ const a = i/nu, b = k/nv, s = sag*Math.sin(Math.PI*a)*Math.sin(Math.PI*b); return [0, 1, 2].map(m=> o[m]+u[m]*a+v[m]*b+(m===2 ? -s : m===1 ? -s*.4 : 0)); };
    for(let i=0;i<nu;i++) for(let k=0;k<nv;k++){ if((i+k)%2) p.push(...q(i, k), ...q(i+1, k+1)); else p.push(...q(i+1, k), ...q(i, k+1)); } };
  face([-x, 0, -d], [2*x, 0, 0], [0, h-.12, d-top], 44, 16, .22); face([-x, h, 0], [2*x, 0, 0], [0, -.12, -top], 44, 6, .05);
  for(const s of [-1, 1]){ face([s*x, 0, 0], [0, 0, -d], [0, h-.12, 0], 1, 1, 0); p.length -= 6; for(let i=0;i<12;i++) for(let k=0;k<14;k++){ const lim = b=> -d+(d-top)*b, q = (a, b)=>[s*x, b*(h-.06), lim(b)*a], A = i/12, A1 = (i+1)/12, Q = k/14, Q1 = (k+1)/14; p.push(...((i+k)%2 ? [...q(A, Q), ...q(A1, Q1)] : [...q(A1, Q), ...q(A, Q1)])); } }
  const n = new THREE.BufferGeometry(); n.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.add(new THREE.LineSegments(n, new THREE.LineBasicMaterial({ color:"#ffffff", transparent:true, opacity:.85 })));
  g.net = g.children[1]; return g;
}
export function makeBall(r = .2){
  const g = new THREE.IcosahedronGeometry(r, 4), p = g.attributes.position, t = (1+Math.sqrt(5))/2, c = [], V = new THREE.Vector3(), q = new THREE.Vector3();
  const tips = []; for(const a of [-1, 1]) for(const b of [-t, t]) tips.push([0, a, b], [a, b, 0], [b, 0, a]); const T = tips.map(v=> new THREE.Vector3(...v).normalize());
  for(let i=0;i<p.count;i+=3){ q.set(0, 0, 0); for(let k=0;k<3;k++) q.add(V.fromBufferAttribute(p, i+k)); q.normalize(); const k = Math.max(...T.map(v=> v.dot(q))) > .945 ? .025 : .93; for(let m=0;m<9;m++) c.push(k); }
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, std({ roughness:.4 })); m.castShadow = true; return m;
}

// ---------- shared scenery ----------
const boardTex = new Map();
function boardMaterial(text, bg, glow){
  const key = text+bg+glow; if(boardTex.has(key)) return boardTex.get(key);
  const c = document.createElement("canvas"); c.width = 768; c.height = 96; const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 768, 96); g.fillStyle = "#fff"; g.font = 'italic 700 70px Oswald, "Arial Narrow", sans-serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 384, 53);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, roughness:.5, emissive:"#ffffff", emissiveMap:map, emissiveIntensity:glow }); boardTex.set(key, m); return m;
}
function boards(group, B, { gap = 4.2, colors = ["#c8161d", "#1d3fb8", "#10306e"], glow = .15 }){
  const T = ["STAR STRIKER", "MATCHDAY", "GOAL!"], len = 8.5;
  const run = (n, at, ry)=>{ for(let i=0;i<n;i++){ const [x, z] = at((i-(n-1)/2)*len); if(B.keep && !B.keep(x, z)) continue; const m = new THREE.Mesh(new THREE.PlaneGeometry(len-.12, 1.05), boardMaterial(T[i%3], colors[i%colors.length], glow)); m.position.set(x, .6, z); m.rotation.y = ry; m.receiveShadow = true; group.add(m);
      B.geo(new THREE.BoxGeometry(len-.06, 1.15, .16), "#23272f", { at:[x-Math.sin(ry)*.1, .59, z-Math.cos(ry)*.1], rot:[0, ry, 0], vary:.02 }); } };
  run(9, a=>[a, -gap], 0); run(9, a=>[a, L+gap], Math.PI); run(13, a=>[-HW-gap, L/2+a], Math.PI/2); run(13, a=>[HW+gap, L/2+a], -Math.PI/2);
}
function tree(B, x, z, s, kind, r, dim = c=>c){
  const g = dim(["#4f9a3a", "#5fae45", "#3f8436", "#74b04a"][(r()*4)|0]);
  if(kind==="cypress"){ B.bar([x, 0, z], [x, 1.2*s, z], .14*s, "#6b4a30"); B.geo(new THREE.ConeGeometry(.95*s, 3.4*s, 7), "#2f6b38", { at:[x, 2.6*s, z], rot:[0, r()*3, 0], vary:.14 }); B.geo(new THREE.ConeGeometry(.75*s, 3.4*s, 7), "#37783f", { at:[x, 4.5*s, z], rot:[0, r()*3, 0], vary:.14 }); return; }
  if(kind==="palm"){ let p = [x, 0, z]; const lx = (r()-.5)*.35*s, lz = (r()-.5)*.35*s; for(let i=0;i<6;i++){ const q = [p[0]+lx, p[1]+1.25*s, p[2]+lz]; B.bar(p, q, (.24-i*.02)*s, i%2 ? "#9a7448" : "#86623c", 6); p = q; }
    for(let i=0;i<10;i++){ const a = i/10*TAU+r()*.4, l = (2.5+r()*.6)*s, d = [Math.cos(a), Math.sin(a)], w = [-d[1]*.34*s, d[0]*.34*s], m = [p[0]+d[0]*l*.5, p[1]+.6*s, p[2]+d[1]*l*.5], e = [p[0]+d[0]*l, p[1]-.7*s, p[2]+d[1]*l], c = i%2 ? "#4c9a42" : "#3c8339"; B.tri(p, [m[0]+w[0], m[1]-.1*s, m[2]+w[1]], m, c, .1); B.tri(p, m, [m[0]-w[0], m[1]-.1*s, m[2]-w[1]], c, .1); B.tri(m, [m[0]+w[0], m[1]-.1*s, m[2]+w[1]], e, c, .1); B.tri(m, e, [m[0]-w[0], m[1]-.1*s, m[2]-w[1]], c, .1); }
    return; }
  B.bar([x, 0, z], [x, 2.2*s, z], .2*s, "#7a5637"); const blob = (dx, y, dz, k)=> B.geo(new THREE.IcosahedronGeometry(k*s, 1), g, { at:[x+dx*s, y*s, z+dz*s], rot:[r()*3, r()*3, 0], vary:.12 }); blob(0, 3.3, 0, 1.5); blob(.9, 2.8, .4, 1.0); blob(-.8, 2.9, -.3, 1.05);
}
function pylon(B, G, x, z, h, face, col = "#c3c9d1"){
  const w = 1.3, c = [[-w, -w], [w, -w], [w, w], [-w, w]], at = (q, y)=>{ const k = 1-.55*y/h; return [x+q[0]*k, y, z+q[1]*k]; };
  for(const q of c) B.bar(at(q, 0), at(q, h), .12, col, 4);
  for(let y=0;y<h-1;y+=h/9) for(let i=0;i<4;i++) B.bar(at(c[i], y), at(c[(i+1)%4], y+h/9), .06, col, 3);
  const p = new THREE.Matrix4().makeRotationY(face).setPosition(x, h, z), v = (a, b, d)=> new THREE.Vector3(a, b, d).applyMatrix4(p).toArray();
  B.geo(new THREE.BoxGeometry(5.4, 3.4, .4), "#3a4048", { at:[x, h+1.2, z], rot:[0, face, 0] });
  for(let i=0;i<5;i++) for(let k=0;k<3;k++) G.geo(new THREE.CylinderGeometry(.4, .4, .16, 8), "#fff8e0", { rot:[0, face, 0], at:v(-2.1+i*1.05, .15+k*1.05, .34), vary:0 });
}
function clouds(group, r, night){
  const B = new Build(31); for(let i=0;i<11;i++){ const a = -2.7+r()*2.3, d = 330+r()*90, x = Math.cos(a)*d, z = Math.sin(a)*d, y = 100+r()*95; for(let k=0;k<5;k++) B.geo(new THREE.IcosahedronGeometry(9+r()*11, 1), "#ffffff", { at:[x+(k-2)*15, y+r()*7, z+r()*12], scale:1, vary:.03 }); }
  const m = B.mesh(std({ fog:false, transparent:true, opacity:night ? .1 : .9, emissive:"#ffffff", emissiveIntensity:night ? 0 : .32 }), { cast:false, receive:false }); m.scale.y = .72; group.add(m);
}

// a tier of seats: steps the fans stand on, a wall in front
function tier(B, crowd, path, { d, h, rows, deep = .86, rise = .52, seat, wall = 1.2, wallCol = "#e8ebef", fill = .92, away }){
  sweep(B, path, [[d-.25, h-wall], [d-.25, h+.45], [d-.05, h+.45], [d-.05, h]], wallCol, { vary:.03 });
  for(let i=0;i<rows;i++){ const a = d+i*deep, y = h+i*rise; sweep(B, path, [[a-.05, y], [a+deep-.05, y], [a+deep-.05, y+rise]], k=> k ? seat : "#aeb4bd", { vary:.05 }); if(crowd) crowd.seat(path, a+deep*.55, y, fill, away); }
  return { d:d+rows*deep, h:h+rows*rise };
}
const support = (B, path, d, h, d1, h1, col, step = 1)=>{ for(let i=0;i<path.length;i+=step){ const n = path[i]; B.bar(pt(n, d1, 0), pt(n, d1, h1), .28, col, 5); B.bar(pt(n, d1, h1), pt(n, d, h), .16, col, 4); } };

// ---------- the four grounds ----------
const GROUNDS = {
  // corners open, brick walls, pitched roofs on columns, floodlight towers
  classic(S){
    const { B, G, crowd, kits, r } = S, club = kits.home.shirt, away = (x, z)=> x > 8 && z < 0;
    const roof = (path, d, h, front)=>{ sweep(B, path, [[front, h+1.6], [front, h+2.7], [d*.62+front*.38, h+4.4], [d+1.2, h+3.0], [d+1.2, h+2.3], [front, h+1.6]], k=> k===0 ? club : k===4 ? "#59616c" : "#7d8794", { vary:.06, caps:club });
      for(let i=0;i<path.length;i++) B.bar(pt(path[i], front+.2, h+1.7), pt(path[i], d+.8, h+2.35), .14, "#e6eaee", 4); support(B, path, d-1, h+2.4, d+.6, h+2.4, "#e6eaee", 2); };
    const brick = (path, d, h)=>{ sweep(B, path, [[d+1, 0], [d+1, h+2.4]], "#b5573c", { vary:.09 }); for(const n of path) B.geo(new THREE.BoxGeometry(.9, h+2.4, .9), "#e9ddc8", { at:pt(n, d+1.15, (h+2.4)/2), vary:.03 }); for(let i=0;i<path.length-1;i++){ const m = { x:(path[i].x+path[i+1].x)/2, z:(path[i].z+path[i+1].z)/2, nx:path[i].nx, nz:path[i].nz }; for(const y of [2.4, 6]) if(y < h) B.geo(new THREE.BoxGeometry(m.nx ? .2 : 1.7, 2, m.nx ? 1.7 : .2), "#3c4a5c", { at:pt(m, d+1.08, y) }); } };
    for(const z of [-1, 1]){ const p = line(-27, z<0 ? 0 : L, 27, z<0 ? 0 : L, 0, z, 4.5), e = tier(B, crowd, p, { d:7.5, h:1.5, rows:21, seat:club, away }); brick(p, e.d, e.h); roof(p, e.d, e.h, 10.5); }
    for(const x of [-1, 1]){ const p = line(x*HW, 3, x*HW, L-3, x, 0, 5.5), a = tier(B, crowd, p, { d:8, h:1.5, rows:13, seat:club, away }), b = tier(B, crowd, p, { d:a.d-1.4, h:a.h+2.7, rows:13, rise:.62, seat:kits.home.trim, wallCol:club, wall:1.3, away }); brick(p, b.d, b.h); roof(p, b.d, b.h, 11.5); }
    for(const [x, z, f] of [[-50, -17, .75], [50, -17, -.75], [-50, L+17, 2.4], [50, L+17, -2.4]]) pylon(B, G, x, z, 33, f);
    for(let i=0;i<70;i++){ const a = r()*TAU, d = 92+r()*70; tree(B, Math.cos(a)*d, L/2+Math.sin(a)*d*1.15, 1.6+r()*1.3, "round", r); }
    for(let i=0;i<34;i++){ const a = r()*TAU, d = 130+r()*60, x = Math.cos(a)*d, z = L/2+Math.sin(a)*d, w = 9+r()*8, h = 7+r()*7, c = ["#c96a4a", "#e2cfae", "#d7a878", "#b9c2c9"][(r()*4)|0]; B.box(x, 0, z, w, h, w*.8, c); B.geo(new THREE.ConeGeometry(w*.76, 4, 4), "#8e4433", { at:[x, h+2, z], rot:[0, Math.PI/4, 0], scale:[1, 1, 1] }); }
    return { extra:g=>{ for(const [x, z, ry] of [[-41, -17, .62], [41, -17, -.62]]) screen(g, B, kits, x, 11.5, z, ry, 10); } };
  },
  // one small stand, people on the grass bank, blocks of flats with water boilers on the roofs
  local(S){
    const { B, G, crowd, kits, r } = S, club = kits.home.shirt;
    const left = line(-HW, 18, -HW, 78, -1, 0, 5), a = tier(B, crowd, left, { d:8, h:1, rows:8, seat:club, fill:.75, wallCol:"#d9d3c4" });
    sweep(B, left, [[9, a.h+4.6], [9, a.h+5], [a.d+1.4, a.h+3.6], [a.d+1.4, a.h+3.3], [9, a.h+4.6]], (k, i)=> k===1 || k===3 ? (i%2 ? "#dfe5ea" : club) : club, { vary:.05, caps:"#c7ced6" }); support(B, left, 9.4, a.h+4.6, a.d+.9, a.h+3.4, "#eef1f4", 2); sweep(B, left, [[a.d+1, 0], [a.d+1, a.h+3.3]], "#e4d9c2", { vary:.05 });
    const end = line(-21, 0, 17, 0, 0, -1, 4); tier(B, crowd, end, { d:8, h:.7, rows:6, seat:"#3f6fb5", fill:.8, wallCol:"#cfd5db", rise:.55 });
    // grass bank on the right, with fans standing on it
    const bank = line(HW, -6, HW, L+6, 1, 0, 6); sweep(B, bank, [[8, 0], [13, 1.9], [19, 4.4], [27, 5.2], [40, 0]], "#6cae3e", { vary:.09 }); for(let i=0;i<4;i++) crowd.seat(bank, 11+i*2.1, 1.15+i*.86, .3);
    // fence
    const F = (p, h = 2.5)=>{ for(const n of p) B.bar(pt(n, 6.2, 0), pt(n, 6.2, h), .05, "#dfe4e8", 4); for(let i=0;i<p.length-1;i++) for(const y of [.1, h/2, h]) B.bar(pt(p[i], 6.2, y), pt(p[i+1], 6.2, y), .03, "#dfe4e8", 3); };
    F(line(-40, 0, 40, 0, 0, -1, 3)); F(line(HW, 0, HW, L, 1, 0, 3.5), 1.1);
    // flats
    const flat = (x, z, w, d, fl, col)=>{ const h = fl*3.1+1; B.box(x, 0, z, w, h, d, col, { vary:.03 }); B.box(x, h, z, w+.5, .5, d+.5, "#f1ece0", { vary:.02 });
      for(let f=0;f<fl;f++) for(let i=0;i<Math.floor(w/3.6);i++){ const wx = x-w/2+2+i*3.6, y = 1.5+f*3.1; B.box(wx, y, z+d/2, 1.5, 1.4, .12, r() < .25 ? "#ffe7a8" : "#4d6d8c", { vary:.1 }); if((i+f)%2){ B.box(wx, y-.5, z+d/2+.6, 2.5, .15, 1.2, "#efe9dc"); B.box(wx, y-.4, z+d/2+1.18, 2.5, .8, .08, ["#d9825b", "#e9e4d8", "#7fa7b8"][(r()*3)|0]); } }
      for(let i=0;i<Math.floor(w/3.4);i++){ const bx = x-w/2+1.8+i*3.4; B.geo(new THREE.CylinderGeometry(.42, .42, 1.5, 8), "#ffffff", { at:[bx, h+1.7, z-.6], rot:[0, 0, Math.PI/2], vary:.03 }); B.geo(new THREE.BoxGeometry(1.5, .08, 1.7), "#26364d", { at:[bx, h+1.05, z+.7], rot:[.6, 0, 0] }); B.box(bx, h+.5, z-.6, 1.2, .9, .1, "#9aa3ab"); } };
    const cols = ["#ead9b6", "#f0e4ca", "#dcc7a2", "#e8d2b8"]; let x = -78; while(x < 78){ const w = 13+((r()*3)|0)*3.6; flat(x+w/2, -46-r()*10, w, 12, 3+((r()*4)|0), cols[(r()*4)|0]); x += w+4+r()*5; } x = -110; while(x < 110){ const w = 16+r()*8; flat(x+w/2, -86-r()*8, w, 13, 6+((r()*4)|0), cols[(r()*4)|0]); x += w+7; }
    for(let i=0;i<5;i++) flat(-74-r()*8, 6+i*24, 15, 13, 3+((r()*3)|0), cols[i%4]);
    for(let i=0;i<11;i++) tree(B, -34+i*6.6+r()*2, -19-r()*4, 1.25+r()*.5, i%3===1 ? "round" : "cypress", r); for(let i=0;i<22;i++) tree(B, 66+r()*22, -20+i*7, 1.5+r(), r() < .5 ? "round" : "cypress", r); for(let i=0;i<9;i++) tree(B, -56, 10+i*9.5, 1.4+r()*.4, "cypress", r);
    for(const [px, pz, f] of [[-30, -10, .5], [30, -10, -.5], [-44, 90, 1.9], [47, 60, -1.6]]){ B.bar([px, 0, pz], [px, 14, pz], .2, "#b9c0c8", 6); B.geo(new THREE.BoxGeometry(3.4, 1.1, .4), "#3a4048", { at:[px, 14.3, pz], rot:[0, f, 0] }); for(const k of [-1.1, 0, 1.1]) G.geo(new THREE.CylinderGeometry(.4, .4, .12, 8).rotateX(Math.PI/2), "#fff6d8", { at:[px+Math.cos(f)*k+Math.sin(f)*.26, 14.3, pz-Math.sin(f)*k+Math.cos(f)*.26], vary:0 }); }
    // hills behind the town
    for(let i=0;i<12;i++) B.geo(new THREE.IcosahedronGeometry(46+r()*30, 1), "#8fb277", { at:[-240+i*44, -18, -205-r()*30], vary:.08 });
    return {};
  },
  // stone arches, sails for shade, and an open end onto the sea
  sea(S){
    const { B, G, group, crowd, kits, r } = S, club = kits.home.shirt, stone = "#eed9ae", stone2 = "#dcc190";
    const arches = (path, d, h, face)=>{ sweep(B, path, [[d, 0], [d, h], [d+1.6, h], [d+1.6, 0]], stone, { vary:.07, caps:stone }); for(let i=0;i<path.length-1;i++){ const m = { x:(path[i].x+path[i+1].x)/2, z:(path[i].z+path[i+1].z)/2, nx:path[i].nx, nz:path[i].nz }, w = Math.hypot(path[i+1].x-path[i].x, path[i+1].z-path[i].z)*.3, t = [-m.nz, m.nx], hh = h*.62;
        for(const dd of face){ const P = (a, y)=>{ const q = pt(m, dd, y); return [q[0]+t[0]*a, y, q[2]+t[1]*a]; }, pts = [P(-w, .2), P(-w, hh-w)]; for(let k=1;k<=7;k++){ const an = Math.PI-Math.PI*k/7; pts.push(P(Math.cos(an)*w, hh-w+Math.sin(an)*w)); } pts.push(P(w, .2)); for(let k=1;k<pts.length-1;k++) B.tri(pts[0], pts[k], pts[k+1], "#8d6f4c", .05); } } sweep(B, path, [[d-.25, h], [d-.25, h+.6], [d+1.9, h+.6], [d+1.9, h]], stone2, { vary:.06 }); };
    const end = line(-29, 0, 29, 0, 0, -1, 4.8), e = tier(B, crowd, end, { d:7.5, h:1.3, rows:8, seat:club, wallCol:stone, away:(x)=> x > 10 }); arches(end, e.d+.2, e.h+3.2, [e.d+.12, e.d+1.9]);
    const far = line(-29, L, 29, L, 0, 1, 4.8), fe = tier(B, crowd, far, { d:7.5, h:1.3, rows:16, seat:club, wallCol:stone }); arches(far, fe.d+.2, fe.h+1, [fe.d+1.9]);
    for(const x of [-1, 1]){ const p = line(x*HW, 2, x*HW, L-2, x, 0, 5.6), a = tier(B, crowd, p, { d:8, h:1.3, rows:19, seat:x<0 ? club : kits.home.trim, wallCol:stone }); arches(p, a.d+.2, a.h+1.2, [a.d+1.9]);
      // shade sails between masts
      for(let i=0;i<p.length-2;i+=2){ const A = p[i], C = p[i+2], M = p[i+1], hi = a.h+10, c = (i/2)%2 ? "#ffffff" : club; B.bar(pt(A, a.d+1, 0), pt(A, a.d+1, hi+.6), .22, "#f4f1ea", 6); B.bar(pt(A, a.d+1, hi+.5), pt(A, 12, hi-2.6), .09, "#f4f1ea", 4); const m1 = pt(M, (a.d+12)/2, hi-3.4); B.tri(pt(A, a.d+1, hi), pt(C, a.d+1, hi-1.6), m1, c, .04); B.tri(pt(A, 12, hi-3), m1, pt(C, 12, hi-3.8), c, .04); B.tri(pt(A, a.d+1, hi), m1, pt(A, 12, hi-3), c, .04); B.tri(pt(C, a.d+1, hi-1.6), pt(C, 12, hi-3.8), m1, c, .04); } }
    // promenade, beach, sea
    B.box(0, 0, -23, 170, .3, 9, "#ecd9b4"); for(let i=0;i<15;i++) tree(B, -63+i*9+r()*2, -23.5-r()*2, 1.35+r()*.35, "palm", r); for(let i=0;i<10;i++){ tree(B, -72-r()*6, 5+i*12, 1.4, "palm", r); tree(B, 72+r()*6, 5+i*12, 1.4, "palm", r); }
    const beach = line(-420, -27, 420, -27, 0, -1, 30); sweep(B, beach, [[0, .28], [16, -.4], [22, -1.4]], "#f3dfae", { vary:.03 });
    const W = new Build(41), n = 54, wz = i=> -43-Math.pow(i/n, 1.7)*620, H = (i, k)=> -.75+Math.sin(i*1.7+k*2.3)*.22; for(let i=0;i<n;i++) for(let k=0;k<44;k++){ const q = (a, b)=>[-560+b*25.5+(a%2)*9, H(a, b), wz(a)], c = i < 2 ? "#7fdcd2" : i < 7 ? "#3fb7c4" : i < 20 ? "#2795bd" : "#2a7fb2"; W.quad(q(i, k), q(i, k+1), q(i+1, k+1), q(i+1, k), c, .1); }
    const w = W.mesh(std({ roughness:.24, metalness:.05 }), { cast:false }); group.add(w);
    for(const [x, z, s] of [[-60, -120, 1.5], [26, -96, 1.2], [84, -170, 1.7], [-18, -210, 1.6]]){ B.geo(new THREE.ConeGeometry(1.5*s, 7*s, 4), "#ffffff", { at:[x, -.6, z], rot:[0, .4, Math.PI/2], scale:[.6, 1, 1] }); B.bar([x, 0, z], [x, 11*s, z], .1*s, "#8a6a48"); B.tri([x+.2, 1.2*s, z], [x+.2, 10.6*s, z], [x+4.6*s, 1.4*s, z+.8], "#ffffff", .02); B.tri([x-.2, 1.2*s, z], [x-.2, 9.2*s, z], [x-3.2*s, 1.3*s, z+.5], kits.home.shirt, .02); }
    // town on the hillsides
    for(let i=0;i<60;i++){ const s = r() < .5 ? -1 : 1, x = s*(95+r()*110), z = 0+r()*150, h = 4+r()*7, w = 8+r()*7; B.box(x, 0, z, w, h+(Math.abs(x)-90)*.12, w, ["#f7efdf", "#f2dcc0", "#e9c9a4", "#ffffff"][(r()*4)|0], { vary:.04 }); }
    for(const [x, z, f] of [[-46, -14, .7], [46, -14, -.7], [-46, L+14, 2.4], [46, L+14, -2.4]]) pylon(B, G, x, z, 27, f, "#f0ece2");
    return {};
  },
  // two rings of seats with no gaps, a light ribbon between them and a pleated white roof
  bowl(S){
    const { B, G, group, crowd, kits, night, dim } = S, club = kits.home.shirt, away = (x, z)=> x > 14 && z < 6;
    const p = ring(HW+8, -8, L+8, 13), a = tier(B, crowd, p, { d:0, h:1.6, rows:14, rise:.46, seat:club, wallCol:"#f2f4f7", away });
    sweep(B, p, [[a.d, a.h], [a.d, a.h+2.2]], "#2a303a"); const lw = new Build(51); sweep(lw, p, [[a.d-.9, a.h+2.1], [a.d-.9, a.h+3.1]], (k, i)=> i%4 < 2 ? club : "#ffffff", { vary:0 }); group.add(lw.mesh(new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide, toneMapped:true }), { cast:false, receive:false }));
    const b = tier(B, crowd, p, { d:a.d-.8, h:a.h+3.5, rows:17, rise:.62, seat:kits.home.trim, wall:.45, wallCol:"#f2f4f7", away });
    sweep(B, p, [[b.d, b.h], [b.d+.4, b.h+7.3]], "#3b434f"); 
    // roof: outer edge high and pleated, falling to a glass lip
    const top = b.h+5; sweep(B, p, [[b.d+2.4, top+2.4], [b.d*.62, top+4.6, .9], [b.d*.30, top+2.6, .5]], dim("#f7f9fb"), { vary:.035, pleat:1.5 }); const under = new Build(53); sweep(under, p, [[b.d+2.4, top+2.2], [b.d*.30, top+2.2]], "#b9c4d2", { vary:.03 }); group.add(under.mesh(std({ emissive:"#dfe8f5", emissiveIntensity:.3 })));
    const glass = new Build(52); sweep(glass, p, [[b.d*.30, top+2.4], [b.d*.12, top+1.8]], "#bfe3f5", { vary:.04 }); group.add(glass.mesh(std({ transparent:true, opacity:.55, roughness:.15 }), { cast:false }));
    for(let i=0;i<p.length-1;i+=2) B.bar(pt(p[i], b.d+1.2, 0), pt(p[i], b.d+2.4, top+3.6), .34, "#e8ecf0", 5);
    sweep(G, p, [[b.d*.30-.05, top+2.2], [b.d*.30-.05, top+2.75]], "#fffbe8", { vary:0 });
    // outside: leaning fins from white to club colour
    sweep(B, p, [[b.d+1.6, 0], [b.d+3.4, top*.36], [b.d+4, top*.7], [b.d+2.4, top+2.4]], (k, i)=> dim((i+k)%3===0 ? club : k===2 ? "#ffffff" : "#dfe5eb"), { vary:.05 });
    for(let i=0;i<90;i++){ const t = S.r()*TAU, d = 105+S.r()*70; tree(B, Math.cos(t)*d, L/2+Math.sin(t)*d*1.2, 1.5+S.r()*1.1, "round", S.r, dim); }
    for(let i=0;i<44;i++){ const t = S.r()*TAU, d = 190+S.r()*90, w = 14+S.r()*12, h = 14+S.r()*46; const X = Math.cos(t)*d, Zz = L/2+Math.sin(t)*d; B.box(X, 0, Zz, w, h, w, dim(["#a9bfd2", "#c4d2de", "#93aec6", "#dbe3ea"][(S.r()*4)|0]));
      if(night) for(let y=3;y<h-2;y+=3.4) for(let k=-1;k<=1;k++){ if(S.r() < .55) G.box(X+k*w*.28, y, Zz+w/2+.1, w*.16, 1.5, .1, S.r() < .7 ? "#ffd98a" : "#cfe4ff", { vary:.1 }); if(S.r() < .55) G.box(X+w/2+.1, y, Zz+k*w*.28, .1, 1.5, w*.16, "#ffd98a", { vary:.1 }); } }
    if(night){ // floodlights along the lip of the roof, each with its glow
      const c = document.createElement("canvas"); c.width = c.height = 64; const q = c.getContext("2d"), h = q.createRadialGradient(32, 32, 0, 32, 32, 32); h.addColorStop(0, "rgba(255,255,255,1)"); h.addColorStop(.18, "rgba(226,238,255,.6)"); h.addColorStop(1, "rgba(150,190,255,0)"); q.fillStyle = h; q.fillRect(0, 0, 64, 64);
      const glow = new THREE.SpriteMaterial({ map:new THREE.CanvasTexture(c), blending:THREE.AdditiveBlending, depthWrite:false, transparent:true, fog:false }); for(let i=0;i<p.length-1;i++){ const m = new THREE.Sprite(glow); m.position.set(...pt(p[i], b.d*.30-.4, top+2.3)); m.scale.setScalar(5.5); group.add(m); } }
    return { extra:g=>{ screen(g, B, kits, 0, top-3.9, -8-b.d*.42, 0, 15); } };
  },
};
// the big screen: group.userData.show(home, away, minute) writes the real score on it
function screen(group, B, kits, x, y, z, ry, w){
  const c = document.createElement("canvas"); c.width = 640; c.height = 256; const g = c.getContext("2d");
  const write = (home, away, minute)=>{
    g.fillStyle = "#0d1530"; g.fillRect(0, 0, 640, 256); g.fillStyle = kits.home.shirt; g.fillRect(0, 0, 190, 256); g.fillStyle = kits.away.shirt; g.fillRect(450, 0, 190, 256);
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "ltr"; g.font = "700 130px Oswald, Rubik, sans-serif"; g.strokeStyle = "rgba(0,0,0,.45)"; g.lineWidth = 14;
    for(const [v, X] of [[home, 95], [away, 545]]){ g.strokeText(v, X, 134); g.fillText(v, X, 134); }
    g.font = "700 96px Oswald, Rubik, sans-serif"; g.fillText(minute+"'", 320, 104); g.font = "700 34px Oswald, sans-serif"; g.fillStyle = "#ffe13a"; g.fillText("STAR STRIKER", 320, 196);
  };
  write(0, 0, 1);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w*.4), new THREE.MeshBasicMaterial({ map })); m.position.set(x, y, z); m.rotation.y = ry; group.add(m);
  const more = group.userData.show; group.userData.show = (...a)=>{ write(...a); map.needsUpdate = true; if(more) more(...a); };
  B.geo(new THREE.BoxGeometry(w+.7, w*.4+.7, .5), "#20252e", { at:[x-Math.sin(ry)*.32, y, z-Math.cos(ry)*.32], rot:[0, ry, 0] }); if(y < 15) for(const s of [-1, 1]) B.bar([x+Math.cos(ry)*s*w*.35, 0, z-Math.sin(ry)*s*w*.35-.4], [x+Math.cos(ry)*s*w*.35, y, z-Math.sin(ry)*s*w*.35-.4], .2, "#59616c", 5);
}

// Builds one ground: kits = { home, away } full strips. Returns { group, scene set-up, fans }.
export function buildArena(id, kits, gl, light = false){
  const look = STADIUMS[id], scene = new THREE.Scene(), group = new THREE.Group(), r = rand(77), B = new Build(7), G = new Build(8), mat = std();
  // the match cameras look at the goal end or across the pitch from the right, never back up it
  const crowd = new Crowd(kits, light && ((x, z)=> z < 1 || (x < 0 ? z < 46 : z < 14)));
  if(light) B.keep = G.keep = (x, z)=> z < 1 || (x < 36 ? z < 80 : z < 34);
  const night = new THREE.Color("#0a1230"), dim = c=> look.night ? "#"+new THREE.Color(c).lerp(night, .8).getHexString() : c;
  pitch(group, r, mat, light);
  const g = new Build(9), base = id==="sea" ? "#e6cf9f" : id==="local" ? "#8fb35a" : "#9aa3ab";
  g.quad([-420, -.06, id==="sea" ? -27 : -420], [420, -.06, id==="sea" ? -27 : -420], [420, -.06, 420], [-420, -.06, 420], id==="sea" ? "#d9c08d" : id==="local" ? "#9aba63" : dim("#8db35c"), .02);
  g.quad([-62, -.03, -34], [62, -.03, -34], [62, -.03, L+34], [-62, -.03, L+34], dim(base), .02); group.add(g.mesh(mat, { cast:false }));
  const out = GROUNDS[id==="night" ? "bowl" : id]({ B, G, group, crowd, kits, r, night:look.night, dim });
  boards(group, B, { glow: look.night ? .7 : .18 });
  // corner flags and the dugouts
  for(const x of [-HW, HW]) for(const z of [0, L]){ B.bar([x, 0, z], [x, 1.6, z], .035, "#ffffff", 5); B.tri([x, 1.6, z], [x, 1.1, z], [x+.75, 1.38, z+.12], "#ff3b30", .02); }
  for(const z of [L/2-9, L/2+9]){ B.box(-HW-3.2, 0, z, 1.6, .5, 7, kits.home.shirt); sweep(B, line(-HW, z-3.6, -HW, z+3.6, -1, 0, 2), [[2, 2.1], [3.6, 2.2], [4.1, 0]], "#dfe9f0", { vary:.03, caps:"#c6d2db" }); }
  if(out.extra) out.extra(group);
  // under floodlights the stands sit in the dark and the pitch shines
  const solid = B.mesh(look.night ? std({ color:"#6f7db4" }) : mat), fanMat = new THREE.MeshStandardMaterial({ roughness:.85, side:THREE.DoubleSide, color:look.night ? "#7c89bd" : "#ffffff" }), fanGroups = light ? [crowd.meshes(fanMat, true, 0), crowd.meshes(fanMat, true, 1)] : [crowd.meshes(fanMat)];
  group.add(solid, ...fanGroups);
  if(G.p.length) group.add(G.mesh(new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide, toneMapped:false }), { cast:false, receive:false }));
  clouds(group, r, look.night);
  let net = null; for(const back of light ? [false] : [false, true]){ const goal = makeGoal(); net = net || goal.net; if(back){ goal.position.z = L; goal.rotation.y = Math.PI; } group.add(goal); }
  scene.add(group);
  // sky, haze and light
  { const s = new THREE.SphereGeometry(900, 24, 24), p = s.attributes.position, c = [], a = new THREE.Color(), hi = new THREE.Color(look.sky[0]), lo = new THREE.Color(look.sky[1]); for(let i=0;i<p.count;i++){ const k = Math.min(1, Math.max(0, p.getY(i)/900*2.1)); a.copy(lo).lerp(hi, Math.pow(k, .75)); c.push(a.r, a.g, a.b); } s.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); const sky = new THREE.Mesh(s, new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.BackSide, fog:false, toneMapped:false })); scene.add(sky); }
  scene.fog = new THREE.Fog(look.haze, 120, look.night ? 520 : 620);
  const sun = new THREE.DirectionalLight(look.sun, look.power); sun.position.set(...look.sunAt).add(new THREE.Vector3(0, 0, light ? 16 : 20)); sun.target.position.set(0, 0, light ? 16 : 20); sun.castShadow = true;
  sun.shadow.mapSize.setScalar(light ? 2048 : 4096); const reach = light ? 34 : 58; Object.assign(sun.shadow.camera, { left:-reach, right:reach, top:reach, bottom:-reach, near:1, far:190 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; sun.shadow.radius = 2.5; scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(look.night ? "#8fb4ff" : "#a9dcff", look.night ? 1.6 : 1.1); rim.position.set(30, 26, -34); scene.add(rim);
  { const e = new THREE.Scene(), s = new THREE.SphereGeometry(10, 24, 16), p = s.attributes.position, c = [], a = new THREE.Color(), hi = new THREE.Color(look.night ? "#4a63a8" : look.sky[0]), mid = new THREE.Color(look.night ? "#8fa6d8" : "#fbf3e2"), low = new THREE.Color(look.night ? "#4c6b52" : "#a8ad78"); for(let i=0;i<p.count;i++){ const y = p.getY(i)/10; a.copy(mid).lerp(y>0 ? hi : low, Math.min(1, Math.abs(y)*1.8)); c.push(a.r, a.g, a.b); } s.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); e.add(new THREE.Mesh(s, new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.BackSide }))); const pm = new THREE.PMREMGenerator(gl); scene.environment = pm.fromScene(e, .03).texture; scene.environmentIntensity = look.night ? .55 : .72; pm.dispose(); }
  return { scene, group, sun, net, fanGroups, solid, fans:crowd.list.length, look };
}

// The game's camera: looks at (x, y) on the pitch with `zoom` px per metre there (see makeCamera in js/pitch.js).
export function gameCamera(W, H, { x, y, zoom, tilt = .56, screenY = .5 }){
  const D = 1.75*W/zoom, up = Math.sqrt(1-tilt*tilt), c = new THREE.PerspectiveCamera(2*Math.atan(H/2/(1.75*W))*180/Math.PI, W/H, .5, 1200);
  c.position.set(x-HW, D*tilt, y+D*up); c.lookAt(x-HW, 0, y); if(screenY!==.5) c.setViewOffset(W, H, 0, -(screenY-.5)*H, W, H); return c;
}
export { THREE };
