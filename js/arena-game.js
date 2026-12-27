// ===== The 3D stadium, inside the game =====
// Renders the world of js/arena.js with the match's players and hands each frame to the 2D
// canvases as an image, so the HUD, swipes and captions stay as they are. Sets
// window.Arena3D once the players have loaded; every draw function returns false when it
// can't draw (nothing prepared, or no WebGL) and the caller falls back to its flat drawing.
import { THREE, STADIUMS, buildArena, makeBall } from "./arena.js";
import { ink } from "./ink.js";
import { buildTunnel, buildLocker } from "./arena-entry.js";

const SIZE = 1.42;                      // players are larger than life so they read on a phone
const BALL = .27;
const TAU = Math.PI*2;
const SPEED = { run:9, jog:7, celebrate:6, keeper:3, idle:1.8 };

function start(){
  const canvas = document.createElement("canvas");
  const gl = new THREE.WebGLRenderer({ canvas, antialias:true, powerPreference:"high-performance" });
  gl.setPixelRatio(1); gl.toneMapping = THREE.NoToneMapping;
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;

  let builds = 0, world = null, worldKey = "";
  const actors = new Map();             // who is standing in the scene: owner → { key, body, used }
  const cam = new THREE.PerspectiveCamera(40, 1, .3, 1300);

  // ---------- quality follows the phone ----------
  // Resolution drops when frames come late, then the shadows are redrawn less often, and a
  // phone that still can't keep up gets the drawn pitch back.
  const quality = { scale:1, lock:false, late:0, last:0, since:0, off:false };
  function pace(now){
    const d = now-quality.last; quality.last = now;
    if(quality.lock || d > 1500 || d <= 0) return;
    quality.late += (Math.min(d, 300)-quality.late)*Math.min(.5, d/300); quality.since += d;
    if(quality.since > 900 && quality.late > 26){
      quality.since = 0;
      if(quality.scale > .55) quality.scale *= quality.late > 60 ? .6 : .82; else if(!quality.slow) quality.slow = true; else if(quality.late > 90) quality.off = true;
    }
  }

  // ---------- the stadium ----------
  function prepare(id, home, away){
    home = SoccerKit.normKit(home); away = SoccerKit.normKit(away);
    const key = [id, home.shirt, home.trim, away.shirt, away.trim].join();
    if(key===worldKey || lost) return !!world;
    builds++;
    clear();
    world = buildArena(STADIUMS[id] ? id : "classic", { home, away }, gl, true); worldKey = key;
    world.ball = makeBall(BALL); world.scene.add(world.ball);
    world.marks = makeMarks(world.scene);
    // compile the shaders and upload everything now rather than on the first key moment
    const a = actor(world, "warm", { shirt:"#ffffff", shorts:"#111111" }, { style:"short", acc:{ chain:true } }, {}); a.pose({ size:SIZE, z:12 });
    straight(320, 220, 300, 2, 40, 30); gl.setScissorTest(false); size(64, 64); gl.render(world.scene, cam); gl.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4));
    return true;
  }
  function clear(){
    if(!world) return;
    for(const a of actors.values()) drop(a); actors.clear();
    world.scene.traverse(o=>{ if(o.geometry) o.geometry.dispose(); if(o.material && o.material.map) o.material.map.dispose(); if(o.isInstancedMesh) o.dispose(); if(o.isLight && o.shadow) o.shadow.dispose(); });
    world = null; worldKey = "";
  }
  const drop = a=>{ a.body.group.removeFromParent(); a.body.group.traverse(o=>{ if(o.skeleton) o.skeleton.dispose(); }); };

  // ---------- players ----------
  function actor(w, owner, kit, look, o){
    const key = [kit.shirt, kit.shorts, kit.trim, o.num, o.role, look.skin, look.hair, look.style, look.boot, look.beard, JSON.stringify(look.acc || 0)].join("|");
    let a = actors.get(owner);
    if(!a || a.key!==key){ if(a) drop(a); a = { key, body:LowPolyPlayers.makePlayer(kit, look, o) }; actors.set(owner, a); w.scene.add(a.body.group); }
    a.used = frame; a.body.group.visible = true;
    return a.body;
  }
  let frame = 0;
  function begin(){ frame++; for(const [k, a] of actors){ a.body.group.visible = false; if(frame-a.used > 600){ drop(a); actors.delete(k); } } world.marks.reset(); }

  // the pose's phase, as in LowPolyPlayers.drawFigure
  function phase(o, t){
    const move = SoccerKit.moveAt(o, t); if(move) return move;
    const pose = SPEED[o.pose] ? o.pose : "idle", seed = o.seed != null ? o.seed : (o.num || 0)*1.7;
    if(o.gait != null && (pose==="run" || pose==="jog")) return [pose, o.gait%TAU];
    return [pose, pose==="idle" ? t*SPEED.idle+seed : (t*SPEED[pose]+seed)%TAU];
  }

  // ---------- marks on the grass ----------
  function makeMarks(scene){
    const mat = (c, o)=> new THREE.MeshBasicMaterial({ color:c, transparent:true, opacity:o, depthWrite:false, toneMapped:false, fog:false, side:THREE.DoubleSide });
    const flat = g=>{ g.rotateX(-Math.PI/2); return g; }, disc = flat(new THREE.CircleGeometry(1, 40)), outer = flat(new THREE.RingGeometry(.9, 1, 48)), inner = flat(new THREE.RingGeometry(.5, .58, 40)), dash = flat(new THREE.PlaneGeometry(.17, .62)), head = flat(new THREE.CircleGeometry(.62, 3, Math.PI/2));
    const COL = { control:"#a9d17f", target:"#e0b13c", danger:"#ff5046", pass:"#eceae2", run:"#e0b13c" }, mats = {}, pool = [], g = new THREE.Group(); let n = 0; scene.add(g);
    const put = (geo, col, op, x, z, s, ry = 0)=>{ const k = col+op; let m = pool[n]; if(!m){ m = pool[n] = new THREE.Mesh(geo, mat(COL[col], op)); m.renderOrder = 2; g.add(m); } n++; m.visible = true; m.geometry = geo; m.material = mats[k] = mats[k] || mat(COL[col], op); m.position.set(x, .035, z); m.rotation.y = ry; m.scale.setScalar(s); };
    return {
      reset(){ n = 0; for(const m of pool) m.visible = false; },
      draw(m, t){
        if(m.type==="swipe" || !COL[m.type]) return;
        if(m.from){ const ax = m.from[0]-34, az = m.from[1], dx = m.to[0]-m.from[0], dz = m.to[1]-m.from[1], L = Math.hypot(dx, dz) || 1, ry = Math.atan2(dx, dz); for(let d = (t*2.2)%1.05; d < L-.9; d += 1.05) put(dash, m.type, .9, ax+dx/L*d, az+dz/L*d, 1, ry); put(head, m.type, .95, ax+dx/L*(L-.4), az+dz/L*(L-.4), 1, ry+Math.PI); return; }
        const r = (m.r || (m.type==="control" ? 1.3 : 1.1))*(1+Math.sin(t*4)*.06), x = m.at[0]-34, z = m.at[1]; put(disc, m.type, m.type==="control" ? .24 : .16, x, z, r); put(outer, m.type, .9, x, z, r); put(inner, m.type, .8, x, z, r);
      },
    };
  }

  // ---------- render into the caller's canvas ----------
  function size(w, h){ if(canvas.width < w || canvas.height < h) gl.setSize(Math.max(canvas.width, w), Math.max(canvas.height, h), false); }
  function paint(ctx, W, H, dpr, t, share = 1, scene = world.scene){
    const k = Math.min(dpr, 2)*quality.scale*share, w = Math.max(2, Math.round(W*k)), h = Math.max(2, Math.round(H*k));
    size(w, h); gl.setViewport(0, 0, w, h); gl.setScissor(0, 0, w, h); gl.setScissorTest(true);
    // the crowd is never quite still, and jumps after a goal
    if(world){ const joy = Math.max(0, 1-(t-(world.goalAt ?? -9))/3.5); world.fanGroups.forEach((g, i)=>{ g.position.y = Math.abs(Math.sin(t*(2.2+joy*5)+i*1.6))*(.05+joy*.42); }); }
    gl.shadowMap.autoUpdate = !quality.slow || frame%3===0;
    ink.res.value.set(w, h); ink.px.value = Math.max(1, 2.3*k*Math.min(1, Math.max(.6, H/520)));
    gl.render(scene, cam);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingQuality = "high"; ctx.drawImage(canvas, 0, canvas.height-h, w, h, 0, 0, Math.round(W*dpr), Math.round(H*dpr)); ctx.restore();
  }
  const lens = (W, H, f, cy)=>{ cam.fov = 2*Math.atan(H/2/f)*180/Math.PI; cam.aspect = W/H; cam.setViewOffset(W, H, 0, H/2-cy, W, H); cam.updateProjectionMatrix(); };
  // looking straight at the goal: f in pixels, eye height, distance from the goal line, horizon row
  function straight(W, H, f, eye, back, horizon){ lens(W, H, f, horizon); cam.position.set(0, eye, back); cam.rotation.set(0, 0, 0); }

  let lost = false;
  canvas.addEventListener("webglcontextlost", ev=>{ ev.preventDefault(); lost = true; world = null; tunnel = locker = null; worldKey = ""; actors.clear(); });
  canvas.addEventListener("webglcontextrestored", ()=>{ lost = false; });

  // ---------- what the game calls ----------
  // A situation, seen by the camera of SoccerKit.makeCamera (view), so its proj() still fits.
  function drawScene(ctx, W, H, dpr, sit, t, view){
    if(!world || quality.off) return false;
    begin(); if(H > 400) pace(performance.now());
    const D = 1.75*W/view.s; lens(W, H, 1.75*W, H*(sit.camera.screenY != null ? sit.camera.screenY : .5));
    cam.position.set(view.eye.x-34, D*view.tilt, view.eye.y); cam.up.set(0, 1, 0); cam.lookAt(view.cx-34, 0, view.cy);
    for(const { p, kit, look } of SoccerKit.roster(sit)){
      const o = SoccerKit.motion(view, p, t, sit), [pose, ph] = phase({ ...o, seed:o.seed != null ? o.seed : p.num*1.7 }, t), lean = o.lean || 0;
      let yaw = (o.yaw || 0)+view.rot; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); if(Math.abs(lean) > .04) yaw *= Math.max(0, 1-Math.abs(lean)*1.5);
      actor(world, p, SoccerKit.normKit(kit), look, { num:p.num, role:p.role }).pose({ x:p.x-34, z:p.y, pose, ph, yaw, lean, size:SIZE });
    }
    const s = [sit.home.score || 0, sit.away.score || 0, sit.minute || 1]; if(world.group.userData.show && sit.home.abbr && s.join()!==world.shown){ world.shown = s.join(); world.group.userData.show(...s); }
    const b = sit.ball; world.ball.visible = !!b; if(b) rollBall(b.x-34, BALL+(b.z||0), b.y);
    for(const m of sit.markers || []) world.marks.draw(m, t);
    const rip = sit.netRipple ? sit.netRipple.top || 0 : 0; if(rip > .3) world.goalAt = t; else if(world.goalAt > t) world.goalAt = -9;
    world.net.scale.z = 1+Math.sin(t*18)*rip*.4;
    paint(ctx, W, H, dpr, t); return true;
  }
  // the ball turns by as much as it travelled
  const spin = new THREE.Quaternion(), axis = new THREE.Vector3(), was = new THREE.Vector3();
  function rollBall(x, y, z){ const b = world.ball; axis.set(z-was.z, 0, -(x-was.x)); const d = axis.length(); if(d > 1e-4 && d < 3) b.quaternion.premultiply(spin.setFromAxisAngle(axis.divideScalar(d), d/BALL)); was.set(x, y, z); b.position.set(x, y, z); }

  // The shoot / save close-up. The goal lands exactly on goalRect(), so the zones fit the picture.
  function drawAim(ctx, W, H, dpr, aim, t){
    if(!world || quality.off) return false;
    begin();
    const g = goalRect(W, H), back = 14, f = g.m*back, eye = 2, horizon = g.bottom-eye*g.m, m = q=>({ x:(q.x-W/2)/g.m, y:(g.bottom-q.y)/g.m });
    straight(W, H, f, eye, back, horizon);
    const spot = back-f*eye/(H-6-horizon), k = aim.keeper, lean = aim.phase!=="idle" ? (k.x-W/2)/(W/2)*.95 : 0;
    actor(world, "keeper", SoccerKit.normKit(aim.keeperKit), aim.keeperLook, { num:1, role:"gk" }).pose({ x:(k.x-W/2)/g.m, y:Math.max(0, (g.bottom-k.y-46)/g.m), z:.35, pose:"keeper", ph:(t*3+1)%TAU, yaw:0, lean, size:1.13 });
    if(aim.wall) [-1.5, -.5, .5, 1.5].forEach((n, i)=> actor(world, "wall"+i, SoccerKit.normKit(aim.wallKit), { skin:["#e3a97f", "#c0864f", "#f2caa4", "#8a5530"][i], hair:"#1e1611", style:["short", "buzz", "ponytail", "curly"][i] }, { num:[4, 5, 6, 8][i] }).pose({ x:n*.62, z:2, pose:"idle", ph:(t*1.8+i)%TAU, yaw:0, size:.8 }));
    if(aim.strike){
      // he comes in from behind the camera on the left, plants beside the ball and goes through it
      const { k, side } = aim.strike, s = 1-Math.pow(1-Math.min(1, k/.34), 3), z = .8;
      actor(world, "kicker", SoccerKit.normKit(aim.kicker.kit), aim.kicker.look, { num:aim.kicker.num }).pose({ x:-.3-side*.1-(1-s)*1.3, z:spot+.42+(1-s)*1.5, pose:"kick", ph:Math.min(1, k), yaw:Math.PI-side*.35, size:z });
    }
    const fl = aim.flight, e = fl ? fl.e : 0, to = fl ? m(fl.to) : { x:0, y:0 }, zTo = !fl ? 0 : fl.blocked ? 2.5 : fl.saved ? .8 : -.35;      // in the net, or stopped in front of the keeper
    world.ball.visible = true; world.ball.scale.setScalar(.62); rollBall(to.x*e, .17+(Math.max(.17, to.y)-.17)*e+Math.sin(Math.PI*e)*.25, spot+(zTo-spot)*e);
    world.net.scale.z = 1; paint(ctx, W, H, dpr, t, 1.15); world.ball.scale.setScalar(1); return true;
  }

  // The ball in front of goal for the shooting and passing drills
  // away from a match there may be no stadium yet: training and the look editor use your home ground
  function atHome(kit){
    if(quality.off) return false;
    if(world || lost) return !!world;
    const c = window.Career || (typeof Career!=="undefined" ? Career : null), club = c && c.state && c.myClub();
    if(club){ const k = matchKits(club, club).mine; return prepare(stadiumFor(club), k, { shirt:"#ffffff", shorts:"#1b2740" }); }
    return prepare("local", kit || { shirt:"#00b386", shorts:"#ffd23f" }, { shirt:"#ffffff", shorts:"#1b2740" });
  }
  function drawPad(ctx, W, H, dpr, shot, t){
    if(!atHome()) return false;
    begin(); straight(W, H, H*2, 1.2, 15, H*.3);
    const z0 = 15-H*2*1.2/(H*.58), k = shot ? shot.k : 0, reach = (z0+.6)*k;
    world.ball.visible = true; world.ball.scale.setScalar(.75); rollBall(shot ? shot.dx/Math.max(.35, -shot.dy)*reach*.42 : 0, .2+Math.sin(Math.min(1, k)*2.2)*1.5*(shot ? 1 : 0), z0-reach);
    world.net.scale.z = 1; paint(ctx, W, H, dpr, t); world.ball.scale.setScalar(1); return true;
  }

  // One player close up, standing on the pitch: the look editor and the shop
  function drawPortrait(ctx, W, H, dpr, { kit, look, pose, yaw }, t){
    if(!atHome(kit)) return false;
    begin(); const back = 7, f = H*.74*back/1.87; lens(W, H, f, H*.93-1.25*f/back); cam.position.set(0, 1.25, 26+back); cam.rotation.set(0, 0, 0);
    const [p, ph] = phase({ pose, seed:.4 }, t); actor(world, "portrait", SoccerKit.normKit(kit), look, { num:10 }).pose({ x:0, z:26, pose:p, ph, yaw });
    world.ball.visible = false; world.net.scale.z = 1; paint(ctx, W, H, dpr, t); return true;
  }

  // ---------- the entry screen (js/entry.js) ----------
  // kind: "kick" (a ball in front of goal), "tunnel" (walking out) or "locker" (your shirt).
  // me: { kit, look, name, ground }. go: 0..1, how far the leaving animation has got; for
  // the kick also aim = { x, y }, where on the goal line the ball goes, in metres.
  // Returns where things are on screen, or false when it can't draw.
  const TUNNEL = 74, MATES = [[-1.3, 3.6, 9, { skin:"#5a3822", style:"afro", hair:"#1e1611", boot:"#b6f23a", acc:{} }], [1.5, 5.4, 7, { skin:"#f2caa4", style:"ponytail", hair:"#d9b45a", boot:"#ff4fa0", acc:{} }]];
  let locker = null, tunnel = null;
  function drawEntry(ctx, W, H, dpr, kind, me, t, go = 0, aim = null){
    if(quality.off || lost) return false;
    const mid = H/2-Math.max(0, 700-H)*.5;                    // short screens: lift the picture clear of the buttons
    const kit = SoccerKit.normKit(me.kit), v = new THREE.Vector3(), px = (x, y, z)=>{ v.set(x, y, z).project(cam); return { x:(v.x+1)/2*W, y:(1-v.y)/2*H }; };
    if(kind==="locker"){
      if(!locker){ const ink = _crestContrast(kit.shirt, kit.trim) > 1.9 ? kit.trim : _crestLum(kit.shirt) > .4 ? "#16203a" : "#ffffff"; gl.localClippingEnabled = true; locker = buildLocker({ ...me, kit, ink }); }
      pace(performance.now()); frame++;
      lens(W, H, Math.min(H/2/Math.tan(41*Math.PI/360), W*3.1), H/2); cam.position.set(Math.sin(t*.35)*.12, 2, 7.5-go*2.4); cam.up.set(0, 1, 0); cam.lookAt(0, 1.5+go*.35, 0);
      locker.hang.rotation.set(0, -.1+Math.sin(t*.8)*.05, Math.sin(t*1.1)*.018);
      paint(ctx, W, H, dpr, t, 1, locker.scene); return {};
    }
    prepare(kind==="tunnel" ? "night" : me.ground, kit, { shirt:"#ffffff", shorts:"#1b2740" });
    pace(performance.now());
    if(kind==="tunnel"){
      if(!tunnel){ tunnel = buildTunnel(TUNNEL, _crestLum(kit.shirt) > .12 ? kit.shirt : "#ffd21a"); world.scene.add(tunnel); }
      begin();
      const z = TUNNEL, run = go*go*7, walk = go > 0;
      lens(W, H, H/2/Math.tan(26*Math.PI/180), H/2); cam.position.set(Math.sin(t*.5)*.05, 1.75+Math.sin(t*1.1)*.02, z+8.2-run*.8); cam.up.set(0, 1, 0); cam.lookAt(0, 2.05, z-run);
      actor(world, "entry", kit, me.look, { num:10 }).pose({ x:.05, z:z+2.1-run, pose:walk ? "run" : "idle", ph:walk ? go*9 : t*1.8, yaw:Math.PI, size:SIZE });
      MATES.forEach(([x, d, num, look], i)=> actor(world, "mate"+i, kit, look, { num }).pose({ x, z:z-d-run*1.2, pose:walk ? "run" : "idle", ph:walk ? go*9+i+1 : t*1.8+i*2, yaw:Math.PI, size:SIZE }));
      world.ball.visible = false; paint(ctx, W, H, dpr, t); return {};
    }
    begin();
    const fly = aim ? 1-Math.pow(1-go, 2.2) : 0, spot = 11, from = { x:0, y:.3, z:spot }, to = aim || { x:0, y:1 };
    lens(W, H, Math.min(H/2/Math.tan(25*Math.PI/180), W*2.4), mid); cam.position.set(0, 2.2, 19); cam.up.set(0, 1, 0); cam.lookAt(0, 2.6, 0);
    const side = to.x > 0 ? -1 : 1, dive = aim ? Math.min(1, go*1.5) : 0;                                // he always goes the wrong way: nobody is kept out of the game
    actor(world, "keeper", SoccerKit.normKit(keeperKitFor(kit, kit)), { skin:"#c0864f", style:"mohawk", hair:"#1e1611", boot:"#22252c", acc:{} }, { num:1, role:"gk" }).pose({ x:aim ? side*dive*1.7 : Math.sin(t*1.7)*.35, y:Math.sin(Math.PI*Math.min(1, dive))*.25, z:.5, pose:"keeper", ph:(t*3)%TAU, yaw:0, lean:side*dive*.8, size:1.25 });
    world.ball.visible = true; world.ball.scale.setScalar(1.1);
    rollBall(from.x+(to.x-from.x)*fly, from.y+(to.y-from.y)*fly+Math.sin(Math.PI*fly)*.5, spot+(-1-spot)*fly);
    const hit = aim && go >= 1; if(hit && !(world.goalAt > t-4)) world.goalAt = t;
    world.net.scale.z = hit ? 1+Math.sin((t-world.goalAt)*18)*.3*Math.exp(-(t-world.goalAt)*2.5) : 1;
    paint(ctx, W, H, dpr, t); world.ball.scale.setScalar(1);
    const a = px(0, 0, 0), b = px(1, 0, 0); return { ball:px(0, .3, spot), line:a, m:b.x-a.x };
  }
  // keep: the player goes on to a career whose home ground is the one just built
  function closeEntry(keep){
    const free = g=> g.traverse(o=>{ if(o.geometry && !o.isSkinnedMesh) o.geometry.dispose(); if(o.skeleton) o.skeleton.dispose(); for(const m of [].concat(o.material || [])){ if(m.map && !o.isSkinnedMesh) m.map.dispose(); m.dispose(); } if(o.isLight && o.shadow) o.shadow.dispose(); });
    if(tunnel){ tunnel.removeFromParent(); free(tunnel); tunnel = null; keep = false; }
    if(!keep) clear(); else if(world) world.goalAt = undefined;
    if(locker){ free(locker.scene); locker = null; }
  }

  window.Arena3D = { prepare, drawScene, drawAim, drawPad, drawPortrait, drawEntry, closeEntry, quality,
    stats:()=>({ key:worldKey, builds, tris:gl.info.render.triangles, calls:gl.info.render.calls, fans:world && world.fans, actors:actors.size, scale:quality.scale, slow:!!quality.slow }) };
  window.dispatchEvent(new Event("arena-ready"));
}
const go = ()=>{ try{ start(); }catch(e){ console.warn("3D stadium unavailable, keeping the drawn one:", e); } };
if(window.LowPolyPlayers) go(); else window.addEventListener("players-ready", go, { once:true });
