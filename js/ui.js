// ===== UI / screen orchestration =====

const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

function showScreen(id){
  $$(".screen").forEach(s=>s.classList.remove("active"));
  $("#"+id).classList.add("active");
}

// ---------- CREATE SCREEN ----------
let createState = { position:null, clubId:null, leagueId:null };

function renderClubPicker(leagueId){
  const grid = $("#club-picker");
  grid.innerHTML = "";
  clubsInLeague(leagueId).slice().sort((a,b)=>a.rating-b.rating).forEach(c=>{
    const el = document.createElement("div");
    el.className = "club-card";
    el.dataset.id = c.id;
    el.innerHTML = `
      <div class="club-crest">${clubCrestSVG(c, 48)}</div>
      <div class="club-name">${c.name}</div>
      <div class="club-rating">דירוג ${c.rating}</div>
    `;
    el.addEventListener("click", ()=>{
      $$(".club-card").forEach(e=>e.classList.remove("selected"));
      el.classList.add("selected");
      createState.clubId = c.id;
      updateStartButton();
    });
    grid.appendChild(el);
  });
  // the previous pick belongs to the league we just left
  createState.clubId = null;
  updateStartButton();
}

function initCreateScreen(){
  const leagues = $("#league-picker");
  leagues.innerHTML = LEAGUES.map((l,i)=>
    `<button class="chip league-chip ${i===0?'selected':''}" data-league="${l.id}">${l.flag} ${l.name}</button>`
  ).join("");
  $$("#league-picker .league-chip").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      $$("#league-picker .league-chip").forEach(c=>c.classList.remove("selected"));
      chip.classList.add("selected");
      createState.leagueId = chip.dataset.league;
      renderClubPicker(chip.dataset.league);
    });
  });
  createState.leagueId = LEAGUES[0].id;
  renderClubPicker(LEAGUES[0].id);

  $$(".chip[data-pos]").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      $$(".chip[data-pos]").forEach(c=>c.classList.remove("selected"));
      chip.classList.add("selected");
      createState.position = chip.dataset.pos;
      updateStartButton();
    });
  });

  $("#input-name").addEventListener("input", updateStartButton);
}

function updateStartButton(){
  const name = $("#input-name").value.trim();
  $("#btn-start-career").disabled = !(name.length>0 && createState.position && createState.clubId);
}

// ---------- DASHBOARD ----------
function renderDashboard(){
  const s = Career.state, p = s.player;
  const club = Career.myClub();

  renderAvatar($("#hud-avatar"), p);
  $("#hud-crest").innerHTML = clubCrestSVG(club, 34);
  $("#week-crest-watermark").innerHTML = clubCrestSVG(club, 150);
  $("#hud-name").textContent = p.name;
  $("#hud-club").textContent = `${club.name} • ${POSITIONS[p.position].label}`;
  $("#hud-age").textContent = p.age;
  $("#hud-rep").textContent = p.reputation;
  $("#hud-money").textContent = p.money.toLocaleString();
  $("#hud-energy-text").textContent = p.energy;
  $("#hud-starbucks").textContent = p.starBucks;

  $("#star-rating-value").textContent = "★ " + Career.starRating().toFixed(1);
  $("#star-rating-row").innerHTML = RELATIONSHIPS.map(r=>{
    const v = Career.rel(r.id);
    return `<div class="rel-chip" title="${r.label}">${r.icon}<div class="rel-bar"><div class="rel-fill" style="width:${v}%"></div></div></div>`;
  }).join("");

  $("#workrate-picker").innerHTML = WORK_RATES.map(w=>
    `<button class="wr-btn ${w.id===p.workRate?'active':''}" data-wr="${w.id}" title="${w.desc}">${"❤".repeat(w.hearts)}</button>`
  ).join("");
  $$("#workrate-picker .wr-btn").forEach(b=>{
    b.addEventListener("click", ()=>{ Career.setWorkRate(b.dataset.wr); renderDashboard(); });
  });
  $("#hud-week").textContent = s.week;
  $("#hud-season").textContent = s.season;

  const fixture = Career.myFixtureThisWeek();
  if(fixture){
    const home = Career.getClub(fixture.home), away = Career.getClub(fixture.away);
    const venue = fixture.home===p.clubId ? "בית" : "חוץ";
    $("#next-fixture").innerHTML =
      `<span class="fixture-side"><span class="fixture-crest">${clubCrestSVG(home, 26)}</span>${home.name}</span>` +
      `<span class="fixture-vs">VS</span>` +
      `<span class="fixture-side">${away.name}<span class="fixture-crest">${clubCrestSVG(away, 26)}</span></span>` +
      `<span class="fixture-venue">(${venue})</span>`;
  } else {
    $("#next-fixture").textContent = "אין משחק השבוע";
  }
  $("#btn-play-match").disabled = !fixture;

  // stats bars
  const bars = $("#stats-bars");
  bars.innerHTML = "";
  STAT_KEYS.forEach(k=>{
    const eff = Career.effectiveStat(k);
    const bonus = Career.bootsBonus(k) + Career.lifestyleBonus(k);
    const row = document.createElement("div");
    row.className = "stat-row";
    row.innerHTML = `<div class="stat-label">${STAT_LABELS[k]}</div>
      <div class="stat-track"><div class="stat-fill" style="width:${eff}%"></div></div>
      <div class="stat-val">${eff}${bonus?`<span class="skill-boost">+${bonus}</span>`:""}</div>`;
    bars.appendChild(row);
  });

  // league table
  const league = Career.myLeague();
  $("#league-table-title").textContent = `${league.flag} ${league.name} — ${league.country}`;
  const rows = Career.sortedTable();
  let html = "<table><tr><th>מועדון</th><th>מ</th><th>נ</th><th>ת</th><th>הפ</th><th>הפ׳</th><th>נק</th></tr>";
  rows.forEach(r=>{
    const mine = r.club.id===p.clubId ? " class='me'" : "";
    html += `<tr${mine}><td class="table-club"><span class="table-crest">${clubCrestSVG(r.club, 18)}</span>${r.club.name}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.gf}-${r.ga}</td><td>${r.gf-r.ga}</td><td>${r.pts}</td></tr>`;
  });
  html += "</table>";
  $("#league-table").innerHTML = html;

  // news
  $("#news-feed").innerHTML = s.news.map(n=>`<div class="news-item">${n}</div>`).join("") || "<div class='news-item'>אין עדכונים עדיין</div>";

  $("#btn-train").disabled = p.energy < 18;
}

