// ---------------------------------------------------------------------------
// spawns.js - where ships appear: at the start of a match, and when they come back on a new life.
//
//   START: every team gathers in one group (side by side, facing the middle of the arena), and the
//   groups are spread evenly round the arena centre (the station, or the map's arenaCentre), so teams
//   begin well apart. Your team's group sits roughly where you launched from. In free-for-all every
//   pilot is a team of one, so they end up spread evenly round the circle.
//
//   RESPAWN (you and the AI): many candidate spots are tried round the fight; each must be clear of rocks,
//   wrecks, the station and the planet's atmosphere. The winner is the one furthest from the nearest
//   living enemy (ships aiming straight at a spot count against it), so nobody comes back mid-fight.
//
//   ctx.spawns = { plan(), startFor(ship, pos, quat), respawnFor(ship, pos, quat), toStar(pos, out) }
//   All numbers live in CONFIG.spawns.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { nearStation } from './world/keepout.js';
import { arenaNear } from './enemies/cover.js';

const rand = (a, b) => a + Math.random() * (b - a);

export function createSpawns(ctx) {
  const S = CONFIG.spawns;
  const centre = new THREE.Vector3(), up = new THREE.Vector3(), ax1 = new THREE.Vector3(), ax2 = new THREE.Vector3();
  const v = new THREE.Vector3(), d = new THREE.Vector3(), m4 = new THREE.Matrix4(), ZERO = new THREE.Vector3(), q = new THREE.Quaternion();
  let slots = new Map();   // ship -> { pos, look } chosen by plan()

  const living = (ship) => (ctx.ships || []).filter((s) => s !== ship && !s.dead && !(s.spectator));
  function upAt(p, out) { return ctx.planet ? ctx.planet.up(p, out) : out.set(0, 1, 0); }
  function safeAlt() { return ctx.planet ? ctx.planet.entryAlt + CONFIG.planet.aiMargin + S.altMargin : -Infinity; }
  function clear(p, margin) {
    if (ctx.solids && ctx.solids.blocked(p, margin)) return false;
    if (nearStation(p, margin)) return false;
    if (ctx.planet && ctx.planet.altitude(p) < safeAlt()) return false;
    return true;
  }
  // Lift a point straight up (away from the planet) until it is above the safe height.
  function lift(p) {
    if (!ctx.planet) return;
    const a = ctx.planet.altitude(p), need = safeAlt();
    if (a < need) p.addScaledVector(upAt(p, d), need - a);
  }
  // Point `quat` from `pos` towards `target`, keeping "up" away from the planet.
  function face(quat, pos, target) {
    upAt(pos, up);
    m4.lookAt(pos, target, up);
    quat.setFromRotationMatrix(m4);
  }
  function tangentAxes(p) {
    upAt(p, up);
    ax1.set(1, 0, 0); if (Math.abs(ax1.dot(up)) > 0.9) ax1.set(0, 0, 1);
    ax1.addScaledVector(up, -ax1.dot(up)).normalize();
    ax2.crossVectors(up, ax1).normalize();
  }

  // The level direction from p to the star (or black hole) in the middle of the map's disk; false = this map has none
  function toStar(p, out) {
    if (!ctx.planet || !ctx.planet.disk) return false;
    out.copy(ctx.planet.center).sub(p).setY(0).normalize(); return true;
  }

  // Is there a rock or a wreck in your way as you look at it from p?
  function starHidden(p) {
    if (!CONFIG.world.faceStar || !ctx.planet || !ctx.planet.disk || !ctx.solids) return false;
    return ctx.solids.segmentHit(p, v.copy(ctx.planet.center).sub(p).setLength(S.starView).add(p)) >= 0;
  }

  // --- Start of a match: one group per team, groups spread round the arena centre ---
  function plan() {
    slots = new Map();
    const ships = (ctx.ships || []).filter((s) => s === ctx.player || s.active);
    if (!ships.length) return;
    const home = ctx.ship.position;   // where you launched from
    if (!arenaNear(ctx, home, centre)) centre.set(...CONFIG.world.arenaCentre);
    const teams = [];
    for (const s of ships) if (!teams.includes(s.team)) teams.push(s.team);
    // your team first, so its group sits on the side you launched from
    teams.sort((a, b) => (b === ctx.player.team) - (a === ctx.player.team));
    const n = teams.length;
    const R = n <= 1 ? S.teamRadius : Math.max(S.teamRadius, S.minTeamGap / (2 * Math.sin(Math.PI / n)));
    tangentAxes(centre);
    d.copy(home).sub(centre); d.addScaledVector(up, -d.dot(up));
    let a0 = d.lengthSq() > 1 ? Math.atan2(d.dot(ax2), d.dot(ax1)) : rand(0, Math.PI * 2);
    // (a pulsar or the black hole: you start on the far side of the arena from it, so you look straight at it, and the other side is between you and it)
    if (CONFIG.world.faceStar && toStar(centre, d)) a0 = Math.atan2(-d.dot(ax2), -d.dot(ax1));
    teams.forEach((team, k) => {
      const members = ships.filter((s) => s.team === team);
      if (members.includes(ctx.player)) { members.splice(members.indexOf(ctx.player), 1); members.unshift(ctx.player); }
      const a = a0 + (Math.PI * 2 * k) / n;
      const height = n > 4 ? (k % 2 ? 1 : -1) * S.ffaHeight : 0;          // lots of groups: alternate them up and down a little
      const anchor = new THREE.Vector3().copy(centre)
        .addScaledVector(ax1, Math.cos(a) * R).addScaledVector(ax2, Math.sin(a) * R).addScaledVector(up, height);
      const deck = n === 2 && ctx.carriers ? ctx.carriers.list[team === 'team2' ? 1 : 0] : null;   // (a carrier battle: each team starts above its own carrier)
      if (deck) anchor.copy(deck.center).addScaledVector(up, CONFIG.world.carriers.startAbove);
      lift(anchor);
      // side by side, facing the arena centre: slot 0 in the middle, then right, left, right...
      const inward = new THREE.Vector3().copy(centre).sub(anchor).normalize();
      const side = new THREE.Vector3().crossVectors(inward, upAt(anchor, new THREE.Vector3())).normalize();
      const upA = new THREE.Vector3().crossVectors(side, inward).normalize();
      members.forEach((s, i) => {
        const cls = s === ctx.player ? ctx.shipClass : s.cls;
        const big = cls === 'corvette' || !!(CONFIG.classes.list[cls] || {}).capital;
        const lane = i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? 1 : -1);
        const pos = new THREE.Vector3().copy(anchor).addScaledVector(side, lane * S.formationGap * (big ? 1.6 : 1) * (members.length > 4 ? 1.15 : 1))
          .addScaledVector(inward, -Math.abs(lane) * S.formationStagger);
        const wing = !!ctx.formation && s !== ctx.player && slots.has(ctx.player);   // (campaign: your fleet starts in its place on your wing)
        if (wing) { m4.lookAt(ZERO, inward, upA); ctx.formation.placeAt(s, slots.get(ctx.player).pos, q.setFromRotationMatrix(m4), pos); }
        const apart = wing && ctx.formation.has(s) ? 15 : 70;
        // nudge it until it is clear of rocks and wrecks (small moves only, so the group stays together)
        const base = pos.clone();
        for (let t = 0; t < 30 && !(clear(pos, big ? 120 : 50) && !(s === ctx.player && starHidden(pos)) && ![...slots.values()].some((o) => o.pos.distanceToSquared(pos) < apart * apart)); t++) {
          const r = 30 + t * 12;
          pos.copy(base).addScaledVector(side, rand(-r, r)).addScaledVector(upA, rand(-r, r)).addScaledVector(inward, rand(-r, r) * 0.5);
        }
        lift(pos);
        slots.set(s, { pos, look: pos.clone().add(inward.clone().multiplyScalar(1000)) });
      });
    });
  }
  function startFor(ship, pos, quat) {
    if (ctx.duel && ctx.duel.guest && (ship === ctx.player || ship === ctx.fighters.all[0])) ship = ship === ctx.player ? ctx.fighters.all[0] : ctx.player;   // (two players: both machines make the same plan, so the one who joined takes the other's place)
    const sl = slots.get(ship);
    if (!sl) return false;
    pos.copy(sl.pos);
    face(quat, pos, sl.look);
    return true;
  }

  // --- Coming back on a new life: the clear spot furthest from every living enemy ---
  const best = new THREE.Vector3(), mid = new THREE.Vector3(), nose = new THREE.Vector3();
  function respawnFor(ship, pos, quat) {
    if (ship === ctx.player && ctx.battle && ctx.battle.active && ctx.battle.launch(pos, quat)) return true;   // (a carrier battle: out of a launch bay)
    const others = living(ship);
    const foes = others.filter((s) => s.team !== ship.team);
    // around the fight: the middle of the living ships (or the arena centre when nobody is about)
    if (others.length) { mid.set(0, 0, 0); for (const s of others) mid.add(s.position); mid.divideScalar(others.length); }
    else if (!arenaNear(ctx, ship.position, mid)) mid.copy(ship.position);
    if (!arenaNear(ctx, mid, centre)) centre.copy(mid);
    let bestScore = -Infinity;
    for (let i = 0; i < S.respawnTries; i++) {
      // half the tries round the fight, half round the arena centre (so the station area stays in play)
      const c = i % 2 ? mid : centre;
      tangentAxes(c);
      const ang = rand(0, Math.PI * 2), r = rand(S.respawnMin, S.respawnMax);
      v.copy(c).addScaledVector(ax1, Math.cos(ang) * r).addScaledVector(ax2, Math.sin(ang) * r).addScaledVector(up, rand(-1, 1) * S.respawnHeight);
      lift(v);
      if (!clear(v, 60)) continue;
      let near = S.scoreCap, nearAny = S.scoreCap, threat = 0;
      for (const s of others) {
        const dd = s.position.distanceTo(v);
        nearAny = Math.min(nearAny, dd);
        if (s.team === ship.team) continue;
        near = Math.min(near, dd);
        // a ship already pointing at the spot would get a free shot
        if (s.quaternion && dd < 1600) {
          nose.set(0, 0, -1).applyQuaternion(s.quaternion);
          d.copy(v).sub(s.position).divideScalar(dd || 1);
          if (nose.dot(d) > 0.94) threat += S.lineOfFirePenalty;
        }
      }
      const score = near + 0.25 * nearAny - threat - 0.05 * v.distanceTo(c);
      if (score > bestScore) { bestScore = score; best.copy(v); }
    }
    if (bestScore === -Infinity) {   // nothing clear (very unlikely): straight up above the fight
      best.copy(mid).addScaledVector(upAt(mid, up), S.respawnMin); lift(best);
    }
    pos.copy(best);
    // face the nearest enemy (or the arena centre)
    let target = null, td = Infinity;
    for (const s of foes) { const dd = s.position.distanceToSquared(best); if (dd < td) { td = dd; target = s.position; } }
    face(quat, pos, target || centre);
    return true;
  }

  const api = { plan, startFor, respawnFor, toStar };
  ctx.spawns = api;
  return api;
}
