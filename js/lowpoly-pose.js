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

// Joint angles for one instant; forward is a negative x rotation. `ph` is the pose's own
// phase: radians for the cycles, 0..1 through the strike for "kick" (contact at 0.46).
// lean (-1..1) throws the whole body sideways: a keeper's dive or a sliding challenge.
export function applyPose(j, name, ph, lean = 0){
  const set = (o, x = 0, y = 0, z = 0)=> o.rotation.set(x, y, z), out = .20;
  const amp = name==="jog" ? .58 : 1, gait = name==="run" || name==="jog", dive = Math.min(1, Math.abs(lean)*1.15);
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
  if(name==="idle"){ j.chest.rotation.x = Math.sin(ph)*.012; j.head.rotation.x = .02; }
  if(gait){ const w = Math.sin(ph)*amp; j.chest.rotation.set(.18*amp, w*.18, 0); j.head.rotation.set(-.12*amp, -w*.14, 0); jump = Math.abs(Math.cos(ph))*.05*amp; j.tail.rotation.x = .3*amp+w*.12; }
  if(name==="celebrate"){ jump = Math.max(0, Math.sin(ph))*.17; j.head.rotation.x = -.20; }
  if(name==="keeper"){ j.chest.rotation.x = .30*(1-dive); j.head.rotation.x = -.26*(1-dive); }
  if(name==="kick"){
    const back = ease(ph/.30), hit = ease((ph-.30)/.24), rest = ease((ph-.62)/.38), q = (-back+2.1*hit)*(1-rest), k = 1-rest;
    set(j.legR, q>0 ? -q*1.15 : -q*.95, 0, .10); set(j.kneeR, q>0 ? .25*(1-q) : .2-q*1.25); set(j.footR, .55*k);
    set(j.legL, -.18*k, 0, -.06); set(j.kneeL, .32*k); set(j.footL, -.14*k);
    set(j.armL, -q*.7, 0, -(out+.75*k)); set(j.elbowL, -.4); set(j.armR, q*.6, 0, out+.45*k); set(j.elbowR, -.5);
    j.chest.rotation.set(q>0 ? .16*q : -.05, -q*.30, 0); j.head.rotation.x = .14*k;
  }
  return jump;
}