function goDashboard(){
  if(Career.state.pendingTransfer){
    renderTransferScreen();
    showScreen("screen-transfer");
    return;
  }
  if(Career.state.pendingEvent){
    renderEventScreen();
    showScreen("screen-event");
    return;
  }
  renderDashboard();
  showScreen("screen-dashboard");
}

// ---------- LIFE EVENT ----------
function renderEventScreen(){
  const event = Career.currentEvent();
  if(!event){ goDashboard(); return; }
  $("#event-icon").textContent = event.icon;
  $("#event-title").textContent = event.title;
  $("#event-desc").textContent = event.desc;
  $("#event-a-label").textContent = event.a.label;
  $("#event-a-hint").textContent = event.a.hint;
  $("#event-b-label").textContent = event.b.label;
  $("#event-b-hint").textContent = event.b.hint;
}

// ---------- LIFESTYLE SHOP ----------
// a perks object (an item's, or the sum of all you own) as short labels
function perkLabels(k){
  const out = [], b = k.boosts || {};
  if(k.all) out.push(`כל היכולות +${k.all}`);
  STAT_KEYS.forEach(s=>{ if(b[s]) out.push(`${STAT_LABELS[s]} +${b[s]}`); });
  if(k.energy) out.push(`אנרגיה +${k.energy} כל שבוע`);
  if(k.stamina) out.push(`${k.stamina}% פחות עייפות במשחק`);
  if(k.bucks) out.push(`סטארבקס +${k.bucks}%`);
  return out;
}
function perkChips(labels){ return labels.map(l=>`<span class="perk-chip">${l}</span>`).join(""); }

