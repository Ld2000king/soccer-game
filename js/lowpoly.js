// ===== Low-poly 3D players =====
// Draws the players from models/players.bin with three.js and hands them to the 2D game as
// sprites. It has the same drawFigure / drawBust contract as js/comic.js and takes over by
// setting window.LowPolyPlayers once everything has loaded. Until then, or on a device
// without WebGL, js/pitch.js keeps drawing the comic players.
import * as THREE from "./vendor/three.module.min.js";
import { ink, inkMaterial, smooth } from "./ink.js";
import { JOINTS, makeSkeleton, applyPose, ground } from "./lowpoly-pose.js";

const TALL = 1.87;            // metres from the grass to the top of the head
const HALF = 1.6;             // half the height of the frame a player is rendered in
const LIVE = 620;             // sprites wider than this (previews) are rendered every frame, not kept
const KEEP_BYTES = 44e6;      // sprites kept, oldest dropped first
const TAU = Math.PI*2;

const MATTE = 1, GLOSS = 2, METAL = 3;
const KIND = { shirtPrint:0, boot:GLOSS, iris:GLOSS, pupil:GLOSS, lens:GLOSS, gem:METAL, chain:METAL };

const FACE = new Set(["brow", "eye", "iris", "pupil", "glint", "lip", "teeth", "lace", "stud", "captainMark", "shaved"]);   // drawn on the skin, no outline of their own

const hash = s=>{ let h = 7; for(let i=0;i<s.length;i++) h = (h*31+s.charCodeAt(i))|0; return Math.abs(h); };
const mixHex = (a, b, k)=> "#"+new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
const dark = (c, k)=> "#"+new THREE.Color(c).multiplyScalar(k).getHexString();
const near = (a, b)=>{ const A = new THREE.Color(a), B = new THREE.Color(b); return Math.abs(A.r-B.r)+Math.abs(A.g-B.g)+Math.abs(A.b-B.b) < .12; };

// a map that drops its oldest entries once they weigh too much
class Recent{
  constructor(limit, weigh, drop){ this.m = new Map(); this.limit = limit; this.weigh = weigh; this.dropped = drop; this.sum = 0; }
  get(k){ const v = this.m.get(k); if(v){ this.m.delete(k); this.m.set(k, v); } return v; }
  set(k, v){
    this.m.set(k, v); this.sum += this.weigh(v);
    for(const [q, old] of this.m){ if(this.sum <= this.limit || q===k) break; this.m.delete(q); this.sum -= this.weigh(old); if(this.dropped) this.dropped(old); }
    return v;
  }
}

