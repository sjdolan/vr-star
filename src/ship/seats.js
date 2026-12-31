// ---------------------------------------------------------------------------
// seats.js - a big ship's stations: the PILOT seat (the bridge) and one seat per turret. (Fighters: pilot only.)
//   Corvette: pilot, dorsal, ventral.  Lance: pilot + 4 turrets.  Bastion: pilot + 6 (3 per flank).
//   A destroyer's bridge has no guns: you fly it and lock targets, and its AI-crewed turrets focus on your lock.
//
//   Swap with: keys 1-7 (or Tab = next), Xbox right stick click (cycles), Quest: hold the left thumbstick click (cycles).
//   Changing seat dips the screen to black briefly (CONFIG.turrets.viewFadeSeconds), moves you, and fades back in.
//   Pilot: you fly (flight.js) and fire the bow cannons; the AI crews both turrets.
//   In a turret: the AI flies the ship (the autopilot: the same smart pilot the AI corvettes use, orbiting so the
//   enemy stays inside your arc) and crews the OTHER turret and the bow guns. You aim your turret and fire it.
//   Aiming: on a PC the stick / mouse turns the turret (and your view with it; pull back past straight up and the barrels go over the top, a 180 degree swing); in VR your head looks anywhere and
//   the turret follows where your right controller points. A glowing line shows the edge of its arc; point past that and the barrels slide
//   along it (an X shows where you point). The VR seat looks straight out from the hull and the stick turns it in steps.
//   ctx.seats = { current, gunner, autopilot, muzzle(i, out), aimDir, reticlePos, reticleQuat, go(name), ... }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createFighter } from '../enemies/fighter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { turretAllows, dirOf, azOf, elOf } from '../weapons/turrets.js';
import { createArcEdge, nearestAllowed } from '../weapons/turretArc.js';
import { createTurretPod } from './turretPod.js';
import { bindings } from '../input/bindings.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createSeats(ctx, { scene, ship, camera, rig, seatCal, interior, classes, reticle, glowMat }) {
  const T = CONFIG.turrets;
  const seats = {
    current: 'pilot', gunner: null, autopilot: false,
    aimDir: new THREE.Vector3(0, 0, -1),        // world direction the gunner's turret points
    reticlePos: new THREE.Vector3(), reticleQuat: new THREE.Quaternion(),   // ship space
    eye: new THREE.Vector3(),
    muzzle(i, out) { return ctx.turrets.muzzleWorld(seats.gunner, i, out); },
  };
  ctx.seats = seats;
  const proxy = createFighter(scene, ctx, { kind: 'foe', possess: true });   // the autopilot
  // the seats of the ship you fly now: pilot, then each turret
  const order = () => ['pilot', ...(ctx.turrets ? ctx.turrets.turrets.map((t) => t.id) : [])];
  const autopilot = proxy.enemy;
  seats.proxy = proxy;
  let pending = null, pendingT = 0, wasCycle = false, wasPick = 0;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), qi = new THREE.Quaternion();

  // The edge of what your turret reaches, and an X where you point when that is past it (turretArc.js).
  const edge = createArcEdge(ship);
  const mark = new THREE.Mesh(mergeGeometries([1, -1].map((s) => new THREE.PlaneGeometry(0.28, 2).rotateZ(s * Math.PI / 4))), new THREE.MeshBasicMaterial({ color: T.edge.haze, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  mark.scale.setScalar(CONFIG.weapons.convergence * Math.tan(T.edge.markDeg * DEG)); mark.renderOrder = 1000; mark.frustumCulled = false; mark.visible = false; mark.userData.noInk = true;
  ship.add(mark);

  const pods = {};   // the gunner's cockpit round each turret seat
  const podKey = (t) => (ctx.shipClass || '') + ':' + t.id + ':' + (ctx.shipFaction === 'collective' ? 'own' : '');
  const faceOf = (t) => (t.flank ? 1 : t.base.z > 0.5 ? -1 : 1);   // top / belly seats face away from the middle of the ship (aft turrets face aft)
  function podFor(t) { const k = podKey(t); return pods[k] || (pods[k] = createTurretPod(ship, glowMat, eyeOf(t, new THREE.Vector3()), t.up, t.flank, t.label, faceOf(t), ctx.shipFaction === 'collective' ? ctx.shipClass : null)); }
  Object.defineProperty(seats, 'pod', { get: () => (seats.gunner ? podFor(seats.gunner) : null) });
  const eyeOf = (t, out) => out.copy(t.base).addScaledVector(t.U, T.eyeLift[t.up >= 0 ? 0 : 1] * (t.scale || 1));

  // --- the VR seat ---
  // It looks straight out from the hull and turns with the stick, and the whole pod goes with it, so your own "up" stays the pod's. On a PC the
  // whole pod swings with the barrels, as your view does, so its front window is always round the crosshair.
  const axis = new THREE.Vector3(), back = new THREE.Vector3(), side = new THREE.Vector3(), turnQ = new THREE.Quaternion(), hudUp = new THREE.Vector3();
  let satInVR = false, turned = 0, stickWas = 0, hintT = 0;
  function sit(t, pod, inVR) {
    if (!pod.userData.upright) pod.userData.upright = pod.quaternion.clone();
    pod.quaternion.copy(pod.userData.upright);
    if (inVR && !t.flank) {
      // Straight out, with the hull behind your back: the bow is to your right and the stern to your left, like a flank turret's seat.
      back.copy(t.U).negate(); side.crossVectors(back, t.F);   // (side: the seat's up)
      pod.quaternion.setFromRotationMatrix(m4.makeBasis(t.F, side, back));
    }
    // your head goes in the pod's seat, facing the way it faces
    const hd = pod.userData.head;
    CONFIG.seat.x = hd.x; CONFIG.seat.y = hd.y; CONFIG.seat.z = hd.z; CONFIG.seat.q = pod.quaternion.clone();
    hudUp.set(0, 1, 0).applyQuaternion(pod.quaternion);
    satInVR = inVR; turned = 0; stickWas = 1; hintT = inVR ? 8 : 0;   // (stick: let go of it first)
    ctx.entities.emit('seatTurned', {});
  }
  // One step of the seat to the right (+1) or left (-1): the pod and your play-space turn together round your seat.
  function turnSeat(t, pod, way) {
    if (Math.abs(turned + way) * T.seatStepDeg > 90) return;   // (never round to face the hull)
    turned += way;
    turnQ.setFromAxisAngle(axis.set(0, 1, 0).applyQuaternion(pod.quaternion), -way * T.seatStepDeg * DEG);
    pod.quaternion.premultiply(turnQ); CONFIG.seat.q.copy(pod.quaternion);
    v.set(CONFIG.seat.x, CONFIG.seat.y, CONFIG.seat.z);
    rig.position.sub(v).applyQuaternion(turnQ).add(v); rig.quaternion.premultiply(turnQ);
    hudUp.applyQuaternion(turnQ); hintT = 0;
    ctx.entities.emit('seatTurned', {});
  }

  // In VR the barrels hang just below your line of sight and stay level with your seat. (On their mount they would whirl round whenever you aim
  // near straight out, the middle of your view, and stand in front of the crosshair.)
  function levelBarrels(t, on) {
    if (!on) { if (t.across) { t.across = null; t.pitchGroup.rotation.set(t.el, 0, 0); t.pitchGroup.position.copy(t.pivotRest); } return; }
    t.yawGroup.rotation.y = 0;
    back.copy(t.F).negate(); turnQ.setFromRotationMatrix(m4.makeBasis(w.crossVectors(t.U, back), t.U, back)).invert();   // (ship space -> the mount's)
    t.pitchGroup.quaternion.copy(turnQ).multiply(seats.reticleQuat);
    if (!t.across) { t.across = new THREE.Vector3(); t.pivotAt = new THREE.Vector3(); t.pivotRest = t.pitchGroup.position.clone(); }
    t.across.set(1, 0, 0).applyQuaternion(seats.reticleQuat);
    const s = t.scale || 1;
    t.pivotAt.set(0, -T.barrelDrop * s, 0.1 * s).applyQuaternion(seats.reticleQuat).add(CONFIG.seat);
    t.pitchGroup.position.copy(t.pivotAt).sub(t.base).applyQuaternion(turnQ);
  }

  function enter(name) {
    const prev = seats.current;
    seats.current = name;
    const turrets = ctx.turrets;
    for (const t of turrets.turrets) { turrets.setCrew(t.id, 'ai'); levelBarrels(t, false); }
    edge.hide(); mark.visible = false; seats.atEdge = false; seats.hint = null;
    for (const pd of Object.values(pods)) pd.visible = false;
    if (name === 'pilot') {
      seats.gunner = null; seats.autopilot = false;
      autopilot.release();
      classes.setInteriorVisible(true);
      ctx.controls.throttle = ctx.flight.state.throttle;     // carry on at the speed the autopilot left us at
      CONFIG.seat.x = CONFIG.seat.y = CONFIG.seat.z = 0; CONFIG.seat.q = null;
      camera.position.set(...CONFIG.render.desktopEye);
      reticle.setHidden(false);
      ctx.view.position.set(0, 0, 0); ctx.view.quaternion.identity();
    } else {
      const t = turrets.byId[name];
      turrets.setCrew(name, 'player');
      seats.gunner = t; seats.autopilot = true;
      if (prev === 'pilot') { autopilot.useClass(ctx.shipClass); autopilot.engage(); autopilot.orbitK = Math.max(T.autopilotOrbit, autopilot.orbitK || 0); }
      classes.setInteriorVisible(false);
      eyeOf(t, seats.eye);
      const pod = podFor(t);
      pod.visible = true;
      sit(t, pod, ctx.renderer.xr.isPresenting);
      // the gun starts out pointing the way the seat faces (if it can)
      if (!t.flank) {
        const az = faceOf(t) < 0 ? Math.PI : 0, el = 15 * DEG;
        if (turretAllows(t, dirOf(t, az, el, v))) { t.az = az; t.el = el; turrets.pose(t); }
      }
      edge.show(t, seats.eye);
      reticle.setHidden(true);
      // start looking where the turret points
      if (!ctx.renderer.xr.isPresenting) camera.position.copy(seats.eye);
    }
    for (const part of interior) part.visible = name === 'pilot';
    // the gunner's pod replaces the dome of the turret you sit in, so you can see out through its glass floor
    const ext = ctx.classes && ctx.classes.exterior;
    if (ext) for (const tp of ext.turrets) if (tp.dome) tp.dome.visible = tp.id !== name;
    if (ctx.renderer.xr.isPresenting) seatCal.restart();
    ctx.entities.emit('seatChanged', { seat: name });
  }

  function canSwap() {
    return ctx.classes && ctx.classes.big() && ctx.turrets && ctx.game && ctx.game.state === 'playing' && ctx.player && !ctx.player.dead && ctx.match && ctx.match.phase === 'alive' && !pending;
  }
  seats.go = (name) => {
    if (!order().includes(name) || name === seats.current || !canSwap()) return false;
    pending = name; pendingT = 0;
    ctx.match.fade.go({ alpha: 1, color: 0x000000, seconds: T.viewFadeSeconds });
    return true;
  };
  seats.cycle = () => { const o = order(); return seats.go(o[(o.indexOf(seats.current) + 1) % o.length]); };
  // Back to the pilot seat at once (destroyed, new life, menu).
  seats.reset = () => { pending = null; if (seats.current !== 'pilot') enter('pilot'); };
  ctx.entities.on('playerDestroyed', () => seats.reset());
  ctx.entities.on('playerReturned', () => seats.reset());
  ctx.entities.on('menuOpen', () => seats.reset());

  // Where the turret points, from your stick (PC) or your right controller (VR).
  const want = new THREE.Vector3(), goal = new THREE.Vector3();
  function aim(dt, inVR, xrInput) {
    const t = seats.gunner, c = ctx.controls;
    let az = t.az, el = t.el;
    if (inVR && CONFIG.xr.turretAim === 'point') {
      if (!xrInput.pointer(want)) return;
      want.normalize();
      const past = !turretAllows(t, want);
      if (past && !seats.atEdge) xrInput.pulse('right', 0.4, 40);
      seats.atEdge = past; mark.visible = past;
      if (past) { mark.position.copy(seats.eye).addScaledVector(want, CONFIG.weapons.convergence); mark.lookAt(w.copy(seats.eye).applyQuaternion(ship.quaternion).add(ship.position)); }
      // Swing the shortest way to the nearest place the gun can point. On its way the aim may cross a blind spot (it never stays in one):
      // stopping at the near side of it is what used to leave the turret stuck.
      nearestAllowed(t, want, goal);
      const left = t.aim.angleTo(goal), step = T.pointRate * DEG * dt;
      if (left <= step) v.copy(goal);
      else {
        axis.crossVectors(t.aim, goal); if (axis.lengthSq() < 1e-8) axis.copy(Math.abs(t.aim.dot(t.U)) < 0.9 ? t.U : t.F).cross(t.aim);
        v.copy(t.aim).applyAxisAngle(axis.normalize(), step);
      }
      t.az = azOf(t, v.normalize()); t.el = elOf(t, v);
      ctx.turrets.pose(t);
      return;
    } else if (t.up === 0) {
      // a flank turret (Bastion): the view stays upright, so the stick turns the aim left / right round the ship's up
      // and up / down, like a head; then the aim goes back into the turret's own az / el
      const r = T.playerRate * DEG * dt;
      v.copy(t.aim).applyAxisAngle(up, -(c.yaw || 0) * r);
      w.crossVectors(v, up).normalize();
      v.applyAxisAngle(w, (c.pitch || 0) * r);
      if (Math.abs(v.y) > 0.97) v.copy(t.aim);   // no looking straight up or down (the view would spin)
      az = azOf(t, v.normalize()); el = elOf(t, v);
    } else {
      const r = T.playerRate * DEG * dt;
      az += (c.yaw || 0) * r;
      el += t.up * (c.pitch || 0) * r;   // stick pulled back = look up (controls.pitch already honours the invert setting)
    }
    az = Math.atan2(Math.sin(az), Math.cos(az));
    el = clamp(el, -90 * DEG, 270 * DEG);   // (the arc check below keeps it inside the turret's reach)
    // only move to places the turret can reach: try the full move, then each axis alone (so it slides along a limit)
    for (const [a, e] of [[az, el], [az, t.el], [t.az, el]]) {
      if (turretAllows(t, dirOf(t, a, e, v))) { t.az = a; t.el = e; break; }
    }
    ctx.turrets.pose(t);
  }

  // Looking along a turret's barrels, in the ship's frame. (Top and belly turrets can go over the top; a flank turret's view stays upright.)
  const zero = new THREE.Vector3(), aimE = new THREE.Euler();
  const aimQuat = (t, out) => (t.up === 0 ? out.setFromRotationMatrix(m4.lookAt(zero, t.aim, up)) : out.setFromEuler(aimE.set(t.up * t.el, -t.az, 0, 'YXZ')));
  seats.update = (dt, controls, inVR, xrInput) => {
    // input edges
    const pick = controls.seatPick || 0;
    if (pick && pick !== wasPick) { const o = order(); if (o[pick - 1]) seats.go(o[pick - 1]); }
    wasPick = pick;
    if (controls.seatCycle && !wasCycle) seats.cycle();
    wasCycle = !!controls.seatCycle;
    // the swap itself: once the screen is dark
    if (pending) {
      pendingT += dt;
      if (pendingT >= T.viewFadeSeconds) { const n = pending; pending = null; enter(n); ctx.match.fade.go({ alpha: 0, color: 0x000000, seconds: T.viewFadeSeconds * 1.4 }); }
    }
    const t = seats.gunner;
    if (!t) return;
    const pod = podFor(t);
    if (inVR !== satInVR) { sit(t, pod, inVR); seats.atEdge = mark.visible = false; if (inVR) seatCal.restart(); }   // (the headset went on or off in the turret)
    if (inVR) {
      const s = Math.abs(controls.seatTurn || 0) > 0.6 ? Math.sign(controls.seatTurn) : 0;
      if (s && !stickWas) turnSeat(t, pod, s);
      if (s || Math.abs(controls.seatTurn || 0) < 0.3) stickWas = s;
      hintT -= dt; seats.hint = hintT > 0 ? `POINT TO AIM   ${bindings.option(bindings.vr, 'swap') ? 'LEFT' : 'RIGHT'} STICK: TURN SEAT` : null;
    }
    eyeOf(t, seats.eye);
    aim(dt, inVR, xrInput);
    edge.update(dt, seats.atEdge);
    // world aim (for the bolts) and the crosshair, in ship space
    seats.aimDir.copy(t.aim).applyQuaternion(ship.quaternion);
    seats.reticlePos.copy(seats.eye).addScaledVector(t.aim, CONFIG.weapons.convergence);
    // Which way up the crosshair and the head-up display are (+z faces the viewer): the same as the desktop camera; in VR upright for your
    // seat. (Straight above your head there is no "upright": there it keeps the way up it had, and eases back as you aim lower.)
    if (inVR) {
      hudUp.addScaledVector(v.set(0, 1, 0).applyQuaternion(pod.quaternion), Math.min(1, dt * 6)).addScaledVector(t.aim, -hudUp.dot(t.aim));
      if (hudUp.lengthSq() < 1e-6) hudUp.set(0, 0, 1).applyQuaternion(pod.quaternion);
      seats.reticleQuat.setFromRotationMatrix(m4.lookAt(zero, t.aim, hudUp.normalize()));
    } else aimQuat(t, seats.reticleQuat);
    levelBarrels(t, inVR);
    if (!inVR) pod.quaternion.copy(seats.reticleQuat);
    pod.userData.screen(ctx);
    ctx.view.position.copy(seats.eye); ctx.view.quaternion.copy(seats.reticleQuat);
    // the desktop camera follows the turret (VR: your head is free)
    if (!inVR) camera.position.copy(seats.eye);
  };
  // Desktop view in a turret: look where the barrels point.
  seats.poseCamera = (cam) => {
    const t = seats.gunner; if (!t) return;
    aimQuat(t, cam.quaternion);
  };
  // Fly the player's ship with the autopilot for one frame (instead of flight.update).
  seats.drive = (dt) => proxy.drive(dt);
  seats.label = () => seats.gunner ? `${seats.gunner.label} TURRET  |  ${ctx.turretGuns ? ctx.turretGuns.label() : ''}  |  seats: ${order().map((n, i) => `${i + 1} ${n === 'pilot' ? 'bridge' : ctx.turrets.byId[n].label.toLowerCase()}`).join(', ')} (Tab)` : null;
  return seats;
}