function renderLifestyleScreen(){
  const p = Career.state.player;
  $("#lifestyle-money").textContent = p.money.toLocaleString();

  const mine = perkLabels(Career.lifestylePerks());
  $("#lifestyle-perks-banner").innerHTML = mine.length
    ? `<b>השיפורים שלך עכשיו</b><div class="perk-row">${perkChips(mine)}</div>`
    : "משלמים פעם אחת, והשחקן שלך משתפר לתמיד";

  const wrap = $("#lifestyle-categories");
  wrap.innerHTML = "";
  LIFESTYLE_CATEGORIES.forEach(cat=>{
    const level = Career.lifestyleLevel(cat.id);
    const section = document.createElement("div");
    section.className = "lifestyle-category";
    section.innerHTML = `<div class="lifestyle-category-title">${cat.icon} ${cat.label}</div>`;
    const grid = document.createElement("div");
    grid.className = "lifestyle-items";
    cat.items.forEach((item, i)=>{
      const owned = i===level, passed = i<level;   // passed: you already own something better
      const canAfford = p.money >= item.cost;
      const card = document.createElement("div");
      card.className = "lifestyle-item" + (owned ? " owned" : passed ? " passed" : "");
      card.innerHTML = `
        ${owned ? `<div class="lifestyle-item-badge">בבעלותך</div>` : ""}
        <div class="lifestyle-item-name">${item.name}</div>
        <div class="lifestyle-item-flavor">${item.flavor || ""}</div>
        <div class="perk-row">${perkChips(perkLabels(item.perks))}</div>
        <div class="lifestyle-item-cost">${item.cost.toLocaleString()}₪ <small>חד פעמי</small></div>
        <button class="lifestyle-buy-btn" ${owned || passed || !canAfford ? "disabled" : ""}>${owned ? "בבעלותך" : passed ? "יש לך טוב יותר" : level>=0 ? "שדרג" : "קנה"}</button>
      `;
      if(!owned && !passed){
        card.querySelector(".lifestyle-buy-btn").addEventListener("click", ()=>{
          if(Career.buyLifestyleItem(cat.id, item.id)) renderLifestyleScreen();
        });
      }
      grid.appendChild(card);
    });
    section.appendChild(grid);
    wrap.appendChild(section);
  });
}

// ---------- HUB & SUB-SCREENS ----------
function renderHub(){
  const p = Career.state.player;
  $("#hub-money").textContent = p.money.toLocaleString();
  $("#hub-sb").textContent = p.starBucks;
}

function renderSkills(){
  const p = Career.state.player;
  $("#skills-sb").textContent = p.starBucks;
  const list = $("#skills-list");
  list.innerHTML = "";
  STAT_KEYS.forEach(k=>{
    const base = p[k], eff = Career.effectiveStat(k), bonus = Career.bootsBonus(k), life = Career.lifestyleBonus(k);
    const cost = Career.upgradeCost(k);
    const maxed = base >= p.potential;
    const row = document.createElement("div");
    row.className = "skill-row";
    row.innerHTML = `
      <div class="skill-val">${eff}</div>
      <div class="skill-info">
        <div class="skill-name">${STAT_LABELS[k]}${bonus?`<span class="skill-boost">+${bonus} נעליים</span>`:""}${life?` <span class="skill-boost">+${life} לייף סטייל</span>`:""}</div>
        <div class="skill-track"><div class="skill-fill" style="width:${(base/p.potential)*100}%"></div></div>
      </div>
      <button class="skill-buy" ${maxed || !Career.canUpgrade(k) ? "disabled" : ""}>
        ${maxed ? "מקסימום" : `${cost} 💫`}
      </button>`;
    if(!maxed){
      row.querySelector(".skill-buy").addEventListener("click", ()=>{
        if(Career.upgradeSkill(k)) renderSkills();
      });
    }
    list.appendChild(row);
  });
}

let shopTab = "boots";
function renderShop(){
  const p = Career.state.player;
  $("#shop-money").textContent = p.money.toLocaleString();
  $$(".sub-tab[data-shoptab]").forEach(t=> t.classList.toggle("active", t.dataset.shoptab===shopTab));
  const body = $("#shop-body");
  body.innerHTML = "";

  if(shopTab==="acc"){
    renderAccessoryShop(body);
  } else if(shopTab==="boots"){
    BOOTS.forEach(b=>{
      const equipped = p.boots===b.id;
      const canAfford = p.money >= b.cost;
      const boostText = Object.keys(b.boosts).map(k=>`${STAT_LABELS[k]} +${b.boosts[k]}`).join(" • ");
      const card = document.createElement("div");
      card.className = "shop-card" + (equipped ? " equipped" : "");
      card.innerHTML = `
        <div class="shop-name">👟 ${b.name}</div>
        <div class="shop-desc">${b.desc}</div>
        ${boostText ? `<div class="shop-boosts">${boostText}</div>` : ""}
        <div class="shop-cost">${b.cost>0 ? b.cost.toLocaleString()+"₪" : "חינם"}</div>
        <button class="shop-btn" ${equipped || !canAfford ? "disabled" : ""}>${equipped ? "נעול עכשיו" : "קנה ונעל"}</button>`;
      if(!equipped){
        card.querySelector(".shop-btn").addEventListener("click", ()=>{
          if(Career.buyBoots(b.id)) renderShop();
        });
      }
      body.appendChild(card);
    });
  } else {
    CONSUMABLES.forEach(c=>{
      const owned = p.inventory[c.id] || 0;
      const canAfford = p.money >= c.cost;
      const card = document.createElement("div");
      card.className = "shop-card";
      card.innerHTML = `
        <div class="shop-name">${c.icon} ${c.name}</div>
        <div class="shop-desc">${c.desc}</div>
        <div class="shop-boosts">אנרגיה +${c.energy}${c.morale?` • מורל +${c.morale}`:""}</div>
        <div class="shop-cost">${c.cost.toLocaleString()}₪</div>
        <div class="shop-owned">במלאי: ${owned}</div>
        <button class="shop-btn buy" ${!canAfford ? "disabled" : ""}>קנה</button>
        <button class="shop-btn use" ${owned<1 || p.energy>=100 ? "disabled" : ""}>שתה עכשיו</button>`;
      const [buyBtn, useBtn] = card.querySelectorAll(".shop-btn");
      buyBtn.addEventListener("click", ()=>{ if(Career.buyConsumable(c.id)) renderShop(); });
      useBtn.addEventListener("click", ()=>{ if(Career.useConsumable(c.id)) renderShop(); });
      body.appendChild(card);
    });
  }
}

