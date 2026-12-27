// ===== Visual aim-the-shot minigame: swipe at the goal, watch it play out =====
// Shooting: the swipe's direction picks the side and its length picks low or high.
// Diving: the swipe is the way the keeper throws himself.

const AIM_ZONES = [
  { id:"TL", row:0, col:0, saveBase:0.42 },
  { id:"TC", row:0, col:1, saveBase:0.55 },
  { id:"TR", row:0, col:2, saveBase:0.42 },
  { id:"BL", row:1, col:0, saveBase:0.68 },
  { id:"BC", row:1, col:1, saveBase:0.82 },
  { id:"BR", row:1, col:2, saveBase:0.68 },
];

function zoneById(id){ return AIM_ZONES.find(z=>z.id===id); }
function zonesAdjacent(a,b){
  if(a===b) return false;
  const za=zoneById(a), zb=zoneById(b);
  return za.row===zb.row || za.col===zb.col;
}
function clamp01(v){ return Math.max(0, Math.min(1, v)); }

// the goal mouth on the canvas, in the real 7.32 × 2.44 proportion
function goalRect(W, H){
  const w = W-20, h = w*2.44/7.32, bottom = H*0.68;
  return { left:10, top:bottom-h, bottom, w, h, m:w/7.32 };   // m: pixels per metre on the goal line
}
function zoneCenter(zone, W, H){
  const g = goalRect(W, H);
  return { x: g.left + g.w/3*(zone.col+0.5), y: g.top + g.h/2*(zone.row+0.5) };
}

class AimShootout{
  // mode: "shoot" (user aims at goal, AI keeper reacts) or "save" (user is keeper choosing dive, AI striker shoots)
  constructor(canvas, hint, mode, {attackerSkill, keeperSkill, keeperKit, keeperLook, wall, wallKit, kicker}){
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.hint = hint;
    this.mode = mode;
    this.attackerSkill = attackerSkill;
    this.keeperSkill = keeperSkill;
    // a free kick has a wall of four in front of the goal: the middle is shut, the
    // lower corners can bend round it or hit it, and over the top is open
    this.wall = !!wall;
    this.wallKit = wallKit || { shirt:"#d21f3c", shorts:"#ffffff" };
    // the keeper belongs to a real club: yours when you are diving, the
    // opponent's when you are shooting at them
    this.keeperLook = keeperLook || { skin:"#e3a97f", hair:"#1e1611" };  // yours when you are the keeper
    this.keeperKit = keeperKit || { shirt:"#ffd23f", shorts:"#111111" };
    Object.assign(this, hiDpi(canvas));   // W, H, and k device pixels per unit
    // whoever takes the shot: { kit, look, num }. He runs in from behind the camera after the swipe
    this.kicker = kicker || null;
    this.locked = false;
    this.t = 0;
    this.phase = "idle"; // idle -> animating -> done
    this.ball = { x:this.W/2, y:this.H-14 };
    this.keeper = { x:this.W/2, y: this.H*0.68 - 92*0.5 };
    this._raf = null;
    this.vec = null;      // the swipe in progress
    // the tutorial: a marked part of the goal { row?, col }, and a say in which swipes count
    this.focus = null;
    this.accept = null;
  }

  start(onResolve){
    this.onResolve = onResolve;
    this.hint.textContent = this.mode==="shoot"
      ? "החלק מהכדור לשער. החלקה ארוכה = בעיטה גבוהה"
      : "החלק לכיוון שאליו תרצה לצלול";
    this._loop();
    this.input = new SwipeInput(this.canvas, {
      toLocal: canvasPoint(this.canvas),
      onMove: (v)=>{ this.vec = v; },
      onSwipe: (v)=>{
        const zone = this._zoneFor(v);
        if(!zone){
          this.hint.textContent = this.mode==="shoot" ? "החלק קדימה, לכיוון השער" : "החלק רחוק יותר כדי לצלול";
          return false;
        }
        if(this.accept && !this.accept(zone)) return false;
        this.vec = null;
        this.locked = true;
        this._resolve(zone.id);
      },
    });
  }

