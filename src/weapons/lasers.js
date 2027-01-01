// ---------------------------------------------------------------------------
// lasers.js - the ship's twin laser cannons.
//
// Hold fire (ctx.controls.fire) and bolts leave the cannons at the fire rate.
// Each bolt flies in a straight line and is checked against ctx.targets every
// frame (as a line from where it was to where it is, so fast bolts cannot skip
// through a target). A target is any object shaped like:
//   { position: Vector3, radius: number, hit(damage, point) }
// Drones register themselves there; future enemies can do the same.
// Asteroids, debris and hulks stop bolts too (ctx.solids.segmentHit).
// Two relics change the shot (run/relics.js): POWER CHORD adds bolts to it, THE DROP makes it one beam that goes through every ship.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { segmentHitShip } from '../world/shipShapes.js';
import { solveLead } from './lead.js';
import { createBoltLook } from '../effects/boltLook.js';

const FORWARD = new THREE.Vector3(0, 0, -1);

export function createLasers(ctx0, ship) {
  const W = CONFIG.weapons, LAYOUT = CONFIG.run.relics.chord.layout;

  const look = createBoltLook(ctx0, W.boltColor, W.boltSpeed, true);   // src/effects/boltLook.js (looks only)

  const free = [];  // recycled bolt objects
  const live = [];
  function makeBolt() {
    const b = { vel: new THREE.Vector3(), prev: new THREE.Vector3(), life: 0, dmg: 1 };
    b.mesh = look.make(b);
    return b;
  }
  let cooldown = 0, bombCool = 0;
  let side = 1; // which cannon fires next (alternate mode)
  const gun = new THREE.Vector3(), aim = new THREE.Vector3(), dir = new THREE.Vector3();
  const hitN = new THREE.Vector3(), shipVel = new THREE.Vector3(), lead = new THREE.Vector3(), nose = new THREE.Vector3(), seg = new THREE.Vector3(), toC = new THREE.Vector3(), closest = new THREE.Vector3();
  const dropTint = new THREE.Color(), still = new THREE.Vector3();
  const events = { onShot: null };   // onShot(from, dir, inherit, damage, scale): every bolt you fire (a duel sends it to the other player)

  // Swing `dir` onto the locked target's lead point if that is within `coneDeg` of `centre` (the gun's own axis).
  function gimbalOnto(ctx, from, centre, coneDeg) {
    const t = ctx.targeting && ctx.targeting.selected;
    if (!(W.gimbal.enabled && t && !t.dead && t.velocity)) return;
    shipVel.copy(ctx.flight.state.velocity);
    if (solveLead(lead, from, shipVel, t.position, t.velocity, W.boltSpeed, W.boltLife) > 0 && centre.angleTo(lead) <= coneDeg * Math.PI / 180) dir.copy(lead).normalize();
  }
  // The pilot's cannons: shot = a rhythm-mode shot ({ damage }): a fatter bolt carrying that much damage (split between the two cannons).
  // sx = how far to the side it leaves (-1 / 1 = the cannons), up = metres above them. added = one of the Power Chord's extra bolts: it does less.
  function spawnBolt(sx, ctx, shot, up = 0, added = false) {
    gun.set(sx * W.gunOffset.x, W.gunOffset.y + up, W.gunOffset.z);
    ship.localToWorld(gun);
    aim.set(0, 0, -W.convergence);
    ship.localToWorld(aim);
    dir.copy(aim).sub(gun).normalize(); // both cannons aim at the same point ahead
    nose.set(0, 0, -1).applyQuaternion(ship.quaternion);
    gimbalOnto(ctx, gun, nose, W.gimbal.coneDeg);
    launch(gun, dir, ctx.flight.state.velocity, shot ? shot.damage / 2 * (added ? CONFIG.run.relics.chord.share : 1) : W.damage, shot ? CONFIG.rhythm.boltScale : 1, !!shot, shot && shot.grade, added);
  }
  // THE DROP: a beam that is there at once, straight ahead (or straight at the locked target inside the gimbal cone), through every
  // enemy ship in its path. Rock, wrecks and stations stop it, as they stop bolts.
  const beamA = new THREE.Vector3(), beamB = new THREE.Vector3(), beamEnd = new THREE.Vector3();
  function fireDrop(ctx, shot) {
    const D = CONFIG.run.relics.drop, F = CONFIG.fx.drop, t0 = ctx.targeting && ctx.targeting.selected, v = ctx.flight.state.velocity;
    ctx.dropBeam.start(gun);
    nose.set(0, 0, -1).applyQuaternion(ship.quaternion); dir.copy(nose);
    if (W.gimbal.enabled && t0 && !t0.dead && t0.position) { lead.copy(t0.position).sub(gun).normalize(); if (nose.angleTo(lead) <= W.gimbal.coneDeg * Math.PI / 180) dir.copy(lead); }
    let far = D.reach, rock = false;
    const STEP = 100;   // (looked at in pieces, near to far, so a rock close by ends the search)
    for (let s = 0; ctx.solids && s < D.reach && !rock; s += STEP) {
      const u = ctx.solids.segmentHit(beamA.copy(gun).addScaledVector(dir, s), beamB.copy(gun).addScaledVector(dir, s + STEP), hitN);
      if (u >= 0) { far = s + u * STEP; rock = true; }
    }
    beamEnd.copy(gun).addScaledVector(dir, far); beamA.copy(gun);
    ctx.dropBeam.fire(beamEnd, shot.drop);
    dropTint.setHex(F.color);
    for (let i = 0; i < F.rings; i++) ctx.beams.ring(closest.copy(beamA).addScaledVector(dir, 25 + 45 * i * (1 + i * 0.4)), v, dropTint, F.ringSize * (0.5 + 0.5 * shot.drop), 0.45 + 0.05 * i, 0.8);
    if (events.onShot) events.onShot(beamA, dir, v, shot.damage, CONFIG.rhythm.boltScale * 3);   // (another player sees one fat bolt)
    const beamDir = seg.copy(dir).multiplyScalar(D.reach).clone(), dmg = shot.damage * ctx0.player.guns.damage;
    for (const t of [...ctx.targets]) {   // (a copy: a hit may take a ship off the list)
      if (t.dead || (t.team && t.team === ctx.player.team)) continue;
      const u = segmentHitShip(t, beamA, beamDir, D.wide);
      if (u < 0 || (rock && u * D.reach > far)) continue;
      const at = beamA.clone().addScaledVector(beamDir, u);
      t.hit(dmg, at, { source: ctx.player, bolt: true });
      if (shot.perfect && t.knock && !t.dead) knockOff(t, ctx);
      ctx.beams.flash(at, t.velocity || v, dropTint, F.hitFlash, 0.35, 1.2); ctx.beams.ring(at, t.velocity || v, dropTint, F.hitRing, 0.5);
      ctx.sparks.burst(at, 40, 70, dropTint, { size: 2.4, life: 0.9, drag: 2.2, inherit: t.velocity });
      ctx.entities.emit('hit', { target: t, point: at, damage: dmg, heavy: true, grade: shot.grade, perfect: shot.perfect, drop: true, shot: shotId, pays: Math.max(1, Math.round(D.pays * shot.drop)) });
    }
    if (rock) {
      ctx.beams.flash(beamEnd, still, dropTint, F.hitFlash, 0.35); ctx.beams.ring(beamEnd, still, dropTint, F.hitRing, 0.5);
      ctx.entities.emit('rockHit', { point: beamEnd.clone(), source: ctx.player });
    }
  }
  // A turret gun you are sitting in: muzzle i (0 / 1) of the gunner's turret, aimed where the turret points (with a little help onto a locked target).
  function spawnTurret(i, ctx, shot) {
    const sg = ctx.seats.gunner;
    ctx.seats.muzzle(i, gun); dir.copy(ctx.seats.aimDir);
    gimbalOnto(ctx, gun, ctx.seats.aimDir, CONFIG.turrets.gimbalDeg);
    launch(gun, dir, ctx.flight.state.velocity, shot ? shot.damage / 2 : W.damage, shot ? CONFIG.rhythm.boltScale : 1, !!shot, shot && shot.grade);
  }
  // The Bass Drop's bomb: out of the belly bay, along the nose (a little help onto a locked target's lead point).
  function dropBomb(ctx, damage) {
    if (!ctx.turretGuns) return;
    gun.set(0, -1.2, -5); ship.localToWorld(gun);
    nose.set(0, 0, -1).applyQuaternion(ship.quaternion); dir.copy(nose);
    const t = ctx.targeting && ctx.targeting.selected;
    if (t && !t.dead && t.velocity) { shipVel.copy(ctx.flight.state.velocity); if (solveLead(lead, gun, shipVel, t.position, t.velocity, CONFIG.bomb.speed, CONFIG.bomb.life) > 0 && nose.angleTo(lead) <= W.gimbal.coneDeg * Math.PI / 180) dir.copy(lead).normalize(); }
    ctx.turretGuns.fireBomb(gun, dir, ctx.flight.state.velocity, damage, null, shotId);
  }
  // The Sidechain upgrade: a PERFECT hit throws the target off course, then leaves it alone for a few beats.
  function knockOff(t, ctx) {
    const T = CONFIG.rhythm.tricks, rh = ctx.rhythm;
    if (!T.sidechain || !rh || !rh.started) return;
    const { m, spb } = rh.clock();
    if (t.knockedAt !== undefined && m >= t.knockedAt && m - t.knockedAt < (T.sidechainRest[T.sidechain - 1] - 0.5) * spb) return;   // (half a beat of slack: shots do not land exactly on the beat)
    if (t.knock(T.sidechainTime, T.sidechainPush)) t.knockedAt = m;
  }
  let shotId;   // the number of the rhythm shot whose bolts are being fired (undefined: not one of yours on the beat)
  function launch(gunPos, d, inherit, damage, scale, heavy, grade, added = false) {
    const b = free.pop() || makeBolt();
    gun.copy(gunPos); dir.copy(d);
    b.mesh.position.copy(gun);
    b.mesh.quaternion.setFromUnitVectors(FORWARD, dir);
    // Bolt speed is added to the ship's own speed so bolts always outrun you.
    b.vel.copy(dir).multiplyScalar(W.boltSpeed).add(inherit);
    b.prev.copy(gun);
    b.life = W.boltLife;
    b.dmg = damage * ctx0.player.guns.damage;
    b.heavy = !!heavy; b.grade = grade || null; b.added = added; b.shot = shotId;
    if (heavy) b.mesh.scale.set(scale, scale, 1.4); else b.mesh.scale.setScalar(scale);
    look.launch(b, dir, inherit, grade === 'perfect');
    live.push(b);
    if (events.onShot) events.onShot(gun, dir, inherit, damage, scale);
  }

  function retire(i) {
    const b = live[i];
    look.remove(b);
    free.push(b);
    live[i] = live[live.length - 1];
    live.pop();
  }

  return {
    events,
    // A bolt for the player's team from anywhere (the AI gunners on your corvette, its autopilot).
    fireBolt(origin, d, inherit, damage, scale) { launch(origin, d, inherit, damage, scale, scale > 1); },
    update(dt, ctx) {
      // --- Firing ---
      cooldown -= dt;
      if (ctx.seats && ctx.seats.gunner) { /* in a turret: turretGuns.js works the guns */ }
      else if (ctx.classes && ctx.classes.spec().noGuns) { /* a destroyer's bridge: no forward guns (its turrets do the shooting) */ }
      else if (ctx.rhythm && ctx.rhythm.enabled) {
        // Rhythm mode: the rhythm module decides when a shot is allowed (on the beat); both cannons fire one heavy bolt each.
        const shot = ctx.rhythm.takeShot();
        if (shot) {
          shotId = shot.id === null ? undefined : shot.id;
          if (ctx.seats && ctx.seats.gunner) { spawnTurret(0, ctx, shot); spawnTurret(1, ctx, shot); }
          else { if (shot.drop) fireDrop(ctx, shot); else (LAYOUT[(shot.bolts || 2) - 2] || LAYOUT[0]).forEach(([sx, up], i) => spawnBolt(sx, ctx, shot, up, i > 1)); if (shot.bar && ctx.classes && ctx.classes.spec().bomb) dropBomb(ctx, CONFIG.bomb.rhythmDamage * shot.mult); }
          shotId = undefined;
          ctx.entities.emit('fire', { linked: true, heavy: true, grade: shot.grade, perfect: shot.perfect, bolts: shot.bolts || 2, drop: shot.drop || 0 });
        }
      } else if (ctx.controls.fire && cooldown <= 0) {
        cooldown = 1 / W.fireRate;
        if (ctx.seats && ctx.seats.gunner) { spawnTurret(side < 0 ? 0 : 1, ctx); side = -side; }
        else if (W.pattern === 'linked') { spawnBolt(-1, ctx); spawnBolt(1, ctx); }
        else { spawnBolt(side, ctx); side = -side; }
        ctx.entities.emit('fire', { linked: W.pattern === 'linked' });
      }
      // a Bass Drop's bomb on its own clock in the normal (non-rhythm) game: with the cannons, every few seconds
      bombCool -= dt;
      if (!(ctx.rhythm && ctx.rhythm.enabled) && ctx.controls.fire && bombCool <= 0 && !(ctx.seats && ctx.seats.gunner) && ctx.classes && ctx.classes.spec().bomb) { bombCool = CONFIG.bomb.cooldown; dropBomb(ctx, CONFIG.bomb.damage); }

      // --- Moving bolts and checking hits ---
      for (let i = live.length - 1; i >= 0; i--) {
        const b = live[i];
        b.life -= dt;
        b.prev.copy(b.mesh.position);
        b.mesh.position.addScaledVector(b.vel, dt);
        let hit = false;
        // Rocks block bolts: find where (if anywhere) this step runs into one.
        const rockU = ctx.solids ? ctx.solids.segmentHit(b.prev, b.mesh.position, hitN) : -1;
        seg.copy(b.mesh.position).sub(b.prev);
        const len2 = seg.lengthSq();
        for (const t of ctx.targets) {
          if (t.dead || (t.team && t.team === ctx.player.team)) continue; // bolts pass through your wingman
          const u = segmentHitShip(t, b.prev, seg);   // (big ships: their real box shape)
          if (u >= 0) {
            closest.copy(b.prev).addScaledVector(seg, u);
            if (rockU >= 0 && rockU < u) continue; // the rock is in front of the target
            t.hit(b.dmg, closest, { source: ctx.player, bolt: true });
            if (b.grade === 'perfect' && t.knock && !t.dead) knockOff(t, ctx);
            ctx.entities.emit('hit', { target: t, point: closest.clone(), damage: b.dmg, heavy: !!b.heavy, grade: b.grade, perfect: b.grade === 'perfect', chord: b.added, shot: b.shot });
            look.hit(b, closest, b.vel, t.velocity);
            hit = true;
            break;
          }
        }
        if (!hit && rockU >= 0) { // splat on the rock
          closest.copy(b.prev).addScaledVector(seg, rockU);
          look.splat(b, closest, hitN);
          ctx.entities.emit('rockHit', { point: closest.clone(), source: ctx.player });
          hit = true;
        }
        if (!hit) { look.fly(b, dt, b.vel); if (b.life <= 0) look.fizzle(b); }
        if (hit || b.life <= 0) retire(i);
      }
    },
  };
}
