// ---------------------------------------------------------------------------
// trenchGuns.js - the turrets of the REACTOR RUN (trench.js). Not ships of the fighter pool: dozens of light things in ctx.targets, drawn with three
// instanced meshes, so that a whole trench of them costs next to nothing.
//
//   const guns = createGuns(ctx, s, paint, group)     s = the mission's script (s.guns: all the numbers)
//   guns.add(pos, up, foot, d)     one more turret: up = away from what it stands on, foot = metres down to that, d = how far along the trench
//   guns.ready()                   after the last add(): makes the meshes
//   guns.update(dt, d, seen)       d = how far along you are; seen = you are out of the band: they all fire, further, and straight
//   guns.addHull(pos, foot, d, kind)   a HULL gun, outside the trench: bigger, silent until you are seen, then far worse than the ones inside (s.hullGuns):
//                                  'rapid' quick, straight bolts on every half beat, 'flak' shells that burst near you, 'cannon' heavy bolts
//   guns.silence()                 the station is dying: they blow up one after another
//   guns.onDown = (gun) => {}      you destroyed one
// They fire on the beat, each on its own beats, and their eye lights up in the beat before. Their bolts are slow enough to dodge.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createEnemyLasers } from '../weapons/enemyLasers.js';
import { metalTexture, projectUV } from '../ship/textures.js';

const DEG = Math.PI / 180, Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const merge = (list, scale) => { const g = mergeGeometries(list.map((x) => { const y = x.index ? x.toNonIndexed() : x; y.deleteAttribute('uv'); return y; })); projectUV(g, scale); return g; };

