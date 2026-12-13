// ---------------------------------------------------------------------------
// fighter.js - the AI fighters: the "Talon" (hostile) and the "Sabre" (your wingman).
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
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createDefenses } from '../ship/defenses.js';
import { createEnemyLasers } from '../weapons/enemyLasers.js';
import { markerTexture } from './drones.js';
import { solveLead } from '../weapons/lead.js';

const E = CONFIG.enemy;
const DEG = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Body: slim fuselage, forward-swept wings with violet tips, twin engine glows.
function buildFoeModel(accent) {
  const root = new THREE.Group();   // moves/turns with the ship
  const body = new THREE.Group();   // banks (rolls) for show
  root.add(body);
  const hull = new THREE.MeshLambertMaterial({ color: 0x6d6a82, emissive: 0x15131f, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2c2a3a, emissive: 0x0a0912, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: 0xffa14a, toneMapped: false });

  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.3, 9, 6), hull);
  fus.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.7, 5, 6), dark);
  nose.rotation.x = -Math.PI / 2; nose.position.z = -7;
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), glow);
  canopy.scale.set(0.8, 0.6, 1.8); canopy.position.set(0, 0.9, -1.5);
  body.add(fus, nose, canopy);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(6, 0.16, 2.6), dark);
    wing.position.set(s * 3.6, 0, 1.2);
    wing.rotation.y = s * 0.55; // swept forward
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.8, 2.2), hull);
    tip.position.set(s * 6.3, 0.3, -0.4);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), glow);
    bead.position.set(s * 6.3, 0, -1.7);
    const engine = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), fire);
    engine.scale.set(1, 1, 1.6); engine.position.set(s * 1.5, 0, 4.8);
    body.add(wing, tip, bead, engine);
  }
  return { root, body, hullMats: [hull, dark] };
}

// The wingman "Sabre": pale hull, broad delta wings, canted tail fins, one big ring engine, green-teal lights.
function buildAllyModel() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hull = new THREE.MeshLambertMaterial({ color: 0xdde8ea, emissive: 0x101a1c, flatShading: true, side: THREE.DoubleSide });
  const trim = new THREE.MeshLambertMaterial({ color: 0x1b8a76, emissive: 0x06201b, flatShading: true, side: THREE.DoubleSide });
  const glow = new THREE.MeshBasicMaterial({ color: 0x3affb0, toneMapped: false });
  const fire = new THREE.MeshBasicMaterial({ color: 0x8fefff, toneMapped: false });

  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 9, 8), hull);
  fus.rotation.x = Math.PI / 2; fus.position.z = 0.5;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 4.5, 8), trim);
  nose.rotation.x = -Math.PI / 2; nose.position.z = -6.3;
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), glow);
  canopy.scale.set(0.75, 0.55, 2.0); canopy.position.set(0, 0.8, -1.6);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.28, 8, 18), trim);
  ring.position.z = 5.2;
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 6), fire);
  core.scale.set(1, 1, 0.9); core.position.z = 5.2;
  body.add(fus, nose, canopy, ring, core);
  for (const s of [-1, 1]) {
    // swept delta wing (a flat triangle: root front, root back, tip at the back)
    const shape = new THREE.Shape();
    shape.moveTo(0, 2.5); shape.lineTo(0, -4.5); shape.lineTo(7.5 * s, -5);
    shape.closePath();
    const wg = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
    wg.rotateX(-Math.PI / 2); wg.translate(0, -0.15, 0);
    const wing = new THREE.Mesh(wg, hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.34, 4.2), trim);
    stripe.position.set(s * 4.4, 0, 0.6); stripe.rotation.y = -s * 0.2;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), glow);
    tip.position.set(s * 7.4, 0, 4.7);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 2.8), trim);
    fin.position.set(s * 1.6, 1.3, 4.2); fin.rotation.z = -s * 0.35;
    body.add(wing, stripe, tip, fin);
  }
  return { root, body, hullMats: [hull, trim] };
}

