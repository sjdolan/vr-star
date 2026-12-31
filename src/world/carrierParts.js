// ---------------------------------------------------------------------------
// carrierParts.js - what can be shot to pieces on the carriers in phases 3 and 4 of a carrier battle (carrierBattle.js), and what shoots back.
//
//   DOMES     three per carrier. While one stands, a barrier closes both ends of the reactor tunnel
//   BAYS      the first two launch bays of each carrier: a dead one is shut by a dark plate. The third always works
//   REACTOR   hangs over the middle of the tunnel
//   TURRETS   on the hull, flak beside the domes and the main deck, and in the tunnel. Awake once the shields are down. They fire on the beat at the
//             nearest enemy ship in range and in sight, and their eye lights up in the beat before
// None of these are ships: they are light things in ctx.parts (what the AI's bolts and bombs can hit), and in ctx.targets while you can lock on to them.
// All drawn with a few instanced meshes for both carriers together.
//
//   const parts = createParts(ctx, { scene, onDown })    onDown(part, source)
//   parts.start(sides)    parts.stop()    parts.awake = true: the turrets fire    parts.sealed = true: nothing here can be hit or locked on to (run/oratorio.js)
//   parts.update(dt, beat, mine)    beat = the beat we are in, with its fraction; mine = your side
//   sides[i].domes, .bays, .turrets, .reactor, .open (its tunnel is open)     parts.openUp(side)
//   a part = { kind: 'dome' | 'bay' | 'turret' | 'reactor', name, side, team, position, normal, radius, health, maxHealth, dead, hit(dmg, point, extra) }
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';
import { createEnemyLasers } from '../weapons/enemyLasers.js';
import { metalTexture, projectUV } from '../ship/textures.js';

const DEG = Math.PI / 180, Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), NONE = new THREE.Vector3(), MAX = 60, RINGS = [70, 190, 330];
const merge = (list, scale) => { const g = mergeGeometries(list.map((x) => { const y = x.index ? x.toNonIndexed() : x; y.deleteAttribute('uv'); return y; })); projectUV(g, scale); return g; };

