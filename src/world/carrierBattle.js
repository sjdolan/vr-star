// ---------------------------------------------------------------------------
// carrierBattle.js - the rules of the carrier battle: ctx.battle. It runs whenever two teams meet on a map with carriers (world/carriers.js).
//
//   PHASE 1  the carriers lie far apart, and the fighters scrap between them. It is about stock: each carrier holds `stock` fighters and gets a new one
//            every `refill` seconds. Whoever is shot down comes back out of a launch bay, and that costs one. None left: wait for the next.
//   PHASE 2  the carriers close in along a straight line, and their big guns fire on the beat: a salvo every `salvoBeats` beats, on beat 1 of a bar. The
//            line of fire lights up a beat before. After `salvos` of them both shields are down, and the carriers stop.
//   PHASE 3  so far only this: the guns go on, and now they wear down the hulls. The first hull at zero loses.
//            (Still to come: the hardpoints, the reactor, the hull turrets.)
//   Fly into a bay of your own carrier: repaired, and out again. (The AI pilots do the same: enemies/lanes.js.)
//   The big guns can be shot to pieces, all but the last one: fewer guns, less damage to your own carrier.
//
//   ctx.battle = { active, phase, sides, lines() + title() + aims() for the HUD, launch(pos, quat) the way back in for you, takeOff(f) for an AI ship }
//   sides[i] = { team, h: its carrier, stock, refill, shield, hull, guns, lost, kills }     All numbers: CONFIG.carrierBattle.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { homeLane } from '../enemies/lanes.js';

