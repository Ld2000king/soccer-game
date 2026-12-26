// The low-poly player's joints and poses. Shared by the game (js/lowpoly.js) and by
// tools/build-players.mjs, which bakes the contact shading in the idle pose.

// name, parent, rest position in metres; the player faces +z and stands on y = 0
export const JOINTS = [
  ["root",   null,    [0, 0, 0]],
  ["body",   "root",  [0, .80, 0]],
  ["chest",  "body",  [0, 0, 0]],
  ["head",   "chest", [0, .815, .012]],
  ["lids",   "head",  [0, 0, 0]],
  ["tail",   "head",  [0, .115, -.165]],
  ["legL",   "body",  [-.092, -.03, 0]],  ["legR",   "body",  [.092, -.03, 0]],
  ["kneeL",  "legL",  [0, -.36, 0]],      ["kneeR",  "legR",  [0, -.36, 0]],
  ["footL",  "kneeL", [0, -.34, 0]],      ["footR",  "kneeR", [0, -.34, 0]],
  ["armL",   "chest", [-.232, .455, -.002]], ["armR", "chest", [.232, .455, -.002]],
  ["elbowL", "armL",  [0, -.27, 0]],      ["elbowR", "armR",  [0, -.27, 0]],
];
export const HEAD_SCALE = 1.17;
export const SOLE = .096;      // ankle height when the boot is flat on the grass

export function makeSkeleton(THREE){
  const j = {};
  JOINTS.forEach(([name, parent, p])=>{
    const o = new THREE.Bone();
    o.position.set(...p);
    if(parent) j[parent].add(o);
    j[name] = o;
  });
  j.head.scale.setScalar(HEAD_SCALE);
  return j;
}

const ease = k=>{ k = Math.min(1, Math.max(0, k)); return k*k*(3-2*k); };

