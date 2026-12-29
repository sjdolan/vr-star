// ---------------------------------------------------------------------------
// carrierBattle.js - the rules of the carrier battle: ctx.battle. It runs whenever two teams meet on a map with carriers (world/carriers.js).
//
//   PHASE 1  the carriers start far apart and close in until their guns are in range, and the fighters scrap between them. It is about stock: each carrier holds `stock` fighters and gets a new one
//            every `refill` seconds. Whoever is shot down comes back out of a launch bay, and that costs one. None left: wait for the next.
//   PHASE 2  the carriers close in further, and their big guns fire on the beat: a salvo every `salvoBeats` beats, on beat 1 of a bar. The
//            line of fire lights up a beat before; then a heavy shell flies along it, `flight` beats long. After `salvos` of them both shields are down, and the carriers stop.
//   PHASE 3  the turrets wake up. Each carrier has three shield domes: with the last one its reactor tunnel opens. Two of its three launch bays can be
//            shot to pieces too: a smaller hangar, and a slower refill. The big guns go on, and slowly wear down the hulls (a dome takes a piece with it).
//   PHASE 4  for each carrier by itself, once its tunnel is open: fly in and hit the reactor. Whoever destroys one has won; if you are in there, get out.
//            (A hull at zero loses too, but that takes ten minutes.) Domes, bays, reactor and turrets: carrierParts.js.
//   Fly into a bay of your own carrier: repaired, and out again. (The AI pilots do the same: enemies/lanes.js.)
//   The big guns can be shot to pieces, all but the last one: fewer guns, less damage to your own carrier.
//
//   ctx.battle = { active, phase, sides, lines() + title() + aims() for the HUD, launch(pos, quat) the way back in for you, takeOff(f) for an AI ship,
//                  jobFor(f) what an AI pilot could attack now: { kind: a lane (enemies/lanes.js), part, mark } or null, raids(ship, team) is it attacking that team's carrier? }
//   sides[i] = { team, h: its carrier, stock, refill, shield, hull, guns, lost, kills }     All numbers: CONFIG.carrierBattle.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { homeLane } from '../enemies/lanes.js';
import { createParts } from './carrierParts.js';

const Y = new THREE.Vector3(0, 1, 0), MANY = 99;
const clock = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// A shell, 1 long and 1 in radius, nose up (+y): white-hot nose, dark steel body, glowing bands and tail
function shellGeometry() {
  const rows = [[0.62, -0.5, 0xffd27a], [0.7, -0.44, 0xff7a2a], [0.95, -0.4, 0x3a3440], [1, -0.12, 0x4a4452], [1.08, -0.11, 0xffa040], [1.08, -0.04, 0xffa040], [1, -0.03, 0x4a4452], [0.96, 0.14, 0x5a5262], [0.86, 0.15, 0xff8a3a], [0.62, 0.34, 0xffd890], [0.01, 0.5, 0xffffff]];
  const g = new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), 10), c = new Float32Array(g.attributes.position.count * 3), k = new THREE.Color();
  for (let i = 0; i < c.length / 3; i++) k.set(rows[i % rows.length][2]).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