async function start(){
  const buf = await fetch(new URL("../models/players.bin", import.meta.url)).then(r=>{ if(!r.ok) throw new Error("players.bin "+r.status); return r.arrayBuffer(); });
  const headLen = new DataView(buf).getUint32(0, true), model = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headLen))), at = 4+headLen, N = model.tris;
  const POS = new Int16Array(buf, at+model.layout.pos, N*9), JOINT = new Uint8Array(buf, at+model.layout.joint, N), SLOT = new Uint8Array(buf, at+model.layout.slot, N);
  const AO = (name, n)=> new Uint8Array(buf, at+model.ao[name], n*3);

  const canvas = document.createElement("canvas");
  const gl = new THREE.WebGLRenderer({ canvas, alpha:true, antialias:true });
  gl.setPixelRatio(1);
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
  gl.toneMapping = THREE.NoToneMapping;

  // ---------- light: sun, and flat ink shading (js/ink.js) ----------
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight("#ffe9c4", 3.1); sun.position.set(-2.6, 4.4, 3.6); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left:-1.8, right:1.8, top:2.2, bottom:-1.8, near:1, far:12 });
  sun.shadow.radius = 3; sun.shadow.bias = -.0004; sun.shadow.normalBias = .012; scene.add(sun);
  const material = o=> new THREE.MeshStandardMaterial({ vertexColors:true, ...o });
  const matte = material({ roughness:.74 }), gloss = material({ roughness:.26 }), metal = material({ roughness:.24, metalness:.85 });

  // ---------- one skeleton poses every player; only the skin over it is swapped ----------
  const J = makeSkeleton(THREE), root = J.root; scene.add(root);
  const bones = JOINTS.map(q=> J[q[0]]), skeleton = new THREE.Skeleton(bones, bones.map(()=> new THREE.Matrix4()));
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), matte);
  mesh.bind(skeleton, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
  const lineArt = inkMaterial(), edge = new THREE.SkinnedMesh(mesh.geometry, lineArt);
  edge.bind(skeleton, new THREE.Matrix4()); edge.frustumCulled = false; scene.add(edge);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 20);

  // front of the shirt in the left half, back in the right half
  const shirts = new Recent(24, ()=> 1, m=>{ m.map.dispose(); m.dispose(); });
  function shirtMaterial(kit, num){
    const key = [kit.shirt, kit.trim, kit.pattern, num].join();
    const had = shirts.get(key); if(had) return had;
    const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
    const g = c.getContext("2d"), stripes = kit.pattern==="stripes";
    g.fillStyle = kit.shirt; g.fillRect(0, 0, 1024, 512);
    for(const X of [0, 512]){
      if(stripes){ g.fillStyle = kit.trim; for(const s of [-1, 1]) for(const k of [96, 180]) g.fillRect(X+256+s*k-19, 0, 38, 512); }
      else {
        g.fillStyle = "rgba(255,255,255,.18)"; g.beginPath(); g.moveTo(X, 210); g.lineTo(X+512, 60); g.lineTo(X+512, 150); g.lineTo(X, 300); g.fill();
        g.fillStyle = kit.trim;
        g.beginPath(); g.moveTo(X, 170); g.lineTo(X+46, 330); g.lineTo(X+34, 512); g.lineTo(X, 512); g.fill();
        g.beginPath(); g.moveTo(X+512, 170); g.lineTo(X+466, 330); g.lineTo(X+478, 512); g.lineTo(X+512, 512); g.fill();
      }
      g.fillStyle = kit.trim; g.fillRect(X, 492, 512, 20);
      g.font = `900 ${X ? 250 : 104}px Rubik, "Arial Black", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "ltr";
      g.fillText(num, X+256, X ? 240 : 300);
    }
    g.fillStyle = kit.trim; g.beginPath(); g.moveTo(336, 142); g.lineTo(384, 142); g.lineTo(384, 178); g.lineTo(360, 204); g.lineTo(336, 178); g.fill();
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    return shirts.set(key, material({ roughness:.8, map }));
  }

  // ---------- a player's skin: the parts they wear, coloured ----------
  const skins = new Recent(36, ()=> 1, s=> s.geo.dispose());
  function skinFor(kit, look, o){
    const acc = look.acc || {}, style = model.index["hair_"+look.style] ? look.style : "short";
    const glove = o.pose==="keeper" || o.role==="gk" ? "#eff4df" : acc.gloves, long = o.pose==="keeper" || o.role==="gk" ? kit.shirt : acc.thermal;
    const num = o.num || (o.pose==="keeper" || o.role==="gk" ? 1 : 10);
    const key = [kit.shirt, kit.shorts, kit.socks, kit.trim, kit.pattern, look.skin, look.hair, style, look.boot, look.beard, glove, long, num, JSON.stringify(acc)].join("|");
    const had = skins.get(key); if(had) return had;

    const skin = look.skin || "#e3a97f", hair = look.hair || "#4a3021", boot = look.boot || "#22252c", blackBoot = new THREE.Color(boot).getHSL({}).l < .16, second = near(kit.trim, kit.shorts) ? kit.shirt : kit.trim;
    const C = {
      skin, skinLow:dark(skin, .72), hair, brow:dark(hair, .72), shaved:mixHex(skin, hair, style==="buzz" ? .62 : .38),
      shirt:kit.shirt, shirtPrint:"#ffffff", shorts:kit.shorts, socks:kit.socks, trim:kit.trim, collar:kit.trim,
      cuff: near(kit.trim, kit.socks) ? kit.shorts : kit.trim, hem: near(second, kit.shorts) ? kit.trim : second,
      boot: blackBoot ? "#24272e" : boot, sole: blackBoot ? "#f4f4f4" : "#24272e", lace: new THREE.Color(boot).getHSL({}).l > .8 ? "#24272e" : "#ffffff", stud:"#d9dde2",
      eye:"#fdfbf4", iris:["#3b6ea8", "#4a2c18", "#5a3a1c", "#3f8a5a", "#4a7f86"][hash(skin+hair+style)%5], pupil:"#14100e", glint:"#ffffff", lip:"#7d2f28", teeth:"#fffdf6",
      sleeve: long || skin, glove: glove || skin, gloveStrap:kit.trim, headband:acc.headband, wristbands:acc.wristbands, captain:acc.captain, captainMark:"#ffffff",
      lens:"#14181f", frame:"#0c0e12", gem: acc.diamond ? "#d8f4ff" : "#eef3f8", chain:"#f7c948", bead:"#f7c948",
    };
    const wear = ["base", glove ? "gloves" : "hands", "hair_"+style];
    if(look.beard) wear.push("beard");
    for(const id of ["headband", "sunglasses", "chain", "captain"]) if(acc[id]) wear.push(id);
    if(acc.earring || acc.diamond) wear.push("earring");
    if(acc.wristbands && !glove) wear.push("wristbands");

    // faces sorted by material, in flat colour, a step darker where they are tucked away
    const lists = [[], [], [], []]; let total = 0;
    for(const name of wear){
      const [from, n] = model.index[name]; if(!n) continue;
      const ao = AO(name==="base" ? "base_"+style : name, n); total += n;
      for(let i=0;i<n;i++) lists[KIND[model.slots[SLOT[from+i]]] ?? MATTE].push([from+i, ao, i]);
    }
    const P = new Float32Array(total*9), K = new Float32Array(total*9), U = new Float32Array(total*6), B = new Uint8Array(total*12), W = new Float32Array(total*12);
    const colors = model.slots.map(s=>{ const c = new THREE.Color(C[s] || "#ff00ff"); return [c.r, c.g, c.b]; }), geo = new THREE.BufferGeometry();
    let v = 0; const flat = [];
    lists.forEach((list, kind)=>{
      if(list.length) geo.addGroup(v, list.length*3, kind);
      for(const [f, ao, i] of list){
        const p = f*9, q = k=> POS[p+k]/20000;
        const c = colors[SLOT[f]], deep = ao[i*3]+ao[i*3+1]+ao[i*3+2] < 300 ? .74 : 1, behind = q(2)+q(5)+q(8) < .012; flat.push(FACE.has(model.slots[SLOT[f]]));
        for(let k=0;k<3;k++, v++){
          const x = q(k*3), y = q(k*3+1), z = q(k*3+2);
          P.set([x, y, z], v*3); 
          K.set([c[0]*deep, c[1]*deep, c[2]*deep], v*3);
          if(kind===0) U.set([behind ? .75-x/.922 : .25+x/.922, (y+.06)/.615], v*2);
          B[v*4] = JOINT[f]; W[v*4] = 1;
        }
      }
    });
    geo.setAttribute("position", new THREE.BufferAttribute(P, 3)); const { N:round, H } = smooth(P, total*3, .45, i=> flat[i]); geo.setAttribute("normal", new THREE.BufferAttribute(round, 3)); geo.setAttribute("aHull", new THREE.BufferAttribute(H, 3)); geo.setAttribute("color", new THREE.BufferAttribute(K, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(B, 4)); geo.setAttribute("skinWeight", new THREE.BufferAttribute(W, 4));
    return skins.set(key, { key, geo, kit, num });
  }

  // ---------- render one player into the corner of the WebGL canvas ----------
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), qa = new THREE.Quaternion(), pv = new THREE.Vector3();
  function render(skin, px, { pose, ph, yaw, lean, elev, blink, midY = 1, half = HALF }){
    const jump = applyPose(J, pose, ph, lean);
    J.lids.scale.setScalar(blink ? 1 : .0001);
    // stand on whichever boot is lowest, then roll about the hips for a dive
    root.position.set(0, 0, 0); root.quaternion.setFromAxisAngle(Y, yaw); root.updateMatrixWorld(true);
    const up = ground(J, pv)+jump;
    if(lean){
      const mid = .88+Math.abs(lean)*.19, roll = -lean*1.35;
      root.quaternion.premultiply(qa.setFromAxisAngle(Z, roll));
      const arm = .88-up;                       // hips above the skeleton's origin
      root.position.set(Math.sin(roll)*arm, mid-Math.cos(roll)*arm, 0);
    } else root.position.y = up;
    mesh.geometry = edge.geometry = skin.geo;
    mesh.material = [shirtMaterial(skin.kit, skin.num), matte, gloss, metal];
    cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.updateProjectionMatrix();
    cam.position.set(0, midY+Math.sin(elev)*8, Math.cos(elev)*8); cam.lookAt(0, midY, 0);
    // the canvas only grows, in steps, so its size rarely changes
    const need = [256, 512, 1024, 2048].find(s=> s>=px) || px;
    if(canvas.height < need) gl.setSize(need, need, false);
    gl.setViewport(0, 0, px, px); gl.setScissor(0, 0, px, px); gl.setScissorTest(true);
    ink.res.value.set(px, px); ink.px.value = Math.max(1, Math.min(6, px/150*(HALF/half > 2 ? 1.5 : 1)));
    gl.render(scene, cam);
    return [canvas, 0, canvas.height-px, px, px];
  }

  // ---------- sprites ----------
  const sprites = new Recent(KEEP_BYTES, c=> c.width*c.height*4, c=>{ c.width = c.height = 0; }), lastSeen = new Map();
  let tick = 0, spent = 0;                        // time spent rendering in the current frame
  const step = (v, n)=> Math.round(v/TAU*n)/n*TAU;
  const FRAMES = { run:14, jog:12, celebrate:12, keeper:8, idle:8 };
  const SPEED = { run:9, jog:7, celebrate:6, keeper:3, idle:1.8 };

  // Same arguments as ComicPlayers.drawFigure, plus:
  // yaw (radians, 0 faces the viewer, + turns to the right of the screen), elev (camera height), num.
  function drawFigure(ctx, x, y, height, kit, look, o, t){
    kit = SoccerKit.normKit(kit); look = look || {}; o = o || {}; t = Number.isFinite(t) ? t : 0;
    const seed = o.seed != null ? o.seed : (o.x||0)*3.1+(o.y||0)*1.7, elev = o.elev != null ? o.elev : .14;
    let pose = o.pose || "idle", ph;
    const move = SoccerKit.moveAt(o, t);
    if(move) [pose, ph] = move; else if(!FRAMES[pose]) pose = "idle";
    if(!move) ph = (((t*SPEED[pose]+seed)%TAU)+TAU)%TAU;
    let lean = o.lean || 0;
    let yaw = o.yaw != null ? o.yaw : o.view==="back" ? Math.PI : o.view==="side" ? (o.facing==="left" ? -1.4 : 1.4) : (o.facing==="left" ? -.35 : .35)*(pose==="keeper" ? 0 : 1);
    if(Math.abs(lean) > .04) yaw *= Math.max(0, 1-Math.abs(lean)*1.5);      // a diving keeper opens to the camera

    // shadow on the grass, under the feet and out along a dive
    const hold = Math.abs(lean);
    ctx.fillStyle = "rgba(0,28,8,.26)"; ctx.beginPath(); ctx.ellipse(x+height*.09, y+height*.012, height*(.21+hold*.22), height*(.062+elev*.05), .1, 0, TAU); ctx.fill();

    const m = ctx.getTransform(), dpr = Math.hypot(m.a, m.b) || 1, size = 2*HALF*height/(TALL*Math.cos(elev)), px = Math.max(24, Math.ceil(size*dpr/24)*24);
    const skin = skinFor(kit, look, { ...o, pose: o.pose }), feet = size/2*(1+Math.cos(elev)/HALF), put = s=> ctx.drawImage(...(Array.isArray(s) ? s : [s]), x-size/2, y-feet, size, size);
    if(px > LIVE){
      put(render(skin, Math.min(px, 2048), { pose, ph, yaw, lean, elev, blink: t%3.7 > 3.58 }));
    } else {
      const q = move ? Math.round(ph*24)/24 : step(ph, FRAMES[pose])%TAU, w = step(yaw, 24), l = Math.round(lean*12)/12, e = Math.round(elev*20)/20;
      const id = [skin.key, px, pose, q.toFixed(3), ((w%TAU+TAU)%TAU).toFixed(2), l.toFixed(2), e].join("~"), who = skin.key+"~"+px+"~"+seed.toFixed(1);
      let s = sprites.get(id);
      if(!s){
        // new sprites are rendered a few at a time; a player whose turn has not come keeps the last one
        const now = performance.now(); if(now-tick > 14){ tick = now; spent = 0; }
        const old = lastSeen.get(who);
        if(spent > 9 && old && old.width) s = old;
        else {
          s = document.createElement("canvas"); s.width = s.height = px;
          s.getContext("2d").drawImage(...render(skin, px, { pose, ph:q, yaw:w, lean:l, elev:e }), 0, 0, px, px);
          sprites.set(id, s); spent += performance.now()-now;
        }
      }
      if(lastSeen.size > 200) lastSeen.clear();
      lastSeen.set(who, s);
      put(s);
    }

    if(o.marker){
      const my = y-height*1.12+Math.sin(t*5)*2;
      ctx.save(); ctx.fillStyle = o.marker===true ? "#ffe13a" : o.marker; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x-6, my-8); ctx.lineTo(x+6, my-8); ctx.lineTo(x, my); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    if(o.call) SoccerKit.drawCallBubble(ctx, x+height*.22, y-height*1.15, height*.34, t);
  }

  // head and shoulders, `size` wide, resting on y = bottom
  function drawBust(ctx, x, bottom, size, kit, look, t){
    const m = ctx.getTransform(), px = Math.min(1024, Math.max(64, Math.ceil(size*(Math.hypot(m.a, m.b) || 1))));
    const skin = skinFor(SoccerKit.normKit(kit), look || {}, {});
    ctx.drawImage(...render(skin, px, { pose:"idle", ph:t||0, yaw:-.32, lean:0, elev:.06, midY:1.60, half:.45 }), x-size/2, bottom-size, size, size);
  }

  // A player as a real object for a 3D scene (js/arena.js): add .group, then call
  // pose({ x, z, y, pose, ph, yaw, lean, size }) whenever he moves.
  function makePlayer(kit, look, o = {}){
    const skin = skinFor(SoccerKit.normKit(kit), look || {}, o), j = makeSkeleton(THREE), list = JOINTS.map(q=> j[q[0]]), group = new THREE.Group();
    const body = new THREE.SkinnedMesh(skin.geo, [shirtMaterial(skin.kit, skin.num), matte, gloss, metal]);
    body.bind(new THREE.Skeleton(list, list.map(()=> new THREE.Matrix4())), new THREE.Matrix4()); body.frustumCulled = false; body.castShadow = body.receiveShadow = true;
    const line = new THREE.SkinnedMesh(skin.geo, lineArt); line.bind(body.skeleton, new THREE.Matrix4()); line.frustumCulled = false;
    group.add(j.root, body, line);
    const q = new THREE.Quaternion(), v = new THREE.Vector3(), joints = list.filter(b=> b!==j.root && b!==j.lids), shown = joints.map(()=> new THREE.Quaternion()), from = joints.map(()=> new THREE.Quaternion());
    let was = null, since = 0, seen = 0;
    const pose = ({ x = 0, y = 0, z = 0, pose = "idle", ph = 0, yaw = 0, lean = 0, size = 1 })=>{
      group.position.set(0, 0, 0); group.scale.setScalar(1);
      const jump = applyPose(j, pose, ph, lean); j.lids.scale.setScalar(.0001);
      // one pose melts into the next instead of snapping to it
      const now = performance.now(); if(pose!==was || now-seen > 400){ if(was && now-seen < 400){ since = now; joints.forEach((b, i)=> from[i].copy(shown[i])); } else since = -1e4; was = pose; } seen = now;
      const k = Math.min(1, (now-since)/150), e = k*k*(3-2*k); joints.forEach((b, i)=>{ if(e < 1) b.quaternion.slerpQuaternions(from[i], b.quaternion.clone(), e); shown[i].copy(b.quaternion); });
      j.root.position.set(0, 0, 0); j.root.quaternion.setFromAxisAngle(Y, yaw); group.updateMatrixWorld(true);
      const up = ground(j, v)+jump;
      if(lean){ const roll = -lean*1.35, arm = .88-up; j.root.quaternion.premultiply(q.setFromAxisAngle(Z, roll)); j.root.position.set(Math.sin(roll)*arm, .88+Math.abs(lean)*.19-Math.cos(roll)*arm, 0); }
      else j.root.position.y = up;
      group.position.set(x, y, z); group.scale.setScalar(size); group.updateMatrixWorld(true);
    };
    return { group, pose };
  }

  const art = { version:"lowpoly-1", drawFigure, drawBust, makePlayer, stats:()=>({ sprites:sprites.m.size, mb:sprites.sum/1e6, skins:skins.m.size }) };
  const on = ()=>{ window.LowPolyPlayers = art; window.dispatchEvent(new Event("players-ready")); };
  canvas.addEventListener("webglcontextlost", ()=>{ window.LowPolyPlayers = null; });          // the comic players step in
  canvas.addEventListener("webglcontextrestored", ()=> setTimeout(on, 0));
  try{ await document.fonts.load("900 40px Rubik"); }catch(e){}
  // compile the shaders now, not on the first key moment
  // (reading a pixel back makes the GPU finish)
  const warm = document.createElement("canvas").getContext("2d", { willReadFrequently:true });
  warm.drawImage(...render(skinFor(SoccerKit.normKit({ shirt:"#ffffff", shorts:"#000000" }), { style:"short", acc:{ chain:true } }, {}), 64, { pose:"idle", ph:0, yaw:0, lean:0, elev:.14 }), 0, 0, 64, 64);
  warm.getImageData(0, 0, 1, 1);
  on();
}
start().catch(e=> console.warn("3D players unavailable, keeping the 2D ones:", e));