  stop(){
    if(this._raf) cancelAnimationFrame(this._raf);
    if(this.input) this.input.stop();
  }

  // the zone a swipe picks, or null when it isn't a kick (too short, or away from goal)
  _zoneFor(v){
    if(!v) return null;
    if(this.mode==="shoot"){
      if(v.dy > -24) return null;
      const row = -v.dy > this.H*0.48 ? 0 : 1;
      // follow the swipe's line from the ball up to that row's height
      const y = zoneCenter({ row, col:1 }, this.W, this.H).y;
      const x = this.W/2 + v.dx/-v.dy*(this.H-14-y);
      const col = Math.max(0, Math.min(2, Math.floor((x-10)/((this.W-20)/3))));
      return AIM_ZONES.find(z=>z.row===row && z.col===col);
    }
    if(v.len < 24) return null;
    const side = Math.abs(v.dx) > v.len*0.38;
    const col = side ? (v.dx<0 ? 0 : 2) : 1;
    const row = v.dy < -v.len*0.35 ? 0 : 1;
    return AIM_ZONES.find(z=>z.row===row && z.col===col);
  }

  _resolve(userZoneId){
    let shotZoneId, diveZoneId;
    if(this.mode==="shoot"){
      shotZoneId = userZoneId;
      diveZoneId = this._keeperDive(shotZoneId);
    } else {
      diveZoneId = userZoneId;
      shotZoneId = this._attackerShot();
    }

    // The verdict has to be readable from the picture the player just watched:
    // keeper on the ball is a save, keeper at the other end is a goal. Only the
    // one-zone-away case (he got a hand to it) is left to a skill roll, so a
    // clean beat is never overturned by a dice throw behind the scenes.
    const reach = diveZoneId===shotZoneId ? "onIt"
      : zonesAdjacent(shotZoneId, diveZoneId) ? "stretch"
      : "beaten";
    let saved = reach==="onIt" ? true
      : reach==="beaten" ? false
      : Math.random() < this._stretchSaveChance(shotZoneId);

    const blocked = this.wall && Math.random() < this._wallBlockChance(shotZoneId);
    if(blocked) saved = true;

    // a fingertip save has to look like one, so on a won stretch the keeper
    // follows the ball rather than landing a zone away from it
    const diveShown = (saved && reach==="stretch") ? shotZoneId : diveZoneId;

    this._animate(shotZoneId, diveShown, blocked, ()=>{
      // told after the play, not before — the hint used to spoil the result
      this.hint.textContent = blocked
        ? "החומה חסמה!"
        : this.mode==="shoot"
        ? (saved ? "השוער קרא את הכיוון וחסם!" : "הרשת רועדת!")
        : (saved ? "הצלה מדהימה!" : "הכדור נכנס, אין מה לעשות.");
      const success = this.mode==="shoot" ? !saved : saved;
      // the pitch replays exactly this: where the ball went and where the keeper dived
      const detail = { mode:this.mode, shotZone:shotZoneId, diveZone:diveShown, blocked };
      setTimeout(()=> this.onResolve(success ? 1 : 0, detail), 500);
    });
  }

  // the low centre is always a wall shot; the low corners only get past when the shot is good
  _wallBlockChance(zoneId){
    if(zoneId==="BC") return 1;
    if(zoneId==="BL" || zoneId==="BR") return Math.max(0.15, Math.min(0.55, 0.4 - (this.attackerSkill-60)/250));
    return 0;
  }

  // AI keeper picks a dive zone; better keeperSkill relative to attackerSkill = more likely correct read
  _keeperDive(shotZoneId){
    const readChance = clamp01(0.22 + (this.keeperSkill-this.attackerSkill)/150);
    if(Math.random() < readChance) return shotZoneId;
    const others = AIM_ZONES.filter(z=>z.id!==shotZoneId);
    return randPick(others).id;
  }