// ---------- one-off moves, drawn as key poses ----------
// Every row is [moment 0..1, lift, then one [x, y, z] per part in the order of PARTS]. "K" is the
// working leg (his right), "P" the other one; y and z point outward from the body on both sides.
const PARTS = ["body", "chest", "head", "legK", "legP", "kneeK", "kneeP", "footK", "footP", "armK", "armP", "elbowK", "elbowP"];
const STAND = [[0,0,0], [0,0,0], [.02,0,0], [.02,.1,.085], [-.03,.12,.085], [.05,0,0], [.05,0,0], [-.03,0,-.085], [-.03,0,-.085], [-.06,0,.2], [-.06,0,.2], [-.34,0,0], [-.34,0,0]];
const MOVES = {
  // last stride, plant and wind up, strike (contact at HIT), follow through off the ground, land
  kick:[
    [0,   0,   [.08,0,0],      [.12,-.1,0],   [-.1,0,0],  [-.62,0,.02], [.42,0,.02],  [.55,0,0],  [.75,0,0],  [.1,0,0],  [.2,0,0],   [.6,0,.25],  [-.6,0,.25],  [-1.0,0,0], [-1.1,0,0]],
    [.17, .05, [-.04,-.15,0],  [.06,.12,0],   [.04,0,0],  [.30,0,.05],  [-.68,0,.02], [.85,0,0],  [.22,0,0],  [.4,0,0],  [-.3,0,0],  [.1,0,.6],   [.05,0,.95],  [-.7,0,0],  [-.5,0,0]],
    [.34, 0,   [-.20,-.42,.16],[.04,.34,0],   [.26,0,0],  [.92,0,.16],  [-.26,0,-.05],[1.72,0,0], [.40,0,0],  [.6,0,0],  [-.14,0,0], [.35,0,.75], [.42,0,1.45], [-.5,0,0],  [-.25,0,0]],
    [.46, 0,   [-.06,.12,.12], [.20,-.06,0],  [.30,0,0],  [-.30,0,.08], [.06,0,-.04], [.34,0,0],  [.30,0,0],  [.62,0,0], [-.1,0,0],  [.75,0,.65], [-.30,0,1.35],[-.45,0,0], [-.3,0,0]],
    [.58, .13, [-.10,.52,.05], [.40,-.40,0],  [.10,0,0],  [-1.55,0,.02],[.26,0,.02],  [.10,0,0],  [.14,0,0],  [.45,0,0], [.4,0,0],   [.95,0,.55], [-1.05,0,.7], [-.4,0,0],  [-.5,0,0]],
    [.74, 0,   [.02,.25,0],    [.22,-.2,0],   [.02,0,0],  [-.85,0,.04], [.10,0,.04],  [.78,0,0],  [.36,0,0],  [.1,0,0],  [-.1,0,0],  [.4,0,.4],   [-.45,0,.45], [-.7,0,0],  [-.7,0,0]],
    [1,   0,   ...STAND],
  ],
  // a tackle: drops out of the run on to one hip, slides behind a straight leg, gets back up
  slide:[
    [0,   0,   [.14,0,0],     [.12,.1,0],    [-.1,0,0],  [.4,0,.02],   [-.6,0,.02],  [.8,0,0],   [.5,0,0],   [.2,0,0],  [0,0,0],   [-.5,0,.25],  [.5,0,.25],  [-1.0,0,0], [-1.0,0,0]],
    [.16, 0,   [-.34,0,.1],   [.16,0,0],     [.1,0,0],   [-.85,0,.04], [-.15,.2,.12],[.35,0,0],  [1.25,0,0], [-.1,0,0], [.3,0,0],  [-.5,0,.8],   [.6,0,.7],   [-.6,0,0],  [-.4,0,0]],
    [.32, 0,   [-1.06,0,.2],  [.42,.12,0],   [.42,0,0],  [-.46,0,.04], [-.60,.6,.95], [.06,0,0],  [1.75,0,0], [.25,0,0], [.5,0,0],  [-.75,0,1.15],[1.05,0,.55],[-.35,0,0], [-.12,0,0]],
    [.68, 0,   [-1.14,0,.24], [.46,.16,0],   [.46,0,0],  [-.40,0,.05], [-.62,.6,1.05],[.04,0,0],  [1.82,0,0], [.35,0,0], [.5,0,0],  [-.95,0,1.0], [1.12,0,.6], [-.5,0,0],  [-.1,0,0]],
    [.84, 0,   [.18,0,.1],    [.40,0,0],     [-.2,0,0],  [-1.35,0,.12],[-.35,0,.1],  [1.55,0,0], [1.6,0,0],  [-.2,0,0], [.5,0,0],  [-.5,0,.4],   [.35,0,.6],  [-.6,0,0],  [-.3,0,0]],
    [1,   0,   ...STAND],
  ],
  // a header: gathers, leaps with an arched back, snaps through the ball at .5, lands
  header:[
    [0,   0,   [.1,0,0],      [.1,0,0],      [-.1,0,0],  [-.5,0,.05],  [.3,0,.05],   [.6,0,0],   [.7,0,0],   [0,0,0],   [0,0,0],   [.4,0,.25],   [-.4,0,.25], [-.9,0,0],  [-.9,0,0]],
    [.18, 0,   [.25,0,0],     [.3,0,0],      [-.4,0,0],  [-.95,0,.1],  [-.85,0,.1],  [1.45,0,0], [1.35,0,0], [-.5,0,0], [-.5,0,0], [.9,0,.35],   [.9,0,.35],  [-.5,0,0],  [-.5,0,0]],
    [.38, .55, [-.18,0,0],    [-.34,0,0],    [-.3,0,0],  [.45,0,.1],   [.2,0,.1],    [.9,0,0],   [.5,0,0],   [.6,0,0],  [.6,0,0],  [-1.2,0,.9],  [-1.2,0,.9], [-.9,0,0],  [-.9,0,0]],
    [.52, .62, [.12,0,0],     [.46,0,0],     [.35,0,0],  [-.35,0,.1],  [-.15,0,.1],  [.5,0,0],   [.4,0,0],   [.6,0,0],  [.6,0,0],  [.6,0,.8],    [.6,0,.8],   [-1.1,0,0], [-1.1,0,0]],
    [.78, 0,   [.16,0,0],     [.26,0,0],     [-.2,0,0],  [-.75,0,.12], [-.6,0,.12],  [1.15,0,0], [.95,0,0],  [-.4,0,0], [-.35,0,0],[-.2,0,.6],   [-.2,0,.6],  [-.6,0,0],  [-.6,0,0]],
    [1,   0,   ...STAND],
  ],
  // clipped by a tackle: pitches forward, arms out, catches himself
  trip:[
    [0,   0,   [.12,0,0],     [.12,0,0],     [-.1,0,0],  [-.5,0,.02],  [.4,0,.02],   [.5,0,0],   [.8,0,0],   [.1,0,0],  [.1,0,0],  [.5,0,.25],   [-.5,0,.25], [-1,0,0],   [-1,0,0]],
    [.28, .10, [.55,.1,.1],   [.22,0,0],     [-.35,0,0], [.35,0,.1],   [.6,0,.05],   [1.2,0,0],  [1.0,0,0],  [.6,0,0],  [.6,0,0],  [-1.4,0,.9],  [-1.1,0,1.1],[-.3,0,0],  [-.4,0,0]],
    [.55, 0,   [.62,0,-.08],  [.30,0,0],     [-.4,0,0],  [-1.45,0,.1], [.25,0,.05],  [.95,0,0],  [.7,0,0],   [-.1,0,0], [.5,0,0],  [-.6,0,1.1],  [-1.2,0,.8], [-.4,0,0],  [-.3,0,0]],
    [1,   0,   ...STAND],
  ],
};
export const HIT = .46;          // where the boot meets the ball in "kick"
const side = { K:["L", -1], P:["R", 1] };
function applyMove(j, rows, k){
  k = Math.min(1, Math.max(0, k)); let i = 0; while(i < rows.length-2 && k > rows[i+1][0]) i++;
  const n = rows.length-1, a = rows[i], b = rows[i+1], p = rows[Math.max(0, i-1)], q = rows[Math.min(n, i+2)], span = b[0]-a[0], u = (k-a[0])/span, u2 = u*u, u3 = u2*u;
  // a smooth curve through the key poses, so no joint stops dead on the way
  const mix = (P, A, B, Q)=>{ const s = i ? (B-P)/(b[0]-p[0])*span : 0, e = i+2 <= n ? (Q-A)/(q[0]-a[0])*span : 0; return (2*u3-3*u2+1)*A+(u3-2*u2+u)*s+(3*u2-2*u3)*B+(u3-u2)*e; };
  PARTS.forEach((name, m)=>{
    const v = [0, 1, 2].map(c=> mix(p[m+2][c], a[m+2][c], b[m+2][c], q[m+2][c])), at = side[name.slice(-1)];
    if(at) j[name.slice(0, -1)+at[0]].rotation.set(v[0], v[1]*at[1], v[2]*at[1]); else j[name].rotation.set(v[0], v[1], v[2]);
  });
  j.tail.rotation.set(.25*Math.sin(k*9), 0, 0);
  return Math.max(0, mix(p[1], a[1], b[1], q[1]));
}