function renderSponsors(){
  const p = Career.state.player;
  $("#sponsor-income").textContent = Career.sponsorIncome().toLocaleString();
  const list = $("#sponsors-list");
  list.innerHTML = "";
  SPONSORS.forEach(sp=>{
    const signed = p.sponsors.includes(sp.id);
    const locked = p.reputation < sp.reqReputation;
    const card = document.createElement("div");
    card.className = "sponsor-card" + (signed ? " signed" : locked ? " locked" : "");
    card.innerHTML = `
      <div class="sponsor-icon">${sp.icon}</div>
      <div class="sponsor-info">
        <div class="sponsor-name">${sp.name}</div>
        <div class="sponsor-desc">${sp.desc}</div>
        <div class="sponsor-terms">${sp.weekly.toLocaleString()}₪/שבוע • מענק ${sp.signBonus.toLocaleString()}₪</div>
        ${locked ? `<div class="sponsor-desc">🔒 דרוש מוניטין ${sp.reqReputation} (יש לך ${p.reputation})</div>` : ""}
      </div>
      <button class="shop-btn" ${signed || locked ? "disabled" : ""}>${signed ? "חתום ✓" : "חתום"}</button>`;
    if(!signed && !locked){
      card.querySelector(".shop-btn").addEventListener("click", ()=>{
        if(Career.signSponsor(sp.id)) renderSponsors();
      });
    }
    list.appendChild(card);
  });
}

function renderCareerStats(){
  const p = Career.state.player;
  const avg = Career.averageRating();
  const rows = [
    ["הופעות", p.appearances],
    ["שערים", p.goals],
    ["בישולים", p.assists],
    ["שחקן המשחק", p.starMan],
    ["ציון ממוצע", avg!=null ? avg : "—"],
    ["ציון אחרון", p.lastRating!=null ? p.lastRating : "—"],
    ["דירוג כוכב", "★ " + Career.starRating().toFixed(1)],
    ["מוניטין", p.reputation],
    ["שכר שבועי", p.wage.toLocaleString()+"₪"],
    ["הכנסה מחסויות", Career.sponsorIncome().toLocaleString()+"₪/שבוע"],
    ["שיפורי לייף סטייל", perkLabels(Career.lifestylePerks()).join(" • ") || "—"],
  ];
  $("#career-stats-body").innerHTML = rows.map(([l,v])=>
    `<div class="cs-row"><span class="cs-label">${l}</span><span class="cs-value">${v}</span></div>`
  ).join("") + RELATIONSHIPS.map(r=>
    `<div class="cs-row"><span class="cs-label">${r.icon} ${r.label}</span><span class="cs-value">${Math.round(Career.rel(r.id))}</span></div>`
  ).join("");
}

