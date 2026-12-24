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
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { segmentHitShip } from '../world/shipShapes.js';
import { solveLead } from './lead.js';
import { createBoltLook } from '../effects/boltLook.js';

const FORWARD = new THREE.Vector3(0, 0, -1);

export function createLasers(scene, ship, warmMeshes = []) {
  const W = CONFIG.weapons;

  // One shared bolt look (src/effects/boltLook.js): white core, thick throbbing glow streak, faint halo, spark trail.
  const look = createBoltLook(W.boltLength, W.boltColor, warmMeshes);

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
  const events = { onShot: null };   // onShot(from, dir, inherit, damage, scale): every bolt you fire (a duel sends it to the other player)

  // Swing `dir` onto the locked target's lead point if that is within `coneDeg` of `centre` (the gun's own axis).
  function gimbalOnto(ctx, from, centre, coneDeg) {
    const t = ctx.targeting && ctx.targeting.selected;
    if (!(W.gimbal.enabled && t && !t.dead && t.velocity)) return;
    shipVel.copy(ctx.flight.state.velocity);
    if (solveLead(lead, from, shipVel, t.position, t.velocity, W.boltSpeed, W.boltLife) > 0 && centre.angleTo(lead) <= coneDeg * Math.PI / 180) dir.copy(lead).normalize();
  }
  // The pilot's cannons: shot = a rhythm-mode shot ({ damage }): a fatter bolt carrying that much damage (split between the two cannons).
  function spawnBolt(sx, ctx, shot) {
    gun.set(sx * W.gunOffset.x, W.gunOffset.y, W.gunOffset.z);
    ship.localToWorld(gun);
    aim.set(0, 0, -W.convergence);
    ship.localToWorld(aim);
    dir.copy(aim).sub(gun).normalize(); // both cannons aim at the same point ahead
    nose.set(0, 0, -1).applyQuaternion(ship.quaternion);
    gimbalOnto(ctx, gun, nose, W.gimbal.coneDeg);
    launch(gun, dir, ctx.flight.state.velocity, shot ? shot.damage / 2 : W.damage, shot ? CONFIG.rhythm.boltScale : 1, !!shot, shot && shot.grade);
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
    ctx.turretGuns.fireBomb(gun, dir, ctx.flight.state.velocity, damage, null);
  }
  // The Sidechain upgrade: a PERFECT hit throws the target off course, then leaves it alone for a few beats.
  function knockOff(t, ctx) {
    const T = CONFIG.rhythm.tricks, rh = ctx.rhythm;
    if (!T.sidechain || !rh || !rh.started) return;
    const { m, spb } = rh.clock();
    if (t.knockedAt !== undefined && m >= t.knockedAt && m - t.knockedAt < (T.sidechainRest[T.sidechain - 1] - 0.5) * spb) return;   // (half a beat of slack: shots do not land exactly on the beat)
    if (t.knock(T.sidechainTime, T.sidechainPush)) t.knockedAt = m;
  }
  function launch(gunPos, d, inherit, damage, scale, heavy, grade) {
    const b = free.pop() || makeBolt();
    gun.copy(gunPos); dir.copy(d);
    b.mesh.position.copy(gun);
    b.mesh.quaternion.setFromUnitVectors(FORWARD, dir);
    // Bolt speed is added to the ship's own speed so bolts always outrun you.
    b.vel.copy(dir).multiplyScalar(W.boltSpeed).add(inherit);
    b.prev.copy(gun);
    b.life = W.boltLife;
    b.dmg = damage;
    b.heavy = !!heavy; b.grade = grade || null;
    if (heavy) b.mesh.scale.set(scale, scale, 1.4); else b.mesh.scale.setScalar(scale);
    scene.add(b.mesh);
    live.push(b);
    if (events.onShot) events.onShot(gun, dir, inherit, damage, scale);
  }

  function retire(i) {
    const b = live[i];
    scene.remove(b.mesh);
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
          if (ctx.seats && ctx.seats.gunner) { spawnTurret(0, ctx, shot); spawnTurret(1, ctx, shot); }
          else { spawnBolt(-1, ctx, shot); spawnBolt(1, ctx, shot); if (shot.bar && ctx.classes && ctx.classes.spec().bomb) dropBomb(ctx, CONFIG.bomb.rhythmDamage * shot.mult); }
          ctx.entities.emit('fire', { linked: true, heavy: true, grade: shot.grade, perfect: shot.perfect });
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
            ctx.entities.emit('hit', { target: t, point: closest.clone(), damage: b.dmg, heavy: !!b.heavy, grade: b.grade, perfect: b.grade === 'perfect' });
            look.hit(closest, ctx.sparks, b.mesh.scale.x);
            hit = true;
            break;
          }
        }
        if (!hit && rockU >= 0) { // splat on the rock
          closest.copy(b.prev).addScaledVector(seg, rockU);
          ctx.explosions.spawn(closest, 0.12, 8, 0.35);
          ctx.entities.emit('rockHit', { point: closest.clone(), source: ctx.player });
          hit = true;
        }
        if (!hit) { look.fly(b, dt, ctx.sparks, b.vel); if (b.life <= 0) look.fizzle(b, ctx.sparks); }
        if (hit || b.life <= 0) retire(i);
      }
    },
  };
}
