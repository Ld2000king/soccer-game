// ===== The entry screen =====
// Three looks drawn by js/arena-game.js: "kick" (swipe the ball into the goal to go in),
// "tunnel" (your player about to walk out) and "locker" (your shirt on its hook). Whoever has
// no player yet always gets the kick, and only that. With a career the look is drawn at
// random on every visit, never the same one twice running.

const Entry = {
  KINDS:["kick", "tunnel", "locker"],
  LAST_KEY:"starStrikerEntry",

  start({ onNew, onContinue }){
    this.el = $("#screen-menu"); this.canvas = $("#entry-canvas"); this.ctx = this.canvas.getContext("2d");
    this.onNew = onNew; this.onContinue = onContinue;
    const save = Career.peekSave(), p = save && save.player;
    this.saved = !!p;
    this.kind = this.saved ? this._pick() : "kick";
    this.el.dataset.kind = this.kind;
    this.me = this._me(p);

    const words = { kick:this.saved ? "בעט לשער כדי להמשיך" : "בעט לשער כדי להתחיל", tunnel:"עולים למגרש", locker:"המשך קריירה" };
    const main = $("#btn-continue"), who = $("#entry-who");
    // the kick is only offered once there is a ball to kick
    this.cue = words[this.kind];
    main.textContent = this.kind!=="kick" ? this.cue : this.saved ? "המשך קריירה" : "מתחילים";
    $("#btn-new-game").hidden = !this.saved;
    if(this.saved && this.kind!=="kick"){
      const b = document.createElement("b"); b.textContent = p.name;
      who.append(b, `${this.me.club.name}, עונה ${save.season}, שבוע ${save.week}`);
    }
    main.addEventListener("click", ()=> this.kind==="kick" ? this._kick({ x:2.3, y:1.7 }) : this._leave());
    $("#btn-new-game").addEventListener("click", ()=>{ if(!this.left){ this.left = performance.now(); this._go(this.onNew); } });
    if(this.kind==="kick") this._listen();
    this._loop();
  },

  _pick(){
    let last = null; try{ last = localStorage.getItem(this.LAST_KEY); }catch(e){}
    const kind = randPick(this.KINDS.filter(k=> k!==last));
    try{ localStorage.setItem(this.LAST_KEY, kind); }catch(e){}
    return kind;
  },

  _me(p){
    const club = p && CLUBS.find(c=> c.id===p.clubId);
    if(!club) return { kit:{ shirt:"#ffd21a", shorts:"#1c3fb0" }, look:resolveLook(defaultLook()), name:"", ground:"classic", club:{ name:"" } };
    return { kit:matchKits(club, club).mine, look:resolveLook({ ...defaultLook(), ...p.look }), name:p.name || "", ground:stadiumFor(club), club };
  },

  _listen(){
    this.input = new SwipeInput(this.canvas, {
      toLocal: ev=>{ const r = this.canvas.getBoundingClientRect(); return { x:ev.clientX-r.left, y:ev.clientY-r.top }; },
      onMove: v=>{ this.vec = v; },
      onSwipe: v=>{
        this.vec = null;
        const at = this.spots;
        if(!at || this.left) return false;
        if(v.len < 12 && Math.hypot(v.x1-at.ball.x, v.y1-at.ball.y) < 60){ this._kick({ x:2.3, y:1.7 }); return; }   // a tap on the ball will do
        if(v.dy > -30) return false;
        const up = at.ball.y-at.line.y;
        this._kick({ x:Math.max(-3.2, Math.min(3.2, v.dx/-v.dy*up/at.m)), y:Math.max(.35, Math.min(2.05, (-v.dy/this.H-.12)*7)) });
      },
    });
  },

  _kick(aim){
    if(this.left) return;
    if(!this.spots){ this._leave(); return; }        // no 3D: nothing to kick, just go in
    this.aim = aim; this.left = performance.now(); this.dur = 620;
    this.el.classList.add("leaving");
    setTimeout(()=> this.el.classList.add("goal"), 640);
    setTimeout(()=> this._go(), 1650);
  },
  _leave(){
    if(this.left) return;
    this.left = performance.now(); this.dur = 900;
    if(!this.spots){ this._go(); return; }
    this.el.classList.add("leaving");
    setTimeout(()=> this._go(), 700);
  },
  _go(then = this.saved ? this.onContinue : this.onNew){
    this.el.classList.add("gone");
    setTimeout(()=>{
      this.over = true; cancelAnimationFrame(this.raf);
      if(this.input) this.input.stop();
      if(window.Arena3D) Arena3D.closeEntry(then===this.onContinue && this.kind==="kick");
      then();
    }, 260);
  },

  _loop(){
    const frame = now=>{
      if(this.over) return;
      this.raf = requestAnimationFrame(frame);
      this._draw(now);
    };
    this.raf = requestAnimationFrame(frame);
  },
  _draw(now){
    if(!window.Arena3D) return;
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio||1, 2), W = c.clientWidth, H = c.clientHeight;
    if(!W || !H) return;
    this.H = H;
    if(c.width!==Math.round(W*dpr) || c.height!==Math.round(H*dpr)){ c.width = Math.round(W*dpr); c.height = Math.round(H*dpr); }
    const t = now/1000, go = this.left && this.dur ? Math.min(1, Math.max(0, (now-this.left)/this.dur)) : 0;
    const spots = Arena3D.drawEntry(this.ctx, W, H, dpr, this.kind, this.me, t, go, this.aim);
    if(!spots) return;                               // keeps the last picture if the phone gave up on 3D
    this.spots = spots;
    if(!this.el.classList.contains("ready")){ this.el.classList.add("ready"); $("#btn-continue").textContent = this.cue; }
    if(this.kind!=="kick" || this.left) return;
    const g = this.ctx, b = spots.ball;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if(this.vec) drawSwipeArrow(g, b, { x:b.x+this.vec.dx, y:b.y+this.vec.dy }, this.vec.dy < -30 ? "#ffe13a" : "#cfd3d6");
    else this._hint(g, b, { x:spots.line.x+2.7*spots.m, y:spots.line.y-1.9*spots.m }, t);
  },

  // chalk dots running from the ball to the top corner
  _hint(g, a, z, t){
    const q = { x:z.x, y:a.y-(a.y-z.y)*.35 }, at = k=>({ x:(1-k)*(1-k)*a.x+2*k*(1-k)*q.x+k*k*z.x, y:(1-k)*(1-k)*a.y+2*k*(1-k)*q.y+k*k*z.y });
    g.save(); g.fillStyle = g.strokeStyle = "#fff";
    for(let i=0;i<11;i++){ const k = .16+((i+t*2.2%1)/11)*.8, p = at(k); g.globalAlpha = Math.min(1, (k-.16)*9, (.97-k)*9); g.beginPath(); g.arc(p.x, p.y, 3.6, 0, Math.PI*2); g.fill(); }
    g.globalAlpha = 1; g.lineWidth = 6; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(z.x-15, z.y+17); g.lineTo(z.x, z.y); g.lineTo(z.x+15, z.y+17); g.stroke(); g.restore();
  },
};