  // AI attacker picks a shot zone, favoring corners slightly more as attackerSkill rises
  _attackerShot(){
    const weights = AIM_ZONES.map(z=>{
      const isCorner = z.id==="TL"||z.id==="TR"||z.id==="BL"||z.id==="BR";
      let w = isCorner ? 1 : 0.7;
      if(isCorner) w *= (1 + Math.max(0,(this.attackerSkill-50))/100);
      return w;
    });
    const total = weights.reduce((a,b)=>a+b,0);
    let r = Math.random()*total;
    for(let i=0;i<AIM_ZONES.length;i++){
      r -= weights[i];
      if(r<=0) return AIM_ZONES[i].id;
    }
    return AIM_ZONES[AIM_ZONES.length-1].id;
  }

  // only used for the contested case: the keeper went one zone off and has to
  // stretch. Corners stay hard to reach, a weak keeper reaches less often.
  _stretchSaveChance(shotZoneId){
    const zone = zoneById(shotZoneId);
    const skillFactor = clamp01(0.5 + (this.keeperSkill-this.attackerSkill)/150) * 1.4;
    return Math.max(0.05, Math.min(0.9, zone.saveBase * skillFactor * 0.5));
  }

  _animate(shotZoneId, diveZoneId, blocked, done){
    const shotTarget = zoneCenter(zoneById(shotZoneId), this.W, this.H);
    if(blocked) shotTarget.y = this._wallFeet() - 34;      // stops on the wall
    const diveTarget = zoneCenter(zoneById(diveZoneId), this.W, this.H);
    const ballStart = { x:this.ball.x, y:this.ball.y };
    const keeperStart = { x:this.keeper.x, y:this.keeper.y };
    // his swing comes first: the ball leaves, and the keeper goes, when the boot gets there
    const dur = 480, swing = 860, hit = this.kicker ? SoccerKit.KICK.hit*swing : 0;
    const w0 = performance.now(), t0 = w0+hit;
    this.strike = this.kicker ? { k:0, side:clamp01(shotTarget.x/this.W)*2-1 } : null;
    this.phase = "animating";
    const step = (now)=>{
      if(this.strike) this.strike.k = Math.max(0, now-w0)/swing;
      const p = Math.min(1, Math.max(0, now-t0)/dur);
      const e = 1 - Math.pow(1-p, 3);
      this.flight = { e, to:shotTarget, blocked, saved:shotZoneId===diveZoneId };
      this.ball.x = ballStart.x + (shotTarget.x-ballStart.x)*e;
      this.ball.y = ballStart.y + (shotTarget.y-ballStart.y)*e;
      this.keeper.x = keeperStart.x + (diveTarget.x-keeperStart.x)*e;
      this.keeper.y = keeperStart.y + (diveTarget.y-keeperStart.y)*e;
      if(p<1) requestAnimationFrame(step);
      else { this.phase="done"; done(); }
    };
    requestAnimationFrame(step);
  }

  _loop(){
    const draw = (now)=>{
      this.t = (now||0)/1000;
      this._draw();
      if(this.phase!=="done") this._raf = requestAnimationFrame(draw);
    };
    draw();
  }