const Y = new THREE.Vector3(0, 1, 0), MANY = 99;
const clock = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function createCarrierBattle(ctx, { scene }) {
  const B = CONFIG.carrierBattle, G = B.guns;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), sc = new THREE.Vector3(), col = new THREE.Color();
  const api = { active: false, phase: 0, sides: [], salvos: 0, title, lines, aims, launch, takeOff, sideOf };
  ctx.battle = api;
  let t = 0, beats = 0, lastBeat = 0, sinceSalvo = 0, moved = 0, waiting = false, repair = null, wasOut = true, sinking = null, boom = 0, shown = 0;

  // Every line of fire of a salvo: one instanced mesh, thin while it warns, thick when the gun fires.
  const beamMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), beamMat, 8), shots = [];
  beams.setColorAt(0, col); beams.count = 0; beams.visible = false; beams.frustumCulled = false; beams.renderOrder = 4; beams.userData.noInk = true; scene.add(beams);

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
    api.active = true; api.phase = 1; api.salvos = 0; t = beats = moved = 0; sinceSalvo = 0; lastBeat = beatNow(); waiting = false; repair = null; wasOut = true; sinking = null;
    api.sides = ctx.carriers.list.map((h, i) => ({ team: 'team' + (i + 1), h, stock: B.stock, refill: B.refill, shield: 1, hull: 1, lost: 0, guns: [] }));
    for (const s of api.sides) s.h.guns.forEach((g, k) => s.guns.push(makeGun(s, g, k)));
    for (const s of ctx.ships) s.lives = MANY;   // (nobody is ever out: the stock decides who comes back, and when)
    say('PHASE 1: WIN THE SCRAP', '#ffd34a', 5);
  }
  function stop() {
    if (!api.active) return;
    api.active = false; api.phase = 0; shots.length = 0; beams.visible = false;
    for (const s of api.sides) for (const g of s.guns) { show(g, false); if (g.dead) s.h.setGun(g.k, true); }
    api.sides = [];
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
      shots.push({ s, from, to: at, fired: false, age: 0 });
    }
  }
  function near(shot, pos) { v.copy(shot.to).sub(shot.from); const len = v.lengthSq(), u = len ? THREE.MathUtils.clamp(w.copy(pos).sub(shot.from).dot(v) / len, 0, 1) : 0; return p.copy(shot.from).addScaledVector(v, u).distanceTo(pos); }   // (p = the nearest spot on the line)
  function dodge() {   // the AI pilots see the line light up too, and most get out of the way in time
    for (const f of ctx.fighters.all) {
      if (!f.active || f.dead || f.inBay > 0 || f.lane || Math.random() > G.dodge) continue;
      for (const x of shots) { const d = near(x, f.position); if (d < G.width * 2.2 && d > 0.1) { f.nudge.addScaledVector(w.copy(f.position).sub(p).normalize(), G.dodgePush); break; } }
    }
  }
  function fire() {
    api.salvos++; sinceSalvo = 0;
    let closest = Infinity;
    for (const x of shots) {
      x.fired = true; x.age = 0;
      const foe = other(x.s), source = { team: x.s.team, name: 'BIG GUN', position: x.from, dead: true };
      if (api.phase >= 3) foe.hull = Math.max(0, foe.hull - B.salvoSeconds / (B.hullMinutes * 60) / 4);
      ctx.explosions.spawn(x.to, foe.shield > 0 ? 3 : 7);
      if (foe.shield > 0) ctx.beams.ring(x.to, w.set(0, 0, 0), SHIELD, 130, 0.7, 1.6);
      ctx.beams.flash(x.from, w.set(0, 0, 0), TEAM[api.sides.indexOf(x.s)], 90, 0.35, 1.5);
      for (const s of ctx.ships) {
        if (s.dead || s.inBay > 0 || s.offstage) continue;
        const d = near(x, s.position); if (s === ctx.player) closest = Math.min(closest, d);
        if (d < G.width) s.hit(G.damage, p.clone(), { source });
      }
    }
    if (api.phase === 2) { for (const s of api.sides) s.shield = Math.max(0, 1 - api.salvos / B.salvos); if (api.salvos >= B.salvos) shieldsDown(); }
    ctx.entities.emit('salvo', { distance: closest, impacts: shots.map((x) => x.to) });
  }
  const SHIELD = new THREE.Color(0x66ccff), TEAM = CONFIG.lobby.teamColors.slice(0, 2).map((c) => new THREE.Color(c));
  function shieldsDown() {
    api.phase = 3; say('PHASE 3: SHIELDS DOWN', '#ff8a5a', 5);
    for (const s of api.sides) for (let k = 0; k < 4; k++) ctx.explosions.spawn(world(s.h, v, 0, 150, -600 + 400 * k), 5);
  }
  function drawShots(dt, x01) {
    let n = 0;
    for (const x of shots) {
      x.age += dt; const k = x.fired ? 1 - x.age / G.glow : 0; if (x.fired && k <= 0) continue;
      const r = x.fired ? G.thick * k : 1.2 + 1.8 * x01, len = x.from.distanceTo(x.to);
      q.setFromUnitVectors(Y, v.copy(x.to).sub(x.from).divideScalar(len || 1));
      beams.setMatrixAt(n, m.compose(p.copy(x.from).add(x.to).multiplyScalar(0.5), q, sc.set(r, len, r)));
      beams.setColorAt(n++, col.copy(TEAM[api.sides.indexOf(x.s)]).multiplyScalar(x.fired ? 0.6 + 1.4 * k : 0.25 + 0.5 * x01));
    }
    beams.count = n; beams.visible = n > 0;
    if (n) { beams.instanceMatrix.needsUpdate = true; beams.instanceColor.needsUpdate = true; }
  }

  // ---------------- fighters: stock, launching, repairs ----------------
  function use(s) { s.stock--; if (s.stock === B.stock - 1) s.refill = B.refill; }
  // An AI ship wants to come back: null (nothing in stock, or every bay busy: ask again), or { lane } = out of that bay (no lane: too big for a bay)
  function takeOff(f) {
    const s = sideOf(f); if (!s || s.stock <= 0 || (waiting && s === mine() && s.stock <= 1)) return null;
    const lane = homeLane(ctx, f, api.sides.indexOf(s)); if (lane === null) return null;
    use(s); return { lane: lane || null };
  }
  // Your way back in: out of a bay of your carrier, facing the open. (The fighter was taken from the stock when you were shot down.)
  function launch(pos, quat) {
    const s = mine(); if (!s) return false;
    const big = ctx.classes.big(), h = s.h, free = h.bays.filter((_, i) => !ctx.fighters.all.some((f) => f.active && f.lane && f.lane.carrier === api.sides.indexOf(s) && f.lane.key === 'bay' + i)), list = free.length ? free : h.bays;
    const y = list[Math.floor(Math.random() * list.length)];
    world(h, pos, big ? -y.x - 320 : -y.x + 20, y.y, y.z);
    m.lookAt(w.set(0, 0, 0), v.set(-1, 0, 0).applyQuaternion(h.quat), Y); quat.setFromRotationMatrix(m);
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
    for (const s of api.sides) { if (s.stock >= B.stock) { s.refill = B.refill; continue; } s.refill -= dt; if (s.refill <= 0) { s.stock++; s.refill += B.refill; } }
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
    const inside = h.bays.some((y) => v.x > -y.x + 8 && v.x < -y.x + y.depth && Math.abs(v.y - y.y) < y.h / 2 && Math.abs(v.z - y.z) < y.len / 2);
    if (!inside) { if (!wasOut && h.bays.every((y) => Math.hypot(v.x + y.x, v.y - y.y, v.z - y.z) > B.repair.rearm)) wasOut = true; return; }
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
    if (api.phase === 1) { if (block !== before && t >= B.scrapSeconds) { api.phase = 2; beats = sinceSalvo = 0; say('PHASE 2: THE CARRIERS CLOSE IN', '#ff8a5a', 5); } return; }
    if (api.phase === 2 || moved < 1) { moved = Math.min(1, beats / (B.salvos * N)); ctx.carriers.moveTo(moved); }
    const warn = N * (1 - x);
    if (warn <= G.warnBeats && sinceSalvo > N / 2 && (!shots.length || shots[0].fired)) { aim(); dodge(); }
    if (block !== before && shots.length && !shots[0].fired) fire();
    drawShots(dt, Math.max(0, 1 - warn / G.warnBeats));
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
      if (sinking) { sink(dt); drawShots(dt, 0); return; }
      if (ctx.match.over) return;
      ctx.match.scripted = true; t += dt;
      stocks(dt); guns(dt); repairs(dt); decide();
      for (const s of api.sides) for (const g of s.guns) {
        world(s.h, g.position, g.at.x + 40 * g.at.k, g.at.y, g.at.z);
        show(g, !g.dead && api.phase >= 2 && s !== mine() && g.position.distanceTo(ctx.ship.position) < G.lockRange);
      }
    },
  };

  // ---------------- the HUD (run/objectives.js draws it) ----------------
  function title() { return api.phase === 1 ? `SCRAP  ${clock(B.scrapSeconds - t)}` : api.phase === 2 ? 'BIG GUNS' : 'SHIELDS DOWN'; }
  function lines() {
    const a = mine(), b = other(a), pc = (x) => `${Math.ceil(x * 100)}%`;
    if (!a) return ['', '', ''];
    return [`FIGHTERS ${a.stock} v ${b.stock}`, api.phase < 3 ? `SHIELD ${pc(a.shield)} v ${pc(b.shield)}` : `HULL ${pc(a.hull)} v ${pc(b.hull)}`,
      waiting ? `YOUR NEXT FIGHTER: ${clock(a.refill)}` : api.phase === 1 ? 'you v them' : `BIG GUNS ${alive(a).length} v ${alive(b).length}`];
  }
  function aims() {
    const a = mine(), P = ctx.player, d = P.defenses; if (!a || P.dead || P.spectator) return [];
    const out = [];
    if (d.hull < d.maxHull * B.repair.hint && !ctx.classes.big()) out.push(nearest(a.h.bays.map((y) => ({ pos: world(a.h, new THREE.Vector3(), -y.x, y.y, y.z), label: 'REPAIR', color: '#5dff8a' }))));
    if (api.phase >= 2 && alive(other(a)).length > 1) out.push(nearest(alive(other(a)).map((g) => ({ pos: g.position, label: 'BIG GUN', color: '#ff8a5a', ship: g }))));
    return out;
  }
}
