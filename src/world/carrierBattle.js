// ---------------------------------------------------------------------------
// carrierBattle.js - the rules of the carrier battle: ctx.battle. It runs whenever two teams meet on a map with carriers (world/carriers.js).
//
//   PHASE 1  the carriers start far apart and close in until their guns are in range, and the fighters scrap between them. It is about stock: each carrier holds `stock` fighters and gets a new one
//            every `refill` seconds. Whoever is shot down comes back out of a launch bay, and that costs one. None left: wait for the next.
//   PHASE 2  the carriers close in further, and their big guns trade fire without a pause: a shot every half beat, one side and then the other, gun after gun. Each
//            line of fire lights up a beat before; then a great bolt of energy flies along it, `flight` beats long. After `salvos` x 4 bars both shields are down, and the carriers stop.
//   PHASE 3  the turrets wake up. Each carrier has three shield domes: with the last one its reactor tunnel opens. Two of its three launch bays can be
//            shot to pieces too: a smaller hangar, and a slower refill. The big guns go on, and slowly wear down the hulls (a dome takes a piece with it).
//   PHASE 4  for each carrier by itself, once its tunnel is open: fly in and hit the reactor. Whoever destroys one has won; if you are in there, get out.
//            (A hull at zero loses too, but that takes ten minutes.) Domes, bays, reactor and turrets: carrierParts.js.
//   Every phase has a song of its own, each faster than the last (B.songs; the first is started by the launch screen).
//   Fly into a bay of your own carrier: repaired, and out again. (The AI pilots do the same: enemies/lanes.js.)
//   The big guns can be shot to pieces, all but the last one: fewer guns, less damage to your own carrier.
//
//   ctx.battle = { active, phase, sides, lines() + title() + aims() for the HUD, launch(pos, quat) the way back in for you, takeOff(f) for an AI ship,
//                  jobFor(f) what an AI pilot could attack now: { kind: a lane (enemies/lanes.js), part, mark } or null, raids(ship, team) is it attacking that team's carrier? }
//   THE SHOWDOWN at the end of a campaign (run/oratorio.js) is the same battle in the middle of a mission, with a shorter phase 1:
//     stage(list, { forces, tempo, top, seconds, range, on })   while the mission loads: the two carriers (carriers.js list), and per side { stocks, refills (with 2, 1, 0 bays left), dome (x their health) }; seconds = how long they close in before the big guns fire, range = how far along their way they are then; on(key) = tell me: phase2, phase3, phase4, defend, blown, over
//     join()   it begins (ctx.carriers has to be there by now)           final = it is that one
//   sides[i] = { team, h: its carrier, stock, refill, shield, hull, guns, lost, kills }     All numbers: CONFIG.carrierBattle.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { homeLane } from '../enemies/lanes.js';
import { createParts } from './carrierParts.js';
import { createPhaseCards } from './phaseCards.js';
import { TRACKS } from '../rhythm/tracks.js';

