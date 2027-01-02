// ---------------------------------------------------------------------------
// main.js - starts everything and runs the game loop.
// Order each frame: read input -> fly the ship -> update everything else -> draw.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import * as WGPU from 'three/webgpu';
import * as TSL from 'three/tsl';
import { createLiveScale } from './render/liveScale.js';
import { createInstanceCuller } from './render/cullInstances.js';
import { MULTIVIEW, noInk, standIns, directOutput } from './render/multiview.js';
import { CONFIG } from './config.js';
import { createEntities } from './entities.js';
import { createFlight } from './ship/flight.js';
import { createCockpit, createSeatCalibration } from './ship/cockpit.js';
import { showCockpitPalette } from './ship/textures.js';
import { style } from './ship/style.js';
import { wear } from './ship/paint.js';
import { createPilotBody } from './ship/pilotBody.js';
import { createInstruments } from './ship/instruments.js';
import { createCockpitDetail } from './ship/cockpitDetail.js';
import { createReticle } from './ship/reticle.js';
import { createTargeting } from './ship/targeting.js';
import { createLasers } from './weapons/lasers.js';
import { createRhythm } from './rhythm/rhythm.js';
import { createBackingDrones } from './weapons/backingDrones.js';
import { createDrones } from './enemies/drones.js';
import { createFighter } from './enemies/fighter.js';
import { createPlayer } from './ship/player.js';
import { createClasses } from './ship/classes.js';
import { createSeats } from './ship/seats.js';
import { createEject } from './ship/eject.js';
import { createPauseMenu } from './ui/pauseMenu.js';
import { createVRPointer } from './ui/vrPointer.js';
import { createTurretGuns } from './weapons/turretGuns.js';
import { createTurretCams } from './ship/turretCams.js';
import { createModes } from './modes.js';
import { createMatch } from './match.js';
import { createSpawns } from './spawns.js';
import { createCollisions } from './world/collisions.js';
import { createHud } from './ship/hud.js';
import { createStatusArcs } from './ship/statusArcs.js';
import { createThrottleArc } from './ship/throttleArc.js';
import { createSpeedArc } from './ship/speedArc.js';
import { createExplosions } from './effects/explosions.js';
import { createComicHits } from './effects/comicHits.js';
import { createSparks } from './effects/sparks.js';
import { createBeams } from './effects/beams.js';
import { createDropBeam } from './effects/dropBeam.js';
import { createComfort } from './effects/comfort.js';
import { createInkStyle } from './effects/inkStyle.js';
import { createAudio } from './audio.js';
import { createPerf } from './perf.js';
import { createStars, createDust } from './world/stars.js';
import { prepaint } from './world/surfaces.js';
import { createLoading } from './loading.js';
import { createFlightDeck } from './deck/flightDeck.js';
import { createWorld } from './world/world.js';
import { MAPS } from './maps.js';
import { createLaunchScreen } from './ui/launchScreen.js';
import { createRun } from './run/run.js';
import { createItems } from './run/items.js';
import { menuFov, menuUpDeg } from './ui/menuPanel.js';
import { createTitleScreen } from './ui/titleScreen.js';
import { createPatchbay } from './run/patchbay.js';
import { createGarage } from './run/garage.js';
import { createSettingsScreen } from './ui/settingsScreen.js';
import { createCalibrate } from './ui/calibrate.js';
import { createRunScreen } from './run/runScreen.js';
import { createRadio } from './radio/radio.js';
import { createChatter } from './radio/chatter.js';
import { createSingleScreen } from './run/singleScreen.js';
import { createProfiles } from './run/profiles.js';
import { createPlayersScreen } from './run/playersScreen.js';
import { createDuel } from './net/duel.js';
import { createDuelScreen } from './net/duelScreen.js';
import { createDeparture } from './run/departure.js';
import { createOratorio } from './run/oratorio.js';
import { createHyperspace } from './effects/hyperspace.js';
import { createRunHud } from './run/runHud.js';
import { createFormation } from './run/formation.js';
import { createRelics } from './run/relics.js';
import { createBossTricks } from './run/bossTricks.js';
import { createCarrierBattle } from './world/carrierBattle.js';
import { createObjectives } from './run/objectives.js';
import { createXRInput } from './input/xrInput.js';
import { createDesktopInput } from './input/desktopInput.js';
import { createControlsScreen } from './ui/controlsScreen.js';
import { offline } from './offline/offline.js';

// --- Renderer (light settings for the Quest 3) ---
// TRIAL (pause menu RENDERER): three.js's newer renderer on WebGL, which draws both VR eyes in one pass (src/render/multiview.js)
const renderer = MULTIVIEW
  ? new WGPU.WebGPURenderer({ forceWebGL: true, multiview: true, antialias: true, powerPreference: 'high-performance' })
  : new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
if (MULTIVIEW) directOutput(renderer, WGPU, TSL);   // (trial) no extra full-screen colour pass
renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.maxDesktopPixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
// VR detail (pause menu): resolution + foveation, remembered. Both change at once, in VR too (render/liveScale.js).
const XD = CONFIG.render.xrDetail;
let vrDetail = XD.default;
const liveScale = createLiveScale(renderer);
try { const v = localStorage.getItem('vrstar.vrDetail'); if (v && XD.levels[v]) vrDetail = v; } catch (e) { /* fine */ }
function applyVrDetail() {
  const L = XD.levels[vrDetail];
  liveScale.set(CONFIG.render.xrFramebufferScale * L.scale);
  renderer.xr.setFoveation(L.foveation);
}
applyVrDetail();
document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

// --- Scene graph: ship > rig > camera + controllers ---
//   ship: moves and turns through space (the flight model drives this)
//   rig:  the player's play-space inside the ship (nudged so your head sits in the seat)
const scene = new THREE.Scene();
const cull = createInstanceCuller(scene, renderer);
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(CONFIG.render.desktopFov, window.innerWidth / window.innerHeight, CONFIG.render.near, CONFIG.render.far);
const ship = new THREE.Group();
const rig = new THREE.Group();
scene.add(ship);
ship.add(rig);
rig.add(camera);
camera.position.set(...CONFIG.render.desktopEye);

