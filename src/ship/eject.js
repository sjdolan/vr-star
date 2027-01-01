// ---------------------------------------------------------------------------
// eject.js - the ejector seat (Stephen's rules, 26 Dec; numbers in CONFIG.eject).
//
//   LAST CHANCE   the hull hits zero: explosions all round you, the controls are dead, and you have CONFIG.eject.lastChance seconds to get out.
//                 Not while the TELEPORTER can save you: it goes first, and until it has no ship left to put you in the handle is locked (Stephen, 1 Jan).
//   EJECTING      Quest: reach up to the striped handle over your head, hold the grip and pull down (either hand).
//                 Xbox: hold LB + RB. Keyboard: hold Backspace. It works at any time, not only when the ship is dying. The ship is lost.
//   YOUR SHIP     a flash as the charge under your seat goes off; then its jets push it down and away from you, its engines light, and it blows up ahead of you, a little below (CONFIG.eject.drop).
//                 "Below" = away from the seat you sat in: out of a belly turret the ship leaves the other way. No room for it (a tunnel, a rock,
//                 the air of a planet)? Then a moment of black, and you hang in the clear beside the explosion.
//   ADRIFT        you drift slowly the way your ship was going, and away from it (CONFIG.eject.drift), in your seat, with CONFIG.eject.oxygen seconds of air, and the fight goes on. Nobody shoots at you. You can:
//                   give up      the same as being shot down (a campaign mission: the TELEPORTER still works, otherwise the run is over)
//                   wait         your side fights on; what happens after the fight is below (campaign only)
//                   help me      the AI ship of yours that can be here first drops everything and comes. It pulls up in front of you, then a fade to black, and you
//                                fly it. Shot down on the way? Then the next one comes.
//                 Out of air = the same as being shot down.
//   WHO CAN COME  the campaign: a ship you OWN that the AI flies. A wingman's or a loaner's fighter has only the one seat, and somebody is in it.
//                 A skirmish: any AI ship on your side that you could fly. Its pilot loses a life for it, you do not.
//                 A fighter if there is one, else a corvette; never a destroyer (Stephen, 29 Dec).
//   THE FIGHT ENDS WHILE YOU ARE OUT (campaign; run/run.js endMission):
//                   won          you go on in one of your other ships. None left: the run is over.
//                   lost         a ship of yours that is still in one piece (in the hangar, say) picks you up: the mission is lost, the run is not.
//                 With nobody left to fight for you, the fight is lost.
// Not with two players. In the tutorial only in its last step (run/tutorial.js), where HELP ME is the one choice that works and the air never runs out.
//
//   ctx.eject   control(dt, controls, inVR)   main.js, every frame, right after the input is read
//               drift(dt)                     instead of flight.update while you are out
//               draw(fn)                      fn = draw the picture; hides the ship you are no longer in
//               lastChance()                  player.js: the hull is gone. True = there is still time to get out, so do not die yet
//               verdict(result)               match.js: what the end of the fight means for somebody without a ship
//               forfeit()                     give up now (also: you quit while adrift or in a dying ship)
//   ctx.player.critical = seconds left in a dying ship (0 = it is not dying);  ctx.player.adrift = you are out there
//   Emits playerEjected { at }.  Being fetched is playerReturned { pickup: { label } }, like the TELEPORTER's.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { callSign } from '../radio/chatter.js';
import { nearStation } from '../world/keepout.js';
import { createMenuPanel } from '../ui/menuPanel.js';
import { handleParts, handleBoxParts, seatParts, fittingMat, HANDLE_AT, HANDLE_TOP } from './fittings.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const W = 1200, H = 330;

