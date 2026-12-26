// ===== Drawn effects over a situation on the pitch =====
// Hard-edged ink puffs, a burst at the kick, a trail behind the ball, and speed lines for
// a goal (and confetti when it is yours). It only watches the situation being played (js/situation.js) and draws
// on top of it: nothing here moves a player, changes a result or takes any extra time.
(function(){
  const INK = "#141624", TAU = Math.PI*2, still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  let sit = null, last = 0, bits = [], trail = [], seen = new WeakMap(), ripple = 0, tally = 0, goalAt = -9, kickAt = -9;
  const rnd = (a, b)=> a+Math.random()*(b-a);

  function reset(s){ sit = s; tally = (s[s.me] || s.home).score; bits = []; trail = []; seen = new WeakMap(); ripple = 0; goalAt = kickAt = -9; last = 0; }

  // spiky star, for contact
  function burst(ctx, x, y, r, turn, fill){
    ctx.beginPath(); for(let i=0;i<20;i++){ const a = turn+i/20*TAU, k = i%2 ? r*(.52+.1*Math.sin(i*2.7)) : r*(.9+.18*Math.sin(i*4.1)); ctx.lineTo(x+Math.cos(a)*k, y+Math.sin(a)*k); } ctx.closePath();
    ctx.lineJoin = "round"; ctx.lineWidth = Math.max(3, r*.16); ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = fill; ctx.fill();
  }
  function puff(ctx, x, y, r, k){
    const n = 4, q = i=> [x+Math.cos(i*1.9)*r*.7*(1+k*.5), y-Math.abs(Math.sin(i*2.3))*r*.6-k*r*.6, r*(.62-.12*(i%2))*(1-k*k)];
    ctx.fillStyle = INK; for(let i=0;i<n;i++){ const [a, b, s] = q(i); ctx.beginPath(); ctx.arc(a, b, s+1.8, 0, TAU); ctx.fill(); }
    for(let i=0;i<n;i++){ const [a, b, s] = q(i); ctx.fillStyle = "#b9bdc9"; ctx.beginPath(); ctx.arc(a, b, s, 0, TAU); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(a-s*.12, b-s*.2, s*.8, 0, TAU); ctx.fill(); }
  }

  function draw(ctx, W, H, s, t, cam){
    if(s!==sit) reset(s);
    const dt = Math.min(.1, Math.max(0, t-last)); last = t; if(still) return;
    const b = s.ball, B = b && cam.proj(b.x, b.y, .3+(b.z||0));

    // dust where someone is really running
    for(const p of s.players){
      const was = seen.get(p) || { x:p.x, y:p.y, d:0, k:p.kickStarted }, d = Math.hypot(p.x-was.x, p.y-was.y);
      was.d += d < 2 ? d : 0; was.x = p.x; was.y = p.y;
      if(was.d > (p.pose==="slide" ? .45 : 1.5)){ was.d = 0; bits.push({ kind:"puff", x:p.x, y:p.y, t0:t, life:.38, s:rnd(.28, .42) }); }
      if(p.kickStarted!==was.k){ was.k = p.kickStarted; kickAt = t+SoccerKit.KICK.time*SoccerKit.KICK.hit; }
      seen.set(p, was);
    }
    if(b && kickAt > 0 && t >= kickAt){ bits.push({ kind:"burst", x:b.x, y:b.y, z:.3+(b.z||0), t0:t, life:.16, s:1.15, a:rnd(0, 6) }, { kind:"puff", x:b.x, y:b.y, t0:t, life:.45, s:.6 }); kickAt = -9; }

    // the ball's trail, a tapering ribbon while it flies
    if(b){ const p = trail[trail.length-1]; if(!p || Math.hypot(b.x-p.x, b.y-p.y, (b.z||0)-p.z) > .12) trail.push({ x:b.x, y:b.y, z:b.z||0, t }); trail = trail.filter(q=> t-q.t < .22); }
    const tail = trail[0], quick = tail && b && Math.hypot(b.x-tail.x, b.y-tail.y)/Math.max(.05, t-tail.t) > 11;
    if(quick && trail.length > 2){
      const pts = trail.map(q=> cam.proj(q.x, q.y, .3+q.z)), w = B.s*.27, dx = B.x-pts[0].x, dy = B.y-pts[0].y, l = Math.hypot(dx, dy) || 1, nx = -dy/l, ny = dx/l;
      if(l > w*2) for(const [k, col] of [[1.35, INK], [1, "#fff"], [.45, "#d9a441"]]){
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); pts.forEach((q, i)=>{ const v = w*k*i/pts.length; ctx.lineTo(q.x+nx*v, q.y+ny*v); }); ctx.lineTo(B.x-dx/l*w, B.y-dy/l*w);
        for(let i=pts.length-1;i>0;i--){ const v = w*k*i/pts.length; ctx.lineTo(pts[i].x-nx*v, pts[i].y-ny*v); } ctx.fill();
      }
    }

    // a goal: burst in the net, speed lines, confetti
    const top = s.netRipple ? s.netRipple.top || 0 : 0;
    if(top > .3 && ripple <= .3 && b){
      goalAt = t; bits.push({ kind:"burst", x:b.x, y:b.y, z:.3+(b.z||0), t0:t, life:.3, s:2.4, a:rnd(0, 6) });
      const mine = s[s.me] || s.home, ours = mine.score > tally, col = [mine.kit.shirt, mine.kit.shorts, "#d9a441", "#fff"];
      if(ours) for(let i=0;i<46;i++) bits.push({ kind:"paper", px:rnd(0, W), py:rnd(-H*.35, -10), vx:rnd(-30, 30), vy:rnd(190, 380), t0:t, life:2.6, s:rnd(5, 10), a:rnd(0, 6), w:rnd(-9, 9), col:col[i%4] });
    }
    ripple = top; tally = (s[s.me] || s.home).score;

    bits = bits.filter(q=> t-q.t0 < q.life);
    for(const q of bits){
      const k = (t-q.t0)/q.life;
      if(q.kind==="paper"){ q.px += q.vx*dt; q.py += q.vy*dt; q.a += q.w*dt; ctx.save(); ctx.translate(q.px, q.py); ctx.rotate(q.a); ctx.scale(1, Math.abs(Math.cos(q.a*1.7))*.8+.2); ctx.fillStyle = INK; ctx.fillRect(-q.s/2-1.5, -q.s/2-1.5, q.s+3, q.s+3); ctx.fillStyle = q.col; ctx.fillRect(-q.s/2, -q.s/2, q.s, q.s); ctx.restore(); continue; }
      const P = cam.proj(q.x, q.y, q.z || 0);
      if(q.kind==="puff") puff(ctx, P.x, P.y, P.s*q.s, k); else { const r = P.s*q.s*(k < .3 ? .6+k*1.5 : 1.05); burst(ctx, P.x, P.y, r, q.a, "#d9a441"); if(k < .6) burst(ctx, P.x, P.y, r*.5, q.a+.3, "#fff"); }
    }
    const g = t-goalAt;
    if(g >= 0 && g < .5 && B){
      const step = Math.floor(g*20), r0 = Math.hypot(W, H);
      for(let i=0;i<26;i++){ const a = i/26*TAU+Math.sin(i*7.3+step*2.1)*.1, w = (.012+.02*Math.abs(Math.sin(i*3.1+step)))*(1-g*1.6), near = r0*(.3+.16*Math.abs(Math.sin(i*5.7+step*1.3)));
        ctx.fillStyle = i%3 ? "#fff" : INK; ctx.beginPath(); ctx.moveTo(B.x+Math.cos(a)*near, B.y+Math.sin(a)*near); ctx.lineTo(B.x+Math.cos(a-w)*r0, B.y+Math.sin(a-w)*r0); ctx.lineTo(B.x+Math.cos(a+w)*r0, B.y+Math.sin(a+w)*r0); ctx.fill(); }
    }
  }
  window.InkFX = { draw };
})();
