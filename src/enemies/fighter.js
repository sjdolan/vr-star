// ---------------------------------------------------------------------------
// fighter.js - the AI fighters: hostile ones and your wingmen.
// Every AI ship has the same shields, hull, speed, turn rate and cannons as the player.
//
// Teams: each ship has a `team`. An AI ship picks its target from the ships that are NOT on its
// team (the player counts as a ship), sticks with it for a while, and never hurts its own side.
// Which ships are active (and on which team) is decided by the game mode (see modes.js).
//
// The AI is a tiny state machine:
//   ATTACK  chase you, lead its shots (never perfectly), fire in bursts
//   EXTEND  after a close pass, fly straight away for a moment, then turn back
//   EVADE   when YOU sit on ITS tail, throw the ship about with a weaving break
// All the numbers live in CONFIG.enemy and CONFIG.ai (see config.js).
// ---------------------------------------------------------------------------
import { paintShip } from '../ship/paint.js';
import * as THREE from 'three';
import { CONFIG, factionOf } from '../config.js';
import { buildShipModel } from './buildShip.js';
import { avoidShips } from './shipAvoid.js';
import { turnMul } from '../ship/cornering.js';
import { createDefenses } from '../ship/defenses.js';
import { createEnemyLasers } from '../weapons/enemyLasers.js';
import { markerTexture } from './drones.js';
import { solveLead } from '../weapons/lead.js';
import { createTurretSystem } from '../weapons/turrets.js';
import { createNet, brainStep, brainInputs } from './brain.js';
import { BRAINS } from './brains.js';
import { aiTune, NO_TUNE } from '../run/items.js';
import { probeAvoid } from './avoidProbe.js';
import { createShipLod } from '../effects/shipLod.js';
import { startLane, startStrike, stepLane, launchLane, homeLane, exitLane } from './lanes.js';
import { findHide, findArch, findTunnel, inStationVoid, stationExit, stationWay, arenaNear } from './cover.js';

const E0 = CONFIG.enemy;
// Trained neural-net pilots (brain.js), by name: src/enemies/brains/<name>.json (see brains.js). A lobby personality 'net:<name>' flies one.
const MUZZLE_TALON = { x: 1.6, y: -0.2, z: -3 };
// The AI numbers for a ship class: CONFIG.enemy with the class's multipliers (read live, so Rhythm mode's pacing still applies) and fixed extras.
function makeE(cls, boost = 1, turn = 1) {
  const spec = CONFIG.classes.list[cls] && CONFIG.classes.list[cls].ai;
  if (!spec) return E0;
  const v = Object.create(E0);
  for (const [k, m] of Object.entries(spec.mult || {})) Object.defineProperty(v, k, { get: () => E0[k] * m });
  for (const [k, val] of Object.entries(spec.abs || {})) Object.defineProperty(v, k, { value: val });
  if (boost === 1 && turn === 1) return v;
  const w = Object.create(v);   // a faster or slower pilot (campaign missions, the tutorial's trainer): the speed numbers and the turn rate scaled
  for (const k of ['cruiseSpeed', 'minSpeed', 'maxSpeed']) Object.defineProperty(w, k, { get: () => v[k] * boost });
  Object.defineProperty(w, 'turnRate', { get: () => v.turnRate * turn });
  return w;
}
// ...and with the campaign upgrades fitted to this one ship on top (run/items.js aiTune)
function tuned(E, u) {
  if (u === NO_TUNE) return E;
  const v = Object.create(E);
  Object.defineProperty(v, 'turnRate', { get: () => E.turnRate * u.turn });
  for (const k of ['cruiseSpeed', 'maxSpeed']) Object.defineProperty(v, k, { get: () => E[k] * u.speed });
  Object.defineProperty(v, 'boostMultiplier', { get: () => E.boostMultiplier * u.boost });
  Object.defineProperty(v, 'gimbalDeg', { get: () => E.gimbalDeg + u.gimbal });
  return v;
}
// a big ship (corvette or destroyer): scripted pilot, turrets, fighters attack it through its blind spots
const isBig = (cls) => cls === 'corvette' || !!(CONFIG.classes.list[cls] || {}).capital;
// How far this class gets in so many seconds, starting on a full boost
export function flightRange(cls, seconds) {
  const E = makeE(cls), b = Math.min(seconds, CONFIG.flight.boostSeconds);
  return E.maxSpeed * (b * E.boostMultiplier + seconds - b);
}
const DEG = Math.PI / 180;
// The turns a big ship weighs up when it swivels (CONFIG.swivel): [axis in ship space, degrees]. Pitch / yaw in eight directions, and rolls.
const SWIVELS = [];
for (let k = 0; k < 8; k++) for (const deg of [30, 50, 75, 105]) SWIVELS.push([new THREE.Vector3(Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4), 0), deg]);
for (const deg of [-150, -100, -60, -30, 30, 60, 100, 150]) SWIVELS.push([new THREE.Vector3(0, 0, 1), deg]);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));