// --- Systems ---
const entities = createEntities();
let driftSound = () => {};
const flight = createFlight(ship, (on) => driftSound(on));
const controls = { thrustX: 0, thrustY: 0, thrustZ: 0, lookYaw: 0, lookPitch: 0, pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false, fire: false, targetNext: false, driftToggle: false, recenterSeat: false, menuNav: 0, menuNavY: 0, seatCycle: false, seatPick: 0, menuPreset: 0, weaponSwap: false };
const xrInput = createXRInput(renderer.xr, rig);
const desktopInput = createDesktopInput(renderer.domElement);
const seat = createSeatCalibration(rig, camera);
const cockpit = createCockpit(ship);
for (const g of xrInput.grips) if (g) rig.add(g);

// ctx is handed to every entity's update(dt, ctx). Future modules (weapons, enemies)
// can read the ship, controls and flight state from here.
// ctx.targets is the list of things lasers can hit (see weapons/lasers.js).
// view: where the head-up display hangs. The pilot's is fixed to the nose of the ship; in a turret it moves to the gunner's eye
// and follows the gun (seats.js), so everything on it (crosshair readouts, mission text, hit glow) comes along.
const view = new THREE.Group(); view.name = 'view'; ship.add(view);
const ctx = { renderer, multiview: MULTIVIEW, WGPU: MULTIVIEW ? WGPU : null, scene, camera, ship, view, rig, controls, flight, entities, elapsed: 0, targets: [], groundTargets: [] };
ctx.vrDetail = {
  get level() { return vrDetail; },
  get label() { return XD.levels[vrDetail].label; },
  get pending() { return renderer.xr.isPresenting && !liveScale.works && vrDetail !== vrDetailSession; },   // (only where it can't change in VR: it waits for the next start)
  next() { const ks = Object.keys(XD.levels); vrDetail = ks[(ks.indexOf(vrDetail) + 1) % ks.length]; try { localStorage.setItem('vrstar.vrDetail', vrDetail); } catch (e) { /* fine */ } applyVrDetail(); },
};
let vrDetailSession = vrDetail;
ctx.avoid = createAvoidService(ctx);   // the AI's obstacle checks on another core (falls back to the main thread by itself)
const stars = createStars(scene); entities.add(stars);
entities.add(createDust(scene));
// The arena (rocks, wrecks, station, debris, arches, the planet / ice giant / neutron disk) for the map picked in
// the lobby (src/maps.js). It can be swapped in place from the lobby: ctx.setMap(id) (see below).
const world = createWorld(scene, ctx);
const loadStore = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
world.load(MAPS[loadStore('vrstar.map')] ? loadStore('vrstar.map') : CONFIG.maps.default);   // sets ctx.asteroids / hulks / arches / station / solids / planet
entities.add(world.entity);
entities.add(cockpit);
const instruments = createInstruments(ship);
ctx.grab = xrInput.grab;                 // hands-on flying: taking hold of the stick and the throttle (input/grab.js)
xrInput.grab.cockpit = {
  active: () => !!ctx.game && ctx.game.state === 'playing' && !ctx.paused && !!ctx.player && !ctx.player.dead && !seats.gunner && !match.controlsLocked,
  gunner: () => !!ctx.game && ctx.game.state === 'playing' && !ctx.paused && !!seats.gunner,
  handle: instruments.handle,
  toShip: (v) => v.applyQuaternion(rig.quaternion).add(rig.position),
};
entities.add(instruments);               // dash panels, flight stick and throttle
const interior = [instruments.object];   // things hidden while you sit in a corvette turret
let detail = null;
if (CONFIG.cockpit.detail) { detail = createCockpitDetail(ship, cockpit.glowMat); entities.add(detail); interior.push(detail.object); }
// each fighter has its own canopy (Talon: armoured; Kestrel: bubble). The corvette swaps in its bridge (classes.js).
// ...and each of your own ships its own colours in there (ship/style.js)
let inShip = null;
const cockpitColours = () => showCockpitPalette(inShip && style.ship(inShip).cockpit);
style.on(cockpitColours);
entities.on('shipClass', ({ key, base, faction }) => { inShip = !faction || faction === 'collective' ? base || key : null; cockpitColours(); cockpit.setVariant(base || key, !faction || faction === 'collective'); cockpit.setTint(faction && faction !== 'collective' ? CONFIG.factions[faction].cockpit : null); if (detail) { detail.setVariant(base || key, !faction || faction === 'collective'); detail.setTint(faction && faction !== 'collective' ? CONFIG.factions[faction].cockpit : null); } });   // (a faction fighter: its base class's cockpit, tinted)   // small lived-in details: switches, dials, screens, fan, dog tag...