// kind: 'ally' (the Sabre) or 'foe'. accent: the foe's light / bolt colour (so you can tell foes apart in free-for-all).
export function createFighter(scene, ctx, { kind = 'foe', accent = E.boltColor } = {}) {
  const isAlly = kind === 'ally';
  const AI = CONFIG.ai;
  const defenses = createDefenses();
  const lasers = createEnemyLasers(scene, { ...E, boltColor: isAlly ? CONFIG.ally.boltColor : accent }, ctx.warmMeshes);
  const { root, body, hullMats } = isAlly ? buildAllyModel() : buildFoeModel(accent);
  scene.add(root);

  // Shield bubble: flashes when the shields soak up a hit.
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(9, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x4fc8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  root.add(bubble);

  const markerMat = new THREE.SpriteMaterial({ map: markerTexture(isAlly ? CONFIG.ally.hudColor : '#ff3a2a'), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const selectedMat = new THREE.SpriteMaterial({ map: markerTexture('#ffd21a', true), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const marker = new THREE.Sprite(markerMat);
  marker.renderOrder = 998;
  root.add(marker);

  const f = {
    name: E.name, team: 'red', kind, active: false, lives: 0, out: false, grace: 0, target: null,
    position: root.position, quaternion: root.quaternion, radius: E.hitRadius, dead: true,
    defenses,
    model: root, // the 3D model (the cockpit target display draws a wireframe copy)
    velocity: new THREE.Vector3(), // world-space velocity (the lead indicator reads this)
    get shield() { return defenses.shield; }, get maxShield() { return defenses.maxShield; },
    get hull() { return defenses.hull; }, get maxHull() { return defenses.maxHull; },
    state: 'attack', speed: E.cruiseSpeed,
    get forward() { return fwdOut.set(0, 0, -1).applyQuaternion(root.quaternion); },
    setSelected(on) { f.selected = on; if (!isAlly) marker.material = on ? selectedMat : markerMat; },
    // extra.source = the ship that fired (so kills can be credited); nothing = a crash.
    hit(damage, point, extra = {}) {
      if (f.dead) return;
      const r = defenses.damage(damage);
      if (r.shieldHit) shieldFlash = 0.3;
      if (r.hullHit) hullFlash = 0.12;
      if (r.destroyed) destroy(extra.source);
    },
    // Called when a game mode starts: slot = { team, name } to take part, or null to sit this one out.
    configure(slot) {
      f.active = !!slot; f.out = false;
      f.dead = true; f.setSelected(false); root.visible = false; lasers.clear(); respawnIn = 1.5; tgt = null; f.target = null;
      if (slot) { f.team = slot.team; f.name = slot.name; }
    },
  };
  const fwdOut = new THREE.Vector3();
  ctx.targets.push(f);

  // --- internal state ---
  let respawnIn = 1.5;
  let tgt = null, retarget = 0;     // who this ship is currently attacking
  let shieldFlash = 0, hullFlash = 0, bank = 0;
  let timer = 0;                 // time left in the current EXTEND / EVADE
  let calm = 0;                  // time until another EVADE is allowed
  let tailTimer = 0;             // how long you have been on its tail
  let burstClock = rand(0, E.burstTime + E.burstPause);
  let fireCool = 0, gunSide = 1;
  let evadeFlip = 0, evadeSide = 1, evadeAngle = 0;
  let errNext = 0;
  const err = new THREE.Vector3(), errGoal = new THREE.Vector3();
  const desired = new THREE.Vector3(), extendDir = new THREE.Vector3();
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const fwd = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), playerVel = new THREE.Vector3();
  const chaserPos = new THREE.Vector3(), tf = new THREE.Vector3();
  const aim = new THREE.Vector3(), leadV = new THREE.Vector3();
  const coverC = new THREE.Vector3(), coverP = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), qTarget = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
  const ZERO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  // Is another ship already close to `pos`? (so a fresh arrival does not appear on top of one)
  function crowded(pos, gap) {
    for (const s of ctx.ships) if (s !== f && !s.dead && s.position.distanceToSquared(pos) < gap * gap) return true;
    return false;
  }
  // Put the ship near the player: hostiles far ahead (so the fight starts with a merge), the wingman close by.
  function place(distMin, distMax) {
    const coneDeg = isAlly ? CONFIG.ally.spawnConeDeg : E.spawnConeDeg;
    for (let tries = 0; tries < 24; tries++) { // pick a spot that is not inside (or right next to) a rock or another ship
      const ang = rand(0, coneDeg * DEG), spin = rand(0, Math.PI * 2);
      v1.set(Math.sin(ang) * Math.cos(spin), Math.sin(ang) * Math.sin(spin), -Math.cos(ang))
        .multiplyScalar(rand(distMin, distMax)).applyQuaternion(ctx.ship.quaternion);
      root.position.copy(ctx.ship.position).add(v1);
      if ((!ctx.solids || !ctx.solids.blocked(root.position, 40)) && !crowded(root.position, 150)) break;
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
  function spawn() {
    if (isAlly) place(CONFIG.ally.spawnMin, CONFIG.ally.spawnMax); else place(E.spawnMin, E.spawnMax);
    defenses.reset();
    f.dead = false;
    root.visible = true;
    lasers.clear();
  }
  function destroy(killer) {
    f.dead = true;
    f.setSelected(false);
    root.visible = false;
    respawnIn = CONFIG.duel.enemyRespawnDelay;
    if (ctx.match) ctx.match.shipDown(f);       // one life lost (out of lives = it does not come back)
    ctx.explosions.spawn(root.position, 1.8);
    // Credit: you get the kill if your shot did it (or it simply crashed). Only your kills repair your ship.
    const byPlayer = killer === ctx.player || (!killer && !isAlly);
    if (byPlayer && ctx.player && !ctx.player.dead) ctx.player.defenses.repair(CONFIG.duel.killRepair);
    ctx.entities.emit(isAlly ? 'allyDestroyed' : 'enemyDestroyed', { enemy: f, killer, byPlayer, distance: root.position.distanceTo(ctx.ship.position) });
  }
  root.visible = false;
  // After the player respawns, the fight restarts with a fresh enemy.
  ctx.entities.on('matchStart', () => { if (f.active) spawn(); });
  // The launch screen is up: stand everyone down until the next launch.
  ctx.entities.on('menuOpen', () => {
    f.dead = true; f.setSelected(false); root.visible = false; lasers.clear(); respawnIn = 1.5; tgt = null; f.target = null;
  });

  // Pick who to attack: the nearest ship that is not on my team. Sticks with the current target
  // (it must look clearly worse before I switch), and likes to hit back at whoever is shooting at it.
  function chooseTarget(dt) {
    retarget -= dt;
    if (tgt && (tgt.dead || tgt.team === f.team)) { tgt = null; retarget = 0; }
    if (tgt && retarget > 0) return;
    retarget = AI.retargetTime + rand(0, 0.6);
    let best = null, bestScore = Infinity;
    for (const s of ctx.ships) {
      if (s === f || s.dead || s.team === f.team) continue;
      let score = s.position.distanceTo(root.position);
      if (s === tgt) score *= AI.stickiness;
      if (s.target === f) score *= AI.retaliate;
      if (score < bestScore) { bestScore = score; best = s; }
    }
    tgt = best;
    f.target = best;
  }

  // Pick where to point the nose this frame (fills `desired`). `p` / `dist` = where the target is.
  function think(dt, dist, p) {
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    playerVel.copy(tgt.velocity);

    // Lead the shot: which way must the bolt point to meet the target? (leadAccuracy < 1 = a lazier lead)
    const tHit = solveLead(leadV, root.position, f.velocity, p, playerVel, E.boltSpeed, E.boltLife, E.leadAccuracy);
    if (tHit > 0) aim.copy(root.position).add(leadV);
    else aim.copy(p).addScaledVector(playerVel, (dist / (E.boltSpeed + f.speed)) * E.leadAccuracy); // too far for a bolt: just aim ahead of it
    // Imperfect aim: a wobble that changes every half second.
    errNext -= dt;
    if (errNext <= 0) { errNext = 0.5; errGoal.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)); }
    err.lerp(errGoal, Math.min(1, dt * 4));
    aim.addScaledVector(err, dist * Math.tan(E.aimErrorDeg * DEG));
    f.aimPoint = aim;

    // Is anyone hostile on its tail? (their nose points at it, and it is not pointing back at them)
    let chased = false;
    for (const h of ctx.ships) {
      if (h === f || h.dead || h.team === f.team) continue;
      v1.copy(root.position).sub(h.position);
      const hd = v1.length();
      if (hd > E.tailRange) continue;
      v1.divideScalar(hd || 1);
      tf.set(0, 0, -1).applyQuaternion(h.quaternion);
      if (tf.dot(v1) > Math.cos(E.tailConeDeg * DEG) && fwd.dot(v1) > -0.5) { chased = true; chaserPos.copy(h.position); break; }
    }
    tailTimer = chased ? tailTimer + dt : Math.max(0, tailTimer - dt * 2);
    calm -= dt;

    if (f.state === 'attack') {
      if (dist < E.extendDistance) {
        f.state = 'extend'; timer = E.extendTime;
        extendDir.copy(fwd).add(v2.set(rand(-0.5, 0.5), rand(-0.5, 0.5), 0).applyQuaternion(root.quaternion)).normalize();
      } else if (tailTimer > E.tailTime && calm <= 0) {
        f.state = 'evade'; timer = E.evadeTime; evadeFlip = 0; evadeAngle = rand(0, Math.PI * 2); evadeSide = 1;
      }
    }
    if (f.state !== 'attack') {
      timer -= dt;
      if (timer <= 0) { if (f.state === 'evade') { calm = E.evadeCooldown; tailTimer = 0; } f.state = 'attack'; }
    }

    if (f.state === 'attack') {
      desired.copy(aim).sub(root.position).normalize();
    } else if (f.state === 'extend') {
      desired.copy(extendDir);
    } else { // evade: a hard break that flips direction every ~0.7 s, bending away from the chaser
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

  // Nothing to fight (the other side is all down): the wingman tucks in beside you, a foe cruises on.
  function idle(dt) {
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    f.state = 'attack';
    if (isAlly) {
      v1.set(CONFIG.ally.formationX, CONFIG.ally.formationY, -CONFIG.ally.formationZ).applyQuaternion(ctx.ship.quaternion).add(ctx.ship.position);
      desired.copy(v1).sub(root.position);
      const d = desired.length();
      desired.normalize();
      f.idleSpeed = clamp(ctx.flight.state.speed + (d - 20) * 0.5, 60, E.maxSpeed);
    } else { desired.copy(fwd); f.idleSpeed = E.cruiseSpeed; }
  }

  // Keep clear of ships that are not the one being chased: push the heading away from any that is close.
  function separate() {
    for (const s of ctx.ships) {
      if (s === f || s === tgt || s.dead) continue;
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
    if (!ctx.solids) return;
    const A = CONFIG.asteroids;
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    right.set(1, 0, 0).applyQuaternion(root.quaternion);
    up.set(0, 1, 0).applyQuaternion(root.quaternion);
    const look = f.speed * A.avoidSeconds, w = E.hitRadius + A.avoidMargin;
    let worst = 0;
    acc.set(0, 0, 0);
    for (const [ox, oy] of OFFSETS) {
      a0.copy(root.position).addScaledVector(right, ox * w).addScaledVector(up, oy * w);
      b0.copy(a0).addScaledVector(fwd, look);
      const u = ctx.solids.segmentHit(a0, b0, avoidN);
      if (u < 0) continue;
      const urgency = 1 - u;
      worst = Math.max(worst, urgency);
      acc.addScaledVector(avoidN, urgency);
    }
    if (worst <= 0) return;
    acc.normalize();
    // Slide along the surface: keep the part of the wanted heading that does not go into it.
    slide.copy(desired).addScaledVector(acc, -desired.dot(acc));
    if (slide.lengthSq() < 0.09) { slide.copy(right).multiplyScalar(sideSign); } // head-on: pick a side
    else sideSign = Math.sign(slide.dot(right)) || sideSign;
    slide.normalize().addScaledVector(acc, 0.4);
    const k = Math.min(1, worst * 2.2);
    desired.multiplyScalar(1 - k).addScaledVector(slide, k).addScaledVector(fwd, 0.15 * k).normalize();
  }

  function steer(dt) {
    // Turn toward `desired`, no faster than the turn rate. Keeps its own "up" so it never flips.
    up.set(0, 1, 0).applyQuaternion(root.quaternion);
    m4.lookAt(ZERO, desired, up);
    qTarget.setFromRotationMatrix(m4);
    root.quaternion.rotateTowards(qTarget, E.turnRate * DEG * dt);
    // Bank into the turn (looks right, no effect on flight).
    v1.copy(desired).applyQuaternion(qTmp.copy(root.quaternion).invert());
    const bankGoal = clamp(v1.x * 4, -1, 1) * 1.0;
    bank += (bankGoal - bank) * Math.min(1, dt * 4);
    body.rotation.z = -bank;
  }

  function speedTarget(dist) {
    if (!tgt) return f.idleSpeed || E.cruiseSpeed;
    const ps = tgt.speed || E.cruiseSpeed;
    let s = clamp(ps + (dist - 250) * 0.3, E.minSpeed, E.maxSpeed);
    if (f.state === 'extend' || f.state === 'evade') s = E.maxSpeed * 0.9;
    // Right behind it? Slow down so it does not overshoot.
    if (f.state === 'attack' && dist < 150) s = Math.min(s, ps * 0.9);
    if (f.state === 'attack' && dist > E.boostRange) s = Math.max(s, E.maxSpeed) * E.boostMultiplier;
    return s;
  }

  function shoot(dt, dist) {
    burstClock = (burstClock + dt) % (E.burstTime + E.burstPause);
    fireCool -= dt;
    if (f.state !== 'attack' || !tgt) return;
    const rh = ctx.rhythm && ctx.rhythm.enabled;   // rhythm mode: shots only on the beat (no bursts / fire rate)
    if (dist > E.fireRange || (!rh && (burstClock > E.burstTime || fireCool > 0))) return;
    v1.copy(aim).sub(root.position).normalize();
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    if (Math.acos(clamp(fwd.dot(v1), -1, 1)) > E.fireConeDeg * DEG) return;
    if (ctx.solids && ctx.solids.segmentHit(root.position, tgt.position) >= 0) return; // something solid is in the way: hold fire
    if (rh && !ctx.rhythm.aiBeatReady(f)) return;
    fireCool = 1 / E.fireRate;
    v2.set(gunSide * 1.6, -0.2, -3).applyQuaternion(root.quaternion).add(root.position);
    gunSide = -gunSide;
    v3.copy(fwd).multiplyScalar(f.speed);
    // Gimbal: swing the cannons onto the aim point if it is inside the cone (same idea as the player's).
    const onCone = Math.acos(clamp(fwd.dot(v1), -1, 1)) <= E.gimbalDeg * DEG;
    lasers.fire(v2, onCone ? v1 : fwd, v3, rh ? CONFIG.rhythm.aiDamageMult : 1, rh ? CONFIG.rhythm.boltScale * 0.9 : 1);
    ctx.entities.emit('enemyFire', { distance: root.position.distanceTo(ctx.ship.position), ally: isAlly });
  }

  return {
    enemy: f,
    update(dt) {
      lasers.update(dt, ctx, f);
      if (ctx.game && ctx.game.state === 'menu') return; // launch screen up: nothing fights
      if (!f.active) return;
      if (f.dead) {
        if (f.out) return;                         // out of lives
        respawnIn -= dt;
        if (respawnIn <= 0 && (!ctx.player.dead || ctx.player.spectator)) spawn(); // (wait while your ship is a wreck)
        return;
      }
      defenses.update(dt);
      chooseTarget(dt);
      let dist = 0;
      if (tgt) {
        dist = tgt.position.distanceTo(root.position);
        think(dt, dist, tgt.position);
      } else idle(dt);
      avoidObstacles();
      separate();
      steer(dt);
      f.speed += (speedTarget(dist) - f.speed) * Math.min(1, dt * 1.2);
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
      root.position.addScaledVector(fwd, f.speed * dt);
      f.velocity.copy(fwd).multiplyScalar(f.speed);
      if (tgt) shoot(dt, dist);

      // Hit effects: hull flashes white, shield bubble flashes blue.
      hullFlash = Math.max(0, hullFlash - dt);
      shieldFlash = Math.max(0, shieldFlash - dt);
      for (const m of hullMats) m.emissive.setScalar(hullFlash > 0 ? 0.9 : 0.08);
      bubble.material.opacity = shieldFlash > 0 ? 0.55 * (shieldFlash / 0.3) : 0;
      bubble.visible = shieldFlash > 0;

      // Bracket keeps a constant apparent size, hidden when very close (to YOU, not to its target).
      const pd = root.position.distanceTo(ctx.ship.position);
      marker.visible = pd > 40;
      marker.scale.setScalar(pd * Math.tan(E.markerSizeDeg * DEG) * (f.selected ? 1.25 : 1));

      // You flew far away: bring this ship back near you (keeps its health).
      if (pd > E.leaveDistance && !ctx.player.dead) { if (isAlly) place(CONFIG.ally.spawnMin, CONFIG.ally.spawnMax); else place(800, 1000); }
    },
  };
}
