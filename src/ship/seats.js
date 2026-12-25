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
//   the turret follows where your right controller points. A ring of red dots marks the blind spots.
//   ctx.seats = { current, gunner, autopilot, muzzle(i, out), aimDir, reticlePos, reticleQuat, go(name), ... }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createFighter } from '../enemies/fighter.js';
import { turretAllows, dirOf, azOf, elOf } from '../weapons/turrets.js';
import { createTurretPod } from './turretPod.js';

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

  // Blind-spot markers: red dots on a sphere round the gunner, one set per turret (built the first time you sit in it).
  const dots = {};
  function blindDots(t) {
    if (dots[t.id]) return dots[t.id];
    const pts = [];
    for (let az = -180; az < 180; az += 6) for (let el = -50; el <= 90; el += 6) {
      dirOf(t, az * DEG, el * DEG, v);
      if (!turretAllows(t, v)) pts.push(v.x * 260, v.y * 260, v.z * 260);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xff4a3a, size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    m.renderOrder = 900; m.frustumCulled = false; m.visible = false;
    ship.add(m); dots[t.id] = m;
    return m;
  }

  const pods = {};   // the gunner's cockpit round each turret seat
  const podKey = (t) => (ctx.shipClass || '') + ':' + t.id + ':' + (ctx.shipFaction === 'collective' ? 'own' : '');
  const faceOf = (t) => (t.flank ? 1 : t.base.z > 0.5 ? -1 : 1);   // top / belly seats face away from the middle of the ship (aft turrets face aft)
  function podFor(t) { const k = podKey(t); return pods[k] || (pods[k] = createTurretPod(ship, glowMat, eyeOf(t, new THREE.Vector3()), t.up, t.flank, t.label, faceOf(t), ctx.shipFaction === 'collective' ? ctx.shipClass : null)); }
  Object.defineProperty(seats, 'pod', { get: () => (seats.gunner ? podFor(seats.gunner) : null) });
  const eyeOf = (t, out) => out.copy(t.base).addScaledVector(t.U, T.eyeLift[t.up >= 0 ? 0 : 1] * (t.scale || 1));

  function enter(name) {
    const prev = seats.current;
    seats.current = name;
    const turrets = ctx.turrets;
    for (const t of turrets.turrets) turrets.setCrew(t.id, 'ai');
    for (const d of Object.values(dots)) d.visible = false;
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
      // VR: sit in the pod's seat, facing the way it faces
      const hd = pod.userData.head;
      CONFIG.seat.x = hd.x; CONFIG.seat.y = hd.y; CONFIG.seat.z = hd.z; CONFIG.seat.q = pod.quaternion.clone();
      // the gun starts out pointing the way the seat faces (if it can)
      if (!t.flank) {
        const az = faceOf(t) < 0 ? Math.PI : 0, el = 15 * DEG;
        if (turretAllows(t, dirOf(t, az, el, v))) { t.az = az; t.el = el; turrets.pose(t); }
      }
      const bd = blindDots(t); bd.position.copy(seats.eye); bd.visible = true;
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
  const want = new THREE.Vector3();
  function aim(dt, inVR, xrInput) {
    const t = seats.gunner, c = ctx.controls;
    let az = t.az, el = t.el;
    if (inVR && CONFIG.xr.turretAim === 'point') {
      if (!xrInput.pointer(want)) return;
      const d = want.normalize();
      const taz = azOf(t, d), tel = elOf(t, d);
      let da = taz - az; da = Math.atan2(Math.sin(da), Math.cos(da));
      const mx = T.turnRate * DEG * dt;
      az += clamp(da, -mx, mx); el += clamp(tel - el, -mx, mx);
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
  const zero = new THREE.Vector3(), aimE = new THREE.Euler(), halfTurn = new THREE.Quaternion(0, 0, 1, 0);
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
    aim(dt, inVR, xrInput);
    // world aim (for the bolts) and the crosshair, in ship space
    seats.aimDir.copy(t.aim).applyQuaternion(ship.quaternion);
    eyeOf(t, seats.eye);
    seats.reticlePos.copy(seats.eye).addScaledVector(t.aim, CONFIG.weapons.convergence);
    // Which way up the crosshair and the head-up display are (+z faces the viewer): the same as the desktop camera, or in VR as your
    // seat, so in a belly turret (its pod hangs upside down) the text is upright for you.
    aimQuat(t, seats.reticleQuat);
    if (inVR && t.up < 0) seats.reticleQuat.multiply(halfTurn);
    podFor(t).userData.screen(ctx);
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