// --- Weapons, targets, effects ---
const audio = createAudio();
ctx.audio = audio;
// A little beep when the throttle goes below zero (reverse), and another when it comes back.
let wasReverse = false;
function reverseCue() {
  const on = controls.throttle < 0;
  if (on !== wasReverse && !seats.autopilot && Math.abs(controls.throttle) < 0.15) { audio.reverse(on); xrInput.pulse('left', 0.4, 50); desktopInput.rumble(0.0, 0.3, 50); }   // (a relaunch sets the throttle: no beep)
  wasReverse = on;
}
driftSound = (on) => { audio.drift(on); xrInput.pulse('left', 0.4, 60); desktopInput.rumble(0.0, 0.3, 60); };
const reticle = createReticle(ship);
const explosions = createExplosions(scene);
ctx.explosions = explosions;
ctx.sparks = createSparks(scene, renderer);     // the fireworks: bolt trails, hit sprays, flak star-shells (one draw call)
ctx.beams = createBeams(scene);                // every laser bolt, and their flashes, rings and streaks (two draw calls)
explosions.sparks = ctx.sparks;
ctx.comicHits = createComicHits(scene, renderer, ctx);   // ZAP! POW! BOOM! beside your kills
entities.add(ctx.comicHits);
entities.add(ctx.sparks);
entities.add(ctx.beams);
ctx.reticle = reticle; ctx.cull = cull;
entities.add(reticle);
entities.add(explosions);
// Rhythm mode (optional, from the launch screen): music, beat clock, on-beat firing. Added before the lasers so its verdict is ready when they fire.
import { createCanopyDamage } from './ship/canopyDamage.js';
import { createDifficulty } from './difficulty.js';
import { createMix } from './mix.js';
import { createMixingDeck } from './ui/mixingDeck.js';
import { createAvoidService } from './enemies/avoidService.js';
ctx.difficulty = createDifficulty();   // how good the foe pilots are (lobby DIFFICULTY button / campaign row)
createMix(ctx);                          // the mixing deck's faders: ctx.mix
ctx.rhythm = createRhythm({ audio, reticle, glowMat: cockpit.glowMat, xrInput, desktopInput });
entities.add(ctx.rhythm);
ctx.warmMeshes = [];                            // meshes to pre-compile at start-up
const lasers = createLasers(ctx, ship);
entities.add(lasers);
ctx.dropBeam = createDropBeam(scene, ship); entities.add(ctx.dropBeam);   // THE DROP, a relic
entities.add(createDrones(scene, ctx));
ctx.backingDrones = createBackingDrones(ship, ctx, lasers, audio); entities.add(ctx.backingDrones);   // the Backing Vocals upgrade
entities.add(createPlayer(ship, ctx));          // makes ctx.player (shields + hull)
// AI pilots, built once; the lobby sets each one's ship, team and colour (see modes.js).
const pool = Array.from({ length: Math.max(CONFIG.lobby.maxPilots, CONFIG.run.maxShips) - 1 }, (_, i) => createFighter(scene, ctx, { kind: 'foe', accent: CONFIG.foeColors[i % CONFIG.foeColors.length] }));   // (a campaign mission may use more of them than the lobby)
ctx.fighters = { all: pool.map((x) => x.enemy) };
ctx.fighters.ally = ctx.fighters.all[0]; ctx.fighters.foes = ctx.fighters.all.slice(1);   // (old names, used by the test scripts)
ctx.enemy = ctx.fighters.all[0];
for (const x of pool) entities.add(x);
// A mission with more ships than that (a station's parts are ships too: run/assault.js) adds pilots the first time it is flown.
ctx.fighters.ensure = (n) => { while (ctx.fighters.all.length < n) { const x = createFighter(scene, ctx, { kind: 'foe', accent: CONFIG.foeColors[ctx.fighters.all.length % CONFIG.foeColors.length] }); ctx.fighters.all.push(x.enemy); entities.add(x); } };
const classes = createClasses(ctx, { ship, cockpit, lasers });   // which ship you fly (Talon / corvette): ctx.classes
const seats = createSeats(ctx, { scene, ship, camera, rig, seatCal: seat, interior, classes, reticle, glowMat: cockpit.glowMat });   // pilot / turret seats and the autopilot
const turretCams = createTurretCams({ renderer, scene, ship, ctx }); ctx.turretCams = turretCams;   // video windows of the turret views (corvette bridge)
ctx.turretGuns = createTurretGuns(scene, ctx, ctx.warmMeshes);   // the guns you work from a turret: plasma / flak
entities.add({ update(dt) { ctx.turretGuns.update(dt); } });
entities.add(seats.proxy);                       // (its bolts in flight)
entities.add({ update(dt) { if (ctx.turrets && ctx.classes.big() && ctx.game && ctx.game.state === 'playing') ctx.turrets.update(dt); } });   // the AI gunners on your corvette
const modes = createModes(ctx);                 // makes ctx.ships / ctx.applyMode
createSpawns(ctx);                              // where ships start (team groups) and come back (far from enemies)
const match = createMatch(ctx, camera);         // lives, respawn fade, spectating, match end
entities.add(createCanopyDamage(ctx, { ship, cockpit }));   // cracks in the glass when the hull is nearly gone, and what you hear through it
entities.add(createComfort(camera, entities));  // crash comfort vignette (narrows the view during an impact)
entities.add(createCollisions(ctx));            // solid asteroids
entities.add(world.planetEntity);               // the big planet (or ice giant, or neutron disk): its danger zone and the burn damage
entities.add(createHud(view, entities, ctx));
entities.add(createStatusArcs(view));           // your shield and hull beside the crosshair
entities.add(createThrottleArc(view));          // where the throttle is set, outside the shield arc
entities.add(createSpeedArc(view));             // your real speed, outside the hull arc, with arrows where full turning starts
const targeting = createTargeting(ship, view);
ctx.targeting = targeting;
entities.add(targeting);
entities.on('fire', (e) => {
  if (e && e.heavy) { // rhythm mode's heavy shot
    if (e.drop) audio.drop(); else { audio.heavyLaser(e.grade); if (e.bolts > 2) audio.chord(e.bolts); }
    const B = CONFIG.rhythm.shotBuzz, b = e.drop ? B.drop : e.perfect ? B.perfect : B[e.grade] || B.good;
    xrInput.pulse('right', ...b.quest);
    desktopInput.rumble(...b.pad);
    return;
  }
  audio.laser();
  xrInput.pulse('right', 0.25, 25);
  desktopInput.rumble(0.0, 0.25, 40);
});
entities.on('targetSelected', () => {
  audio.select();
  xrInput.pulse('right', 0.3, 30);
  desktopInput.rumble(0.0, 0.3, 50);
});
entities.on('hit', (e) => {
  const T = CONFIG.rhythm.tricks;   // CROWD SURFING: a PERFECT hit refills some boost
  if (T.surf && e.perfect && !e.chord) flight.state.boostCharge = Math.min(1, flight.state.boostCharge + T.surfBoost[T.surf - 1]);
  if (ctx.rhythm && !(e.target && e.target.ore)) ctx.rhythm.noteHit(e.shot, !!(ctx.run && ctx.run.inMission));   // the combo
  reticle.hitFlash();
  audio.hit();
  xrInput.pulse('right', 0.5, 40);
});
entities.on('droneDestroyed', () => {
  audio.explosion();
  xrInput.pulse('right', 1.0, 150);
  desktopInput.rumble(0.8, 0.6, 250);
});