// kind: 'ally' or 'foe'. accent: the foe's light / bolt colour (so you can tell foes apart in free-for-all).
// possess: this is not a ship of its own but the autopilot for the PLAYER's ship (the player is in a turret): ctx.ship is its body, drive(dt) flies it.
export function createFighter(scene, ctx, { kind = 'foe', accent = E0.boltColor, possess = false } = {}) {
  let E = E0;
  let isAlly = kind === 'ally';   // (can change between matches: anyone on your team flies as a friend)
  const AI = CONFIG.ai;
  const skill = () => ctx.difficulty.vals(f.level + ctx.mix.skill(f));   // difficulty.js: this pilot's level 1-5 (3 = as tuned), plus the mixing deck's SKILL fader
  const defenses = possess ? ctx.player.defenses : createDefenses();
  const lasers = createEnemyLasers(ctx, { ...E, boltColor: isAlly ? CONFIG.ally.boltColor : possess ? 0xff3a2a : accent });
  const root = possess ? ctx.ship : new THREE.Group();
  let body = new THREE.Group(), hullMats = [], turretSys = null, lod = null, lodClock = Math.random() * 0.2;
  if (!possess) scene.add(root);

  // Shield bubble: flashes when the shields soak up a hit.
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(9, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x4fc8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  if (!possess) root.add(bubble);

  const mkMarker = (col) => new THREE.SpriteMaterial({ map: markerTexture(col), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const allyMarkerMat = mkMarker(CONFIG.ally.hudColor), foeMarkerMat = mkMarker('#ff3a2a');
  const sideMats = {};
  let markerMat = isAlly ? allyMarkerMat : foeMarkerMat;
  const selectedMat = new THREE.SpriteMaterial({ map: markerTexture('#ffd21a', true), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const marker = new THREE.Sprite(markerMat);
  marker.renderOrder = 998;
  if (!possess) root.add(marker);

  const f = {
    name: E.name, team: possess ? 'player' : 'red', cls: 'talon', pilot: 'ace', kind, active: false, lives: 0, out: false, grace: 0, target: null,
    position: root.position, quaternion: root.quaternion, radius: E.hitRadius, dead: true,
    defenses,
    model: root, // the 3D model of the current class (the cockpit target display draws a wireframe copy)
    velocity: new THREE.Vector3(), // world-space velocity (the lead indicator reads this)
    smart: CONFIG.ai.smart,        // false = the old simple pilot
    vel: new THREE.Vector3(),      // engine velocity (like flight.state.vel); in drift mode it stays put while the nose turns
    nudge: new THREE.Vector3(),    // thruster velocity on top (like flight.state.nudge)
    drift: false, realigning: false,
    boosting: false, boostCharge: 1, boostSpent: false,   // the afterburner's charge, same limit as yours (limitBoost)
    guns: 1,                       // its turrets' damage (a mission's `guns`: the first boss hits softer)
    tune: NO_TUNE,                 // campaign upgrades fitted to this ship (yours, flown by the AI); everyone else has none
    ctl: { thrustX: 0, thrustY: 0 }, // thruster inputs, the same names the player's controls use
    hitAge: 99, lastHitBy: null,
    stats: { drift: 0, flips: 0, covers: 0, coverReached: 0, ambushes: 0, threads: 0, threadsDone: 0, rechargeRuns: 0, rechargeTime: 0, crashes: 0, driftAborts: 0, damageTaken: 0, shots: 0, hits: 0, time: 0, hidden: 0 },
    get shield() { return defenses.shield; }, get maxShield() { return defenses.maxShield; },
    get hull() { return defenses.hull; }, get maxHull() { return defenses.maxHull; },
    state: 'attack', speed: E.cruiseSpeed,
    get forward() { return fwdOut.set(0, 0, -1).applyQuaternion(root.quaternion); },
    setSelected(on) { f.selected = on; marker.material = on && !isAlly ? selectedMat : markerMat; },
    // Crossfire (run/crossfire.js): this ship is a friend (true), a foe (false) or neither yet (null: bracket and bolts in `color`).
    setSide(friendly, color) {
      isAlly = !!friendly; f.kind = isAlly ? 'ally' : 'foe';
      markerMat = isAlly ? allyMarkerMat : friendly === null ? (sideMats[color] = sideMats[color] || mkMarker('#' + color.toString(16).padStart(6, '0'))) : foeMarkerMat;
      f.setSelected(f.selected); lasers.setColor(isAlly ? CONFIG.ally.boltColor : friendly === null ? color : CONFIG.lobby.teamColors[1]);
      f.sideColor = friendly === null ? '#' + color.toString(16).padStart(6, '0') : null;
    },
    // extra.source = the ship that fired (so kills can be credited); nothing = a crash.
    hit(damage, point, extra = {}) {
      if (f.dead || f.docked || (ctx.truce && extra.source && extra.source.team !== f.team)) return;
      if (f.remote) { f.remote.hit(damage, point, extra); return; }   // another player's ship: their machine keeps the score
      if (f.rescue) damage *= CONFIG.eject.rescueDamage;   // (on its way to somebody in an ejector seat)
      if (f.volley && f.volley.phase === 'reload') damage *= f.volley.exposed;   // (a boss with its guns empty: run/bossTricks.js)
      damage *= ctx.mix.damage(f, extra.source);   // (the mixing deck: src/mix.js)
      const r = defenses.damage(damage);
      f.hitAge = 0; f.stats.damageTaken += damage; if (extra.source) f.lastHitBy = extra.source;
      if (f.dmgBy) f.dmgBy.set(extra.source || null, (f.dmgBy.get(extra.source || null) || 0) + damage);   // who did how much (cargo missions: was it YOUR kill?)
      { const k = 'taken_' + f.state; f.stats[k] = (f.stats[k] || 0) + damage; const sc = extra.source && extra.source.stats;
        if (sc) { sc.dealt = (sc.dealt || 0) + damage; const k2 = 'dealt_' + extra.source.state; sc[k2] = (sc[k2] || 0) + damage; } }
      if (r.shieldHit) shieldFlash = 0.3;
      if (r.hullHit) hullFlash = 0.12;
      if (r.destroyed) destroy(extra.source);
    },
    // Thrown off course for `time` seconds (the Sidechain upgrade): shoved sideways at `push` m/s, nose dragged the same way, guns silent.
    // Big ships do not feel it. Returns true if it worked.
    knock(time, push) {
      if (f.dead || f.route || f.remote || isBig(f.cls)) return false;
      const a = rand(0, Math.PI * 2);
      dazeDir.set(Math.cos(a), Math.sin(a), 0).applyQuaternion(root.quaternion);
      if (ctx.solids && ctx.solids.segmentHit(root.position, v1.copy(root.position).addScaledVector(dazeDir, push * 2)) >= 0) dazeDir.negate();   // never into a rock
      f.nudge.addScaledVector(dazeDir, push); f.daze = time;
      return true;
    },
    // Called when a game mode starts: slot = { team, name } to take part, or null to sit this one out.
    configure(slot) {
      f.active = !!slot; f.slot = slot || null; f.noPay = false; f.out = false; f.remote = slot ? slot.remote || null : null; f.onShot = null; f.guard = null; f.guardClose = false; f.focus = null; f.focusMul = 0;
      f.guns = (slot && slot.guns) || 1; f.volley = null; f.route = null; f.arrived = false; f.jumping = 0; f.jumped = false; f.offstage = false; f.arriving = 0; f.goto = null; f.rescue = false; f.docked = false; f.lane = null; f.inBay = 0; f.gotoMul = 0; f.mount = null; f.inner = false; f.noRecall = false; f.aimLoose = undefined; f.floorAlt = 0; f.cargo = slot ? slot.cargo || null : null; f.paint = slot ? slot.paint || null : null; f.look = slot && typeof slot.look === 'string' ? slot.look : null; f.role = slot ? slot.role || null : null; root.scale.set(1, 1, 1);
      f.tune = slot && slot.items ? aiTune(slot.items) : NO_TUNE; defenses.delayMul = f.tune.delayMul; defenses.rateMul = f.tune.rateMul;
      f.faction = slot ? factionOf(slot.cls, slot.faction || null) : null;   // whose ship (phase 5a): its look and its pilots' flavour (CONFIG.factions)
      f.sideColor = null; f.dead = true; f.setSelected(false); root.visible = false; lasers.clear(); respawnIn = 1.5; tgt = null; f.target = null;
      if (slot) {
        f.team = slot.team; f.name = slot.name; f.level = ctx.difficulty.clamp(slot.level); f.speedBoost = slot.speed || 1; f.turnBoost = slot.turn || 1;
        isAlly = !!slot.friendly; f.kind = isAlly ? 'ally' : 'foe';
        if (slot.accent !== undefined) accent = slot.accent;
        // personality (lobby): 'ace' = the tuned scripted pilot, 'hunter' = flies like the player bot, 'net:<name>' = a trained neural pilot
        f.pilot = slot.pilot === 'hunter' ? 'hunter' : 'ace';
        const netName = typeof slot.pilot === 'string' && slot.pilot.startsWith('net:') ? slot.pilot.slice(4) : CONFIG.ai.brain;
        markerMat = isAlly ? allyMarkerMat : foeMarkerMat; marker.material = markerMat;
        lasers.setColor(isAlly ? CONFIG.ally.boltColor : accent);
        showClass(slot.cls);
        const bw = netName && !isBig(f.cls) && BRAINS[netName];
        f.setBrain(bw || null);   // (corvettes keep the scripted pilot)
      }
    },
  };
  const dazeDir = new THREE.Vector3(), dazeWant = new THREE.Vector3();
  const fwdOut = new THREE.Vector3(), lodCam = new THREE.Vector3();
  if (!possess) ctx.targets.push(f);

  // Which ship class this is flying (CONFIG.classes): swaps the model, the AI numbers, shields / hull and turrets.
  const models = {};
  function showClass(cls) {
    if (!CONFIG.classes.list[cls]) cls = 'talon';
    if (possess) f.tune = ctx.items ? ctx.items.tune : NO_TUNE;   // (the autopilot flies YOUR ship: its upgrades count)
    f.cls = cls; E = tuned(makeE(cls, f.speedBoost || 1, f.turnBoost || 1), f.tune); f.radius = E.hitRadius;
    const C = CONFIG.classes.list[cls];
    if (!possess) {
      for (const m of Object.values(models)) m.root.visible = false;
      const col = isAlly ? CONFIG.ally.boltColor : accent, fac = f.faction && f.faction !== 'collective' ? f.faction : null;
      const key = cls + '|' + (isAlly ? 'ally' : accent) + '|' + (fac || '') + (cls === 'freighter' ? '|' + (f.paint || '') : '') + (f.look && !fac ? '|' + f.look : '');   // (one model per class, colour and faction (and paint), built the first time it is needed)
      let m = models[key];
      if (!m) {
        m = buildShipModel(cls, { ally: isAlly, color: col, faction: fac, paint: f.paint }); if (f.look && !fac) paintShip(m.root, f.look);   // (one of yours, in your colours: ship/style.js)
        models[key] = m; root.add(m.root);
        if (m.turrets) m.turretSys = createTurretSystem({ parts: m.turrets, host: f, ctx, waitReady: isBig(cls) && !CONFIG.classes.list[cls].npcOnly, fire: (o, d, inh, dmg, sc) => { dmg *= CONFIG.turrets.rhythmDamage * f.tune.dmg * f.guns; if (f.cls === 'freighter') dmg *= skill().dmg * skill().beat;   /* (its gunner is as good as the mission's AI level: it out-gunned the escorts in the early sectors) */ f.stats.turretShots = (f.stats.turretShots || 0) + 1; lasers.fire(o, d, inh, dmg, sc); if (f.onShot) f.onShot(o, d, inh, dmg, sc); }, shotScale: () => CONFIG.rhythm.boltScale * 0.9,
          fireHeavy: (o, d, inh, dmg) => { f.stats.turretShots = (f.stats.turretShots || 0) + 1; if (ctx.turretGuns) ctx.turretGuns.fireAI(o, d, inh, dmg * f.tune.shells * f.guns, f); } });
      }
      if (!m.lod && m.body && CONFIG.lod) { try { m.lod = createShipLod(m, E.hitRadius); } catch (e) { console.warn('ship LOD failed', cls, e); m.lod = null; } }
      m.root.visible = true; body = m.body; hullMats = m.hullMats; f.model = m.root; turretSys = m.turretSys || null; lod = m.lod || null;
      bubble.scale.setScalar(E.hitRadius * 1.5 / 9);
      const dc = CONFIG.defenses;
      defenses.maxShield = dc.maxShield * ((C.defenses && C.defenses.maxShield) || 1) * f.tune.maxShield; defenses.maxHull = dc.maxHull * ((C.defenses && C.defenses.maxHull) || 1) * f.tune.maxHull;
      defenses.reset();
    }
    f.orbitK = E.orbitK || 0;
  }

  // --- internal state ---
  let respawnIn = 1.5;
  let tgt = null, retarget = 0;     // who this ship is currently attacking
  let shieldFlash = 0, hullFlash = 0, bank = 0;
  let timer = 0;                 // time left in the current EXTEND / EVADE
  let calm = 0;                  // time until another EVADE is allowed
  let tailTimer = 0;             // how long you have been on its tail
  let burstClock = rand(0, E.burstTime + E.burstPause);
  let fireCool = 0, gunSide = 1, bombCool = 2;
  let evadeFlip = 0, evadeSide = 1, evadeAngle = 0;
  let errNext = 0;
  const err = new THREE.Vector3(), errGoal = new THREE.Vector3();
  const desired = new THREE.Vector3(), extendDir = new THREE.Vector3();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const fwd = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), playerVel = new THREE.Vector3();
  const chaserPos = new THREE.Vector3(), tf = new THREE.Vector3();
  const aim = new THREE.Vector3(), leadV = new THREE.Vector3(), trueAim = new THREE.Vector3(), shotDir = new THREE.Vector3();
  const coverC = new THREE.Vector3(), coverP = new THREE.Vector3();
  const angVel = new THREE.Vector3(), qErr = new THREE.Quaternion(), dq = new THREE.Quaternion(), wAxis = new THREE.Vector3(), wLoc = new THREE.Vector3();
  const hideP = new THREE.Vector3(), archInfo = { centre: new THREE.Vector3(), axis: new THREE.Vector3(), scale: 0, exit: 120 };
  const wp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let wpIdx = 0, coverCool = 2, threadCool = 2, flipCool = 2, decideClock = 0.5, jinkClock = 0, avoidWidth = 1, speedMode = null;
  let fleeCool = 0, fleeFrom = null, jinkClockF = 0, jinkSide = 1; const cU2 = new THREE.Vector3(), cR2 = new THREE.Vector3();
  let confined = false, confinedT = 0, stuckT = 0, leaveCool = 0, leaveInfo = { centre: new THREE.Vector3(), axis: new THREE.Vector3() }, rechargeAfter = false, rechargeCool = 0, chaserShip = null, skipAvoid = false; const tr = new THREE.Vector3(), carrot = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), qTarget = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
  const ZERO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  // Is another ship already close to `pos`? (so a fresh arrival does not appear on top of one)
  function crowded(pos, gap) {
    for (const s of ctx.ships) if (s !== f && !s.dead && s.position.distanceToSquared(pos) < gap * gap) return true;
    return false;
  }
  // Too close to the planet's atmosphere to spawn there?
  function overPlanet(pos) { return !!ctx.planet && ctx.planet.altitude(pos) < ctx.planet.entryAlt + CONFIG.planet.aiMargin; }
  // Put the ship near the player: hostiles far ahead (so the fight starts with a merge), the wingman close by.
  function place(distMin, distMax, wide = false) {
    const coneDeg = wide ? 180 : isAlly ? CONFIG.ally.spawnConeDeg : E.spawnConeDeg;
    for (let tries = 0; tries < 24; tries++) { // pick a spot that is not inside (or right next to) a rock or another ship
      const ang = rand(0, coneDeg * DEG), spin = rand(0, Math.PI * 2);
      v1.set(Math.sin(ang) * Math.cos(spin), Math.sin(ang) * Math.sin(spin), -Math.cos(ang))
        .multiplyScalar(rand(distMin, distMax)).applyQuaternion(ctx.ship.quaternion);
      root.position.copy(ctx.ship.position).add(v1);
      if ((!ctx.solids || !ctx.solids.blocked(root.position, 40)) && !crowded(root.position, 150) && !overPlanet(root.position)) break;
    }
    if (isAlly) { // line up beside you, flying the same way
      root.quaternion.copy(ctx.ship.quaternion);
      f.speed = Math.max(E.cruiseSpeed, ctx.flight.state.speed);
      f.state = 'attack'; timer = 0; calm = 2; tailTimer = 0;
      return;
    }
    // Face roughly toward the player so the fight starts with a merge.
    v2.copy(ctx.ship.position).sub(root.position).normalize();
    v2.add(v3.set(rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4))).normalize();
    m4.lookAt(ZERO, v2, UP);
    root.quaternion.setFromRotationMatrix(m4);
    f.speed = E.cruiseSpeed;
    f.state = 'attack'; timer = 0; calm = 2; tailTimer = 0;
  }
  function resetMotion() {
    f.boosting = false; f.boostCharge = 1; f.boostSpent = false;
    f.drift = false; f.realigning = false; f.nudge.set(0, 0, 0); f.daze = 0; f.ctl.thrustX = f.ctl.thrustY = 0;
    f.vel.set(0, 0, -f.speed).applyQuaternion(root.quaternion); f.velocity.copy(f.vel);
    angVel.set(0, 0, 0); swOn = false; swBad = swGood = 0; f.hitAge = 99; coverCool = threadCool = flipCool = 2; decideClock = 0.5; circleDeg = 0; circleGoal = goalDeg(); trickCool = 2;
  }
  // Start of a match: every team in its own group, the groups well apart (src/spawns.js).
  function placeTeamStart() {
    if (!ctx.spawns || !ctx.spawns.startFor(f, root.position, root.quaternion)) return false;
    f.speed = ctx.formation && ctx.formation.has(f) ? ctx.flight.state.speed : E.cruiseSpeed; f.state = 'attack'; timer = 0; calm = 2; tailTimer = 0;
    return true;
  }
  // Back on a new life (or brought back after straying far away): the clear spot furthest from every enemy.
  function placeSafe() {
    if (!ctx.spawns) { place(Math.max(E.spawnMin, 800), 1800, true); return; }
    ctx.spawns.respawnFor(f, root.position, root.quaternion);
    f.speed = E.cruiseSpeed; f.state = 'attack'; timer = 0; calm = 2; tailTimer = 0;
  }
  function spawn(wide = false, start = false) {
    if (start && placeTeamStart()) { /* placed on its team's side of the station */ }
    else if (wide) placeSafe();                                         // coming back after a kill: well away from the fighting
    else if (isAlly) place(CONFIG.ally.spawnMin, CONFIG.ally.spawnMax); else place(E.spawnMin, E.spawnMax);
    defenses.reset();
    resetMotion(); f.lane = null; f.inBay = 0;
    f.dmgBy = new Map();
    f.dead = false;
    root.visible = true;
    lasers.clear();
  }
  function destroy(killer) {
    f.dead = true; f.lane = null;
    f.setSelected(false);
    root.visible = false;
    respawnIn = CONFIG.duel.enemyRespawnDelay;
    const limped = !!(ctx.run && ctx.run.limpHome(f));   // (the Last Stand relic: it gets away, no big bang)
    if (ctx.match) ctx.match.shipDown(f);       // one life lost (out of lives = it does not come back)
    ctx.explosions.spawn(root.position, (limped ? 0.5 : 1.8) * (E.boomScale || 1));
    if (turretSys) turretSys.reset();
    // Credit: you get the kill if your shot did it (or it simply crashed). Only your kills repair your ship.
    const byPlayer = killer === ctx.player || (!killer && !isAlly);
    if (byPlayer && ctx.player && !ctx.player.dead) ctx.player.defenses.repair(CONFIG.duel.killRepair);
    ctx.entities.emit(isAlly ? 'allyDestroyed' : 'enemyDestroyed', { enemy: f, killer, byPlayer, limped, distance: root.position.distanceTo(ctx.ship.position) });
  }
  // After the player respawns, the fight restarts with a fresh enemy.
  ctx.entities.on('matchStart', () => { if (ctx.carriers) ctx.carriers.runs = null; if (f.active && !possess) spawn(false, true); });
  // The launch screen is up: stand everyone down until the next launch.
  ctx.entities.on('menuOpen', () => {
    if (possess) return;
    if (f.inBay > 0) { f.inBay = 0; f.offstage = false; }
    f.lane = null; f.dead = true; f.setSelected(false); root.visible = false; lasers.clear(); respawnIn = 1.5; tgt = null; f.target = null;
  });

  // Pick who to attack: the nearest ship that is not on my team. Sticks with the current target
  // (it must look clearly worse before I switch), and likes to hit back at whoever is shooting at it.
  // Mission roles (run/objectives.js sets them, CONFIG.ai.escort tunes them):
  //   f.guard = a ship to protect (an escort) or { position, anchor: true } (a capital ship holding its post). It only takes on
  //             enemies within `leash` of what it guards, best of all ones going for it, drops a chase that strays past `drop`,
  //             and with nothing to fight it circles what it guards.
  //   f.focus = the mission's target (go for it first, still hit back at whoever is on my tail).
  //   f.order = your standing order from the hangar ('attack' | 'defend' | 'stay'): objectives.js turns it into guard / focus, over the
  //             mission's own roles. f.guardClose = guarding YOU: a shorter leash, and it flies on your wing when nobody is near.
  const guardOf = () => { const g = f.guard; return g && !g.dead && !g.out && g !== f ? g : null; };
  const aimOf = (s) => (s === ctx.player ? ctx.targeting && ctx.targeting.selected : s.target);
  // A capital ship holding its post: it fights from where it is, but the further it strays, the harder it swings back.
  function holdPost() {
    const G = guardOf();
    if (!G || !(G.anchor || f.guardClose)) return;   // (guardClose: staying with you works the same way, in any ship)
    const R = G.anchor ? AI.escort.anchorRadius : AI.escort.closeRadius, d = root.position.distanceTo(G.position);
    if (d <= R) return;
    v1.copy(G.position).sub(root.position).normalize();
    desired.lerp(v1, clamp((d - R) / R, 0, 0.9)).normalize();
  }
  // --- Faction flavour (CONFIG.factions[f.faction].ai, phase 5a) ---
  const factionAI = () => (f.faction && CONFIG.factions[f.faction] && CONFIG.factions[f.faction].ai) || null;
  // my flight: the fighters of my faction on my team, in ship-list order. The first one alive leads; the rest are wingmen.
  // Returns the leader (null if I am the leader or fly alone) and sets f.flightRank (0 = leader).
  function flightLeader() {
    let lead = null, rank = 0;
    for (const s of ctx.ships) {
      if (s === f) break;
      if (s.dead || s.out || s.team !== f.team || s.faction !== f.faction || isBig(s.cls) || s.route || s.goto) continue;
      if (!lead) lead = s; rank++;
    }
    f.flightRank = rank;
    return lead;
  }
  // Authority formation: until the fight is close, a wingman holds its slot off the leader (echelons either side, a little behind).
  let formSpeed = 0; const formP = new THREE.Vector3(), formF = new THREE.Vector3();
  function formationFly(dist, dt) {
    f.inFormation = false;
    const FA = factionAI(), FM = FA && FA.formation;
    if (!FM || isBig(f.cls) || guardOf() || f.order || f.goto || f.route || f.state !== 'attack' || tailTimer > 0.2 || f.hitAge < 1.5) return;
    const lead = flightLeader();
    if (!lead || !tgt || dist < FM.breakRange * 0.8) return;
    const lt = lead.target, ld = lt && !lt.dead ? lt.position.distanceTo(lead.position) : 1e9;
    if (ld < FM.breakRange) return;   // the leader is in the fight: break formation
    const k = Math.ceil(f.flightRank / 2), side = f.flightRank % 2 ? 1 : -1;
    formP.set(side * FM.gap * k, 0, FM.back * k).applyQuaternion(lead.quaternion).add(lead.position);
    formF.set(0, 0, -1).applyQuaternion(lead.quaternion);
    const off = formP.distanceTo(root.position);
    desired.copy(formP).addScaledVector(formF, 60 + off * 0.5).sub(root.position).normalize();
    const behind = formP.clone().sub(root.position).dot(formF);
    formSpeed = clamp((lead.speed || E.cruiseSpeed) + behind * 0.6, E.minSpeed, E.maxSpeed * FM.catchUp);
    speedMode = 'form'; f.inFormation = true; f.stats.formT = (f.stats.formT || 0) + dt;
  }
  // Campaign: on your wing until the two sides meet, and whenever there is nobody to fight (run/formation.js, CONFIG.ai.wing).
  // Near its place it flies the way you fly and slides into place on its thrusters; far from it, it turns and flies there.
  let onWing = false, wingSpeed = 0; const wingP = new THREE.Vector3(), wingV = new THREE.Vector3();
  function wingFly(dt) {
    const W = AI.wing, form = ctx.formation, lead = form.leadVelocity;
    form.goal(f, wingP).sub(root.position);
    const far = wingP.length();
    wingV.copy(wingP).multiplyScalar(W.close);
    const top = Math.max(E.maxSpeed * E.boostMultiplier, lead.length()) * W.catchUp;
    wingV.clampLength(0, 25 + far * 0.6).add(lead).clampLength(0, top);
    f.state = 'attack'; relight(); f.ctl.thrustX = f.ctl.thrustY = 0; tgt = null; f.target = null; retarget = 0; tailTimer = 0; calm = 1; speedMode = null; skipAvoid = false; avoidWidth = 1; cvBrake = false; f.hiding = null; confined = false;
    if (far > W.nearRange && wingV.lengthSq() > 100) desired.copy(wingV).normalize(); else desired.set(0, 0, -1).applyQuaternion(form.frame);
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    wingSpeed = clamp(wingV.dot(fwd), 0, top);
    // sideways: what its nose does not point at, unless something solid is close
    wingP.copy(wingV).addScaledVector(fwd, -wingV.dot(fwd)).clampLength(0, W.sideMax).multiplyScalar(clamp(1 - (f.avoidUrgency || 0) * 4, 0, 1));
    f.nudge.lerp(wingP, 1 - Math.exp(-5 * dt));
  }
  // Choir canon: voices fire in a round. Each Choir pilot rests on its own beat of the bar, and sings a note as it fires.
  const CHOIR_SCALE = [0, 3, 5, 7, 10, 12, 15];   // a minor pentatonic, two octaves
  function canonRest() {
    const FA = factionAI(); if (!FA || !FA.canon) return false;
    flightLeader();
    const v = f.flightRank || 0, beat = ((f.__rhBeat % 4) + 4) % 4;
    f.choirNote = CHOIR_SCALE[(beat * 2 + v * 3) % CHOIR_SCALE.length];
    return beat === (v % 4);
  }

  const isPlayer = (s) => s === ctx.player || (!!s.remote && !s.remote.ai);
  function chooseTarget(dt) {
    if (ctx.truce) { tgt = null; f.target = null; retarget = 0; return; }   // (a boss is hailing you: nobody fights)
    retarget -= dt;
    if (tgt && (tgt.dead || tgt.unseen || tgt.team === f.team)) { tgt = null; retarget = 0; }
    const G = guardOf(), ES = AI.escort, leash = G ? (G.anchor ? ES.anchorLeash : f.guardClose ? ES.closeLeash : ES.leash) : 0;
    if (tgt && G && tgt.position.distanceTo(G.position) > leash * ES.dropMul && !(tgt.target === f && tgt.position.distanceTo(root.position) < ES.selfDefence)) { tgt = null; retarget = 0; }   // the chase ran too far from what I guard: go back
    if (tgt && retarget > 0) return;
    retarget = (G ? ES.retargetTime : AI.retargetTime) + rand(0, 0.6);
    const F = f.focus && !f.focus.dead && !f.focus.out ? f.focus : null;
    const FA = factionAI(), lead = FA && FA.focus ? flightLeader() : null;
    let best = null, bestScore = Infinity;
    for (const s of ctx.ships) {
      if (s === f || s.dead || s.unseen || s.inner || s.team === f.team) continue;   // (unseen: hidden in the atmosphere, run/dive.js; inner: deep inside a station, yours to shoot, run/assault.js)
      const d = s.position.distanceTo(root.position);
      let score = d;
      if (G) {
        const dg = s.position.distanceTo(G.position), onMe = s.target === f && d < ES.selfDefence;
        if (dg > leash && !onMe) continue;                      // too far from what I guard: not my problem
        score = dg * ES.guardWeight + d * (1 - ES.guardWeight);
        if (!G.anchor && aimOf(s) === G) score *= ES.threatMul;   // going for my ship: deal with it first
      }
      if (s === F) score *= f.focusMul || AI.escort.focusMul;
      if (FA && FA.swarm && !G) { let n = 0; for (const o of ctx.ships) if (o !== f && o.team === f.team && !o.dead && o.target === s) n++; if (n) score *= Math.pow(FA.swarm, Math.min(n, 3)); }   // Syndicate: gang up
      if (FA && FA.focus && !G && lead && lead.target === s) score *= 0.45;   // Authority: the flight takes its leader's target
      if (s === tgt) score *= AI.stickiness;
      if (ctx.crowd && s !== tgt && isPlayer(s)) { let n = 0; for (const o of ctx.ships) if (o !== f && !o.dead && o.target === s) n++; if (n >= ctx.crowd) score *= 4; }   // (crossfire: a battle, not a hunt for you)
      if (s.target === f) score *= AI.retaliate;
      if (ctx.battle && ctx.battle.active && ctx.battle.raids(s, f.team)) score *= CONFIG.carrierBattle.defend;   // (it is attacking our carrier)
      if (score < bestScore) { bestScore = score; best = s; }
    }
    tgt = best;
    f.target = best;
  }

  // Where to point the cannons to hit `who` (fills `aim`): leads the shot, with a lazy lead and a wobbling aim error.
  function aimAt(who, dist, p, dt) {
    playerVel.copy(who.velocity);

    // Lead the shot: which way must the bolt point to meet the target? (leadAccuracy < 1 = a lazier lead)
    const sk = skill(), miss = ctx.mix.miss(f), leadAcc = Math.min(1, E.leadAccuracy * sk.lead);
    const tHit = solveLead(leadV, root.position, f.velocity, p, playerVel, E.boltSpeed, E.boltLife, leadAcc);
    if (tHit > 0) aim.copy(root.position).add(leadV);
    else aim.copy(p).addScaledVector(playerVel, (dist / (E.boltSpeed + f.speed)) * leadAcc); // too far for a bolt: just aim ahead of it
    // Imperfect aim: a wobble that changes every half second.
    errNext -= dt;
    if (errNext <= 0) { errNext = 0.5; errGoal.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)); }
    err.lerp(errGoal, Math.min(1, dt * 4));
    trueAim.copy(aim);   // the gimbal swings the bolts onto the real lead point, like the player's (only a small error left)
    trueAim.addScaledVector(err, dist * Math.tan((AI.gimbalErrorDeg * sk.aim + (f.aimLoose ?? AI.aimLooseDeg)) * miss * DEG));
    aim.addScaledVector(err, dist * Math.tan(E.aimErrorDeg * sk.aim * miss * DEG));
    f.aimPoint = aim;
  }

  // Blind spots of a corvette (turrets.js): nothing fires dead astern; the ventral turret cannot fire at the bow and the
  // dorsal cannot fire below the hull, so under the nose is also covered only by the (narrow) bow guns.
  const bsAft = new THREE.Vector3(), bsFwd = new THREE.Vector3(), bsUp = new THREE.Vector3(), bsGoalA = new THREE.Vector3(), bsGoalN = new THREE.Vector3(), bsRel = new THREE.Vector3();
  function blindSpotAim(dist) {
    const T = CONFIG.turrets, q = tgt.quaternion;
    bsAft.set(0, 0, 1).applyQuaternion(q); bsFwd.set(0, 0, -1).applyQuaternion(q); bsUp.set(0, 1, 0).applyQuaternion(q);
    bsRel.copy(root.position).sub(tgt.position).normalize();
    const aftAng = Math.acos(clamp(bsRel.dot(bsAft), -1, 1)) / DEG;
    // already tucked in behind it (inside the aft cone)? Just attack.
    if (aftAng < T.aftDeg * 0.8) { f.hiding = 'aft'; return; }
    // under the nose: in front of its belly and below the hull line, more than a few degrees off the bow gun axis
    const underAng = Math.acos(clamp(bsRel.dot(bsFwd), -1, 1)) / DEG;
    if (bsRel.dot(bsUp) < -0.35 && underAng < T.bowDeg && underAng > 10) { f.hiding = 'under'; return; }
    f.hiding = null;
    // otherwise head for the nearer blind spot: a point 260 m astern, or 200 m under and ahead of the nose
    bsGoalA.copy(tgt.position).addScaledVector(bsAft, 200);
    bsGoalN.copy(tgt.position).addScaledVector(bsFwd, 150).addScaledVector(bsUp, -120);
    const goal = root.position.distanceToSquared(bsGoalA) < root.position.distanceToSquared(bsGoalN) * 1.3 ? bsGoalA : bsGoalN;
    v1.copy(goal).sub(root.position).normalize();
    const k = clamp((1000 - dist) / 300, 0, 1) * 0.95;
    desired.lerp(v1, k).normalize();
  }

  // Blind spots of a destroyer (CONFIG.classes.list[cls].blindSpots): already inside one? attack. Otherwise head for
  // the nearest, a point `dist` out along it.
  function blindSpotAimBig(dist) {
    const spots = (CONFIG.classes.list[tgt.cls] || {}).blindSpots;
    if (!spots) return;
    bsRel.copy(root.position).sub(tgt.position).normalize();
    let goal = null, bestD = Infinity;
    for (const b of spots) {
      bsAft.set(b.dir[0], b.dir[1], b.dir[2]).normalize().applyQuaternion(tgt.quaternion);
      if (Math.acos(clamp(bsRel.dot(bsAft), -1, 1)) / DEG < b.deg * 0.8) { f.hiding = 'blind'; return; }
      bsGoalN.copy(tgt.position).addScaledVector(bsAft, b.dist);
      const d2 = root.position.distanceToSquared(bsGoalN);
      if (d2 < bestD) { bestD = d2; bsGoalA.copy(bsGoalN); goal = bsGoalA; }
    }
    f.hiding = null;
    if (!goal) return;
    v1.copy(goal).sub(root.position).normalize();
    // from a distance, swing round toward the blind spot; inside ~400 m just attack (a long run round a destroyer under fire is suicide)
    desired.lerp(v1, clamp((1200 - dist) / 350, 0, 1) * clamp((dist - 380) / 250, 0, 1) * 0.95).normalize();
  }

  // Pick where to point the nose this frame (fills `desired`). `p` / `dist` = where the target is.
  function think(dt, dist, p) {
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    aimAt(tgt, dist, p, dt);
    f.hiding = null;

    // Is anyone hostile on its tail? (their nose points at it, and it is not pointing back at them)
    let chased = false;
    chaserShip = null; speedMode = null; avoidWidth = 1; skipAvoid = false;
    for (const h of ctx.ships) {
      if (h === f || h.dead || h.team === f.team) continue;
      v1.copy(root.position).sub(h.position);
      const hd = v1.length();
      if (hd > E.tailRange) continue;
      v1.divideScalar(hd || 1);
      tf.set(0, 0, -1).applyQuaternion(h.quaternion);
      if (tf.dot(v1) > Math.cos(E.tailConeDeg * DEG) && fwd.dot(v1) > -0.5) { chased = true; chaserShip = h; chaserPos.copy(h.position); break; }
    }
    tailTimer = chased ? tailTimer + dt : Math.max(0, tailTimer - dt * 2);
    calm -= dt;
    if (f.smart && siege(dt, dist, p)) return;
    if (f.smart && breakCircle(dt, dist, p, chased)) return;
    // HUNTER personality: flies like the test bot (your own stick limits, bank-and-pull, a reaction lag), never breaks off. The script still gets it out of the station.
    if (f.pilot === 'hunter' && f.smart && E.hitRadius < 10) {
      if (!inStationVoid(ctx, root.position) && f.state !== 'leave') { hunterThink(dt, dist); return; }
      if (f.state === 'hunt') f.state = 'attack';
    }
    // Neural-net pilot (brain.js): it makes the combat decisions; the script only takes over inside the station (to get out).
    if (f.brain && f.smart) {
      if (!inStationVoid(ctx, root.position) && f.state !== 'leave') { brainThink(dt, dist, p); return; }
      if (f.state === 'brain') f.state = 'attack';
    }
    if (f.smart && smartStates(dt, dist, p, chased)) return;

    if (f.state === 'attack') {
      if (dist < E.extendDistance && E.hitRadius < 10) {   // (a corvette never breaks away: it turns to bring its turrets round)
        f.state = 'extend'; timer = E.extendTime;
        extendDir.copy(fwd).add(v2.set(rand(-0.5, 0.5), rand(-0.5, 0.5), 0).applyQuaternion(root.quaternion)).normalize();
      } else if (tailTimer > E.tailTime && calm <= 0 && E.hitRadius < 10) {   // (a corvette never breaks and runs: it keeps its broadside on and lets the turrets work)
        f.state = 'evade'; timer = E.evadeTime; evadeFlip = 0; evadeAngle = rand(0, Math.PI * 2); evadeSide = 1;
      }
    }
    if (f.state !== 'attack') {
      timer -= dt;
      if (timer <= 0) { if (f.state === 'evade') { calm = E.evadeCooldown; tailTimer = 0; } f.state = 'attack'; }
    }

    if (f.state === 'attack') {
      desired.copy(aim).sub(root.position).normalize();
      // Fighters facing a corvette sneak in through its blind spots: dead astern, or tucked in under its nose.
      if (tgt.cls === 'corvette' && E.hitRadius < 10 && dist < 1000) blindSpotAim(dist);
      else if (E.hitRadius < 10 && dist < 1200 && isBig(tgt.cls)) blindSpotAimBig(dist);   // destroyers: their own blind spots (CONFIG.classes)
      // Corvette with a fighter tucked in behind it (the turrets' blind spot): throttle right back so it overshoots,
      // slide sideways on the thrusters and swing round toward it, so a turret can see it again.
      cvBrake = false;
      if (E.hitRadius >= 10 && dist < 500) {
        v1.copy(p).sub(root.position).normalize();
        if (fwd.dot(v1) < -0.5) {
          cvBrake = true; f.stats.cvBrake = (f.stats.cvBrake || 0) + dt;
          right.set(1, 0, 0).applyQuaternion(root.quaternion); up.set(0, 1, 0).applyQuaternion(root.quaternion);
          const side = Math.sign(v1.dot(right)) || 1;
          desired.copy(fwd).multiplyScalar(0.3).addScaledVector(right, side).addScaledVector(up, 0.25 * (Math.sign(v1.dot(up)) || 1)).normalize();
          f.ctl.thrustX = side; f.ctl.thrustY = 0;
        }
      }
      // Orbiting (corvettes): inside ~450 m it swings its nose off the target so the turrets see it. The closer, the more broadside.
      const orR = E.orbitRange || 450;   // (destroyers start their broadside further out: CONFIG.classes ai.abs.orbitRange)
      if (f.orbitK > 0 && dist < orR && !cvBrake) {
        const k = clamp((orR - dist) / 200, 0, 1) * f.orbitK;
        right.set(1, 0, 0).applyQuaternion(root.quaternion);
        v1.copy(desired).cross(up.set(0, 1, 0)).normalize();               // sideways, perpendicular to the line to the target
        if (v1.dot(right) < 0) v1.negate();                                  // keep turning the way the nose is already turning
        desired.lerp(v1, k).normalize();
        // a destroyer also keeps its distance (it is too big and slow to brawl): inside `standoff` it turns away
        if (E.standoff && dist < E.standoff) {
          v2.copy(root.position).sub(p).normalize();
          desired.lerp(v2.add(v1).normalize(), clamp((E.standoff - dist) / (E.standoff * 0.5), 0, 1)).normalize();
        }
      }
    } else if (f.state === 'extend') {
      desired.copy(extendDir);
    } else { // evade: a hard break
      if (f.smart) jink(dt, 0.6); // evade: a hard break that flips direction every ~0.7 s, bending away from the chaser
      if (f.smart && AI.breakTurn) {
        // Break turn: pull as hard as possible across the chaser's line of fire, toward the side it is on, so it cannot keep its nose on us and overshoots.
        const from = chased ? chaserPos : p;
        v1.copy(from).sub(root.position);
        v1.addScaledVector(fwd, -v1.dot(fwd));                       // the part of "toward the chaser" that is across our nose
        if (v1.lengthSq() < 1) v1.set(1, 0, 0).applyQuaternion(root.quaternion);
        v1.normalize();
        evadeFlip -= dt; if (evadeFlip <= 0) { evadeFlip = rand(1.2, 2); evadeSide = Math.random() < 0.8 ? 1 : -1; }   // mostly into it, sometimes a reversal
        desired.copy(fwd).multiplyScalar(0.15).addScaledVector(v1, evadeSide).normalize();
        // the chaser has slid out in front of us: done, go and attack it
        if (chased) { v2.copy(chaserPos).sub(root.position).normalize(); if (fwd.dot(v2) > 0.5) { timer = 0; } }
        return;
      }
      evadeFlip -= dt;
      if (evadeFlip <= 0) { evadeFlip = 0.7; evadeSide = -evadeSide; evadeAngle += rand(0.5, 1.5); }
      right.set(1, 0, 0).applyQuaternion(root.quaternion);
      up.set(0, 1, 0).applyQuaternion(root.quaternion);
      const from = chased ? chaserPos : p;
      desired.copy(fwd).multiplyScalar(0.25)
        .addScaledVector(right, Math.cos(evadeAngle) * evadeSide)
        .addScaledVector(up, Math.sin(evadeAngle))
        .addScaledVector(v1.copy(root.position).sub(from).normalize(), 0.4)
        .normalize();
      // Cover: if a wreck is close, break toward the far side of it (from the chaser's point of view).
      // The obstacle avoidance then makes it skim around the hull instead of through it.
      if (ctx.hulks && ctx.hulks.cover(root.position, 1200, coverC)) {
        coverP.copy(coverC).sub(from).normalize().multiplyScalar(60).add(coverC);
        v2.copy(coverP).sub(root.position).normalize();
        desired.multiplyScalar(0.45).addScaledVector(v2, 0.55).normalize();
      }
    }
  }

  // --- HUNTER personality: the test bot from scripts/sim/runMatch.mjs as an AI pilot ---
  // It aims at where its target WAS a moment ago (reaction lag), moved on by the speed it had then, plus the lead for the bolts.
  // Steering works a stick like yours (steerHunter): roll the target "overhead" and pull when it is well off the nose, fine pitch / yaw near it.
  const hist = [], hP = new THREE.Vector3(), hV = new THREE.Vector3(), hStick = { pitch: 0, yaw: 0, roll: 0 };
  let huntSpeed = 60;
  function hunterThink(dt, dist) {
    const H = AI.hunter;
    if (f.state !== 'hunt') { f.state = 'hunt'; hist.length = 0; }
    const now = ctx.elapsed || 0;
    hist.push({ t: now, who: tgt, p: tgt.position.clone(), v: tgt.velocity.clone() });
    while (hist.length > 2 && hist[1].t <= now - H.lag) hist.shift();
    const h = hist[0];
    if (h.who === tgt) { hP.copy(h.p).addScaledVector(h.v, now - h.t); hV.copy(h.v); } else { hP.copy(tgt.position); hV.copy(tgt.velocity); }
    if (solveLead(leadV, root.position, f.velocity, hP, hV, E.boltSpeed, E.boltLife) > 0) desired.copy(leadV).normalize();
    else desired.copy(hP).addScaledVector(hV, dist / E.boltSpeed).sub(root.position).normalize();
    // throttle like the bot: flat out when far (afterburner past boostAt), cruise in a fight, ease off when close
    const lo = E.minSpeed, hi = E.maxSpeed;
    huntSpeed = dist > H.farDist ? hi * (dist > H.boostAt ? E.boostMultiplier : 1) : dist < H.closeDist ? lo + (hi - lo) * H.closeThrottle : lo + (hi - lo) * H.fightThrottle;
    speedMode = 'hunt'; f.ctl.thrustX = f.ctl.thrustY = 0;
    if (f.drift) relight();
  }
  const sQ = new THREE.Quaternion(), sAx = new THREE.Vector3();
  function steerHunter(dt) {
    const H = AI.hunter, k = E.turnRate * skill().turn / 85 * turnMul(f.drift ? f.vel.length() : f.speed, E.minSpeed, E.maxSpeed);                     // its stick rates are yours in Rhythm mode (scaled for faster ship classes / normal pacing)
    v1.copy(desired).applyQuaternion(qTmp.copy(root.quaternion).invert());   // the wanted heading in the ship's own axes
    const off = Math.acos(clamp(-v1.z, -1, 1));
    let pitch = clamp(Math.atan2(v1.y, -v1.z) * 3, -1, 1), yaw = clamp(Math.atan2(v1.x, -v1.z) * 4, -1, 1), roll = 0;
    if (off > H.bankDeg * DEG) { roll = clamp(Math.atan2(v1.x, v1.y) * 1.5, -1, 1); if (v1.y < 0 && Math.abs(v1.x) < 0.3 * Math.abs(v1.y) && v1.z > -0.2) pitch = 1; }
    const e = 1 - Math.exp(-H.smoothing * dt);
    hStick.pitch += (pitch - hStick.pitch) * e; hStick.yaw += (yaw - hStick.yaw) * e; hStick.roll += (roll - hStick.roll) * e;
    sQ.setFromAxisAngle(sAx.set(1, 0, 0), hStick.pitch * H.pitchRate * k * DEG * dt); root.quaternion.multiply(sQ);
    sQ.setFromAxisAngle(sAx.set(0, 1, 0), -hStick.yaw * H.yawRate * k * DEG * dt); root.quaternion.multiply(sQ);
    sQ.setFromAxisAngle(sAx.set(0, 0, 1), -hStick.roll * H.rollRate * k * DEG * dt); root.quaternion.multiply(sQ);
    root.quaternion.normalize();
    angVel.set(0, 0, 0);
    bank += (0 - bank) * Math.min(1, dt * 5); body.rotation.z = -bank;   // (it really rolls now, so no fake banking)
  }

  // Behaviour cloning (scripts/clone-brain.mjs): what the net would see, and what the scripted pilot decided (before obstacle avoidance).
  const recLocal = new THREE.Vector3();
  function record(dist) {
    if (['leave', 'recharge', 'thread', 'siege'].includes(f.state)) return;   // (station navigation stays scripted)
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    bUp.set(0, 1, 0).applyQuaternion(root.quaternion); bRight.set(1, 0, 0).applyQuaternion(root.quaternion);
    bIn.tgt = tgt; bIn.dist = dist; bIn.shieldF = defenses.shield / defenses.maxShield; bIn.hullF = defenses.hull / defenses.maxHull;
    bIn.avoid = f.avoidUrgency || 0; bIn.drift = f.drift;
    const ck = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : null;
    const ph = ck ? (((ck.m - ck.t0) / ck.spb) % 1 + 1) % 1 : 0;
    bIn.beatSin = Math.sin(ph * Math.PI * 2); bIn.beatCos = Math.cos(ph * Math.PI * 2);
    const X = brainInputs(bIn);
    recLocal.copy(desired).applyQuaternion(qTmp.copy(root.quaternion).invert());
    const sp = speedTarget(dist), s01 = clamp((sp - E.minSpeed) / Math.max(1, E.maxSpeed * E.boostMultiplier - E.minSpeed), 0, 1);
    f.recorder(Array.from(X), [recLocal.x, recLocal.y, recLocal.z, s01 * 2 - 1, f.ctl.thrustX || 0, f.ctl.thrustY || 0, f.drift ? 1 : -1]);
  }

  // --- Neural-net pilot ---
  let brainSpeed = 60; const brainDir = new THREE.Vector3(), bUp = new THREE.Vector3(), bRight = new THREE.Vector3();
  const bIn = { pos: root.position, quat: root.quaternion, vel: f.velocity, fwd, up: bUp, right: bRight, tgt: null, aim, dist: 0, shieldF: 1, hullF: 1, beatSin: 0, beatCos: 1, avoid: 0, drift: false, desired };
  f.setBrain = (weights) => { f.brain = weights ? createNet(weights) : null; brainDir.set(0, 0, 0); };
  function brainThink(dt, dist, p) {
    if (f.state !== 'brain') { f.state = 'brain'; brainDir.copy(fwd); }
    bUp.set(0, 1, 0).applyQuaternion(root.quaternion); bRight.set(1, 0, 0).applyQuaternion(root.quaternion);
    bIn.tgt = tgt; bIn.dist = dist; bIn.shieldF = defenses.shield / defenses.maxShield; bIn.hullF = defenses.hull / defenses.maxHull;
    bIn.avoid = f.avoidUrgency || 0; bIn.drift = f.drift;
    const ck = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : null;
    const ph = ck ? (((ck.m - ck.t0) / ck.spb) % 1 + 1) % 1 : 0;
    bIn.beatSin = Math.sin(ph * Math.PI * 2); bIn.beatCos = Math.cos(ph * Math.PI * 2);
    const o = brainStep(f.brain, bIn);
    // a touch of smoothing so the blend of manoeuvres cannot make the nose twitch
    brainDir.lerp(desired, 1 - Math.exp(-dt / 0.1)).normalize(); desired.copy(brainDir);
    speedMode = 'brain'; brainSpeed = E.minSpeed + (E.maxSpeed * E.boostMultiplier - E.minSpeed) * o.speed01;   // (up to the afterburner)
    f.ctl.thrustX = Math.abs(o.thrustX) > 0.3 ? o.thrustX : 0; f.ctl.thrustY = Math.abs(o.thrustY) > 0.3 ? o.thrustY : 0;
    if (o.drift > 0 && !f.drift && E.hitRadius < 10 && f.speed > 50) { cutEngine(); f.stats.brainDrifts = (f.stats.brainDrifts || 0) + 1; }
    else if (o.drift < 0 && f.drift && relightSafe()) relight();
    const st = f.stats; st.mixN = (st.mixN || 0) + 1; ['lead', 'lag', 'brk', 'ext', 'up'].forEach((k, i) => { st['mix_' + k] = (st['mix_' + k] || 0) + o.mix[i]; });
  }

  // --- Smart pilot: cover, ambush, drift flips, arch threading, thruster jinks ---
  let flipTarget = null, coverThreat = null, hiddenT = 0, cvBrake = false;
  const relight = () => { if (f.drift) { f.drift = false; f.realigning = true; realignT = 0; f.speed = f.vel.length(); } };
  const cutEngine = () => { if (!f.drift) { f.drift = true; f.realigning = false; } };
  const enter = (state, t) => { f.state = state; timer = t; };
  function jink(dt, strength) { // small random thruster pushes (up / down / left / right) to spoil the other pilot's aim
    jinkClock -= dt;
    if (jinkClock <= 0) {
      jinkClock = AI.jinkInterval * rand(0.7, 1.3);
      const on = Math.random() < strength;
      f.ctl.thrustX = on ? (Math.random() < 0.5 ? -1 : 1) : 0;
      f.ctl.thrustY = on ? rand(-1, 1) : 0;
    }
  }
  const losBlocked = (a, b) => ctx.solids.segmentHit(a, b, null) >= 0;
  // Relighting swings the travel direction round to the nose over about a second, so only do it when the
  // path along the old velocity, along the nose and in between is clear for the next moment.
  let relightWait = 0, realignT = 0;
  function relightSafe() {
    const sp = Math.max(60, f.vel.length()), len = sp * 1.4;
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    v2.copy(f.vel).normalize();
    for (let k = 0; k < 3; k++) {
      v3.copy(v2).lerp(fwd, k * 0.5).normalize().multiplyScalar(len).add(root.position);
      if (ctx.solids.segmentHit(root.position, v3, null) >= 0) return false;
    }
    return true;
  }
  function endManoeuvre(cool = 1.2) {
    f.state = 'attack'; timer = 0; calm = cool; f.ctl.thrustX = f.ctl.thrustY = 0;
    if (f.drift) { if (relightSafe()) relight(); else relightWait = 2.5; }  // not safe yet: keep coasting, steering the nose clear
  }

  // Dive through the hole of a nearby arch (to shake a pursuer). Returns false if no arch is lined up. Also used by tests.
  f.startThread = (threat, kind, recharge = false) => {
    if (E.hitRadius > 10) return false;   // a corvette is too big for arches and station tunnels
    const T = AI.thread; rechargeAfter = recharge;
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    let ok = false, tunnel = false;
    if (kind !== 'arch' && (kind === 'tunnel' || Math.random() < 0.6)) { ok = findTunnel(ctx, root.position, fwd, recharge ? 1700 : T.tunnelRange, T.tunnelMin, archInfo, recharge); tunnel = ok; }
    if (!ok && kind !== 'tunnel') ok = findArch(ctx, root.position, fwd, T.range, T.minDist, archInfo);
    if (!ok) return false;
    if (!tunnel) archInfo.exit = T.entry * 0.6;
    wp[0].copy(archInfo.centre).addScaledVector(archInfo.axis, T.entry);
    wp[1].copy(archInfo.centre);
    wp[2].copy(archInfo.centre).addScaledVector(archInfo.axis, -T.entry);
    wpIdx = 0; enter('thread', tunnel ? 3 + (root.position.distanceTo(archInfo.centre) + archInfo.exit) / (T.speed * 0.8) : T.maxTime); threadCool = T.cooldown; f.stats.threads++; flipTarget = threat;
    return true;
  };

  // Head for the way out of the station (also used by tests). False if not inside it.
  f.startLeave = () => {
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    if (!stationExit(ctx, root.position, fwd, leaveInfo)) return false;
    enter('leave', 22); f.stats.leaves = (f.stats.leaves || 0) + 1; return true;
  };

  // SIEGE: the target has gone inside the station and stays out of my sight. Circling outside never finds it, so go to the mouth of one
  // of the tunnels, line up, and creep in with the guns on whatever shows; from the middle, run straight on out of the far side (turning
  // round in the hub scrapes the walls), and in again if it is still hiding. Every ship prefers a tunnel nobody else is using.
  let blindT = 0, blindClock = 0, siegeIn = false;
  const siegeWay = { centre: new THREE.Vector3(), axis: new THREE.Vector3() };
  function siege(dt, dist, p) {
    const S = AI.siege;
    if (f.state !== 'siege') {
      f.siegeAxis = null;
      if (!ctx.station || E.hitRadius > 10 || (blindClock -= dt) > 0) return false;
      blindClock = 0.5;
      const hidden = !['leave', 'recharge', 'thread', 'flee', 'cover'].includes(f.state) && !guardOf() && inStationVoid(ctx, tgt.position) && !inStationVoid(ctx, root.position) && losBlocked(root.position, tgt.position);
      blindT = hidden ? blindT + 0.5 : 0;
      if (blindT < S.after) return false;
      const taken = ctx.ships.filter((s) => s !== f && !s.dead && s.siegeAxis).map((s) => s.siegeAxis);
      if (!stationWay(ctx, root.position, taken, siegeWay)) { blindT = 0; return false; }
      f.siegeAxis = siegeWay.axis; siegeIn = false; blindT = 0;
      if (f.drift) relight();
      enter('siege', S.maxTime); f.stats.sieges = (f.stats.sieges || 0) + 1;
    }
    timer -= dt;
    tr.copy(root.position).sub(siegeWay.centre);
    const along = tr.dot(siegeWay.axis), lat = v1.copy(tr).addScaledVector(siegeWay.axis, -along).length();
    // out the far side, out of time, or it came out before I was in there
    if (along < -S.start + 60 || timer <= 0 || (along > S.mouth && !inStationVoid(ctx, tgt.position))) { f.siegeAxis = null; siegeIn = false; endManoeuvre(1); return false; }
    if (!siegeIn && along > S.mouth && lat < S.lined) { siegeIn = true; timer = S.maxTime; }
    if (siegeIn && along > S.mouth && lat > S.lined * 2) siegeIn = false;   // knocked off the line before the mouth: line up again
    f.ctl.thrustX = f.ctl.thrustY = 0;
    aimAt(tgt, dist, p, dt);
    if (!siegeIn) { desired.copy(siegeWay.centre).addScaledVector(siegeWay.axis, S.start).sub(root.position).normalize(); return true; }
    const seen = along > S.middle && lat < S.lined * 0.7 && !losBlocked(root.position, tgt.position);
    if (seen) desired.copy(aim).sub(root.position).normalize();
    else { carrot.copy(siegeWay.centre).addScaledVector(siegeWay.axis, along - clamp(lat * 2, 60, 160)); desired.copy(carrot).sub(root.position).normalize(); }
    speedMode = along > -S.middle || lat > S.lined ? 'siege' : 'thread'; skipAvoid = Math.abs(along) < S.mouth + 40;
    return true;
  }
  // CIRCLE BREAKER (CONFIG.ai.circle): it has turned right round close to its target and still has no shot (whether you are circling too or sitting
  // behind it makes no difference). It adds up how far it has turned since its nose was last on the target; at about one full turn, either
  //   'circle'  a short burst of afterburner to get clear, then cut the engine, slide out of the circle on the thrusters and swing the nose round to shoot back on the drift, or
  //   'back'    brake into reverse with the nose on the target, so that it overshoots (also when someone sits close on its tail).
  // Works for the Ace and the Hunter. Returns true while it is flying one of them.
  let circleDeg = 0, circleOn = 0, circleGoal = AI.circle.turnDeg, trickCool = 0, tailClock = 0, burstT = 0, trickTgt = null;
  const goalDeg = () => AI.circle.turnDeg * (AI.circle.byLevel[(f.level || 3) - 1] || 1) * rand(1 - AI.circle.vary, 1 + AI.circle.vary);   // how far it turns before it has had enough
  const circleFwd = new THREE.Vector3(0, 0, -1);
  const canCircle = () => !possess && E.hitRadius < 10 && !f.brain && !f.route && !confined;
  // Nothing solid (or burning) in the space behind it, straight back and a little to each side?
  function clearBehind(metres) {
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    for (let k = -1; k <= 1; k++) {
      v3.set(1, 0, 0).applyQuaternion(root.quaternion).multiplyScalar(k * 25).add(root.position).addScaledVector(fwd, -metres);
      if (ctx.solids && losBlocked(root.position, v3)) return false;
      if (ctx.planet && ctx.planet.altitude(v3) < ctx.planet.entryAlt + 120) return false;
    }
    return true;
  }
  function startTrick(kind, who) {
    const C = AI.circle;
    circleDeg = 0; circleGoal = goalDeg(); trickTgt = who;
    if (kind === 'back') { if (f.drift) relight(); enter('back', C.reverse.time); f.stats.backs = (f.stats.backs || 0) + 1; }
    else { burstT = C.burst; if (!(burstT > 0) || f.drift) { burstT = 0; cutEngine(); } enter('circle', C.time + burstT); f.stats.circleDrifts = (f.stats.circleDrifts || 0) + 1; }
  }
  f.startTrick = startTrick;   // (also used by tests)
  // Dodging the shot that is sure to come while it breaks away. You fire on the beat and lead it by how it moves at that moment, so it holds the
  // thrusters flat out across your line of fire and throws them the other way right after every beat (every 0.6 s without the music).
  let dodgeBeat = null, dodgeAng = 0, dodgeT = 0; const dodgeA = new THREE.Vector3(), dodgeB = new THREE.Vector3();
  function dodge(dt, who) {
    dodgeT -= dt;
    const ck = ctx.rhythm && ctx.rhythm.started ? ctx.rhythm.clock() : null, beat = ck ? Math.floor((ck.m - ck.t0) / ck.spb) : null;
    if (ck ? beat !== dodgeBeat : dodgeT <= 0) { dodgeBeat = beat; dodgeT = 0.6; dodgeAng += Math.PI + rand(-0.8, 0.8); }
    dodgeA.copy(who.position).sub(root.position).normalize();                       // the line of fire
    dodgeB.set(0, 1, 0).applyQuaternion(root.quaternion).cross(dodgeA);
    if (dodgeB.lengthSq() < 0.01) dodgeB.set(1, 0, 0).applyQuaternion(root.quaternion).cross(dodgeA);
    dodgeB.normalize().applyAxisAngle(dodgeA, dodgeAng).applyQuaternion(qTmp.copy(root.quaternion).invert());
    const m = Math.max(Math.abs(dodgeB.x), Math.abs(dodgeB.y), 0.3);
    f.ctl.thrustX = clamp(dodgeB.x / m, -1, 1); f.ctl.thrustY = clamp(dodgeB.y / m, -1, 1);
  }
  function breakCircle(dt, dist, p, chased) {
    const C = AI.circle;
    if (f.state !== 'circle' && f.state !== 'back') {
      trickCool -= dt;
      confined = inStationVoid(ctx, root.position);
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
      const step = Math.acos(clamp(fwd.dot(circleFwd), -1, 1)) / DEG; circleFwd.copy(fwd);
      if (!canCircle() || isBig(tgt.cls)) { circleDeg = 0; return false; }
      v1.copy(p).sub(root.position).normalize();
      if (dist > C.range) circleDeg = Math.max(0, circleDeg - 90 * dt);
      else if (fwd.dot(v1) > Math.cos(C.shotDeg * DEG)) { circleOn += dt; if (circleOn > C.shotTime) circleDeg = 0; }   // it has its shot: not stuck
      else { circleOn = 0; circleDeg += step; }
      const free = f.state === 'attack' || f.state === 'extend' || f.state === 'evade' || f.state === 'hunt';
      if (!free || !C.on || trickCool > 0 || f.drift) return false;
      if (circleDeg > circleGoal) startTrick(Math.random() < C.reverseChance && clearBehind(C.reverse.clear) ? 'back' : 'circle', tgt);
      else if (chased && tailTimer > C.tailAfter && chaserShip && !isBig(chaserShip.cls) && (tailClock -= dt) <= 0) {
        tailClock = 0.5;
        if (chaserPos.distanceTo(root.position) < C.tailRange && Math.random() < C.tailChance && clearBehind(C.reverse.clear)) startTrick('back', chaserShip);
      }
      if (f.state !== 'circle' && f.state !== 'back') return false;
    }
    timer -= dt;
    const who = trickTgt;
    if (timer <= 0 || !who || who.dead) { trickCool = C.cooldown; endManoeuvre(1); return false; }
    aimAt(who, who.position.distanceTo(root.position), who.position, dt);
    desired.copy(aim).sub(root.position).normalize();
    if (f.state === 'back') { speedMode = 'back'; skipAvoid = true; if (C.dodge) dodge(dt, who); else jink(dt, 0.6); return true; }   // (it checked behind; move() stops it if something turns up)
    if (burstT > 0) {   // straight out of the circle first, the way it is already flying, with the afterburner on
      burstT -= dt; if (burstT <= 0) cutEngine();
      else { fwd.set(0, 0, -1).applyQuaternion(root.quaternion); desired.copy(fwd); speedMode = 'burst'; }
    }
    if (C.dodge) dodge(dt, who);
    else if (timer > C.time - C.slideSeconds) {   // out of the circle first, on the thrusters
      v1.copy(root.position).sub(who.position).normalize().applyQuaternion(qTmp.copy(root.quaternion).invert());
      f.ctl.thrustX = clamp(v1.x * 2, -1, 1); f.ctl.thrustY = clamp(v1.y * 2, -1, 1);
    } else jink(dt, 0.8);
    return true;
  }
  function smartStates(dt, dist, p, chased) {
    const C = AI.cover, F = AI.flip, T = AI.thread;
    coverCool -= dt; rechargeCool -= dt; leaveCool -= dt; fleeCool -= dt;
    confined = inStationVoid(ctx, root.position);   // (really inside: the hub or a tunnel, not just close to the outside walls)
    // Pinned against a wall (barely moving while everything is blocked): a burst from the side thrusters shoves it off and swings the nose out.
    stuckT = (Math.abs(f.speed) < 8 && ((f.avoidUrgency || 0) > 0.8 || skipAvoid) && wallK > 0 && !f.drift) ? stuckT + dt : 0;
    if (stuckT > 0.6) {
      stuckT = 0; f.stats.unstuck = (f.stats.unstuck || 0) + 1;
      root.position.addScaledVector(wallN, 7);
      m4.lookAt(ZERO, desired, up.set(0, 1, 0).applyQuaternion(root.quaternion));
      qTarget.setFromRotationMatrix(m4); root.quaternion.slerp(qTarget, 0.7);
      f.speed = Math.max(f.speed, 38); f.vel.set(0, 0, -f.speed).applyQuaternion(root.quaternion); f.velocity.copy(f.vel); f.nudge.set(0, 0, 0);
    }
    confinedT = confined && f.state !== 'leave' && f.state !== 'recharge' && f.state !== 'thread' ? confinedT + dt : 0; threadCool -= dt; flipCool -= dt; decideClock -= dt;
    const st = f.state;
    // 1) decide whether to start a manoeuvre
    if ((st === 'attack' || st === 'extend' || st === 'evade') && decideClock <= 0) {
      decideClock = 0.35;
      const underFire = f.hitAge < C.hitWindow;
      const pressured = (chased && tailTimer > 0.4) || underFire;
      const threat = chased ? chaserShip : (f.lastHitBy && !f.lastHitBy.dead && f.hitAge < 3 ? f.lastHitBy : tgt);
      const td = threat ? threat.position.distanceTo(root.position) : 0;
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
      const weak = defenses.hull < defenses.maxHull * (E.fleeHullFrac ?? CONFIG.ai.fleeHullFrac);   // nearly dead (faction flavour: the Syndicate runs early, the Choir never): no more fighting until the shields are back
      if (weak && defenses.shield < defenses.maxShield * 0.15 && !confined && tgt && fleeCool <= 0 && E.hitRadius < 10 && !(chased && td < AI.fleeChaseRange)) {
        if (!(rechargeCool <= 0 && f.startThread(threat || tgt, 'tunnel', true))) { enter('flee', 45); fleeFrom = threat || tgt; }
        f.stats.flees = (f.stats.flees || 0) + 1; fleeCool = 6;
      } else if (confined && leaveCool <= 0 && (((pressured || defenses.shield < defenses.maxShield * 0.5 || defenses.hull < defenses.maxHull * 0.6) && f.hitAge < 6) || confinedT > 2.5) && stationExit(ctx, root.position, fwd, leaveInfo)) {
        enter('leave', 22); f.stats.leaves = (f.stats.leaves || 0) + 1;
      } else if (defenses.shield < defenses.maxShield * 0.5 && rechargeCool <= 0 && threat && (pressured || f.hitAge < 8) && f.startThread(threat, 'tunnel', true)) {
        f.stats.rechargeRuns = (f.stats.rechargeRuns || 0) + 1; rechargeCool = 20;
      } else if (pressured && threat) {
        if (threadCool <= 0 && Math.random() < T.chance && f.startThread(threat)) {
          // diving through an arch (see startThread)
        } else if (coverCool <= 0 && E.hitRadius < 10 && defenses.shield < defenses.maxShield * C.shieldFrac && findHide(ctx, root.position, fwd, threat.position, C.maxDist, hideP)) {
          enter('cover', C.maxTime); coverCool = C.cooldown; f.stats.covers++; coverThreat = threat; hiddenT = 0;
        } else if (flipCool <= 0 && E.hitRadius < 10 && chased && td > F.minDist && td < F.maxDist && f.speed > F.minSpeed && Math.random() < F.chance) {
          cutEngine(); enter('flip', F.time); flipCool = F.cooldown; flipTarget = chaserShip; f.stats.flips++;
        }
      } else if (st === 'attack' && F.behindChance > 0 && tgt && E.hitRadius < 10 && flipCool <= 0 && dist > F.behindMin && dist < F.maxDist && f.speed > F.minSpeed && (v1.copy(tgt.position).sub(root.position).normalize(), fwd.dot(v1) < Math.cos(F.behindDeg * DEG)) && Math.random() < F.behindChance) {
        // It has overshot, or the target is far off its nose: cut the engine and swing round on the drift to shoot back instead of the long turn.
        cutEngine(); enter('flip', F.time); flipCool = F.cooldown; flipTarget = tgt; f.stats.flips++; f.stats.flipsBehind = (f.stats.flipsBehind || 0) + 1;
      } else if (st === 'extend' && tgt && flipCool <= 0 && dist > F.minDist && dist < F.maxDist && f.speed > F.minSpeed) {
        // Just flew past the target: flip round on the drift and shoot back along the path.
        v1.copy(tgt.position).sub(root.position).normalize();
        if (fwd.dot(v1) < 0.2 && Math.random() < F.chance) { cutEngine(); enter('flip', F.time); flipCool = F.cooldown; flipTarget = tgt; f.stats.flips++; }
      }
    }
    // 2) run the manoeuvre
    switch (f.state) {
      case 'cover': {
        timer -= dt;
        const dh = hideP.distanceTo(root.position);
        const hid = coverThreat && !coverThreat.dead && losBlocked(coverThreat.position, root.position);
        hiddenT = hid ? hiddenT + dt : 0;
        if (!coverThreat || coverThreat.dead || timer <= 0) { f.stats.coverFail = (f.stats.coverFail || 0) + 1; f.stats.coverFailDist = (f.stats.coverFailDist || 0) + dh; endManoeuvre(1); break; }
        if (dh < C.arriveDist || hiddenT > 0.6) {
          f.stats.coverReached++; f.stats.ambushes++;
          cutEngine(); enter('ambush', rand(C.ambushMin, C.ambushMax));
          break;
        }
        desired.copy(hideP).sub(root.position).normalize();
        speedMode = 'cover'; jink(dt, 1);
        return true;
      }
      case 'ambush': {
        timer -= dt;
        if (timer <= 0 || !tgt || (f.hitAge < 0.25 && !losBlocked(coverThreat ? coverThreat.position : tgt.position, root.position))) { endManoeuvre(0.8); break; }
        aimAt(tgt, dist, p, dt);
        desired.copy(aim).sub(root.position).normalize();
        jink(dt, 0.4);
        return true;
      }
      case 'flip': {
        timer -= dt;
        const who = flipTarget;
        if (!who || who.dead) { endManoeuvre(); break; }
        const wd = who.position.distanceTo(root.position);
        if (timer <= 0 || wd < 70 || f.speed < 50) { endManoeuvre(); break; }
        aimAt(who, wd, who.position, dt);
        desired.copy(aim).sub(root.position).normalize();
        jink(dt, 0.8);
        return true;
      }
      case 'flee': {
        // Run from the fight until the shields are back, then turn and fight again.
        timer -= dt; f.stats.fleeTime = (f.stats.fleeTime || 0) + dt;
        if (timer <= 0 || defenses.shield >= defenses.maxShield * CONFIG.ai.fleeBackFrac || !fleeFrom || fleeFrom.dead) { endManoeuvre(1); break; }
        tr.copy(root.position).sub(fleeFrom.position); const fd = tr.length();
        if (chased && chaserPos.distanceTo(root.position) < AI.fleeChaseRange) { f.stats.fleeTurns = (f.stats.fleeTurns || 0) + 1; fleeCool = 8; endManoeuvre(0); break; }   // caught: running is suicide, turn and fight
        tr.normalize();
        if (ctx.station && fd < 1500) {     // if the station is near, the tunnels are the best place to go
          fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
          if (rechargeCool <= 0 && f.startThread(fleeFrom, 'tunnel', true)) { rechargeCool = 10; break; }
        }
        // away from them, with a little weave so they cannot line up a shot
        jinkClockF -= dt; if (jinkClockF <= 0) { jinkClockF = rand(0.6, 1.2); jinkSide = -jinkSide; }
        desired.copy(tr).addScaledVector(cU2.set(0, 1, 0).applyQuaternion(root.quaternion), 0.25 * jinkSide).addScaledVector(cR2.set(1, 0, 0).applyQuaternion(root.quaternion), 0.35 * jinkSide).normalize();
        speedMode = 'cover';
        return true;
      }
      case 'leave': {
        // Run out of the station along the tunnel we are in (or the one we point at best from the hub).
        timer -= dt;
        tr.copy(root.position).sub(leaveInfo.centre);
        const al = tr.dot(leaveInfo.axis);
        if (timer <= 0 || al > 560) { if (al > 560) f.stats.leaveDone = (f.stats.leaveDone || 0) + 1; leaveCool = 12; endManoeuvre(1.5); break; }
        if (leaveInfo.radial) {      // not in the hub or a tunnel (alongside the walls): straight away from the middle
          desired.copy(tr).normalize(); speedMode = 'tight'; skipAvoid = false;
          if (tr.length() > 520) { f.stats.leaveDone = (f.stats.leaveDone || 0) + 1; leaveCool = 12; endManoeuvre(1.5); break; }
          return true;
        }
        const lat = v1.copy(tr).addScaledVector(leaveInfo.axis, -al).length();
        const reach = (92 - al) * 0.5 + 12;     // how far off the axis it can still be and make the opening
        if (al < 92 && lat > reach) carrot.copy(leaveInfo.centre).addScaledVector(leaveInfo.axis, Math.min(al - 40, 0));   // too far off: swing back through the middle and come at it again
        else carrot.copy(leaveInfo.centre).addScaledVector(leaveInfo.axis, Math.max(al, 0) + clamp(lat * 1.0, 28, 140));   // close in on the axis while moving along it
        desired.copy(carrot).sub(root.position).normalize();
        speedMode = (al > 440 || (al > 110 && lat < 22)) ? 'thread' : 'tight';   // flat out once it is lined up in the tunnel
        skipAvoid = al > 80 && lat < 55;        // in the opening or tunnel: the walls are the road, just steer for the axis   // straight down the tunnel: nothing to dodge
        return true;
      }
      case 'recharge': {
        if (f.hitAge < 0.3 && stationExit(ctx, root.position, fwd.set(0, 0, -1).applyQuaternion(root.quaternion), leaveInfo)) { enter('leave', 22); break; }
        // Loiter in the station hub until the shields are back (or someone finds us).
        timer -= dt; f.stats.rechargeTime = (f.stats.rechargeTime || 0) + dt;
        if (timer <= 0 || defenses.shield >= defenses.maxShield * 0.85) { endManoeuvre(1); break; }
        // orbit the middle of the hub, well inside the four columns, at a crawl
        tr.copy(root.position).sub(archInfo.centre); const rr = tr.length(); tr.y = 0 * tr.y;
        v1.set(-tr.z, 0, tr.x); if (v1.lengthSq() < 1) v1.set(1, 0, 0); v1.normalize();
        v2.copy(archInfo.centre).sub(root.position).normalize().multiplyScalar(Math.max(-1, Math.min(1, (rr - 28) / 30)));
        desired.copy(v1).add(v2).normalize();
        speedMode = 'loiter';
        return true;
      }
      case 'thread': {
        timer -= dt;
        if (timer <= 0) { endManoeuvre(2); break; }
        tr.copy(root.position).sub(archInfo.centre);
        const along = tr.dot(archInfo.axis);                 // + = still on the side we came from
        if (rechargeAfter && along < 40) { rechargeAfter = false; enter('recharge', 30); break; }   // inside the hub: stop and hide
        if (along < -archInfo.exit) {                        // out the other side
          f.stats.threadsDone++;
          const who = flipTarget;
          if (who && !who.dead && who.position.distanceTo(root.position) < 700 && f.speed > F.minSpeed) { cutEngine(); enter('flip', F.time); flipCool = F.cooldown; f.stats.flips++; }
          else endManoeuvre(2);
          break;
        }
        let tunLat = 0;
        if (archInfo.scale === 0 && along > 10) {
          // A station tunnel: close in on its axis while moving along it, so we arrive lined up. Too far off to make the mouth: give up and try again later.
          tunLat = v1.copy(tr).addScaledVector(archInfo.axis, -along).length();
          if (along > 480 && tunLat > (along - 480) * 0.55 + 35) { rechargeAfter = false; threadCool = 2; endManoeuvre(1); break; }
          carrot.copy(archInfo.centre).addScaledVector(archInfo.axis, Math.max(0, along - clamp(tunLat * 1.1, 70, 300)));
        } else if (along > 10) carrot.copy(archInfo.centre).addScaledVector(archInfo.axis, Math.max(0, along * 0.5 - 30));
        else carrot.copy(archInfo.centre).addScaledVector(archInfo.axis, -Math.max(T.entry, archInfo.exit + 60));
        desired.copy(carrot).sub(root.position).normalize();
        speedMode = (rechargeAfter && along < 380) ? 'loiter' : 'thread'; skipAvoid = archInfo.scale > 0 || (along < 540 && tunLat < 60); // (a tunnel run keeps its normal avoidance until it is lined up at the mouth)
        return true;
      }
    }
    if (f.state === 'extend') f.ctl.thrustX = f.ctl.thrustY = 0;
    else if (f.state === 'attack') {
      // Strafe with the thrusters when close, or when the target's nose is on me.
      const S = AI.strafe;
      tf.set(0, 0, -1).applyQuaternion(tgt.quaternion);
      v1.copy(root.position).sub(tgt.position).normalize();
      const aimedAt = dist < S.aimedRange && tf.dot(v1) > Math.cos(S.aimedConeDeg * DEG);
      if ((dist < S.range || aimedAt) && (f.avoidUrgency || 0) < 0.25) jink(dt, aimedAt && dist < S.range ? 1 : 0.8);
      else f.ctl.thrustX = f.ctl.thrustY = 0;
    }
    return false;
  }

  // Nothing to fight (the other side is all down): the wingman tucks in beside you, a foe cruises on.
  function idle(dt) {
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    f.state = 'attack';
    if (f.order) { relight(); f.ctl.thrustX = f.ctl.thrustY = 0; }   // (the fight is over: engine back on, no more jinking)
    const G = guardOf(), onWing = !!G && f.guardClose;
    if (isAlly) {
      const n = onWing ? f.wingSlot || 0 : 0, side = (n % 2 ? -1 : 1) * (1 + (n >> 1)) * (isBig(f.cls) ? AI.escort.bigWingMul : 1);   // (several on your wing: either side, then further out)
      v1.set(CONFIG.ally.formationX * side, CONFIG.ally.formationY, -CONFIG.ally.formationZ).applyQuaternion(ctx.ship.quaternion).add(ctx.ship.position);
      desired.copy(v1).sub(root.position);
      const d = desired.length();
      desired.normalize();
      f.idleSpeed = clamp(ctx.flight.state.speed + (d - 20) * 0.5, 60, E.maxSpeed);
      if (onWing && d > AI.escort.catchUp) f.idleSpeed = E.maxSpeed * E.boostMultiplier;   // left behind: burn to catch up
    } else { desired.copy(fwd); f.idleSpeed = E.cruiseSpeed; }
    if (G && !onWing) {   // nothing to fight near what I guard: circle it (an escort close round its ship, a capital ship wide round its post)
      const ES = AI.escort, R = G.anchor ? ES.anchorOrbit : ES.orbit;
      v1.copy(root.position).sub(G.position);
      const d = Math.max(1, v1.length()); v1.divideScalar(d);
      up.set(0, 1, 0); if (G.quaternion) up.applyQuaternion(G.quaternion);
      v2.crossVectors(up, v1); if (v2.lengthSq() < 0.01) v2.set(1, 0, 0); v2.normalize();
      if (v2.dot(fwd) < 0) v2.negate();                        // keep circling the way I already face
      desired.copy(v2).addScaledVector(v1, clamp((R - d) / R, -2.5, 1)).normalize();
      f.idleSpeed = d > R * 2 ? E.maxSpeed : G.anchor ? E.minSpeed : clamp((G.speed || E.cruiseSpeed) + 25, E.minSpeed, E.cruiseSpeed);
    }
  }

  // Keep clear of ships that are not the one being chased: push the heading away from any that is close.
  function separate() {
    for (const s of ctx.ships) {
      if (s === f || s === tgt || s.dead) continue;
      if (f.inFormation && s.faction === f.faction && s.team === f.team) continue;   // (flying in formation: close on purpose)
      v1.copy(root.position).sub(s.position);
      const d = v1.length();
      if (d > AI.separation || d < 1e-3) continue;
      desired.addScaledVector(v1.divideScalar(d), (1 - d / AI.separation) * 1.5);
    }
    desired.normalize();
  }

  // Look ahead along the flight path with five "feelers" (one straight ahead and four spread
  // around the ship's width). If anything solid (rock, debris, wreck) is in the way, slide the
  // desired heading along the surface it would hit, harder the closer it is.
  const avoidN = new THREE.Vector3(), acc = new THREE.Vector3(), slide = new THREE.Vector3(), a0 = new THREE.Vector3(), b0 = new THREE.Vector3();
  const OFFSETS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
  let sideSign = 1;
  function avoidObstacles() {
    if (!ctx.solids || skipAvoid) return;
    const A = CONFIG.asteroids;
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    right.set(1, 0, 0).applyQuaternion(root.quaternion);
    up.set(0, 1, 0).applyQuaternion(root.quaternion);
    const look = (f.smart ? f.velocity.length() : f.speed) * A.avoidSeconds * (f.smart ? AI.avoidLook : 1), w = (E.hitRadius + A.avoidMargin) * avoidWidth;
    const feelDir = f.smart && f.velocity.lengthSq() > 100 ? v3.copy(f.velocity).normalize() : fwd; // feel along the real path (it differs from the nose in drift / after a relight)
    let worst = 0;
    acc.set(0, 0, 0);
    for (const [ox, oy] of OFFSETS) {
      a0.copy(root.position).addScaledVector(right, ox * w).addScaledVector(up, oy * w);
      b0.copy(a0).addScaledVector(feelDir, look);
      const u = ctx.solids.segmentHit(a0, b0, avoidN);
      if (u < 0) continue;
      const urgency = 1 - u;
      worst = Math.max(worst, urgency);
      acc.addScaledVector(avoidN, urgency);
    }
    f.avoidUrgency = worst;
    if (worst <= 0) return;
    acc.normalize();
    // Slide along the surface: keep the part of the wanted heading that does not go into it.
    slide.copy(desired).addScaledVector(acc, -desired.dot(acc));
    if (slide.lengthSq() < 0.09) { slide.copy(right).multiplyScalar(sideSign); } // head-on: pick a side
    else sideSign = Math.sign(slide.dot(right)) || sideSign;
    slide.normalize().addScaledVector(acc, 0.4);
    const k = Math.min(1, worst * (f.smart ? AI.avoidGain : 2.2));
    desired.multiplyScalar(1 - k).addScaledVector(slide, k).addScaledVector(fwd, 0.15 * k).normalize();
  }

  // Smart avoidance: if the wanted heading would hit something, test a fan of other headings (each with five
  // feelers across the ship's width) and take the least-turned one that is clear. Done at 20 Hz and cached.
  // The fan search itself is probeAvoid() (avoidProbe.js): on another CPU core when the avoid worker runs (ctx.avoid,
  // avoidService.js), the answer then lands a frame or two later; otherwise right here, at once.
  const cR = new THREE.Vector3(), cU = new THREE.Vector3(), wantDir = new THREE.Vector3(), cFwd = new THREE.Vector3(), pcH0 = new THREE.Vector3();
  let avoidClock = Math.random() * 0.05, avoidHeld = false;   // (a random start, so the pilots' 20 Hz avoidance checks land on different frames)
  let pcSpd = 60, pcOmega = 1.5;
  const probeIn = { pos: [0, 0, 0], fwd: [0, 0, 0], right: [0, 0, 0], up: [0, 0, 0], h0: [0, 0, 0], spd: 0, omega: 0, want: [0, 0, 0], look: 0, need: 0, w0: 0, fans: null, pathTurn: false, heldBefore: false, choice: [0, 0, 0] };
  const probeOut = { urgency: 0, held: false, choice: [0, 0, 0] };
  const onProbe = (r) => { f.avoidUrgency = r.urgency; avoidHeld = r.held; if (r.held) avoidChoice.fromArray(r.choice); };
  function fillProbe(look, need, w0) {
    root.position.toArray(probeIn.pos); cFwd.toArray(probeIn.fwd); cR.toArray(probeIn.right); cU.toArray(probeIn.up); pcH0.toArray(probeIn.h0);
    probeIn.spd = pcSpd; probeIn.omega = pcOmega; wantDir.toArray(probeIn.want);
    probeIn.look = look; probeIn.need = need; probeIn.w0 = w0; probeIn.fans = AI.marginFans || [1, 0.4]; probeIn.pathTurn = !!AI.pathTurn;
    probeIn.heldBefore = avoidHeld; avoidChoice.toArray(probeIn.choice);
  }
  // Sets up the ship's own frame and the numbers pathClear() needs: where it is heading now and how fast it can swing round.
  function setupPath() {
    cFwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    cR.set(1, 0, 0).applyQuaternion(root.quaternion);
    cU.set(0, 1, 0).applyQuaternion(root.quaternion);
    pcSpd = Math.max(f.drift ? f.vel.length() : f.speed, 30);
    if (f.drift && f.vel.lengthSq() > 100) pcH0.copy(f.vel).normalize(); else pcH0.copy(cFwd);
    pcOmega = AI.pathTurn && !f.drift ? E.turnRate * skill().turn * turnMul(f.speed, E.minSpeed, E.maxSpeed) * AI.axisRatio.yaw * AI.pathTurn * DEG : 0;
  }
  // Avoidance is off while it runs a tunnel or an arch (the walls are the road), but it must still not scrape them: near a surface, fire the
  // side thrusters away from it and slide the heading along it. (A ship pinned at 1 m/s in a tunnel mouth used to crash 25 times in a row.)
  let wgClock = 0;
  function wallGuard(dt) {
    wgClock -= dt;
    if (wgClock <= 0) {
      wgClock = 0.05; wallK = 0;
      if (ctx.solids && !f.drift && ctx.solids.contact(root.position, E.hitRadius + 22, wallHit)) {
        wallK = clamp(wallHit.depth / 14, 0, 1.4); wallN.copy(wallHit.normal);
        cR.set(1, 0, 0).applyQuaternion(root.quaternion); cU.set(0, 1, 0).applyQuaternion(root.quaternion);
        const kT = clamp(wallHit.depth / 12, 0, 1), tx = wallN.dot(cR) * kT, ty = wallN.dot(cU) * kT;
        if (AI.wallThrustRange > 0) { if (Math.abs(tx) > 0.25) f.ctl.thrustX = Math.sign(tx); if (Math.abs(ty) > 0.25) f.ctl.thrustY = Math.sign(ty); }
        f.stats.wallGuard = (f.stats.wallGuard || 0) + 0.05;
      }
    }
    if (wallK > 0) { desired.addScaledVector(wallN, wallK * 0.6); const d0 = desired.dot(wallN); if (d0 < 0) desired.addScaledVector(wallN, -d0); desired.normalize(); }
  }
  function avoidSmart(dt) {
    if (!ctx.solids) return;
    avoidClock -= dt;
    if (avoidClock <= 0) {
      avoidClock = 0.05;
      const A = CONFIG.asteroids;
      setupPath();
      const spd = Math.max(f.velocity.length(), 60);
      let look = clamp(spd * A.avoidSeconds * AI.avoidLook, 150, 750), need = Math.min(look, spd * AI.avoidNeed);
      if (confined) { look = Math.min(look, 130); need = Math.min(need, Math.max(45, spd * 0.9)); }   // inside the station: only the next few metres matter
      const w0 = (E.hitRadius + A.avoidMargin) * avoidWidth * 0.8;
      wantDir.copy(desired);

      // Hugging a wall? Every feeler starts inside its margin, so nothing looks clear: push the wanted heading off the surface first.
      wallK = 0;
      if (ctx.solids.contact(root.position, E.hitRadius + 20, wallHit)) {
        wallK = clamp(wallHit.depth / 14, 0, 1.4); wallN.copy(wallHit.normal);
        wantDir.addScaledVector(wallN, wallK * 1.2).normalize();
      }
      // Close to a surface: fire the side / up-down thrusters away from it. Turning takes time, a thruster shove is instant.
      if (AI.wallThrustRange > 0 && !f.drift && ctx.solids.contact(root.position, E.hitRadius + AI.wallThrustRange, thrHit)) {
        const kT = clamp(thrHit.depth / (AI.wallThrustRange * 0.6), 0, 1);
        const tx = thrHit.normal.dot(cR) * kT, ty = thrHit.normal.dot(cU) * kT;
        if (Math.abs(tx) > 0.25 || Math.abs(ty) > 0.25) { f.ctl.thrustX = Math.abs(tx) > 0.25 ? Math.sign(tx) : 0; f.ctl.thrustY = Math.abs(ty) > 0.25 ? Math.sign(ty) : 0; f.stats.wallThrust = (f.stats.wallThrust || 0) + 0.05; }
      }
      fillProbe(look, need, w0);
      if (!(ctx.avoid && ctx.avoid.request(probeIn, onProbe))) onProbe(probeAvoid(ctx.solids, probeIn, probeOut));
    }
    if (avoidHeld) { desired.copy(avoidChoice); if (wallK > 0) desired.addScaledVector(wallN, wallK * 0.8).normalize(); }
  }
  // --- SWIVEL: a big ship with an enemy in its blind spot (CONFIG.swivel) ---
  // It cannot out-turn a fighter with its nose, so it looks for the smallest change of attitude (pitch, yaw, roll or a mix) that lets
  // its turrets see the enemy, and turns to that. Fills `desired` and swUp (which way its roof should point); steerSmart rolls to swUp.
  const swUp = new THREE.Vector3(), swQ = new THREE.Quaternion(), swTry = new THREE.Quaternion(), swInv = new THREE.Quaternion(), swTurn = new THREE.Quaternion(), swTo = new THREE.Vector3(), swDir = new THREE.Vector3();
  let swOn = false, swBad = 0, swGood = 0, swPick = 0; const swWay = new THREE.Vector3();
  const swiveller = () => turretSys && isBig(f.cls) && !f.route && !f.goto && !(CONFIG.classes.list[f.cls] || {}).npcOnly;
  // where ship s will be, `sec` seconds on, as a direction in the frame of attitude q
  const seenFrom = (s, q, sec) => swDir.copy(s.position).sub(root.position).addScaledVector(s.velocity, sec).addScaledVector(f.velocity, -sec).normalize().applyQuaternion(swInv.copy(q).invert());
  function pickAttitude(foe) {
    const W = CONFIG.swivel, others = ctx.ships.filter((s) => s !== foe && s !== f && !s.dead && !s.unseen && s.team !== f.team && s.position.distanceTo(root.position) < W.range);
    let best = -Infinity;
    const spin = swTo.copy(swWay).applyQuaternion(swInv.copy(root.quaternion).invert());   // the way it means to go on turning, in its own frame
    for (const [axis, deg] of SWIVELS) {
      swTry.copy(root.quaternion).multiply(swTurn.setFromAxisAngle(axis, deg * DEG));
      let score = turretSys.coverage(seenFrom(foe, swTry, W.lookAhead)) - W.turnCost * Math.abs(deg) / 180 + W.keepOn * spin.dot(axis) * Math.sign(deg);
      for (const s of others) score += W.othersWeight / others.length * turretSys.coverage(seenFrom(s, swTry, W.lookAhead));
      if (score > best) { best = score; swQ.copy(swTry); }
    }
  }
  function swivel(dt) {
    const W = CONFIG.swivel;
    const hitter = f.hitAge < W.hitMemory && f.lastHitBy && !f.lastHitBy.dead && f.lastHitBy.team !== f.team ? f.lastHitBy : null;
    const foe = [hitter, tgt].find((s) => s && s.position && s.velocity && s.position.distanceTo(root.position) < W.range);
    if (!W.enabled || !foe) { swOn = false; swBad = swGood = 0; return; }
    const cov = turretSys.coverage(seenFrom(foe, root.quaternion, 0));
    swBad = cov < W.startBelow ? swBad + dt : 0;
    swGood = cov >= W.stopAbove ? swGood + dt : 0;
    if (!swOn && swBad > W.startAfter) { swOn = true; swPick = 0; }
    if (swOn && swGood > W.stopAfter) swOn = false;
    if (!swOn) return;
    f.stats.swivel = (f.stats.swivel || 0) + dt;
    swPick -= dt;
    if (swPick <= 0) {
      swPick = W.pickEvery;
      swWay.copy(angVel).divideScalar(Math.max(1e-3, E.turnRate * W.turnMul * DEG)); if (swWay.length() > 1) swWay.normalize();   // 1 = turning flat out
      pickAttitude(foe);
    }
    desired.set(0, 0, -1).applyQuaternion(swQ);
    swUp.set(0, 1, 0).applyQuaternion(swQ);
  }

  // Destroyers are too big and slow to weave through rocks, wrecks or the station, so they simply keep away:
  // spheres probed now and along the flight path (1.5 s .. 9 s ahead) push the wanted heading out, harder the
  // deeper they reach into something. The push is smoothed so the heading never flickers (no shaking).
  const kcPush = new THREE.Vector3(), kcSum = new THREE.Vector3(), kcP = new THREE.Vector3(), kcHit = { normal: new THREE.Vector3(), depth: 0 };
  let kcClock = 0;
  function keepClear(dt) {
    if (!ctx.solids) return;
    const K = CONFIG.destroyer.keepClear;
    kcClock -= dt;
    if (kcClock <= 0) {
      kcClock = 0.1;
      kcSum.set(0, 0, 0);
      const R = E.hitRadius + K.margin;
      for (const sec of K.ahead) {
        kcP.copy(root.position).addScaledVector(f.velocity, sec);
        if (ctx.solids.contact(kcP, R, kcHit)) kcSum.addScaledVector(kcHit.normal, clamp(kcHit.depth / (R * 0.5), 0, 2) / (1 + sec * 0.25));
      }
    }
    kcPush.lerp(kcSum, Math.min(1, dt * 2));
    const k = kcPush.length();
    if (k > 0.02) desired.addScaledVector(kcPush, K.gain).normalize();
    f.keepClearK = k;
  }

  let nearClock = 0; const nearHit = { normal: new THREE.Vector3(), depth: 0 };
  const thrHit = { normal: new THREE.Vector3(), depth: 0 };
  let wallK = 0; const wallN = new THREE.Vector3(), wallHit = { normal: new THREE.Vector3(), depth: 0 };
  const avoidChoice = new THREE.Vector3();

  // Keep clear of the planet's atmosphere (it burns ships up): look ahead, and bend the heading
  // away from the planet, harder the closer it gets. Inside the atmosphere: head straight out.
  const pUp = new THREE.Vector3(), pLook = new THREE.Vector3();
  function avoidPlanet() {
    const pl = ctx.planet;
    if (!pl) return;
    // (f.floorAlt, set by the planet dive: this pilot dares to come down to there, with a thinner margin)
    const top = f.floorAlt || pl.entryAlt, margin = CONFIG.planet.aiMargin * (f.floorAlt ? 0.4 : 1), safe = top + margin;
    const alt = pl.altitude(root.position);
    pl.up(root.position, pUp);
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    pLook.copy(root.position).addScaledVector(fwd, f.speed * CONFIG.planet.aiLookSeconds);
    const ahead = pl.altitude(pLook);
    const low = Math.min(alt, ahead);
    if (low >= safe) return;
    const urgency = Math.min(1, (safe - low) / (margin * 0.8));
    const into = desired.dot(pUp);
    slide.copy(desired);
    if (into < 0) slide.addScaledVector(pUp, -into); // keep only the sideways part of the wanted heading
    slide.addScaledVector(pUp, alt < top + margin * 0.4 ? 1.2 : 0.35).normalize();
    desired.lerp(slide, urgency).normalize();
  }

  // Smooth steering: the turn rate builds up and eases off (limited angular acceleration), and the ship
  // banks into the turn in proportion to how fast it is yawing.
  function steerSmart(dt) {
    if (swOn) up.copy(swUp); else up.set(0, 1, 0).applyQuaternion(root.quaternion);
    m4.lookAt(ZERO, desired, up);
    qTarget.setFromRotationMatrix(m4);
    qErr.copy(root.quaternion).invert().premultiply(qTarget);          // qTarget * inverse(q): the turn still to make (world frame)
    if (qErr.w < 0) { qErr.x = -qErr.x; qErr.y = -qErr.y; qErr.z = -qErr.z; qErr.w = -qErr.w; }
    const ang = 2 * Math.acos(Math.min(1, qErr.w)), s = Math.sqrt(Math.max(0, 1 - qErr.w * qErr.w));
    const jets = swOn || (gotoNow && f.rescue && isBig(f.cls));   // (it turns on its jets: in a swivel, or on its way to an ejector seat)
    const maxRate = E.turnRate * skill().turn * (jets ? CONFIG.swivel.turnMul : turnMul(f.drift ? f.vel.length() : f.speed, E.minSpeed, E.maxSpeed)) * DEG;   // (swivelling is done on the jets, so its speed does not matter)
    wAxis.set(0, 0, 0);
    // Heavy ships have a fixed, slow angular acceleration (turnAccelDeg). The turn rate asked for is capped
    // so the ship can always brake to a stop exactly on target (rate <= sqrt(2 * accel * angle left));
    // without that cap a slow-accelerating ship overshoots, swings back, and shakes on the spot.
    const acc = (E.turnAccelDeg || AI.turnAccel * (E.turnAccelMul || 1)) * (jets ? CONFIG.swivel.accelMul : 1) * DEG;
    if (s > 1e-5) wAxis.set(qErr.x / s, qErr.y / s, qErr.z / s).multiplyScalar(Math.min(ang * AI.turnGain, maxRate, Math.sqrt(2 * acc * 0.8 * ang)));
    // Per-axis limits in the ship's own frame: yaw (and roll) are not faster than the player's would be.
    wLoc.copy(wAxis).applyQuaternion(qTmp.copy(root.quaternion).invert());
    wLoc.x = clamp(wLoc.x, -maxRate, maxRate); wLoc.y = clamp(wLoc.y, -maxRate * AI.axisRatio.yaw, maxRate * AI.axisRatio.yaw); wLoc.z = clamp(wLoc.z, -maxRate * AI.axisRatio.roll, maxRate * AI.axisRatio.roll);
    wAxis.copy(wLoc).applyQuaternion(root.quaternion);
    wAxis.sub(angVel);                                                  // change of spin wanted
    const maxD = acc * dt, dl = wAxis.length();
    if (dl > maxD) wAxis.multiplyScalar(maxD / dl);
    angVel.add(wAxis);
    const sp = angVel.length();
    if (sp > 1e-6) { dq.setFromAxisAngle(wAxis.copy(angVel).divideScalar(sp), sp * dt); root.quaternion.premultiply(dq).normalize(); }
    wAxis.copy(angVel).applyQuaternion(qTmp.copy(root.quaternion).invert());   // spin in the ship's own axes
    const bankGoal = clamp(-wAxis.y / maxRate * 1.2, -1, 1);
    bank += (bankGoal - bank) * Math.min(1, dt * 5);
    body.rotation.z = -bank;
  }

  // Same motion rules as the player's flight.js: engine velocity (frozen in drift mode), thruster nudges, relight swing.
  function move(dt) {
    const T = CONFIG.thrusters, D = CONFIG.drift, accel = T.accel * f.tune.accel, maxNudge = T.maxNudge * f.tune.maxNudge;
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    if (f.ctl.thrustX || f.ctl.thrustY) {
      v1.set(clamp(f.ctl.thrustX, -1, 1), clamp(f.ctl.thrustY, -1, 1), 0).applyQuaternion(root.quaternion).multiplyScalar(accel * dt);
      f.nudge.add(v1);
      const n = f.nudge.length();
      if (n > maxNudge) f.nudge.multiplyScalar(maxNudge / n);
    }
    if (!f.drift) f.nudge.multiplyScalar(Math.exp(-T.decay * dt));
    if (f.drift) {
      f.speed = f.vel.length(); f.stats.drift += dt;
    } else {
      v2.copy(fwd).multiplyScalar(f.speed);
      if (f.realigning) {
        const k2 = 1 - Math.exp(-D.realignRate * dt), len = f.vel.length() + (f.speed - f.vel.length()) * k2;
        f.vel.lerp(v2, k2);
        if (f.vel.lengthSq() > 1e-6) f.vel.setLength(len);
        realignT += dt;
        // done when lined up, or after AI.realignMax seconds (a pilot who keeps turning would otherwise never finish the swing)
        if ((f.vel.angleTo(v2) < DEG && Math.abs(f.vel.length() - f.speed) < 3) || realignT > AI.realignMax) f.realigning = false;
      } else f.vel.copy(v2);
    }
    if (f.drift && relightWait > 0) { relightWait -= dt; if (relightWait <= 0 || relightSafe()) { relightWait = 0; relight(); } }
    f.velocity.copy(f.vel).add(f.nudge);
    root.position.addScaledVector(f.velocity, dt);
    // Going backwards: stop if something solid (or the atmosphere) turns up behind.
    if (!f.drift && f.speed < -4) {
      v1.copy(f.velocity).multiplyScalar(1.6).add(root.position);
      if ((ctx.planet && ctx.planet.altitude(v1) < ctx.planet.entryAlt + 60) || ctx.solids.segmentHit(root.position, v1, null) >= 0) {
        f.speed = Math.min(0, f.speed + 160 * dt); f.stats.backAborts = (f.stats.backAborts || 0) + (f.state === 'back' ? 1 : 0);
        if (f.state === 'back') { trickCool = AI.circle.cooldown; f.state = 'attack'; timer = 0; }
      }
    }
    // Never coast into something: if the drift path hits a solid (or the atmosphere) within 1.6 s, relight.
    if (f.drift) {
      v1.copy(f.velocity).multiplyScalar(1.6).add(root.position);
      const lowAlt = ctx.planet && ctx.planet.altitude(v1) < ctx.planet.entryAlt + 120;
      if (lowAlt || ctx.solids.segmentHit(root.position, v1, null) >= 0) { relightWait = 0; relight(); f.state = 'attack'; timer = 0; calm = 1.5; f.ctl.thrustX = f.ctl.thrustY = 0; f.stats.driftAborts++; }
    }
  }

  function steer(dt) {
    if (f.smart && f.state === 'hunt') return steerHunter(dt);
    if (f.smart) return steerSmart(dt);
    // Turn toward `desired`, no faster than the turn rate. Keeps its own "up" so it never flips.
    up.set(0, 1, 0).applyQuaternion(root.quaternion);
    m4.lookAt(ZERO, desired, up);
    qTarget.setFromRotationMatrix(m4);
    root.quaternion.rotateTowards(qTarget, E.turnRate * skill().turn * turnMul(f.drift ? f.vel.length() : f.speed, E.minSpeed, E.maxSpeed) * DEG * dt);
    // Bank into the turn (looks right, no effect on flight).
    v1.copy(desired).applyQuaternion(qTmp.copy(root.quaternion).invert());
    const bankGoal = clamp(v1.x * 4, -1, 1) * 1.0;
    bank += (bankGoal - bank) * Math.min(1, dt * 4);
    body.rotation.z = -bank;
  }

  // Anything above the ship's normal top speed is afterburner, and that runs on a charge just like the player's: 4 s, 10 s to refill.
  // Out of charge = held to normal top speed until it is CONFIG.ai.boostRelight full (so it boosts in proper bursts, not flickers).
  function limitBoost(want, dt) {
    const F = CONFIG.flight, top = E.maxSpeed * skill().speed;
    if (ctx.formation && ctx.formation.easing(f)) want = Math.min(want, top);
    if (f.boostSpent && f.boostCharge >= AI.boostRelight) f.boostSpent = false;
    f.boosting = !f.drift && !f.boostSpent && !(possess && ctx.flight.state.boostJammed) && want > top * 1.01;
    if (f.boosting) {
      f.boostCharge = Math.max(0, f.boostCharge - dt / F.boostSeconds); f.stats.boostT = (f.stats.boostT || 0) + dt;
      if (f.boostCharge === 0) f.boostSpent = true;
      return want;
    }
    f.boostCharge = Math.min(1, f.boostCharge + dt / F.boostRefillSeconds);
    return Math.min(want, top);
  }
  function speedTarget(dist) { return speedTarget0(dist) * skill().speed; }
  // The slowest it flies in a turning fight. Full turning comes back below this (cornering.js), but in tests a slower AI got far fewer shots in, and a faster one was hit more.
  const fightSpeed = () => E.minSpeed + AI.corner.fightFrac * (E.maxSpeed - E.minSpeed);
  function speedTarget0(dist) {
    if (gotoNow && f.rescue) {
      const d = f.goto.distanceTo(root.position), a = v1.copy(f.goto).sub(root.position).angleTo(fwd);
      // the fastest at which its turning circle still reaches them: a destroyer at full speed would go round and round and never arrive
      const turn = a < 0.05 ? Infinity : 0.3 * E.turnRate * (isBig(f.cls) ? CONFIG.swivel.turnMul : 1) * skill().turn * DEG * d / Math.sin(Math.min(a, Math.PI / 2));
      const go = d > 700 ? E.maxSpeed * E.boostMultiplier : clamp(d * CONFIG.eject.slowDown, E.minSpeed, E.maxSpeed);
      // a big ship that faces the wrong way turns first and then goes (at speed it was kilometres off before it had come round)
      const facing = isBig(f.cls) ? clamp(1.4 - a, 0.35, 1) : 1;
      return Math.min(go * facing, Math.max(turn, 5));
    }
    if (gotoNow) return E.maxSpeed * AI.goto.speed * (f.gotoMul || 1);
    if (f.lane) return Math.min(f.lane.speed, E.maxSpeed * E.boostMultiplier);
    if (!tgt) return f.idleSpeed || E.cruiseSpeed;
    if (swOn) return E.minSpeed * CONFIG.swivel.speed;
    if (speedMode === 'burst') return E.maxSpeed * E.boostMultiplier;
    if (speedMode === 'back') return -E.maxSpeed * AI.circle.reverse.speed;
    if (speedMode === 'brain') return brainSpeed;
    if (speedMode === 'hunt') return huntSpeed;
    if (cvBrake && f.state === 'attack') return E.minSpeed;
    if (speedMode === 'cover') return E.maxSpeed * 0.95 * (1 - AI.avoidSlow * (f.avoidUrgency || 0));
    if (speedMode === 'thread') return AI.thread.speed;
    if (speedMode === 'loiter') return 32;
    if (speedMode === 'siege') return AI.siege.speed;
    if (speedMode === 'tight') return 40;
    if (speedMode === 'form') return formSpeed;
    const ps = tgt.speed || E.cruiseSpeed;
    const P = AI.pursuit;
    let s = clamp(ps + (dist - P.standoff) * P.gain, E.minSpeed, E.maxSpeed);
    if (f.state === 'extend' || f.state === 'evade') s = E.maxSpeed * 0.9;
    // Right behind it? Slow down so it does not overshoot.
    if (f.state === 'attack' && dist < P.closeDist) s = Math.min(s, ps * P.closeMul);
    if (f.state === 'attack' && dist > E.boostRange) s = Math.max(s, E.maxSpeed) * E.boostMultiplier;
    // Turning fight: the turn RATE is fixed, so the slower it flies the tighter it turns. When the target is well off the nose
    // (or it is breaking away from a chaser), it throttles back to its fighting speed to get its nose round first.
    if (f.smart && AI.corner && (f.state === 'attack' || f.state === 'evade')) {
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
      const off = Math.acos(clamp(fwd.dot(v1.copy(tgt.position).sub(root.position).normalize()), -1, 1)) / DEG;
      const k = f.state === 'evade' ? 1 : clamp((off - AI.corner.fromDeg) / (AI.corner.fullDeg - AI.corner.fromDeg), 0, 1);
      if (dist < AI.corner.range) s += (Math.max(E.minSpeed * AI.corner.speedMul, fightSpeed()) - s) * k;
    }
    // Never slower than its fighting speed (a crawl turns badly: see cornering.js).
    if (f.smart && (f.state === 'attack' || f.state === 'evade' || f.state === 'extend')) s = Math.max(s, fightSpeed());
    return s;
  }

  function shoot(dt, dist) {
    burstClock = (burstClock + dt) % (E.burstTime + E.burstPause);
    fireCool -= dt; bombCool -= dt;
    const gunTgt = f.state === 'flip' && flipTarget && !flipTarget.dead ? flipTarget : (f.state === 'circle' || f.state === 'back') && trickTgt && !trickTgt.dead ? trickTgt : tgt;
    if (!(f.state === 'attack' || f.state === 'ambush' || f.state === 'flip' || f.state === 'brain' || f.state === 'hunt' || f.state === 'siege' || f.state === 'circle' || f.state === 'back') || !gunTgt) return;
    if (gunTgt !== tgt) dist = gunTgt.position.distanceTo(root.position);
    if (f.daze > 0) return;                        // thrown off course: no shot
    if (E.noGuns) return;                          // a destroyer: turrets only (turrets.js)
    const rh = ctx.rhythm && ctx.rhythm.enabled;   // rhythm mode: shots only on the beat (no bursts / fire rate)
    if (dist > E.fireRange || (!rh && (burstClock > E.burstTime || fireCool > 0))) return;
    v1.copy(aim).sub(root.position).normalize();
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    if (Math.acos(clamp(fwd.dot(v1), -1, 1)) > E.fireConeDeg * DEG) return;
    if (ctx.solids && ctx.solids.segmentHit(root.position, gunTgt.position) >= 0) return; // something solid is in the way: hold fire
    if (rh && !ctx.rhythm.aiBeatReady(f, Math.min(1, (f.state === 'hunt' ? 1 : CONFIG.rhythm.aiFireChance) * skill().beat))) return;   // (the hunter never skips a beat it has a shot on)
    if (rh && canonRest()) return;   // Choir: this voice rests on its own beat of the bar
    fireCool = 1 / E.fireRate;
    const mz = E.muzzle || MUZZLE_TALON;
    v2.set(gunSide * mz.x, mz.y, mz.z).applyQuaternion(root.quaternion).add(root.position);
    gunSide = -gunSide;
    v3.copy(f.velocity);
    f.stats.shots++; { const k = 'shots_' + f.state; f.stats[k] = (f.stats[k] || 0) + 1; }
    // Gimbal: swing the cannons onto the aim point if it is inside the cone (same idea as the player's).
    if (f.smart) v1.copy(trueAim).sub(v2).normalize();
    const onCone = Math.acos(clamp(fwd.dot(v1), -1, 1)) <= E.gimbalDeg * DEG;
    const dmgMult = (rh ? CONFIG.rhythm.aiDamageMult * skill().dmg : 1) * ((factionAI() || {}).dmgMul || 1) * f.tune.dmg, boltScale = rh ? CONFIG.rhythm.boltScale * 0.9 : 1;
    lasers.fire(v2, onCone ? v1 : fwd, v3, dmgMult, boltScale);
    if (f.onShot) f.onShot(v2, onCone ? v1 : fwd, v3, dmgMult, boltScale);   // (another player sees it too: src/net/coop.js)
    // a Bass Drop's bomb: on the bar line in Rhythm mode (else every few seconds), only inside bombing range and only when lined up
    if ((CONFIG.classes.list[f.cls] || {}).bomb && ctx.turretGuns && dist < CONFIG.bomb.aiRange) {
      const B = CONFIG.bomb;
      if (rh ? (ctx.rhythm.isBar(f) && Math.random() < B.aiChance) : (bombCool <= 0)) {
        bombCool = B.cooldown; f.stats.bombs = (f.stats.bombs || 0) + 1;
        v2.set(0, -1.2, -5).applyQuaternion(root.quaternion).add(root.position);
        ctx.turretGuns.fireBomb(v2, onCone ? v1 : fwd, v3, (rh ? B.aiDamage * skill().dmg : B.damage) * f.tune.shells, f);
      }
    }
    ctx.entities.emit('enemyFire', { position: root.position, distance: root.position.distanceTo(ctx.ship.position), ally: isAlly, note: rh && f.choirNote !== undefined && factionAI() && factionAI().canon ? f.choirNote : undefined });
  }

  // One frame of flying and fighting for a live ship (shared by the AI fighters and the autopilot).
  // ROUTE mode (a freighter: run/objectives.js sets f.route = [start, gate], a straight lane it has checked is clear): ignore the
  // fight and hold the heading for the gate. None of the fighters' avoidance applies: it was forever turning the freighter off its
  // line, and with its slow turn it never got back. All it does about trouble is ROLL (steerRoute) to bring its turret to bear, and
  // slide sideways on its thrusters if some drifting rock gets close. At the gate it sets f.arrived (the mission script jumps it out).
  const routeDir = new THREE.Vector3(), rollUp = new THREE.Vector3(), rollHit = { normal: new THREE.Vector3(), depth: 0 };
  let rollRate = 0, rolling = false, threat = null, threatClock = 0;
  function routeFly(dt) {
    const R = f.route, FR = CONFIG.freighter, gate = R[R.length - 1];
    tgt = null; f.target = null; f.state = 'attack'; f.avoidUrgency = 0; f.drift = false; f.realigning = false;
    routeDir.copy(gate).sub(R[0]).normalize();
    const left = v1.copy(gate).sub(root.position).dot(routeDir);   // metres to go along the lane (negative: past the gate)
    if (left < FR.jumpDistance) f.arrived = true;
    // steer for a point beyond the gate, so a freighter knocked off its line comes back gently instead of swinging round at the end
    desired.copy(gate).addScaledVector(routeDir, FR.aimBeyond).sub(root.position).normalize();
    const lean = desired.angleTo(routeDir) / DEG;
    if (lean > FR.maxLeanDeg) desired.lerp(routeDir, 1 - FR.maxLeanDeg / lean).normalize();   // never far off the lane's own heading
    const offLane = v1.copy(root.position).sub(gate).addScaledVector(routeDir, left).length();   // metres beside the lane
    f.idleSpeed = E.cruiseSpeed;
    // a rock drifting in close: slide away from it on the side thrusters, nose still on the gate
    threatClock -= dt;
    if (threatClock > 0) return;
    threatClock = 0.2;
    f.ctl.thrustX = f.ctl.thrustY = 0;
    if (ctx.solids && offLane < FR.slideMax && ctx.solids.contact(v1.copy(root.position).addScaledVector(f.velocity, FR.slideAhead), E.hitRadius + FR.slideRange, rollHit)) {
      v1.copy(rollHit.normal).applyQuaternion(qTmp.copy(root.quaternion).invert());
      if (Math.abs(v1.x) > 0.25) f.ctl.thrustX = Math.sign(v1.x);
      if (Math.abs(v1.y) > 0.25) f.ctl.thrustY = Math.sign(v1.y);
    }
    // who the turret should be looking at: the nearest enemy in its range
    threat = null; let best = CONFIG.turrets.range * CONFIG.turrets.range;
    for (const s of ctx.ships) {
      if (s === f || s.dead || s.team === f.team) continue;
      const d2 = s.position.distanceToSquared(root.position);
      if (d2 < best) { best = d2; threat = s; }
    }
  }
  // The nose turns only toward the gate; the roll (about the nose, so it never changes the heading) lifts the turret toward the threat.
  function steerRoute(dt) {
    const FR = CONFIG.freighter;
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    const off = fwd.angleTo(desired);
    if (off > 1e-4) {
      v1.crossVectors(fwd, desired);
      if (v1.lengthSq() < 1e-10) v1.set(0, 1, 0).applyQuaternion(root.quaternion);
      root.quaternion.premultiply(dq.setFromAxisAngle(v1.normalize(), Math.min(off, E.turnRate * DEG * dt))).normalize();
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    }
    up.set(0, 1, 0).applyQuaternion(root.quaternion);
    if (threat && !threat.dead) rollUp.copy(threat.position).sub(root.position).normalize(); else rollUp.copy(UP);   // (nobody near: back to level)
    rollUp.addScaledVector(fwd, -rollUp.dot(fwd));
    let want = 0;
    if (rollUp.lengthSq() > 0.04) {   // (someone dead ahead or astern: no roll helps)
      rollUp.normalize();
      const a = Math.atan2(v1.crossVectors(up, rollUp).dot(fwd), up.dot(rollUp)), mag = Math.abs(a) / DEG;
      if (mag > FR.rollStartDeg || !threat) rolling = true; else if (mag < FR.rollStopDeg) rolling = false;   // (the turret swings by itself for the rest)
      if (rolling) want = Math.sign(a) * Math.min(FR.rollRate * DEG, Math.sqrt(1.6 * FR.rollAccel * DEG * Math.abs(a)));
    }
    const dv = FR.rollAccel * DEG * dt;
    rollRate += clamp(want - rollRate, -dv, dv);
    root.quaternion.premultiply(dq.setFromAxisAngle(fwd, rollRate * dt)).normalize();
    angVel.set(0, 0, 0); bank = 0; body.rotation.z = 0;
  }
  // GOTO mode (a scavenger: f.goto = a point, set by run/objectives.js): fly there flat out, but fight back when someone is on
  // my tail (hit in the last few seconds, or an enemy close behind and aiming at me).
  // f.rescue = f.goto is somebody in an ejector seat (ship/eject.js): nothing else matters, and it slows down to stop beside them.
  let gotoNow = false;
  function gotoFly(dist) {
    const onMe = !f.rescue && tgt && dist < AI.goto.fightRange && (f.hitAge < AI.goto.hitMemory || aimOf(tgt) === f);
    gotoNow = !onMe;
    if (!gotoNow) return false;
    f.state = 'attack'; f.drift = false; f.realigning = false; if (f.rescue) { skipAvoid = false; speedMode = null; f.ctl.thrustX = f.ctl.thrustY = 0; }   // (it dropped whatever it was doing)
    desired.copy(f.goto).sub(root.position).normalize();
    return true;
  }
  // LANE mode (lanes.js): a run through the enemy carrier's tunnel, or home into a bay of its own carrier, where it is repaired and launched again.
  let laneCool = 0;
  f.flyLane = (kind, carrier, part = null) => {   // (also used by tests)
    if (!f.smart || isBig(f.cls) || E.hitRadius > 10 || f.lane) return false;
    const L = kind === 'strike' ? startStrike(ctx, f, carrier, part) : startLane(ctx, f, kind, carrier, E.hitRadius);
    if (!L) return false;
    if (f.drift) relight();
    f.lane = L; f.ctl.thrustX = f.ctl.thrustY = 0; f.stats['lane_' + kind] = (f.stats['lane_' + kind] || 0) + 1;
    return true;
  };
  // Somebody close behind with his nose on me: running in a straight line is suicide, so turn and fight.
  function hunted() {
    for (const s of ctx.ships) {
      if (s === f || s.dead || s.team === f.team) continue;
      v1.copy(root.position).sub(s.position); const m = v1.length();
      if (m < AI.lanes.chaseRange && tf.set(0, 0, -1).applyQuaternion(s.quaternion).dot(v1) > m * 0.9) return true;
    }
    return false;
  }
  function laneWanted(dt) {
    const N = AI.lanes, C = CONFIG.world.carriers;
    laneCool -= dt;
    if (laneCool > 0 || f.lane || possess || !ctx.carriers || !(C || (ctx.battle && ctx.battle.active)) || confined || f.goto || f.route || f.guard) return;
    laneCool = rand(0.8, 1.2);
    const own = f.team === 'team1' ? 0 : f.team === 'team2' ? 1 : -1;
    if (!ctx.carriers.list[own]) return;
    const exit = exitLane(ctx, f); if (exit) { f.lane = exit; return; }
    if (defenses.hull < defenses.maxHull * N.repairHull && defenses.shield < defenses.maxShield * N.repairShield) { if (!hunted() && f.flyLane('bay', own)) laneCool = N.repairAgain; return; }
    if (ctx.battle && ctx.battle.active) {   // a carrier battle: attack runs on the enemy carrier, and through its tunnel at the reactor
      const job = f.hitAge > 2 && defenses.hull > defenses.maxHull * 0.45 && ctx.battle.jobFor(f); if (!job) return;
      if (f.flyLane(job.kind, 1 - own, job.part)) { if (job.mark) f.lane.mark = job.mark; laneCool = rand(5, 9); } else laneCool = 3;
      return;
    }
    // (on this map without a battle: now and then one pilot of each team runs the enemy's tunnel)
    const due = ctx.carriers.runs || (ctx.carriers.runs = [C.tunnelEvery * 0.5, C.tunnelEvery * 0.5].map((t) => ctx.elapsed + t));
    if (C.tunnelEvery && ctx.elapsed > due[own] && f.hitAge > 4 && defenses.hull > defenses.maxHull * 0.6 && f.flyLane('tunnel', 1 - own)) due[own] = ctx.elapsed + C.tunnelEvery;
  }
  function laneFly(dt) {
    const L = f.lane;
    f.state = 'lane'; f.drift = false; f.realigning = false; confined = false; tgt = null; f.target = null; skipAvoid = false; speedMode = 'lane'; avoidWidth = 1;
    if (f.lane.phase === 'go' && f.lane.kind === 'bay' && f.hitAge < 4) jink(dt, 1); else if (wallK <= 0) f.ctl.thrustX = f.ctl.thrustY = 0;
    const said = stepLane(ctx, L, f, dt);
    if (said === 'dock') { dock(); return; }
    if (said || (L.phase === 'go' && f.hitAge < 0.3 && ((L.kind === 'tunnel' && !L.mark) || (root.position.distanceTo(L.door) > AI.lanes.nearlyHome && hunted())))) {   // (shot at on the way: fight back, unless it is nearly home)
      const k = 'lane_' + (said || 'dropped'); f.stats[k] = (f.stats[k] || 0) + 1; f.lane = null; speedMode = null; if (!said) laneCool = 6; endManoeuvre(1); return;
    }
    skipAvoid = L.free; desired.copy(L.to).sub(root.position).normalize();
    if (L.mark && !L.mark.dead && (L.phase === 'run' || L.phase === 'in')) strafe(L);
  }
  // On an attack run: a shot on the beat at a part of the enemy carrier (in the tunnel its guns swing further: the reactor hangs over its head).
  function strafe(L) {
    const at = L.mark.position, dist = at.distanceTo(root.position), rh = ctx.rhythm && ctx.rhythm.enabled; if (dist > 850 || E.noGuns) return;
    v1.copy(at).sub(root.position).normalize(); fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    if (fwd.angleTo(v1) > (L.kind === 'tunnel' ? 50 : 12) * DEG) return;
    if (ctx.solids.segmentHit(root.position, v2.copy(at).addScaledVector(v1, -L.mark.radius * 1.1)) >= 0) return;
    if (rh ? !ctx.rhythm.aiBeatReady(f, Math.min(1, CONFIG.rhythm.aiFireChance * skill().beat)) : (fireCool -= 1 / 72) > 0) return;
    fireCool = 1 / E.fireRate; const mz = E.muzzle || MUZZLE_TALON, dmg = (rh ? CONFIG.rhythm.aiDamageMult * skill().dmg : 1) * f.tune.dmg;
    v2.set(gunSide * mz.x, mz.y, mz.z).applyQuaternion(root.quaternion).add(root.position); gunSide = -gunSide;
    v1.copy(at).sub(v2).normalize(); v3.copy(L.mark.velocity); f.stats.partShots = (f.stats.partShots || 0) + 1;
    lasers.fire(v2, v1, v3, dmg, rh ? CONFIG.rhythm.boltScale * 0.9 : 1);
    if ((CONFIG.classes.list[f.cls] || {}).bomb && ctx.turretGuns && L.kind === 'strike' && dist < CONFIG.bomb.aiRange && (!rh || ctx.rhythm.isBar(f))) ctx.turretGuns.fireBomb(v2, v1, v3, (rh ? CONFIG.bomb.aiDamage * skill().dmg : CONFIG.bomb.damage) * f.tune.shells, f);
    ctx.entities.emit('enemyFire', { position: root.position, distance: root.position.distanceTo(ctx.ship.position), ally: isAlly });
  }
  function dock() {   // in the bay: out of the world (nobody can see or hit it) while it is repaired
    f.stats.lane_dock = (f.stats.lane_dock || 0) + 1; f.inBay = AI.lanes.repairSeconds; f.stayAway(); f.target = null; tgt = null;
  }
  function launchFromBay() {
    if (f.lane.bay && f.lane.bay.dead) f.lane = homeLane(ctx, f, f.lane.carrier) || f.lane;   // (its bay was shot to pieces while it was in there)
    const L = f.lane; f.inBay = 0; f.offstage = false; f.dead = false; root.visible = true;
    launchLane(L); root.position.copy(L.door).addScaledVector(L.dir, 20); v2.copy(L.dir).negate(); m4.lookAt(ZERO, v2, UP); root.quaternion.setFromRotationMatrix(m4);
    defenses.reset(); f.speed = AI.lanes.lineSpeed; resetMotion(); f.state = 'lane'; lasers.clear(); f.dmgBy = new Map(); laneCool = AI.lanes.repairAgain;
  }
  // A part of a station (run/assault.js): f.mount(f) pins it to its place, and only its turret moves.
  function mounted(dt) {
    defenses.update(dt);
    f.mount(f); f.speed = 0; f.vel.set(0, 0, 0); f.velocity.set(0, 0, 0); f.nudge.set(0, 0, 0); f.target = null;
    f.hitAge += dt;
    if (turretSys) turretSys.update(dt);
    hitEffects(dt);
  }
  function live(dt) {
    if (f.mount) { mounted(dt); return; }
    if (f.docked) { defenses.update(dt); f.hitAge += dt; f.target = null; if (turretSys) turretSys.update(dt); hitEffects(dt); return; }   // (ship/eject.js flies it: it is picking you up)
    if (!possess) defenses.update(dt);
    gotoNow = false;
    onWing = !f.route && !f.goto && !!ctx.formation && !possess && ctx.formation.holding(f);
    if (f.route) routeFly(dt); else if (!onWing) chooseTarget(dt);
    let dist = 0;
    laneWanted(dt);
    if (f.route) { /* a freighter on its route: no dogfighting */ }
    else if (f.lane) { laneFly(dt); if (f.inBay > 0) return; }
    else if (onWing) wingFly(dt);
    else if (f.goto && gotoFly(tgt ? tgt.position.distanceTo(root.position) : 1e9)) dist = tgt ? tgt.position.distanceTo(root.position) : 0;
    else if (tgt) {
      dist = tgt.position.distanceTo(root.position);
      think(dt, dist, tgt.position);
      formationFly(dist, dt);   // (Authority: hold formation until the fight is close)
      if (f.recorder && !f.brain && f.pilot === 'ace' && E.hitRadius < 10) record(dist);
    } else if (!possess && isAlly && ctx.formation && ctx.formation.has(f) && !ctx.player.dead && !ctx.player.adrift && (f.guardClose || !guardOf())) { onWing = true; wingFly(dt); }   // (nobody near to fight: back to its place)
    else idle(dt);
    if (f.route) steerRoute(dt);
    else {
      if (!onWing && swiveller()) swivel(dt); else swOn = false;   // (before the steps that keep it off its post, rocks and other ships: those still win)
      if (!swOn && !onWing) holdPost();
      const fetching = gotoNow && (f.rescue || f.leaving) && isBig(f.cls);   // (a big ship on its way to an ejector seat, or out through the jump gate (run/departure.js): no wide berths and no swerving for fighters, or it never gets there; rocks and big ships it still avoids)
      if (!skipAvoid && !fetching && (CONFIG.classes.list[f.cls] || {}).capital) keepClear(dt);   // destroyers: give the station and every obstacle a wide berth
      if (!skipAvoid) { if (f.smart) avoidSmart(dt); else { f.avoidUrgency = 0; avoidObstacles(); } } else { f.avoidUrgency = 0; if (f.smart && (f.lane || (f.state === 'leave' && f.speed < 25))) wallGuard(dt); else wallK = 0; }
      avoidShips(f, desired, fetching ? { ships: ctx.ships.filter((s) => isBig(s.cls)), player: ctx.player, shipClass: ctx.shipClass } : ctx);   // and do not ram other ships (they are solid now)
      if (!(confined || (f.lane && skipAvoid) || f.state === 'leave' || (f.state === 'siege' && siegeIn) || (f.state === 'thread' && archInfo.scale === 0))) avoidPlanet();   // (inside the station, or running its tunnels, the planet is not the worry: the lower tunnel dips a little into the thin air)
      if (!onWing && !(f.lane && skipAvoid)) separate();
      if (f.daze > 0) {   // thrown off course (knock): the nose is dragged aside, unless it has to dodge something
        f.daze -= dt; dazeWant.copy(desired);
        if (!(f.avoidUrgency > 0.3)) desired.addScaledVector(dazeDir, 1.2).normalize();
        steer(dt); desired.copy(dazeWant);
      } else steer(dt);
    }
    nearClock -= dt;
    if (nearClock <= 0 && ctx.solids && tgt && dist < 600) { nearClock = 0.25; f.stats.fightT = (f.stats.fightT || 0) + 0.25; if (ctx.solids.contact(root.position, 70, nearHit)) f.stats.fightNearT = (f.stats.fightNearT || 0) + 0.25; }
    f.stats.time += dt; f.hitAge += dt; { const k = 't_' + f.state; f.stats[k] = (f.stats[k] || 0) + dt; }
    const wantSpeed = limitBoost(Math.min(speedTarget(dist), confined && speedMode !== 'thread' && speedMode !== 'leave' ? 45 : 1e9) * (f.smart && speedMode !== 'cover' ? 1 - AI.avoidSlow * (f.avoidUrgency || 0) : 1), dt);
    if (onWing) f.speed += (wingSpeed * (1 - AI.avoidSlow * (f.avoidUrgency || 0)) - f.speed) * Math.min(1, dt * 4);   // (it keeps up with you, whatever you fly)
    else if (!f.drift) f.speed += (wantSpeed - f.speed) * Math.min(1, dt * 1.2);
    if (f.smart) move(dt);
    else {
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
      root.position.addScaledVector(fwd, f.speed * dt);
      f.velocity.copy(fwd).multiplyScalar(f.speed);
    }
    if (tgt && isBig(tgt.cls) && E.hitRadius < 10) { f.stats.vsCorvetteTime = (f.stats.vsCorvetteTime || 0) + dt; if (f.hiding) f.stats.blindTime = (f.stats.blindTime || 0) + dt; }
    if (tgt && !gotoNow) shoot(dt, dist);
    if (turretSys) turretSys.update(dt);
    if (possess) return;
    const pd = hitEffects(dt);

    // You flew far away: bring this ship back near you (keeps its health).
    // (two players side by side: far from both of you)
    const mate = ctx.duel && ctx.duel.mate, away = Math.min(ctx.player.dead ? Infinity : pd, mate && !mate.dead ? root.position.distanceTo(mate.position) : Infinity);
    if (away < Infinity && away > E.leaveDistance && !f.noRecall && !(ctx.battle && ctx.battle.active) && !f.lane) { placeSafe(); resetMotion(); }   // (in a carrier battle the two teams start 5 km apart; mission ships with a job of their own stay put)
  }
  // Hit effects: hull flashes white, shield bubble flashes blue. Also the bracket and the far copy. Returns how far you are.
  function hitEffects(dt) {
    hullFlash = Math.max(0, hullFlash - dt);
    shieldFlash = Math.max(0, shieldFlash - dt);
    for (const m of hullMats) if (hullFlash <= 0 && m.userData.restGlow) m.emissive.copy(m.userData.restGlow); else m.emissive.setScalar(hullFlash > 0 ? 0.9 : 0.08);
    if (lod) {   // far away: show the merged copy (shipLod.js), 5 times a second
      lodClock -= dt;
      if (lodClock <= 0) { lodClock = 0.2; ctx.camera.getWorldPosition(lodCam); lod.update(lodCam); }
      if (lod.far && hullMats[0]) lod.syncEmissive(hullMats[0].emissive);
    }
    bubble.material.opacity = shieldFlash > 0 ? 0.55 * (shieldFlash / 0.3) : 0;
    bubble.visible = shieldFlash > 0;

    // Bracket keeps a constant apparent size, hidden when very close (to YOU, not to its target).
    const pd = root.position.distanceTo(ctx.ship.position);
    marker.visible = pd > 40;
    marker.scale.setScalar(pd * Math.tan(E.markerSizeDeg * DEG) * (f.selected ? 1.25 : 1));
    return pd;
  }

  // Autopilot (possess mode): take over from the player's flight model for one frame. The flight state is copied in
  // before the AI flies the ship and back out after, so the instruments, the rocks' collisions and the player's own flight
  // model carry on from wherever the AI left it.
  const fl = ctx.flight ? ctx.flight.state : null, Fidle = () => CONFIG.flight.idleSpeed, Fmax = () => CONFIG.flight.maxSpeed;
  f.engage = () => {   // the player left the pilot seat
    f.active = true; f.dead = false; f.state = 'attack'; timer = 0; calm = 1; tailTimer = 0; tgt = null; retarget = 0;
    angVel.set(0, 0, 0); coverCool = threadCool = flipCool = 2; decideClock = 0.3; f.hitAge = 99; relightWait = 0;
    f.ctl.thrustX = f.ctl.thrustY = 0; f.stats = { ...f.stats, time: 0 };
  };
  f.useClass = (cls) => showClass(cls);   // the autopilot: fly with the numbers of the player's ship class
  // share (0..1) of the damage this ship has taken since it appeared that came from `who`
  f.damageShare = (who) => { if (!f.dmgBy) return 0; let all = 0; for (const v of f.dmgBy.values()) all += v; return all > 0 ? (f.dmgBy.get(who) || 0) / all : 0; };
  // A late arrival (campaign ambush / waves): appear at `pos` heading for `lookAt`, with fresh defences.
  f.deployAt = (pos, lookAt) => {
    root.position.copy(pos);
    v2.copy(lookAt).sub(pos).normalize(); m4.lookAt(ZERO, v2, UP); root.quaternion.setFromRotationMatrix(m4);
    f.speed = E.cruiseSpeed; f.state = 'attack'; timer = 0; calm = 2; tailTimer = 0;
    defenses.reset(); resetMotion(); f.dead = false; root.visible = true; lasers.clear(); f.dmgBy = new Map();
  };
  // A boss and its escort (run/bossHail.js): out of the world until they jump in. While they are away or on their way in they count as `dead`, so
  // nobody can see, aim at or hit them.
  let jumpTime = 1, jumpFrom = 0; const jumpTo = new THREE.Vector3();
  f.stayAway = () => { f.offstage = true; f.dead = true; f.setSelected(false); root.visible = false; };
  f.jumpIn = (seconds, from) => { f.offstage = false; f.arriving = jumpTime = seconds; jumpFrom = from; jumpTo.copy(root.position); root.visible = true; arrive(0); };
  f.arriveNow = () => { if (f.offstage) { f.offstage = false; f.arriving = 1; jumpTo.copy(root.position); } if (f.arriving > 0) arrive(Infinity); };
  function arrive(dt) {   // the freighter's jump (f.jumping, below) run backwards: a streak that slows down into a ship
    f.arriving = Math.max(0, f.arriving - dt);
    const k = f.arriving / jumpTime;
    root.scale.set(1 - 0.6 * k, 1 - 0.6 * k, 1 + 6 * k * k);
    root.position.copy(jumpTo).addScaledVector(fwd.set(0, 0, -1).applyQuaternion(root.quaternion), -jumpFrom * k * k);
    if (f.arriving > 0) { hitEffects(dt); marker.visible = false; return; }
    root.scale.set(1, 1, 1); root.visible = true; f.dead = false; f.speed = E.minSpeed; resetMotion(); hitEffects(0);
  }
  // Another player's ship (src/net/duel.js), or an AI ship that another player's machine flies (src/net/coop.js): f.remote = { hit(damage, point, extra), fly(dt) } moves it instead of the AI; these show what happens to it.
  f.flash = (hull) => { if (hull) hullFlash = 0.12; else shieldFlash = 0.3; };
  f.blowUp = (killer) => { if (!f.dead) destroy(killer); };
  f.showBolt = (from, dir, inherit, scale, dmgMult = 0) => lasers.fire(from, dir, inherit, dmgMult, scale);
  f.release = () => { f.active = false; f.dead = true; f.ctl.thrustX = f.ctl.thrustY = 0; };
  // Campaign fleet (run/fleet.js): carried-over damage for a ship you own, and leaving the field when you teleport into it
  f.setHullFrac = (fr) => { defenses.hull = Math.max(1, Math.min(defenses.maxHull, defenses.maxHull * fr)); };
  f.vanish = () => { f.active = false; f.dead = true; f.setSelected(false); root.visible = false; lasers.clear(); tgt = null; f.target = null; if (turretSys) turretSys.reset(); };
  f.handOver = () => { f.vanish(); f.active = true; respawnIn = CONFIG.duel.enemyRespawnDelay; if (ctx.match) ctx.match.shipDown(f); };   // (its pilot gave you the ship in a skirmish: that costs them a life. ship/eject.js)
  f.relight = () => relight();
  Object.defineProperty(f, 'topSpeed', { get: () => E.maxSpeed });
  f.slipAway = () => { f.vanish(); f.active = true; };   // (another player who has just lost their ship to you, without a bang: src/net/campaign.js)
  const impulseStep = new THREE.Vector3();
  function drive(dt) {
    f.vel.copy(fl.vel); f.nudge.copy(fl.nudge); f.speed = fl.speed; f.drift = fl.drift; f.realigning = fl.realigning;
    f.boostCharge = fl.boostCharge;   // (the autopilot burns and refills YOUR charge)
    live(dt);
    fl.vel.copy(f.vel); fl.nudge.copy(f.nudge); fl.speed = f.speed; fl.drift = f.drift; fl.realigning = f.realigning;
    root.position.addScaledVector(fl.impulse, dt); fl.impulse.multiplyScalar(Math.exp(-2.5 * dt));
    fl.boosting = f.boosting; fl.boostCharge = f.boostCharge;
    fl.forward.set(0, 0, -1).applyQuaternion(root.quaternion);
    fl.velocity.copy(fl.vel).add(fl.impulse).add(fl.nudge);
    fl.velSpeed = fl.velocity.length(); if (fl.velSpeed > 0.01) fl.velDir.copy(fl.velocity).divideScalar(fl.velSpeed);
    fl.throttle = clamp((fl.speed - Fidle()) / Math.max(1, Fmax() - Fidle()), 0, 1);
    fl.speedFraction = Math.max(fl.speed, fl.vel.length()) / (CONFIG.flight.maxSpeed * CONFIG.flight.boostMultiplier);
  }

  root.visible = possess ? root.visible : false;
  showClass(possess ? 'corvette' : 'talon');
  if (possess) { f.name = 'AUTOPILOT'; f.active = false; f.dead = true; }

  return {
    enemy: f,
    drive,
    update(dt) {
      lasers.update(dt, ctx, possess ? ctx.player : f);
      if (possess) return;
      if (ctx.game && ctx.game.state !== 'playing') return; // a menu is up: nothing fights
      if (f.active && f.remote) { if (!f.dead) { f.remote.fly(dt); hitEffects(dt); } return; }
      if (ctx.duel && ctx.duel.holding) return;         // (waiting for the other player: nobody moves yet)
      if (ctx.match && ctx.match.over) return;   // the mission / match is decided: everyone stops (no more shooting at the end)
      if (!f.active) return;
      if (f.arriving > 0) { arrive(dt); return; }
      if (f.inBay > 0) { f.inBay -= dt; if (f.inBay <= 0) launchFromBay(); return; }
      if (f.dead) {
        if (f.out || f.offstage) return;           // out of lives, or not here yet
        respawnIn -= dt;
        if (respawnIn > 0 || (ctx.player.dead && !ctx.player.spectator && !ctx.player.adrift)) return;   // (wait while your ship is a wreck)
        const go = ctx.battle && ctx.battle.active ? ctx.battle.takeOff(f) : {};   // (a carrier battle: only if its carrier has a fighter left, and out of a bay)
        if (go && go.lane) { f.lane = go.lane; launchFromBay(); } else if (go) spawn(true);
        return;
      }
      if (f.jumping > 0) {   // jumping out (a freighter at its jump point): stretch and streak forward, then gone
        f.jumping -= dt;
        const k = 1 - Math.max(0, f.jumping) / CONFIG.freighter.jumpTime;
        root.scale.set(1 - 0.6 * k, 1 - 0.6 * k, 1 + 6 * k * k);
        root.position.addScaledVector(fwd.set(0, 0, -1).applyQuaternion(root.quaternion), (60 + 2400 * k * k) * dt);
        if (f.jumping <= 0) { f.dead = true; f.out = true; f.jumped = true; root.visible = false; f.setSelected(false); root.scale.set(1, 1, 1); if (turretSys) turretSys.reset(); ctx.entities.emit('shipJumped', { ship: f }); }
        return;
      }
      if (ctx.truce && f.team !== ctx.player.team) { f.vel.set(0, 0, 0); f.velocity.set(0, 0, 0); hitEffects(dt); return; }   // (hailing you: they hold still)
      if (f.pre) { f.pre(); try { live(dt); } finally { f.post(); } }   // (training scripts: swap in this pilot's own numbers around its update)
      else live(dt);
    },
  };
}
