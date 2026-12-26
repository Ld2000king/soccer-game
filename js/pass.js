// ===== Pass: swipe on the pitch itself, from the ball toward a teammate =====
// No panel and no timing bar. The swipe's direction picks the receiver, and an
// opponent patrols each passing lane, so you wait for the lane to open. What the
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
    const s = this.sit;
    this.mates = s.players.filter(p=> p.team===s.me && p!==s.hero && p.role!=="gk");
    this.foes = s.players.filter(p=> p.team===s.them && p.role!=="gk");
    this.aim = null;
    this._raf = null;
  }

  start(onResolve){
    this.onResolve = onResolve;
    this.say("החלק מהכדור אל שחקן פנוי");
    this.mates.forEach(m=>{ m.call = true; });
    this._assignPatrols();
    this.input = new SwipeInput(this.el, {
      toLocal: (ev)=>({ x:ev.clientX, y:ev.clientY }),
      onMove: (v)=> this._preview(v),
      onSwipe: (v)=>{
        if(v.len < 30){ this.say("החלק רחוק יותר, אל השחקן שלך"); return false; }
        this._resolve(v);
      },
    });
    this.t0 = performance.now();
    const loop = (now)=>{ this._patrol((now-this.t0)/1000); this._raf = requestAnimationFrame(loop); };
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

  // each lane gets the closest free opponent, stepping in and out of it
  _assignPatrols(){
    const free = this.foes.slice(), b = this.sit.ball;
    this.patrols = [];
    this.mates.forEach((m, i)=>{
      if(!free.length) return;
      free.sort((p, q)=> this._lane(b, m, p).d - this._lane(b, m, q).d);
      const foe = free.shift(), at = Math.max(0.35, Math.min(0.75, this._lane(b, m, foe).k));
      const dx = m.x-b.x, dy = m.y-b.y, L = Math.hypot(dx, dy) || 1;
      foe.pose = "jog";
      this.patrols.push({ foe, cx:b.x+dx*at, cy:b.y+dy*at, nx:-dy/L, ny:dx/L, x0:foe.x, y0:foe.y, ph:i*2.1 });
    });
  }
  _patrol(t){
    const k = Math.min(1, t/0.6), e = k*k*(3-2*k);
    this.patrols.forEach(p=>{
      const off = Math.sin(t*this.pace + p.ph)*3.6;
      p.foe.x = p.x0 + (p.cx+p.nx*off - p.x0)*e;
      p.foe.y = p.y0 + (p.cy+p.ny*off - p.y0)*e;
    });
  }

  _cam(){ const c = this.view.canvas; return SoccerKit.makeCamera(c.clientWidth, c.clientHeight, this.sit.camera); }

  // where a swipe sends the ball: the teammate it points at, or empty grass
  _read(v){
    const cam = this._cam(), b = this.sit.ball;
    const o = cam.proj(b.x, b.y), g = cam.unproj(o.x+v.dx/v.len*100, o.y+v.dy/v.len*100);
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

  _resolve(v){
    const { mate, to } = this._read(v), b = { x:this.sit.ball.x, y:this.sit.ball.y };
    cancelAnimationFrame(this._raf);
    let cutter = null, at = null;
    this.foes.forEach(f=>{
      const l = this._lane(b, to, f);
      if(l.d <= this.cut && l.k > 0.08 && (!at || l.k < at.k)){ cutter = f; at = l; }
    });
    const detail = { result: cutter ? "cut" : mate ? "ok" : "miss", mate, cutter, to: cutter ? { x:at.x, y:at.y } : to };
    this.onResolve(detail.result==="ok" ? 1 : 0, detail);
  }
}
