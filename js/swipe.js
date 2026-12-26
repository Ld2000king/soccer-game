// ===== Swipe input shared by every kick, pass and dive =====
// One gesture everywhere: put a finger down, drag, let go. The swipe is read as a
// vector, so it works from wherever the finger lands, not only from the ball.

class SwipeInput{
  // toLocal(ev) → {x,y} in the coordinates the caller draws in.
  // onMove(v|null) runs while dragging (null when the drag is dropped);
  // onSwipe(v) on release. Return false from it to refuse the swipe and wait for another.
  constructor(el, { toLocal, onMove, onSwipe }){
    this.el = el;
    this.start = null; this.id = null;
    const vec = (ev)=>{
      const p = toLocal(ev), s = this.start;
      return { x0:s.x, y0:s.y, x1:p.x, y1:p.y, dx:p.x-s.x, dy:p.y-s.y, len:Math.hypot(p.x-s.x, p.y-s.y) };
    };
    this.h = {
      pointerdown: (ev)=>{
        if(this.id!=null) return;            // a second finger doesn't restart the swipe
        this.id = ev.pointerId;
        this.start = toLocal(ev);
        // keep getting events when the finger leaves the canvas
        try{ el.setPointerCapture(ev.pointerId); }catch(e){}
      },
      pointermove: (ev)=>{ if(ev.pointerId===this.id && onMove) onMove(vec(ev)); },
      pointerup: (ev)=>{
        if(ev.pointerId!==this.id) return;
        const v = vec(ev);
        this.id = null; this.start = null;
        if(onSwipe(v)===false){ if(onMove) onMove(null); }
        else this.stop();
      },
      pointercancel: (ev)=>{
        if(ev.pointerId!==this.id) return;
        this.id = null; this.start = null;
        if(onMove) onMove(null);
      },
    };
    for(const k in this.h) el.addEventListener(k, this.h[k]);
  }
  stop(){ for(const k in this.h) this.el.removeEventListener(k, this.h[k]); }
}

// Draw a minigame canvas at the screen's real resolution while its code keeps working in
// the logical size written in index.html. Returns that size and the scale to draw at.
function hiDpi(canvas){
  if(!canvas._w){ canvas._w = canvas.width; canvas._h = canvas.height; }
  const k = Math.min(window.devicePixelRatio||1, 3);
  canvas.width = Math.round(canvas._w*k); canvas.height = Math.round(canvas._h*k);
  return { W:canvas._w, H:canvas._h, k };
}

// pointer position in a canvas's own pixels, whatever size CSS shows it at
function canvasPoint(canvas){
  return (ev)=>{
    const r = canvas.getBoundingClientRect();
    return { x:(ev.clientX-r.left)*(canvas._w||canvas.width)/r.width, y:(ev.clientY-r.top)*(canvas._h||canvas.height)/r.height };
  };
}

// The live aim: an arrow that thickens from the ball toward its head
function drawSwipeArrow(ctx, from, to, color){
  const a = Math.atan2(to.y-from.y, to.x-from.x), len = Math.hypot(to.x-from.x, to.y-from.y);
  if(len < 12) return;
  ctx.save();
  ctx.translate(from.x, from.y); ctx.rotate(a);
  const body = len-13;
  ctx.beginPath();
  ctx.moveTo(8, -1.5); ctx.lineTo(body, -4.5); ctx.lineTo(body, -11); ctx.lineTo(len, 0);
  ctx.lineTo(body, 11); ctx.lineTo(body, 4.5); ctx.lineTo(8, 1.5); ctx.closePath();
  ctx.lineJoin = "round"; ctx.lineWidth = 4; ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.stroke();
  ctx.fillStyle = color || "#ffe13a"; ctx.fill();
  ctx.restore();
}

// Before the first touch: a fingertip that keeps sliding along the gesture
function drawSwipeGhost(ctx, from, to, t){
  const k = Math.min(1, (t%1.7)/1.0), fade = t%1.7 > 1 ? Math.max(0, 1-(t%1.7-1)/0.35) : 1;
  const e = k*k*(3-2*k);
  const x = from.x+(to.x-from.x)*e, y = from.y+(to.y-from.y)*e;
  ctx.save();
  ctx.globalAlpha = fade*0.9;
  const g = ctx.createLinearGradient(from.x, from.y, x+0.01, y+0.01);
  g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,.75)");
  ctx.strokeStyle = g; ctx.lineWidth = 9; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(x, y); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// The ball on a patch of grass, used by the shooting and passing drills: swipe up to
// strike it. The swipe's moment is what the timing bar above it scores.
class SwipePad{
  constructor(canvas, onKick){
    this.canvas = canvas; this.ctx = canvas.getContext("2d"); this.onKick = onKick;
    this.vec = null; this.shot = null; this.raf = null;
    this.size = hiDpi(canvas);
  }
  start(){
    this.input = new SwipeInput(this.canvas, {
      toLocal: canvasPoint(this.canvas),
      onMove: (v)=>{ this.vec = v; },
      onSwipe: (v)=>{
        if(v.dy > -24) return false;
        this.vec = null;
        this.shot = { t0:performance.now(), dx:v.dx/v.len, dy:v.dy/v.len };
        this.onKick();
      },
    });
    const loop = (now)=>{ this._draw(now); this.raf = requestAnimationFrame(loop); };
    loop(performance.now());
  }
  stop(){ cancelAnimationFrame(this.raf); if(this.input) this.input.stop(); }
  _draw(now){
    const ctx = this.ctx, { W, H, k:px } = this.size, P = SoccerKit.PAL;
    ctx.setTransform(px, 0, 0, px, 0, 0);
    if(window.Arena3D && Arena3D.drawPad(ctx, W, H, px, this.shot && { ...this.shot, k:Math.min(1, (now-this.shot.t0)/620) }, now/1000)){
      const from = { x:W/2, y:H-26 };
      if(this.shot) return;
      if(this.vec) drawSwipeArrow(ctx, from, { x:from.x+this.vec.dx, y:from.y+this.vec.dy }, this.vec.dy < -24 ? "#ffe13a" : "#cfd3d6");
      else drawSwipeGhost(ctx, { x:from.x, y:from.y-18 }, { x:from.x, y:26 }, now/1000);
      return;
    }
    for(let i=0;i<5;i++){ ctx.fillStyle = i%2 ? P.grassA : P.grassB; ctx.fillRect(0, H/5*i, W, H/5+1); }
    this.noise = this.noise || SoccerKit.makeNoisePattern(ctx);
    ctx.fillStyle = this.noise; ctx.fillRect(0, 0, W, H);
    const from = { x:W/2, y:H-30 };
    let x = from.x, y = from.y, r = 15;
    if(this.shot){
      const k = Math.min(1, (now-this.shot.t0)/420);
      x += this.shot.dx*k*H*1.3; y += this.shot.dy*k*H*1.3; r -= k*6;
    } else if(this.vec) drawSwipeArrow(ctx, from, { x:from.x+this.vec.dx, y:from.y+this.vec.dy }, this.vec.dy < -24 ? "#ffe13a" : "#cfd3d6");
    ctx.fillStyle = "rgba(0,25,0,.35)";
    ctx.beginPath(); ctx.ellipse(x+5, y+r*0.8, r*1.05, r*0.4, 0, 0, Math.PI*2); ctx.fill();
    SoccerKit.drawBallIcon(ctx, x, y, r, this.shot ? now/60 : 0);
    if(!this.shot && !this.vec) drawSwipeGhost(ctx, { x:from.x, y:from.y-20 }, { x:from.x, y:22 }, now/1000);
  }
}
