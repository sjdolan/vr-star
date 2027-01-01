// ---------------------------------------------------------------------------
// objectives.js - the mission "director" for campaign missions that are more than a straight dogfight (design doc phase 3).
//
//   ctx.objective = { active, begin(spec), end() }   launchScreen calls begin(spec) right after a mission launches, end() when the menu returns.
//   spec.script = { type, ... } (CONFIG.run.missions[kind].script, see config.js):
//     'duel'   an elite ace: named, tougher; normal last-one-standing rules
//     'waves'  reinforcements arrive on a timer (or after the first kill): AMBUSH (win = clear them all), HOLD THE LINE (win = survive
//              the clock with your corvette alive). The late ships are lobby slots with opts.hold = group name (run/missions.js).
//     'run'    ASTEROID RUN: fly through a dense belt of solid rocks to a beacon while hunters chase you
//     'rings'  RING TIME TRIAL: rings pulse on the beat; pass them all against the clock. Fire ON the beat just after a ring = a short speed boost.
//     'mine'   TIMED MINING: shoot as many ore rocks as you can before the clock runs out (credits per rock)
//     'assault' HARDPOINTS: crack a station open, part by part (run/assault.js)
//     'dive'   PLANET DIVE: shake off your hunters in the atmosphere and follow the markers out (run/dive.js)
//     'trench' REACTOR RUN: alone down a trench full of turrets, inside a thin safe band, to a station's reactor (run/trench.js)
//     'crossfire' CROSSFIRE: two factions fight; shoot one side and you join the other (run/crossfire.js)
//     'sound'  SOUNDCHECK: play a DJ's patterns back on your buttons (run/soundcheck.js)
//     'tutorial' the flying lesson from the title screen (run/tutorial.js)
//   Phase 4, cargo (the freighter flies f.route to a jump gate, fighter.js routeFly; 'fail' = the job failed but you got away, the run goes on):
//     'escort'  CARGO ESCORT: your freighter flies straight to its gate; raiders come in waves. Win = it jumps out (pay by its hull)
//     'raid'    CONVOY RAID: three enemy freighters run for their gate; each one destroyed pays its cargo. Win = at least one
//     'salvage' SALVAGE RACE: cargo pods in the wrecks; rival scavengers race you for them (fighter.js gotoFly). Win = most pods
//     'rescue'  RESCUE: fly through a stranded pilot's beacon; they join the fight. Win = clear the hunters (pay more if they live)
//     (script.title names the mission on the panel; rescue with script.trap = nobody is there: the waves come once you are that close. Both: distress calls)
//   The director ends the mission with ctx.match.conclude('win' | 'lose'): the campaign then pays the node's bonus and what you earned.
//   Credits from the script go through ctx.run.award(amount). A death still ends the run (the usual rule).
// Draws its own small panel (top left of your view): the goal, the clock, a hint and short toasts; and the HUD arrows that point at
// the key objectives (aims() below, drawn by objectiveArrows.js).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG, shipMarker, withMarker } from '../config.js';
import { rockGeometry } from '../world/space.js';
import { buildFreighter, FREIGHTER_LENGTH } from '../enemies/freighterModel.js';
import { createSphereField } from '../world/sphereField.js';
import { buildSawtooth } from '../enemies/collectiveModels.js';
import { drain } from '../steps.js';
import { storyLines } from './story.js';
import { createObjectiveArrows } from './objectiveArrows.js';
import { createTutorial } from './tutorial.js';
import { createDive } from './dive.js';
import { createAssault } from './assault.js';
import { createTrench } from './trench.js';
import { createCrossfire } from './crossfire.js';
import { createSoundcheck } from './soundcheck.js';
import { helpShips, shipCount } from './missions.js';
import { createBossHail } from './bossHail.js';
import { flightRange } from '../enemies/fighter.js';

const DEG = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);
const ACE_NAMES = ['CRESCENDO', 'STACCATO', 'FALSETTO', 'VIBRATO', 'SYNCOPE', 'ARPEGGIO'];