export function createParts(ctx, { scene, onDown }) {
  const B = CONFIG.carrierBattle, T = B.turrets;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), HOT = new THREE.Color(T.color), WHITE = new THREE.Color(1, 1, 1);
  const TEAM = CONFIG.lobby.teamColors.slice(0, 2).map((c) => new THREE.Color(c));
  const list = ctx.parts = [], api = { list, awake: false, sealed: false, start, stop, update, openUp, blow, lasers: null };
  let sides = [], turrets = [], lastBeat = null, age = 0;
  const lasers = api.lasers = createEnemyLasers(ctx, { boltColor: T.color, boltSpeed: T.boltSpeed, boltLife: T.boltLife, damage: 1 });

  // ---------------- looks ----------------
  const tex = metalTexture('ship'), lit = (color) => new THREE.MeshLambertMaterial({ map: tex, color, emissive: 0x303038 }), cyl = (a, b, h, y) => new THREE.CylinderGeometry(a, b, h, 8).translate(0, y, 0);
  const glow = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true, ...o });
  const barrel = (x) => new THREE.CylinderGeometry(1.1, 1.5, 17, 5, 1, true).rotateX(Math.PI / 2).translate(x, 0, 11), snout = (x) => new THREE.CylinderGeometry(1.9, 1.9, 3.5, 6).rotateX(Math.PI / 2).translate(x, 0, 18);
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const inst = (geo, mat, n, bare = false) => { const x = new THREE.InstancedMesh(geo, mat, n); x.setColorAt(0, col.set(0xffffff)); x.count = 0; x.frustumCulled = false; if (bare) x.userData.noInk = true; group.add(x); return x; };
  const base = inst(merge([cyl(6, 8, 1, -0.5)], 12), lit(0x3c4250), MAX);   // (one metre tall: stretched down into the hull)
  const head = inst(merge([new THREE.SphereGeometry(7, 9, 6), barrel(-3), barrel(3), snout(-3), snout(3), new THREE.BoxGeometry(16.5, 4, 6).translate(0, 0, -1)], 12), lit(0xaab2c2), MAX);
  const eye = inst(new THREE.IcosahedronGeometry(2.3, 1), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), MAX, true);
  const plates = inst(merge([new THREE.BoxGeometry(1, 1, 1)], 0.2), lit(0x2a2c34), 4);
  const walls = inst(new THREE.PlaneGeometry(90, 90, 6, 6), glow({ opacity: 0.55 }), 4, true); walls.renderOrder = 4;
  const rings = inst(new THREE.TorusGeometry(38, 1.4, 6, 40), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), RINGS.length * 2, true);
  const redraw = (...ms) => { for (const x of ms) { x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; } };

  // ---------------- the parts ----------------
  const world = (h, out, a) => out.copy(a).applyQuaternion(h.quat).add(h.center);
  function part(side, kind, name, at, normal, radius, health, more = {}) {
    const x = { kind, name, side, team: side.team, at: at.clone(), up: normal.clone(), position: new THREE.Vector3(), normal: normal.clone().applyQuaternion(side.h.quat), velocity: new THREE.Vector3(), radius, health, maxHealth: health, dead: false, open: false, hurt: 0,
      setSelected() {},
      hit(dmg, point, extra = {}) {
        if (x.dead || api.sealed || !api.awake || (extra.source && extra.source.team === x.team) || (x.kind === 'reactor' && !side.open)) return;
        if (x.kind === 'reactor' && extra.source !== ctx.player) dmg *= B.reactor.ai;
        x.health -= dmg; x.hurt = 1; if (x.health > 0) return;
        x.dead = true; show(x, false); down(x, extra.source || null);
      }, ...more };
    world(side.h, x.position, x.at); list.push(x); return x;
  }
  function show(x, on) { if (x.open === on) return; x.open = on; if (on) { ctx.targets.push(x); ctx.groundTargets.push(x); } else for (const l of [ctx.targets, ctx.groundTargets]) { const i = l.indexOf(x); if (i >= 0) l.splice(i, 1); } }
  function down(x, source) {
    const h = x.side.h;
    if (x.kind === 'turret') { place(x); redraw(head, eye); ctx.explosions.spawn(x.position, 1.5 * x.size); }
    if (x.kind === 'dome') { h.setDome(x.n, false); for (let i = 0; i < 3; i++) ctx.explosions.spawn(v.copy(x.position).addScaledVector(x.normal, i * 14).clone(), 5); }
    if (x.kind === 'bay') { const y = x.bay; y.dead = true; h.block('bay' + x.n, [{ x: y.s * (y.x - 14), y: y.y, z: y.z, w: 10, h: y.h, d: y.len }]); shut(); for (const k of [-0.3, 0.3]) ctx.explosions.spawn(world(h, v, p.set(y.s * y.x, y.y, y.z + k * y.len)).clone(), 5); }
    onDown(x, source);
  }
  function openUp(side) { side.open = true; for (const k of [0, 1]) side.h.block('wall' + k, null); }
  function blow(side) { side.h.fold('core', { hit: (x, y, z) => Math.abs(x) < 26 && Math.abs(z) < 26 && y > 44 && y < 89, to: [0, 89, 0] }); }

  // The turrets stand where a straight line from outside first meets the hull: the same way for all four carriers, whatever their shape.
  function stand(h, from, dir, reach = 330) {
    const a = world(h, new THREE.Vector3(), from), b = world(h, new THREE.Vector3(), v.copy(from).addScaledVector(dir, reach)), u = (h.solid || ctx.carriers.solid).segmentHit(a, b, null);
    return u > 0.02 ? from.clone().addScaledVector(dir, reach * u) : null;
  }
  function busy(side, at, size) {
    const h = side.h, room = 14 * size;
    return h.domes.some((d) => Math.hypot(at.x - d.x, at.y - d.y, at.z - d.z) < d.r * 1.5 + room)
      || h.bays.some((y) => Math.abs(at.z - y.z) < y.len / 2 + room && Math.abs(at.y - y.y) < y.h / 2 + room && at.x * y.s > y.x - y.depth)
      || h.guns.some((g) => at.x > g.x - 50 && Math.abs(at.y - g.y) < 60 * g.k && Math.abs(at.z - g.z) < 70 * g.k)
      || (Math.abs(at.x) < 75 && Math.abs(at.y) < 75) || side.turrets.some((t) => t.at.distanceTo(at) < 60);
  }
  function turret(side, type, at, up) {
    const K = T[type], x = part(side, 'turret', type === 'flak' ? 'FLAK GUN' : 'TURRET', at.clone().addScaledVector(up, 8 * K.size), up, 11 * K.size, K.health, { type, size: K.size, i: turrets.length, foot: 22 * K.size });
    x.aim = x.normal.clone(); turrets.push(x); side.turrets.push(x);
  }
  function arm(side) {
    const h = side.h, up = new THREE.Vector3(0, 1, 0), low = new THREE.Vector3(0, -1, 0), far = new THREE.Vector3(-1, 0, 0), dir = new THREE.Vector3(), from = new THREE.Vector3();
    const put = (type, n, x, y, z) => {   // (n = which way it looks; the first free spot near there)
      for (let k = 0; k < 24; k++) {
        const s = (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 16; from.set(x, y, z + s); if (n.y) from.x += (k % 3 - 1) * 12;
        const at = stand(h, from, dir.copy(n).negate()); if (at && !busy(side, at, T[type].size)) { turret(side, type, at, n); return; }
      }
    };
    for (const d of h.domes) put('flak', d.up > 0 ? up : low, d.x, d.up * 330, d.z + (d.z > 0 ? -1 : 1) * (d.r * 1.5 + 45));
    const y = h.bays[0]; const f0 = turrets.length; for (const e of [1, -1]) if (turrets.length === f0) put('flak', up, y.x - 60, 330, y.z + e * (y.len / 2 + 60));
    for (const [k, z] of [-760, -430, -200, 220, 480, 740].entries()) put('hull', up, k & 1 ? 40 : -40, 330, z);
    for (const z of [-520, 0, 520]) { put('hull', low, 0, -330, z); put('hull', far, -330, 20, z + 130); }
    // (a slot with no room: somewhere else on top or below instead)
    const has = (type) => side.turrets.filter((t) => t.type === type).length, spare = [-640, 640, -340, 340, -60, 60, 160, -160, 560, -560];
    for (const [type, want] of [['flak', 4], ['hull', 12]]) for (const n of [up, low]) for (const x of [40, -110, 110]) for (const z of spare) if (has(type) < want) put(type, n, x, n.y * 330, z);
    for (const [z, x, Yy] of [[-430, 0, 1], [-260, -1, 0], [-100, 1, 1], [100, -1, 1], [260, 1, 0], [430, 0, 1]]) {   // (in the chamber: on its floor, in the corners)
      const n = new THREE.Vector3(-x * (Yy ? 0 : 1), Yy, 0), hall = Math.abs(z) < 130; turret(side, 'tunnel', new THREE.Vector3(hall ? x * 95 : x * 45, hall ? -90 : Yy ? -45 : 0, z), n);
    }
  }

  function start(both) {
    stop(); sides = both; api.awake = false; lastBeat = null; age = 0;
    for (const s of sides) {
      const h = s.h; s.open = false; s.turrets = [];
      s.domes = h.domes.map((d, n) => part(s, 'dome', 'SHIELD DOME', p.set(d.x, d.y + d.up * d.r * 0.75, d.z).clone(), new THREE.Vector3(0, d.up, 0), d.r * 1.3, B.domes.health, { n }));
      s.bays = h.bays.slice(0, 2).map((y, n) => part(s, 'bay', 'LAUNCH BAY', p.set(y.s * y.x, y.y, y.z).clone(), new THREE.Vector3(y.s, 0, 0), Math.min(y.h, y.len) * 0.5, B.bays.health, { n, bay: y }));
      s.reactor = part(s, 'reactor', 'REACTOR', p.set(0, 66, 0).clone(), new THREE.Vector3(0, -1, 0), B.reactor.radius, B.reactor.health);
      arm(s);
      h.tunnel.forEach((z, k) => h.block('wall' + k, [{ x: 0, y: 0, z: z + (k ? -25 : 25), w: 90, h: 90, d: 8 }]));
    }
    base.count = head.count = eye.count = turrets.length; shut(); group.visible = true; stands(); for (const x of turrets) place(x); redraw(base, head, eye);
  }
  function stop() {
    for (const x of list) show(x, false);
    for (const s of sides) { s.h.domes.forEach((_, n) => s.h.setDome(n, true)); s.h.fold('core', null); for (const k of [0, 1]) { s.h.block('wall' + k, null); s.h.block('bay' + k, null); } for (const y of s.h.bays) y.dead = false; }
    list.length = 0; sides = []; turrets = []; api.awake = false; group.visible = false; lasers.clear();
  }

  // ---------------- every frame ----------------
  function stands() { for (const g of turrets) base.setMatrixAt(g.i, m.compose(g.position, q.setFromUnitVectors(Y, g.normal), g.tiny ? sc.setScalar(0.001) : sc.set(g.size, g.foot, g.size))); redraw(base); }
  function place(g) {
    q.setFromUnitVectors(Z, g.aim); const k = g.dead || g.tiny ? 0.001 : g.size;
    head.setMatrixAt(g.i, m.compose(g.position, q, sc.setScalar(k))); eye.setMatrixAt(g.i, m.compose(p.set(0, 5.4 * g.size, 4.6 * g.size).applyQuaternion(q).add(g.position), q, sc.setScalar(k)));
  }
  function shut() {   // the plates over dead bays
    let n = 0; for (const s of sides) for (const x of s.bays) if (x.dead) { const y = x.bay; plates.setMatrixAt(n++, m.compose(world(s.h, v, p.set(y.s * (y.x - 14), y.y, y.z)), s.h.quat, sc.set(10, y.h, y.len))); }
    plates.count = n; redraw(plates);
  }
  function mouths(beat, mine) {   // the barriers, and the rings that lead you in
    let n = 0, k = 0; const pulse = 1 - (beat - Math.floor(beat));
    for (const [i, s] of sides.entries()) for (const [e, z] of s.h.tunnel.entries()) {
      const out = e ? 1 : -1;
      if (!s.open) { walls.setMatrixAt(n, m.compose(world(s.h, v, p.set(0, 0, z - out * 22)), s.h.quat, sc.setScalar(1))); walls.setColorAt(n++, (s.color ? col.set(s.color) : col.copy(TEAM[i])).multiplyScalar(0.5 + 0.35 * pulse)); }
      else if (s !== mine && !s.reactor.dead) for (const [j, off] of RINGS.entries()) { rings.setMatrixAt(k, m.compose(world(s.h, v, p.set(0, 0, z + out * off)), s.h.quat, sc.setScalar(1 + j * 0.15))); rings.setColorAt(k++, col.setRGB(0.3, 1, 0.55).multiplyScalar(((Math.floor(beat) + j) % 3 + 3) % 3 === 0 ? 1.2 : 0.4)); }
    }
    walls.count = n; rings.count = k; if (n) redraw(walls); if (k) redraw(rings);
  }
  function lead(from, s, out) { let t = s.position.distanceTo(from) / T.boltSpeed; for (let i = 0; i < 2; i++) t = out.copy(s.position).addScaledVector(s.velocity, t).distanceTo(from) / T.boltSpeed; return out.sub(from).normalize(); }
  function shoot(g, K, to) {
    const rh = ctx.rhythm && ctx.rhythm.enabled, dmg = T.damage * K.dmg * (rh ? 1 : 0.5), owner = { position: g.position.clone(), team: g.team, name: g.name };
    v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * Math.tan((K.loose + (g.team !== ctx.player.team ? ctx.mix.spread(g) : 0)) * DEG)); w.copy(g.aim).add(v).normalize();
    if (g.type === 'flak') ctx.turretGuns.fireAI(p, w, NONE, dmg, owner); else lasers.fire(p, w, NONE, dmg, 2, owner);
  }
  function update(dt, beat, mine) {
    if (!sides.length) return;
    age += dt; const B0 = Math.floor(beat), x01 = beat - B0, tick = B0 !== lastBeat; lastBeat = B0; let moved = false, heard = 0;
    for (const x of list) {
      world(x.side.h, v, x.at); if (!v.equals(x.position)) { x.position.copy(v); moved = true; }
      x.hurt = Math.max(0, x.hurt - dt * 5);
      show(x, !x.dead && api.awake && !api.sealed && x.side !== mine && (x.kind !== 'reactor' || x.side.open) && x.position.distanceTo(ctx.ship.position) < (x.kind === 'turret' ? T[x.type].range : B.lockRange));
    }
    for (const g of turrets) { const tiny = g.position.distanceTo(ctx.ship.position) > (g.tiny ? 2300 : 2500); if (tiny !== !!g.tiny) { g.tiny = tiny; moved = true; } }   // (a few pixels big: it would only flicker)
    if (moved) { stands(); shut(); }
    mouths(beat, mine);
    const foes = api.awake ? ctx.ships.filter((s) => !s.dead && !s.offstage && !(s.inBay > 0) && !(s.protect > 0)) : [];
    for (const g of turrets) {
      if (g.dead) continue;
      const K = T[g.type];
      if (tick) { g.foe = null; let bd = K.range; for (const s of foes) if (s.team !== g.team) { const d = s.position.distanceTo(g.position); if (d < bd) { bd = d; g.foe = s; } } }
      const s = g.foe && !g.foe.dead ? g.foe : null, turn = ((B0 + g.i) % K.every + K.every) % K.every;
      if (s) {
        lead(g.position, s, w); g.aim.lerp(w, Math.min(1, dt * T.track)).normalize(); const under = g.aim.dot(g.normal); if (under < -0.1) g.aim.addScaledVector(g.normal, -0.1 - under).normalize();
        if (tick && turn === 0 && g.aim.angleTo(w) < 12 * DEG) { p.copy(g.position).addScaledVector(g.aim, 21 * g.size); if (ctx.solids.segmentHit(p, s.position, null) < 0) { shoot(g, K, s); const d = g.position.distanceTo(ctx.ship.position); if (d < 900 && heard++ < 2) ctx.entities.emit('turretFire', { distance: d, mine: false }); } }
      }
      if (s || moved || g.hurt) place(g);
      eye.setColorAt(g.i, col.copy(HOT).multiplyScalar(!api.awake ? 0.08 : 0.25 + (s && turn === K.every - 1 ? 1.1 * x01 : 0)).lerp(WHITE, g.hurt * 0.8));
    }
    redraw(head, eye); lasers.update(dt, ctx, turrets[0]);
  }
  return api;
}
