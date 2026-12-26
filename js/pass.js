// ===== Pass: swipe on the pitch itself, from the ball toward a teammate =====
// No panel and no timing bar. The swipe's direction picks the receiver, while the
// opponents run at you and across the passing lanes, so you look for the moment a lane
// is open; wait too long and the first of them takes the ball off you. What the
// player sees at the moment of release decides it: a swipe that points at nobody
// goes astray, and a lane with an opponent standing in it is cut out.

class PassSwipe{
  // el: the element that takes the swipe (the whole overlay). view: SituationView.
  constructor(el, hint, { view, mySkill, oppSkill, chemistry }){
    this.el = el; this.hint = hint; this.view = view; this.sit = view.sit;
    // metres either side of a teammate a pass can still be controlled from
    this.reach = 3 + (chemistry-50)/50*0.8;
    // metres an opponent covers either side of him
    this.cut = Math.max(0.75, Math.min(1.3, 1 + (oppSkill-mySkill)/130));
    this.pace = Math.max(1.5, Math.min(2.6, 2 + (oppSkill-mySkill)/80));
    // seconds before the first man goes in for the ball; nobody may tackle a keeper who holds it
    const s = this.sit;
    this.patience = s.hero.role==="gk" ? Infinity : Math.max(4.5, Math.min(7.5, 6 + (mySkill-oppSkill)/25));
    this.hold = s.hero.role==="gk" ? 4 : 2.9;
    this.mates = s.players.filter(p=> p.team===s.me && p!==s.hero && p.role!=="gk");
    this.foes = s.players.filter(p=> p.team===s.them && p.role!=="gk");
    this.aim = null;
    this._raf = null;
  }