const Y = new THREE.Vector3(0, 1, 0), BACK = new THREE.Vector3(0, 0, -1), MANY = 99;
const clock = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function createCarrierBattle(ctx, { scene }) {
  const B = CONFIG.carrierBattle, G = B.guns;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), sc = new THREE.Vector3(), eye = new THREE.Vector3(), col = new THREE.Color();
  const api = { active: false, phase: 0, sides: [], salvos: 0, title, lines, aims, launch, takeOff, sideOf, jobFor, raids, stage, join, get plan() { return plan; }, get final() { return api.active && !!plan; } };
  ctx.battle = api;
  let t = 0, beats = 0, lastBeat = 0, moved = 0, waiting = false, repair = null, wasOut = true, sinking = null, boom = 0, escape = null, plan = null;   // (plan: the showdown, as staged)
  const parts = api.parts = createParts(ctx, { scene, onDown }), cards = api.cards = createPhaseCards(ctx);

  // shots = the lines of fire that warn you, one instanced mesh. flying = the bolts on their way: drawn by effects/beams.js like every laser bolt, only far bigger.
  const beamMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
  const beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), beamMat, 8), shots = [], flying = [];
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
  function setUp(list, forces = []) {
    api.sides = list.map((h, i) => { const { stocks = B.bays.stock, refills = B.bays.refill, color } = forces[i] || {}; return { team: 'team' + (i + 1), h, color, stocks, refills, stock: stocks[0], refill: refills[0], shield: 1, hull: 1, lost: 0, guns: [] }; });
    for (const s of api.sides) s.h.guns.forEach((g, k) => s.guns.push(makeGun(s, g, k)));
    parts.start(api.sides);
    api.sides.forEach((s, i) => { const k = (forces[i] && forces[i].dome) || 1; for (const d of s.domes) d.health = d.maxHealth = B.domes.health * k; });
  }
  function fresh(phase) { api.active = true; api.phase = phase; api.salvos = 0; t = beats = moved = 0; hush(); lastBeat = beatNow(); waiting = false; repair = null; wasOut = true; sinking = null; escape = null; }
  function stage(list, how) { plan = how; setUp(list, how.forces); parts.sealed = true; cards.clear(); cards.prepare(how.top); }
  function join() { fresh(1); parts.sealed = false; parts.awake = false; cards.show('closing'); say('CLOSING IN', '#ffd34a', 5); }
  const closing = () => (plan ? plan.seconds : B.scrapSeconds);   // (phase 1)
  const note = (key) => { if (plan && plan.on) plan.on(key); };
  function begin() {
    if (!wanted()) return;
    plan = null; fresh(1); setUp(ctx.carriers.list);
    for (const s of ctx.ships) s.lives = MANY;   // (nobody is ever out: the stock decides who comes back, and when)
    cards.clear(); cards.prepare(''); cards.show('phase1'); say('WIN THE SCRAP', '#ffd34a', 5);
  }
  function stop() {
    if (!api.active) { if (plan) { parts.stop(); api.sides = []; plan = null; } return; }
    api.active = false; api.phase = 0; hush(); beams.visible = false; cards.clear();
    for (const s of api.sides) for (const g of s.guns) { show(g, false); if (g.dead) s.h.setGun(g.k, true); }
    parts.stop(); api.sides = []; escape = null; plan = null;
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

  function hush() { shots.length = 0; for (const x of flying) ctx.beams.remove(x.bolt); flying.length = 0; }
  // The guns take turns: half beat n belongs to one gun. A line of fire from it to a spot on the enemy hull, straight across. (A gun that is gone misses its turn.)
  function aim(n) {
    const s = api.sides[n & 1], g = s.guns[(n >> 1) % s.guns.length]; if (!g || g.dead || shots.length >= 8) return;
    const foe = other(s).h, from = world(s.h, new THREE.Vector3(), g.at.x + 204 * g.at.k, g.at.y, g.at.z);
    const at = world(foe, new THREE.Vector3(), 0, (Math.random() - 0.5) * 100, -g.at.z + (Math.random() - 0.5) * 240);
    const u = ctx.carriers.solid.segmentHit(from, at, null); if (u >= 0) at.lerpVectors(from, at.clone(), u);
    const x = { s, g, from, to: at, hit: at.clone().sub(foe.center), left: G.warnBeats }; shots.push(x); dodge([x]);   // (hit: where on the enemy, who moves on while the bolt flies)
  }
  function near(shot, pos) { v.copy(shot.to).sub(shot.from); const len = v.lengthSq(), u = len ? THREE.MathUtils.clamp(w.copy(pos).sub(shot.from).dot(v) / len, 0, 1) : 0; return p.copy(shot.from).addScaledVector(v, u).distanceTo(pos); }   // (p = the nearest spot on the line)
  function dodge(list) {   // the AI pilots see the line light up too, and most get out of the way in time
    for (const f of ctx.fighters.all) {
      if (!f.active || f.dead || f.inBay > 0 || f.lane || Math.random() > G.dodge) continue;
      for (const x of list) { const d = near(x, f.position); if (d < G.width * 2.2 && d > 0.1) { f.nudge.addScaledVector(w.copy(f.position).sub(p).normalize(), G.dodgePush); break; } }
    }
  }
  function fire(x) {
    api.salvos++; const c = TEAM[api.sides.indexOf(x.s)];
    ctx.beams.flash(x.from, w.set(0, 0, 0), c, 150, 0.35, 1.5);
    q.setFromUnitVectors(BACK, v.copy(x.to).sub(x.from).normalize());   // (a bolt flies along its own -z)
    x.bolt = { mesh: { position: x.from.clone(), quaternion: q.clone(), scale: new THREE.Vector3(1, 1, G.length / CONFIG.fx.bolt.length) }, flown: 0, phase: Math.random() * 6, tint: c, power: G.glow, perfect: false };
    ctx.beams.add(x.bolt); flying.push(Object.assign(x, { gone: 0, at: x.from.clone(), last: x.from.clone(), met: new Set() })); dodge([x]);
    ctx.entities.emit('salvoFired', { from: x.from });
  }
  // The bolts on their way: whoever is in front of one gets hurt, once
  function fly(step, dt) {
    for (let i = shots.length - 1; i >= 0; i--) { const x = shots[i]; if ((x.left -= step) > 0) continue; shots.splice(i, 1); if (!x.g.dead) fire(x); }
    ctx.camera.getWorldPosition(eye);
    for (let i = flying.length - 1; i >= 0; i--) {
      const x = flying[i];
      x.gone = Math.min(1, x.gone + step / G.flight); x.to.copy(other(x.s).h.center).add(x.hit); x.last.copy(x.at); x.at.lerpVectors(x.from, x.to, x.gone);
      const m0 = x.bolt.mesh, far = Math.max(1, x.at.distanceTo(eye) / CONFIG.fx.bolt.farDist);
      m0.position.copy(x.at); m0.scale.x = m0.scale.y = Math.max(1.5, G.size / CONFIG.fx.bolt.radius / far); x.bolt.flown = x.at.distanceTo(x.from); x.bolt.phase += dt * 20;   // (beams.js draws a far bolt thicker: not these, they are big enough)
      const source = { team: x.s.team, name: 'BIG GUN', position: x.from, dead: true };
      for (const s of ctx.ships) {
        if (s.dead || s.inBay > 0 || s.offstage || x.met.has(s) || near({ from: x.last, to: x.at }, s.position) >= G.width) continue;
        x.met.add(s); s.hit(G.damage, p.clone(), { source });
      }
      if (x.gone >= 1) { flying.splice(i, 1); land(x); }
    }
  }
  const beatSeconds = () => (ctx.rhythm && ctx.rhythm.enabled && ctx.rhythm.started ? ctx.rhythm.spb : 0.7);   // (each side fires once a beat)
  function land(x) {
    const foe = other(x.s), c = TEAM[api.sides.indexOf(x.s)]; ctx.beams.remove(x.bolt);
    if (api.phase >= 3) foe.hull = Math.max(0, foe.hull - beatSeconds() / (B.hullMinutes * 60));
    ctx.beams.flash(x.to, w.set(0, 0, 0), c, 170, 0.4, 1.5); ctx.beams.ring(x.to, w.set(0, 0, 0), foe.shield > 0 ? SHIELD : c, foe.shield > 0 ? 130 : 80, 0.7, 1.5);
    if (foe.shield <= 0 && Math.random() < 0.4) ctx.explosions.spawn(x.to, 6);
    ctx.entities.emit('salvo', { distance: x.to.distanceTo(ctx.ship.position), at: x.to });
  }
  const SHIELD = new THREE.Color(0x66ccff), TEAM = CONFIG.lobby.teamColors.slice(0, 2).map((c) => new THREE.Color(c));
  function shieldsDown() {
    api.phase = 3; parts.awake = true; cards.show('phase3'); note('phase3'); song(2); say('BREAK THE DOMES', '#ff8a5a', 5);
    for (const s of api.sides) for (let k = 0; k < 4; k++) ctx.explosions.spawn(world(s.h, v, 0, 150, -600 + 400 * k), 5);
  }
  function drawShots() {   // the lines of fire: they swell until the shot
    shots.forEach((x, n) => {
      const k = Math.max(0, Math.min(1, 1 - x.left / G.warnBeats)), len = x.from.distanceTo(x.to), r = 1.2 + 1.8 * k; q.setFromUnitVectors(Y, v.copy(x.to).sub(x.from).divideScalar(len || 1));
      beams.setMatrixAt(n, m.compose(p.copy(x.from).add(x.to).multiplyScalar(0.5), q, sc.set(r, len, r))); beams.setColorAt(n, col.copy(TEAM[api.sides.indexOf(x.s)]).multiplyScalar(0.25 + 0.5 * k));
    });
    beams.count = shots.length; beams.visible = shots.length > 0; if (shots.length) { beams.instanceMatrix.needsUpdate = true; beams.instanceColor.needsUpdate = true; }
  }

  // ---------------- domes, bays, the reactor ----------------
  function onDown(x) {
    const s = x.side, us = s === mine(), good = us ? '#ff6a5a' : '#5dff8a';
    ctx.entities.emit('carrierPart', { part: x, ours: us });
    if (x.kind === 'dome') {
      s.hull = Math.max(0.01, s.hull - B.domes.hull); const left = s.domes.filter((d) => !d.dead).length;
      if (left) say(us ? `WE LOST A DOME: ${left} LEFT` : `DOME DESTROYED: ${left} LEFT`, good, 3);
      else { parts.openUp(s); ctx.entities.emit('reactorOpen', { ours: us }); cards.show(us ? 'defend' : 'phase4'); note(us ? 'defend' : 'phase4'); song(3); say(us ? 'DEFEND OUR REACTOR!' : 'HIT THE REACTOR', us ? '#ff6a5a' : '#ffd34a', 5); }
    } else if (x.kind === 'bay') { s.stock = Math.min(s.stock, cap(s)); say(us ? 'WE LOST A LAUNCH BAY' : 'LAUNCH BAY DESTROYED', good, 3); }
    else if (x.kind === 'reactor') {
      parts.blow(s); for (let i = 0; i < 4; i++) ctx.explosions.spawn(v.copy(x.position).add(w.set((Math.random() - 0.5) * 80, -Math.random() * 60, (Math.random() - 0.5) * 80)).clone(), 6);
      sinking = [s]; escape = { t: 0, s, in: !us && inTunnel(s) }; hush(); if (escape.in) { cards.clear(); cards.show('escape'); } ctx.entities.emit('reactorBlown', { ours: us }); note(us ? 'lost' : 'blown');
      say(us ? 'OUR REACTOR IS GONE' : escape.in ? 'GET OUT OF THERE!' : 'REACTOR DESTROYED!', good, 5);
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
  const lostBays = (s) => s.bays.filter((x) => x.dead).length, cap = (s) => s.stocks[lostBays(s)], rate = (s) => s.refills[lostBays(s)];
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
    for (const f of ctx.fighters.all) if (f.active && !f.out && !(plan && f.radius >= 12)) f.lives = MANY;   // (the showdown: a gunboat or a destroyer that goes down is gone)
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
  function song(n) { const [i, bpm] = B.songs[n]; ctx.rhythm.change(i, bpm / TRACKS[i].bpm * (plan ? plan.tempo : ctx.mix.value('skirmish', 'tempo'))); }   // (from the next bar line; the same one again: nothing happens)
  // The beat we are in, counted from the start of the music. Without Rhythm mode the guns keep a beat of their own.
  function beatNow() { const c = ctx.rhythm && ctx.rhythm.enabled && ctx.rhythm.started ? ctx.rhythm.clock() : null; return c && c.started ? (c.m - c.t0) / c.spb : ctx.elapsed / 0.7; }
  function guns(dt) {
    const b = beatNow(), N = B.salvos * B.salvoBeats, half = Math.floor(b * 2), d = b - lastBeat, step = d > 0 && d < 4 ? d : 0, bar = Math.floor(b / 4) !== Math.floor(lastBeat / 4), fresh = step > 0 && half !== Math.floor(lastBeat * 2);   // (another song: the count starts somewhere else)
    lastBeat = b;
    const range = plan ? plan.range : CONFIG.world.carriers.gunRange;   // (how far along their way they are when the guns open fire)
    if (api.phase === 1) { moved = range * Math.min(1, t / closing()); ctx.carriers.moveTo(moved); if (bar && t >= closing()) { api.phase = 2; beats = 0; cards.show('phase2'); note('phase2'); song(1); say('BIG GUNS', '#ff8a5a', 5); } return; }
    beats += step;
    if (api.phase === 2) { moved = Math.min(1, range + (1 - range) * beats / N); ctx.carriers.moveTo(moved); for (const s of api.sides) s.shield = Math.max(0, 1 - beats / N); if (beats >= N) shieldsDown(); }
    if (fresh) aim(half);
    fly(step, dt); drawShots();
  }
  function decide() {
    const [a, b] = api.sides; if (a.hull > 0 && b.hull > 0) return;
    const loser = a.hull !== b.hull ? (a.hull < b.hull ? a : b) : a.lost !== b.lost ? (a.lost > b.lost ? a : b) : null;   // (both at once: the side that lost more fighters)
    sinking = loser ? [loser] : [a, b];
    note(loser && loser !== mine() ? 'sunk' : 'lost');
    const d = ctx.player.adrift; ctx.match.conclude(!loser ? (plan ? 'lose' : 'draw') : loser === mine() ? 'lose' : 'win', d ? '' : 'CARRIER DESTROYED');
  }
  function sink(dt) { boom -= dt; if (boom > 0) return; boom = 0.14; for (const s of sinking) ctx.explosions.spawn(world(s.h, v, (Math.random() - 0.3) * 260, (Math.random() - 0.5) * 220, (Math.random() - 0.5) * 1700), 6 + Math.random() * 6); }

  return {
    update(dt) {
      if (!api.active || !ctx.game || ctx.game.state !== 'playing') return;
      if (!ctx.match.active) { stop(); return; }
      cards.update(dt);
      if (sinking) { hush(); sink(dt); drawShots(); parts.awake = false; parts.update(dt, beatNow(), mine()); if (escape) { stocks(dt); leave(dt); } return; }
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
  function title() { const s = phaseTitle(); return plan ? s.replace(/^PHASE \d: /, '') : s; }
  function phaseTitle() { return api.phase === 1 ? `PHASE 1: ${plan ? 'CLOSING IN' : 'SCRAP'}  ${clock(closing() - t)}` : api.phase === 2 ? 'PHASE 2: BIG GUNS' : escape ? (escape.in ? `GET OUT  ${clock(B.reactor.escape - escape.t)}` : 'REACTOR DESTROYED') : (mine() && other(mine()).open) ? 'PHASE 4: HIT THE REACTOR' : 'PHASE 3: BREAK THE DOMES'; }
  function lines() {
    const a = mine(), b = other(a), pc = (x) => `${Math.ceil(x * 100)}%`;
    if (!a) return ['', '', ''];
    return [`FIGHTERS ${a.stock} v ${b.stock}`, api.phase < 3 ? `SHIELD ${pc(a.shield)} v ${pc(b.shield)}` : `HULL ${pc(a.hull)} v ${pc(b.hull)}`,
      waiting ? `YOUR NEXT FIGHTER: ${clock(a.refill)}` : api.phase === 1 ? (plan ? 'then the big guns fire' : 'you v them') : api.phase === 2 ? `BIG GUNS ${alive(a).length} v ${alive(b).length}` : `${core(a)} v ${core(b)}`];
  }
  function core(s) { return s.open ? `REACTOR ${Math.max(0, Math.ceil(100 * s.reactor.health / s.reactor.maxHealth))}%` : `DOMES ${s.domes.filter((x) => !x.dead).length}`; }
  function aims() {
    const a = mine(), P = ctx.player, d = P.defenses; if (!a || P.dead || P.spectator) return [];
    const out = [];
    if (d.hull < d.maxHull * B.repair.hint && !ctx.classes.big()) out.push(nearest(a.h.bays.filter((y) => !y.dead).map((y) => ({ pos: world(a.h, new THREE.Vector3(), y.s * y.x, y.y, y.z), label: 'REPAIR', color: '#5dff8a' }))));
    if (plan && api.phase === 1) out.push({ pos: world(a.h, new THREE.Vector3(), 0, 0, 0), label: 'LOOP STATION', color: '#66e0ff' });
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