// Where something is, for the ears: left / right of where your head points, and how far behind it (audio.from).
const earPos = new THREE.Vector3(), earQuat = new THREE.Quaternion(), earDir = new THREE.Vector3();
function placeOf(position) {
  if (!position) return null;
  camera.getWorldPosition(earPos); camera.getWorldQuaternion(earQuat).invert();
  earDir.copy(position).sub(earPos);
  if (earDir.lengthSq() < 1) return null;
  earDir.normalize().applyQuaternion(earQuat);
  return { pan: Math.max(-1, Math.min(1, earDir.x)) * CONFIG.audio.direction.pan, behind: Math.max(0, earDir.z) };
}
// The nearest enemy's engine (audio.enemyEngine): louder as it closes in, its pitch bending as it passes.
let foeSoundT = 0;
function foeEngineSound(dt, on) {
  const E = CONFIG.audio.enemyEngine;
  if ((foeSoundT -= dt) > 0) return;
  foeSoundT = 1 / E.updateHz;
  let best = null, bd = E.range;
  if (on && ctx.player && !ctx.player.dead) for (const f of ctx.fighters.all) {
    if (!f.active || f.dead || f.out || f.team === ctx.player.team) continue;
    const d = f.position.distanceTo(ship.position); if (d < bd) { bd = d; best = f; }
  }
  if (!best) { audio.enemyEngine(0); return; }
  const v = best.velocity, u = flight.state.velocity, r = earDir.copy(best.position).sub(ship.position).divideScalar(Math.max(1, bd));
  const closing = v && u ? (u.x - v.x) * r.x + (u.y - v.y) * r.y + (u.z - v.z) * r.z : 0;
  audio.enemyEngine(Math.pow(1 - bd / E.range, 1.5), placeOf(best.position) || { pan: 0, behind: 0 }, Math.max(0.7, Math.min(1.5, 1 + closing * E.doppler)));
}

entities.on('rockHit', ({ point, source }) => { if (ctx.mines) ctx.mines.shot(point, source); });   // a bolt that hit a mine sets it off
entities.on('rockHit', ({ point }) => audio.from(placeOf(point), () => audio.rockHit(Math.max(0, 1 - point.distanceTo(ship.position) / 700))));
// Mines: a beep while one is about to go off near you, a bang when it does. Beat gates: the zap of flying through a live curtain.
entities.on('mineArmed', ({ distance }) => { if (distance < 140) { audio.select(); xrInput.pulse('right', 0.4, 40); xrInput.pulse('left', 0.4, 40); } });
entities.on('mineBlast', ({ point, distance }) => { if (distance < 1200) audio.from(placeOf(point), () => audio.explosion()); });
entities.on('enemyFire', ({ position, distance, ally, note }) => { const c = Math.max(0, 1 - distance / 900) * (ally ? 0.6 : 1); audio.from(placeOf(position), () => { if (note !== undefined) audio.choirNote(c, note); else audio.enemyLaser(c); }); });   // (a Choir pilot sings its shot: factions)
// A hostile ship goes down: you only feel it in your hands when you did it (or it was close).
entities.on('enemyDestroyed', ({ enemy, byPlayer, distance }) => {
  if (byPlayer && ctx.rhythm) ctx.rhythm.noteKill();
  audio.from(placeOf(enemy && enemy.position), () => audio.explosion());
  if (byPlayer || distance < 400) { xrInput.pulse('right', 1.0, 150); desktopInput.rumble(0.8, 0.6, 250); }
});
entities.on('allyDestroyed', ({ enemy }) => audio.from(placeOf(enemy && enemy.position), () => audio.explosion()));
// You got hit: sound plus buzz in both VR controllers / the Xbox pad. Hull hits are much heavier.
entities.on('playerHit', (e) => {
  if (e.planet) { if (e.hullHit) audio.hullHit(); else audio.shieldHit(); desktopInput.rumble(0.25, 0.5, 120); return; } // burning in the atmosphere
  if (e.asteroid) { if (e.shieldBroke) audio.shieldDown(); return; } // the crash handler below does sound + rumble
  const where = e.source && e.source !== ctx.player ? placeOf(e.source.position) : null;   // (a shot: from the side it came from)
  if (e.hullHit) {
    audio.from(where, () => audio.hullHit());
    xrInput.pulse('right', 1.0, 200); xrInput.pulse('left', 1.0, 200);
    desktopInput.rumble(1.0, 0.8, 300);
  } else {
    audio.from(where, () => audio.shieldHit());
    xrInput.pulse('right', 0.45, 80); xrInput.pulse('left', 0.45, 80);
    desktopInput.rumble(0.3, 0.7, 120);
  }
  if (e.shieldBroke) audio.shieldDown();
});
// Crashing into an asteroid: crunch and rumble scaled by how hard you hit.
entities.on('asteroidBump', ({ impact }) => {
  const k = Math.max(0.25, Math.min(1, impact / 200));
  audio.crash(k);
  xrInput.pulse('right', k, 60 + 200 * k); xrInput.pulse('left', k, 60 + 200 * k);
  desktopInput.rumble(k, k * 0.8, 100 + 300 * k);
});
entities.on('playerDestroyed', (e = {}) => {
  if (e.adrift) return;   // (that ship blew up when you ejected)
  audio.explosion();
  xrInput.pulse('right', 1.0, 500); xrInput.pulse('left', 1.0, 500);
  desktopInput.rumble(1.0, 1.0, 600);
});

