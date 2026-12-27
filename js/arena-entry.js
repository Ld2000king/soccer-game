// ===== The two entry-screen sets that are not a stadium =====
// buildTunnel: the players' tunnel, put into a stadium with its mouth at z.
// buildLocker: your place in the dressing room, a scene of its own.
import { THREE, makeBall } from "./arena.js";
import { ink as line } from "./ink.js";

const box = (parent, w, h, d, x, y, z, col, o = {})=>{ const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color:col, roughness:.85, flatShading:true, ...o })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

export function buildTunnel(z, stripe){
  const g = new THREE.Group();
  for(const s of [-1, 1]){ for(let i=0;i<7;i++) box(g, .5, 5.2, 1.46, s*1.72, 2.6, z+.75+i*1.5, i%2 ? "#222c4c" : "#1b2442"); box(g, .06, .4, 11, s*1.46, 1.5, z+5.4, stripe, { emissive:stripe, emissiveIntensity:.18 }); }
  for(let i=0;i<7;i++) box(g, 5.6, .5, 1.46, 0, 4.3, z+.75+i*1.5, i%2 ? "#18203a" : "#131a31");
  for(const s of [-1, 1]) box(g, 40, 14, .4, s*21.4, 7, z+.4, "#131a31"); box(g, 6, 12, .4, 0, 10, z+.4, "#131a31");   // the wall round the mouth, for wide screens
  box(g, 5, .08, 11, 0, .02, z+5.5, "#2a3350");
  const fill = new THREE.PointLight("#cfe0ff", 26, 9); fill.position.set(.6, 3.2, z+5.6); g.add(fill);
  const c = document.createElement("canvas"); c.width = c.height = 128; const q = c.getContext("2d"), r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(210,228,255,.75)"); r.addColorStop(1, "rgba(120,160,255,0)"); q.fillStyle = r; q.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map:new THREE.CanvasTexture(c), blending:THREE.AdditiveBlending, transparent:true, opacity:.5, depthWrite:false, fog:false })); glow.scale.set(15, 10, 1); glow.position.set(0, 5, z-10); g.add(glow);
  return g;
}

// text on a transparent plane; the font shrinks until the words fit
function lettering(w, h, px, lines){
  const c = document.createElement("canvas"); c.width = Math.round(w*px); c.height = Math.round(h*px); const q = c.getContext("2d"); q.textAlign = "center"; q.textBaseline = "alphabetic";
  for(const { text, font, size, y, color, rtl } of lines){ let s = size*px; q.direction = rtl ? "rtl" : "ltr"; q.fillStyle = color; do{ q.font = font.replace("$", s); s *= .94; }while(q.measureText(text).width > c.width*.96 && s > 8); q.fillText(text, c.width/2, y*px); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map;
}

export function buildLocker({ kit, look, name, ink }){
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#2a1a10");
  scene.add(new THREE.HemisphereLight("#ffe9c8", "#5a3a22", 1.7));
  const sun = new THREE.DirectionalLight("#fff4e0", 3); sun.position.set(-.5, 4.6, 8.5); sun.castShadow = true; sun.shadow.mapSize.setScalar(1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; Object.assign(sun.shadow.camera, { left:-5, right:5, top:5, bottom:-5 }); scene.add(sun);
  const wood = ["#a86f3d", "#9c6535", "#b27945", "#94602f"];
  for(let i=-14;i<23;i++) box(scene, .36, 5.6, .1, -1.48+i*.37, 2.4, -.62, wood[(i+16)*3%4]);
  for(const x of [-1.36, 1.36, -4.08, 4.08]) box(scene, .16, 5.6, 1.05, x, 2.4, -.1, "#8a572b");
  box(scene, 14, .12, .95, 0, 3.12, -.12, "#8a572b"); box(scene, 14, .2, 1.3, 0, .42, .1, "#b87f4a"); box(scene, 14, .4, 1, 0, .1, 0, "#6d4320"); box(scene, 16, .1, 6, 0, -.12, 2, "#4a4f5c");
  const steel = { metalness:.6, roughness:.3 }; box(scene, 2.56, .05, .05, 0, 2.86, 0, "#c9ced6", steel);
  // the shirt hangs from a point on the rail, so it can sway
  const hang = new THREE.Group(); hang.position.set(0, 2.86, 0); scene.add(hang);
  const s = new THREE.Shape(); [[-.3, .98], [-.62, .84], [-1.02, .3], [-.74, .06], [-.54, .3], [-.52, -.86], [.52, -.86], [.54, .3], [.74, .06], [1.02, .3], [.62, .84], [.3, .98], [.16, .93], [-.16, .93]].forEach((p, i)=> i ? s.lineTo(...p) : s.moveTo(...p));
  const shirt = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth:.12, bevelEnabled:true, bevelThickness:.07, bevelSize:.05, bevelSegments:1 }), new THREE.MeshStandardMaterial({ color:kit.shirt, roughness:.8, flatShading:true })); shirt.castShadow = shirt.receiveShadow = true; shirt.position.set(0, -1.08, -.06); hang.add(shirt);
  const print = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 1.9), new THREE.MeshStandardMaterial({ map:lettering(1.02, 1.9, 480, [{ text:name, font:"900 $px Rubik, Arial", size:.21, y:.4, color:ink, rtl:/[\u0590-\u05ff]/.test(name) }, { text:"10", font:"900 $px Rubik, Arial", size:.92, y:1.2, color:ink }]), transparent:true, roughness:.8, polygonOffset:true, polygonOffsetFactor:-2 })); print.position.set(0, .02, .195); shirt.add(print);
  const hem = new THREE.MeshStandardMaterial({ color:kit.trim, roughness:.8 }), edge = (w, x, y, r)=>{ const m = new THREE.Mesh(new THREE.BoxGeometry(w, .09, .27), hem); m.position.set(x, y, .06); m.rotation.z = r; shirt.add(m); }; edge(1.13, 0, -.85, 0); for(const k of [-1, 1]) edge(.4, k*.88, .17, k*.71);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(.09, .018, 6, 14, Math.PI*1.4), new THREE.MeshStandardMaterial({ color:"#d5dae0", ...steel })); hook.position.y = -.03; hang.add(hook);
  const ball = makeBall(.27); ball.position.set(.86, .79, .36); ball.rotation.set(.4, .5, .2); scene.add(ball);
  // your boots: a player of whom only the feet are drawn
  const wearer = window.LowPolyPlayers.makePlayer(kit, look, { num:10 }), cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), .75);
  wearer.pose({ size:1.9, pose:"idle", yaw:.5, x:-.62, y:.52, z:.34 }); const trim = m=>{ m = m.clone(); m.clippingPlanes = [cut]; if(m.uniforms){ m.uniforms.uPx = line.px; m.uniforms.uRes = line.res; } else m.side = THREE.DoubleSide; return m; };
  wearer.group.traverse(o=>{ if(o.material) o.material = Array.isArray(o.material) ? o.material.map(trim) : trim(o.material); }); scene.add(wearer.group);
  box(scene, 2.2, .46, .06, 0, 3.5, .34, "#2b4c86");
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .44), new THREE.MeshBasicMaterial({ map:lettering(2.2, .44, 290, [{ text:"STAR STRIKER", font:"900 $px Rubik, Arial", size:.29, y:.325, color:"#ffffff" }]), transparent:true })); sign.position.set(0, 3.5, .375); scene.add(sign);
  return { scene, hang };
}