export function createEject(ctx, { scene, ship, rig, camera, element, xrInput, desktopInput, audio }) {
  const E = CONFIG.eject, run = () => ctx.run, P = ctx.player;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), euler = new THREE.Euler();
  P.critical = 0; P.adrift = false;

  // ---------------- the handle ----------------
  const root = new THREE.Group(); root.name = 'eject'; ship.add(root);
  // It hangs from a box, and that from a post to the roof of whatever you sit in: canopy, bridge or turret. Only in VR: on a PC nobody can take hold of it, and it would hang in the picture.
  const handle = new THREE.Mesh(handleParts(), new THREE.MeshBasicMaterial({ vertexColors: true })); handle.name = 'ejectHandle'; root.add(handle);
  const box = new THREE.Mesh(handleBoxParts(), new THREE.MeshBasicMaterial({ vertexColors: true })); box.position.copy(HANDLE_AT); root.add(box);
  const rod = (r, colour) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: colour, emissive: 0x14141e })); m.userData.noInk = true; root.add(m); return m; };
  const post = rod(0.013, 0x5a6078), cable = rod(0.005, 0xb8c0d8);
  const plain = new THREE.Color(1, 1, 1), hotCol = new THREE.Color(1, 0.32, 0.2);
  const hands = { left: { near: false, held: false, was: false, y: 0 }, right: { near: false, held: false, was: false, y: 0 } };
  let locked = false;  // you are trying, but the TELEPORTER goes first
  let pull = 0;        // 0 .. 1: how far the handle is out
  const seatPos = () => v.set(CONFIG.seat.x, CONFIG.seat.y, CONFIG.seat.z);
  const seatQuat = () => (CONFIG.seat.q ? q.copy(CONFIG.seat.q) : q.identity());
  // where a hand is, seen from the head of whoever sits in the seat you are in
  function handAt(hand, out) {
    const s = xrInput.spaceOf(hand); if (!s) return null;
    return out.copy(s.position).applyQuaternion(rig.quaternion).add(rig.position).sub(seatPos()).applyQuaternion(seatQuat().invert());
  }
  function place() {
    root.position.copy(seatPos()); root.quaternion.copy(seatQuat());
    handle.position.copy(HANDLE_AT); handle.position.y -= pull * E.pull;
    cable.visible = pull > 0.02; cable.position.copy(HANDLE_AT); cable.position.y += HANDLE_TOP - pull * E.pull; cable.scale.y = Math.max(0.01, pull * E.pull);
    const seat = `${ctx.shipClass}|${ctx.shipFaction}|${ctx.seats ? ctx.seats.current : 'pilot'}`;
    if (seat !== hungIn && root.visible) { hungIn = seat; hang(); }
  }
  // The post is as long as it has to be: measured once for every seat you sit in, straight up from the box, or leaning forward a little where the top is open (a turret's ring).
  const ray = new THREE.Raycaster(), hits = [];
  function hang() {
    let roof = Infinity, lean = 0;   // (roof: how far above the top of the box)
    root.updateWorldMatrix(true, false); ray.near = 0; ray.far = 2;
    const look = (o) => {
      if (!o.visible || mine.has(o) || o === ctx.view || o.isSprite) return;
      if (o.isMesh && !o.isInstancedMesh && !o.userData.inkOutline && !Array.isArray(o.material) && o.material.depthTest !== false) {
        const m = o.material, side = m.side; m.side = THREE.DoubleSide; hits.length = 0; o.updateWorldMatrix(true, false); o.raycast(ray, hits); m.side = side;
        for (const h of hits) roof = Math.min(roof, h.distance - 0.04);
      }
      for (const k of o.children) look(k);
    };
    for (const a of [0, 6, 12, 20, 30]) {
      ray.ray.origin.set(0.004, HANDLE_AT.y + HANDLE_TOP - 0.04, HANDLE_AT.z).applyMatrix4(root.matrixWorld); ray.ray.direction.set(0, Math.cos(a * DEG), -Math.sin(a * DEG)).transformDirection(root.matrixWorld);   // (from a little lower: a low canopy may touch the box)
      for (const o of ship.children) look(o);
      if (roof < Infinity) { lean = a * DEG; break; }
    }
    if (roof === Infinity) roof = 0.12;
    post.visible = roof > 0; post.position.set(0, HANDLE_AT.y + HANDLE_TOP - 0.004, HANDLE_AT.z); post.rotation.x = -lean; post.scale.y = Math.max(0.01, roof + 0.012);
  }
  let hungIn = null;
  const inHeadset = (on) => { root.visible = on; if (on) place(); };
  ctx.renderer.xr.addEventListener('sessionstart', () => inHeadset(true)); ctx.renderer.xr.addEventListener('sessionend', () => inHeadset(false));
  root.visible = !!ctx.renderer.xr.isPresenting; place();   // (at once: the title screen and the loading picture show the cockpit too, before control() has ever run)
  function pullHandle(controls) {   // Quest: 0 .. 1
    let best = 0;
    for (const side of ['left', 'right']) {
      const h = hands[side], at = handAt(side, w), grip = (controls.xr ? controls.xr[side === 'left' ? 'lg' : 'rg'] : 0) > 0.5, was = h.near;
      h.near = !!at && at.distanceTo(HANDLE_AT) < (P.critical > 0 ? E.reachDying : E.reach);
      if (h.near && !was && !grip) xrInput.pulse(side, 0.2, 15);
      if (!grip || !at) h.held = false;
      else if (!h.was && h.near) { h.held = true; h.y = at.y; xrInput.pulse(side, 0.6, 40); }   // (the squeeze has to START at the handle)
      h.was = grip;
      if (h.held) best = Math.max(best, clamp((h.y - at.y) / E.pull, 0, 1));
    }
    if (best > 0.2) controls.thrustX = controls.roll = 0;   // (the grips do something else as well: not while you pull)
    return best;
  }
  let holding = 0;
  function holdButtons(dt, controls) {   // Xbox pad, keyboard: 0 .. 1
    holding = controls.ejectHeld ? Math.min(1, holding + dt / (P.critical > 0 ? E.holdDying : E.hold)) : 0;
    return holding;
  }

  // ---------------- warnings, before you are out ----------------
  const warn = createSprite(1024, 200, 5200); ship.add(warn.mesh); warn.mesh.position.set(0, 0.62, -2); warn.mesh.scale.set(1.7, 1.7 * 200 / 1024, 1);
  function drawWarning(inVR) {
    const dying = P.critical > 0, show = dying || pull > 0.05 || locked;
    warn.mesh.visible = show; if (!show) return;
    warn.mesh.position.copy(seatPos()).add(w.set(0, 0.62, -2).applyQuaternion(seatQuat())); warn.mesh.quaternion.copy(seatQuat());
    if (!inVR) { camera.getWorldPosition(warn.mesh.position); ship.worldToLocal(warn.mesh.position); warn.mesh.quaternion.copy(camera.quaternion); warn.mesh.position.add(w.set(0, 0.62, -2).applyQuaternion(camera.quaternion)); }   // (in a turret the view turns with the gun)
    const how = inVR ? 'REACH UP: PULL THE STRIPED HANDLE' : ctx.controls.padHeld ? 'HOLD LB + RB' : 'HOLD BACKSPACE', bar = Math.round(pull * 20) / 20, blink = dying && Math.floor(ctx.elapsed * 6) % 2;
    warn.draw(`${dying}|${how}|${bar}|${blink}|${locked}`, (g, w2, h2) => {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      const line = (s, y, px, col) => { g.font = `bold ${px}px system-ui, sans-serif`; g.lineWidth = px / 5; g.strokeStyle = 'rgba(20,4,10,0.9)'; g.strokeText(s, w2 / 2, y); g.fillStyle = col; g.fillText(s, w2 / 2, y); };
      if (locked) { line('TELEPORTER READY', 56, 80, '#b9a8ff'); line('It jumps you out when this ship is lost. No need to eject', 128, 36, '#ffe27a'); return; }
      line(dying ? 'EJECT! EJECT!' : 'EJECTING...', 56, 88, blink ? '#ffffff' : '#ff5a3a');
      line(dying ? how : 'Let go to stay', 128, 44, '#ffe27a');
      g.fillStyle = 'rgba(20,4,10,0.8)'; g.fillRect(w2 / 2 - 260, 162, 520, 26); g.fillStyle = '#ff8a2a'; g.fillRect(w2 / 2 - 256, 166, 512 * bar, 18);
    });
  }

  // ---------------- the dying ship ----------------
  let killer = null, bangT = 0;
  const lesson = () => !!(ctx.game && ctx.game.lesson), taught = () => lesson() && ctx.objective.tutorial.step === 'eject';
  // The TELEPORTER has a ship to put you in when this one is lost (campaign, run/fleet.js).
  const safe = () => !!(ctx.teleport && ctx.teleport.active() && P.lives > 1 && ctx.teleport.canJump());
  const canEject = () => mayEject() && !safe();
  function mayEject() {
    return E.enabled && !P.dead && !!ctx.game && ctx.game.state === 'playing' && ctx.match.active && !ctx.match.over && ctx.match.phase === 'alive' && !(ctx.bossHail && ctx.bossHail.talking) && !(ctx.duel && ctx.duel.on) && (!lesson() || taught());
  }
  function dying(dt) {
    P.defenses.hull = P.defenses.shield = 0;   // (nothing mends it now)
    P.critical = Math.max(0.001, P.critical - dt);
    bangT -= dt;
    if (bangT <= 0) {
      bangT = E.bangEvery * (0.6 + 0.8 * Math.random());
      const r = Math.max(9, (P.radius || 5) * 1.4), a = Math.random() * 6.28;
      v.set(Math.cos(a) * r, Math.sin(a) * r * 0.7, -r * (0.6 + 1.4 * Math.random())).applyQuaternion(ship.quaternion).add(ship.position);
      ctx.explosions.spawn(v, 0.35 + 0.3 * Math.random(), 40, 0.9); audio.explosion();
      xrInput.pulse('left', 0.8, 90); xrInput.pulse('right', 0.8, 90); desktopInput.rumble(0.8, 0.8, 120);
    }
    if (P.critical <= 0.001 && !(pull > 0.35)) { P.critical = 0; P.die(killer); }   // (a pull that is well under way still counts)
  }

  // ---------------- out ----------------
  // phase: null, 'bang' (the flash, or the screen is going dark), 'drop' (your ship leaves and blows up), 'out', 'pickup' (a ship is here and pulls up in front of you), 'boarding' (going dark again), 'gone' (dead or fetched home: the picture is dark or about to be)
  let phase = null, t = 0, air = 0, want = null, helper = null, toast = '', toastT = 0, sure = 0, aloneT = 0, yaw = 0, pitch = 0, snapped = true, sel = 0, beepAt = 0, pushT = 0, easing = false;
  const base = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);   // the way your seat hangs; the look-round (yaw, pitch) goes on top
  const wreck = new THREE.Vector3(), away = new THREE.Vector3(), contact = { normal: new THREE.Vector3(), depth: 0 };
  const inRun = () => !!(run() && run().inMission);
  const home = () => !!(ctx.battle && ctx.battle.final);   // (the showdown: your own carrier has another fighter for you, world/carrierBattle.js)
  const say = (s, secs = 5) => { toast = s; toastT = secs; };

  function go() {
    if (!canEject()) return false;
    killer = P.critical > 0 ? killer : P.hitAge < 4 ? P.lastHitBy : null;
    phase = 'bang'; t = 0; air = E.oxygen; want = null; helper = null; sure = 0; aloneT = 0; toast = ''; toastT = 0; pull = holding = 0; hands.left.held = hands.right.held = false; beepAt = E.lowAir;
    wreck.copy(ship.position);
    inherit(); leaving = canDrop(); if (!leaving) ctx.seats.reset();
    P.critical = 0; P.dead = true; P.adrift = true; P.shake = 0; ctx.match.phase = 'ejected';
    if (leaving) { ctx.match.fade.set(ctx.match.fade.alpha, E.flashColor); ctx.match.fade.go({ alpha: E.flashAlpha, color: E.flashColor, seconds: E.flashSeconds }); } else ctx.match.fade.go({ alpha: 1, color: 0x000000, seconds: E.darkSeconds });
    audio.glassBreak(); audio.explosion(); xrInput.pulse('left', 1, 300); xrInput.pulse('right', 1, 300); desktopInput.rumble(1, 1, 400);
    ctx.entities.emit('playerEjected', { at: wreck });
    return true;
  }
  // ---------------- your ship leaves ----------------
  const D = E.drop, W0 = { pos: new THREE.Vector3(), q: new THREE.Quaternion(), down: new THREE.Vector3(), ahead: new THREE.Vector3() };   // where it starts, and which way it goes
  const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), inv = new THREE.Quaternion(), m5 = new THREE.Matrix4(), eye = new THREE.Vector3(), eyeQ = new THREE.Quaternion();
  const jets = createJets(); ship.add(jets.mesh);   // (kept in the scene, so that its shader is built before the fight)
  let leaving = false, hull = null, gone = false, blowAt = 0, power = 1, puffT = 0, lookT = 0;
  const size = () => Math.max(0, (P.radius || 5) - 5);
  const lit = () => D.boostAfter + size() * D.bigSeconds;   // when its engines light
  const flown = (s) => 0.5 * D.boost * Math.max(0, s - lit()) ** 2 * power;   // metres ahead
  const fallen = (s) => (D.kick * s + 0.5 * D.accel * s * s) * power;
  // How you will hang there: your seat's place, and "up" = away from the ship. (A turret: straight out of the hull, whichever side it is on.)
  function seatNow() {
    eye.copy(ship.position); eyeQ.copy(ship.quaternion);
    const g = ctx.seats.gunner;
    if (g) {
      eye.copy(seatPos()).applyQuaternion(ship.quaternion).add(ship.position);
      const U = w.copy(g.U).normalize(), B = v.copy(g.F).multiplyScalar(-1).addScaledVector(U, g.F.dot(U)).normalize();
      eyeQ.multiply(q.setFromRotationMatrix(m5.makeBasis(new THREE.Vector3().crossVectors(U, B), U, B)));
    }
    W0.down.set(0, -1, 0).applyQuaternion(eyeQ); W0.ahead.set(0, 0, -1).applyQuaternion(eyeQ);
  }
  // ---------------- how you drift: a little of your ship's motion, a bit more of it at first, and the push of the seat ----------------
  const keep = new THREE.Vector3(), goal = new THREE.Vector3(), extra = new THREE.Vector3(), push = new THREE.Vector3(), c0 = new THREE.Vector3(), c1 = new THREE.Vector3(); let driftT = 0;
  const carried = (s, out) => out.copy(keep).multiplyScalar(s).addScaledVector(extra, E.drift.ease * (1 - Math.exp(-s / E.drift.ease)));   // how far your ship's motion has taken you after s seconds (the ship itself goes along with it too)
  const pace = () => away.copy(keep).addScaledVector(extra, Math.exp(-driftT / E.drift.ease)).add(push);
  function inherit() {
    const V = ctx.flight.state.velocity, s = V.length(), K = E.drift; keep.copy(V).setLength(s > 1 ? clamp(s * K.keep, K.keepMin, K.keepMax) : 0); goal.copy(keep); extra.copy(V).setLength(s > 1 ? Math.min(K.startMax, s * K.start) : 0); driftT = 0;
  }
  // Something in the way: you slide along it instead of into it.
  const turnFrom = (n) => { for (const d of [keep, goal, extra, push]) { const into = d.dot(n); if (into < 0) d.addScaledVector(n, -into); } };
  const lowOver = (at) => (ctx.planet ? ctx.planet.entryAlt + CONFIG.planet.aiMargin + 60 - ctx.planet.altitude(at) : -1e9);   // above zero: too deep for your ships to reach you
  function drifting(dt) {
    if (phase !== 'drop') keep.lerp(goal, 1 - Math.exp(-dt));   // (it had to wait: see canDrop)
    carried(driftT, c0); driftT += dt; ship.position.add(carried(driftT, c1).sub(c0)).addScaledVector(push, dt);
    if ((pushT -= dt) <= 0) {
      pushT = 0.2;
      if (ctx.solids && ctx.solids.contact(ship.position, 10, contact)) { ship.position.addScaledVector(contact.normal, Math.min(contact.depth, 1)); if (phase !== 'drop') { turnFrom(contact.normal); push.addScaledVector(contact.normal, Math.max(0, 1 - push.dot(contact.normal))); } }
      if (phase !== 'drop' && lowOver(ship.position) > -40) turnFrom(ctx.planet.up(ship.position, c0));
    }
    pace();
  }
  function canDrop() {
    if (!D || !ctx.classes.wreck()) return false;
    seatNow(); power = 1 + size() * D.bigScale; blowAt = D.seconds + size() * D.bigSeconds;
    if (nearStation(eye, 20) || (ctx.solids && ctx.solids.blocked(eye, 6))) return false;
    if (lowOver(eye) > 0) return false;   // (too low: your ships could not reach you there)
    push.copy(W0.down).multiplyScalar(-E.drift.push);
    for (let k = 0; k < 3; k++) {   // (a rock ahead of you: less speed to begin with, or none until your ship is gone)
      let free = true;
      for (let s = 0.3; s <= blowAt && free; s += 0.3) { carried(s, w).add(eye).addScaledVector(push, s); free = !nearStation(w, 15) && !(ctx.solids && ctx.solids.blocked(w, 6)) && lowOver(w) < 0; }
      if (free) break;
      extra.multiplyScalar(k ? 0 : 0.4); if (k === 2) keep.set(0, 0, 0);
    }
    const need = D.room + (P.radius || 5); let last = 0;
    for (let s = 0.3; s <= blowAt; s += 0.3) {   // (something in the way further down: it blows up as it gets there)
      wreckAt(s, w); if (nearStation(w, 10) || (ctx.solids && ctx.solids.blocked(w, Math.min(8, P.radius || 5)))) break;
      last = s;
    }
    if (last < blowAt - 0.31) { if (Math.hypot(fallen(last), flown(last)) < need) return false; blowAt = last; }
    return true;
  }
  const wreckAt = (s, out) => carried(s, out).add(ship.position).addScaledVector(W0.down, fallen(s)).addScaledVector(W0.ahead, flown(s));
  // Behind the flash: out of the cockpit, and nearly all of your speed is gone.
  function release() {
    seatNow(); W0.pos.copy(ship.position); W0.q.copy(ship.quaternion);
    ctx.seats.reset();
    hull = ctx.classes.wreck().root; hull.userData.was = [hull.position.clone(), hull.quaternion.clone(), hull.visible];
    ship.position.copy(eye); base.copy(eyeQ); up.set(0, 1, 0).applyQuaternion(base); yaw = pitch = 0; face(); stop();
    driftT = 0; pace();
    jets.fit(hull, W0.down, W0.q); hull.add(jets.mesh); hull.visible = jets.mesh.visible = true; gone = false; puffT = 0.3; lookT = 0;
    mine.add(hull); snapped = true;
    ctx.match.fade.go({ alpha: 0, color: E.flashColor, seconds: E.clearSeconds });
  }
  function poseHull() {   // (it hangs in your own frame, which turns as you look round: so work out its place from the world's)
    if (!hull || gone) return;
    const s = Math.min(t, blowAt), on = clamp((s - lit()) * 4, 0, 1);
    carried(s, wp).add(W0.pos).addScaledVector(W0.down, fallen(s)).addScaledVector(W0.ahead, flown(s));
    wq.copy(W0.q).multiply(q.setFromEuler(euler.set(-0.012 * s * s, 0, 0.035 * s * s)));   // (nobody is flying it)
    inv.copy(ship.quaternion).invert();
    hull.position.copy(wp).sub(ship.position).applyQuaternion(inv); hull.quaternion.copy(inv).multiply(wq);
    jets.flicker(ctx.elapsed, 1 - 0.65 * on, on);
  }
  function blowUp() {
    gone = true; const s = ctx.classes.big() ? 4 : 2, r = P.radius || 5; wreck.copy(wp); stow();
    ctx.explosions.spawn(wreck, s);
    for (const k of [1, -1]) ctx.explosions.spawn(w.set(0, 0, k * r * 0.8).applyQuaternion(W0.q).add(wreck), s * 0.6);
    audio.explosion(); audio.crash(1); xrInput.pulse('left', 0.7, 250); xrInput.pulse('right', 0.7, 250); desktopInput.rumble(0.7, 0.7, 300);
  }
  function stow() {   // (the big ships' hulls are the ones you fly: back to where they belong)
    if (!hull) return;
    const [p, r, on] = hull.userData.was; hull.position.copy(p); hull.quaternion.copy(r); hull.visible = on;
    ship.add(jets.mesh); jets.mesh.visible = false; mine.delete(hull); hull = null;
    const s = ctx.flight.state; s.speedFraction = 0; s.boosting = false;
  }
  function dropping(dt, inVR) {
    if (!gone) {
      const s = ctx.flight.state; s.speedFraction = Math.max(0, 1 - t / blowAt * 0.7); s.boosting = true;   // (the roar of its engines, further and further off)
      if (t >= blowAt) blowUp();
      else if (t > blowAt - 1 && (puffT -= dt) <= 0) {   // fires break out
        puffT = 0.22; const r = P.radius || 5;
        ctx.explosions.spawn(w.set((Math.random() - 0.5) * r, r * 0.2, (Math.random() - 0.5) * 2 * r).applyQuaternion(W0.q).add(wp), 0.35 + r * 0.02, 30, 0.8); audio.explosion();
      }
    }
    if (!inVR) {   // on a PC the seat looks after it by itself; in VR you do (never turn somebody's head for them)
      v.copy(wp).sub(ship.position).applyQuaternion(inv.copy(base).invert());
      pitch += (clamp(Math.atan2(v.y, -v.z), -1.1, 0) - pitch) * (1 - Math.exp(-(t < 0.3 ? 1 : 5) * dt));
    }
    if (t >= blowAt + D.after) { phase = 'out'; easing = !inVR; arrive(); }
  }

  // In the dark: your seat is put down a little way off, with your ship blowing up in front of you and the fight behind it.
  function settle() {
    let n = 0; w.set(0, 0, 0);
    for (const s of ctx.ships) if (s !== P && !s.dead && !s.out) { w.add(s.position); n++; }
    if (n) w.divideScalar(n).sub(wreck);
    if (!n || w.lengthSq() < 2500) w.set(0, 0, -1).applyQuaternion(ship.quaternion);
    w.y *= 0.4; w.normalize(); yaw = Math.atan2(-w.x, -w.z);
    for (let k = 0; k < 12; k++) {   // the first clear spot behind the wreck, or further round it
      const a = yaw + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 30 * DEG, d = E.clearOf + (P.radius || 5) * 2;
      v.set(Math.sin(a) * d, d * 0.3, Math.cos(a) * d).add(wreck);
      if (!(ctx.solids && ctx.solids.blocked(v, 20))) { yaw = a; break; }
    }
    if (ctx.planet) { const low = ctx.planet.entryAlt + CONFIG.planet.aiMargin + 60 - ctx.planet.altitude(v); if (low > 0) v.addScaledVector(ctx.planet.up(v, w), low); }   // (thrown clear of the air, where your ships can reach you)
    base.identity(); up.set(0, 1, 0);
    ship.position.copy(v); pitch = clamp(Math.atan2(wreck.y - v.y, Math.hypot(wreck.x - v.x, wreck.z - v.z)), -0.5, 0.5) * (ctx.renderer.xr.isPresenting ? 0 : 1);
    extra.set(0, 0, 0); push.copy(v).sub(wreck).normalize(); turnFrom(push); push.multiplyScalar(E.drift.push); driftT = 0; pace(); face(); stop();
    const s = ctx.classes.big() ? 4 : 2;
    ctx.explosions.spawn(wreck, s); ctx.explosions.spawn(w.copy(wreck).add(v.set(6, 4, -5)), s * 0.6);
    arrive();
  }
  function arrive() {   // the choices
    sel = Math.max(0, choices().findIndex((c) => c.id === (inRun() && !rescuers().length ? 'wait' : 'help')));
    panel.rearm(); panel.mesh.visible = true; snapped = true;
  }
  const face = () => ship.quaternion.setFromEuler(euler.set(pitch, yaw, 0, 'YXZ')).premultiply(base);
  function stop() {   // you have no engine: nothing on the instruments, no streaks of dust
    const s = ctx.flight.state; ctx.flight.reset(); s.speed = s.speedFraction = s.velSpeed = s.throttle = 0; s.vel.set(0, 0, 0); s.velocity.set(0, 0, 0); s.forward.set(0, 0, -1).applyQuaternion(ship.quaternion);
  }

  // ---------------- who is left ----------------
  const CL = CONFIG.classes.list;
  // AI ships on your side that fight on (a freighter does not count)
  const mates = () => ctx.fighters.all.filter((f) => f.active && !f.out && !f.held && !f.remote && f.team === P.team && !(CL[f.cls] || {}).npcOnly);
  const slow = (f) => f.cls === 'corvette' || CL[f.cls].base === 'corvette';
  function rescuers() {   // (never a destroyer: too slow and clumsy to pick somebody up)
    const l = inRun() ? run().rescuers() : mates().filter((f) => !f.dead && !CL[f.cls].aiOnly);
    return l.filter((f) => !CL[f.cls].capital).map((f) => [f, f.position.distanceTo(ship.position) / Math.max(1, f.topSpeed) + (slow(f) ? 1e6 : 0)]).sort((a, b) => a[1] - b[1]).map(([f]) => f);   // (fighters first, the soonest of them in front; then corvettes)
  }
  function call(f) {
    if (helper === f) return;
    if (helper) { helper.rescue = helper.docked = false; helper.goto = null; }
    helper = f;
    if (f) { f.rescue = true; f.goto = ship.position; f.relight(); }
  }
  function choose(id) {
    if (phase !== 'out' || ctx.match.over) return;
    if (lesson() && id !== 'help') { say(id === 'quit' ? 'That ends the mission. Try HELP ME' : 'Good if your side is winning. Try HELP ME'); audio.select(); return; }
    if (id !== 'quit') sure = 0;
    if (id === 'quit') { if (sure <= 0) { sure = 4; return; } forfeit(); return; }
    if (id === 'wait') { want = 'wait'; call(null); say('Your side fights on'); }
    if (id === 'help') {
      const f = rescuers()[0];
      if (!f) { say(inRun() ? 'Nobody out here has a free seat' : 'Nobody on your side can fetch you'); return; }
      want = 'help'; call(f); say(`${f.name} is coming for you`);
      ctx.entities.emit('radio', { speaker: callSign(f), text: E.calls[Math.floor(Math.random() * E.calls.length)], color: '#7dff9a', voice: 'wing' });
    }
    audio.select();
  }

  // The last bit of its way: a curve from where it is to a spot in front of your eyes, where it ends up side-on to you.
  const dock = { from: new THREE.Vector3(), v0: new THREE.Vector3(), to: new THREE.Vector3(), v1: new THREE.Vector3(), seat: new THREE.Vector3(), T: 1, off: 0, side: 1, roll: 0 };
  const cp = new THREE.Vector3(), cv = new THREE.Vector3(), side = new THREE.Vector3(), ahead = new THREE.Vector3(), m4 = new THREE.Matrix4(), qt = new THREE.Quaternion();
  function curve(u) {   // (cp = where it is at u = 0..1, cv = its velocity there: a cubic through both ends with the speeds it has there)
    const a = u * u, b = a * u, T = dock.T;
    cp.copy(dock.from).multiplyScalar(2 * b - 3 * a + 1).addScaledVector(dock.v0, (b - 2 * a + u) * T).addScaledVector(dock.to, 3 * a - 2 * b).addScaledVector(dock.v1, (b - a) * T);
    cv.copy(dock.from).sub(dock.to).multiplyScalar(6 * (a - u) / T).addScaledVector(dock.v0, 3 * a - 4 * u + 1).addScaledVector(dock.v1, 3 * a - 2 * u);
  }
  // Is there a clear way? In front of you if it can be, or else a bit to the side. False = no: then it simply goes dark, as you are close enough.
  function planPickup(f) {
    const K = E.pickup, r = f.radius, gap = K.gap + K.perRadius * r, speed = Math.max(18, f.velocity.length());
    camera.getWorldDirection(ahead).applyQuaternion(inv.copy(base).invert()); const down = clamp(ahead.y, -0.15, 0.4), az = Math.atan2(-ahead.x, -ahead.z);
    dock.from.copy(f.position); dock.v0.copy(f.velocity).sub(away); dock.seat.copy(ship.position);
    const big = r > 12, half = r * (big ? 2.4 : 1.4), wide = r * 0.6;   // (half its length, half its width)
    // (where you can see it first, even if that is further off; to the side only when nothing in front is free)
    for (const turns of [[0, 15, -15], [35, -35], [60, -60, 80, -80]]) for (const far of [1, 1.5, 2.1]) for (const turn of turns) {
      const a = az + turn * DEG;
      ahead.set(-Math.sin(a), down, -Math.cos(a)).normalize().applyQuaternion(base); side.crossVectors(ahead, up).normalize();
      dock.to.copy(ship.position).addScaledVector(ahead, gap * far);
      const first = v.copy(dock.to).sub(dock.from).dot(side) >= 0 ? 1 : -1;   // (it crosses your view the way it was going anyway)
      for (const s of [first, -first]) {
        dock.v1.copy(side).multiplyScalar(s * K.endSpeed); dock.side = s;
        dock.T = clamp(1.5 * dock.from.distanceTo(dock.to) / speed, K.seconds[0], K.seconds[1]) * (big ? K.bigTime : 1);
        let clear = true;
        for (let i = 1; i <= 24 && clear; i++) {
          curve(i / 24);
          v.copy(cp).sub(ship.position); w.copy(cv).normalize(); v.addScaledVector(w, clamp(-v.dot(w), -half, half));   // (the part of it that is nearest to you)
          cp.addScaledVector(away, dock.T * i / 24);   // (you both drift on meanwhile)
          clear = v.length() > wide + K.keepOff && !(ctx.solids && ctx.solids.blocked(cp, r)) && !nearStation(cp, r);
        }
        if (clear) { f.docked = true; f.relight(); dock.roll = 0; return true; }
      }
    }
    return false;
  }
  function flyIn(dt) {
    const f = helper, u = phase === 'boarding' ? 1 : Math.min(1, t / dock.T);
    if (phase === 'boarding') dock.off += dt; else dock.off = Math.max(0, t - dock.T);
    curve(u); if (dock.off > 0) { cp.addScaledVector(dock.v1, dock.off); cv.copy(dock.v1); }
    f.position.copy(cp).add(v.copy(ship.position).sub(dock.seat));   // (you both drift)
    f.velocity.copy(cv).add(away); f.vel.copy(f.velocity); f.nudge.set(0, 0, 0); f.speed = cv.length();
    // nose along the curve; it leans into the turn, and in the end a little towards you, so that you look into the cockpit
    const rise = cv.dot(up); side.copy(cv).addScaledVector(up, -rise); const level = side.length() * 0.5; side.addScaledVector(up, clamp(rise, -level, level));   // (no steep dives in your face)
    m4.lookAt(v.set(0, 0, 0), side, up); qt.setFromRotationMatrix(m4);
    w.set(0, 0, -1).applyQuaternion(f.quaternion); const turn = Math.atan2(v.crossVectors(w, cv).dot(up), w.dot(cv));   // (above zero: to the left)
    const lean = u < 0.8 ? clamp(turn * 2.5, -0.7, 0.7) : -dock.side * 0.22;
    dock.roll += (lean - dock.roll) * (1 - Math.exp(-3 * dt));
    qt.multiply(q.setFromAxisAngle(v.set(0, 0, 1), dock.roll));
    f.quaternion.slerp(qt, 1 - Math.exp(-6 * dt));
  }
  function dark() { phase = 'boarding'; t = 0; ctx.match.fade.go({ alpha: 1, color: 0x000000, seconds: E.boardSeconds }); }

  // You are in the ship that came for you.
  function board(f) {
    const name = f.name;
    call(null);
    let hull = f.maxHull ? f.hull / f.maxHull : 1, label = CL[f.cls].label;
    if (inRun()) { const tp = run().board(f); if (!tp) { phase = 'out'; ctx.match.fade.go({ alpha: 0, color: 0x000000, seconds: E.lightSeconds }); return; } hull = tp.hull; label = tp.label; }
    else {
      ship.position.copy(f.position); ship.quaternion.copy(f.quaternion);
      const cls = f.cls, fac = f.faction; f.handOver(); ctx.classes.apply(cls, fac);
    }
    end();
    ctx.flight.reset(); ctx.controls.throttle = CONFIG.flight.launchThrottle;
    P.respawn(); P.protect = CONFIG.match.respawnProtect;
    const d = P.defenses; d.hull = clamp(d.maxHull * hull, 1, d.maxHull); d.shield = d.maxShield;   // (its hull as it was, its shields full)
    ctx.match.phase = 'alive';
    ctx.entities.emit('playerReturned', { lives: P.lives, pickup: { label, name } });
    ctx.match.fade.go({ alpha: 0, color: 0x000000, seconds: E.lightSeconds });
    audio.select();
  }
  function end() { call(null); stow(); phase = null; P.adrift = false; P.critical = 0; panel.mesh.visible = false; hint.visible = false; }
  // Give up: from here on it is as if you had been shot down.
  function forfeit() {
    if (P.critical > 0) { P.critical = 0; P.die(killer); return; }
    if (!P.adrift || ctx.match.over) return;
    call(null); stow(); phase = 'gone'; P.adrift = false; panel.mesh.visible = false; hint.visible = false;
    ctx.entities.emit('playerDestroyed', { killer, adrift: true });
  }
  // The end of the fight, for somebody without a ship. (A skirmish: your side won or lost, that is all.)
  function verdict(r) {
    if (!r || r.core || !P.adrift || !inRun() || run().data.trial) return;
    const home = !!run().survivor();
    if (r.outcome === 'win') { if (!home) Object.assign(r, { outcome: 'lose', stranded: true }); }
    else if (home) Object.assign(r, { outcome: 'fail', rescued: true, names: r.names || 'The fight was lost' });
    else Object.assign(r, { outcome: 'lose', stranded: true });
  }

  function out(dt, controls, inVR) {
    t += dt; toastT -= dt; sure = Math.max(0, sure - dt);
    if (phase === 'bang' && leaving) { if (t >= E.flashSeconds) { release(); phase = 'drop'; t = 0; } return; }
    if (phase === 'drop') { dropping(dt, inVR); return; }
    if (phase === 'bang') { if (t >= E.darkSeconds) { settle(); phase = 'out'; ctx.match.fade.go({ alpha: 0, color: 0x000000, seconds: E.lightSeconds }); } return; }
    const over = ctx.match.over;
    if (phase === 'pickup') {
      if (over || !helper || helper.dead) { if (helper) helper.docked = false; phase = 'out'; }
      else { flyIn(dt); if (t >= dock.T + E.pickup.showSeconds) dark(); }
      return;
    }
    if (phase === 'boarding') {
      if (!over && helper && helper.docked) flyIn(dt);
      if (over || !helper || helper.dead) { phase = 'out'; if (!over) ctx.match.fade.go({ alpha: 0, color: 0x000000, seconds: E.lightSeconds }); }
      else if (t >= E.boardSeconds) board(helper);
      return;
    }
    if (over) { call(null); return; }
    // looking round: a PC turns the seat, in VR your head does it (and the right stick turns the seat in steps)
    if (inVR) {
      const x = controls.turnStick || 0;
      if (Math.abs(x) < 0.4) snapped = false; else if (!snapped && Math.abs(x) > 0.7) { snapped = true; yaw -= Math.sign(x) * E.snapDeg * DEG; }
    } else if (easing && !look.x && !look.y) {   // (back up from the explosion)
      pitch += (-0.12 - pitch) * (1 - Math.exp(-2 * dt)); if (pitch > -0.14) easing = false;
    } else { easing = false; yaw -= look.x * E.lookRate * DEG * dt; pitch = clamp(pitch + look.y * E.lookRate * DEG * dt, -80 * DEG, 80 * DEG); }
    // the menu
    const list = choices(), inp = panel.input({ ...controls, pauseNavX: controls.chooseX, pauseNavY: 0 }, inVR);
    if (inp.x) { sel = clamp(sel + inp.x, 0, list.length - 1); audio.select(); }
    if (inp.ok) choose(list[sel].id);
    const k = controls.seatPick || 0; if (k && k !== pickWas && list[k - 1]) { sel = k - 1; choose(list[sel].id); } pickWas = k;
    if (phase !== 'out') return;
    // air
    air = Math.max(0, air - dt);
    if (air <= beepAt && air > 0) { beepAt = Math.floor(air - 0.001); audio.select(); }
    if (air <= 0 && lesson()) { air = E.oxygen; beepAt = E.lowAir; say('Out of air! Here you get some more'); }
    if (air <= 0) { forfeit(); return; }
    // nobody left to fight for you: the fight is lost (a skirmish goes on until the match says otherwise)
    const due = ctx.objective && ctx.objective.reserveDue && ctx.objective.reserveDue();   // (a boss fight: a reserve ship may still fly in)
    if (inRun() && !home() && !mates().length && !due) { aloneT += dt; if (aloneT > E.aloneSeconds) { ctx.match.conclude('lose', 'Nobody was left to fight'); return; } } else aloneT = 0;
    // the ship that is coming
    if (want === 'help') {
      if (!helper || helper.dead || !rescuers().includes(helper)) {
        const next = rescuers()[0] || null; call(next);
        if (next) say(`${next.name} is coming instead`); else { want = inRun() ? 'wait' : null; say('Nobody is left who can fetch you'); }
      }
      if (helper) {
        helper.goto = ship.position;
        if (helper.position.distanceTo(ship.position) < E.pickupRange + helper.radius * (helper.radius > 12 ? E.bigRange : 1)) { if (planPickup(helper)) { phase = 'pickup'; t = 0; } else dark(); }
      }
    }
  }
  let pickWas = 0;
  const look = { x: 0, y: 0 };

  // ---------------- what you see out there ----------------
  const panel = createMenuPanel({
    ship, camera, element, W, H, widthDeg: E.panelDeg, near: true, isOpen: () => phase === 'out' && !ctx.match.over && !ctx.paused,
    onClick: (p) => { const i = at(p); if (i >= 0) { sel = i; choose(choices()[i].id); } }, onHover: (p) => { const i = at(p); if (i >= 0) sel = i; },
  });
  function choices() {
    const camp = (inRun() && !home()) || lesson(), can = rescuers().length > 0;
    const quit = { id: 'quit', label: sure > 0 ? 'SURE?' : camp ? 'EXIT MISSION' : 'GIVE UP', sub: sure > 0 ? 'Press again' : camp ? 'As if you had been shot down' : `Lose a life (${Math.max(0, P.lives - 1)} left)`, tint: '#ff7a6a' };
    const wait = { id: 'wait', label: 'WAIT', sub: 'Watch until the fight is over', tint: '#35e0ff', on: want === 'wait' };
    const help = { id: 'help', label: 'HELP ME', sub: want === 'help' ? 'On the way' : can ? 'A ship comes to fetch you' : 'Nobody can fetch you', tint: '#7dff6b', usable: can || want === 'help', on: want === 'help' };
    return camp ? [quit, wait, help] : [quit, help];
  }
  const rect = (i, n) => { const gap = 24, bw = (W - 60 - gap * (n - 1)) / n; return { x: 30 + i * (bw + gap), y: 148, w: bw, h: 120 }; };
  const at = (p) => { const n = choices().length; for (let i = 0; i < n; i++) if (panel.inR(rect(i, n), p)) return i; return -1; };
  let key = '';
  function news() {
    if (ctx.match.over) {
      const r = ctx.match.result || {};
      return r.outcome === 'win' ? (inRun() && !run().data.trial ? 'THE FIGHT IS WON. One of your ships is coming for you' : 'THE FIGHT IS WON') : r.rescued ? 'THE FIGHT IS LOST. One of your ships is coming for you' : 'THE FIGHT IS LOST';
    }
    if (aloneT > 0) return 'Nobody is left to fight for you';
    if (toastT > 0) return toast;
    if (helper) return `${helper.name}: ${Math.round(helper.position.distanceTo(ship.position) / 10) * 10} m`;
    return want === 'wait' ? 'Your side fights on' : 'You are out. What now?';
  }
  function drawPanel(inVR) {
    const list = choices(), n = list.length, over = ctx.match.over, line = news(), secs = Math.ceil(air);
    sel = clamp(sel, 0, n - 1);
    const k = JSON.stringify([line, secs, sel, over, list]);
    const wide = 2 * 1.5 * Math.tan((inVR ? E.panelDeg : 0) * DEG / 2) || Math.min(2 * 1.5 * Math.tan(camera.fov * DEG / 2) * camera.aspect * 0.62, 1.7);
    panel.mesh.scale.set(wide, wide, 1);
    const down = inVR ? E.panelDownDeg * DEG : Math.min(camera.fov / 2 * DEG * 0.7, 0.6); panel.mesh.position.set(0, -Math.sin(down) * 1.5, -Math.cos(down) * 1.5); panel.mesh.rotation.x = -down;
    if (!inVR) panel.mesh.position.add(camera.position);
    if (k === key) return; key = k;
    const g = panel.g, S = panel.S, low = air < E.lowAir;
    g.clearRect(0, 0, W, H); S.panel(6, 6, W - 20, H - 20, low ? '#ff5a4a' : '#35e0ff', 'rgba(14,10,34,0.86)');
    if (over) { const [a, b2] = line.split('. '); S.text(a, W / 2, b2 ? 122 : 160, 64, '#ffffff'); if (b2) S.text(b2, W / 2, 212, 40, '#9fe8ff'); panel.flush(); return; }
    S.text(line, 34, 44, S.fit(line, 700, 36), '#ffffff', 'left');
    S.text(`OXYGEN ${secs}`, W - 40, 44, 40, low ? '#ff6a5a' : '#9fe8ff', 'right');
    g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(34, 84, W - 80, 26); g.fillStyle = low ? '#ff5a4a' : '#35e0ff'; g.fillRect(34, 84, (W - 80) * air / E.oxygen, 26);
    {
      list.forEach((c, i) => { const r = rect(i, n); S.button(r, c.label, { sub: c.sub, on: i === sel, tint: c.tint, usable: c.usable !== false, px: 44 }); if (c.on) { g.fillStyle = '#ee1477'; g.fillRect(r.x + 12, r.y + r.h - 14, r.w - 24, 7); } });
      S.text(inVR ? 'Left stick or point: choose   A / trigger: select   Right stick: turn the seat' : 'A / D, d-pad: choose   Enter / A: select   Right stick, arrows, mouse: look', W / 2, 291, 20, '#bcd6ea', 'center', 'normal');
    }
    panel.flush();
  }
  // a ring round the ship that is coming, or an arrow at the edge of your view towards it
  const hint = createHint(); ship.add(hint);
  function drawHint() {
    hint.visible = phase === 'out' && !!helper;
    if (!hint.visible) return;
    v.copy(helper.position).sub(ship.position).applyQuaternion(q.copy(ship.quaternion).invert());
    hint.position.copy(v.normalize().multiplyScalar(30)); hint.scale.setScalar(2.6 * (1 + 0.12 * Math.sin(ctx.elapsed * 6)));
  }
  // the chair you sit in out there
  const chair = new THREE.Group(); ship.add(chair); chair.visible = false;
  { const s = seatParts('talon', true), shell = s.shell.map((g) => (g.index ? g.toNonIndexed() : g)), mat = new THREE.MeshLambertMaterial({ color: 0x8f97b8, emissive: 0x1c1d2a });
    for (const g of shell) chair.add(new THREE.Mesh(g, mat));
    chair.add(new THREE.Mesh(s.soft, fittingMat())); }

  ctx.entities.on('playerRespawn', () => { if (phase) end(); P.critical = 0; });
  ctx.entities.on('spectate', () => { if (phase) end(); });
  ctx.entities.on('menuOpen', () => { end(); warn.mesh.visible = false; });

  const mine = new Set([root, chair, hint, warn.mesh, panel.mesh, rig]);
  const api = {
    get phase() { return phase; }, get leaving() { return leaving; }, get air() { return air; }, set air(s) { air = s; }, get want() { return want; }, get helper() { return helper; }, get pull() { return pull; }, get locked() { return locked; }, get sel() { return sel; },
    go, choose, choices, rescuers, forfeit, verdict, canEject, handle, post,   // (go .. rescuers: for the tests too)
    pointerTarget: panel.pointerTarget,
    holds: (side) => hands[side].held, keep(o) { mine.add(o); },   // (the pilot's hands and body: pilotBody.js)
    lastChance() {
      if (!canEject() || !(E.lastChance > 0)) return false;
      killer = P.hitAge < 4 ? P.lastHitBy : null; P.critical = E.lastChance; bangT = 0;
      return true;
    },
    control(dt, controls, inVR) {
      look.x = controls.yaw || 0; look.y = controls.pitch || 0;
      const playing = ctx.game && ctx.game.state === 'playing';
      locked = false;
      if (!playing) { pull = holding = 0; warn.mesh.visible = false; place(); return; }
      if (P.adrift || phase) { pull = 0; if (phase !== 'gone') out(dt, controls, inVR); controls.targetNext = controls.weaponSwap = controls.seatCycle = false; controls.seatPick = 0; }
      else if (canEject()) {
        pull = inVR ? pullHandle(controls) : holdButtons(dt, controls);
        if (pull >= 1) go(); else if (P.critical > 0) dying(dt);
      } else if (P.critical <= 0 && mayEject()) { locked = (inVR ? pullHandle(controls) : holdButtons(dt, controls)) > 0.05; pull = 0; }   // (the handle does not move)
      else { pull = holding = 0; if (P.critical > 0) { P.critical = 0; if (!P.dead && ctx.match.active && !ctx.match.over) P.die(killer); } }
      // how it looks
      const near = hands.left.near || hands.right.near, hot = P.critical > 0 ? 1 : near ? 0.7 : P.defenses.hullFraction < E.warnHull && !safe() ? 0.35 : 0;
      place();
      handle.material.color.copy(plain).lerp(hotCol, hot * (0.65 + 0.35 * Math.sin(ctx.elapsed * (P.critical > 0 ? 18 : 5))));
      drawWarning(inVR);
      chair.visible = !!phase && phase !== 'bang';
      if (phase === 'out') { drawPanel(inVR); drawHint(); } else hint.visible = false;
      panel.mesh.visible = phase === 'out';
    },
    drift(dt) {
      if (phase === 'bang') return;
      drifting(dt); face(); if (phase === 'drop') poseHull();
    },
    draw(fn) {
      if (!phase || phase === 'bang') { fn(); return; }
      const off = [];
      for (const o of ship.children) if (o.visible && !mine.has(o) && !(o.renderOrder >= 5000)) { o.visible = false; off.push(o); }
      const h = root.visible; root.visible = false;
      try { fn(); } finally { for (const o of off) o.visible = true; root.visible = h; }
    },
  };
  ctx.eject = api;
  return api;
}

