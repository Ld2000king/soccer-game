// ===== Corner minigame: swipe the delivery into the box =====
// A wide view of the penalty area with the goal at the far end, drawn from the
// same situation as the big pitch behind it (same players, same side of the
// pitch), so a delivery to the near post is the near post on both. The swipe's
// direction and length are the delivery: longer goes further. Three
// targets: the near post, the penalty spot and the far post. The defence has
// picked one to cover; an uncovered delivery still has to be headed home.

const CORNER_ZONES = [
  { id:"N", label:"קרוב" },
  { id:"M", label:"נקודת הפנדל" },
  { id:"F", label:"רחוק" },
];
function cornerAdjacent(a, b){
  return Math.abs("NMF".indexOf(a) - "NMF".indexOf(b)) === 1;
}

class CornerPick{
  // sit: the situation being shown on the pitch — its players, kits, corner side and targets
  constructor(canvas, hint, {atkSkill, defSkill, sit}){
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.hint = hint;
    this.atkSkill = atkSkill;
    this.defSkill = defSkill;
    this.sit = sit;
    Object.assign(this, hiDpi(canvas));   // W, H, and k device pixels per unit
    // the same scene as the pitch behind the panel, framed on the box and the taker; copies of
    // the players, so the two views don't disturb each other's animation
    this.view = { ...sit, markers: [], players: sit.players.map(p=> ({ ...p })), netRipple: { top:0 },
      camera: { x: 34 + sit.cornerSide*12.3, y: 8, zoom: 8.1, tilt: 0.62, screenY: 0.56 } };
    this.view.hero = this.view.players[sit.players.indexOf(sit.hero)];
    this.cam = SoccerKit.makeCamera(this.W, this.H, this.view.camera);
    this.locked = false;
    this.phase = "idle";
    this.ball = { x: sit.ball.x, y: sit.ball.y, lift: 0 };
    this.result = null;
    this.covered = null;
    this.chosen = null;
    this._raf = null;
    this.vec = null;      // the swipe in progress
  }

  start(onResolve){
    this.onResolve = onResolve;
    this.hint.textContent = "החלק מהכדור לרחבה. החלקה ארוכה = רחוק יותר";
    this._loop();
    this.input = new SwipeInput(this.canvas, {
      toLocal: canvasPoint(this.canvas),
      onMove: (v)=>{ this.vec = v; },
      onSwipe: (v)=>{
        const id = this._zoneFor(v);
        if(!id){ this.hint.textContent = "החלק לתוך הרחבה, לכיוון השער"; return false; }
        this.vec = null;
        this.locked = true;
        this._resolve(id);
      },
    });
  }

  stop(){
    if(this._raf) cancelAnimationFrame(this._raf);
    if(this.input) this.input.stop();
  }

  _px(x, y, z){ return this.cam.proj(x, y, z); }

  // the target nearest to where the swipe would land; null unless it goes into the box
  _zoneFor(v){
    if(!v || v.len < 30 || v.dx*this.sit.cornerSide > -20) return null;
    const b = this._px(this.sit.ball.x, this.sit.ball.y);
    let best = null, bestD = Infinity;
    CORNER_ZONES.forEach(z=>{
      const w = this.sit.cornerTargets[z.id], t = this._px(w.x, w.y);
      const d = Math.hypot(t.x - b.x - v.dx, t.y - b.y - v.dy);
      if(d < bestD){ bestD = d; best = z.id; }
    });
    return best;
  }

  // the defence covers one zone; the better they are than you, the likelier it is yours
  _defenceCover(zoneId){
    const read = Math.max(0.12, Math.min(0.65, 0.25 + (this.defSkill - this.atkSkill)/150));
    if(Math.random() < read) return zoneId;
    return randPick(CORNER_ZONES.filter(z=>z.id!==zoneId)).id;
  }

