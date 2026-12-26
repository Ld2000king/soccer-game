// ===== Close-up swipe-to-dribble minigame =====
// Swipe left/right (or a short tap for straight through the middle) to pick
// a lane past the defender. A close-up from behind you, drawn with the pitch's own scene.

const DRIBBLE_LANES = [
  { id:"L", x:-2.7 },
  { id:"C", x:0 },
  { id:"R", x:2.7 }   // metres from where you stand,
];

function dribbleLaneIndex(id){ return DRIBBLE_LANES.findIndex(l=>l.id===id); }
function dribbleLanesAdjacent(a,b){
  if(a===b) return false;
  return Math.abs(dribbleLaneIndex(a)-dribbleLaneIndex(b))===1;
}

class DribbleChallenge{
  constructor(canvas, hint, {attackerSkill, defenderSkill, kits, heroLook}){
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.hint = hint;
    this.heroLook = heroLook || { skin:"#e3a97f", hair:"#6a4424" };
    this.attackerSkill = attackerSkill;
    this.defenderSkill = defenderSkill;
    // both figures wear their real club's colours; the caller resolves any clash
    this.kits = kits || { mine:{shirt:"#00b386", shorts:"#ffd23f"}, theirs:{shirt:"#d21f3c", shorts:"#ffffff"} };
    Object.assign(this, hiDpi(canvas));   // W, H, and k device pixels per unit
    this.locked = false;
    this.phase = "idle"; // idle -> animating -> done
    this.time = 0;
    this._raf = null;
    this._down = null;

    // you on the edge of the box, him between you and the goal
    this.hero = { team:"home", x:34, y:27, pose:"jog", num:10, marker:true, look:this.heroLook };
    this.defender = { team:"away", x:34, y:21.6, pose:"idle", num:4 };
    this.view = {
      type:"dribble", hero:this.hero, home:{ kit:this.kits.mine }, away:{ kit:this.kits.theirs, gkKit:keeperKitFor(this.kits.theirs, this.kits.mine) },
      boards:["STAR STRIKER", "MATCHDAY", "STAR STRIKER", "GOAL!"],
      players:[this.hero, this.defender, { team:"away", role:"gk", pose:"keeper", x:34, y:1.5 }],
      ball:{ x:34.5, y:26.1, z:0 },
      camera:{ x:34, y:23, zoom:27, tilt:0.44, screenY:0.68 },
      markers:[
        { type:"control", at:[34.5, 26.1], r:0.8 },
        { type:"run", from:[33.2, 25.8], to:[31.3, 21.2] },
        { type:"run", from:[34.9, 25.8], to:[36.7, 21.2] },
      ],
    };
  }

  start(onResolve){
    this.onResolve = onResolve;
    this.hint.textContent = "החלק אצבע שמאלה או ימינה כדי לעבור את המגן";
    this._loop();
    this._downHandler = (ev)=>{ if(this.locked) return; this._down = this._pt(ev); };
    this._upHandler = (ev)=>{
      if(this.locked || !this._down) return;
      const up = this._pt(ev);
      const dx = up.x - this._down.x;
      this._down = null;
      let laneId = "C";
      if(dx < -20) laneId = "L";
      else if(dx > 20) laneId = "R";
      this._resolve(laneId);
    };
    this.canvas.addEventListener("pointerdown", this._downHandler);
    this.canvas.addEventListener("pointerup", this._upHandler);
  }

  stop(){
    if(this._raf) cancelAnimationFrame(this._raf);
    if(this._downHandler) this.canvas.removeEventListener("pointerdown", this._downHandler);
    if(this._upHandler) this.canvas.removeEventListener("pointerup", this._upHandler);
  }

  _pt(ev){
    return canvasPoint(this.canvas)(ev);
  }

  _resolve(userLaneId){
    this.locked = true;
    // Same rule as the shootout: what the player watches decides it. The defender either
    // ends up in the lane you took and wins the ball, or he is in another one and you are
    // past him. Next door to you he may still get across; that is the only skill roll.
    let defLaneId = this._defenderPick(userLaneId);
    if(dribbleLanesAdjacent(userLaneId, defLaneId) && Math.random() >= this._brushChance()) defLaneId = userLaneId;
    const success = userLaneId!==defLaneId;

    this._animate(userLaneId, defLaneId, success, ()=>{
      // after the play, so the hint no longer gives the result away up front
      this.hint.textContent = success ? "עבר את המגן!" : "המגן חטף את הכדור!";
      // the pitch replays exactly this: the lane you took and the lane the defender read
      const detail = { lane:userLaneId, defLane:defLaneId };
      setTimeout(()=> this.onResolve(success ? 1 : 0, detail), 450);
    });
  }