// A boss jumps in and hails you (run/bossHail.js)
entities.on('bossJump', ({ boss, position }) => {
  audio.from(placeOf(position), () => audio.jumpIn(boss ? 1 : 0.3));
  if (boss) { xrInput.pulse('right', 0.6, 250); xrInput.pulse('left', 0.6, 250); desktopInput.rumble(0.6, 0.3, 350); }
});
// A carrier has arrived (run/oratorio.js): its foghorn, with the music held back under it, and you feel it in your hands
entities.on('foghorn', ({ position, ours }) => {
  audio.from(placeOf(position), () => (ours ? audio.ourHorn() : audio.foghorn())); if (ctx.rhythm && ctx.rhythm.duck) ctx.rhythm.duck(2.7, CONFIG.audio.foghorn.duck);
  xrInput.pulse('right', 0.45, 2500); xrInput.pulse('left', 0.45, 2500); desktopInput.rumble(0.5, 0.1, 2500);
});
// The Fat Cat's jammer (run/bossTricks.js): your boost goes dead, comes back, or fizzles as you try it
entities.on('jam', ({ on }) => { if (on) audio.misfire(); else audio.jam('boost'); xrInput.pulse('left', 0.7, on ? 300 : 120); desktopInput.rumble(0.4, 0.5, on ? 300 : 120); });
// The Maestoso's volley (run/bossTricks.js): its guns lock, the count, all of them at once
entities.on('volley', ({ step }) => {
  audio.volley(step);
  const k = [0.2, 0.35, 0.5, 0.7, 1][step]; xrInput.pulse('right', k, 90); xrInput.pulse('left', k, 90); desktopInput.rumble(k, k / 2, 90);
});
// The Magnificat loses a singer (run/bossTricks.js): a sad falling pair of notes; the last one also cracks the shield
entities.on('singerDown', ({ left }) => { audio.choirNote(1, 7); setTimeout(() => audio.choirNote(1, 0), 260); if (!left) audio.shieldDown(); });
// The Precentor takes the music, or it comes back: with a brass hit if you kept the beat (run/bossTricks.js)
entities.on('silence', ({ on, won }) => { if (on) audio.steal(); else if (won) { audio.slam(2); xrInput.pulse('right', 1, 200); xrInput.pulse('left', 1, 200); desktopInput.rumble(1, 0.7, 200); } });
entities.on('jamPress', () => { audio.misfire(); xrInput.pulse('left', 0.5, 80); desktopInput.rumble(0.2, 0.4, 80); });
// The carriers' big guns (world/carrierBattle.js), a shot every half beat: loud and in your hands only when they are near
entities.on('salvoFired', ({ from }) => { const d = from.distanceTo(ship.position), c = 0.12 + 0.55 * Math.max(0, 1 - d / 1600); audio.from(placeOf(from), () => audio.bigGun(c)); if (d < 500) { xrInput.pulse('right', 0.25, 90); xrInput.pulse('left', 0.25, 90); desktopInput.rumble(0.25, 0.2, 90); } });
entities.on('salvo', ({ distance, at }) => {
  const k = 1 - distance / 700; if (k <= 0) return; audio.from(placeOf(at), () => audio.explosion());
  xrInput.pulse('right', k * 0.7, 110); xrInput.pulse('left', k * 0.7, 110); desktopInput.rumble(k * 0.7, k / 2, 120);
});
entities.on('phaseCard', () => { audio.slam(2); xrInput.pulse('right', 0.6, 160); xrInput.pulse('left', 0.6, 160); desktopInput.rumble(0.5, 0.4, 160); });   // (world/phaseCards.js)
entities.on('playerRepaired', () => audio.select());
// Parts of a carrier (world/carrierParts.js): a dome or a bay goes, the reactor lies open, the reactor blows
entities.on('carrierPart', ({ part }) => { if (part.kind === 'turret') return; const k = Math.max(0.15, 1 - part.position.distanceTo(ship.position) / 900); audio.from(placeOf(part.position), () => audio.explosion()); xrInput.pulse('right', k, 160); xrInput.pulse('left', k, 160); desktopInput.rumble(k, k / 2, 180); });
entities.on('reactorOpen', () => audio.shieldDown());
entities.on('reactorBlown', () => { audio.slam(2); xrInput.pulse('right', 1, 300); xrInput.pulse('left', 1, 300); desktopInput.rumble(1, 0.8, 300); });
// The scan of the Oratorio (run/oratorio.js): a tick a second, and a chord when it is done
entities.on('scanTick', ({ k }) => { audio.choirNote(0.35, Math.round(k * 12)); xrInput.pulse('left', 0.25, 50); });
entities.on('scanned', () => { audio.slam(2); xrInput.pulse('right', 0.7, 200); xrInput.pulse('left', 0.7, 200); desktopInput.rumble(0.6, 0.4, 200); });
entities.on('bossHail', ({ on }) => audio.hail(on));
entities.on('bossSlam', ({ step }) => {
  audio.slam(step);
  xrInput.pulse('right', 1, 160); xrInput.pulse('left', 1, 160); desktopInput.rumble(1, 0.7, 200);
});

const eject = createEject(ctx, { scene, ship, rig, camera, element: renderer.domElement, xrInput, desktopInput, audio });   // the ejector seat: ctx.eject
ctx.cockpitHandles = instruments;
const body = createPilotBody(ctx, { ship, rig, camera, xrInput }); eject.keep(body.mesh);   // you, in your seat: gloves, arms, chest, legs (ctx.body)
const perf = createPerf({ renderer, ship, ctx }); ctx.perf = perf;
const pauseMenu = createPauseMenu({ ship, camera, element: renderer.domElement, ctx, audio });   // Esc / Start: pause, resume or quit to the lobby

createItems(ctx);               // campaign upgrades: ctx.items.apply / restore
createRadio(ctx, audio);        // the voices on the radio: ctx.radio
entities.add(createChatter(ctx));   // ...and what your wingmen say
const run = createRun(ctx);   // the campaign run: state, money, saving (src/run/)