  // Behind-the-ball view of the goal in the soccer-game style: crowd and ad
  // boards seen through a white diamond net, bright striped grass in front.
  _backdrop(){
    if(this._bg) return this._bg;
    const W=this.W, H=this.H, goalBottom = this._goalBottom();
    const k = this.k, c = document.createElement("canvas"); c.width=W*k; c.height=H*k;
    const g = c.getContext("2d"), r = SoccerKit.rng(11), P = SoccerKit.PAL;
    g.scale(k, k);
    const crowdH = goalBottom*0.62, boardY = crowdH, boardH = goalBottom*0.13;
    g.fillStyle = "#777b8c"; g.fillRect(0,0,W,crowdH);
    const cols = [this.keeperKit.shirt, "#ffffff", "#ffffff", ...P.skin, "#222", "#e0241c", "#1f3fd1"];
    for(let y=2; y<crowdH-4; y+=7){
      g.fillStyle = (y/7|0)%2 ? "#8a8e9d" : "#777b8c"; g.fillRect(0,y+4,W,3);
      for(let x=(y/7|0)%2*3; x<W; x+=6){
        if(r()<0.12) continue;
        g.fillStyle = cols[(r()*cols.length)|0]; g.fillRect(x, y+2, 5, 4);
        g.fillStyle = P.skin[(r()*P.skin.length)|0]; g.fillRect(x+1, y-1, 3, 3);
      }
    }
    const boards = ["#c4482f","#2b4c86"];
    g.font = `900 ${boardH*0.62}px ${SoccerKit.FONT}`; g.textAlign="center"; g.textBaseline="middle"; g.direction="ltr";
    for(let i=0, x=0; x<W; i++, x+=W/3){
      g.fillStyle = boards[i%2]; g.fillRect(x, boardY, W/3, boardH);
      g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x, boardY, W/3, boardH*.35);
      g.fillStyle = "#fff"; g.fillText(i%2 ? "MATCHDAY" : "STAR STRIKER", x+W/6, boardY+boardH/2+1);
    }
    const grassTop = boardY+boardH;
    for(let i=0, y=grassTop; y<H; y+=16+i*3, i++){
      g.fillStyle = i%2 ? P.grassA : P.grassB; g.fillRect(0, y, W, 16+i*3+1);
    }
    g.fillStyle = SoccerKit.makeNoisePattern(g); g.fillRect(0, grassTop, W, H-grassTop);
    // goal line and a worn goal mouth
    g.fillStyle = "rgba(255,255,255,.94)"; g.fillRect(0, goalBottom-1, W, 3);
    const wg = g.createRadialGradient(W/2, goalBottom+10, 4, W/2, goalBottom+10, W*0.4);
    wg.addColorStop(0,"rgba(220,235,170,.35)"); wg.addColorStop(1,"rgba(220,235,170,0)");
    g.fillStyle = wg; g.fillRect(0, goalBottom, W, H-goalBottom);
    return (this._bg = c);
  }
  _goalBottom(){ return goalRect(this.W, this.H).bottom; }

  _draw(){
    const ctx = this.ctx, W=this.W, H=this.H, t=this.t||0, zone = this._zoneFor(this.vec);
    ctx.setTransform(this.k,0,0,this.k,0,0);
    const real = window.Arena3D && Arena3D.drawAim(ctx, W, H, this.k, this, t);
    if(!real) this._drawFlat(ctx, W, H, t);

    const f = this.phase==="idle" && this.focus;
    if(f){
      const g = goalRect(W, H), one = f.row!=null, a = 0.5+Math.sin(t*5)*0.3;
      ctx.lineWidth = 4; ctx.strokeStyle = `rgba(20,22,36,${a*0.4+0.6})`; ctx.fillStyle = `rgba(240,186,50,${0.35+a*0.5})`;
      ctx.beginPath(); ctx.roundRect(g.left+f.col*g.w/3+4, g.top+(one ? f.row*g.h/2 : 0)+4, g.w/3-8, (one ? g.h/2 : g.h)-8, 8); ctx.fill(); ctx.stroke();
    }

    // the part of the goal the swipe is pointing at right now
    if(zone){
      const g = goalRect(W, H);
      ctx.fillStyle = "rgba(255,236,90,.36)";
      ctx.fillRect(g.left + zone.col*g.w/3, g.top + zone.row*g.h/2, g.w/3, g.h/2);
    }

    // the swipe itself, or a ghost of one until the first touch
    if(this.phase==="idle"){
      const from = this.mode==="shoot" ? this.ball : this.keeper;
      if(this.vec) drawSwipeArrow(ctx, from, { x:from.x+this.vec.dx, y:from.y+this.vec.dy }, zone ? "#e0b13c" : "#cfd3d6");
      else if(f) drawSwipeGhost(ctx, { x:W/2, y:this.mode==="shoot" ? H-30 : from.y }, zoneCenter({ row:f.row!=null ? f.row : 0.5, col:f.col }, W, H), t);
      else if(this.mode==="shoot") drawSwipeGhost(ctx, { x:W/2, y:H-30 }, { x:W/2, y:H*0.3 }, t);
      else drawSwipeGhost(ctx, { x:W/2, y:from.y }, { x:W*(t%3.4<1.7 ? 0.18 : 0.82), y:from.y-14 }, t);
    }
  }

  // the drawn goal, for devices without 3D
  _drawFlat(ctx, W, H, t){
    const goal = goalRect(W, H), goalBottom = goal.bottom, top = goal.top;
    ctx.clearRect(0,0,W,H);
    ctx.drawImage(this._backdrop(), 0, 0, W, H);

    // net: faint white back panel and a diamond mesh
    ctx.fillStyle = "rgba(255,255,255,.08)"; ctx.fillRect(goal.left,top,goal.w,goal.h);
    ctx.save();
    ctx.beginPath(); ctx.rect(goal.left,top,goal.w,goal.h); ctx.clip();
    ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 1;
    ctx.beginPath();
    for(let k=-goalBottom; k<W+goalBottom; k+=13){
      ctx.moveTo(k,0); ctx.lineTo(k+goalBottom,goalBottom);
      ctx.moveTo(k,0); ctx.lineTo(k-goalBottom,goalBottom);
    }
    ctx.stroke();
    ctx.restore();

    // posts and crossbar: dark shadow, then white
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(12,goalBottom+2); ctx.lineTo(12,top+2); ctx.lineTo(W-8,top+2); ctx.lineTo(W-8,goalBottom+2); ctx.stroke();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(10,goalBottom); ctx.lineTo(10,top); ctx.lineTo(W-10,top); ctx.lineTo(W-10,goalBottom); ctx.stroke();

    this._drawKeeper(t);
    if(this.wall) this._drawWall(t);

    // ball: shrinks a little as it travels away toward the goal
    const k = clamp01((this.H-14 - this.ball.y) / (this.H-14 - this.H*0.1));
    const r = 10 - k*3.5;
    ctx.fillStyle = "rgba(0,25,0,.35)";
    ctx.beginPath(); ctx.ellipse(this.ball.x + 4, Math.min(H-4, this.ball.y + r + 2 + k*18), r*1.1, r*0.45, 0, 0, Math.PI*2); ctx.fill();
    SoccerKit.drawBallIcon(ctx, this.ball.x, this.ball.y, r, this.phase==="animating" ? t*14 : 0);
    if(this.strike){
      const s = 1-Math.pow(1-Math.min(1, this.strike.k/.34), 3);
      SoccerKit.drawFigure(ctx, W/2-14-60*(1-s), H+4+50*(1-s), 112, this.kicker.kit, this.kicker.look, { pose:"kick", kickProgress:Math.min(1, this.strike.k), view:"back", yaw:Math.PI-this.strike.side*.35, num:this.kicker.num, seed:2 }, t);
    }
  }

  _wallFeet(){ return this.H*0.74; }
  _drawWall(t){
    // four defenders shoulder to shoulder between the ball and the goal
    [-1.5, -0.5, 0.5, 1.5].forEach((k, i)=>{
      SoccerKit.drawFigure(this.ctx, this.W/2 + k*27, this._wallFeet(), 58, this.wallKit,
        { skin:["#e3a97f", "#c0864f", "#f2caa4", "#8a5530"][i], hair:"#1e1611", style:["short", "buzz", "short", "curly"][i] },
        { pose:"idle", seed:i*1.7 }, t);
    });
  }

  _drawKeeper(t){
    const lean = this.phase!=="idle" ? (this.keeper.x - this.W/2) / (this.W/2) : 0; // -1..1
    const figH = 92;
    // this.keeper tracks the keeper's body centre; the figure is drawn from the feet
    SoccerKit.drawFigure(this.ctx, this.keeper.x, Math.min(this._goalBottom() + 4, this.keeper.y + figH*0.5), figH,
      this.keeperKit, this.keeperLook, { pose:"keeper", lean: lean*0.95, seed:1 }, t);
  }
}
