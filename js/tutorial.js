// ===== The first training session =====
// A new player learns the game by playing it. The coach runs a few real key moments (the same
// pitch, minigames and swipes as a match, js/match.js) that are set up to be won with the right
// gesture and tried again otherwise. Then he points out what matters on the dashboard.
// Nothing here changes the career. Career.state.tutorial ("practice", then "tour") remembers
// where a new player stopped; saves without it never see the tutorial unless they ask for it.

const COACH_LOOK = { skin:"#c98d5f", style:"buzz", hair:"#8d8d8d", boot:"#111111", beard:"#8d8d8d", acc:{} };

// focus: the part of the goal to hit. done: what the coach says once it worked, before the next lesson.
const LESSONS = {
  shootLow:{ type:"shoot", focus:{ row:1, col:2 }, text:"שים אצבע על הכדור והחלק אל הפינה המסומנת.",
    done:"גול! ככה בועטים.", again:"כמעט. עוד פעם, אל הפינה המסומנת." },
  shootHigh:{ type:"shoot", focus:{ row:0, col:0 }, text:"עכשיו לפינה הגבוהה. החלקה ארוכה מרימה את הכדור.",
    done:"איזו פינה! במשחק, גוון כדי שהשוער לא ינחש.", again:"כמעט. עוד פעם, החלקה ארוכה." },
  dribble:{ type:"dribble", text:"מגן מולך. החלק ימינה או שמאלה כדי לעבור אותו.",
    done:"השארת אותו מאחור!", again:"הוא קרא אותך. נסה שוב." },
  pass:{ type:"pass", text:"חכה שהיריב יזוז מהדרך, ואז החלק מהכדור אל שחקן פנוי.",
    done:"מסירה מצוינת! במשחק אל תתמהמה, הם באים לקחת לך את הכדור.", again:"החלק בדיוק לכיוון של אחד השחקנים שלך.", cut:"היריב עמד בדרך. חכה שיזוז ואז החלק." },
  defend:{ type:"defend", text:"הם תוקפים! לחץ \"עכשיו!\" כשהפס הזהוב בתוך האזור הירוק.",
    done:"ניקית בזמן!", again:"התזמון ברח. חכה שהפס ייכנס לירוק." },
  save:{ type:"save", focus:{ col:2 }, text:"הוא בועט לצד המסומן. החלק לשם כדי לצלול.",
    done:"הצלה! במשחק תצטרך לנחש לאן הוא בועט.", again:"עוד פעם, החלק לצד המסומן." },
  saveHigh:{ type:"save", focus:{ row:0, col:0 }, text:"עכשיו כדור גבוה. החלק באלכסון למעלה, אל הפינה.",
    done:"איזו צלילה!", again:"עוד פעם, באלכסון למעלה." },
  claim:{ type:"corner", text:"קרן נגדך. לחץ \"עכשיו!\" כשהפס הזהוב בתוך האזור הירוק.",
    done:"תפסת בביטחון!", again:"התזמון ברח. חכה שהפס ייכנס לירוק." },
};
const LESSON_PLAN = {
  FWD:["shootLow", "shootHigh", "dribble", "pass", "defend"],
  MID:["pass", "shootLow", "shootHigh", "dribble", "defend"],
  DEF:["defend", "pass", "dribble", "shootLow"],
  GK:["save", "saveHigh", "pass", "claim"],
};
const TOUR = [
  { at:".energy-pill", text:"זו האנרגיה שלך. משחק ואימון מורידים אותה, ומנוחה מחזירה." },
  { at:".sb-pill", text:"אלה סטארבקס. ככל שתשחק טוב יותר תרוויח יותר, ואיתם משדרגים כישורים." },
  { at:".dash-nav", text:"כאן קונים נעליים, משדרגים כישורים, בונים לייף סטייל וחותמים על חסויות." },
  { at:"#btn-play-match", text:"זהו, אתה מוכן. לחץ כאן למשחק הראשון שלך!", last:true },
];

