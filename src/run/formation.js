// ---------------------------------------------------------------------------
// formation.js - in the campaign your fleet flies on your wing until the fight starts, with you at the head of it.
//
//   ctx.formation = {
//     begin()          a match starts (match.js, before the ships are placed): who is in the fleet, and everybody's place in it
//     placeAt(ship, pos, quat, out)   where a ship's place is when you are at pos / quat (spawns.js: they start in it) -> out or null
//     holding(f)       should this ship keep its place now, instead of fighting? (enemies/fighter.js)
//     goal(f, out)     its place right now (world position); steer by it with `frame` and `leadVelocity`
//     easing(f)        the fight has only just begun: no afterburner yet, so nobody shoots out ahead of you
//     contact          false until the two sides meet
//   }
// CONTACT = an enemy close to you (or closer still to one of yours, or to the ship you protect), or anybody hit by the other side,
// you hitting them included. From then on everybody fights as before. When no enemy is left and more may come (the
// next wave), the fleet forms up on you again.
// Everyone on your side is in it, the mission's own wingmen too; not the ship you protect, a freighter on its route or another player.
// The places: level with you or a little behind, a pair at a time, out to either side; big ships outermost. All numbers: CONFIG.ai.wing.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { shipShape } from '../world/shipShapes.js';

export function createFormation(ctx) {
  const W = CONFIG.ai.wing;
  const F = new THREE.Vector3(0, 0, -1), U = new THREE.Vector3(0, 1, 0), R = new THREE.Vector3(1, 0, 0), a = new THREE.Vector3(), m = new THREE.Matrix4(), off = new THREE.Vector3();
  let on = false, places = new Map(), quietT = 0, contactT = 0, started = false;
  const isBig = (f) => shipShape(f.cls, f.faction).bound > W.bigFrom;
  const mine = (f) => f.active && f.team === ctx.player.team && !f.remote && !f.route && !f.mount;
  // the ship the mission is about protecting keeps its own post: a freighter, or the corvette the mission gave you
  const ward = (f) => f.cls === 'freighter' || !!(f.slot && f.slot.role) || (f.cls === 'corvette' && !f.runTag);

  const api = {
    contact: false,
    frame: new THREE.Quaternion(),
    get on() { return on; },
    get places() { return places; },
    begin() {
      on = W.on && !!(ctx.run && ctx.run.inMission); api.contact = false; started = false; quietT = 0; contactT = 99; places = new Map();
      if (on) assign();
    },
    placeAt(ship, pos, quat, out) {
      const p = on && places.get(ship);
      return p ? out.copy(p).applyQuaternion(quat).add(pos) : null;
    },
    goal: (f, out) => api.placeAt(f, ctx.ship.position, api.frame, out),
    get leadVelocity() { return ctx.flight.state.velocity; },
    has: (f) => on && places.has(f),
    holding(f) {
      if (!on || api.contact || !places.has(f) || ctx.player.dead || ctx.player.adrift) return false;
      // a ship with something else to protect stays with that once you have gone your own way
      const g = f.guard;
      return !(g && g !== ctx.player && !f.guardClose && g.position && g.position.distanceTo(ctx.ship.position) > CONFIG.ai.escort.leash);
    },
    easing: (f) => on && api.contact && contactT < W.easeSeconds && places.has(f),
    update,
  };

  // Everybody's place: fighters nearest to you, in ship-list order, right, left, right...; each side is filled outwards by the ships' sizes.
  function assign() {
    places = new Map();
    const me = shipShape(ctx.run.data ? ctx.run.data.ship : ctx.shipClass || 'talon').bound;
    const list = ctx.fighters.all.filter((f) => mine(f) && !f.out && !f.held && !(f.slot && f.slot.hold) && !ward(f)).sort((x, y) => isBig(x) - isBig(y));
    const edge = [me, me], back = [0, 0];
    list.forEach((f) => {
      const s = edge[0] <= edge[1] ? 0 : 1, r = shipShape(f.cls, f.faction).bound, first = edge[s] === me;
      const x = edge[s] + W.gap + r;
      back[s] = first && !isBig(f) ? W.back : back[s] + W.step + (isBig(f) ? r * W.bigBack : 0);
      places.set(f, new THREE.Vector3(s ? -x : x, W.up - (isBig(f) ? r * W.bigDown : 0), back[s]));
      edge[s] = x + r;
    });
  }

  function touch() { if (on && !api.contact) { api.contact = true; contactT = 0; } }
  ctx.entities.on('hit', (e) => { if (e.target && e.target.team !== undefined && e.target.team !== ctx.player.team && !e.target.ore) touch(); });
  ctx.entities.on('playerHit', (e) => { if (e.source && e.source !== ctx.player) touch(); });
  ctx.entities.on('menuOpen', () => { on = false; places = new Map(); });

  // the frame the places hang on follows your nose quickly and your roll slowly, so a roll of yours does not fling the fleet about
  function follow(dt, now) {
    const q = ctx.ship.quaternion, k = now ? 1 : 1 - Math.exp(-W.turnRate * dt), ku = now ? 1 : 1 - Math.exp(-W.rollRate * dt);
    a.set(0, 0, -1).applyQuaternion(q); if (F.dot(a) < -0.98) F.addScaledVector(R, 0.3); F.lerp(a, k).normalize();
    a.set(0, 1, 0).applyQuaternion(q); if (U.dot(a) < -0.98) U.addScaledVector(R, 0.3); U.lerp(a, ku);
    U.addScaledVector(F, -U.dot(F)); if (U.lengthSq() < 0.01) U.copy(a).addScaledVector(F, -a.dot(F)); if (U.lengthSq() < 1e-4) U.set(1, 0, 0).applyQuaternion(q); U.normalize();
    R.crossVectors(F, U).normalize();
    api.frame.setFromRotationMatrix(m.makeBasis(R, U, off.copy(F).negate()));
  }
  function update(dt) {
    if (!on || !ctx.game || ctx.game.state !== 'playing' || !ctx.match || !ctx.match.active) return;
    follow(dt, !started); started = true; contactT += dt;
    if (ctx.truce) { api.contact = false; quietT = 0; return; }   // (a boss is hailing you: the fleet stays on your wing until the talking is over)
    const foes = ctx.ships.filter((s) => s.team !== ctx.player.team && !s.dead && !s.out && !s.held);
    if (api.contact) {
      quietT = foes.length ? 0 : quietT + dt;
      if (quietT > W.reformAfter) { api.contact = false; quietT = 0; assign(); }   // (nobody left to fight: back on your wing until the next ones are here)
      return;
    }
    const guarded = ctx.fighters.all.filter((f) => mine(f) && !f.dead && !f.out && ward(f));
    for (const f of ctx.fighters.all) if (mine(f) && !f.dead && f.hitAge < 0.3 && f.lastHitBy && f.lastHitBy.team !== f.team) { touch(); return; }
    for (const s of foes) {
      if (s.position.distanceTo(ctx.ship.position) < W.contact) { touch(); return; }
      for (const f of places.keys()) if (!f.dead && s.position.distanceTo(f.position) < W.contactWing) { touch(); return; }
      for (const g of guarded) if (s.position.distanceTo(g.position) < W.contactWard) { touch(); return; }
    }
  }
  ctx.formation = api;
  return api;
}
