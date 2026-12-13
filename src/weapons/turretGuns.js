// ---------------------------------------------------------------------------
// turretGuns.js - the guns you work when you sit in a corvette turret (ctx.turretGuns).
//
// No gimbal: the shell leaves exactly where the barrels point, so you lead the target yourself.
// Two weapons, swapped with X (or T / pad Y / Quest A or B) while you are in a turret:
//   PLASMA  rapid, slow bolts. Rhythm mode: hold the trigger and it fires BY ITSELF on every beat and half beat
//           (no timing to judge). Normal mode: a steady stream. About the damage per second of the cannons, but
//           the bolts are slow and short ranged: poor against fighters, good against big slow corvettes.
//   FLAK    short range airburst shells with an area blast. Rhythm mode: fired on the beat like the cannons
//           (the rhythm module judges the press: a bad press jams the gun). Normal mode: a slow cooldown.
//           The shell bursts near any enemy or at the end of its flight, hurting everything inside the blast.
// The AI gunners on your corvette still use the heavy bolts (turrets.js). Numbers: CONFIG.turretGuns.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createTurretGuns(scene, ctx, warmMeshes = []) {
  const G = CONFIG.turretGuns, P = G.plasma, F = G.flak;
  const kinds = ['plasma', 'flak'];
  const api = { mode: 'plasma', label: () => (api.mode === 'plasma' ? 'PLASMA (auto on beat + half beat)' : 'FLAK (on the beat)') + '  |  X = swap gun' };

  // --- shared shapes ---
  const ball = new THREE.SphereGeometry(1, 12, 8);
  const plasmaCore = new THREE.MeshBasicMaterial({ color: 0xeafff6, toneMapped: false });
  const plasmaGlow = new THREE.MeshBasicMaterial({ color: P.color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const flakCore = new THREE.MeshBasicMaterial({ color: 0xfff0c0, toneMapped: false });
  const flakGlow = new THREE.MeshBasicMaterial({ color: F.color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  warmMeshes.push([ball, plasmaCore], [ball, plasmaGlow], [ball, flakCore], [ball, flakGlow]);

  const shells = [], free = { plasma: [], flak: [] }, bursts = [];
  function make(kind) {
    const g = new THREE.Group(), p = kind === 'plasma';
    const core = new THREE.Mesh(ball, p ? plasmaCore : flakCore), glow = new THREE.Mesh(ball, p ? plasmaGlow : flakGlow);
    core.scale.setScalar(p ? P.size * 0.45 : F.size * 0.5); glow.scale.setScalar(p ? P.size : F.size);
    g.add(glow, core);
    return { kind, mesh: g, vel: new THREE.Vector3(), prev: new THREE.Vector3(), life: 0, dmg: 1 };
  }
  function launch(kind, pos, dir, dmg) {
    const s = free[kind].pop() || make(kind), C = kind === 'plasma' ? P : F;
    s.mesh.position.copy(pos); s.prev.copy(pos);
    s.vel.copy(dir).multiplyScalar(C.speed).add(ctx.flight.state.velocity);
    s.life = C.life; s.dmg = dmg;
    scene.add(s.mesh); shells.push(s);
  }
  function retire(i) { const s = shells[i]; scene.remove(s.mesh); free[s.kind].push(s); shells[i] = shells[shells.length - 1]; shells.pop(); }

  // the flash of a flak burst: a ball of light that swells and fades over a quarter of a second
  const burstMat = () => new THREE.MeshBasicMaterial({ color: F.color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  function burst(pos, radius) {
    const m = new THREE.Mesh(ball, burstMat()); m.position.copy(pos); m.scale.setScalar(radius * 0.3);
    scene.add(m); bursts.push({ m, t: 0, r: radius });
    if (ctx.explosions) ctx.explosions.spawn(pos, 5, 36, 0.7);
  }
  const d = new THREE.Vector3();
  function explode(pos, dmg) {
    burst(pos, F.blast);
    for (const t of ctx.targets) {
      if (t.dead || (t.team && t.team === ctx.player.team)) continue;
      const dist = Math.max(0, pos.distanceTo(t.position) - (t.radius || 0));
      if (dist > F.blast) continue;
      const k = 1 - 0.6 * (dist / F.blast);          // full damage at the shell, 40% at the edge of the blast
      t.hit(dmg * k, pos, { source: ctx.player });
      ctx.entities.emit('hit', { target: t, point: pos.clone() });
    }
  }

  // --- firing ---
  const muz = new THREE.Vector3(), aim = new THREE.Vector3();
  let cooldown = 0, side = 0, wasSwap = false, owner = {};
  function shoot(kind, dmg) {
    ctx.seats.muzzle(side, muz); aim.copy(ctx.seats.aimDir); side = 1 - side;
    launch(kind, muz, aim, dmg);
  }
  const rhythmOn = () => ctx.rhythm && ctx.rhythm.enabled;
  api.autoFire = () => !!(ctx.seats && ctx.seats.gunner && api.mode === 'plasma' && rhythmOn());   // rhythm.js: do not judge the trigger (plasma fires itself)
  api.swap = () => {
    api.mode = kinds[(kinds.indexOf(api.mode) + 1) % kinds.length];
    if (rhythmOn() && ctx.rhythm.say) ctx.rhythm.say(api.mode === 'plasma' ? 'PLASMA' : 'FLAK', api.mode === 'plasma' ? '#40ffb0' : '#ffb040', api.mode === 'plasma' ? 'auto on beat + half beat' : 'fire on the beat');
  };

  api.update = (dt) => {
    // --- swapping ---
    const sw = ctx.controls.weaponSwap || (ctx.seats && ctx.seats.gunner && ctx.controls.targetNext);
    if (sw && !wasSwap && ctx.seats && ctx.seats.gunner) api.swap();
    wasSwap = !!sw;

    // --- firing (only from a turret seat) ---
    cooldown -= dt;
    const gunner = ctx.seats && ctx.seats.gunner;
    if (gunner && ctx.game && ctx.game.state === 'playing' && !ctx.player.dead) {
      if (rhythmOn()) {
        if (api.mode === 'plasma') {
          if (ctx.controls.fire && ctx.rhythm.halfBeatReady && ctx.rhythm.halfBeatReady(owner)) { shoot('plasma', P.rhythmDamage); ctx.entities.emit('fire', { linked: false }); }
        } else {
          const shot = ctx.rhythm.takeShot();
          if (shot) { shoot('flak', F.rhythmDamage * (shot.perfect ? CONFIG.rhythm.perfectMult : 1)); ctx.entities.emit('fire', { linked: true, heavy: true, perfect: shot.perfect }); }
        }
      } else if (ctx.controls.fire && cooldown <= 0) {
        if (api.mode === 'plasma') { cooldown = 1 / P.rate; shoot('plasma', P.damage); ctx.entities.emit('fire', { linked: false }); }
        else { cooldown = 1 / F.rate; shoot('flak', F.damage); ctx.entities.emit('fire', { linked: true, heavy: true, perfect: false }); }
      }
    } else if (rhythmOn() && !gunner) { /* the cannons (lasers.js) take the beat shots */ }

    // --- shells in flight ---
    const seg = new THREE.Vector3(), toC = new THREE.Vector3(), closest = new THREE.Vector3(), hitN = new THREE.Vector3();
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i], flak = s.kind === 'flak';
      s.life -= dt;
      s.prev.copy(s.mesh.position);
      s.mesh.position.addScaledVector(s.vel, dt);
      seg.copy(s.mesh.position).sub(s.prev);
      const len2 = seg.lengthSq();
      const rockU = ctx.solids ? ctx.solids.segmentHit(s.prev, s.mesh.position, hitN) : -1;
      let done = false;
      for (const t of ctx.targets) {
        if (t.dead || (t.team && t.team === ctx.player.team)) continue;
        toC.copy(t.position).sub(s.prev);
        const u = len2 > 0 ? Math.max(0, Math.min(1, toC.dot(seg) / len2)) : 0;
        closest.copy(s.prev).addScaledVector(seg, u);
        const reach = (t.radius || 0) + (flak ? F.fuse : P.size);   // flak goes off when it passes near; plasma must actually touch
        if (closest.distanceToSquared(t.position) <= reach * reach) {
          if (rockU >= 0 && rockU < u) continue;
          if (flak) explode(closest, s.dmg);
          else { t.hit(s.dmg, closest, { source: ctx.player }); ctx.entities.emit('hit', { target: t, point: closest.clone() }); }
          done = true; break;
        }
      }
      if (!done && rockU >= 0) {
        closest.copy(s.prev).addScaledVector(seg, rockU);
        if (flak) explode(closest, s.dmg); else ctx.explosions && ctx.explosions.spawn(closest, 0.15, 8, 0.35);
        done = true;
      }
      if (!done && s.life <= 0) { if (flak) explode(s.mesh.position, s.dmg); done = true; }   // the airburst at the end of its flight
      if (done) retire(i);
    }
    // --- burst flashes ---
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.t += dt / 0.25;
      if (b.t >= 1) { scene.remove(b.m); b.m.material.dispose(); bursts.splice(i, 1); continue; }
      b.m.scale.setScalar(b.r * (0.3 + 0.7 * b.t)); b.m.material.opacity = 0.8 * (1 - b.t);
    }
  };
  return api;
}