export function createObjectives(ctx, { scene, ship }) {
  const O = CONFIG.run.objectives;
  const api = { active: false, get state() { return cur; }, begin, end, update, finishBegin };   // finishBegin(): the slow rest of begin(), in steps (loading.js)
  // the objectives the arrows point at right now (the cockpit radar shows them too)
  api.marks = () => (leaving() ? ctx.departure.aims() : missionOn() ? aims() : []);
  const leaving = () => !!ctx.departure && ctx.departure.on;   // (the objective is done: a jump gate waits, departure.js)
  api.ward = () => { const w = missionWard(); return w && w.quaternion ? w : null; };   // the ship you are here to protect, if any
  ctx.objective = api;
  let customs = null;      // the hunters after the Fat Cat's crate (run/events.js): { at, from, t, kills }. They come to missions without a script too
  let cur = null;          // the running mission: { script, t, ... }
  let group = null;        // everything the mission added to the scene
  let ownSolids = null;    // an extra solids provider we added (asteroid run)
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmp3 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

  // ---------------- the panel ----------------
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 224;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  const dist = CONFIG.weapons.convergence;
  const panel = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true }));
  const pw = dist * Math.tan(17 * DEG);
  panel.scale.set(pw, pw * 224 / 512, 1);
  const PANEL_X = -dist * Math.tan(14 * DEG);
  panel.position.set(PANEL_X, dist * Math.tan(11 * DEG) - pw * 16 / 512, -dist);   // (the top line stays put)
  panel.renderOrder = 1004; panel.visible = false;
  ctx.view.add(panel);
  const arrows = createObjectiveArrows(ctx, ship);
  Object.defineProperty(api, 'judges', { get: () => !!cur && cur.script.type === 'crossfire' });   // (with two players: the mission itself says when it is over, not net/coop.js)
  api.cross = (m) => crossfire.receive(m);
  api.arrows = arrows; api.aims = () => aims();   // (for the tests)
  let toast = null, toastT = 0, panelKey = '';
  const say = (text, color = '#ffd34a', seconds = 3) => { toast = { text, color }; toastT = seconds; panelKey = ''; };
  api.say = say;
  function drawPanel(title, lines, hint) {
    const key = title + '|' + lines.join('|') + '|' + hint + '|' + (toastT > 0 ? toast.text : '');
    if (key === panelKey) return;
    panelKey = key;
    panel.position.x = api.judges ? -dist * Math.tan(18.5 * DEG) : PANEL_X;   // (crossfire: room for what the two leaders say)
    g.clearRect(0, 0, 512, 224);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#35e0ff'; g.font = 'bold 30px system-ui, sans-serif'; g.fillText(title, 10, 24);
    g.fillStyle = '#ffffff'; g.font = 'bold 42px system-ui, sans-serif';
    lines.forEach((ln, i) => g.fillText(ln, 10, 68 + i * 46, 492));
    if (hint) { g.fillStyle = '#9fd8ee'; g.font = 'bold 28px system-ui, sans-serif'; g.fillText(hint, 10, 160); }
    if (toastT > 0) { g.fillStyle = toast.color; g.font = 'bold 34px system-ui, sans-serif'; g.fillText(toast.text, 10, 202); }
    tex.needsUpdate = true;
  }
  const clock = (s) => { s = Math.max(0, s); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

  // ---------------- helpers ----------------
  const playerTeam = () => ctx.player.team;
  const enemies = () => (ctx.ships || []).filter((s) => s !== ctx.player && !s.out && s.team !== playerTeam());
  const pendingFoes = () => ctx.fighters.all.filter((f) => f.held && f.held.slot.team !== playerTeam());
  const safeAlt = () => (ctx.planet ? ctx.planet.entryAlt + CONFIG.planet.aiMargin + O.altMargin : -Infinity);
  const altOk = (p) => !ctx.planet || ctx.planet.altitude(p) >= safeAlt();
  const clearSpot = (p, r) => altOk(p) && !(ctx.solids && ctx.solids.blocked(p, r));
  const win = () => ctx.match && ctx.match.conclude('win', '');
  function beatPhase() {   // 0..1 since the last beat (0 when the music is not running)
    const c = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : null;
    if (!c || !c.started) return 0;
    const p = (c.m - c.t0) / c.spb; return p - Math.floor(p);
  }
  const pulseOf = () => Math.exp(-beatPhase() * 5);
  api.pulse = pulseOf;
  const award = (n, why) => { if (ctx.run && ctx.run.award) ctx.run.award(n, why); };

  // ---------------- begin / end ----------------
  // ---------------- mission roles for the AI (CONFIG.run.missions[kind].roles; tuning in CONFIG.ai.escort) ----------------
  //   escort: 'ally' | 'foe'   that side's fighters guard their side's ward (its capital ship, else its bomber) and stay with it
  //   focus:  'ally' | 'foe'   that side's fighters go for the OTHER side's ward first
  //   press: { near, away, awayRange, chase, engage, mul }   (cargo escort) how hard the attackers press the ward:
  //     near = this share of them is on the ward while you are within awayRange metres of it, and the rest take on you and your wingmen
  //     if they are within `engage` metres; away = at least this share is on it once you have left;
  //     when you have left, only one you are fighting closer than `chase` metres may stay on you; mul = the one it was given looks
  //     this much closer than it is (instead of CONFIG.ai.escort.focusMul). Bombers never leave the ward.
  //   hold:   true             the escort side's ward holds its starting post instead of chasing the fight across the map
  let roles = null;
  const sideOf = (f) => (f.team === playerTeam() ? 'ally' : 'foe');
  function wardOf(side) {
    const ships = ctx.fighters.all.filter((f) => f.active && sideOf(f) === side && !f.runTag);   // (runTag: a ship, wingman or loaner of YOURS, never the mission's ward: your own corvette used to take the freighter's place)
    const L = (f) => CONFIG.classes.list[f.cls] || {};
    return ships.find((f) => f.cls === 'corvette' || L(f).capital) || ships.find((f) => L(f).bomb) || null;
  }
  function assignRole(f) {
    if (!roles || !f.active) return;
    f.guard = null; f.focus = null; f.focusMul = 0;
    const side = sideOf(f), ward = roles.wards[side];
    if (f === ward) { if (roles.hold && roles.escort === side) f.guard = roles.post; return; }
    if (roles.escort === side && ward) f.guard = ward;
    if (roles.focus === side) f.focus = roles.wards[side === 'ally' ? 'foe' : 'ally'];
  }
  function applyRoles(r) {
    roles = null;
    if (!r) return;
    roles = { ...r, wards: { ally: wardOf('ally'), foe: wardOf('foe') } }; planClock = 0;
    const w = roles.escort && roles.wards[roles.escort];
    roles.post = w ? { position: w.position.clone(), anchor: true } : null;
    for (const f of ctx.fighters.all) assignRole(f);
  }
  api.roles = () => roles;

  // ---- the attackers' plan: go for the objective (the other side's ward) or tie up an escort? ----
  // Every `every` seconds each attacker scores the ward and each defender (CONFIG.ai.escort.plan) and the squad is shared out:
  //   the ward scores higher the weaker its shields and hull are; a defender scores higher when it is on MY tail (or attacking a
  //   squad mate), when it is close, when it is hurt, and when it sits by the ward (it will intercept anyone going in).
  //   An attacker that is badly hurt keeps away from a capital ship's turrets. Not everyone goes for one escort: past `perEscort`
  //   on one defender the rest go for the ward, and at least one attacker always keeps the pressure on the ward.
  // The pick goes into f.focus (fighter.js chooseTarget favours it; it still hits back at whoever is on its tail).
  let planClock = 0;
  const frac = (d) => (d.shield + d.hull) / Math.max(1, d.maxShield + d.maxHull);
  const aimAt = (s) => (s === ctx.player ? ctx.targeting && ctx.targeting.selected : s.target);
  function plan(dt) {
    if (!roles || !roles.focus) return;
    planClock -= dt;
    if (planClock > 0) return;
    const P = CONFIG.ai.escort.plan;
    planClock = P.every;
    const side = roles.focus, other = side === 'ally' ? 'foe' : 'ally', ward = roles.wards[other];
    const live = (f) => f && !f.dead && !f.out;
    const attackers = ctx.fighters.all.filter((f) => f.active && live(f) && !f.held && !f.order && sideOf(f) === side && f !== roles.wards[side]);   // (a ship with orders from you follows those)
    if (!attackers.length) return;
    const choir = side === 'ally' && cur && cur.bosses ? ctx.bossTricks.singers() : [];   // (the boss cannot be hurt while they sing: share them out, the nearest first)
    if (choir.length) { attackers.forEach((a, i) => { a.focus = i < choir.length ? closest(choir.filter((s) => !attackers.slice(0, i).some((x) => x.focus === s)), a.position, a.focus) : closest(choir, a.position, a.focus); a.plan = null; }); return; }
    if (!live(ward)) { for (const a of attackers) { a.focus = null; a.plan = null; } return; }
    const defenders = ctx.ships.filter((s) => live(s) && s !== ward && (s === ctx.player ? side === 'foe' : !s.held && sideOf(s) === other));
    const press = roles.press, gone = !!press && side === 'foe' && ctx.ship.position.distanceTo(ward.position) > press.awayRange;
    const bomber = (a) => !!press && !!(CONFIG.classes.list[a.cls] || {}).bomb;
    const wardScore = P.ward + P.wardShieldsDown * (1 - ward.defenses.shieldFraction) + P.wardHurt * (1 - ward.defenses.hullFraction);
    const opts = [];
    for (const a of attackers) {
      const hurt = frac(a.defenses);
      const dW = a.position.distanceTo(ward.position);
      let uw = wardScore - P.perKm * dW / 1000 - (hurt < P.hurtBelow ? P.hurtAvoidWard : 0) + (a.focus === ward ? P.keep : 0);
      opts.push({ a, t: ward, u: uw });
      if (bomber(a)) continue;
      for (const e of defenders) {
        const d = a.position.distanceTo(e.position), at = aimAt(e);
        if (gone && e === ctx.player && d > press.chase) continue;   // you ran for it: let you go
        let u = P.escort - P.perKm * d / 1000 + P.hurtTarget * (1 - frac(e.defenses));
        if (at === a && d < P.threatRange) u += P.onMe;                                   // it is on my tail: deal with it
        else if (at && attackers.includes(at) && at.position.distanceTo(e.position) < P.threatRange) u += P.onMate;   // it is on a squad mate
        if (e.position.distanceTo(ward.position) < P.screenRange) u += P.screen;          // it guards the way in
        if (a.focus === e) u += P.keep;
        opts.push({ a, t: e, u });
      }
    }
    // share out: best scores first, each attacker once, at most perEscort on one defender
    opts.sort((x, y) => y.u - x.u);
    const pick = new Map(), onE = new Map();
    for (const o of opts) {
      if (pick.has(o.a)) continue;
      if (o.t !== ward && (onE.get(o.t) || 0) >= P.perEscort) continue;
      pick.set(o.a, o); if (o.t !== ward) onE.set(o.t, (onE.get(o.t) || 0) + 1);
    }
    // keep at least one on the objective (the one it suits best), unless everyone is in a fight for its life
    if (attackers.length >= 2 && ![...pick.values()].some((o) => o.t === ward)) {
      let best = null;
      for (const o of opts) if (o.t === ward && (!best || o.u > best.u) && !(pick.get(o.a).u - o.u > P.onMe * 0.8)) best = o;
      if (best) pick.set(best.a, best);
    }
    // a mission may want more of them on the objective (roles.press, cargo escort): move over whoever minds it least
    const need = press ? Math.round((gone ? press.away : press.near) * attackers.length) : 0;
    const wardU = (a) => opts.find((o) => o.a === a && o.t === ward);
    const spare = [...pick.values()].filter((o) => o.t !== ward).sort((x, y) => (x.u - wardU(x.a).u) - (y.u - wardU(y.a).u));
    for (let n = attackers.length - spare.length; n < need && spare.length; n++) { const o = wardU(spare.shift().a); pick.set(o.a, o); }
    // ...but not everyone: while you are near, the rest take on you and your wingmen (whoever is close to them)
    if (press && !gone) {
      let onW = [...pick.values()].filter((o) => o.t === ward).length;
      for (const o of opts) {   // (still best scores first)
        if (onW <= need) break;
        if (o.t === ward || pick.get(o.a).t !== ward || (onE.get(o.t) || 0) >= P.perEscort || o.a.position.distanceTo(o.t.position) > press.engage) continue;
        pick.set(o.a, o); onE.set(o.t, (onE.get(o.t) || 0) + 1); onW--;
      }
    }
    for (const [a, o] of pick) { a.focus = o.t; a.focusMul = press ? (bomber(a) ? 0.01 : press.mul) : 0; a.plan = o.t === ward ? 'objective' : 'escort'; }
  }

  // ---------------- your standing orders (campaign hangar, run/fleet.js ORDERS) ----------------
  // f.order overrides whatever the mission plans for that ship:
  //   'attack'  go for the mission's target (nearest one, kept until it is gone). None? Then the enemy nearest what you protect, else fight freely.
  //   'defend'  guard what the mission protects. Nothing to protect? Then guard you.
  //   'stay'    guard you: fly on your wing, only fight what comes close.
  let orderClock = 0;
  const flying = (f) => !!f && !f.dead && !f.out && !(f.jumping > 0);
  function missionTargets() {   // the ships this mission is about destroying
    if (!cur) return roles && roles.escort === 'foe' ? [roles.wards.foe] : [];   // (Bomber Assault has no script)
    return { strike: () => [cur.target], boss: () => (ctx.bossTricks.singers().length ? ctx.bossTricks.singers() : cur.bosses), raid: () => cur.frs || [], duel: () => enemies() }[cur.script.type]?.() || [];
  }
  function missionWard() {      // what this mission is about protecting: a ship, or a place
    if (!cur) return null;
    const w = { escort: () => cur.ward, waves: () => cur.guard, rescue: () => (cur.picked ? cur.saved : { position: cur.pod }) }[cur.script.type]?.() || null;
    return w && (w.quaternion ? flying(w) : true) ? w : null;
  }
  const closest = (list, pos, keep) => { let b = null, bd = Infinity; for (const s of list) { const d = s.position.distanceTo(pos) * (s === keep ? 0.7 : 1); if (d < bd) { bd = d; b = s; } } return b; };
  function applyOrders(dt) {
    orderClock -= dt;
    if (orderClock > 0) return;
    const ES = CONFIG.ai.escort; orderClock = ES.orderEvery;
    const mine = ctx.fighters.all.filter((f) => f.order && f.active && !f.dead);
    if (!mine.length) return;
    const targets = missionTargets().filter(flying), ward = missionWard();
    let wing = 0;
    for (const f of mine) {
      f.guard = null; f.guardClose = false; f.plan = null; f.noRecall = false;
      if (f.order === 'attack') {
        const foes = targets.length ? targets : ward ? enemies().filter(flying) : [];
        f.focus = closest(foes, targets.length ? f.position : ward ? ward.position : f.position, f.focus);
        f.focusMul = ES.orderFocusMul; f.noRecall = !!f.focus;   // (its target may be far from you: do not bring it back)
      } else {
        f.focus = null; f.focusMul = 0;
        const lead = (ctx.duel && ctx.duel.lead) || ctx.player;   // (flying in another player's campaign: they gave the order)
        f.guard = f.order === 'defend' && ward ? ward : lead;
        if (f.guard === lead) { f.guardClose = true; f.wingSlot = wing++; } else f.noRecall = true;
      }
    }
  }

  function begin(spec) {
    cleanup(true); orderClock = 0; customs = spec && spec.customs ? { ...spec.customs, t: 0, kills: 0 } : null;
    applyRoles(spec && spec.roles);
    // threat budget: a share of shields + hull for flagged ships (a crippled destroyer in sector 1; an ace is tougher)
    if (spec) for (const f of ctx.fighters.all) if (f.active && f.scale) scaleShip(f, f.scale);
    if (!spec || !spec.script) return;
    const s = spec.script;
    cur = { script: s, spec, t: 0, over: false, done: false };
    group = new THREE.Group(); scene.add(group);
    api.active = true;
    if (ctx.match) ctx.match.scripted = !['duel', 'strike'].includes(s.type);   // (a duel or a strike is a plain last-one-standing fight)
    ({ duel: startDuel, strike: startStrike, boss: startBoss, oratorio: startOratorio, waves: startWaves, run: startRun, rings: startRings, mine: startMine, escort: startEscort, raid: startRaid, salvage: startSalvage, rescue: startRescue, dive: () => dive.start(cur, s), assault: () => assault.start(cur, s), trench: () => trench.start(cur, s), crossfire: () => crossfire.start(cur, s), sound: () => sound.start(cur, s), tutorial: () => tutorial.start(cur) })[s.type](s);
  }
  function end() { customs = null; cleanup(false); }
  function dropSolids() { const i = ownSolids ? ctx.solids.providers.indexOf(ownSolids) : -1; if (i >= 0) ctx.solids.providers.splice(i, 1); ownSolids = null; }
  function cleanup(keepLobby) {
    if (roles && !keepLobby) { for (const f of ctx.fighters.all) { f.guard = null; f.focus = null; f.plan = null; } roles = null; }
    if (!cur && !group) return;
    dive.end(); assault.end(); trench.end(); crossfire.end(); sound.end(); hail.end();
    if (group) { scene.remove(group); group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); group = null; }
    dropSolids();
    if (cur && cur.ore) for (const o of cur.ore) { const i = ctx.targets.indexOf(o); if (i >= 0) ctx.targets.splice(i, 1); }
    if (!keepLobby) for (const f of ctx.fighters.all) { f.held = null; f.scale = 0; f.route = null; f.goto = null; f.gotoMul = 0; f.noRecall = false; }
    tutorial.end();
    cur = null; api.active = false; panel.visible = false;
    if (ctx.match) ctx.match.scripted = false;
  }
  function scaleShip(f, k) {
    const d = f.defenses;
    d.maxShield *= k; d.maxHull *= k; d.shield = d.maxShield; d.hull = d.maxHull;
  }
  ctx.entities.on('menuOpen', () => end());

  // ---------------- DUEL (elite ace) ----------------
  function startDuel() {
    const f = enemies().find((s) => s.kind === 'foe');
    cur.name = ACE_NAMES[(cur.spec.seed ?? Math.floor(Math.random() * 1000)) % ACE_NAMES.length];
    if (f && f.aceId) cur.name = cur.spec.aces[0].name;   // (one of the Descant: they have a name already)
    else if (f) { f.name = withMarker(`ACE ${cur.name}`, shipMarker(f.cls, f.faction)); }
    say(`ACE ${cur.name}`, '#ff9a3a', 4);
  }

  // ---------------- STRIKE (a destroyer, weakened by the sector's threat budget) ----------------
  function startStrike() { cur.target = ctx.fighters.all.find((f) => f.active && f.team !== playerTeam() && CONFIG.classes.list[f.cls].capital) || null; say('DESTROY THE DESTROYER', '#ff8a3a', 4); }
  function updateStrike() {
    const t = cur.target, n = enemies().length;
    drawPanel('DESTROYER STRIKE', [t && !t.out ? `${t.name} ${Math.round(100 * (t.defenses.hull + t.defenses.shield) / (t.defenses.maxHull + t.defenses.maxShield))}%` : 'DESTROYER DOWN', ''], `${n} hostile${n === 1 ? '' : 's'} left`);
  }

  // ---------------- BOSS (phase 5b: a faction boss, or the finale) ----------------
  // The ships with role 'boss' must all go down to win (the rest then break off). Waves come in from the far side (from: 'boss', see arrivalSpot).
  // Standing (run/missions.js) may already have thinned the escort, and turned some to your side: say so at the start.
  const HELP_CALL = {   // (the first time in a fight, and after that)
    collective: ["You didn't think we'd leave you alone with that thing?", 'Still here? Good. So are we.'],
    syndicate: ['The Fat Cat sent us. Which one do we shoot?', 'Us again. The Fat Cat is keeping a tab.'],
    authority: ['Authority patrol, on your wing. Hold your formation.', 'Second patrol, arriving on schedule.'],
  };
  function helpCall(fac = 'collective') { const n = cur.helped[fac] || 0; cur.helped[fac] = n + 1; return HELP_CALL[fac][Math.min(n, 1)]; }
  // The Oratorio alone (SINGLE MISSION): the boss before it counts as beaten. It is built while the mission loads, here and in the last boss fight.
  function startOratorio() { later = ctx.oratorio.steps(); if (!(ctx.loading && ctx.loading.busy)) drain(finishBegin()); }
  function updateOratorio() { drawPanel('THE CORE', ['', ''], ''); if (cur.t > 1.5) finish('win'); }
  function* inTurn(...jobs) { for (const j of jobs) yield* j; }
  function startBoss(s) {
    cur.bosses = ctx.fighters.all.filter((f) => f.active && f.role === 'boss');
    cur.waves = (s.waves || []).map((w) => ({ ...w, fired: false }));
    cur.helped = {}; cur.turnLine = null; cur.kills = 0; cur.launchedAt = -Infinity; cur.downAt = new Map(); cur.aloneT = 0; cur.longDone = false; for (const f of ctx.fighters.all) f.overEven = false; cur.standby = ctx.fighters.all.filter((f) => f.held && f.held.group === 'alone').map((f) => [f, f.held.slot]);
    cur.help = ((cur.spec && cur.spec.help) || []).map((h) => ({ ...h })); cur.helpAt = CONFIG.run.standing.bossHelp.first;
    cur.bench = ((cur.spec && cur.spec.bench) || []).length; cur.called = 0; cur.toCome = CONFIG.run.bossLaunch.total + cur.bench;
    const hailed = hail.begin(cur.bosses, bossFight);   // (they jump in after you, and talk first: bossFight() when they are done)
    const b = cur.bosses[0]; cur.side = (b ? ctx.ship.position.clone().sub(b.position) : new THREE.Vector3(0, 0, 1)).normalize();   // (from the boss to where you came from)
    later = inTurn(...(hailed ? [hail.steps()] : []), ctx.oratorio.steps()); if (!(ctx.loading && ctx.loading.busy)) drain(finishBegin());
    if (!hailed) bossFight();
  }
  function bossFight() {
    const s = cur.script; say(s.intro || 'DESTROY THE BOSS', '#ff4ad8', 4);
    ctx.bossTricks.begin(s, cur.bosses);
    // friends who have come for the last fight say so (story.js: the lines after the boss's own two)
    const sec = ctx.run && ctx.run.data ? ctx.run.sectorDef : null, friends = sec ? storyLines('boss_' + sec.id, ctx.run.data).slice(2) : [];
    const sp = cur.spec;
    const now = sp ? sp.defectors - (sp.lateDefectors || 0) : 0;   // (the rest come with the waves: releaseGroup)
    // ...but only if they are there: an allied WING flies under that name; the PILOT speaks for the ships that changed sides, when the first of them does
    const here = friends.map((l) => l.split(/: (.*)/s)).filter(([who]) => (who.endsWith(' WING') ? ctx.fighters.all.some((f) => f.active && f.name.includes(who)) : now > 0));
    here.forEach((l, i) => setTimeout(() => { if (cur && !cur.over && cur.script === s) friendSays(l); }, 1500 + i * 4500));
    if (!now) cur.turnLine = friends.map((l) => l.split(/: (.*)/s)).find(([who]) => !who.endsWith(' WING')) || null;
    if (sp && (now || sp.helpers)) setTimeout(() => { if (cur && !cur.over) say(sp.helpers && !now ? 'ALLIED WING JOINS YOU' : `${now} SHIP${now === 1 ? '' : 'S'} DEFECT${now === 1 ? 'S' : ''} TO YOU`, '#7dff9a', 4); }, 4200);
  }
  const friendSays = ([speaker, text]) => ctx.entities.emit('radio', { speaker, text, color: '#7dff9a', voice: 'wing' });
  // You are behind in numbers: friends in other factions first (CONFIG.run.standing.bossHelp; each one that has not come yet may send its fighters, and the
  // first who does, comes). Nobody? Then your own reserve comes in, one for each ship your side has lost. Neither goes past even numbers.
  function bossHelp() {
    if (cur.t < cur.helpAt || lead() >= 0 || (!cur.help.length && !reserveDue())) return;
    cur.helpAt = cur.t + CONFIG.run.standing.bossHelp.every;
    for (const h of cur.help.slice().sort(() => Math.random() - 0.5)) {
      const n = Math.random() < h.chance ? helpShips(-lead(), h) : 0;
      if (!n) continue;
      cur.help.splice(cur.help.indexOf(h), 1);   // (each faction comes once)
      releaseGroup(h.group, 'help', '', n);
      const F = CONFIG.factions[h.faction];
      say(`${n} ${F.short} SHIP${n === 1 ? ' JOINS' : 'S JOIN'} YOU`, '#7dff9a', 4);
      ctx.entities.emit('radio', { speaker: `${F.short} RELIEF`, text: helpCall(h.faction), color: '#7dff9a', voice: 'wing' });
      return;
    }
    callReserve(-lead());
  }
  const benched = () => ctx.fighters.all.filter((f) => f.held && f.held.group === 'bench');
  const lostShips = () => ctx.fighters.all.filter((f) => f.active && f.out && f.team === playerTeam()).length + (ctx.run.mission.lost.has('ship:' + ctx.run.mission.flag) ? 1 : 0);
  // How many of your reserve may still take the place of a ship that is gone
  const reserveDue = () => (cur && cur.bench ? Math.min(benched().length, lostShips() - cur.called) : 0);
  api.reserveDue = () => !!cur && cur.script.type === 'boss' && reserveDue() > 0 && benched().some((f) => shipCount(f.held.slot.cls) <= -lead());   // (somebody of yours is about to come)
  function callReserve(room, most = Infinity) {
    const pick = []; let due = Math.min(most, reserveDue());
    for (const f of benched()) { const k = shipCount(f.held.slot.cls); if (due <= 0) break; if (k > room) continue; pick.push(f); room -= k; due--; }
    if (!pick.length) return false;
    cur.called += pick.length;
    releaseGroup('bench', 'help', '', Infinity, pick);
    for (const f of pick) ctx.run.reserveIn(f);
    say(pick.length === 1 ? 'YOUR RESERVE JOINS YOU' : `${pick.length} RESERVES JOIN YOU`, '#7dff9a', 4);
    return true;
  }
  const isCapital = (f) => !!(CONFIG.classes.list[f.cls] || {}).capital;
  // A long fight (CONFIG.run.bossLong): one ally comes for sure, even number of ships or not. It does not count when the sides are compared, so the boss
  // launches nothing against it and it takes nobody else's place.
  function bossLong() {
    const call = cur.spec && cur.spec.alone;
    if (cur.longDone || !call || cur.t < CONFIG.run.bossLong.after || ctx.player.dead || ctx.player.adrift) return;
    const free = cur.standby.find(([f]) => f.held || (f.out && cur.t - (cur.downAt.get(f) ?? cur.t) > 8));
    if (!free) return;
    cur.longDone = true; rescue([free], call.faction); free[0].overEven = true;
  }
  // `pick` = some of cur.standby: they jump in, and say who sent them
  function rescue(pick, faction) {
    for (const [f, slot] of pick) { f.held = { slot, group: 'alone', lives: 1, scale: 0 }; cur.downAt.delete(f); f.overEven = false; }
    releaseGroup('alone', 'help', '', Infinity, pick.map(([f]) => f));
    const short = faction ? CONFIG.factions[faction].short : 'COLLECTIVE';
    say(`${pick.length} ${short} SHIP${pick.length === 1 ? ' JOINS' : 'S JOIN'} YOU`, '#7dff9a', 4);
    ctx.entities.emit('radio', { speaker: `${short} RESCUE`, text: helpCall(faction || 'collective'), color: '#7dff9a', voice: 'wing' });
  }
  const weigh = (list) => list.reduce((a, s) => a + shipCount(s === ctx.player ? ctx.shipClass : s.cls, s.role), 0);
  const lead = () => weigh((ctx.ships || []).filter((s) => !s.out && !s.adrift && !s.overEven && s.team === playerTeam())) - weigh(enemies());   // how many more ships you have than they do (you and the boss count; not if you are out in your ejector seat)
  // The boss's launches (CONFIG.run.bossLaunch): its own waves when their time comes, then its reserve and its lost fighters again and again. Never past
  // even numbers: a wave with no room for all of it sends what fits, and the rest later. (A defector in the wave counts for your side.)
  function bossLaunches() {
    const L = CONFIG.run.bossLaunch;
    if (cur.toCome <= 0) {   // out of fighters: whoever is still held back stays away (the ones who would have changed sides may come)
      for (const w of cur.waves) if (!w.fired) { w.fired = true; for (const f of ctx.fighters.all) if (f.held && f.held.group === w.group) f.held.group = 'late'; }
      for (const f of pendingFoes()) f.held = null;
    }
    for (const f of ctx.fighters.all) if (f.active && f.out && !cur.downAt.has(f)) cur.downAt.set(f, cur.t);
    const far = lead() >= L.far;   // (badly outnumbered: it hurries)
    if (cur.t < cur.launchedAt + (far ? L.everyFar : L.every)) return;
    const late = ctx.fighters.all.filter((f) => f.held && f.held.group === 'late').slice(0, Math.max(0, -lead()));
    if (late.length) { cur.launchedAt = cur.t; releaseGroup('late', 'boss', 'MORE OF THEM JOIN YOU', Infinity, late); return; }
    const w = cur.waves.find((x) => !x.fired && cur.t >= x.at);
    if (w) {   // (when nothing of it fits yet, a gunboat for instance, single fighters may still come: below)
      const all = ctx.fighters.all.filter((f) => f.held && f.held.group === w.group), pick = []; let room = lead(), left = cur.toCome;
      for (const f of all) {
        const mine = f.held.slot.team === playerTeam();
        const k = shipCount(f.held.slot.cls);
        if ((L.even && (mine ? -room : room) < k) || (!mine && left <= 0)) continue;
        if (!mine) left--;
        pick.push(f); room += mine ? k : -k;
      }
      const rest = all.filter((f) => !pick.includes(f));
      w.fired = !rest.some((f) => f.held.slot.team !== playerTeam());
      if (w.fired) for (const f of rest) f.held.group = 'late';   // (deserters you have no room for yet: the enemy must be ahead first)
      if (pick.length) { cur.launchedAt = cur.t; releaseGroup(w.group, w.from || 'behind', w.msg, Infinity, pick); return; }
    }
    if (!L.most || cur.toCome <= 0 || (far ? cur.t < L.first : cur.waves.some((x) => !x.fired && x.at > cur.t)) || !cur.bosses.some((b) => isCapital(b) && !b.dead && !b.out)) return;
    const back = ctx.fighters.all.filter((f) => (f.held && f.held.group === 'reserve') || (f.active && f.out && f.slot && f.team !== playerTeam() && !f.role && !f.aceId && !isCapital(f) && shipCount(f.cls) === 1 && cur.t - cur.downAt.get(f) > 8));
    const flying = ctx.ships.filter((s) => !s.out).length, most = far ? Math.min(L.mostFar, Math.max(L.most, Math.ceil(lead() / 2))) : L.most;
    const n = Math.min(most, lead(), cur.toCome, back.length, CONFIG.run.maxShips - flying);   // (no more in the air than any mission has)
    if (n <= 0) return;
    const pick = back.sort(() => Math.random() - 0.5).slice(0, n);
    for (const f of pick) { f.held = { slot: f.held ? f.held.slot : f.slot, group: 'again', lives: 1, scale: 0 }; cur.downAt.delete(f); }
    cur.launchedAt = cur.t;
    releaseGroup('again', 'boss', L.msg, Infinity, pick);
    for (const f of pick) f.noPay = true;
  }
  // Only you and the boss left: after a while somebody may come after all (CONFIG.run.bossAlone), even number of ships or not
  function bossAlone(dt) {
    const A = CONFIG.run.bossAlone, call = cur.spec && cur.spec.alone;
    const alone = !ctx.player.dead && !ctx.ships.some((x) => x !== ctx.player && !x.out && x.role !== 'boss');
    cur.aloneT = alone ? cur.aloneT + dt : 0;
    if (!call || cur.aloneT < A.after) return;
    cur.aloneT = 0;
    if (Math.random() >= call.chance) { callReserve(Infinity, 1); return; }   // (nobody: then one of your own reserve)
    const free = cur.standby.filter(([f]) => f.held || (f.out && cur.t - (cur.downAt.get(f) ?? cur.t) > 8)), n = 1 + (Math.random() < call.chance ? 1 : 0), pick = free.slice(0, n);
    if (!pick.length) return;
    rescue(pick, call.faction);
  }
  function updateBoss(dt, s) {
    bossLaunches(); bossAlone(dt); bossLong();
    bossHelp();
    const left = cur.bosses.filter((b) => !b.out && !(b.dead && !b.lives));
    if (!left.length) { say(`${s.title || 'BOSS'} DEFEATED`, '#5dff8a', 4); return finish('win'); }
    const pct = (b) => Math.round(100 * (b.defenses.hull + b.defenses.shield) / Math.max(1, b.defenses.maxHull + b.defenses.maxShield));
    const lines = cur.bosses.slice(0, 2).map((b) => (left.includes(b) ? `${b.name} ${pct(b)}%` : `${b.name} DOWN`));
    const n = enemies().length;
    drawPanel(s.title || 'BOSS', lines, ctx.bossTricks.hint() || `${n} hostile${n === 1 ? '' : 's'}${cur.toCome > 0 && (cur.waves.some((w) => !w.fired) || left.some(isCapital)) ? `  -  up to ${cur.toCome} more` : ''}`);
  }

  // ---------------- WAVES (ambush, hold the line) ----------------
  function startWaves(s) {
    cur.waves = s.waves.map((w) => ({ ...w, fired: false }));
    cur.kills = 0;
    cur.guard = s.guard ? ctx.fighters.all.find((f) => f.active && f.kind === 'ally' && f.cls === 'corvette' && !f.runTag) || null : null;
    cur.timeLeft = s.time || 0;
    if (s.derelict) deadShip();
    say(s.intro || '', '#ffd34a', 4);
  }
  // THE DERELICT: a dead freighter ahead of you, dark and solid; its crew comes out of it (waves from: 'wreck')
  function deadShip() {
    const P = ctx.ship.position, fwd = tmp2.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone(), pos = new THREE.Vector3();
    for (let k = 0; k < 40; k++) { pos.copy(P).add(tmp.copy(fwd).applyAxisAngle(UPV, rand(-0.25, 0.25) * (1 + k / 20)).multiplyScalar(rand(650, 900))); if (clearSpot(pos, FREIGHTER_LENGTH)) break; }
    const M = buildFreighter('collective', 0x223040); for (const m of M.hullMats || []) if (m.color) m.color.multiplyScalar(0.4);
    M.root.traverse((o) => { if (o.material && o.material.isMeshBasicMaterial && o.material.color) o.material.color.multiplyScalar(0.12); });   // (its lights are out)
    M.root.position.copy(pos); M.root.quaternion.setFromEuler(new THREE.Euler(rand(-0.4, 0.4), rand(0, 6), rand(-0.6, 0.6))); group.add(M.root);
    const solid = []; for (let z = -0.42; z <= 0.43; z += 0.12) solid.push({ pos: tmp.set(0, 0, z * FREIGHTER_LENGTH).applyQuaternion(M.root.quaternion).add(pos).clone(), radius: 8 });
    ownSolids = createSphereField(solid, 1e8, CONFIG.asteroids.damageScale); ctx.solids.providers.push(ownSolids);
    cur.hulk = pos;
  }
  ctx.entities.on('enemyDestroyed', () => { if (customs) customs.kills++; if (cur) cur.kills = (cur.kills || 0) + 1; });
  // Where a ship that joins a boss fight appears (CONFIG.run.bossArrive): your side's come from where you did, theirs from beyond the boss, and
  // nobody is so close that they are in the fight at once.
  function arrivalSpot(cls, mine, pos, k, together, side = cur.side) {   // (together = the ships it arrives with; side = the way from the middle of the fight to where your side comes from)
    const A = CONFIG.run.bossArrive, near = CONFIG.enemy.fireRange + flightRange(cls, A.seconds), up = ctx.ships.filter((s) => !s.out && !s.dead && !together.includes(s));
    const cen = tmp3.set(0, 0, 0); for (const s of up) cen.addScaledVector(s.position, 1 / up.length);
    const wide = Math.tan((A.spreadDeg + k * 3) * DEG);   // (a wider net each time the spot was not clear)
    const dir = tmp2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(wide * Math.random()).addScaledVector(side, mine ? 1 : -1).normalize();
    // out along that line, to beyond the last point that is too close to somebody
    let d = 0; for (const s of up) { const to = tmp.copy(s.position).sub(cen), along = to.dot(dir), off = to.lengthSq() - along * along; if (off < near * near) d = Math.max(d, along + Math.sqrt(near * near - off)); }
    return pos.copy(cen).addScaledVector(dir, d + rand(0, 200));
  }
  function releaseGroup(name, from, msg, max = Infinity, only = null) {   // (only = just these ships of the group)
    const fs = only || ctx.fighters.all.filter((f) => f.held && f.held.group === name).slice(0, max);
    const w = cur && cur.ward && !cur.ward.dead ? cur.ward : null;   // (no cur: the hunters in a plain dogfight)
    const joins = !!cur && !!cur.bosses && (from === 'boss' || from === 'help');   // (a boss fight: arrivalSpot)
    const cen = from === 'guard' && cur.guard ? cur.guard.position : (from === 'ahead' || from === 'convoy') && w ? w.position : from === 'home' ? cur.arrive.mid : ctx.ship.position;
    const wf = w ? tmp3.set(0, 0, -1).applyQuaternion(w.quaternion).clone() : null;
    const back = tmp.set(0, 0, 1).applyQuaternion(ctx.ship.quaternion);
    fs.forEach((f, i) => {
      const h = f.held; f.held = null;
      f.configure(h.slot); f.startLives = h.lives; f.lives = h.lives || CONFIG.run.enemyLives; f.out = false;
      if (h.scale) scaleShip(f, h.scale);
      let pos = new THREE.Vector3();
      for (let k = 0; k < 20; k++) {
        if (from === 'ahead' && wf) pos.copy(cen).addScaledVector(wf, O.waveDistance * rand(0.75, 0.95)).add(tmp2.set(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).multiplyScalar(350));
        else if (from === 'convoy' && wf) pos.copy(cen).add(tmp2.set(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).normalize().multiplyScalar(rand(450, 650)));
        else if (joins) arrivalSpot(h.slot.cls, h.slot.team === playerTeam(), pos, k, fs);
        else if (from === 'home') arrivalSpot(h.slot.cls, true, pos, k, fs, cur.arrive.dir);   // (crossfire: from its own side of the battle)
        else if (from === 'beacon') pos.copy(ctx.ship.position).lerp(cur.beacons[cur.nextB].pos, 0.5).add(tmp2.set(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).multiplyScalar(220));   // across your way to the next beacon
        else if (from === 'deck') pos.copy(deck[i % deck.length].pos).add(tmp2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(20 + k * 8));
        else if (from === 'relief') { reliefAt(i, pos); pos.add(tmp2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(k * 25)); }
        else if (from === 'chase') pos.copy(chaseAt).add(tmp2.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).multiplyScalar(80 + k * 40));
        else if (from === 'wreck' && cur.hulk) pos.copy(cur.hulk).add(tmp2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(80, 130)));
        else if (from === 'front') pos.copy(cen).addScaledVector(back, -O.frontDistance).add(tmp2.set(rand(-1, 1), rand(-0.4, 0.6), rand(-1, 1)).multiplyScalar(60 + k * 25));
        else if (from === 'behind') pos.copy(cen).addScaledVector(back, O.ambushDistance * rand(0.9, 1.2)).add(tmp2.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).multiplyScalar(140 + i * 80));
        else pos.copy(cen).add(tmp2.set(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).normalize().multiplyScalar(O.waveDistance * rand(0.9, 1.2)));
        if (clearSpot(pos, 60)) break;
      }
      if (!ctx.ships.includes(f)) ctx.ships.push(f);
      f.deployAt(pos, from === 'deck' ? tmp2.copy(pos).add(deck[i % deck.length].dir) : cen);
      assignRole(f);
    });
    const turned = from === 'boss' ? fs.filter((f) => f.team === playerTeam()).length : 0;   // (defectors in the boss's wave)
    if (msg) say(!turned ? msg : turned === fs.length ? 'THEIR WAVE JOINS YOU' : `WAVE: ${turned} OF ${fs.length} JOIN YOU`, turned ? '#7dff9a' : '#ff5a4a', 3.5);   // (short: the panel is narrow)
    if (turned && cur.turnLine) { friendSays(cur.turnLine); cur.turnLine = null; }
    const foes = fs.filter((f) => f.team !== playerTeam());
    if (joins) cur.toCome -= foes.length;
    if (foes.length && from !== 'home' && from !== 'deck') ctx.entities.emit('foesArrive', { foes });   // (a wingman calls them out: radio/chatter.js)
    if (fs.length && ctx.rhythm && ctx.rhythm.say) ctx.rhythm.say('', '#ff5a4a');
  }
  // You are on your way to the jump gate and nobody is left (departure.js): up to n fighters cut you off, ones you shot down before or who never got to join in:
  // they jump in `along` of the way to the gate, `aside` metres off it, and go for you.
  // (The same ships again: their models are there already, so nothing has to be built in mid-flight.)
  api.chase = ({ ships: n, along, aside }, gate) => {
    const pick = ctx.fighters.all.filter((f) => { const s = f.held ? f.held.slot : f.active && f.out && !f.jumped && !f.mount && !f.aceId && f.slot; return !!s && s.team !== playerTeam() && !s.role && !s.ace && shipCount(s.cls) === 1; }).sort((a, b) => !!a.held - !!b.held || Math.random() - 0.5).slice(0, n);   // (ones you met first)
    if (!pick.length) return;
    for (const f of pick) f.held = { slot: f.held ? f.held.slot : f.slot, group: 'chase', lives: 1, scale: 0 };
    const P = ctx.ship.position; tmp.copy(gate).sub(P).normalize(); chaseOff.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)); chaseOff.addScaledVector(tmp, -chaseOff.dot(tmp)).normalize().multiplyScalar(aside);
    chaseAt.copy(P).lerp(gate, along).add(chaseOff);
    releaseGroup('chase', 'chase', pick.length === 1 ? 'A HUNTER CUTS YOU OFF' : 'HUNTERS CUT YOU OFF', Infinity, pick);
    for (const f of pick) { f.noPay = f.noRecall = true; f.guard = null; f.focus = ctx.player; f.focusMul = CONFIG.ai.escort.orderFocusMul; }
  };
  // Fighters out of the Oratorio's bays (run/oratorio.js): up to n of the mission's own, ones you shot down a while ago or who never got to join in. spots = [{ pos, dir }]
  let deck = [];
  const downTime = new WeakMap(); ctx.entities.on('shipOut', ({ ship: s }) => downTime.set(s, ctx.elapsed));
  api.sendOut = (spots, n) => {
    const slotOf = (f) => (f.held ? f.held.slot : f.slot), ready = (f) => f.held || (f.active && f.out && !f.jumped && !f.mount && !f.aceId && f.slot && ctx.elapsed - (downTime.get(f) ?? -99) > CONFIG.run.oratorio.launch.rest);
    const pick = ctx.fighters.all.filter((f) => { const s = ready(f) && slotOf(f); return !!s && s.team !== playerTeam() && !s.role && !s.ace && shipCount(s.cls) === 1; }).sort((a, b) => !!b.held - !!a.held).slice(0, n);
    if (!pick.length) return 0;
    for (const f of pick) f.held = { slot: slotOf(f), group: 'deck', lives: 1, scale: 0 };
    deck = spots.slice().sort(() => Math.random() - 0.5);
    releaseGroup('deck', 'deck', '', Infinity, pick);
    for (const f of pick) f.noPay = f.noRecall = true;
    return pick.length;
  };
  // Help for the scan of the Oratorio (run/oratorio.js): up to n of the ships put aside for it (missions.js scanRelief) jump in at at(i, out).
  let reliefAt = null;
  api.relief = (at, n) => {
    const pick = ctx.fighters.all.filter((f) => f.held && f.held.group === 'relief').slice(0, n); if (!pick.length) return 0;
    reliefAt = at; releaseGroup('relief', 'relief', '', Infinity, pick);
    for (const f of pick) { f.noRecall = true; f.jumpIn(CONFIG.run.oratorio.jumpTime, CONFIG.run.oratorio.jumpFrom / 2); ctx.entities.emit('bossJump', { boss: false, position: f.position }); }
    return pick.length;
  };
  api.exit = () => (cur && cur.exit) || null;   // where the jump gate should open, if the mission has a place for it (the asteroid run)
  const chaseAt = new THREE.Vector3(), chaseOff = new THREE.Vector3();
  function updateWaves(dt, s) {
    for (const w of cur.waves) {
      if (w.fired) continue;
      const byTime = w.at !== undefined && cur.t >= w.at, byKill = w.afterKills !== undefined && cur.kills >= w.afterKills;
      if (byTime || byKill) sendWave(w);
    }
    if (s.win === 'time') {
      if (!s.quiet || cur.t >= s.quiet.seconds) cur.timeLeft -= dt;   // (the clock starts when they arrive)
      if (cur.guard && (cur.guard.out || (cur.guard.dead && !cur.guard.lives))) { say('CORVETTE LOST', '#ff5a4a', 3); return finish('lose'); }
      if (cur.timeLeft <= 0) { say('LINE HELD', '#5dff8a', 3); return finish('win'); }
      const alive = enemies().filter((e) => !e.dead).length;
      drawPanel('HOLD THE LINE', [clock(cur.timeLeft), cur.guard ? `CORVETTE ${Math.round(100 * cur.guard.defenses.hullFraction)}%` : ''], `${alive} hostile${alive === 1 ? '' : 's'} on scope`);
    } else {
      const left = enemies().length + pendingFoes().length;
      if (left === 0) return finish('win');
      const waiting = cur.waves.some((w) => !w.fired);
      drawPanel(s.title || 'AMBUSH', [`${left} hostile${left === 1 ? '' : 's'}`], waiting ? 'stay sharp: more may come' : '');
    }
  }
  // why: shown on the results screen for a fail; detail: a pay breakdown shown for a win
  function finish(outcome, why = '', detail = '') { if (cur.over) return; cur.over = true; if (ctx.match) { ctx.match.conclude(outcome, why); if (ctx.match.result) ctx.match.result.detail = detail; } }
  function timedWaves() { for (const w of cur.waves || []) if (!w.fired && w.at !== undefined && cur.t >= w.at) sendWave(w); }
  function customsArrive(dt) {
    customs.t += dt;
    const n = ctx.fighters.all.filter((f) => f.held && f.held.group === 'customs').length, room = CONFIG.run.maxShips - ctx.ships.filter((s) => !s.out).length;
    if ((customs.t < customs.at && !customs.kills) || (n && room <= 0)) return;
    releaseGroup('customs', customs.from, '', room);
    if (!customs.called) ctx.entities.emit('radio', { speaker: 'AUTHORITY PATROL', text: 'You are carrying contraband. Hand over the crate.', color: '#ff9a3a', voice: 'maestro' });
    customs.called = true; if (n <= room) customs = null;
  }
  // A wave arrives, but never more ships in the air than CONFIG.run.maxShips: the ones there is no room for yet follow as soon as others are shot down
  function sendWave(w) {
    const waiting = ctx.fighters.all.filter((f) => f.held && f.held.group === w.group).length, room = CONFIG.run.maxShips - ctx.ships.filter((s) => !s.out).length;
    if (waiting && room <= 0) return;
    releaseGroup(w.group, w.from || 'behind', w.sent ? '' : w.msg, room);
    w.sent = true; w.fired = waiting <= room;
  }

  // ---------------- ASTEROID RUN ----------------
  // Three beacons in a chain. The first lies BEYOND the hunters (head for where they are, and go a good way past them); the next two bend away from there.
  function startRun(s) {
    const start = ctx.ship.position.clone();
    const foes = enemies().map((e) => e.position.clone());
    const foeCen = foes.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, foes.length));
    const toFoes = foes.length ? foeCen.clone().sub(start) : tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone().multiplyScalar(s.distance);
    const foeDist = toFoes.length(), base = toFoes.clone().normalize();
    const leg1 = Math.max(s.distance, foeDist + s.pastFoes);
    const okLeg = (from, d, len) => { const e = from.clone().addScaledVector(d, len); return altOk(e) && altOk(from.clone().addScaledVector(d, len / 2)) && clearSpot(e, 200); };
    let dir = null;
    for (let k = 0; k < 40 && !dir; k++) {
      const d = k === 0 ? base.clone() : base.clone().add(new THREE.Vector3(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).multiplyScalar(0.05 * k)).normalize();   // small tilts if the straight line is no good
      if (okLeg(start, d, leg1) && altOk(start.clone().addScaledVector(d, foeDist))) dir = d;
    }
    dir = dir || base;
    const pts = [start, start.clone().addScaledVector(dir, leg1)], dirs = [dir];
    for (let b = 1; b < s.beacons; b++) {   // the later beacons: bend 40-70 degrees away, alternating sides
      const from = pts[pts.length - 1], prev = dirs[dirs.length - 1], side = b % 2 ? 1 : -1;
      let nd = null;
      for (let k = 0; k < 60 && !nd; k++) {
        const yaw = side * rand(40, 70) * DEG * (k > 30 ? -1 : 1), pitch = rand(-18, 18) * DEG;
        const d = prev.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).applyAxisAngle(new THREE.Vector3().crossVectors(prev, new THREE.Vector3(0, 1, 0)).normalize(), pitch).normalize();
        if (okLeg(from, d, s.legLater)) nd = d;
      }
      nd = nd || prev.clone();
      dirs.push(nd); pts.push(from.clone().addScaledVector(nd, s.legLater));
    }
    cur.start = start; cur.beacons = []; cur.nextB = 0;
    // The way out: the jump gate opens past the last beacon, more or less straight on (departure.js asks exit()), so the belt can run right up to it.
    // No room there? Then it opens ahead of you as in any other mission, and the belt ends at the beacon.
    const last = pts[pts.length - 1], out = ctx.departure && ctx.departure.size();
    let outDir = null;
    for (let k = 0; out && k < 40 && !outDir; k++) {
      const d = dirs[dirs.length - 1].clone().add(tmp.set(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).multiplyScalar(0.25 + 0.02 * k)).normalize();
      if (okLeg(last, d, out.distance)) outDir = d;
    }
    cur.exit = outDir && last.clone().addScaledVector(outDir, out.distance);
    // the belt: solid rocks scattered along every leg, never closer to each other than a ship can slip through
    const segs = [];
    const stops = cur.exit ? [...pts, cur.exit] : pts;
    for (let i = 0; i < stops.length - 1; i++) {
      const dv = stops[i + 1].clone().sub(stops[i]), len = dv.length(), dn = dv.clone().normalize();
      const a1 = new THREE.Vector3().crossVectors(dn, new THREE.Vector3(0, 1, 0)); if (a1.lengthSq() < 0.01) a1.set(1, 0, 0); a1.normalize();
      segs.push({ from: pts[i], dn, len, a1, a2: new THREE.Vector3().crossVectors(dn, a1).normalize() });
    }
    const legs = segs.slice(0, pts.length - 1), wayOut = segs[pts.length - 1], total = legs.reduce((a, x) => a + x.len, 0), rocks = [];
    const outRocks = wayOut ? Math.round(s.exitRocks * wayOut.len / 1000) : 0, all = s.rocks + outRocks;
    for (let tries = 0; tries < all * 40 && rocks.length < all; tries++) {
      let pick = Math.random() * total, sg = rocks.length < outRocks ? wayOut : legs[0];   // (the way out first: it has to have its cover)
      if (sg !== wayOut) for (const x of legs) { if (pick < x.len) { sg = x; break; } pick -= x.len; }
      const u = sg === wayOut ? rand(120, sg.len + s.exitPast) : rand(i0(sg, s.beltStart), sg.len - s.beltEnd), rr = Math.sqrt(Math.random()) * s.beltRadius, ang = rand(0, 6.283);
      const pos = sg.from.clone().addScaledVector(sg.dn, u).addScaledVector(sg.a1, Math.cos(ang) * rr).addScaledVector(sg.a2, Math.sin(ang) * rr);
      const scale = rand(s.rockMin, s.rockMax), radius = scale * CONFIG.asteroids.solidRadius;
      if (!clearSpot(pos, radius + 25) || !altOk(pos) || foes.some((f) => f.distanceTo(pos) < radius + 160) || pts.slice(1).some((q) => q.distanceTo(pos) < radius + s.goalRadius * 3)) continue;   // never on a hunter's start or a beacon
      if (cur.exit && cur.exit.distanceTo(pos) < radius + out.radius * 1.4 + 30) continue;   // (the gate itself stays free)
      if (rocks.some((r) => r.pos.distanceTo(pos) < r.radius + radius + s.gap)) continue;
      rocks.push({ leg: segs.indexOf(sg), pos, scale, radius, quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))) });
    }
    const ice = CONFIG.asteroids.style === 'ice';
    const geo = rockGeometry(ice);
    const mat = ice ? new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 70, specular: 0x8fb4d0, emissive: 0x15304a }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    const dummy = new THREE.Object3D(), col = new THREE.Color(), A = CONFIG.asteroids;
    segs.forEach((sg, leg) => {   // one mesh a leg, so that the legs behind you are not drawn
      const own = rocks.filter((r) => r.leg === leg); if (!own.length) return;
      const mesh = new THREE.InstancedMesh(geo, mat, own.length); mesh.userData.inkCull = true;
      own.forEach((r, i) => { dummy.position.copy(r.pos); dummy.quaternion.copy(r.quat); dummy.scale.setScalar(r.scale); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, col.setHSL(A.color[0], A.color[1], A.color[2] + Math.random() * A.color[3])); });
      mesh.computeBoundingSphere(); group.add(mesh);
    });
    ownSolids = createSphereField(rocks, 1e8, CONFIG.asteroids.damageScale);
    ctx.solids.providers.push(ownSolids);
    cur.rockCount = rocks.length;
    for (let i = 1; i < pts.length; i++) {
      const bc = makeRing(s.goalRadius, 0x5dff8a, 4);
      bc.group.position.copy(pts[i]); bc.group.lookAt(pts[i - 1]); bc.pos = pts[i];
      group.add(bc.group); cur.beacons.push(bc);
    }
    cur.goal = pts[pts.length - 1];
    cur.marker = makeMarker('#5dff8a'); group.add(cur.marker);
    say(`REACH ${s.beacons} BEACONS`, '#5dff8a', 4);
  }
  const i0 = (sg, v) => (sg.from === ctx.objective.state.start ? v : 120);   // (the first leg starts clear of you; later legs just past the beacon)
  function updateRun(dt, s) {
    const B = cur.beacons, p = ctx.ship.position;
    const nb = B[cur.nextB], d = p.distanceTo(nb.pos), pulse = pulseOf();
    B.forEach((bc, i) => { bc.setColor(i === cur.nextB ? 0x5dff8a : 0x35e0ff); bc.pulse(i === cur.nextB ? pulse : 0.2, i === cur.nextB ? 1 : 0.4); bc.mat.opacity = i < cur.nextB ? 0.15 : 1; });
    cur.marker.position.copy(nb.pos); markerScale(cur.marker);
    if (d < s.goalRadius * 1.6) {
      cur.nextB++;
      if (cur.nextB >= B.length) { say('ALL BEACONS!', '#5dff8a', 3); return finish('win'); }
      say(`BEACON ${cur.nextB}/${B.length}`, '#5dff8a', 2);
      for (const w of s.waves || []) if (w.beacon === cur.nextB) releaseGroup(w.group, 'beacon', w.msg);
      return;
    }
    const n = enemies().length;
    drawPanel('ASTEROID RUN', [`BEACON ${cur.nextB + 1}/${B.length}`, `${(d / 1000).toFixed(2)} km`], `${n} hunter${n === 1 ? '' : 's'} chasing  |  ${aimHint(nb.pos)}`);
  }

  // ---------------- rings & markers (shared) ----------------
  function makeRing(radius, color, thick = 1.6) {
    const gr = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, transparent: true });
    const torus = new THREE.Mesh(new THREE.TorusGeometry(radius, thick, 10, 56), mat);
    const discMat = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), discMat);
    gr.add(torus, disc);
    const base = new THREE.Color(color), white = new THREE.Color(0xffffff), c = new THREE.Color();
    return {
      group: gr, radius, mat, discMat,
      // pulse 0..1 (1 on the beat): brighter and a touch fatter
      pulse(p, strength) { c.copy(base).lerp(white, p * 0.7 * strength); mat.color.copy(c); discMat.opacity = (0.07 + 0.16 * p) * strength; torus.scale.setScalar(1 + 0.025 * p * strength); },
      setColor(hex) { base.set(hex); },
    };
  }
  // All the rings still waiting their turn in a ring trial, drawn as 2 draw calls (tori + discs) instead of 2 per ring.
  // Same look as makeRing(): every ring keeps its own radius but the same tube thickness (the shader builds the torus from
  // its centre line + tube offset). The next ring and the ones fading out after a pass use their own makeRing() meshes.
  function makeRingSet(rings, thick = 1.6) {
    const N = rings.length;
    const tg = new THREE.TorusGeometry(1, 0.25, 10, 56), tp = tg.attributes.position, centre = new Float32Array(tp.count * 3), tube = new Float32Array(tp.count * 3);
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i), a = Math.atan2(y, x), cx = Math.cos(a), cy = Math.sin(a);
      centre[i * 3] = cx; centre[i * 3 + 1] = cy; tube[i * 3] = (x - cx) * 4; tube[i * 3 + 1] = (y - cy) * 4; tube[i * 3 + 2] = z * 4;   // (unit tube offsets)
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(tg.index); geo.setAttribute('position', new THREE.BufferAttribute(centre, 3)); geo.setAttribute('ringTube', new THREE.BufferAttribute(tube, 3));
    const radiusA = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); geo.setAttribute('ringRadius', radiusA);
    const tmat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, transparent: true, opacity: 0.55 });
    tmat.onBeforeCompile = (sh) => {
      sh.uniforms.uThick = { value: thick };
      sh.vertexShader = 'uniform float uThick;\nattribute vec3 ringTube;\nattribute float ringRadius;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position * ringRadius + ringTube * uThick;');
    };
    tmat.customProgramCacheKey = () => 'ring-set';
    const tori = new THREE.InstancedMesh(geo, tmat, N);
    const dmat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const discs = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 40), dmat, N);
    tori.frustumCulled = discs.frustumCulled = false;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), white = new THREE.Color(0xffffff), c = new THREE.Color(), up = new THREE.Vector3();
    // instance k = ring N-1-k, so the rings still to come are always instances 0 .. count-1
    for (let k = 0; k < N; k++) { radiusA.setX(k, rings[N - 1 - k].radius); tori.setColorAt(k, c.set(0x35e0ff)); discs.setColorAt(k, c.set(0x35e0ff)); }   // (a disc keeps the ring's first colour, as in makeRing)
    const grp = new THREE.Group(); grp.add(tori, discs);
    return {
      group: grp,
      // next: index of the next ring (drawn on its own); p: beat pulse 0..1; colorOf(ring) -> hex
      update(next, p, colorOf) {
        const n = Math.max(0, N - 1 - next), strength = 0.5, pp = p * 0.4;
        tori.count = discs.count = n;
        const grow = 1 + 0.025 * pp * strength;
        for (let k = 0; k < n; k++) {
          const r = rings[N - 1 - k];
          q.copy(r.group.quaternion);
          m4.compose(r.pos, q, sc.setScalar(grow)); tori.setMatrixAt(k, m4);
          m4.compose(r.pos, q, sc.setScalar(r.radius)); discs.setMatrixAt(k, m4);
          tori.setColorAt(k, c.set(colorOf(r)).lerp(white, pp * 0.7 * strength));
        }
        tori.instanceMatrix.needsUpdate = discs.instanceMatrix.needsUpdate = true;
        if (tori.instanceColor) tori.instanceColor.needsUpdate = true;
        dmat.opacity = (0.07 + 0.16 * pp) * strength;
      },
    };
  }
  const markerTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.moveTo(32, 6); x.lineTo(58, 32); x.lineTo(32, 58); x.lineTo(6, 32); x.closePath(); x.stroke(); return new THREE.CanvasTexture(c); })();
  function makeMarker(color) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, color, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true }));
    sp.renderOrder = 997; return sp;
  }
  function markerScale(sp) { const d = sp.position.distanceTo(ctx.ship.position); sp.visible = d > 60; sp.scale.setScalar(d * Math.tan(2.2 * DEG)); }
  // "turn left / up" style hint for something off to the side
  function aimHint(p) {
    tmp3.copy(p).sub(ctx.ship.position); tmpQ.copy(ctx.ship.quaternion).invert(); tmp3.applyQuaternion(tmpQ);
    const yaw = Math.atan2(tmp3.x, -tmp3.z) / DEG, pitch = Math.atan2(tmp3.y, Math.hypot(tmp3.x, tmp3.z)) / DEG;
    if (Math.abs(yaw) < 12 && Math.abs(pitch) < 12) return 'dead ahead';
    return `${Math.abs(yaw) >= 12 ? (yaw > 0 ? 'right' : 'left') : ''} ${Math.abs(pitch) >= 12 ? (pitch > 0 ? 'up' : 'down') : ''}`.trim();
  }

  // ---------------- RING TIME TRIAL ----------------
  // Finding room for every ring takes a while: a step per ring. While a mission loads (loading.js) that is spread out, otherwise it is done at once.
  let later = null;
  function startRings(s) { later = ringSteps(s); if (!(ctx.loading && ctx.loading.busy)) drain(finishBegin()); }
  function* finishBegin() { const job = later; later = null; if (job) yield* job; }
  function* ringSteps(s) {
    const count = (s.countBySector || [])[s.sectorIdx] || s.count;
    const P = ctx.ship.position;
    let pos = P.clone(), dir = tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone();
    const rings = [];
    let pathLen = 0;
    // a dip into the planet's atmosphere: a few rings inside the ATMOSPHERIC ENTRY zone, one of them just inside the burn (planet maps only)
    const PL = ctx.planet && CONFIG.planet.kind === 'planet' ? CONFIG.planet : null;
    const dips = PL && s.dipAlts || [], dipFrom = Math.floor(count * 0.55);
    const upV = new THREE.Vector3();
    // The way down is spread over the rings before the dip: none of them may be too high to reach it in legs of at most legMax.
    const floorAlt = PL ? PL.entryAlt + 120 : 0, ceiling = (i) => (dips.length && i < dipFrom ? floorAlt + 60 + (dipFrom - 1 - i) * s.legMax * 0.4 : Infinity);
    const ringAltOk = (q, i) => { if (!ctx.planet) return true; const alt = ctx.planet.altitude(q); return alt >= (PL ? floorAlt : safeAlt()) && alt <= ceiling(i); };
    for (let i = 0; i < count; i++) {
      const over = dips[i - dipFrom], dip = over !== undefined, dipAlt = dip ? PL.damageAlt + over : 0;
      const radius = s.radiusStart + (s.radiusEnd - s.radiusStart) * (count > 1 ? i / (count - 1) : 0);
      let best = null, bestScore = -1;
      for (let k = 0; k < 60; k++) {
        const leg = rand(s.legMin, s.legMax), spread = (k < 24 ? 55 : 120) * DEG;
        tmp2.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).normalize();
        const d = dir.clone().multiplyScalar(2.2).add(tmp2.multiplyScalar(spread / 1.2)).normalize();
        const cand = pos.clone();
        if (dip) {   // drop to the dip height, and go along only as far as the leg still allows
          const drop = ctx.planet.altitude(pos) - dipAlt; ctx.planet.up(pos, upV);
          tmp3.copy(d).addScaledVector(upV, -d.dot(upV)).normalize();
          cand.addScaledVector(tmp3, Math.sqrt(Math.max(0, leg * leg - drop * drop))); cand.addScaledVector(upV, -drop);
          if (cand.distanceTo(pos) > s.legMax || cand.distanceTo(pos) < s.legMin) continue;
          d.copy(cand).sub(pos).normalize();
        } else cand.addScaledVector(d, leg);
        if (dip ? (ctx.solids.blocked(cand, radius + 30) || ctx.planet.altitude(cand) < dipAlt - 5) : (!ringAltOk(cand, i) || ctx.solids.blocked(cand, radius + 30))) continue;
        if (ctx.planet && ctx.planet.altitude(pos.clone().lerp(cand, 0.5)) < (dips.length ? PL.damageAlt + Math.min(...dips) : -Infinity)) continue;   // the way there goes no deeper than the deepest ring
        if (ctx.solids.segmentHit(pos, cand, null) >= 0) continue;
        if (rings.some((r) => r.pos.distanceTo(cand) < s.minGap)) continue;
        // tight gaps: spots with rock, hull or station close by score best
        const near = ctx.solids.blocked(cand, radius + 110) ? 1 : 0, nearer = ctx.solids.blocked(cand, radius + 50) ? 1 : 0;
        const score = (near * 0.6 + nearer * 1) * (s.nearBias || 1) + Math.random() * 0.8;   // tight gaps: spots with rock, hull or station close by win
        if (score > bestScore) { bestScore = score; best = { cand, d }; }
      }
      // Boxed in (usually heading down at a planet): look in every direction, then straight up. Never a ring below the safe height.
      for (let k = 0; !best && k < 160; k++) {
        const d = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), cand = pos.clone().addScaledVector(d, rand(s.legMin, s.legMax));
        if (ringAltOk(cand, i) && !ctx.solids.blocked(cand, radius + 30) && ctx.solids.segmentHit(pos, cand, null) < 0) best = { cand, d };
      }
      if (!best) { const d = ctx.planet ? ctx.planet.up(pos, new THREE.Vector3()).clone() : dir.clone(); best = { cand: pos.clone().addScaledVector(d, s.legMax), d }; }
      const ring = makeRing(radius, 0x35e0ff);
      ring.pos = best.cand; ring.index = i; ring.state = 'wait'; ring.fade = 0; ring.dip = dip; ring.burn = dip && over < 0;
      ring.normal = best.cand.clone().sub(pos).normalize();
      ring.group.position.copy(ring.pos); ring.group.lookAt(ring.pos.clone().add(ring.normal));
      pathLen += pos.distanceTo(best.cand); ring.at = pathLen;   // (how far along the course it is: the pace shown on the panel)
      group.add(ring.group);
      rings.push(ring);
      dir = best.d.clone(); pos = best.cand;
      yield;
    }
    cur.rings = rings; cur.next = 0; cur.passed = 0; cur.prev = P.clone();
    for (const r of rings) r.group.updateMatrixWorld(true);
    cur.ringSet = makeRingSet(rings); group.add(cur.ringSet.group);
    // How fast your ship gets round compared with a plain Sawtooth: its top speed (class and upgrades), and the afterburner lit for as long as its charge allows.
    // Without Rhythm the ship is over twice as fast, but it has no beat boosts and corners wider: about half as fast again.
    const F = CONFIG.flight, plain = CONFIG.rhythm.overrides, lit = F.boostSeconds / (F.boostSeconds + F.boostRefillSeconds), round = (top, boost) => top * (1 + (boost - 1) * lit);
    const shipPace = ctx.rhythm && ctx.rhythm.enabled ? round(F.maxSpeed, F.boostMultiplier) / round(plain['flight.maxSpeed'], plain['flight.boostMultiplier']) : 1.5;
    cur.pathLen = pathLen; cur.par = pathLen / (s.goldSpeed[Math.min(s.sectorIdx || 0, s.goldSpeed.length - 1)] * shipPace); cur.silver = cur.par * s.silverMul; cur.limit = cur.par * s.limitMul; cur.pace = '';
    for (const m of ['gold', 'silver', 'bronze']) cur[m + 'Pay'] = Math.round(s[m] * count / s.count);
    cur.boostWindow = 0; cur.boostUsed = true; cur.boosts = 0;
    cur.marker = makeMarker('#ff5cf0'); group.add(cur.marker);
    say('FLY THE RINGS', '#35e0ff', 4);
  }
  ctx.entities.on('fire', (e) => {
    if (!cur || cur.script.type !== 'rings' || !e.heavy || cur.boostWindow <= 0 || cur.boostUsed) return;
    cur.boostUsed = true; cur.boosts++;
    if (ctx.rhythm && e.grade) ctx.rhythm.noteHit(null);   // (counts for the combo, as a hit on an enemy does)
    const fl = ctx.flight.state, S = cur.script;
    tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion);
    fl.impulse.addScaledVector(tmp, e.perfect ? S.boostPerfect : S.boost);
    say(e.perfect ? 'PERFECT BOOST!' : 'BOOST!', '#ff5cf0', 1.6);
  });
  const MEDAL_COL = { GOLD: '#ffd34a', SILVER: '#dfe9f2', BRONZE: '#e09a5a' };
  const medalNow = () => (cur.t <= cur.par ? 'GOLD' : cur.t <= cur.silver ? 'SILVER' : 'BRONZE');
  const tenths = (sec) => `${Math.floor(sec / 60)}:${(Math.floor(sec % 60 * 10) / 10).toFixed(1).padStart(4, '0')}`;
  function updateRings(dt, s) {
    const R = cur.rings, pos = ctx.ship.position;
    cur.boostWindow -= dt;
    const pulse = pulseOf();
    for (const r of R) {
      if (r.state === 'done') { r.fade -= dt; r.mat.opacity = Math.max(0, r.fade / 2); r.discMat.opacity = 0; r.group.visible = r.fade > 0; continue; }
      const isNext = r.index === cur.next;
      r.group.visible = isNext;   // the rings after it are drawn together by the ring set
      if (!isNext) continue;
      r.setColor(0xff5cf0);
      r.pulse(pulse, 1);
      r.mat.opacity = 1;
    }
    cur.ringSet.update(cur.next, pulse, (r) => (r.burn ? 0xff4a3a : r.dip ? 0xff9a3a : 0x35e0ff));
    const nx = R[cur.next];
    if (nx) {
      cur.marker.position.copy(nx.pos); markerScale(cur.marker);
      // did we cross its plane inside the ring this frame?
      const sp = tmp.copy(cur.prev).sub(nx.pos).dot(nx.normal), sc = tmp2.copy(pos).sub(nx.pos).dot(nx.normal);
      if ((sp < 0) !== (sc < 0)) {
        const u = sp / (sp - sc);
        tmp3.copy(cur.prev).lerp(pos, u).sub(nx.pos);
        if (tmp3.length() <= nx.radius + 6) {
          nx.state = 'done'; nx.fade = 2; cur.next++; cur.passed++;
          cur.boostWindow = s.boostWindow; cur.boostUsed = false;
          award(s.perRing, 'ring');
          const to = R[cur.next];   // (what comes next)
          const behind = cur.t - cur.par * nx.at / cur.pathLen; cur.pace = `${behind > 0 ? '+' : '-'}${Math.abs(behind).toFixed(1)}s`;   // against an even flight to gold
          say(to && to.burn ? 'IT BURNS DOWN THERE: BE QUICK' : to && to.dip && !nx.dip ? 'ATMOSPHERE DIP' : `RING ${cur.passed}/${R.length}   gold ${cur.pace}`, to && to.burn ? '#ff5a4a' : nx.dip ? '#ff9a3a' : behind <= 0 ? MEDAL_COL.GOLD : '#35e0ff', 1.2);
        } else if (tmp3.length() <= nx.radius * 3) say('MISSED: come round', '#ff9a3a', 1.5);
      }
    }
    cur.prev.copy(pos);
    const left = cur.limit - cur.t;
    if (cur.next >= R.length) {
      const medal = cur.medal = medalNow(), pay = cur[medal.toLowerCase() + 'Pay'];
      award(pay, medal);
      say(`${medal}  ${tenths(cur.t)}  +${pay}`, MEDAL_COL[medal], 4);
      return finish('win', '', `${medal} MEDAL  +${pay}   your time ${tenths(cur.t)}   (gold ${tenths(cur.par)}, silver ${tenths(cur.silver)})`);
    }
    if (left <= 0) { say('TIME UP', '#ff9a3a', 3); return s.failLate ? finish('fail', `Out of time: ${cur.passed} of ${R.length} rings`) : finish('win'); }
    const now = medalNow(), medalLeft = now === 'BRONZE' ? 'BRONZE' : `${now} for ${clock((now === 'GOLD' ? cur.par : cur.silver) - cur.t)}`;   // the best medal still open, and for how long
    drawPanel('RING TRIAL', [`${cur.passed}/${R.length}  ${clock(left)}`, medalLeft], `${Math.round(nx.pos.distanceTo(pos))} m: ${aimHint(nx.pos)}` + (cur.boostWindow > 0 && !cur.boostUsed ? '  FIRE ON THE BEAT!' : cur.pace ? `   gold ${cur.pace}` : ''));
  }

  // ---------------- TIMED MINING ----------------
  // The ore rocks still standing are solid, like any asteroid. A new field each time one is added or cracked, because the AI's
  // avoid worker only notices a changed list of solids (avoidService.js syncWorld).
  function solidOre(ore) {
    dropSolids();
    const list = ore.filter((o) => !o.dead).map((o) => ({ pos: o.position, radius: o.solidRadius }));
    if (!list.length) return;
    ownSolids = createSphereField(list, 1e8, CONFIG.asteroids.damageScale);
    ctx.solids.providers.push(ownSolids);
  }
  // one gold rock you can lock on to and shoot (s = { hpPerMetre, valuePerMetre }). Its hit sphere is a touch bigger than its
  // solid one, so a bolt always reaches the ore before it splats on the rock.
  function makeOre(p, r, s) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffc860, emissive: 0x5a3a08 });
    const mesh = new THREE.Mesh(rockGeometry(CONFIG.asteroids.style === 'ice'), mat); mesh.position.copy(p); mesh.scale.setScalar(r / CONFIG.asteroids.solidRadius);
    mesh.quaternion.setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, color: 0xffd34a, depthTest: true, depthWrite: false, toneMapped: false, fog: false, transparent: true, blending: THREE.AdditiveBlending }));
    glow.position.copy(p); glow.scale.setScalar(r * 3.2);
    group.add(mesh, glow);
    const rock = {
      ore: true, name: 'ORE', position: mesh.position, radius: r * 1.05, solidRadius: r, dead: false, maxHealth: Math.round(r * s.hpPerMetre), health: Math.round(r * s.hpPerMetre),
      velocity: new THREE.Vector3(), mesh, glow, value: Math.round(r * s.valuePerMetre), lastPerfect: false, spin: new THREE.Vector3(rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3)),
      setSelected() {},
      hit(dmg) { if (rock.dead) return; rock.health -= dmg; mat.emissive.setScalar(0.7); setTimeout(() => mat.emissive.set(0x5a3a08), 90); if (rock.health <= 0) crack(rock); },
    };
    ctx.targets.push(rock);
    return rock;
  }
  function startMine(s) {
    const c0 = ctx.ship.position.clone().addScaledVector(tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion), s.centreAhead);
    const ore = [];
    for (let tries = 0; tries < s.count * 40 && ore.length < s.count; tries++) {
      const p = c0.clone().add(tmp2.set(rand(-1, 1), rand(-0.7, 0.7), rand(-1, 1)).normalize().multiplyScalar(rand(s.minDist, s.maxDist)));
      const r = rand(s.rockMin, s.rockMax);
      if (!clearSpot(p, r + 30) || ore.some((o) => o.position.distanceTo(p) < o.radius + r + 60)) continue;
      ore.push(makeOre(p, r, s));
    }
    cur.ore = ore; solidOre(ore); cur.mined = 0; cur.gain = 0; cur.timeLeft = s.time; cur.total = ore.length;
    say('MINE THE ORE', '#ffd34a', 4);
  }
  ctx.entities.on('hit', (e) => { if (e.target && e.target.ore) e.target.lastPerfect = !!e.perfect; });
  function crack(rock) {
    rock.dead = true; rock.mesh.visible = false; rock.glow.visible = false; solidOre(cur.ore);
    ctx.explosions.spawn(rock.position, 0.9 + rock.radius / 40);
    const v = Math.round(rock.value * (rock.lastPerfect ? cur.script.perfectMult : 1));
    cur.mined++; cur.gain += v; award(v, 'ore');
    if (v) say(`+${v}${rock.lastPerfect ? ' PERFECT' : ''}`, '#ffd34a', 1.2);
    const i = ctx.targets.indexOf(rock); if (i >= 0) ctx.targets.splice(i, 1);
  }
  function updateMine(dt, s) {
    cur.timeLeft -= dt;
    const p = pulseOf();
    for (const o of cur.ore) {
      if (o.dead) continue;
      o.mesh.rotation.x += o.spin.x * dt; o.mesh.rotation.y += o.spin.y * dt;
      o.glow.material.opacity = 0.35 + 0.5 * p;
    }
    const left = cur.ore.filter((o) => !o.dead);
    if (!left.length) { award(s.clearBonus, 'clear'); say('FIELD CLEARED', '#5dff8a', 3); return finish('win'); }
    if (cur.timeLeft <= 0) { say('TIME UP', '#ff9a3a', 3); return finish('win'); }
    let near = null, nd = 1e9;
    for (const o of left) { const d = o.position.distanceTo(ctx.ship.position); if (d < nd) { nd = d; near = o; } }
    drawPanel('MINING', [clock(cur.timeLeft), `${cur.mined}/${cur.total}   \u00a2${cur.gain}`], near ? `nearest ${Math.round(nd)} m: ${aimHint(near.position)}` : '');
  }

  // =====================================================================================================================
  // ---------------- PHASE 4: CARGO MISSIONS ----------------
  // =====================================================================================================================
  const UPV = new THREE.Vector3(0, 1, 0);
  const alive = (f) => f && !f.dead && !f.out;
  const paintName = (f) => ((CONFIG.paints || {})[f.paint] || {}).name || 'FREIGHTER';
  const hpOf = (f) => Math.round(100 * (f.defenses.hull + f.defenses.shield) / Math.max(1, f.defenses.maxHull + f.defenses.maxShield));
  const wrecks = () => ((ctx.hulks && ctx.hulks.hulks) || []).filter((h) => h !== ctx.station);
  // A straight lane for freighters: `len` metres from one of `starts`, as near as possible to the heading dir0 turned `deg` about the
  // vertical, with nothing solid within `clear` metres of it and out of the planet's air. offsets = where each freighter flies
  // beside the lane, as (heading) -> [Vector3...]. Tries wider and wider headings, then a narrower lane; if nothing is fully clear it
  // takes the lane that is clear the furthest. Returns { start, dir }.
  function findLane(starts, dir0, len, deg, gateRadius, offsets = null) {
    const L = CONFIG.freighter.lane;
    let fallback = null, far = -1;
    for (const clear of L.clear) for (let k = 0; k < L.tries; k++) {
      const start = starts[k % starts.length], open = k / L.tries;
      const turn = k < starts.length ? deg : (Math.random() < 0.5 ? -1 : 1) * rand(0, Math.abs(deg) + open * L.maxTurnDeg);
      const dir = dir0.clone().setY(dir0.y * (1 - open)).applyAxisAngle(UPV, turn * DEG).add(tmp.set(0, rand(-1, 1) * L.maxPitch * open, 0)).normalize();
      const ok = laneClear(start, dir, len, clear, gateRadius, offsets ? offsets(dir) : [new THREE.Vector3()]);
      if (ok >= 1) return { start, dir };
      if (ok > far) { far = ok; fallback = { start, dir }; }
    }
    return fallback;
  }
  // how much of a lane is clear, 0..1 (1 = all of it, for every freighter on it)
  function laneClear(start, dir, len, clear, gateRadius, offs) {
    const p = new THREE.Vector3(), n = Math.ceil(len / (clear * 0.8));
    for (let i = 0; i <= n; i++) for (const o of offs) {
      p.copy(start).addScaledVector(dir, len * i / n).add(o);
      if (!clearSpot(p, i === n ? Math.max(clear, gateRadius + 15) : clear)) return i / (n + 1);
    }
    return 1;
  }
  // the jump gate at the end of a route: a big ring that pulses on the beat
  function makeGate(pos, from, radius) {
    const gt = makeRing(radius, 0xb98cff, 3.5);
    gt.group.position.copy(pos); gt.group.lookAt(from); gt.pos = pos;
    group.add(gt.group);
    return gt;
  }
  function jumpOut(f) { if (f.jumping > 0 || f.jumped) return; f.jumping = CONFIG.freighter.jumpTime; ctx.explosions.spawn(f.position.clone().addScaledVector(tmp.set(0, 0, -1).applyQuaternion(f.quaternion), 40), 2.2); }
  function launchOnRoute(f, route) { f.deployAt(route[0], route[1]); f.route = route; f.noRecall = true; f.arrived = false; f.jumped = false; f.guard = null; f.focus = null; }

  // ---------------- CARGO ESCORT ----------------
  function startEscort(s) {
    const w = cur.ward = (roles && roles.wards.ally) || ctx.fighters.all.find((f) => f.active && f.kind === 'ally' && f.cls === 'freighter');
    cur.waves = s.waves.map((x) => ({ ...x, fired: false }));
    if (!w) return;
    const P = ctx.ship.position, fwd = tmp2.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone();
    const side = new THREE.Vector3().crossVectors(fwd, UPV).normalize();
    const start = P.clone().addScaledVector(fwd, s.startAhead).addScaledVector(side, 90);
    const foes = enemies(), foeC = foes.length ? foes.reduce((a, f) => a.add(f.position), new THREE.Vector3()).multiplyScalar(1 / foes.length) : P.clone().addScaledVector(fwd, 2000);
    const dir0 = foeC.sub(start).normalize();
    w.deployAt(start, start.clone().add(dir0));
    const len = w.speed * s.routeTime;                 // (the freighter's own cruise speed: the route takes about routeTime seconds)
    const starts = [start, P.clone().addScaledVector(fwd, s.startAhead).addScaledVector(side, -90), start.clone().addScaledVector(UPV, 80), start.clone().addScaledVector(UPV, -80)];
    const lane = findLane(starts, dir0, len, (Math.random() < 0.5 ? -1 : 1) * s.turnDeg, s.gateRadius);
    const gate = lane.start.clone().addScaledVector(lane.dir, len);
    launchOnRoute(w, [lane.start.clone(), gate]);
    cur.gate = makeGate(gate, lane.start, s.gateRadius);
    cur.marker = makeMarker('#b98cff'); group.add(cur.marker);
    cur.routeLen = len;
    say(`ESCORT THE ${paintName(w)}`, '#7dd8ff', 4);
  }
  // your part in the defence: your share of ALL the damage done to raiders (shot down or not), so no need for last hits
  function raiderShare() {
    let you = 0, all = 0;
    for (const f of ctx.fighters.all) if (f.active && f.team !== playerTeam() && f.dmgBy) for (const [src, v] of f.dmgBy) { if (!src) continue; all += v; if (src === ctx.player) you += v; }
    return all > 0 ? you / all : 0;
  }
  function updateEscort(dt, s) {
    const w = cur.ward;
    if (!w) return finish('fail', 'No freighter');
    timedWaves();
    for (const f of ctx.fighters.all) if (f.active && !f.noRecall) f.noRecall = true;   // the fight is round the freighter: nobody is brought back to you if you fly off
    cur.gate.pulse(pulseOf(), 1);
    cur.marker.position.copy(cur.gate.pos); markerScale(cur.marker);
    if (w.jumped) return finish('win', '', cur.report || '');
    if (!alive(w) && !w.jumping) { say('FREIGHTER LOST', '#ff5a4a', 4); return finish('fail', 'Freighter lost'); }
    if (w.arrived && !w.jumping) {
      jumpOut(w);
      // the cargo pay: by the freighter's hull, and by how much of the defending was yours (your share of the damage on raiders shot down)
      // performance pay: cargoPay x the freighter's hull x your part (basePay even if you did nothing, all of it if you did all the shooting)
      const part = raiderShare(), hull = w.defenses.hullFraction;
      const pay = Math.round(s.cargoPay * hull * (s.basePay + (1 - s.basePay) * part));
      award(pay, 'cargo');
      cur.report = `Cargo pay ${pay}: freighter hull ${Math.round(hull * 100)}%, you did ${Math.round(part * 100)}% of the damage on raiders`;
      say(`JUMPED OUT  +${pay}`, '#5dff8a', 4);
    }
    const n = enemies().filter((e) => !e.dead).length, d = w.position.distanceTo(cur.gate.pos);
    drawPanel(s.title || 'CARGO ESCORT', [`${paintName(w)} ${hpOf(w)}%`, `GATE ${(d / 1000).toFixed(1)} km`], `${n} raider${n === 1 ? '' : 's'}  |  ${aimHint(w.position)}`);
  }

  // ---------------- CONVOY RAID ----------------
  function startRaid(s) {
    const frs = cur.frs = ctx.fighters.all.filter((f) => f.active && f.team !== playerTeam() && f.cls === 'freighter');
    const esc = ctx.fighters.all.filter((f) => f.active && !f.held && f.team !== playerTeam() && f.cls !== 'freighter');
    cur.waves = s.waves.map((x) => ({ ...x, fired: false }));
    cur.destroyed = 0; cur.escaped = 0; cur.gain = 0; cur.focusClock = 0;
    if (!frs.length) return;
    const P = ctx.ship.position, fwd = tmp2.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone();
    const side = new THREE.Vector3().crossVectors(fwd, UPV).normalize(), sign = Math.random() < 0.5 ? -1 : 1;
    // the convoy crosses your front: it starts ahead and off to one side, and runs across (and a little away from you) to its gate
    const starts = [];
    for (let k = 0; k < 40 && starts.length < 6; k++) { const c = P.clone().addScaledVector(fwd, s.ahead * rand(0.9, 1.15)).addScaledVector(side, sign * s.side * rand(0.85, 1.1)).add(tmp.set(0, rand(-80, 80), 0)); if (clearSpot(c, 150)) starts.push(c); }
    if (!starts.length) starts.push(P.clone().addScaledVector(fwd, s.ahead).addScaledVector(side, sign * s.side));
    const dir0 = side.clone().multiplyScalar(-sign).addScaledVector(fwd, 0.35).normalize();
    frs[0].deployAt(starts[0], starts[0].clone().add(dir0));
    const len = frs[0].speed * s.routeTime;
    // where freighter i flies: line astern, the later ones a little to one side and up or down
    const beside = (dir, i) => new THREE.Vector3().crossVectors(dir, UPV).normalize().multiplyScalar(i > 0 ? (i % 2 ? 60 : -60) : 0).add(tmp.set(0, (i - 1) * 25, 0));
    const lane = findLane(starts, dir0, len, 12, s.gateRadius, (dir) => frs.map((f, i) => beside(dir, i))), dir = lane.dir;
    const gate = lane.start.clone().addScaledVector(dir, len);
    // value order: the richest freighter rides in the middle of the line, guarded best
    const byValue = [...frs].sort((a, b) => cargoValue(b) - cargoValue(a));
    const order = [byValue[1], byValue[0], byValue[2]].filter(Boolean).concat(byValue.slice(3));
    order.forEach((f, i) => {
      // every one flies straight to its own spot in the gate, so they arrive one after another
      const off = beside(dir, i);
      launchOnRoute(f, [lane.start.clone().add(off).addScaledVector(dir, -i * s.spacing), gate.clone().add(off)]);
    });
    esc.forEach((e, i) => {   // escorts: the first two with the richest freighter, the rest share the line
      const g = byValue[i < 2 ? 0 : i % byValue.length];
      e.guard = g; e.noRecall = true;
      e.deployAt(g.position.clone().add(tmp.set(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize().multiplyScalar(160)), g.position.clone().addScaledVector(dir, 300));
    });
    cur.ward = byValue[0];
    cur.gate = makeGate(gate, lane.start, s.gateRadius);
    cur.markers = frs.map(() => { const m = makeMarker('#ffcf4a'); group.add(m); return m; });
    say('HIT THE CONVOY', '#ffcf4a', 4);
  }
  const cargoValue = (f) => (CONFIG.run.cargo || {})[f.cargo] || 100;
  ctx.entities.on('enemyDestroyed', (e) => {
    if (!cur || cur.over || !cur.frs || !cur.frs.includes(e.enemy)) return;
    // performance pay: the cargo's value x your part (basePay even if your wingman did it all, the full value if it was all you)
    const part = e.enemy.damageShare(ctx.player), full = cargoValue(e.enemy);
    const v = Math.round(full * (cur.script.basePay + (1 - cur.script.basePay) * part));
    cur.destroyed++; cur.gain += v; cur.full = (cur.full || 0) + full; award(v, 'cargo');
    say(`${e.enemy.cargo || 'CARGO'} DOWN  +${v} (${Math.round(part * 100)}% yours)`, '#ffcf4a', 3);
  });
  function updateRaid(dt, s) {
    const frs = cur.frs || [];
    if (!frs.length) return finish('fail', 'No convoy');
    cur.gate.pulse(pulseOf(), 1);
    // newly arrived escorts: guard the richest freighter still flying
    const live = frs.filter((f) => alive(f) && !f.jumping);
    if (cur.waves.some((w) => w.sent)) for (const f of ctx.fighters.all) if (f.active && !f.held && alive(f) && f.team !== playerTeam() && f.cls !== 'freighter' && !alive(f.guard) && live.length) { f.guard = [...live].sort((a, b) => cargoValue(b) - cargoValue(a))[0]; f.noRecall = true; }
    timedWaves();
    // your wingman covers you: it goes for the escort on your tail, else the escort nearest you (the freighters are your job)
    cur.focusClock -= dt;
    if (cur.focusClock <= 0) {
      cur.focusClock = 1.5;
      const esc = enemies().filter((f) => !f.dead && f.cls !== 'freighter');
      let best = esc.find((f) => f.target === ctx.player) || null, bd = Infinity;
      if (!best) for (const f of esc) { const d = f.position.distanceTo(ctx.ship.position); if (d < bd) { bd = d; best = f; } }
      for (const a of ctx.fighters.all) if (a.active && !a.order && a.team === playerTeam()) a.focus = best;
    }
    for (const f of frs) {
      if (f.arrived && alive(f) && !f.jumping) { jumpOut(f); cur.escaped++; say(`${f.cargo || 'A'} FREIGHTER JUMPED`, '#ff9a3a', 3); }
    }
    frs.forEach((f, i) => { const m = cur.markers[i]; if (alive(f) && !f.jumping) { m.position.copy(f.position); markerScale(m); } else m.visible = false; });
    const flying = frs.filter((f) => alive(f) || (f.jumping > 0 && !f.jumped));
    if (!flying.length) {
      if (cur.destroyed > 0) { say(`CONVOY HIT: ${cur.destroyed}/${frs.length}`, '#5dff8a', 4); return finish('win', '', `Cargo pay ${cur.gain} of ${cur.full} possible: ${cur.destroyed}/${frs.length} freighters down, paid by your share of the damage`); }
      say('THE CONVOY GOT AWAY', '#ff9a3a', 4); return finish('fail', 'The convoy got away');
    }
    // the panel: what is still flying (and how hurt), and how long until the lead one reaches the gate
    const lead = live.reduce((a, f) => (!a || f.position.distanceTo(cur.gate.pos) < a.position.distanceTo(cur.gate.pos) ? f : a), null);
    const eta = lead ? lead.position.distanceTo(cur.gate.pos) / Math.max(10, lead.speed) : 0;
    const sel = ctx.targeting && ctx.targeting.selected;
    drawPanel('CONVOY RAID', [`DOWN ${cur.destroyed}  GONE ${cur.escaped}  \u00a2${cur.gain}`, live.map((f) => `${f.cargo || '?'} ${hpOf(f)}%`).join('  ')], lead ? `gate in ${clock(eta)}  |  ${frs.includes(sel) ? sel.cargo + ' ' + cargoValue(sel) : aimHint(lead.position)}` : '');
  }

  // ---------------- SALVAGE RACE ----------------
  const podGeo = new THREE.BoxGeometry(3.2, 3.2, 4.6); podGeo.userData.shared = true;
  function startSalvage(s) {
    const P = ctx.ship.position, pods = [];
    const ok = (p) => p.distanceTo(P) > s.minDist && p.distanceTo(P) < s.spread && clearSpot(p, 22) && !pods.some((q) => q.pos.distanceTo(p) < s.podGap);
    const W = wrecks().filter((h) => h.center.distanceTo(P) < s.spread + h.boundR).sort(() => Math.random() - 0.5);
    for (const h of W) {   // in among the wrecks first: 1 or 2 pods just off each hull
      for (let j = 0, n = 1 + (Math.random() < 0.5 ? 1 : 0); j < n && pods.length < s.pods; j++)
        for (let k = 0; k < 20; k++) { const p = h.center.clone().add(tmp.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).normalize().multiplyScalar(h.boundR + rand(25, 120))); if (ok(p)) { pods.push(makePod(p)); break; } }
      if (pods.length >= s.pods) break;
    }
    for (let k = 0; k < 400 && pods.length < s.pods; k++) { const p = P.clone().add(tmp.set(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize().multiplyScalar(rand(s.minDist, s.spread))); if (ok(p)) pods.push(makePod(p)); }
    cur.pods = pods; cur.mine = 0; cur.gain = 0; cur.timeLeft = s.time; cur.podClock = 0;
    cur.scav = ctx.fighters.all.filter((f) => f.active && f.role === 'scavenger');
    for (const f of cur.scav) { f.haul = 0; f.noRecall = true; }
    cur.marker = makeMarker('#ffd34a'); group.add(cur.marker);
    say('GRAB THE CARGO PODS', '#ffd34a', 4);
  }
  function makePod(pos) {
    const mat = new THREE.MeshLambertMaterial({ map: null, color: 0xd8b36a, emissive: 0x5a3a08 });
    const mesh = new THREE.Mesh(podGeo, mat); mesh.position.copy(pos); mesh.quaternion.setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, color: 0xffd34a, depthTest: true, depthWrite: false, toneMapped: false, fog: false, transparent: true, blending: THREE.AdditiveBlending }));
    glow.position.copy(pos); glow.scale.setScalar(14);
    group.add(mesh, glow);
    return { pos: mesh.position, mesh, glow, taken: false, spin: new THREE.Vector3(rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.6, 0.6)) };
  }
  function takePod(pod) { pod.taken = true; pod.mesh.visible = false; pod.glow.visible = false; }
  ctx.entities.on('enemyDestroyed', (e) => {   // a scavenger shot down drops its haul where it died
    if (!cur || cur.over || cur.script.type !== 'salvage' || e.enemy.role !== 'scavenger' || !e.enemy.haul) return;
    for (let i = 0; i < e.enemy.haul; i++) cur.pods.push(makePod(e.enemy.position.clone().add(tmp.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(15, 45)))));
    say(`HAUL DROPPED: ${e.enemy.haul} POD${e.enemy.haul === 1 ? '' : 'S'}`, '#ffd34a', 3);
    e.enemy.haul = 0;
  });
  function updateSalvage(dt, s) {
    cur.timeLeft -= dt;
    const pulse = pulseOf(), ph = beatPhase(), onBeat = ctx.rhythm && ctx.rhythm.started && (ph < 0.14 || ph > 0.9);
    const open = cur.pods.filter((p) => !p.taken);
    for (const p of open) { p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt; p.glow.material.opacity = 0.3 + 0.6 * pulse; p.glow.scale.setScalar(12 + 6 * pulse); }
    // you: fly through a pod to grab it (on the beat = a bonus)
    if (!ctx.player.dead) for (const p of open) if (!p.taken && p.pos.distanceTo(ctx.ship.position) < s.pickRadius) {
      takePod(p); cur.mine++;
      const v = Math.round(s.podValue * (onBeat ? s.beatBonus : 1)); cur.gain += v; award(v, 'pod');
      say(onBeat ? `ON-BEAT GRAB  +${v}` : `POD  +${v}`, onBeat ? '#ff5cf0' : '#ffd34a', 1.4);
    }
    // the scavengers: each heads for the open pod nearest to it that the other one is not already after
    cur.podClock -= dt;
    for (const f of cur.scav) {
      if (!alive(f)) { f.goto = null; continue; }
      for (const p of open) if (!p.taken && p.pos.distanceTo(f.position) < s.aiPickRadius) { takePod(p); f.haul = (f.haul || 0) + 1; }
    }
    if (cur.podClock <= 0) {
      cur.podClock = 0.5;
      const left = cur.pods.filter((p) => !p.taken), claimed = new Set();
      for (const f of cur.scav) {
        if (!alive(f)) continue;
        let best = null, bd = Infinity;
        for (const p of left) { const d = p.pos.distanceTo(f.position) * (claimed.has(p) ? 2.5 : 1); if (d < bd) { bd = d; best = p; } }
        f.goto = best ? best.pos : null; if (best) claimed.add(best);
      }
    }
    const theirs = Math.max(0, ...cur.scav.map((f) => f.haul || 0));
    const remaining = cur.pods.filter((p) => !p.taken);
    if (!remaining.length || cur.timeLeft <= 0) {
      if (cur.mine > theirs) { say(`SALVAGE WON ${cur.mine} v ${theirs}`, '#5dff8a', 4); return finish('win'); }
      say(`OUT-SCAVENGED ${cur.mine} v ${theirs}`, '#ff9a3a', 4); return finish('fail', `Scavengers got more pods (${theirs} v ${cur.mine})`);
    }
    let near = null, nd = 1e9;
    for (const p of remaining) { const d = p.pos.distanceTo(ctx.ship.position); if (d < nd) { nd = d; near = p; } }
    if (near) { cur.marker.position.copy(near.pos); markerScale(cur.marker); }
    drawPanel('SALVAGE RACE', [clock(cur.timeLeft), `YOU ${cur.mine}  RIVALS ${cur.scav.map((f) => f.haul || 0).join('/')}`], near ? `${remaining.length} left  |  nearest ${Math.round(nd)} m: ${aimHint(near.pos)}` : '');
  }

  // ---------------- RESCUE ----------------
  function startRescue(s) {
    const P = ctx.ship.position, fwd = tmp2.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion).clone();
    let pos = null;
    // a crippled fighter in among the wrecks, ahead of you (else just ahead)
    const W = wrecks().filter((h) => { const d = h.center.distanceTo(P); return d > s.distMin && d < s.distMax + h.boundR && tmp.copy(h.center).sub(P).normalize().dot(fwd) > 0.2; }).sort(() => Math.random() - 0.5);
    for (const h of W) { for (let k = 0; k < 20 && !pos; k++) { const p = h.center.clone().add(tmp.set(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).normalize().multiplyScalar(h.boundR + rand(40, 90))); if (clearSpot(p, 30) && p.distanceTo(P) > s.distMin) pos = p; } if (pos) break; }
    for (let k = 0; k < 40 && !pos; k++) { const p = P.clone().add(fwd.clone().applyAxisAngle(UPV, rand(-0.6, 0.6)).multiplyScalar(rand(s.distMin, s.distMax))); if (clearSpot(p, 40)) pos = p; }
    pos = pos || P.clone().addScaledVector(fwd, s.distMin);
    cur.pod = pos; cur.picked = false; cur.saved = null; cur.lost = false;
    const lost = ctx.run.people.stranded();   // (a wingman shot down on an earlier run?)
    cur.name = (lost || ctx.run.makePilot(Math.random)).name;
    cur.wreck = buildSawtooth(CONFIG.ally.boltColor); cur.wreck.root.position.copy(pos); cur.wreck.root.quaternion.setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)));
    group.add(cur.wreck.root);
    cur.beacon = makeRing(s.pickRadius * 0.8, 0x9dff6a, 1.2); cur.beacon.group.position.copy(pos); cur.beacon.group.lookAt(P); group.add(cur.beacon.group);
    cur.marker = makeMarker('#9dff6a'); group.add(cur.marker);
    cur.waves = s.waves.map((x) => ({ ...x, fired: false }));
    // the pickets circle the wreck, waiting
    for (const f of ctx.fighters.all) if (f.active && !f.held && f.role === 'picket') {
      f.guard = { position: pos.clone() }; f.noRecall = true;
      f.deployAt(pos.clone().add(tmp.set(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize().multiplyScalar(s.picketRange)), pos);
    }
    say(s.title ? 'FIND THE CALLER' : lost ? `YOUR LOST WINGMAN ${cur.name} IS ALIVE` : `FIND PILOT ${cur.name}`, '#9dff6a', 4);
  }
  function updateRescue(dt, s) {
    const pulse = pulseOf();
    if (!cur.picked) {
      cur.wreck.root.rotation.x += 0.08 * dt; cur.wreck.root.rotation.z += 0.05 * dt;
      cur.beacon.pulse(pulse, 1); cur.beacon.group.lookAt(ctx.ship.position);
      cur.marker.position.copy(cur.pod); markerScale(cur.marker);
      const d = ctx.ship.position.distanceTo(cur.pod);
      if (s.trap && d < s.trap && !ctx.player.dead) {   // nobody was ever there
        cur.picked = cur.sprung = true; cur.beacon.group.visible = false; cur.marker.visible = false;
        ctx.explosions.spawn(cur.pod, 1.6); cur.wreck.root.visible = false;
        for (const w of cur.waves) { w.fired = true; releaseGroup(w.group, w.from || 'behind', w.msg); }
        return;
      }
      if (d < s.pickRadius && !ctx.player.dead) {
        cur.picked = true; cur.wreck.root.visible = false; cur.beacon.group.visible = false; cur.marker.visible = false;
        // the rescued pilot's fighter comes back to life and joins you
        const f = ctx.fighters.all.find((x) => x.held && x.held.group === 'rescued');
        if (f) {
          const h = f.held; f.held = null;
          f.configure(h.slot); f.lives = h.lives || 1; f.startLives = f.lives; f.out = false; f.name = withMarker(`PATCH ${cur.name}`, shipMarker(f.cls, f.faction));
          if (!ctx.ships.includes(f)) ctx.ships.push(f);
          f.deployAt(cur.pod.clone(), cur.pod.clone().addScaledVector(tmp.set(0, 0, -1).applyQuaternion(ctx.ship.quaternion), 100));
          cur.saved = f;
        }
        for (const p of ctx.fighters.all) if (p.role === 'picket') p.guard = null;   // the pickets come for you now
        for (const w of cur.waves) { w.fired = true; releaseGroup(w.group, w.from || 'behind', w.msg); }
        say(`${cur.name} IS BACK ONLINE!`, '#9dff6a', 3);
        return;
      }
      const n = enemies().filter((e) => !e.dead).length;
      drawPanel(s.title || 'RESCUE', [s.title ? 'UNKNOWN CALLER' : `PILOT ${cur.name}`, `${(d / 1000).toFixed(2)} km`], `fly through the beacon  |  ${n} hostile${n === 1 ? '' : 's'}  |  ${aimHint(cur.pod)}`);
      return;
    }
    const sv = cur.saved;
    if (sv && !cur.lost && !alive(sv)) { cur.lost = true; say(`${cur.name} WENT DOWN`, '#ff5a4a', 3); }
    const left = enemies().length + pendingFoes().length;
    if (left === 0) {
      if (sv && !cur.lost) { award(s.savedPay, 'rescue'); if (ctx.run && ctx.run.noteRescued) ctx.run.noteRescued(cur.name); say(`${cur.name} IS SAFE  +${s.savedPay}`, '#5dff8a', 4); }
      return finish('win');
    }
    if (cur.sprung) return drawPanel('AMBUSH', [`${left} hostile${left === 1 ? '' : 's'}`, ''], 'the call was a trap: clear them');
    drawPanel(s.title || 'RESCUE', [`${left} hostile${left === 1 ? '' : 's'}`, sv ? (cur.lost ? 'PILOT LOST' : `${cur.name} ${hpOf(sv)}%`) : ''], cur.lost ? 'clear them anyway' : 'keep them alive');
  }

  // ---------------- the HUD arrows ----------------
  // What the arrows point at in each mission, most important first.
  const GO = '#5dff8a', GUARD = '#7dd8ff', HIT = '#ff8a5a', GATE = '#b98cff', PICKUP = '#ffd34a';
  function nearest(list, posOf) { let b = null, bd = Infinity; for (const x of list) { const d = posOf(x).distanceToSquared(ctx.ship.position); if (d < bd) { bd = d; b = x; } } return b; }
  const shipAim = (f, label, color) => (alive(f) && !f.jumping ? [{ pos: f.position, label, color, ship: f }] : []);
  function aims() {
    if (!cur) return roles && roles.wards.foe && roles.escort === 'foe' ? shipAim(roles.wards.foe, 'BOMBER', HIT) : [];   // (Bomber Assault has no script)
    switch (cur.script.type) {
      case 'duel': return shipAim(enemies()[0], 'ACE', HIT);
      case 'strike': return shipAim(cur.target, 'DESTROYER', HIT);
      case 'boss': return [...shipAim(nearest(ctx.bossTricks.singers(), (f) => f.position), 'SINGER', '#8ad8ff'), ...ctx.bossTricks.jammers().flatMap((f) => shipAim(f, 'JAMMER', '#ff5cf0')), ...cur.bosses.flatMap((b) => shipAim(b, 'BOSS', HIT))];
      case 'waves': return shipAim(cur.guard, 'GUARD', GUARD);
      case 'run': { const b = cur.beacons[cur.nextB]; return b ? [{ pos: b.pos, label: 'BEACON', color: GO }] : []; }
      case 'rings': { const r = cur.rings[cur.next]; return r ? [{ pos: r.pos, label: 'RING', color: '#ff5cf0' }] : []; }
      case 'mine': { const o = nearest(cur.ore.filter((x) => !x.dead), (x) => x.position); return o ? [{ pos: o.position, label: 'ORE', color: PICKUP, ship: o }] : []; }
      case 'salvage': { const c = nearest(cur.pods.filter((x) => !x.taken), (x) => x.pos); return c ? [{ pos: c.pos, label: 'SALVAGE', color: PICKUP }] : []; }
      case 'rescue': return cur.picked ? shipAim(cur.saved, 'PILOT', GUARD) : [{ pos: cur.pod, label: cur.script.title ? 'CALLER' : 'PILOT', color: '#9dff6a' }];
      case 'escort': return [...shipAim(cur.ward, 'FREIGHTER', GUARD), ...(cur.gate ? [{ pos: cur.gate.pos, label: 'GATE', color: GATE }] : [])];
      case 'raid': return shipAim(nearest((cur.frs || []).filter((f) => alive(f) && !f.jumping), (f) => f.position), 'FREIGHTER', '#ffcf4a');
      case 'dive': return dive.aims();
      case 'assault': return assault.aims();
      case 'trench': return trench.aims();
      case 'crossfire': return crossfire.aims();
      case 'tutorial': return tutorial.aims();
      default: return [];
    }
  }

  // ---------------- per frame ----------------
  const missionOn = () => (cur ? !cur.over : !!roles) && ctx.game && ctx.game.state === 'playing' && ctx.match && ctx.match.active && !ctx.match.over;
  const battleOn = () => (!cur || ctx.battle.final) && !!ctx.battle && ctx.battle.active && ctx.game && ctx.game.state === 'playing' && ctx.match.active && !ctx.match.over;   // (a carrier battle: world/carrierBattle.js)
  function update(dt) {
    direct(dt);
    arrows.show(leaving() ? api.marks() : battleOn() ? ctx.battle.aims() : missionOn() ? aims() : null);
    if (leaving() && ctx.departure.told && ctx.game.state === 'playing') { toastT = Math.max(0, toastT - dt); panel.visible = true; drawPanel(...ctx.departure.lines()); }
  }
  function direct(dt) {
    hail.update(dt);
    if (ctx.game && ctx.game.state === 'playing' && ctx.match && ctx.match.active && !ctx.match.over) { plan(dt); applyOrders(dt); if (customs) customsArrive(dt); }
    if (battleOn()) { if (toastT > 0) { toastT -= dt; if (toastT <= 0) panelKey = ''; } panel.visible = true; const [a, b, c] = ctx.battle.lines(); drawPanel(ctx.battle.title(), [a, b], c); return; }
    if (!cur || !ctx.game || ctx.game.state !== 'playing' || !ctx.match || !ctx.match.active) { panel.visible = false; return; }
    if (cur.over || ctx.match.leaving) { panel.visible = false; return; }   // (its objective is done; what is left is the way out, departure.js)
    if (hail.active) { panel.visible = false; return; }   // (a boss fight that has not begun yet: its clock stands still)
    cur.t += dt;
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) panelKey = ''; }
    panel.visible = !['tutorial', 'sound'].includes(cur.script.type);   // (these have a bigger card of their own)
    const s = cur.script;
    ({ duel: updateDuel, strike: updateStrike, boss: updateBoss, oratorio: updateOratorio, waves: updateWaves, run: updateRun, rings: updateRings, mine: updateMine, escort: updateEscort, raid: updateRaid, salvage: updateSalvage, rescue: updateRescue, dive: dive.update, assault: assault.update, trench: trench.update, crossfire: crossfire.update, sound: sound.update, tutorial: tutorial.update })[s.type](dt, s);
  }
  function updateDuel() {
    const n = enemies().length;
    drawPanel('ELITE DUEL', [cur.name ? `ACE ${cur.name}` : 'ACE', ''], n ? '' : '');
  }
  const hail = createBossHail(ctx, { scene, clearSpot });
  const dive = createDive(ctx, { makeRing, makeMarker, markerScale, finish, award, say, drawPanel, aimHint, clock, timedWaves, releaseGroup, pulse: pulseOf, group: () => group });
  const assault = createAssault(ctx, { finish, award, say, drawPanel, aimHint, clock, timedWaves, releaseGroup });
  const trench = createTrench(ctx, { makeRing, finish, award, say, drawPanel, aimHint, clock, pulse: pulseOf, group: () => group });
  const crossfire = createCrossfire(ctx, { finish, award, say, drawPanel, releaseGroup });
  const sound = createSoundcheck(ctx, ship, { finish });
  api.sound = sound;   // (main.js: it takes the buttons while the contest runs)
  const tutorial = createTutorial(ctx, ship, {
    makeRing, makeMarker, markerScale, clearSpot, finish, pulse: pulseOf, group: () => group,
    addOre: (p, r) => { cur.ore.push(makeOre(p, r, cur.script)); solidOre(cur.ore); },
    release: (name) => releaseGroup(name, 'front'),
    foesLeft: () => enemies().length + pendingFoes().length,
  });
  api.tutorial = tutorial;   // (for the tests)
  return api;
}