function createSprite(w, h, order) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  mesh.renderOrder = order; mesh.frustumCulled = false; mesh.visible = false;
  let key = '';
  return { mesh, draw(k, fn) { if (k === key) return; key = k; g.clearRect(0, 0, w, h); fn(g, w, h); tex.needsUpdate = true; } };
}
// The flames of your ship as it leaves: four blue ones out of its back that push it down, and two at its tail when the engines light.
function createJets() {
  const one = new THREE.ConeGeometry(0.5, 1, 8, 1, true).translate(0, 0.5, 0).toNonIndexed(), n = one.attributes.position.count, pos = new Float32Array(n * 18), col = new Float32Array(n * 18);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false }));
  mesh.name = 'jets'; mesh.frustumCulled = false; mesh.visible = false;
  const box = new THREE.Box3(), b = new THREE.Box3(), m = new THREE.Matrix4(), out = new THREE.Vector3(), p = new THREE.Vector3(), turn = new THREE.Quaternion(), c = new THREE.Vector3(), h = new THREE.Vector3(), v2 = new THREE.Vector3(), ray = new THREE.Raycaster(); let feet = [], long = [];
  const aft = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);   // (a flame that points backwards)
  function write(k = 1, tail = 0) {
    feet.forEach((f, j) => { for (let i = 0; i < n; i++) {
      const y = one.attributes.position.getY(i), l = long[j] * (j > 3 ? tail * (0.9 + 0.1 * k) : k), wide = j > 3 ? 0.16 * tail : 0.22;
      p.set(one.attributes.position.getX(i) * long[j] * wide + Math.sign(one.attributes.position.getX(i)) * long[j] * 0.025, y * l, one.attributes.position.getZ(i) * long[j] * wide).applyQuaternion(j > 3 ? aft : turn).add(f).toArray(pos, (j * n + i) * 3);
    } }); geo.attributes.position.needsUpdate = true;
  }
  one.attributes.position.array.forEach((_, i) => { if (i % 3 === 1) one.attributes.position.array[i] = 1 - one.attributes.position.array[i]; });   // (narrow at the nozzle, wide and faint at the end)
  for (let j = 0; j < 6; j++) for (let i = 0; i < n; i++) { const y = one.attributes.position.getY(i), a = (1 - y) * 0.55; col.set([0.12 * a, 0.5 * a, a], (j * n + i) * 3); }
  return {
    mesh,
    fit(hull, down, q) {   // hull = its model; down = the way it has to go (in the world), q = how it lies there
      box.makeEmpty(); hull.updateMatrixWorld(true); m.copy(hull.matrixWorld).invert();
      hull.traverse((o) => { if (o.isMesh && o.geometry && o !== mesh && !o.isInstancedMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(m)); } });
      box.getCenter(c); box.getSize(h).multiplyScalar(0.5);
      out.copy(down).negate().applyQuaternion(turn.copy(q).invert()); turn.setFromUnitVectors(p.set(0, 1, 0), out);
      const way = out.y < 0 ? -1 : 1, l = Math.min(12, 1.6 + Math.min(h.x, h.z) * 0.42);
      if (!hull.userData.jets) hull.userData.jets = {};
      if (hull.userData.jets[way]) { [feet, long] = hull.userData.jets[way]; write(); return; }
      feet = []; long = []; const solid = []; hull.traverse((o) => { if (o.isMesh && o !== mesh && !o.isInstancedMesh && o.geometry && o.material && !o.material.transparent && o.material.side !== THREE.BackSide) solid.push(o); });
      for (const [x, z] of [[0.45, -0.05], [-0.45, -0.05], [0.45, 0.55], [-0.45, 0.55]]) {   // on its skin: a look straight at the hull from outside; past its edge? then nearer the middle
        let at = null;
        for (const k of [1, 0.75, 0.5, 0.3]) {
          p.set(c.x + x * k * h.x, c.y + way * (h.y + 5), c.z + z * h.z); ray.set(p.applyMatrix4(hull.matrixWorld), v2.copy(out).negate().transformDirection(hull.matrixWorld));
          const hit = ray.intersectObjects(solid, false)[0]; if (hit) { at = hit.point.clone().applyMatrix4(m); break; }
        }
        feet.push(at || new THREE.Vector3(c.x, c.y, c.z + z * h.z)); long.push(l);
      }
      for (const side of [1, -1]) {   // the engines: what sticks out furthest behind, near the middle
        let at = null;
        for (const x of [0.06, 0.12, 0.18, 0.24]) for (const y of [0, 0.25, -0.25, 0.5, -0.5]) {
          p.set(c.x + side * x * h.x, c.y + y * h.y, c.z + h.z + 5); ray.set(p.applyMatrix4(hull.matrixWorld), v2.set(0, 0, -1).transformDirection(hull.matrixWorld));
          const hit = ray.intersectObjects(solid, false)[0]; if (!hit) continue;
          const q2 = hit.point.clone().applyMatrix4(m); if (!at || q2.z > at.z) at = q2;
        }
        feet.push(at || new THREE.Vector3(c.x + side * 0.12 * h.x, c.y, c.z + h.z)); long.push(l * 1.5);
      }
      hull.userData.jets[way] = [feet, long];
      write();
    },
    flicker(t, down, tail) { const f = 1 + 0.16 * Math.sin(t * 61) + 0.1 * Math.sin(t * 97); write(f * down, f * tail); },
  };
}
function createHint() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = '#7dff6b'; g.lineWidth = 9; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.stroke();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  s.renderOrder = 5005; s.visible = false; return s;
}