// ---------- CASINO ----------
let casinoTab = "slots";
function renderCasino(){
  const p = Career.state.player;
  $("#casino-money").textContent = p.money.toLocaleString();
  $$(".sub-tab[data-casinotab]").forEach(t=> t.classList.toggle("active", t.dataset.casinotab===casinoTab));

  $("#stake-picker").innerHTML = Casino.stakes().map(v=>
    `<button class="wr-btn ${v===Casino.stake?'active':''}" data-stake="${v}">${v.toLocaleString()}₪</button>`
  ).join("");
  $$("#stake-picker .wr-btn").forEach(b=>{
    b.addEventListener("click", ()=>{ Casino.setStake(+b.dataset.stake); renderCasino(); });
  });

  const body = $("#casino-body");
  const canBet = Casino.canBet();
  if(casinoTab==="slots"){
    body.innerHTML = `
      <div class="slot-reels">
        <div class="slot-reel" id="reel0">⚽</div>
        <div class="slot-reel" id="reel1">🏆</div>
        <div class="slot-reel" id="reel2">⭐</div>
      </div>
      <button id="btn-spin" class="btn btn-primary btn-lg" ${canBet?"":"disabled"}>סובב! (${Casino.stake.toLocaleString()}₪)</button>`;
    $("#btn-spin").addEventListener("click", playSlots);
  } else if(casinoTab==="roulette"){
    body.innerHTML = `
      <div class="roulette-wheel" id="wheel">?</div>
      <div class="roulette-grid">
        <button class="roulette-bet red" data-bet="red">אדום ×2</button>
        <button class="roulette-bet green" data-bet="green">0 ×36</button>
        <button class="roulette-bet black" data-bet="black">שחור ×2</button>
      </div>`;
    $$(".roulette-bet").forEach(b=>{
      b.disabled = !canBet;
      b.addEventListener("click", ()=> playRoulette(b.dataset.bet));
    });
  } else {
    const b = Casino.bj;
    if(!b){
      body.innerHTML = `<button id="btn-deal" class="btn btn-primary btn-lg" ${canBet?"":"disabled"}>חלק קלפים (${Casino.stake.toLocaleString()}₪)</button>`;
      $("#btn-deal").addEventListener("click", ()=>{ Casino.newBlackjackHand(); $("#casino-result").textContent=""; renderCasino(); });
    } else {
      const st = Casino.bjState();
      const cards = arr => arr.map(c=>`<div class="bj-card">${Casino.cardLabel(c)}</div>`).join("");
      body.innerHTML = `
        <div class="bj-hands">
          <div><div class="bj-hand-label">הדילר (${st.done?st.dealerValue:"?"})</div>
            <div class="bj-cards">${st.done ? cards(st.dealer) : `<div class="bj-card">${Casino.cardLabel(st.dealer[0])}</div><div class="bj-card">?</div>`}</div></div>
          <div><div class="bj-hand-label">אתה (${st.playerValue})</div>
            <div class="bj-cards">${cards(st.player)}</div></div>
        </div>
        <div class="bj-actions">
          ${st.done
            ? `<button id="btn-newhand" class="btn btn-primary">יד חדשה</button>`
            : `<button id="btn-hit" class="btn btn-secondary">עוד קלף</button>
               <button id="btn-stand" class="btn btn-primary">עוצר</button>`}
        </div>`;
      if(st.done){
        $("#btn-newhand").addEventListener("click", ()=>{
          if(!Casino.canBet()){ Casino.bj=null; renderCasino(); return; }
          Casino.newBlackjackHand(); $("#casino-result").textContent=""; renderCasino();
        });
      } else {
        $("#btn-hit").addEventListener("click", ()=>{ const r=Casino.bjHit(); renderCasino(); if(r.done) showCasinoResult(Casino.bj.result, false); });
        $("#btn-stand").addEventListener("click", ()=>{ Casino.bjStand(); renderCasino(); showCasinoResult(Casino.bj.result, false); });
      }
    }
  }
}

function showCasinoResult(text, won){
  const el = $("#casino-result");
  el.textContent = text;
  el.className = "casino-result " + (won ? "win" : "lose");
  renderDashboardIfVisible();
}

function renderDashboardIfVisible(){
  if($("#screen-dashboard").classList.contains("active")) renderDashboard();
}

function playSlots(){
  const reels = [$("#reel0"), $("#reel1"), $("#reel2")];
  reels.forEach(r=> r.classList.add("spinning"));
  $("#casino-result").textContent = "";
  const res = Casino.spinSlots();
  reels.forEach((r,i)=>{
    setTimeout(()=>{
      r.classList.remove("spinning");
      r.textContent = res.reels[i];
      if(i===2){
        $("#casino-money").textContent = Career.state.player.money.toLocaleString();
        showCasinoResult(res.label, res.won);
        const btn = $("#btn-spin");
        if(btn) btn.disabled = !Casino.canBet();
      }
    }, 400 + i*350);
  });
}

function playRoulette(betType){
  const wheel = $("#wheel");
  wheel.classList.add("spinning");
  $("#casino-result").textContent = "";
  const res = Casino.spinRoulette(betType);
  setTimeout(()=>{
    wheel.classList.remove("spinning");
    wheel.textContent = res.number;
    wheel.style.borderColor = res.color==="green" ? "#00e0a8" : res.color==="red" ? "#d21f3c" : "#888";
    $("#casino-money").textContent = Career.state.player.money.toLocaleString();
    showCasinoResult(res.label, res.won);
    $$(".roulette-bet").forEach(b=> b.disabled = !Casino.canBet());
  }, 1200);
}