export function createGuns(ctx, s, paint, group) {
  const K = s.guns, U = s.hullGuns, list = [], TEAM = 'station', SELF = { team: TEAM }, WHITE = new THREE.Color(1, 1, 1);
  const lasers = createEnemyLasers(ctx.scene, { boltColor: K.color, boltSpeed: K.boltSpeed, boltLife: K.boltLife, damage: 1 });
  const quick = createEnemyLasers(ctx.scene, { boltColor: U.color, boltSpeed: U.boltSpeed, boltLife: U.range / U.boltSpeed * 1.15, damage: 1 });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), sc = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color(), eyeCol = new THREE.Color(K.color);
  let base = null, head = null, eye = null, lastBeat = null, lastHalf = null, seenFor = 0, dying = -1;
  const api = { list, lasers, onDown: null, add, addHull, ready, update, silence, end };

  function add(pos, up, foot, d) {
    const g = { name: 'TURRET', team: TEAM, position: pos.clone(), up: up.clone(), foot, d, i: list.length, radius: K.radius, dead: false, health: K.health, maxHealth: K.health, velocity: new THREE.Vector3(), aim: up.clone(), open: false, hurt: 0,
      setSelected() {},
      hit(dmg) { if (g.dead) return; g.health -= dmg; g.hurt = 1; if (g.health <= 0) { down(g); if (api.onDown) api.onDown(g); } } };
    list.push(g); return g;
  }
  function addHull(pos, foot, d, kind) { const g = add(pos, Y, foot, d); g.kind = kind; g.size = U.size; g.radius = K.radius * U.size; g.health = g.maxHealth = U.health; g.name = kind === 'flak' ? 'FLAK GUN' : 'HULL GUN'; return g; }
  function down(g) { g.dead = true; show(g, false); place(g); head.instanceMatrix.needsUpdate = eye.instanceMatrix.needsUpdate = true; ctx.explosions.spawn(g.position, 1.5); }
  function show(g, on) { if (g.open === on) return; g.open = on; if (on) { ctx.targets.push(g); ctx.groundTargets.push(g); } else for (const l of [ctx.targets, ctx.groundTargets]) { const i = l.indexOf(g); if (i >= 0) l.splice(i, 1); } }
  function ready() {
    const tex = metalTexture('ship'), lit = (c) => new THREE.MeshLambertMaterial({ map: tex, color: c, emissive: paint.emi }), cyl = (a, b, h, y) => new THREE.CylinderGeometry(a, b, h, 12).translate(0, y, 0);
    const ball = new THREE.SphereGeometry(7, 16, 10), barrel = (x) => new THREE.CylinderGeometry(1.1, 1.5, 17, 8).rotateX(Math.PI / 2).translate(x, 0, 11), snout = (x) => new THREE.CylinderGeometry(1.9, 1.9, 3.5, 8).rotateX(Math.PI / 2).translate(x, 0, 18);
    base = new THREE.InstancedMesh(merge([cyl(6, 8, 1, -0.5)], 12), lit(paint.dark), list.length);   // (one metre tall: each is stretched down to what it stands on)
    head = new THREE.InstancedMesh(merge([ball, barrel(-3), barrel(3), snout(-3), snout(3), new THREE.BoxGeometry(16.5, 4, 6).translate(0, 0, -1)], 12), lit(paint.hull), list.length);
    eye = new THREE.InstancedMesh(new THREE.SphereGeometry(2.3, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), list.length);
    for (const x of [base, head, eye]) { x.frustumCulled = false; group.add(x); }
    for (const g of list) { base.setMatrixAt(g.i, m.compose(g.position, q.setFromUnitVectors(Y, g.up), sc.set(g.size || 1, g.foot, g.size || 1))); place(g); glow(g, 0); }
  }
  function place(g) {
    q.setFromUnitVectors(Z, g.aim); const z = g.size || 1, k = g.dead ? 0.001 : z;
    head.setMatrixAt(g.i, m.compose(g.position, q, sc.setScalar(k))); eye.setMatrixAt(g.i, m.compose(p.set(0, 5.4 * z, 4.6 * z).applyQuaternion(q).add(g.position), q, sc.setScalar(k)));
  }
  const glow = (g, k) => eye.setColorAt(g.i, col.copy(eyeCol).multiplyScalar(0.25 + 1.1 * k).lerp(WHITE, g.hurt * 0.8));

  // the beat we are in: { k: its number, x: 0..1 through it }. Without Rhythm mode they keep a beat of their own
  function beat() { const c = ctx.rhythm && ctx.rhythm.enabled && ctx.rhythm.started ? ctx.rhythm.clock() : null, b = c && c.started ? (c.m - c.t0) / c.spb : ctx.elapsed / 0.7, k = Math.floor(b); return { k, x: b - k, half: Math.floor(b * 2) }; }
  // where to aim to hit you if you fly straight on
  function lead(from, out, speed = K.boltSpeed) {
    const P = ctx.ship.position, V = ctx.flight.state.velocity; let t = P.distanceTo(from) / speed;
    for (let i = 0; i < 3; i++) t = out.copy(P).addScaledVector(V, t).distanceTo(from) / speed;
    return out.sub(from).normalize();
  }
  function shoot(from, dir, loose, dmg, scale, pool = lasers) {
    loose += ctx.mix.spread(SELF);   // (the mixing deck's ACCURACY fader)
    v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * Math.tan(loose * DEG)); dir.add(v).normalize();
    const rh = ctx.rhythm && ctx.rhythm.enabled; if (!pool) { ctx.turretGuns.fireAI(from, dir, v.set(0, 0, 0), dmg * (rh ? K.damage : K.damage * 0.5), { position: from.clone(), team: TEAM, name: 'FLAK GUN' }); return; }   // (no pool: a flak shell)
    pool.fire(from, dir, v.set(0, 0, 0), dmg * (rh ? K.damage : K.damage * 0.5), scale, { position: from.clone(), team: TEAM, name: 'TURRET' });
  }

  function update(dt, d, seen) {
    const P = ctx.ship.position, B = beat(), tick = B.k !== lastBeat, half = B.half !== lastHalf; lastBeat = B.k; lastHalf = B.half; let heard = 0; seenFor = seen ? seenFor + dt : 0;
    for (const g of list) {
      if (g.dead) continue;
      if (g.kind) { if (hullGun(g, dt, B, tick, half, seen, heard < 2)) heard++; continue; }
      const ahead = g.d - d, reach = seen ? K.seenRange : K.range;
      show(g, ahead < K.lockAhead && ahead > -K.behind);   // (one you have passed is no longer a target: the lock jumps to the next)
      if (ahead > reach + 300 || ahead < -K.behind - 100) continue;
      g.hurt = Math.max(0, g.hurt - dt * 5);
      const dist = g.position.distanceTo(P);
      lead(g.position, w); g.aim.lerp(w, Math.min(1, dt * K.track)).normalize(); if (g.aim.dot(g.up) < -0.1) g.aim.addScaledVector(g.up, -0.1 - g.aim.dot(g.up)).normalize();
      const every = seen ? 1 : K.every, mine = (((B.k + g.i) % every) + every) % every === 0, next = (((B.k + 1 + g.i) % every) + every) % every === 0, can = dist < reach && ahead > -K.behind && !ctx.player.dead && dying < 0;
      if (tick && mine && can && dist > K.tooClose && g.aim.angleTo(w) < 12 * DEG) {
        const from = p.copy(g.position).addScaledVector(g.aim, 20);
        if (ctx.solids.segmentHit(from, P, null) < 0) { shoot(from, w.copy(g.aim), seen ? K.loose * 0.4 : K.loose, 1, 2); if (heard++ < 2) ctx.entities.emit('turretFire', { distance: dist, mine: false }); }
      }
      place(g); glow(g, can && next ? B.x : 0);
    }
    if (dying >= 0 && (dying -= dt) <= 0) { dying = 0.12; const g = list.filter((x) => !x.dead).sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d))[0]; if (g) down(g); }
    head.instanceMatrix.needsUpdate = eye.instanceMatrix.needsUpdate = true; if (eye.instanceColor) eye.instanceColor.needsUpdate = true;
    lasers.update(dt, ctx, list[0]); quick.update(dt, ctx, list[0]);
  }
  // One gun of the hull, for one frame. Returns true if it fired (and may be heard).
  function hullGun(g, dt, B, tick, half, seen, loud) {
    const P = ctx.ship.position, dist = g.position.distanceTo(P), W = U[g.kind], can = seen && dist < W.range && !ctx.player.dead && dying < 0; g.hurt = Math.max(0, g.hurt - dt * 5);
    show(g, can); if (dist > U.range + 400) return false;
    if (seen) { lead(g.position, w, W.speed || U.boltSpeed); g.aim.lerp(w, Math.min(1, dt * U.track)).normalize(); if (g.aim.y < -0.1) { g.aim.y = -0.1; g.aim.normalize(); } }
    place(g); glow(g, can ? 0.5 + 0.5 * B.x : 0);
    if (!can || !(W.every < 1 ? half : tick && (((B.k + g.i) % W.every) + W.every) % W.every === 0) || g.aim.angleTo(w) > 14 * DEG) return false;
    const from = p.copy(g.position).addScaledVector(g.aim, 22 * U.size); if (ctx.solids.segmentHit(from, P, null) >= 0) return false;
    shoot(from, w, W.loose + U.wild * Math.max(0, 1 - seenFor / U.settle), W.damage, W.scale, g.kind === 'flak' ? null : quick);
    if (loud) ctx.entities.emit('turretFire', { distance: dist, mine: false });
    return loud;
  }
  function silence() { dying = 0; for (const g of list) show(g, false); lasers.clear(); quick.clear(); }
  function end() { for (const g of list) show(g, false); lasers.clear(); quick.clear(); }
  return api;
}
