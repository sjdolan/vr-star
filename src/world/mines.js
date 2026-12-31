// ---------------------------------------------------------------------------
// mines.js - small minefields. A mine blinks slowly on the beat. Come close and it arms: it blinks fast, beeps, and goes off
// a second later, hurting everyone near it. Keep your speed up and it misses you; lead a chaser past one and it may not miss them.
// Shoot a mine (or fly into it) and it goes off at once, and sets off its neighbours: the kill is the shooter's.
// Spent mines come back after a while, when nobody is near. Big ships do not set mines off.
// Two draw calls for all of them (bodies, lamps) plus the bodies' ink outline. Tuning: CONFIG.mines.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { cullEach } from '../render/cullInstances.js';
import { createSphereField } from './sphereField.js';
import { beatNow } from './beat.js';
import { rnd, randQuat, randomSpot, spotOk } from './placement.js';

const M = CONFIG.mines;

// A faceted ball with twelve horns, radius 1 overall.
function mineGeometry() {
  const geos = [new THREE.IcosahedronGeometry(0.66, 1)], q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
  const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position, seen = new Set();
  for (let i = 0; i < ico.count; i++) {
    v.fromBufferAttribute(ico, i).normalize();
    const key = v.toArray().map((x) => x.toFixed(2)).join();
    if (seen.has(key)) continue; seen.add(key);
    const horn = new THREE.CylinderGeometry(0.05, 0.12, 0.42, 5).toNonIndexed();
    horn.translate(0, 0.79, 0); horn.applyQuaternion(q.setFromUnitVectors(Y, v)); geos.push(horn);
  }
  for (const g of geos) for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)));
}

