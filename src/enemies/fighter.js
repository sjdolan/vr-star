// ---------------------------------------------------------------------------
// fighter.js - the "Talon", an original enemy fighter with the same shields,
// hull, speed, turn rate and cannons as the player (an even duel).
//
// The AI is a tiny state machine:
//   ATTACK  chase you, lead its shots (never perfectly), fire in bursts
//   EXTEND  after a close pass, fly straight away for a moment, then turn back
//   EVADE   when YOU sit on ITS tail, throw the ship about with a weaving break
// All the numbers live in CONFIG.enemy (see config.js).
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
function buildModel() {
  const root = new THREE.Group();   // moves/turns with the ship
  const body = new THREE.Group();   // banks (rolls) for show
  root.add(body);
  const hull = new THREE.MeshLambertMaterial({ color: 0x6d6a82, emissive: 0x15131f, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2c2a3a, emissive: 0x0a0912, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: 0xc24bff, toneMapped: false });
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

export function createFighter(scene, ctx) {
  const defenses = createDefenses();
  const lasers = createEnemyLasers(scene, E, ctx.warmMeshes);
  const { root, body, hullMats } = buildModel();
  scene.add(root);

  // Shield bubble: flashes when the shields soak up a hit.
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(9, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x4fc8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  root.add(bubble);

  const markerMat = new THREE.SpriteMaterial({ map: markerTexture(), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const selectedMat = new THREE.SpriteMaterial({ map: markerTexture('#ffd21a', true), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const marker = new THREE.Sprite(markerMat);
  marker.renderOrder = 998;
  root.add(marker);

  const f = {
    name: E.name,
    position: root.position, quaternion: root.quaternion, radius: E.hitRadius, dead: true,
    defenses,
    velocity: new THREE.Vector3(), // world-space velocity (the lead indicator reads this)
    get shield() { return defenses.shield; }, get maxShield() { return defenses.maxShield; },
    get hull() { return defenses.hull; }, get maxHull() { return defenses.maxHull; },
    state: 'attack', speed: E.cruiseSpeed,
    setSelected(on) { f.selected = on; marker.material = on ? selectedMat : markerMat; },
    hit(damage) {
      if (f.dead) return;
      const r = defenses.damage(damage);
      if (r.shieldHit) shieldFlash = 0.3;
      if (r.hullHit) hullFlash = 0.12;
      if (r.destroyed) destroy();
    },
  };
  ctx.targets.push(f);
  ctx.enemy = f; // (the collision system looks the enemy up here)

  // --- internal state ---
  let respawnIn = 1.5;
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
  const aim = new THREE.Vector3(), leadV = new THREE.Vector3();
  const coverC = new THREE.Vector3(), coverP = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), qTarget = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
  const ZERO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  function place(distMin, distMax) {
    for (let tries = 0; tries < 20; tries++) { // pick a spot that is not inside (or right next to) a rock
      const ang = rand(0, E.spawnConeDeg * DEG), spin = rand(0, Math.PI * 2);
      v1.set(Math.sin(ang) * Math.cos(spin), Math.sin(ang) * Math.sin(spin), -Math.cos(ang))
        .multiplyScalar(rand(distMin, distMax)).applyQuaternion(ctx.ship.quaternion);
      root.position.copy(ctx.ship.position).add(v1);
      if (!ctx.solids || !ctx.solids.blocked(root.position, 40)) break;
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
    place(E.spawnMin, E.spawnMax);
    defenses.reset();
    f.dead = false;
    root.visible = true;
    lasers.clear();
  }
  function destroy() {
    f.dead = true;
    f.setSelected(false);
    root.visible = false;
    respawnIn = CONFIG.duel.enemyRespawnDelay;
    ctx.explosions.spawn(root.position, 1.8);
    if (ctx.player && !ctx.player.dead) ctx.player.defenses.repair(CONFIG.duel.killRepair);
    ctx.entities.emit('enemyDestroyed', { enemy: f });
  }
  root.visible = false;
  // After the player respawns, the fight restarts with a fresh enemy.
  ctx.entities.on('playerRespawn', () => spawn());
  // The launch screen is up: stand the enemy down until the next launch.
  ctx.entities.on('menuOpen', () => {
    f.dead = true; f.setSelected(false); root.visible = false; lasers.clear(); respawnIn = 1.5;
  });

  // Pick where to point the nose this frame (fills `desired`).
  function think(dt, dist, toP, p) {
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    const flightS = ctx.flight.state;
    playerVel.copy(flightS.velocity);

    // Lead the shot: which way must the bolt point to meet the player? (leadAccuracy < 1 = a lazier lead)
    const tHit = solveLead(leadV, root.position, f.velocity, p, playerVel, E.boltSpeed, E.boltLife, E.leadAccuracy);
    if (tHit > 0) aim.copy(root.position).add(leadV);
    else aim.copy(p).addScaledVector(playerVel, (dist / (E.boltSpeed + f.speed)) * E.leadAccuracy); // too far for a bolt: just aim ahead of you
    // Imperfect aim: a wobble that changes every half second.
    errNext -= dt;
    if (errNext <= 0) { errNext = 0.5; errGoal.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)); }
    err.lerp(errGoal, Math.min(1, dt * 4));
    aim.addScaledVector(err, dist * Math.tan(E.aimErrorDeg * DEG));
    f.aimPoint = aim;

    if (ctx.player.dead) { desired.copy(fwd); return; } // victory lap

    // Is the player on its tail? (player's nose points at it, and it is not pointing back)
    v1.copy(root.position).sub(p).normalize();
    const onTail = flightS.forward.dot(v1) > Math.cos(E.tailConeDeg * DEG) && dist < E.tailRange && fwd.dot(v1.negate()) < 0.5;
    tailTimer = onTail ? tailTimer + dt : Math.max(0, tailTimer - dt * 2);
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
    } else { // evade: a hard break that flips direction every ~0.7 s, bending away from you
      evadeFlip -= dt;
      if (evadeFlip <= 0) { evadeFlip = 0.7; evadeSide = -evadeSide; evadeAngle += rand(0.5, 1.5); }
      right.set(1, 0, 0).applyQuaternion(root.quaternion);
      up.set(0, 1, 0).applyQuaternion(root.quaternion);
      desired.copy(fwd).multiplyScalar(0.25)
        .addScaledVector(right, Math.cos(evadeAngle) * evadeSide)
        .addScaledVector(up, Math.sin(evadeAngle))
        .addScaledVector(v1.copy(root.position).sub(p).normalize(), 0.4)
        .normalize();
      // Cover: if a wreck is close, break toward the far side of it (from your point of view).
      // The obstacle avoidance then makes it skim around the hull instead of through it.
      if (ctx.hulks && ctx.hulks.cover(root.position, 1200, coverC)) {
        coverP.copy(coverC).sub(p).normalize().multiplyScalar(60).add(coverC);
        v2.copy(coverP).sub(root.position).normalize();
        desired.multiplyScalar(0.45).addScaledVector(v2, 0.55).normalize();
      }
    }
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
    const ps = ctx.flight.state.speed;
    let s = clamp(ps + (dist - 250) * 0.3, 90, E.maxSpeed);
    if (f.state === 'extend' || f.state === 'evade') s = E.maxSpeed * 0.9;
    // Right behind you? Slow down so it does not overshoot.
    if (f.state === 'attack' && dist < 150) s = Math.min(s, ps * 0.9);
    if (f.state === 'attack' && dist > E.boostRange) s = Math.max(s, E.maxSpeed) * E.boostMultiplier;
    return s;
  }

  function shoot(dt, dist) {
    burstClock = (burstClock + dt) % (E.burstTime + E.burstPause);
    fireCool -= dt;
    if (f.state !== 'attack' || ctx.player.dead) return;
    if (burstClock > E.burstTime || dist > E.fireRange || fireCool > 0) return;
    v1.copy(aim).sub(root.position).normalize();
    fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
    if (Math.acos(clamp(fwd.dot(v1), -1, 1)) > E.fireConeDeg * DEG) return;
    if (ctx.solids && ctx.solids.segmentHit(root.position, ctx.ship.position) >= 0) return; // something solid is in the way: hold fire
    fireCool = 1 / E.fireRate;
    v2.set(gunSide * 1.6, -0.2, -3).applyQuaternion(root.quaternion).add(root.position);
    gunSide = -gunSide;
    v3.copy(fwd).multiplyScalar(f.speed);
    // Gimbal: swing the cannons onto the aim point if it is inside the cone (same idea as the player's).
    const onCone = Math.acos(clamp(fwd.dot(v1), -1, 1)) <= E.gimbalDeg * DEG;
    lasers.fire(v2, onCone ? v1 : fwd, v3);
    ctx.entities.emit('enemyFire', { distance: dist });
  }

  return {
    enemy: f,
    update(dt) {
      lasers.update(dt, ctx);
      if (ctx.game && ctx.game.state === 'menu') return; // launch screen up: nothing fights
      if (f.dead) {
        respawnIn -= dt;
        if (respawnIn <= 0 && !ctx.player.dead) spawn();
        return;
      }
      defenses.update(dt);
      const p = ctx.ship.position;
      const toP = v1.copy(p).sub(root.position);
      const dist = toP.length();
      think(dt, dist, toP, p);
      avoidObstacles();
      steer(dt);
      f.speed += (speedTarget(dist) - f.speed) * Math.min(1, dt * 1.2);
      fwd.set(0, 0, -1).applyQuaternion(root.quaternion);
      root.position.addScaledVector(fwd, f.speed * dt);
      f.velocity.copy(fwd).multiplyScalar(f.speed);
      shoot(dt, dist);

      // Hit effects: hull flashes white, shield bubble flashes blue.
      hullFlash = Math.max(0, hullFlash - dt);
      shieldFlash = Math.max(0, shieldFlash - dt);
      for (const m of hullMats) m.emissive.setScalar(hullFlash > 0 ? 0.9 : 0.08);
      bubble.material.opacity = shieldFlash > 0 ? 0.55 * (shieldFlash / 0.3) : 0;
      bubble.visible = shieldFlash > 0;

      // Bracket keeps a constant apparent size, hidden when very close.
      marker.visible = dist > 40;
      marker.scale.setScalar(dist * Math.tan(E.markerSizeDeg * DEG) * (f.selected ? 1.25 : 1));

      // Player flew far away: bring the enemy back (keeps its health).
      if (dist > E.leaveDistance) place(800, 1000);
    },
  };
}