// How far to raise him so that whatever is lowest just touches the grass: usually a boot, in a
// slide the hip, a knee or a hand. Call with the skeleton's matrices up to date.
const TOUCH = [["footL", SOLE], ["footR", SOLE], ["kneeL", .07], ["kneeR", .07], ["body", .15], ["elbowL", .06], ["elbowR", .06]];
export function ground(j, v){ let up = -9; for(const [name, r] of TOUCH) up = Math.max(up, r-j[name].getWorldPosition(v).y); return up; }

// Joint angles for one instant; forward is a negative x rotation. `ph` is the pose's own
// phase: radians for the cycles, 0..1 through the move for the ones in MOVES.
// lean (-1..1) throws the whole body sideways: a keeper's dive or a sliding challenge.
export function applyPose(j, name, ph, lean = 0){
  const set = (o, x = 0, y = 0, z = 0)=> o.rotation.set(x, y, z), out = .20;
  const amp = name==="jog" ? .58 : 1, gait = name==="run" || name==="jog", dive = Math.min(1, Math.abs(lean)*1.15);
  if(MOVES[name]) return applyMove(j, MOVES[name], ph);
  let jump = 0;
  [j.root, j.body, j.chest, j.head, j.tail].forEach(o=> set(o));
  for(const s of [-1, 1]){
    const S = s<0 ? "L" : "R", leg = j["leg"+S], knee = j["knee"+S], foot = j["foot"+S], arm = j["arm"+S], elbow = j["elbow"+S];
    if(gait){
      const p = ph+(s>0 ? Math.PI : 0), w = Math.sin(p);
      set(leg, -w*.88*amp-.12*amp, 0, s*.02); set(knee, .15+.17*amp+Math.max(0, Math.cos(p+.5+Math.PI))*1.35*amp); set(foot, w<0 ? .38*amp : -.1);
      set(arm, w*.98*amp, 0, s*out*.9); set(elbow, -.7-.75*amp, 0, -s*.18);
    } else if(name==="celebrate"){
      set(leg, s>0 ? -.62 : .1, 0, s*.14); set(knee, s>0 ? 1.1 : .15); set(foot, .2);
      set(arm, -.15, 0, s*(2.5+Math.sin(ph)*.1)); set(elbow, 0, 0, s*.38);
    } else if(name==="keeper"){
      // a set stance that opens into a full stretch as the dive grows
      const lead = s*lean > 0, k = 1-dive;
      set(leg, -.62*k-(lead ? .5*dive : -.1*dive), 0, s*(.38*k+.12*dive)); set(knee, .92*k+(lead ? .95 : .25)*dive); set(foot, -.30*k+.45*dive, 0, -s*.3*k);
      set(arm, -.75*k-.25*dive, 0, s*((1.02+Math.sin(ph)*.05)*k+(lead ? 2.65 : 2.9)*dive)); set(elbow, -.72*k-.1*dive, 0, s*.1);
    } else {
      set(leg, s>0 ? -.03 : .02, s>0 ? .12 : -.10, s*.085); set(knee, .05); set(foot, -.03, 0, -s*.085);
      set(arm, -.06+Math.sin(ph)*.03, 0, s*out); set(elbow, -.34);
    }
  }
  if(name==="idle"){
    // weight rolling from one foot to the other, knees loose, breathing
    const w = Math.sin(ph*.5), breath = Math.sin(ph);
    j.body.rotation.set(.03, w*.05, w*.035); j.chest.rotation.set(.05+breath*.022, -w*.04, -w*.05); j.head.rotation.set(-.03, w*.10, 0);
    for(const [S, s] of [["L", -1], ["R", 1]]){ const bend = .10+.09*(1+s*w)*.5; j["leg"+S].rotation.x -= bend; j["knee"+S].rotation.x += bend*1.9; j["foot"+S].rotation.x -= bend*.9; j["leg"+S].rotation.z -= w*.035; j["arm"+S].rotation.x += s*w*.05-.05; j["elbow"+S].rotation.x = -.5+breath*.05; }
  }
  if(gait){
    // hips and shoulders turn against each other, and he sways over the leg he stands on
    const w = Math.sin(ph)*amp, c = Math.cos(ph)*amp;
    j.body.rotation.set(.10*amp, w*.16, c*.045); j.chest.rotation.set(.14*amp, -w*.38, -c*.07); j.head.rotation.set(-.18*amp, w*.20, c*.03); jump = Math.abs(Math.cos(ph))*.05*amp; j.tail.rotation.x = .3*amp+w*.12; }
  if(name==="celebrate"){ jump = Math.max(0, Math.sin(ph))*.17; j.head.rotation.x = -.20; }
  if(name==="keeper"){ j.chest.rotation.x = .30*(1-dive); j.head.rotation.x = -.26*(1-dive); }
  return jump;
}