// ---------- TRAINING ----------
let currentTraining = null;
let trainingBar = null;
let trainingPad = null;

// shooting and passing drills are kicked with a swipe; the rest keep the button
function setTrainingInput(){
  const kick = currentTraining.id==="shooting" || currentTraining.id==="passing";
  if(trainingPad){ trainingPad.stop(); trainingPad = null; }
  $("#training-swipe").classList.toggle("hidden", !kick);
  $("#btn-timing-hit").classList.toggle("hidden", kick);
  if(kick){ trainingPad = new SwipePad($("#training-swipe"), resolveTraining); trainingPad.start(); }
}

function startTrainingFlow(){
  const p = Career.state.player;
  if(p.energy < 18){ return; }
  const weighted = TRAININGS.filter(t=>POSITIONS[p.position].key.includes(t.stat)).concat(TRAININGS);
  currentTraining = randPick(weighted);

  const picker = $("#training-stat-picker");
  picker.innerHTML = TRAININGS.map(t=>`<button class="chip ${t.id===currentTraining.id?'selected':''}" data-t="${t.id}">${t.label}</button>`).join("");
  $$("#training-stat-picker .chip").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      currentTraining = TRAININGS.find(t=>t.id===chip.dataset.t);
      $$("#training-stat-picker .chip").forEach(c=>c.classList.remove("selected"));
      chip.classList.add("selected");
      $("#training-desc").textContent = currentTraining.desc;
      if(trainingBar.running) setTrainingInput();
    });
  });

  $("#training-title").textContent = currentTraining.label;
  $("#training-desc").textContent = currentTraining.desc;
  $("#training-result").textContent = "";

  trainingBar = new TimingBar($("#timing-track"), $("#timing-zone"), $("#timing-marker"));
  trainingBar.setZone(24, 40 + Math.random()*20);
  // trained players get a faster bar; boots and lifestyle don't make it harder
  trainingBar.speed = 1.2 + STAT_KEYS.reduce((n,k)=> n+p[k], 0)/STAT_KEYS.length/120;
  trainingBar.start();
  setTrainingInput();

  showScreen("screen-training");
}

function resolveTraining(){
  if(!trainingBar) return;
  const score = trainingBar.hit();
  const gain = Career.applyTraining(currentTraining.stat, score);
  const verdict = score>0.85 ? "מושלם! 💪" : score>0.5 ? "טוב מאוד" : score>0.2 ? "בסדר" : "פספוס כמעט מוחלט";
  $("#training-result").textContent = `${verdict} — ${currentTraining.label}: ${gain>0? "+"+gain : "0"}`;
  Career.save();
  setTimeout(()=>{ if(trainingPad){ trainingPad.stop(); trainingPad = null; } goDashboard(); }, 1100);
}

// ---------- TRANSFER ----------

function renderTransferScreen(){
  const pt = Career.state.pendingTransfer;
  const isMidSeason = pt.offers.length===1;
  $("#transfer-title").textContent = isMidSeason ? "הצעת העברה" : "חלון העברות";
  $("#transfer-desc").textContent = isMidSeason
    ? "מועדון מתעניין בשירותיך באמצע העונה!"
    : "מועדונים מציעים לך חוזה חדש. באיזה מועדון תרצה להמשיך?";
  const mine = Career.myClub();
  $("#transfer-current-crest").innerHTML = clubCrestSVG(mine, 40);
  $("#transfer-current-name").textContent = mine.name;

  const grid = $("#transfer-offers");
  grid.innerHTML = "";
  pt.offers.forEach(o=>{
    const c = Career.getClub(o.clubId);
    const abroad = c.league !== Career.state.leagueId;
    const league = getLeague(c.league);
    const el = document.createElement("div");
    el.className = "club-card flip-card" + (abroad ? " offer-foreign" : "");
    el.innerHTML = `
      <div class="flip-card-inner">
        <div class="flip-card-back"><span class="flip-card-mark">?</span></div>
        <div class="flip-card-front">
          ${abroad ? `<div class="offer-abroad">${league.flag} ${league.name}</div>` : ""}
          <div class="club-crest">${clubCrestSVG(c, 46)}</div>
          <div class="club-name">${c.name}</div>
          <div class="club-rating">דירוג ${c.rating} • שכר ${o.wage}₪/שבוע</div>
        </div>
      </div>
    `;
    el.addEventListener("click", ()=>{
      if(!el.classList.contains("flipped")) return;
      negotiateClubId = o.clubId;
      renderNegotiateScreen();
      showScreen("screen-negotiate");
    });
    grid.appendChild(el);
  });
  // draft-style reveal: cards start face-down, the player triggers the flip
  grid.classList.add("pending-reveal");
  $("#transfer-reveal").classList.remove("hidden");
  $("#btn-skip-transfer").classList.add("hidden");
}