// --- Launch screen: the game starts on it, and returns to it when you are destroyed ---
const launchScreen = createLaunchScreen({
  ship, camera, element: renderer.domElement, ctx, audio, modes, match,
  onLaunch() { // a fresh sortie: ship back at the start, moving slowly
    ship.position.set(0, 0, 0);
    ship.quaternion.identity();
    flight.reset();
    controls.throttle = CONFIG.flight.launchThrottle;
    updateHelp();
  },
});
// Quest: a laser from the right controller to point and click on the lobby / pause panels.
const runScreen = createRunScreen({ ship, camera, element: renderer.domElement, ctx, audio, run, launchScreen });   // the sector map and mission results
entities.add(createBossTricks(ctx, { scene }));   // campaign: what is special about each boss (run/bossTricks.js)
entities.add(createRelics(ctx));      // campaign: the relics that work while you fly (run/relics.js)
entities.add(createFormation(ctx));   // campaign: your fleet on your wing until the fight starts (run/formation.js)
entities.add(createObjectives(ctx, { scene, ship }));   // mission scripts: ambush, hold the line, rings, mining ... (run/objectives.js)
entities.add(createCarrierBattle(ctx, { scene }));   // stock, big guns and phases of a carrier battle: ctx.battle
createDeparture(ctx, { scene, ship });          // ...and the jump gate you leave a won one through: ctx.departure
entities.add(createOratorio(ctx, { scene }));     // the end of the campaign: the Choir's carrier jumps in: ctx.oratorio
const hyper = createHyperspace(ctx, { ship, fade: match.fade, audio });   // the tunnel between two missions: ctx.hyper
entities.add(createRunHud(ship, ctx));          // credits counter during a run mission
const calibrate = createCalibrate({ ship, camera, element: renderer.domElement, ctx, audio });   // tap along to a click (title screen, pause menu)
const deck = createMixingDeck({ ship, camera, element: renderer.domElement, ctx, audio });   // difficulty faders (lobby, Patchbay, sector map, pause menu)
const controlsScreen = createControlsScreen({ ship, camera, element: renderer.domElement, ctx, audio });   // which button does what (settings, pause menu)
const titleScreen = createTitleScreen({ ship, camera, element: renderer.domElement, ctx, audio });
ctx.titleScreen = titleScreen;
const settingsScreen = createSettingsScreen({ ship, camera, element: renderer.domElement, ctx, audio });   // look, VR detail, sound, difficulty (from the title screen)
const patchbay = createPatchbay({ ship, camera, element: renderer.domElement, ctx, audio, run });   // the home screen between runs
const garage = createGarage({ ship, camera, element: renderer.domElement, ctx, audio, run, fade: match.fade });   // the ship you start in, its colours and name, and your suit: ctx.openGarage
const singleScreen = createSingleScreen({ ship, camera, element: renderer.domElement, ctx, audio, run }); ctx.singleScreen = singleScreen;   // any one mission, with any fleet
ctx.profiles = createProfiles(ctx);   // several players on one device, each with their own campaign
const playersScreen = createPlayersScreen({ ship, camera, element: renderer.domElement, ctx, audio });
const duel = createDuel(ctx, { lasers, world });   // one against one with another player: ctx.duel (src/net/)
const duelScreen = createDuelScreen({ ship, camera, element: renderer.domElement, ctx, audio }); ctx.duelScreen = duelScreen;
const vrPointer = createVRPointer({ xrInput, targets: [controlsScreen.pointerTarget, calibrate.pointerTarget, deck.pointerTarget, titleScreen.pointerTarget, settingsScreen.pointerTarget, singleScreen.pointerTarget, duelScreen.pointerTarget, playersScreen.pointerTarget, patchbay.pointerTarget, ...garage.pointerTargets, pauseMenu.pointerTarget, eject.pointerTarget, launchScreen.pointerTarget, runScreen.pointerTarget] });

// --- Warm-up: make the graphics card build every shader NOW (while loading) instead of the
// first time an explosion, a laser bolt or the enemy's shield bubble appears mid-fight.
// A first-time shader build can freeze a PC for a noticeable moment.
function warmUp() { if (ctx.flightDeck) ctx.flightDeck.lend(buildShaders); else buildShaders(); }
function buildShaders() {
  if (MULTIVIEW) standIns(scene);
  if (ctx.ink) ctx.ink.scan();   // patch new models for the ink look FIRST, or their shaders are built twice (now, and again mid-fight)
  const saved = [];
  scene.traverse((o) => { saved.push([o, o.visible]); o.visible = true; });
  const extras = [];
  for (const [geo, mat] of ctx.warmMeshes) { const m = new THREE.Mesh(geo, mat); scene.add(m); extras.push(m); }
  if (MULTIVIEW) renderer.compileAsync(scene, camera).catch(() => {}); else renderer.compile(scene, camera);
  for (const m of extras) scene.remove(m);
  for (const [o, v] of saved) o.visible = v;
}