export function createMines(scene, ctx) {
  const field = CONFIG.world.asteroidFieldSize, list = [], off = new THREE.Vector3();
  for (let f = 0; f < M.fields; f++) {
    const c = randomSpot(f < Math.ceil(M.fields * 0.5));
    let made = 0;
    for (let t = 0; t < M.perField * 12 && made < M.perField; t++) {
      off.set(rnd(-1, 1), rnd(-0.6, 0.6), rnd(-1, 1)).multiplyScalar(M.spread).add(c);
      if (list.some((m) => m.pos.distanceTo(off) < M.spread * 0.45) || !spotOk(ctx, off, [new THREE.Vector3()], [M.radius], M.trigger, 25)) continue;
      list.push({ pos: off.clone(), radius: M.radius, quat: randQuat(), fuse: -1, gone: 0, by: null });
      made++;
    }
  }
  const real = createSphereField(list, field, 0, 'mine');
  // What the AI's look-ahead sees: the same mines, as big as the room it should give them (0 = that mine is gone)
  const aiList = list.map((m) => ({ pos: m.pos, radius: M.avoid })), ai = createSphereField(aiList, field, 0, 'mine');
  let focused = false;
  const solid = {
    list,
    dynamic: true,   // (they go off and come back: the avoid worker gets fresh sizes with every batch)
    positions: ai.positions,
    radii: () => aiList.map((m) => m.radius),
    snapshot: ai.snapshot,
    focus(centre, R) { focused = !!centre; ai.focus(centre, R); },
    segmentHit: (a, b, n) => (focused ? ai : real).segmentHit(a, b, n),
    blocked: (p, margin = 0) => ai.blocked(p, margin),   // (nobody appears next to one)
    contact: () => false,                                // you do not bounce off a mine: it goes off (update)
  };

  let bodies = null, lamps = null;
  if (list.length) {
    bodies = new THREE.InstancedMesh(mineGeometry(), new THREE.MeshLambertMaterial({ color: 0x4a5264, flatShading: true, emissive: 0x10131c }), list.length);
    lamps = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.78, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), list.length);
    cullEach(bodies); cullEach(lamps);
    bodies.name = 'mines'; lamps.name = 'mineLamps';
    for (let i = 0; i < list.length; i++) lamps.setColorAt(i, new THREE.Color(0));
    scene.add(bodies, lamps);
  }

  const c = new THREE.Vector3(), at = new THREE.Vector3(), dummy = new THREE.Object3D(), lamp = new THREE.Color();
  const small = (s) => { const cls = s === ctx.player ? ctx.shipClass : s.cls, k = CONFIG.classes.list[cls] || {}; return !(k.capital || cls === 'corvette' || cls === 'freighter'); };
  function* ships() { if (ctx.player && !ctx.player.dead) yield ctx.player; for (const e of ctx.fighters ? ctx.fighters.all : []) if (e && e.active && !e.dead) yield e; }
  const nearest = (i, p, out) => real.near(i, p, out);

  function blast(i, by) {
    const m = list[i];
    if (m.gone > 0) return;
    m.gone = M.respawn; m.fuse = -1; m.radius = 0; aiList[i].radius = 0;
    nearest(i, ctx.ship.position, at);
    const dist = at.distanceTo(ctx.ship.position);
    ctx.explosions.spawn(at, 1.4);
    ctx.entities.emit('mineBlast', { point: at.clone(), distance: dist, source: by });
    for (const s of [...ships()]) {
      nearest(i, s.position, c);
      const d = c.distanceTo(s.position) - (s.radius || 5);
      if (d > M.blast) continue;
      const dmg = M.damage + (M.edgeDamage - M.damage) * Math.max(0, d) / M.blast;
      if (s.stats) s.stats.mined = (s.stats.mined || 0) + 1;
      s.hit(dmg, c.clone(), by && by !== s && by.team !== s.team ? { source: by, mine: true } : { mine: true });
    }
    list.forEach((o, j) => { if (o.gone <= 0 && o.fuse < 0) { nearest(j, m.pos, c); if (c.distanceTo(m.pos) < M.blast) { o.fuse = 0.18; o.by = by; } } });   // a chain reaction
  }

  let wasPlaying = false;
  const fill = (i) => { list[i].gone = 0; list[i].fuse = -1; list[i].by = null; list[i].radius = M.radius; aiList[i].radius = M.avoid; };
  return {
    solid,
    list,
    blast,
    // the live mines within R metres of p (for the cockpit radar)
    around(p, R) { const out = []; for (let i = 0; i < list.length; i++) if (list[i].gone <= 0) { nearest(i, p, c); if (c.distanceTo(p) < R) out.push(c.clone()); } return out; },
    // a bolt stopped at `point`: was it a mine? (main event 'rockHit', wired below)
    shot(point, source) { for (let i = 0; i < list.length; i++) if (list[i].gone <= 0 && nearest(i, point, c).distanceTo(point) < M.radius + 2) { blast(i, source); return true; } return false; },
    update(dt, c2) {
      if (!list.length) return;
      const b = beatNow(c2), playing = !c2.game || c2.game.state === 'playing', me = c2.ship.position;
      if (playing && !wasPlaying) list.forEach((_, i) => fill(i));   // a fresh match: all mines back
      wasPlaying = playing;
      const all = playing ? [...ships()] : [];
      list.forEach((m, i) => {
        if (m.gone > 0) {
          m.gone -= dt;
          if (m.gone <= 0) { if (all.some((s) => nearest(i, s.position, c).distanceTo(s.position) < 450)) m.gone = 3; else fill(i); }
        } else if (m.fuse >= 0) {
          m.fuse -= dt;
          if (m.fuse <= 0) blast(i, m.by);
        } else {
          for (const s of all) {
            const d = nearest(i, s.position, c).distanceTo(s.position);
            if (d > M.trigger || !small(s) || (s === c2.player && s.protect > 0)) continue;
            m.fuse = M.fuse; c2.entities.emit('mineArmed', { distance: nearest(i, me, c).distanceTo(me) });
            break;
          }
        }
        if (m.gone <= 0 && m.fuse > 0.02) for (const s of all) if (nearest(i, s.position, c).distanceTo(s.position) < M.radius + (s.radius || 5)) { blast(i, m.by); break; }   // flown into
        nearest(i, me, dummy.position);
        dummy.quaternion.copy(m.quat); dummy.scale.setScalar(m.gone > 0 ? 0 : M.radius); dummy.updateMatrix();
        bodies.setMatrixAt(i, dummy.matrix); lamps.setMatrixAt(i, dummy.matrix);
        lamps.setColorAt(i, lamp.setHex(0xff3018).multiplyScalar(m.fuse >= 0 ? (m.fuse * 9 % 1 > 0.5 ? 1.6 : 0.1) : 0.12 + 0.6 * b.pulse));
      });
      bodies.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = lamps.instanceColor.needsUpdate = true;
    },
  };
}