  start(onResolve){
    this.onResolve = onResolve;
    this.say("החלק מהכדור אל שחקן פנוי");
    this.mates.forEach(m=>{ m.call = true; });
    this._assignPress();
    this.input = new SwipeInput(this.el, {
      toLocal: (ev)=>({ x:ev.clientX, y:ev.clientY }),
      onMove: (v)=>{ this.drag = v; this._preview(v); },
      onSwipe: (v)=>{
        this.drag = null;
        if(v.len < 30){ this.say("החלק רחוק יותר, אל השחקן שלך"); return false; }
        this._resolve(v);
      },
    });
    this.t0 = performance.now();
    let last = this.t0;
    const loop = (now)=>{
      const t = (now-this.t0)/1000;
      this._press(t, Math.min(0.05, Math.max(0, now-last)/1000)); last = now;
      if(t > this.patience-1.6 && !this.warned){ this.warned = true; this.say("מהר! הוא עליך"); }
      // a swipe already under way gets another second
      if(t > this.patience+(this.drag ? 1 : 0)) return this._tackled();
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop(){
    cancelAnimationFrame(this._raf);
    if(this.input) this.input.stop();
    this.sit.markers = this.sit.markers.filter(k=> k.type!=="swipe" && k.type!=="target");
  }

  say(text){ this.hint.textContent = text; }

  // distance from q to the segment a→b, and how far along it (0..1) the closest point is
  _lane(a, b, q){
    const dx = b.x-a.x, dy = b.y-a.y, L2 = dx*dx+dy*dy || 1;
    const k = Math.max(0, Math.min(1, ((q.x-a.x)*dx+(q.y-a.y)*dy)/L2));
    return { k, x:a.x+dx*k, y:a.y+dy*k, d:Math.hypot(a.x+dx*k-q.x, a.y+dy*k-q.y) };
  }

  // They come for you. The nearest one runs straight at the ball, then jockeys in front of it
  // and in the end tackles; one more runs down each passing lane, weaving across it; anyone
  // left over closes in without standing in a lane for good.
  _assignPress(){
    const free = this.foes.slice(), b = this.sit.ball, near = (p)=> Math.hypot(p.x-b.x, p.y-b.y);
    const angles = this.mates.map(m=> Math.atan2(m.y-b.y, m.x-b.x));
    free.sort((p, q)=> near(p)-near(q));
    this.press = [];
    const first = free.shift();
    if(first) this.press.push({ foe:first, role:"ball", ph:Math.random()*6.28 });
    this.mates.forEach((m, i)=>{
      if(!free.length) return;
      free.sort((p, q)=> this._lane(b, m, p).d - this._lane(b, m, q).d);
      const foe = free.shift(), L = Math.hypot(m.x-b.x, m.y-b.y) || 1;
      this.press.push({ foe, role:"lane", ux:(m.x-b.x)/L, uy:(m.y-b.y)/L, r:Math.max(6, Math.min(L*0.8, near(foe))), stop:Math.min(L*0.55, 6.5+i*1.5), ph:i*2.1 });
    });
    free.forEach(foe=> this.press.push({ foe, role:"close" }));
    // the middle of the teammates, seen from the ball: what the first man tries to shut
    this.mid = Math.atan2(angles.reduce((n, a)=> n+Math.sin(a), 0), angles.reduce((n, a)=> n+Math.cos(a), 0));
    this.press.forEach(p=>{ p.vx = p.vy = 0; p.foe.pose = "jog"; });
  }
  _press(t, dt){
    const b = this.sit.ball;
    this.press.forEach(p=>{
      const f = p.foe, dx = f.x-b.x, dy = f.y-b.y, d = Math.hypot(dx, dy) || 1;
      let tx = f.x, ty = f.y, top = 4.6;
      if(p.role==="ball"){
        // runs in, then shuffles from side to side an arm's length away
        const hold = this.hold;
        if(d > hold+1.6 && !p.set){ tx = b.x; ty = b.y; }
        else {
          p.set = true; f.guard = true;
          const a = this.mid+Math.sin(t*this.pace*0.8+p.ph)*1.15;
          tx = b.x+Math.cos(a)*hold; ty = b.y+Math.sin(a)*hold; top = 5;
        }
      } else if(p.role==="lane"){
        p.r = Math.max(p.stop, p.r-dt*2.6);
        const off = Math.sin(t*this.pace+p.ph)*3.6;
        tx = b.x+p.ux*p.r-p.uy*off; ty = b.y+p.uy*p.r+p.ux*off; top = 6.4;
        f.guard = p.r===p.stop;
      } else if(d > 9){
        // toward the ball, but never parked in the way of a pass
        const nx = f.x-dx/d*1.2, ny = f.y-dy/d*1.2;
        if(this.mates.every(m=> this._lane(b, m, { x:nx, y:ny }).d > 2.4)){ tx = nx; ty = ny; top = 3.6; } else f.guard = true;
      } else f.guard = true;
      // and they give each other room
      this.press.forEach(q=>{ const ex = f.x-q.foe.x, ey = f.y-q.foe.y, e = Math.hypot(ex, ey); if(q!==p && e > 0 && e < 3){ tx += ex/e*(3-e)*1.4; ty += ey/e*(3-e)*1.4; } });
      // speed up and slow down like a person, not a slider
      const gx = tx-f.x, gy = ty-f.y, g = Math.hypot(gx, gy) || 1, v = Math.min(top, g*5), k = 1-Math.exp(-7*dt);
      p.vx += (gx/g*v-p.vx)*k; p.vy += (gy/g*v-p.vy)*k;
      f.x += p.vx*dt; f.y += p.vy*dt;
    });
  }

  _cam(){ const c = this.view.canvas; return SoccerKit.makeCamera(c.clientWidth, c.clientHeight, this.sit.camera); }

  // where a swipe sends the ball: the teammate it points at, or empty grass
  _read(v){
    const cam = this._cam(), b = this.sit.ball;
    const o = cam.proj(b.x, b.y), g = cam.unproj(o.x+v.dx/v.len*30, o.y+v.dy/v.len*30);
    const L = Math.hypot(g.x-b.x, g.y-b.y) || 1, ux = (g.x-b.x)/L, uy = (g.y-b.y)/L;
    let mate = null, best = Infinity;
    this.mates.forEach(m=>{
      const mx = m.x-b.x, my = m.y-b.y, along = mx*ux+my*uy, off = Math.abs(mx*uy-my*ux);
      if(along > 2 && off <= this.reach && off/along < best){ best = off/along; mate = m; }
    });
    return { mate, to: mate ? { x:mate.x, y:mate.y } : { x:b.x+ux*17, y:b.y+uy*17 } };
  }

  _preview(v){
    const s = this.sit;
    s.markers = s.markers.filter(k=> k.type!=="swipe" && k.type!=="target" && k.type!=="pass");
    if(!v || v.len < 12) return;
    const { mate } = this._read(v);
    s.markers.push({ type:"swipe", dx:v.dx, dy:v.dy, ok:!!mate });
    if(mate) s.markers.push({ type:"target", at:[mate.x, mate.y], r:1.7 });
  }

  // too slow: the man in front of you goes in and wins it
  _tackled(){
    if(this.input) this.input.stop();
    const p = this.press.find(q=> q.role==="ball"), b = this.sit.ball;
    this.onResolve(0, { result:"tackled", mate:null, cutter:p.foe, to:{ x:b.x, y:b.y } });
  }

  _resolve(v){
    const { mate, to } = this._read(v), b = { x:this.sit.ball.x, y:this.sit.ball.y };
    cancelAnimationFrame(this._raf);
    let cutter = null, at = null;
    this.foes.forEach(f=>{
      const l = this._lane(b, to, f);
      if(l.d <= this.cut && l.k > 0.08 && (!at || l.k < at.k)){ cutter = f; at = l; }
    });
    const detail = { result: cutter ? "cut" : mate ? "ok" : "miss", mate, cutter, to: cutter ? { x:at.x, y:at.y } : to };
    // the rest keep the way they had on them for a step or two
    detail.coast = this.press.filter(p=> p.foe!==cutter).map(p=>({ foe:p.foe, x:p.foe.x+p.vx*0.4, y:p.foe.y+p.vy*0.4 }));
    this.onResolve(detail.result==="ok" ? 1 : 0, detail);
  }
}