// --- Help overlay (PC only) ---
const overlay = document.getElementById('help');
const speedEl = document.getElementById('speed');
let helpOpen = false, helpWas = false; // the info panel starts closed: H or the pad's Back/View button toggles it (PC only)
function updateHelp() { overlay.style.display = (helpOpen && ctx.game.state === 'playing' && !renderer.xr.isPresenting) ? '' : 'none'; }
entities.on('menuOpen', updateHelp);
updateHelp();
renderer.xr.addEventListener('sessionstart', () => {
  if (liveScale.busy) return;   // (only the resolution changes)
  vrDetailSession = vrDetail;
  audio.start(); seat.restart(); updateHelp();
  // The Quest's Menu (and Meta) button never reaches the page: the browser opens its own overlay and the session
  // loses focus ('visible-blurred' or 'hidden'). Pause the game when that happens, so Menu works as pause.
  const session = renderer.xr.getSession();
  // a steady refresh rate (CONFIG.render.xrFrameRate) rather than the headset's default, which may be 90 Hz
  const hz = CONFIG.render.xrFrameRate;
  if (session && hz && session.updateTargetFrameRate && session.supportedFrameRates && Array.from(session.supportedFrameRates).includes(hz)) session.updateTargetFrameRate(hz).catch(() => {});
  if (session) session.addEventListener('visibilitychange', () => { if (session.visibilityState !== 'visible') pauseMenu.pause(true); });
});
renderer.xr.addEventListener('sessionend', () => {
  updateHelp();
  camera.rotation.set(0, 0, 0);
  camera.position.set(...CONFIG.render.desktopEye); // back to the desktop view
  rig.position.set(0, 0, 0); rig.quaternion.identity();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Game loop ---
const draw = () => { body.update(renderer.xr.isPresenting); eject.draw(deckHall.draw); };   // (the hangar, or the arena)
const look = { yaw: 0, pitch: 0 }; // current head turn from the d-pad (radians)
let last = performance.now(), inkWas = false, stateWas = null;
let mvScan = 0;
// PC only: while a menu is up (out in space, a little above the nose) the view tilts up to it and closes in; it eases back afterwards.
let gaze = 0, tilt = 0, gazeFov = CONFIG.render.desktopFov;   // gaze: 0 = straight ahead, 1 = at the menu; tilt: the same in radians
function gazeAtMenu(dt) {
  const fov = menuFov(), to = fov ? 1 : 0, k = 1 - Math.exp(-dt * CONFIG.desktop.lookSmoothing), ease = (v, goal, near) => (Math.abs(goal - v) < near ? goal : v + (goal - v) * k);
  gaze = ease(gaze, to, 0.001); gazeFov = ease(gazeFov, fov || CONFIG.render.desktopFov, 0.02);
  tilt = gaze * menuUpDeg() * Math.PI / 180;
  if (camera.fov !== gazeFov) { camera.fov = gazeFov; camera.updateProjectionMatrix(); }
}
// The view while the game itself stands still behind a menu. (A gunner's view stays along the barrels.)
function menuView(dt) {
  gazeAtMenu(dt);
  if (!seats.gunner) camera.rotation.set(look.pitch + tilt, look.yaw, 0, 'YXZ');
}
function turnHead(dt) {
  const k = 1 - Math.exp(-dt * CONFIG.desktop.lookSmoothing);
  look.yaw += (-controls.lookYaw * CONFIG.desktop.lookMaxYaw - look.yaw) * k;
  look.pitch += (controls.lookPitch * CONFIG.desktop.lookMaxPitch - look.pitch) * k;
}
renderer.setAnimationLoop(() => {
  const now = performance.now();   // (also the start of this frame's CPU work: the perf readout's 'game' time)
  perf.frame();
  const dt = Math.min((now - last) / 1000, 0.1); // cap so a hiccup cannot teleport the ship
  last = now;
  const inVR = renderer.xr.isPresenting;
  const thrWas = controls.throttle;
  if (inVR) xrInput.update(controls, dt); else desktopInput.update(controls, dt);
  if (!inVR) { if (controls.inkToggle && !inkWas) ink.toggle(); inkWas = !!controls.inkToggle; }
  if (!deckHall.sitting) vrPointer.update(controls, inVR);   // (Quest menus: the beam may take the trigger for a click)
  const busy = loading.update(dt); hyper.update(dt);
  if (busy) { if (inVR) { seat.update(controls.recenterSeat); controls.recenterSeat = false; } else { turnHead(dt); gazeAtMenu(dt); camera.rotation.set(look.pitch + tilt, look.yaw, 0, 'YXZ'); } body.update(inVR); loading.draw(); return; }   // a mission is loading: look around, nothing else moves
  if (deckHall.update(dt, inVR)) { if (inVR) { seat.update(controls.recenterSeat); controls.recenterSeat = false; } else { turnHead(dt); gazeAtMenu(dt); camera.rotation.set(look.pitch + tilt, look.yaw, 0, 'YXZ'); } controls.throttle = thrWas; ink.update(dt, camera); draw(); return; }   // in the hangar: taking your seat, or flying out
  if (deckHall.docked) audio.hangarAir();
  if (controlsScreen.update(dt, controls, inVR) || calibrate.update(dt, controls, inVR) || deck.update(dt, controls, inVR)) { controls.throttle = thrWas; if (!inVR) menuView(dt);   /* (moving through a menu does not move the throttle) */ if (inVR) { seat.update(controls.recenterSeat); controls.recenterSeat = false; } draw(); return; }   // measuring the sound delay, or at the mixing deck: everything waits
  if (pauseMenu.update(dt, controls, inVR)) { controls.throttle = thrWas; if (!inVR) menuView(dt); draw(); return; }   // paused: everything stands still
  if (duel.frozen) { controls.throttle = thrWas; duel.still(dt); if (inVR) { seat.update(controls.recenterSeat); controls.recenterSeat = false; } draw(); return; }   // two players, and one of them paused: both games stand still
  if (duel.on && pauseMenu.paused) { controls.throttle = thrWas; controls.fire = controls.boost = controls.driftToggle = false; controls.pitch = controls.yaw = controls.roll = controls.thrustX = controls.thrustY = controls.thrustZ = 0; }   // (the menu is open but the duel goes on: hands off)
  duel.update(dt);
  ctx.elapsed += dt;
  if (!inVR) { if (controls.helpToggle && !helpWas) { helpOpen = !helpOpen; updateHelp(); } helpWas = !!controls.helpToggle; }
  if (inVR) { seat.update(controls.recenterSeat); controls.recenterSeat = false; }

  // D-pad head look (PC only): turn the camera inside the cockpit, easing back to centre when released.
  if (!inVR) {
    turnHead(dt); gazeAtMenu(dt);
    // Hits rattle the view (desktop only: shaking the view in VR is nauseating).
    const sh = ctx.player ? ctx.player.shake : 0;
    camera.rotation.set(look.pitch + tilt + (Math.random() - 0.5) * 0.06 * sh, look.yaw + (Math.random() - 0.5) * 0.06 * sh, (Math.random() - 0.5) * 0.08 * sh, 'YXZ');
    if (seats.gunner) seats.poseCamera(camera);   // in a turret the view follows the barrels
  }

  eject.control(dt, controls, inVR);   // pulling the handle, and everything you do out there
  if (ctx.player && (ctx.player.dead || ctx.player.critical > 0)) controls.fire = false; // a wrecked ship (or a spectator) cannot shoot
  ctx.bossHail.control(controls, dt);   // (your guns are quiet while a boss hails you)
  if (match.controlsLocked) { controls.pitch = controls.yaw = controls.roll = 0; controls.boost = false; controls.driftToggle = false; controls.thrustX = controls.thrustY = controls.thrustZ = 0; } // a wreck just coasts: no spinning
  if (ctx.objective.sound.live) ctx.objective.sound.hands(controls);   // SOUNDCHECK: your buttons play sounds, and the ship stands still
  match.update(dt);
  let inMenu = launchScreen.update(dt, inVR);                // true while the launch screen is up
  if (titleScreen.update(dt, inVR)) inMenu = true;           // ...or the title screen
  if (settingsScreen.update(dt, inVR)) inMenu = true;        // ...or its settings
  if (singleScreen.update(dt, inVR)) inMenu = true;          // ...or the single mission screen
  if (playersScreen.update(dt, inVR)) inMenu = true;         // ...or the players
  if (duelScreen.update(dt, inVR)) inMenu = true;            // ...or the duel screen
  if (patchbay.update(dt, inVR)) inMenu = true;              // ...or the Patchbay
  if (garage.update(dt, inVR)) inMenu = true;                // ...or the ships and the pilot
  if (runScreen.update(dt, inVR)) inMenu = true;             // ...or the campaign's sector map / results
  if (!inMenu) seats.update(dt, controls, inVR, xrInput);    // corvette: seat swaps, turret aim
  if (duel.holding) { controls.fire = false; controls.throttle = thrWas; audio.engine(0, false, false); }   // (waiting for the other player: everything stands still)
  else if (inMenu) { controls.fire = false; audio.engine(0, false, deckHall.docked); }   // (in the hangar: engines off)
  else {
    if (ctx.player.adrift) eject.drift(dt); else if (seats.autopilot) seats.drive(dt); else flight.update(dt, controls);   // (in a turret the AI flies)
    reverseCue();
    audio.engine(flight.state.speedFraction, flight.state.boosting, flight.state.drift);
  }
  entities.update(dt, ctx);
  ctx.beams.flush();   // (every bolt has moved: hand their places to the graphics card)
  foeEngineSound(dt, !inMenu);
  ctx.avoid.flush();   // this frame's AI obstacle checks, to the worker in one batch

  if (!inVR && !inMenu) {
    const s = flight.state;
    speedEl.textContent = seats.gunner ? `${Math.round(s.velSpeed)} m/s  |  ${seats.label()}` : s.drift
      ? `${Math.round(s.velSpeed)} m/s  |  DRIFT (engine off)`
      : `${Math.round(s.velSpeed)} m/s  |  throttle ${Math.round(controls.throttle * 100)}%  |  ${s.boosting ? 'BOOST' : 'boost'} ${Math.round(s.boostCharge * 100)}%${s.realigning ? '  |  realigning' : ''}`;
  }
  if (!ctx.player.adrift) turretCams.render(dt);
  ink.update(dt, camera); if (ctx.carriers) ctx.carriers.view(camera); if (ctx.oratorio) ctx.oratorio.view(camera);
  if (MULTIVIEW && (mvScan -= dt) <= 0) { mvScan = 0.5; standIns(scene); }   // (trial) plain stand-ins for shaders it can't draw
  // A sortie has just started (its ships, mission props and map are all in place now): build any shaders still missing
  // at once, behind the launch fade, rather than one by one the first time each thing shows up mid-fight.
  const st = ctx.game && ctx.game.state;
  if (st === 'playing' && stateWas !== 'playing') warmUp();
  stateWas = st;
  const tr = performance.now();
  perf.gpuBegin();
  draw();
  perf.gpuEnd();
  if (perf.on) perf.cpu(tr - now, performance.now() - tr);
});

// Comic-book ink look (cel shading, hatching, outlines). Made last so it sees every model.
const ink = MULTIVIEW ? noInk() : createInkStyle(scene, renderer, ship);
ctx.ink = ink;
const loading = createLoading(ctx, { scene, camera, ship, rig, body: body.mesh, stars: stars.object, world, interior, cockpit, fade: match.fade, trial: MULTIVIEW, onDone() { if (MULTIVIEW) warmUp(); stateWas = ctx.game.state; } });
ctx.loading = loading;
const deckHall = createFlightDeck(ctx, { scene, ship, rig, camera, body: body.mesh, cockpit, interior, fade: match.fade, audio, seat, xrInput, desktopInput, element: renderer.domElement, trial: MULTIVIEW });   // where the game starts: ctx.flightDeck
deckHall.rescaling = () => liveScale.busy;
warmUp();
// Your colours go on now: the ink look has been over every model (it looks for corners that are alike, which paint could make of two that are not)
for (const s of cockpit.object.children) if (s.name.startsWith('shell-collective-')) wear(s, s.name.slice(17));
for (const s of deckHall.ships) wear(s.root, s.cls);
if (!MULTIVIEW) { deckHall.update(0, false); renderer.compile(deckHall.scene, camera); }
prepaint();   // the other planets, on another core, while you are in the menus
// Swap the arena (lobby map picker). Rebuilds the world, then pre-builds its shaders.
ctx.setMap = (id) => { if (id === world.current) return; world.load(id); warmUp(); };

// Handy for testing in the browser console (and for automated checks).
window.__vrstar = ctx;
ctx.offline = offline;   // is the game saved for playing without internet (src/offline/)
ctx.CONFIG = CONFIG;   // (tests and the AI training scripts tweak numbers through this)