function revealTransferOffers(){
  const grid = $("#transfer-offers");
  $("#transfer-reveal").classList.add("hidden");
  const cards = $$("#transfer-offers .flip-card");
  cards.forEach((el,i)=>{
    setTimeout(()=> el.classList.add("flipped"), 260*i);
  });
  setTimeout(()=>{
    grid.classList.remove("pending-reveal");
    $("#btn-skip-transfer").classList.remove("hidden");
  }, 260*cards.length + 550);
}

// ---------- CONTRACT NEGOTIATION ----------
let negotiateClubId = null;

function currentOffer(){
  if(!Career.state.pendingTransfer) return null;
  return Career.state.pendingTransfer.offers.find(o=>o.clubId===negotiateClubId) || null;
}

function renderNegotiateScreen(){
  const offer = currentOffer();
  if(!offer){ goDashboard(); return; }
  const c = Career.getClub(negotiateClubId);
  const from = Career.myClub();
  $("#negotiate-crest").innerHTML = clubCrestSVG(c, 84);
  $("#negotiate-from-crest").innerHTML = clubCrestSVG(from, 52);
  $("#negotiate-from-label").textContent = from.name;
  $("#negotiate-crest-label").textContent = c.name;
  $("#negotiate-club-name").textContent = c.name;
  const nl = getLeague(c.league);
  $("#negotiate-club-rating").textContent = `דירוג מועדון ${c.rating} • ${nl.flag} ${nl.name}`;
  $("#negotiate-wage").textContent = `${offer.wage.toLocaleString()}₪ / שבוע`;
  $("#negotiate-status").textContent = "";
  $("#btn-negotiate-wage").disabled = offer.attempts>=3;
}

function backToOffersOrDashboard(){
  if(Career.state.pendingTransfer && Career.state.pendingTransfer.offers.length>0){
    renderTransferScreen();
    showScreen("screen-transfer");
  } else {
    goDashboard();
  }
}

// ---------- MENU ----------
function renderMenuStats(){
  const saved = Career.peekSave();
  const p = saved && saved.player;
  $("#menu-stat-season").textContent = saved ? saved.season : "—";
  $("#menu-stat-week").textContent = saved ? saved.week : "—";
  $("#menu-stat-rep").textContent = p ? p.reputation : "—";

  // an in-progress career greets you with its own badge instead of the generic ball
  const club = p && CLUBS.find(c=>c.id===p.clubId);
  const badge = $("#menu-club-badge");
  if(club){
    badge.innerHTML = clubCrestSVG(club, 74);
    badge.hidden = false;
    $("#menu-club-name").textContent = club.name;
    $("#menu-club-name").hidden = false;
  } else {
    badge.hidden = true;
    $("#menu-club-name").hidden = true;
  }
}