function trailGeometry() {   // bright at the shell, nothing at the far end
  const g = new THREE.CylinderGeometry(1, 0.15, 1, 8, 1, true), y = g.attributes.position, c = new Float32Array(y.count * 3);
  for (let i = 0; i < y.count; i++) c.fill(y.getY(i) > 0 ? 1 : 0, i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}

export function createCarrierBattle(ctx, { scene }) {
  const B = CONFIG.carrierBattle, G = B.guns;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), sc = new THREE.Vector3(), col = new THREE.Color();
  const api = { active: false, phase: 0, sides: [], salvos: 0, title, lines, aims, launch, takeOff, sideOf, jobFor, raids };
  ctx.battle = api;
  let t = 0, beats = 0, lastBeat = 0, sinceSalvo = 0, moved = 0, waiting = false, repair = null, wasOut = true, sinking = null, boom = 0, landed = 0, escape = null;
  const parts = api.parts = createParts(ctx, { scene, onDown });

  // The lines of fire of the next salvo, that warn you; the shells of the last one, and the glow behind each: one instanced mesh each.
  const beamMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), beamMat, 8), shots = [];
  beams.setColorAt(0, col); beams.count = 0; beams.visible = false; beams.frustumCulled = false; beams.renderOrder = 4; beams.userData.noInk = true; scene.add(beams);
  const shells = new THREE.InstancedMesh(shellGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }), 8), flying = [];
  const trails = new THREE.InstancedMesh(trailGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide }), 8);
  for (const o of [shells, trails]) { o.setColorAt(0, col); o.count = 0; o.visible = false; o.frustumCulled = false; o.userData.noInk = true; scene.add(o); } trails.renderOrder = 4;

  const mine = () => sideOf(ctx.player), other = (s) => api.sides[s === api.sides[0] ? 1 : 0];
  function sideOf(ship) { return api.sides.find((s) => s.team === ship.team) || null; }
  const say = (...a) => ctx.objective && ctx.objective.say(...a);
  const world = (h, out, x, y, z) => out.set(x, y, z).applyQuaternion(h.quat).add(h.center);
  const nearest = (list) => { let best = null, bd = Infinity; for (const x of list) { const d = x.pos.distanceTo(ctx.ship.position); if (d < bd) { bd = d; best = x; } } return best; };
  const alive = (s) => s.guns.filter((g) => !g.dead);

  // ---------------- start and end ----------------
  function wanted() {
    if (!ctx.carriers || (ctx.duel && ctx.duel.on) || (ctx.run && ctx.run.mission)) return false;
    const teams = new Set((ctx.ships || []).map((s) => s.team));
    return teams.size === 2 && teams.has('team1') && teams.has('team2');
  }
  function begin() {
    if (!wanted()) return;
    api.active = true; api.phase = 1; api.salvos = 0; t = beats = moved = 0; landed = 0; shots.length = flying.length = 0; sinceSalvo = 0; lastBeat = beatNow(); waiting = false; repair = null; wasOut = true; sinking = null; escape = null;
    api.sides = ctx.carriers.list.map((h, i) => ({ team: 'team' + (i + 1), h, stock: B.bays.stock[0], refill: B.bays.refill[0], shield: 1, hull: 1, lost: 0, guns: [] }));
    for (const s of api.sides) s.h.guns.forEach((g, k) => s.guns.push(makeGun(s, g, k)));
    parts.start(api.sides);
    for (const s of ctx.ships) s.lives = MANY;   // (nobody is ever out: the stock decides who comes back, and when)
    say('PHASE 1: WIN THE SCRAP', '#ffd34a', 5);
  }
  function stop() {
    if (!api.active) return;
    api.active = false; api.phase = 0; shots.length = flying.length = 0; beams.visible = shells.visible = trails.visible = false;
    for (const s of api.sides) for (const g of s.guns) { show(g, false); if (g.dead) s.h.setGun(g.k, true); }
    parts.stop(); api.sides = []; escape = null;
    if (ctx.carriers) ctx.carriers.moveTo(0);
  }
  ctx.entities.on('matchStart', begin);
  ctx.entities.on('menuOpen', stop);

  // ---------------- the big guns ----------------
  function makeGun(s, at, k) {
    const g = { name: 'BIG GUN', team: s.team, at, k, side: s, position: new THREE.Vector3(), velocity: new THREE.Vector3(), radius: G.radius * at.k, dead: false, health: G.health, maxHealth: G.health, open: false,
      setSelected() {},
      hit(dmg, point, extra = {}) {
        if (g.dead || (extra.source && extra.source.team === g.team)) return;
        g.health -= dmg;
        if (g.health > 0) return;
        if (alive(s).length <= 1) { g.health = 1; return; }   // (one gun always survives: the battle must go on)
        g.dead = true; show(g, false); s.h.setGun(k, false);
        ctx.explosions.spawn(world(s.h, v, at.x + 90 * at.k, at.y, at.z), 6); ctx.entities.emit('bigGunDown', { gun: g });
        say(s === mine() ? 'WE LOST A BIG GUN' : 'BIG GUN DESTROYED', s === mine() ? '#ff6a5a' : '#5dff8a', 3);
      } };
    world(s.h, g.position, at.x + 40 * at.k, at.y, at.z);
    return g;
  }
  function show(g, on) { if (g.open === on) return; g.open = on; if (on) ctx.targets.push(g); else { const i = ctx.targets.indexOf(g); if (i >= 0) ctx.targets.splice(i, 1); } }

  // Lines of fire for the next salvo: from every gun to a spot on the enemy hull, straight across.
  function aim() {
    shots.length = 0;
    for (const s of api.sides) for (const g of alive(s)) {
      const foe = other(s).h, from = world(s.h, new THREE.Vector3(), g.at.x + 204 * g.at.k, g.at.y, g.at.z);
      const at = world(foe, new THREE.Vector3(), 0, (Math.random() - 0.5) * 100, -g.at.z + (Math.random() - 0.5) * 240);
      const u = ctx.carriers.solid.segmentHit(from, at, null); if (u >= 0) at.lerpVectors(from, at.clone(), u);
      shots.push({ s, from, to: at, hit: at.clone().sub(foe.center) });   // (hit: where on the enemy, who moves on while the shell flies)
    }
  }
  function near(shot, pos) { v.copy(shot.to).sub(shot.from); const len = v.lengthSq(), u = len ? THREE.MathUtils.clamp(w.copy(pos).sub(shot.from).dot(v) / len, 0, 1) : 0; return p.copy(shot.from).addScaledVector(v, u).distanceTo(pos); }   // (p = the nearest spot on the line)
  function dodge(list) {   // the AI pilots see the line light up too, and most get out of the way in time
    for (const f of ctx.fighters.all) {
      if (!f.active || f.dead || f.inBay > 0 || f.lane || Math.random() > G.dodge) continue;
      for (const x of list) { const d = near(x, f.position); if (d < G.width * 2.2 && d > 0.1) { f.nudge.addScaledVector(w.copy(f.position).sub(p).normalize(), G.dodgePush); break; } }
    }
  }
  function fire() {
    api.salvos++; sinceSalvo = 0;
    for (const x of shots) { ctx.beams.flash(x.from, w.set(0, 0, 0), TEAM[api.sides.indexOf(x.s)], 160, 0.5, 1.6); flying.push(Object.assign(x, { gone: 0, at: x.from.clone(), last: x.from.clone(), met: new Set() })); }
    ctx.entities.emit('salvoFired', { from: flying.map((x) => x.from) });
    shots.length = 0; dodge(flying);
  }
  // The shells on their way: whoever is in front of one gets hurt, once
  function fly(step) {
    if (!flying.length) return;
    for (const x of flying) {
      x.gone = Math.min(1, x.gone + step / G.flight); x.to.copy(other(x.s).h.center).add(x.hit); x.last.copy(x.at); x.at.lerpVectors(x.from, x.to, x.gone);
      const source = { team: x.s.team, name: 'BIG GUN', position: x.from, dead: true };
      for (const s of ctx.ships) {
        if (s.dead || s.inBay > 0 || s.offstage || x.met.has(s) || near({ from: x.last, to: x.at }, s.position) >= G.width) continue;
        x.met.add(s); s.hit(G.damage, p.clone(), { source });
      }
    }
    if (flying[0].gone >= 1) land();
  }
  function land() {
    landed++;
    for (const x of flying) {
      const foe = other(x.s);
      if (api.phase >= 3) foe.hull = Math.max(0, foe.hull - B.salvoSeconds / (B.hullMinutes * 60) / 4);
      ctx.explosions.spawn(x.to, foe.shield > 0 ? 3 : 7);
      if (foe.shield > 0) ctx.beams.ring(x.to, w.set(0, 0, 0), SHIELD, 130, 0.7, 1.6);
    }
    if (api.phase === 2) { for (const s of api.sides) s.shield = Math.max(0, 1 - landed / B.salvos); if (landed >= B.salvos) shieldsDown(); }
    ctx.entities.emit('salvo', { distance: Math.min(...flying.map((x) => x.to.distanceTo(ctx.ship.position))), impacts: flying.map((x) => x.to) });
    flying.length = 0;
  }
  const WHITE = new THREE.Color(0xffffff), SHIELD = new THREE.Color(0x66ccff), TEAM = CONFIG.lobby.teamColors.slice(0, 2).map((c) => new THREE.Color(c));
  function shieldsDown() {
    api.phase = 3; parts.awake = true; say('PHASE 3: BREAK THEIR SHIELD DOMES', '#ff8a5a', 5);
    for (const s of api.sides) for (let k = 0; k < 4; k++) ctx.explosions.spawn(world(s.h, v, 0, 150, -600 + 400 * k), 5);
  }
  function drawShots(x01) {
    const put = (mesh, n, from, to, r, c, k) => {   // (from its tail to its nose)
      const len = from.distanceTo(to); q.setFromUnitVectors(Y, v.copy(to).sub(from).divideScalar(len || 1));
      mesh.setMatrixAt(n, m.compose(p.copy(from).add(to).multiplyScalar(0.5), q, sc.set(r, len, r))); mesh.setColorAt(n, col.copy(c).multiplyScalar(k));
    };
    shots.forEach((x, n) => put(beams, n, x.from, x.to, 1.2 + 1.8 * x01, TEAM[api.sides.indexOf(x.s)], 0.25 + 0.5 * x01));
    const a = new THREE.Vector3(), z = new THREE.Vector3(), dir = new THREE.Vector3();
    flying.forEach((x, n) => {
      dir.copy(x.to).sub(x.from).normalize(); const c = TEAM[api.sides.indexOf(x.s)], behind = Math.min(G.trail, x.at.distanceTo(x.from) + 1);
      put(shells, n, z.copy(x.at).addScaledVector(dir, -G.size * 4), x.at, G.size, WHITE, 1); put(trails, n, a.copy(x.at).addScaledVector(dir, -G.size * 3 - behind), z.copy(x.at).addScaledVector(dir, -G.size * 3), G.size * 0.85, c, 1.1);
    });
    for (const [mesh, n] of [[beams, shots.length], [shells, flying.length], [trails, flying.length]]) { mesh.count = n; mesh.visible = n > 0; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; } }
  }

  // ---------------- domes, bays, the reactor ----------------
  function onDown(x) {
    const s = x.side, us = s === mine(), good = us ? '#ff6a5a' : '#5dff8a';
    ctx.entities.emit('carrierPart', { part: x, ours: us });
    if (x.kind === 'dome') {
      s.hull = Math.max(0.01, s.hull - B.domes.hull); const left = s.domes.filter((d) => !d.dead).length;
      if (left) say(us ? `WE LOST A SHIELD DOME: ${left} LEFT` : `DOME DESTROYED: ${left} LEFT`, good, 3);
      else { parts.openUp(s); ctx.entities.emit('reactorOpen', { ours: us }); say(us ? 'OUR REACTOR IS OPEN: DEFEND IT!' : 'PHASE 4: FLY IN, HIT THE REACTOR', us ? '#ff6a5a' : '#ffd34a', 5); }
    } else if (x.kind === 'bay') { s.stock = Math.min(s.stock, cap(s)); say(us ? 'WE LOST A LAUNCH BAY' : 'LAUNCH BAY DESTROYED', good, 3); }
    else if (x.kind === 'reactor') {
      parts.blow(s); for (let i = 0; i < 4; i++) ctx.explosions.spawn(v.copy(x.position).add(w.set((Math.random() - 0.5) * 80, -Math.random() * 60, (Math.random() - 0.5) * 80)).clone(), 6);
      sinking = [s]; escape = { t: 0, s, in: !us && inTunnel(s) }; shots.length = 0; ctx.entities.emit('reactorBlown', { ours: us });
      say(us ? 'OUR REACTOR IS GONE' : escape.in ? 'REACTOR DESTROYED! GET OUT!' : 'REACTOR DESTROYED!', good, 5);
    }
  }
  function inTunnel(s) { const P = ctx.player; if (P.dead || P.adrift) return false; v.copy(ctx.ship.position).sub(s.h.center).applyQuaternion(s.h.invQuat); return v.z > s.h.tunnel[0] && v.z < s.h.tunnel[1] && Math.abs(v.x) < 130 && Math.abs(v.y) < 90; }
  // The reactor has blown: it is decided. If you are in the tunnel you get a few seconds to leave it; it is won even if you don't.
  function leave(dt) {
    escape.t += dt; const inside = escape.in && inTunnel(escape.s), P = ctx.player, late = escape.t >= B.reactor.escape;
    if (inside && Math.floor(escape.t * 3) !== Math.floor((escape.t - dt) * 3)) ctx.explosions.spawn(world(escape.s.h, new THREE.Vector3(), (Math.random() - 0.5) * 70, (Math.random() - 0.5) * 70, v.z + (Math.random() - 0.5) * 500), 2);
    if (inside && !late) return;
    if (escape.t < 2.5) return;
    if (inside) { const d = P.defenses; d.shield = 0; d.hull = Math.min(d.hull, d.maxHull * B.reactor.blastLeaves); ctx.explosions.spawn(ctx.ship.position.clone(), 6); }
    else if (escape.in) say('YOU MADE IT OUT!', '#5dff8a', 4);
    const won = escape.s !== mine(); escape = null; ctx.match.conclude(won ? 'win' : 'lose', P.adrift ? '' : 'REACTOR DESTROYED');
  }
  // The AI pilots: a few of each team attack at a time. One flies through the tunnel once it is open; the others go for domes, else for bays.
  function jobFor(f) {
    const s = sideOf(f); if (!s || api.phase < 3 || escape || sinking) return null;
    const foe = other(s), out = ctx.fighters.all.filter((x) => x !== f && x.active && !x.dead && x.team === f.team && x.lane && (x.lane.kind === 'strike' || x.lane.kind === 'tunnel'));
    if (out.length >= B.strikers) return null;
    if (foe.open && f.radius < 12 && !out.some((x) => x.lane.kind === 'tunnel')) return { kind: 'tunnel', mark: foe.reactor };
    const domes = foe.domes.filter((x) => !x.dead), bays = foe.bays.filter((x) => !x.dead), from = domes.length && (!bays.length || Math.random() < 0.8) ? domes : bays;
    if (!from.length) return null;
    const part = Math.random() < 0.7 ? from.reduce((a, x) => (x.health < a.health ? x : a)) : from[Math.floor(Math.random() * from.length)];   // (mostly: finish what is already damaged)
    return part ? { kind: 'strike', part, mark: part } : null;
  }
  function raids(ship, team) {
    if (api.phase < 3 || ship.team === team) return false;
    const i = api.sides.findIndex((s) => s.team === team);
    if (ship === ctx.player) return api.sides[i].h.hull ? api.sides[i].h.hull.distanceToPoint(ship.position) < 300 : false;
    return !!ship.lane && ship.lane.carrier === i && (ship.lane.kind === 'strike' || ship.lane.kind === 'tunnel');
  }

  // ---------------- fighters: stock, launching, repairs ----------------
  const lostBays = (s) => s.bays.filter((x) => x.dead).length, cap = (s) => B.bays.stock[lostBays(s)], rate = (s) => B.bays.refill[lostBays(s)];
  function use(s) { s.stock--; if (s.stock === cap(s) - 1) s.refill = rate(s); }
  // An AI ship wants to come back: null (nothing in stock, or every bay busy: ask again), or { lane } = out of that bay (no lane: too big for a bay)
  function takeOff(f) {
    const s = sideOf(f); if (!s || s.stock <= 0 || (waiting && s === mine() && s.stock <= 1)) return null;
    const lane = homeLane(ctx, f, api.sides.indexOf(s)); if (lane === null) return null;
    use(s); return { lane: lane || null };
  }
  // Your way back in: out of the main deck of your carrier, facing the enemy's (out of another bay while an AI ship is in that one). (The fighter was taken from the stock when you were shot down.)
  function launch(pos, quat) {
    const s = mine(); if (!s) return false;
    const big = ctx.classes.big(), h = s.h, free = h.bays.filter((y, i) => !y.dead && !ctx.fighters.all.some((f) => f.active && f.lane && f.lane.carrier === api.sides.indexOf(s) && f.lane.key === 'bay' + i)), list = free.length ? free : h.bays.filter((y) => !y.dead);
    const y = list[0];
    world(h, pos, y.s * (y.x + (big ? 320 : -20)), y.y, y.z);
    m.lookAt(w.set(0, 0, 0), v.set(y.s, 0, 0).applyQuaternion(h.quat), Y); quat.setFromRotationMatrix(m);
    wasOut = false; return true;
  }
  ctx.entities.on('playerDestroyed', () => {
    if (!api.active) return;
    const s = mine(), P = ctx.player; s.lost++; repair = null;
    if (s.stock > 0) { use(s); return; }
    waiting = true; P.lives = 0; P.out = true;   // (match.js: you look on, until there is a fighter for you)
  });
  for (const e of ['enemyDestroyed', 'allyDestroyed']) ctx.entities.on(e, ({ enemy }) => { const s = api.active && sideOf(enemy); if (s) s.lost++; });

  function stocks(dt) {
    for (const s of api.sides) { if (s.stock >= cap(s)) { s.refill = rate(s); continue; } s.refill -= dt; if (s.refill <= 0) { s.stock++; s.refill += rate(s); } }
    const s = mine(), P = ctx.player;
    if (waiting && s.stock > 0 && ctx.match.phase === 'spectating') { waiting = false; use(s); ctx.match.fade.set(1); ctx.match.rejoin(); }
    if (ctx.match.phase === 'alive' && !P.dead) P.lives = s.stock + 1;   // (what the instruments show: yours, and the ones in the hangar)
    for (const f of ctx.fighters.all) if (f.active) f.lives = MANY;
  }
  // Fly into one of your bays: a short fade, all repaired, and you are at the door again, facing out.
  function repairs(dt) {
    const P = ctx.player, s = mine(), h = s.h, d = P.defenses;
    if (repair) {
      repair.t += dt; P.protect = Math.max(P.protect, 1);
      if (!repair.done && repair.t >= B.repair.fade) {
        repair.done = true; launch(ctx.ship.position, ctx.ship.quaternion); ctx.flight.reset(); ctx.controls.throttle = CONFIG.flight.launchThrottle; d.reset();
        ctx.match.fade.go({ alpha: 0, color: 0x000000, seconds: B.repair.fade * 2 }); say('REPAIRED', '#5dff8a', 2.5); ctx.entities.emit('playerRepaired', {});
      }
      if (repair.t > B.repair.fade * 3) repair = null;
      return;
    }
    if (ctx.match.phase !== 'alive' || P.dead || P.adrift || P.critical > 0) return;
    v.copy(ctx.ship.position).sub(h.center).applyQuaternion(h.invQuat);
    const inside = h.bays.some((y) => !y.dead && v.x * y.s < y.x - 8 && v.x * y.s > y.x - y.depth && Math.abs(v.y - y.y) < y.h / 2 && Math.abs(v.z - y.z) < y.len / 2);
    if (!inside) { if (!wasOut && h.bays.every((y) => Math.hypot(v.x - y.s * y.x, v.y - y.y, v.z - y.z) > B.repair.rearm)) wasOut = true; return; }
    if (!wasOut || (d.hull >= d.maxHull && d.shield >= d.maxShield)) return;
    repair = { t: 0, done: false }; ctx.match.fade.go({ alpha: 1, color: 0x000000, seconds: B.repair.fade });
  }

  // ---------------- every frame ----------------
  // The beat we are in, counted from the start of the music. Without Rhythm mode the guns keep a beat of their own.
  function beatNow() { const c = ctx.rhythm && ctx.rhythm.enabled && ctx.rhythm.started ? ctx.rhythm.clock() : null; return c && c.started ? (c.m - c.t0) / c.spb : ctx.elapsed / 0.7; }
  function guns(dt) {
    const b = beatNow(), N = B.salvoBeats, step = b - lastBeat, block = Math.floor(b / N), before = Math.floor(lastBeat / N), x = b / N - block;
    if (step > 0 && step < 4) { beats += step; sinceSalvo += step; }   // (another song: the count starts somewhere else)
    lastBeat = b;
    const range = CONFIG.world.carriers.gunRange || 0;   // (how far along their way they are when the guns open fire)
    if (api.phase === 1) { moved = range * Math.min(1, t / B.scrapSeconds); ctx.carriers.moveTo(moved); if (block !== before && t >= B.scrapSeconds) { api.phase = 2; beats = sinceSalvo = 0; say('PHASE 2: THE CARRIERS CLOSE IN', '#ff8a5a', 5); } return; }
    if (api.phase === 2 || moved < 1) { moved = Math.min(1, range + (1 - range) * beats / (B.salvos * N)); ctx.carriers.moveTo(moved); }
    const warn = N * (1 - x);
    if (warn <= G.warnBeats && sinceSalvo > N / 2 && !shots.length) { aim(); dodge(shots); }
    if (block !== before && shots.length) fire();
    fly(step > 0 && step < 4 ? step : 0); drawShots(Math.max(0, 1 - warn / G.warnBeats));
  }
  function decide() {
    const [a, b] = api.sides; if (a.hull > 0 && b.hull > 0) return;
    const loser = a.hull !== b.hull ? (a.hull < b.hull ? a : b) : a.lost !== b.lost ? (a.lost > b.lost ? a : b) : null;   // (both at once: the side that lost more fighters)
    sinking = loser ? [loser] : [a, b];
    const d = ctx.player.adrift; ctx.match.conclude(!loser ? 'draw' : loser === mine() ? 'lose' : 'win', d ? '' : 'CARRIER DESTROYED');
  }
  function sink(dt) { boom -= dt; if (boom > 0) return; boom = 0.14; for (const s of sinking) ctx.explosions.spawn(world(s.h, v, (Math.random() - 0.3) * 260, (Math.random() - 0.5) * 220, (Math.random() - 0.5) * 1700), 6 + Math.random() * 6); }

  return {
    update(dt) {
      if (!api.active || !ctx.game || ctx.game.state !== 'playing') return;
      if (!ctx.match.active) { stop(); return; }
      if (sinking) { sink(dt); drawShots(0); parts.awake = false; parts.update(dt, beatNow(), mine()); if (escape) { stocks(dt); leave(dt); } return; }
      if (ctx.match.over) return;
      ctx.match.scripted = true; t += dt;
      stocks(dt); guns(dt); repairs(dt); decide(); parts.update(dt, lastBeat, mine());
      for (const s of api.sides) for (const g of s.guns) {
        world(s.h, g.position, g.at.x + 40 * g.at.k, g.at.y, g.at.z);
        show(g, !g.dead && api.phase >= 2 && s !== mine() && g.position.distanceTo(ctx.ship.position) < G.lockRange);
      }
    },
  };

  // ---------------- the HUD (run/objectives.js draws it) ----------------
  function title() { return api.phase === 1 ? `SCRAP  ${clock(B.scrapSeconds - t)}` : api.phase === 2 ? 'BIG GUNS' : escape ? (escape.in ? `GET OUT  ${clock(B.reactor.escape - escape.t)}` : 'REACTOR DESTROYED') : (mine() && other(mine()).open) ? 'HIT THE REACTOR' : 'BREAK THE DOMES'; }
  function lines() {
    const a = mine(), b = other(a), pc = (x) => `${Math.ceil(x * 100)}%`;
    if (!a) return ['', '', ''];
    return [`FIGHTERS ${a.stock} v ${b.stock}`, api.phase < 3 ? `SHIELD ${pc(a.shield)} v ${pc(b.shield)}` : `HULL ${pc(a.hull)} v ${pc(b.hull)}`,
      waiting ? `YOUR NEXT FIGHTER: ${clock(a.refill)}` : api.phase === 1 ? 'you v them' : api.phase === 2 ? `BIG GUNS ${alive(a).length} v ${alive(b).length}` : `${core(a)} v ${core(b)}`];
  }
  function core(s) { return s.open ? `REACTOR ${Math.max(0, Math.ceil(100 * s.reactor.health / s.reactor.maxHealth))}%` : `DOMES ${s.domes.filter((x) => !x.dead).length}`; }
  function aims() {
    const a = mine(), P = ctx.player, d = P.defenses; if (!a || P.dead || P.spectator) return [];
    const out = [];
    if (d.hull < d.maxHull * B.repair.hint && !ctx.classes.big()) out.push(nearest(a.h.bays.filter((y) => !y.dead).map((y) => ({ pos: world(a.h, new THREE.Vector3(), y.s * y.x, y.y, y.z), label: 'REPAIR', color: '#5dff8a' }))));
    const foe = other(a), at = (x, label) => ({ pos: x.position, label, color: '#ffd34a', ship: x });
    if (escape) return escape.in && inTunnel(escape.s) ? [nearest(foe.h.tunnel.map((z) => ({ pos: world(foe.h, new THREE.Vector3(), 0, 0, z), label: 'OUT', color: '#5dff8a' })))] : [];
    if (api.phase >= 3) {
      if (foe.open) out.push(inTunnel(foe) ? at(foe.reactor, 'REACTOR') : nearest(foe.h.tunnel.map((z) => ({ pos: world(foe.h, new THREE.Vector3(), 0, 0, z + Math.sign(z) * 330), label: 'REACTOR', color: '#ffd34a' }))));
      else out.push(nearest(foe.domes.filter((x) => !x.dead).map((x) => ({ ...at(x, 'DOME') }))));
      return out;
    }
    if (api.phase === 2 && alive(foe).length > 1) out.push(nearest(alive(other(a)).map((g) => ({ pos: g.position, label: 'BIG GUN', color: '#ff8a5a', ship: g }))));
    return out;
  }
}