const Tutorial = Object.assign(Object.create(MatchController), {
  // ---------- the session ----------
  start(){
    const p = Career.state.player, mine = Career.myClub();
    this.live = {};                                   // this run; a fresh one each time
    this.plan = LESSON_PLAN[p.position]; this.step = 0; this.tries = 0; this.lead = "";
    const rival = Career.state.clubs.find(c=> c.id!==mine.id);
    this.ctx = { homeClub:mine, awayClub:rival, myIsHome:true, p, score:{ home:0, away:0 }, minute:1, perf:{} };
    this.kits = matchKits(mine, rival);
    this._drawCoach();
    $("#minigame-overlay").classList.add("hidden", "coached");
    $("#match-end-overlay").classList.add("hidden");
    $("#match-log").innerHTML = "";
    showScreen("screen-match");
    SituationView.show(buildSituation(LESSONS[this.plan[0]].type, this.ctx, this.kits));
    SituationView.caption(null);
    this._card(`היי ${p.name}, ברוך הבא!`, "אני המאמן שלך. בוא נעשה אימון קצר על המגרש, ותוך דקה תדע לשחק.",
      "יאללה, מתחילים", ()=> this._lesson(), "דלג, אני כבר מכיר", ()=> this.quit());
  },

  // picks up where a new player closed the game
  resume(){
    const at = Career.state.tutorial;
    if(at==="practice") this.start();
    else if(at==="tour" && $("#screen-dashboard").classList.contains("active")) this.tour();
  },

  _mark(at){
    if(at) Career.state.tutorial = at; else delete Career.state.tutorial;
    Career.save();
  },

  _lesson(){
    const l = this.lesson = LESSONS[this.plan[this.step]];
    this.refused = 0;
    this.ctx.score = { home:0, away:0 };
    this.ctx.minute = this.step+1;
    this._resolveKeyMoment({ type:l.type });
    this._say(this.lead, l.text);
    $("#coach-steps").innerHTML = this.plan.map((_, i)=> `<i class="${i<this.step ? "past" : i===this.step ? "now" : ""}"></i>`).join("");
    $("#coach-steps").setAttribute("aria-label", `תרגיל ${this.step+1} מתוך ${this.plan.length}`);
  },

  _say(lead, text){
    $("#coach-lead").textContent = lead; $("#coach-lead").hidden = !lead;
    $("#coach-text").textContent = text;
  },

  // ---------- the hooks into the match code ----------
  _logEvent(){},
  _openMinigame(ev, kits){ if(this.live) MatchController._openMinigame.call(this, ev, kits); },

  // Same games, but the right gesture always works: the keeper goes the other way, the
  // defender buys the wrong side, and the timing bar is slow.
  _play(game, done){
    const l = this.lesson, f = l.focus;
    this.game = game;
    if(game instanceof AimShootout){
      game.focus = f;
      game.accept = (zone)=>{
        if(zone.col===f.col && (f.row==null || zone.row===f.row) || ++this.refused > 3) return true;
        this._say("", zone.col!==f.col ? "הכיוון קצת זז. החלק אל הפינה המסומנת."
          : game.mode==="save" ? "גבוה יותר! החלק באלכסון למעלה."
          : f.row===0 ? "קצר מדי. החלק ארוך יותר כדי שהכדור יעלה." : "ארוך מדי. החלקה קצרה שומרת את הכדור נמוך.");
        return false;
      };
      game._keeperDive = (id)=>{ const z = zoneById(id); return AIM_ZONES.find(o=> o.row!==z.row && o.col===(z.col===0 ? 2 : 0)).id; };
      if(game.mode==="save"){
        const resolve = game._resolve;
        game._resolve = function(id){ this._attackerShot = ()=> zoneById(id).col===f.col ? id : f.col===2 ? "BR" : "TL"; this._stretchSaveChance = ()=> 0; resolve.call(this, id); };
      }
    } else if(game instanceof DribbleChallenge){
      game._defenderPick = (lane)=> lane==="L" ? "R" : "L";
      game._brushChance = ()=> 1;
    } else if(game instanceof PassSwipe){
      game.cut = 0.75; game.pace = 1.1; game.patience = Infinity; game.hold = 4;   // they press, but nobody tackles you here
    } else if(game instanceof TimingBar){
      game.setZone(36, 58); game.speed = 0.8;
    }
    game.start(done);
    if(game.hint) game.hint.textContent = "";        // the coach has already said it
    this._finger(game);
  },

  async _finishKeyMoment(type, score, detail){
    this._stopFinger();
    $("#minigame-overlay").classList.add("hidden");
    SituationView.liftForPanel(null);
    this.game = null;
    const run = this.live;
    await SituationView.playOutcome(type, score > 0.5, detail);
    if(!run || run!==this.live) return;
    const l = this.lesson;
    if(score > 0.5 || ++this.tries >= 3){             // nobody gets stuck in training
      this.lead = score > 0.5 ? l.done : "לא נורא, זה יבוא במשחק.";
      this.tries = 0; this.step++;
    } else this.lead = detail && detail.result==="cut" ? l.cut : l.again;
    if(this.step < this.plan.length) this._lesson();
    else this._finished();
  },

  _finished(){
    this._mark("tour");
    SituationView.caption(null);
    const keeper = this.ctx.p.position==="GK";
    this._card("אתה מוכן לליגה!", keeper
      ? "גם פנדלים ובעיטות חופשיות עובדים אותו דבר: החלק לצד שאליו אתה רוצה לצלול."
      : this.ctx.p.position==="DEF" ? "כשמגיעה קרן נגדך, תזמן את הניקוי בדיוק כמו שעשית עכשיו."
      : "פנדל, בעיטה חופשית וקרן עובדים אותו דבר: מחליקים מהכדור אל המטרה.",
      "קח אותי לקבוצה", ()=>{ this._close(); goDashboard(); if($("#screen-dashboard").classList.contains("active")) this.tour(); });
  },

  // ---------- leaving ----------
  _close(){
    this.live = null;
    if(this.game) this.game.stop();
    this.game = null;
    this._stopFinger();
    $("#btn-match-timing-hit").onclick = null;
    $("#minigame-overlay").classList.add("hidden");
    $("#minigame-overlay").classList.remove("coached");
    $("#coach-card").classList.add("hidden");
    SituationView.hide();
  },
  quit(){ this._close(); this._mark(null); goDashboard(); },

  _card(title, text, yes, onYes, no, onNo){
    const card = $("#coach-card"), a = $("#coach-card-yes"), b = $("#coach-card-no");
    $("#coach-card-title").textContent = title; $("#coach-card-text").textContent = text;
    a.textContent = yes; b.textContent = no || ""; b.hidden = !no;
    a.onclick = ()=>{ card.classList.add("hidden"); onYes(); };
    b.onclick = onNo || null;
    card.classList.remove("hidden");
    a.focus({ preventScroll:true });
  },

  _drawCoach(){
    const kit = { shirt:"#1b2740", shorts:"#1b2740", trim:"#ffd21a" };
    $$(".coach-face").forEach(c=>{
      const { W, H, k } = hiDpi(c), g = c.getContext("2d");
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
      SoccerKit.drawBust(g, W/2, H+2, W*0.98, kit, COACH_LOOK, 0);
    });
  },

  // ---------- a fingertip showing the gesture ----------
  // The goal panel draws its own. Here: the pass, on the pitch, and the dribble, in its panel.
  _finger(game){
    const el = $("#coach-finger"), pass = game instanceof PassSwipe;
    if(!pass && !(game instanceof DribbleChallenge)) return;
    const t0 = performance.now();
    const loop = (now)=>{
      this.fingerRaf = requestAnimationFrame(loop);
      let a, b;
      if(pass){
        const c = game._cam(), s = game.sit;
        a = c.proj(s.ball.x, s.ball.y); b = c.proj(s.mate.x, s.mate.y);
      } else {
        const r = game.canvas.getBoundingClientRect(), side = Math.floor((now-t0)/1700)%2 ? -1 : 1;
        a = { x:r.left+r.width/2, y:r.top+r.height*.82 }; b = { x:a.x+side*r.width*.32, y:a.y };
      }
      const t = ((now-t0)%1700)/1000, k = Math.min(1, t), e = k*k*(3-2*k);
      el.style.transform = `translate(${a.x+(b.x-a.x)*e}px,${a.y+(b.y-a.y)*e}px)`;
      el.style.opacity = t > 1 ? Math.max(0, 1-(t-1)/.35) : .95;
    };
    el.classList.remove("hidden");
    this.fingerRaf = requestAnimationFrame(loop);
    $("#minigame-overlay").addEventListener("pointerdown", this._hideFinger = ()=> this._stopFinger(), { once:true });
  },
  _stopFinger(){
    cancelAnimationFrame(this.fingerRaf);
    $("#coach-finger").classList.add("hidden");
    if(this._hideFinger) $("#minigame-overlay").removeEventListener("pointerdown", this._hideFinger);
  },

  // ---------- the dashboard ----------
  tour(){
    this._drawCoach();
    let i = 0;
    const el = $("#tour"), hole = $("#tour-hole"), say = $("#tour-say"), next = $("#tour-next"), dash = $("#screen-dashboard");
    const place = ()=>{
      const r = $(TOUR[i].at).getBoundingClientRect(), pad = 6;
      Object.assign(hole.style, { left:r.left-pad+"px", top:r.top-pad+"px", width:r.width+pad*2+"px", height:r.height+pad*2+"px" });
      const below = r.top+r.height/2 < innerHeight/2;
      say.style.top = below ? r.bottom+20+"px" : "auto";
      say.style.bottom = below ? "auto" : innerHeight-r.top+20+"px";
    };
    const show = ()=>{
      const s = TOUR[i];
      $("#tour-text").textContent = s.text;
      next.textContent = s.last ? "אחר כך" : "הבא";
      hole.classList.toggle("tap", !!s.last); next.classList.toggle("quiet", !!s.last);
      $(s.at).scrollIntoView({ block:"nearest" });
      place(); next.focus({ preventScroll:true });
    };
    const end = ()=>{ el.classList.add("hidden"); removeEventListener("resize", place); dash.removeEventListener("animationend", place); this._mark(null); };
    next.onclick = ()=>{ if(TOUR[i].last) end(); else { i++; show(); } };
    hole.onclick = ()=>{ if(TOUR[i].last){ end(); $(TOUR[i].at).click(); } };
    addEventListener("resize", place);
    dash.addEventListener("animationend", place);     // the screen slides in: measure again once it has settled
    el.classList.remove("hidden");
    show();
  },
});

document.addEventListener("DOMContentLoaded", ()=>{
  const skip = $("#coach-skip");
  // the pass takes swipes on the whole overlay, which would swallow this button's click
  skip.addEventListener("pointerdown", ev=> ev.stopPropagation());
  skip.addEventListener("click", ()=> Tutorial.quit());
  $("#hub-tutorial").addEventListener("click", ()=> Tutorial.start());
});