// ---------- WIRE STATIC BUTTONS ----------
document.addEventListener("DOMContentLoaded", ()=>{
  initCreateScreen();
  renderMenuStats();

  if(Career.hasSave()){
    $("#btn-continue").style.display = "block";
  }

  $("#btn-new-game").addEventListener("click", ()=>{
    createState = {position:null, clubId:null};
    showScreen("screen-create");
    CreateLook.reset();
  });

  $("#btn-continue").addEventListener("click", ()=>{
    Career.load();
    goDashboard();
  });

  $("#btn-start-career").addEventListener("click", ()=>{
    const name = $("#input-name").value.trim();
    Career.newGame(name, createState.position, createState.clubId, createState.look);
    goDashboard();
  });

  $("#btn-train").addEventListener("click", startTrainingFlow);
  $("#btn-timing-hit").addEventListener("click", resolveTraining);

  // hub + sub-screen navigation
  const SCREEN_RENDERERS = {
    "screen-hub": renderHub,
    "screen-skills": renderSkills,
    "screen-shop": renderShop,
    "screen-look": renderLookScreen,
    "screen-sponsors": renderSponsors,
    "screen-casino": renderCasino,
    "screen-career-stats": renderCareerStats,
    "screen-lifestyle": renderLifestyleScreen,
  };
  // a sub-screen reached from the dashboard's bottom nav should go back to the
  // dashboard, not dump the player into the hub they never opened
  let subScreenOrigin = "screen-hub";
  function openScreen(id){
    if(id!=="screen-hub"){
      const current = document.querySelector(".screen.active");
      if(current && (current.id==="screen-dashboard" || current.id==="screen-hub")){
        subScreenOrigin = current.id;
      }
    }
    const render = SCREEN_RENDERERS[id];
    if(render) render();
    showScreen(id);
  }

  window.openScreen = openScreen;   // look.js opens screens from buttons it builds itself
  $("#btn-hub").addEventListener("click", ()=> openScreen("screen-hub"));
  $("#btn-look-shop").addEventListener("click", ()=>{ shopTab = "acc"; openScreen("screen-shop"); });
  // the avatar is a div, so give it the keyboard behaviour of a button
  $("#hud-avatar").addEventListener("keydown", (ev)=>{
    if(ev.key==="Enter" || ev.key===" "){ ev.preventDefault(); openScreen("screen-look"); }
  });
  // hub tiles, the dashboard's bottom nav and the tappable currency pills all
  // route through the same data-goto contract
  $$("[data-goto]").forEach(t=>{
    t.addEventListener("click", ()=> openScreen(t.dataset.goto));
  });
  // back goes wherever the screen was opened from — the hub returns to the dashboard
  function goBackFromSub(screen){
    if(screen && screen.id==="screen-hub") goDashboard();
    else if(subScreenOrigin==="screen-dashboard") goDashboard();
    else openScreen("screen-hub");
  }
  $$("[data-back]").forEach(b=>{
    const screen = b.closest(".screen");
    b.addEventListener("click", ()=> goBackFromSub(screen));
  });
  $("#btn-lifestyle-back").addEventListener("click", ()=> goBackFromSub($("#screen-lifestyle")));

  $$(".sub-tab[data-shoptab]").forEach(t=>{
    t.addEventListener("click", ()=>{ shopTab = t.dataset.shoptab; renderShop(); });
  });
  $$(".sub-tab[data-casinotab]").forEach(t=>{
    t.addEventListener("click", ()=>{ casinoTab = t.dataset.casinotab; Casino.bj = null; $("#casino-result").textContent=""; renderCasino(); });
  });

  $("#btn-rest").addEventListener("click", ()=>{
    Career.rest();
    Career.save();
    renderDashboard();
  });

  $("#btn-play-match").addEventListener("click", ()=>{
    MatchController.startMatch();
  });

  $("#btn-match-continue").addEventListener("click", ()=>{
    $("#match-end-overlay").classList.add("hidden");
    Career.advanceWeek();
    goDashboard();
  });

  $("#btn-skip-transfer").addEventListener("click", ()=>{
    Career.skipTransfer();
    goDashboard();
  });

  $("#btn-reveal-offers").addEventListener("click", revealTransferOffers);

  $("#btn-event-a").addEventListener("click", ()=>{
    Career.resolveEvent("a");
    goDashboard();
  });
  $("#btn-event-b").addEventListener("click", ()=>{
    Career.resolveEvent("b");
    goDashboard();
  });

  $("#btn-sign-contract").addEventListener("click", ()=>{
    Career.acceptTransfer(negotiateClubId);
    goDashboard();
  });

  $("#btn-negotiate-wage").addEventListener("click", ()=>{
    const res = Career.negotiate(negotiateClubId);
    if(res.result==="raised"){
      $("#negotiate-wage").textContent = `${res.wage.toLocaleString()}₪ / שבוע`;
      $("#negotiate-status").textContent = "המועדון הסכים להעלות את ההצעה! 💰";
      $("#btn-negotiate-wage").disabled = currentOffer().attempts>=3;
    } else if(res.result==="hold"){
      $("#negotiate-status").textContent = "המועדון עומד על ההצעה המקורית.";
      $("#btn-negotiate-wage").disabled = currentOffer() ? currentOffer().attempts>=3 : true;
    } else {
      $("#negotiate-status").textContent = "המועדון מבטל את ההצעה — לחצת יותר מדי חזק.";
      setTimeout(()=> backToOffersOrDashboard(), 1400);
    }
  });

  $("#btn-decline-offer").addEventListener("click", ()=>{
    Career.declineOffer(negotiateClubId);
    backToOffersOrDashboard();
  });

  $$(".dash-tab").forEach(tab=>{
    tab.addEventListener("click", ()=>{
      $$(".dash-tab").forEach(t=>t.classList.remove("active"));
      tab.classList.add("active");
      const which = tab.dataset.tab;
      $$(".card-table, .card-news").forEach(card=>{
        card.classList.toggle("panel-active", card.dataset.panel===which);
      });
    });
  });
});