  _resolve(zoneId){
    this.chosen = zoneId;
    const covered = this._defenceCover(zoneId);
    this.covered = covered;

    // Same rule as the other minigames: what the player sees decides it. Meeting the
    // cover head-on is a clearance, a delivery to the far side of the box is clean,
    // and only the neighbouring zone is a contest.
    const brush = Math.max(0.2, Math.min(0.9, 0.55 + (this.atkSkill - this.defSkill)/140));
    const reaches = zoneId===covered ? false
      : cornerAdjacent(zoneId, covered) ? Math.random() < brush
      : true;
    let result;
    if(!reaches) result = "cleared";
    else {
      const finish = Math.max(0.25, Math.min(0.75, 0.55 + (this.atkSkill - this.defSkill)/200));
      if(Math.random() < finish) result = "goal";
      else result = Math.random() < 0.6 ? "saved" : "wide";
    }
    this.result = result;

    const target = this.sit.cornerTargets[zoneId];
    const start = { x:this.ball.x, y:this.ball.y };
    // the taker swings first; the ball leaves when his boot gets to it
    const K = SoccerKit.KICK, taker = this.view.hero, to = SoccerKit.stance(start, target), off = { x:taker.x, y:taker.y };
    const w0 = performance.now(), windup = K.time*K.hit*1000, t0 = w0+windup, dur = 700;
    taker.pose = "kick"; taker.kickStarted = w0/1000; taker.lookAt = { x:target.x, y:target.y };
    this.phase = "animating";
    const step = (now)=>{
      const s = Math.min(1, Math.max(0, now - w0)/(windup*.7)), g = 1 - Math.pow(1-s, 3);
      taker.x = off.x + (to.x - off.x)*g; taker.y = off.y + (to.y - off.y)*g;
      const p = Math.min(1, Math.max(0, now - t0)/dur), e = 1 - Math.pow(1-p, 2);
      this.ball.x = start.x + (target.x - start.x)*e;
      this.ball.y = start.y + (target.y - start.y)*e;
      this.ball.lift = Math.sin(Math.PI*p) * 4;
      if(p < 1) requestAnimationFrame(step);
      else this._landed();
    };
    requestAnimationFrame(step);
  }

  _landed(){
    this.phase = "landed";
    this.ball.lift = 0;
    this.hint.textContent = {
      goal:"נגיחה... וזה גול!",
      saved:"נגיחה חזקה, אבל השוער עוצר.",
      wide:"הנגיחה עפה מעל הקורה.",
      cleared:"ההגנה ניקתה את הכדור.",
    }[this.result];
    // the pitch replays exactly this delivery, and what happened to it
    const detail = { zone:this.chosen, covered:this.covered, result:this.result };
    setTimeout(()=> this.onResolve(this.result==="goal" ? 1 : 0, detail), 800);
  }

  _loop(){
    const draw = (now)=>{
      this._draw((now||0)/1000);
      this._raf = requestAnimationFrame(draw);
    };
    draw(0);
  }

  _draw(t){
    const ctx = this.ctx, sit = this.sit;
    this.view.ball = { x:this.ball.x, y:this.ball.y, z:this.ball.lift, spin: this.phase==="animating" ? 14 : 0 };
    SoccerKit.drawScene(ctx, this.W, this.H, this.k, this.view, t);

    // the three delivery targets; the one the swipe points at lights up
    const aimed = this._zoneFor(this.vec);
    CORNER_ZONES.forEach(z=>{
      const w = sit.cornerTargets[z.id], p = this._px(w.x, w.y);
      const chosen = (this.chosen || aimed)===z.id, cover = this.covered===z.id && this.phase==="landed";
      const pulse = 1 + Math.sin(t*4 + z.id.charCodeAt(0))*0.07;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = chosen ? "rgba(255,225,60,.4)" : cover ? "rgba(255,80,70,.28)" : "rgba(255,236,90,.16)";
      ctx.strokeStyle = cover ? "rgba(255,90,80,.9)" : "rgba(255,236,90,.85)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 15*pulse, 9.5*pulse, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 7*pulse, 4.4*pulse, 0, 0, Math.PI*2); ctx.stroke();
      if(!this.chosen){
        ctx.save();
        ctx.font = `700 11px ${SoccerKit.FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.direction = "rtl";
                const tw = ctx.measureText(z.label).width + 12;
        ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.beginPath(); ctx.roundRect(p.x - tw/2, p.y + 18, tw, 16, 8); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.fillText(z.label, p.x, p.y + 26.5);
        ctx.restore();
      }
    });

    const b = this._px(this.ball.x, this.ball.y);
    if(this.phase==="idle"){
      if(this.vec) drawSwipeArrow(ctx, b, { x:b.x+this.vec.dx, y:b.y+this.vec.dy }, aimed ? "#e0b13c" : "#cfd3d6");
      else { const m = sit.cornerTargets.M; drawSwipeGhost(ctx, b, this._px(m.x, m.y), t); }
    }
  }
}
