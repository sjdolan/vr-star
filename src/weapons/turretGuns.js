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
// The destroyers' heavy triple turrets (any side, AI-crewed) fire these same flak shells: api.fireAI(...).
// api.onShell(kind, pos, dir, inherit, dmg, owner) is told of every shell fired, api.show(...) launches one another player's machine fired (src/net/coop.js).
// ---------------------------------------------------------------------------
import { bindings } from '../input/bindings.js';
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { segmentHitShip, distanceToShip } from '../world/shipShapes.js';

export function createTurretGuns(scene, ctx, warmMeshes = []) {
  const G = CONFIG.turretGuns, P = G.plasma, F = G.flak, B = CONFIG.bomb, FX = CONFIG.fx;
  const kinds = ['plasma', 'flak'];
  const api = { mode: 'plasma', label: () => (api.mode === 'plasma' ? 'PLASMA (auto on beat + half beat)' : 'FLAK (on the beat)') + '  |  X = swap gun' };

  // one short line for the gunner's head-up display (ship/statusArcs.js)
  api.shortLabel = (vr) => `${api.mode === 'plasma' ? 'PLASMA' : 'FLAK'}   ${vr ? bindings.say(bindings.vr, 'weapon') : 'X'}: ${api.mode === 'plasma' ? 'FLAK' : 'PLASMA'}`;

  // --- shared shapes ---
  const ball = new THREE.SphereGeometry(1, 12, 8);
  const plasmaCore = new THREE.MeshBasicMaterial({ color: 0xeafff6, toneMapped: false });
  const plasmaGlow = new THREE.MeshBasicMaterial({ color: P.color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const flakCore = new THREE.MeshBasicMaterial({ color: 0xfff0c0, toneMapped: false });
  const flakGlow = new THREE.MeshBasicMaterial({ color: F.color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  // plasma glow: a soft round sprite (no hard sphere edge), drawn much bigger than the hit size
  const softTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const plasmaHalo = new THREE.SpriteMaterial({ map: softTex, color: P.color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const bombCore = new THREE.MeshBasicMaterial({ color: 0xfff0fa, toneMapped: false });
  const bombGlow = new THREE.MeshBasicMaterial({ color: B.color, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  warmMeshes.push([ball, plasmaCore], [ball, plasmaGlow], [ball, flakCore], [ball, flakGlow], [ball, bombCore], [ball, bombGlow]);
  const plasmaCol = new THREE.Color(P.color), flakCol = new THREE.Color(F.color), bombCol = new THREE.Color(B.color);

  const shells = [], free = { plasma: [], flak: [], bomb: [] };
  const spec = (kind) => (kind === 'plasma' ? P : kind === 'flak' ? F : B);
  function make(kind) {
    const g = new THREE.Group(), p = kind === 'plasma', bm = kind === 'bomb';
    const core = new THREE.Mesh(ball, p ? plasmaCore : bm ? bombCore : flakCore), glow = new THREE.Mesh(ball, p ? plasmaGlow : bm ? bombGlow : flakGlow);
    // Plasma is DRAWN bigger than it hits (CONFIG.fx.plasma.look) so you can see it; the hit size is still P.size.
    const L = p ? FX.plasma.look : 1;
    core.scale.setScalar(p ? P.size * 0.5 * L : bm ? B.size * 0.55 : F.size * 0.5); glow.scale.setScalar(p ? P.size * L : bm ? B.size * 1.5 : F.size);
    g.add(glow, core);
    let halo = null;
    if (p) { glow.visible = false; halo = new THREE.Sprite(plasmaHalo); halo.scale.setScalar(P.size * L * 3.2); g.add(halo); }
    return { kind, mesh: g, glow, halo, vel: new THREE.Vector3(), prev: new THREE.Vector3(), life: 0, dmg: 1, phase: Math.random() * 6.28, trail: 0, owner: null };
  }
  // owner: null = yours; else the AI ship that fired it (its team is spared, everyone else, you included, can be hit)
  function launch(kind, pos, dir, dmg, owner = null, inherit = ctx.flight.state.velocity, shown = false, shot = undefined) {   // shot: the number of your shot on the beat (rhythm.js noteHit)
    if (!owner && !shown) dmg *= ctx.player.guns.damage;
    if (api.onShell && !shown) api.onShell(kind, pos, dir, inherit, dmg, owner);
    const s = free[kind].pop() || make(kind), C = spec(kind);
    s.mesh.position.copy(pos); s.prev.copy(pos);
    s.vel.copy(dir).multiplyScalar(C.speed).add(inherit);
    s.life = C.life; s.dmg = dmg; s.owner = owner; s.shot = shot;
    scene.add(s.mesh); shells.push(s);
  }
  function retire(i) { const s = shells[i]; scene.remove(s.mesh); free[s.kind].push(s); shells[i] = shells[shells.length - 1]; shells.pop(); }

  // A flak burst (looks only, from a fixed pool): a fireball that swells and fades, a shock ring that grows out to
  // the blast radius (so you can see what it reaches), and a firework shell of gold sparks with late white crackles.
  const ringTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 40, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.82, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  })();
  const burstPool = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: F.color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: 0xffe0a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.visible = ring.visible = false; scene.add(m, ring);
    burstPool.push({ m, ring, t: 1, r: 1, live: false });
  }
  warmMeshes.push([ball, burstPool[0].m.material]);
  const white = new THREE.Color(1, 0.95, 0.85), gold = new THREE.Color(1, 0.75, 0.25);
  const palette = [flakCol, gold, new THREE.Color(1, 0.45, 0.15), white];
  const bombPalette = [bombCol, new THREE.Color(1, 0.35, 0.7), new THREE.Color(0.6, 0.4, 1), white];
  function burst(pos, radius, big = false) {
    const b = burstPool.find((x) => !x.live) || burstPool.reduce((a, x) => (x.t > a.t ? x : a));
    b.live = true; b.t = 0; b.r = radius;
    b.m.position.copy(pos); b.ring.position.copy(pos); b.m.visible = b.ring.visible = true;
    if (ctx.explosions) ctx.explosions.spawn(pos, 5, 36, 0.7);
    const sp = ctx.sparks;
    if (sp) {
      // speed so that drag (2/s) leaves the sparks at about the blast radius: distance = speed / drag
      sp.burst(pos, FX.flak.stars * (big ? 1.6 : 1), radius * 2, big ? bombCol : flakCol, { size: FX.flak.starSize * (big ? 1.4 : 1), life: FX.flak.starLife, drag: 2, spread: 0.2, palette: big ? bombPalette : palette });
      sp.burst(pos, FX.flak.crackle, radius * 1.1, white, { size: FX.flak.crackleSize, life: FX.flak.starLife * 1.25, drag: 2.4, spread: 0.6 });
    }
  }
  const d = new THREE.Vector3();
  // Who a shell can hurt: yours hit ctx.targets (not your team); an AI ship's hit every ship not on its team (you too).
  const isBigCls = (c) => c === 'corvette' || !!(CONFIG.classes.list[c] || {}).capital;
  const victims = (owner) => (owner ? (ctx.parts && ctx.parts.length ? [...ctx.ships, ...ctx.parts] : ctx.ships) : ctx.targets);   // (parts: of a carrier, world/carrierBattle.js)
  const spared = (t, owner) => t.dead || t === owner || (owner ? t.team === owner.team : t.team && t.team === ctx.player.team);
  function explode(pos, dmg, owner = null, bomb = false, shot = undefined) {
    const blast = bomb ? B.blast : F.blast;
    burst(pos, blast, bomb);
    if (!dmg) return;   // (a picture of another player's shell: their machine sees to the damage)
    for (const t of victims(owner)) {
      if (spared(t, owner)) continue;
      const dist = distanceToShip(t, pos);
      if (dist > blast) continue;
      const k = (1 - 0.6 * (dist / blast)) * (bomb && isBigCls(t.cls) ? B.bigMult : 1);   // full damage at the shell, 40% at the edge of the blast (a bomb hits big ships harder)
      t.hit(dmg * k, pos, { source: owner || ctx.player });
      if (!owner) ctx.entities.emit('hit', { target: t, point: pos.clone(), shot });
    }
  }
  // A destroyer's heavy turret (AI): one flak shell from pos along dir, inheriting the ship's velocity.
  api.fireAI = (pos, dir, inherit, dmg, owner) => launch('flak', pos, dir, dmg, owner, inherit);
  api.show = (kind, pos, dir, inherit, dmg, owner) => launch(kind, pos, dir, dmg, owner, inherit, true);
  // A Bass Drop's bomb (yours: owner null; an AI's: the ship). Dropped from pos along dir, inheriting the ship's velocity.
  api.fireBomb = (pos, dir, inherit, dmg, owner = null, shot = undefined) => launch('bomb', pos, dir, dmg, owner, inherit, false, shot);

  // --- firing ---
  const muz = new THREE.Vector3(), aim = new THREE.Vector3();
  let cooldown = 0, side = 0, wasSwap = false, owner = {};
  function shoot(kind, dmg, shot) {
    ctx.seats.muzzle(side, muz); aim.copy(ctx.seats.aimDir); side = 1 - side;
    launch(kind, muz, aim, dmg, null, undefined, false, shot);
  }
  const rhythmOn = () => ctx.rhythm && ctx.rhythm.enabled;
  api.autoFire = () => !!(ctx.seats && ctx.seats.gunner && api.mode === 'plasma' && rhythmOn());   // rhythm.js: do not judge the trigger (plasma fires itself)
  api.swap = () => {
    api.mode = kinds[(kinds.indexOf(api.mode) + 1) % kinds.length];
    if (rhythmOn() && ctx.rhythm.say) ctx.rhythm.say(api.mode === 'plasma' ? 'PLASMA' : 'FLAK', api.mode === 'plasma' ? '#40ffb0' : '#ffb040', api.mode === 'plasma' ? 'auto on beat + half beat' : 'fire on the beat');
  };

  api.update = (dt) => {
    // --- swapping ---
    const sw = ctx.controls.weaponSwap || (!ctx.controls.vr && ctx.seats && ctx.seats.gunner && ctx.controls.targetNext);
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
          if (shot) { shoot('flak', F.rhythmDamage * shot.mult, shot.id === null ? undefined : shot.id); ctx.entities.emit('fire', { linked: true, heavy: true, grade: shot.grade, perfect: shot.perfect }); }
        }
      } else if (ctx.controls.fire && cooldown <= 0) {
        if (api.mode === 'plasma') { cooldown = 1 / P.rate; shoot('plasma', P.damage); ctx.entities.emit('fire', { linked: false }); }
        else { cooldown = 1 / F.rate; shoot('flak', F.damage); ctx.entities.emit('fire', { linked: true, heavy: true, perfect: false }); }
      }
    } else if (rhythmOn() && !gunner) { /* the cannons (lasers.js) take the beat shots */ }

    // --- shells in flight ---
    const seg = new THREE.Vector3(), toC = new THREE.Vector3(), closest = new THREE.Vector3(), hitN = new THREE.Vector3();
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i], flak = s.kind !== 'plasma', bomb = s.kind === 'bomb';
      s.life -= dt;
      s.prev.copy(s.mesh.position);
      s.mesh.position.addScaledVector(s.vel, dt);
      seg.copy(s.mesh.position).sub(s.prev);
      const len2 = seg.lengthSq();
      const rockU = ctx.solids ? ctx.solids.segmentHit(s.prev, s.mesh.position, hitN) : -1;
      let done = false;
      for (const t of victims(s.owner)) {
        if (spared(t, s.owner)) continue;
        const u = segmentHitShip(t, s.prev, seg, bomb ? B.fuse : flak ? F.fuse : P.size);   // flak goes off when it passes near; plasma must actually touch
        if (u >= 0) {
          closest.copy(s.prev).addScaledVector(seg, u);
          if (rockU >= 0 && rockU < u) continue;
          if (flak) explode(closest, s.dmg, s.owner, bomb, s.shot);
          else {
            if (!s.owner) t.hit(s.dmg, closest, { source: ctx.player }); if (!s.owner) ctx.entities.emit('hit', { target: t, point: closest.clone() });
            if (ctx.sparks) ctx.sparks.burst(closest, FX.plasma.hitSparks, 50, plasmaCol, { size: 4, life: 0.9, drag: 2.5, hueJitter: 0.06 });
          }
          done = true; break;
        }
      }
      if (!done && rockU >= 0) {
        closest.copy(s.prev).addScaledVector(seg, rockU);
        if (flak) explode(closest, s.dmg, s.owner, bomb, s.shot); else ctx.explosions && ctx.explosions.spawn(closest, 0.15, 8, 0.35);
        ctx.entities.emit('rockHit', { point: closest.clone(), source: s.owner && s.owner.position ? s.owner : ctx.player });   // (it may have been a mine)
        done = true;
      }
      if (!done && s.life <= 0) { if (flak) explode(s.mesh.position, s.dmg, s.owner, bomb, s.shot); done = true; }   // the airburst at the end of its flight
      if (done) retire(i);
      else if (bomb) {   // the bomb: a pulsing pink core with a thick spark trail (looks only)
        s.phase += dt * 7;
        s.glow.scale.setScalar(B.size * 1.5 * (1 + 0.25 * Math.sin(s.phase)));
        if (ctx.sparks) {
          s.trail += dt * 90;
          while (s.trail >= 1) { s.trail -= 1; toC.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(26).addScaledVector(s.vel, 0.05); ctx.sparks.emit(s.mesh.position, toC, bombCol, 5, 0.8, 2.5); }
        }
      }
      else if (!flak) {   // plasma: throb and shed a green spark trail (looks only)
        s.phase += dt * 9;
        const k = 1 + 0.22 * Math.sin(s.phase);
        s.halo.scale.setScalar(P.size * FX.plasma.look * 3.2 * k);
        if (ctx.sparks) {
          s.trail += dt * FX.plasma.trailRate;
          while (s.trail >= 1) {
            s.trail -= 1;
            toC.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18).addScaledVector(s.vel, 0.1);
            ctx.sparks.emit(s.mesh.position, toC, plasmaCol, 3, FX.plasma.trailLife, 2.5);
          }
        }
      }
    }
    // --- burst flashes ---
    for (const b of burstPool) {
      if (!b.live) continue;
      b.t += dt;
      const f = b.t / FX.flak.flashTime, g = b.t / FX.flak.ringTime;
      if (f >= 1 && g >= 1) { b.live = false; b.m.visible = b.ring.visible = false; continue; }
      b.m.visible = f < 1;
      const e = 1 - (1 - Math.min(f, 1)) ** 3;   // fast swell, slow finish
      b.m.scale.setScalar(b.r * (0.25 + 0.55 * e)); b.m.material.opacity = 0.85 * (1 - Math.min(f, 1)) ** 1.5;
      b.ring.visible = g < 1;
      b.ring.scale.setScalar(b.r * 2.3 * (1 - (1 - Math.min(g, 1)) ** 2)); b.ring.material.opacity = 0.9 * (1 - Math.min(g, 1));
    }
  };
  return api;
}