  // defender "reads" the dribbler; better defenderSkill relative to attackerSkill = more likely correct
  _defenderPick(userLaneId){
    const readChance = Math.max(0.12, Math.min(0.7, 0.22 + (this.defenderSkill-this.attackerSkill)/150));
    if(Math.random() < readChance) return userLaneId;
    const others = DRIBBLE_LANES.filter(l=>l.id!==userLaneId);
    return randPick(others).id;
  }

  // only used for the contested case: he starts for the lane next to yours, and the
  // better you are the likelier you are gone before he can get across
  _brushChance(){
    return Math.max(0.2, Math.min(0.92, 0.62 + (this.attackerSkill-this.defenderSkill)/140));
  }

  _animate(userLaneId, defLaneId, success, done){
    const hero = this.hero, d = this.defender, b = this.view.ball;
    const x = 34 + DRIBBLE_LANES[dribbleLaneIndex(userLaneId)].x, dx = 34 + DRIBBLE_LANES[dribbleLaneIndex(defLaneId)].x;
    this.phase = "animating";
    // a sliding tackle that arrives boots first at (tx, ty)
    const slide = (tx, ty)=>{ const ex = tx-d.x, ey = ty-d.y, L = Math.hypot(ex, ey) || 1, k = Math.max(.25, (L-1.05)/L); d.pose = "slide"; d.act = 0; d.lookAt = { x:d.x+ex/L*30, y:d.y+ey/L*30 }; return { x:d.x+ex*k, y:d.y+ey*k }; };
    this.view.markers.length = 1;
    hero.pose = "run"; b.spin = 12;
    const move = (dur, legs)=> new Promise(ok=>{
      const from = legs.map(([o, to])=> Object.fromEntries(Object.keys(to).map(k=> [k, o[k] || 0]))), t0 = performance.now();
      const step = (now)=>{
        const p = Math.max(0, Math.min(1, (now-t0)/dur));
        legs.forEach(([o, to, ease], i)=>{ const e = ease ? ease(p) : p; for(const k in to) o[k] = from[i][k] + (to[k]-from[i][k])*e; });
        if(p<1) requestAnimationFrame(step); else ok();
      };
      requestAnimationFrame(step);
    });
    const quick = p=> 1-Math.pow(1-p, 2);
    (async ()=>{
      if(success){
        // he commits to the other lane while you go by, and stays behind you
        const to = slide(dx, 23);
        await move(480, [[hero, { x, y:22.6 }], [b, { x:x+0.4, y:21.5 }], [d, to, quick], [d, { act:.5 }]]);
        await move(600, [[hero, { y:15.2 }], [b, { y:14.1 }], [d, { act:1 }]]);
        d.pose = "idle";
      } else {
        // he steps across in front of you, the ball stops at his feet and he leaves with it
        const to = slide(x, 23.4), out = x>34 ? -1.7 : 1.7;
        await move(430, [[hero, { x, y:24.6 }], [b, { x, y:23.4 }], [d, to, quick], [d, { act:.45 }]]);
        this.view.markers[0].type = "danger";
        hero.pose = "trip"; hero.act = 0;
        await move(480, [[b, { x:x+out*.7, y:24.6 }, quick], [d, { act:1 }], [hero, { act:.5, y:24 }]]);
        d.pose = "run"; d.lookAt = null;
        await move(520, [[d, { x:x+out, y:26.4 }], [b, { x:x+out, y:27.4 }], [hero, { act:1 }]]);
        hero.pose = "idle";
      }
      done();
    })();
  }

  _loop(){
    const draw = (t)=>{
      this.time = (t||performance.now())/1000;
      this._draw();
      if(this.phase!=="done") this._raf = requestAnimationFrame(draw);
    };
    draw();
  }

  _draw(){
    const b = this.view.ball;
    this.view.markers[0].at = [b.x, b.y];
    SoccerKit.drawScene(this.ctx, this.W, this.H, this.k, this.view, this.time);
  }
}
