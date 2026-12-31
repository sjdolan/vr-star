// ---------------------------------------------------------------------------
// turrets.js - the ball turrets of the big ships (corvette: dorsal + ventral; destroyers Lance and Bastion: 4 and 6,
// with their own mount frames and blind spots), for any of them: yours or an AI one.
//
// Each turret has an aim (azimuth az, elevation el: see CONFIG.turrets) inside a limited arc with real blind spots.
// A turret is crewed by the AI (it picks the nearest enemy it can reach, leads it, swings round and fires) or by the
// player (seats.js writes its aim from your stick or controller, and lasers.js fires it).
// createTurretSystem({ parts, host, ctx, fire, shotScale }):
//   parts      the model's turret list (corvetteModel.js)
//   host       the ship the turrets sit on: { position, quaternion, velocity, team, dead }
//   fire(origin, dir, inheritVelocity, damage, scale)   how this ship's bolts are launched
//   fireHeavy(origin, dir, inheritVelocity, damage)     (destroyers) how its heavy triple's flak shells are launched
//   waitReady  true = a turret that cannot reach anyone waits pointing as near to the closest enemy as its arc allows (else it goes to rest)
// host.volley = { phase: 'free' | 'count' | 'fire' | 'reload', n, target, mult, heavy } or null: a boss that fires all its guns at once (run/bossTricks.js).
// Destroyer turrets also FOCUS FIRE (the ship's own target first) and, in Rhythm mode, play a rolling broadside.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { solveLead } from './lead.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Turret frames: every turret has U (out of the hull), F (its az 0) and R (az +90), in ship space. The corvette's
// turrets only say up = +1 / -1; the destroyers' parts carry their own frame (destroyerModels.js).
export function frameOf(t) {
  if (!t.U) { t.U = new THREE.Vector3(0, t.up, 0); t.R = new THREE.Vector3(1, 0, 0); t.F = new THREE.Vector3(0, 0, -1); t.yawSign = -t.up; }
  return t;
}
export const azOf = (t, d) => Math.atan2(d.dot(t.R), d.dot(t.F));
export const elOf = (t, d) => Math.asin(clamp(d.dot(t.U), -1, 1));
const cone = new THREE.Vector3();
// Is direction d (at elevation el) in one of the sectors [az from, az to, el from, el to] (degrees) that the ship's own hull blocks?
function inSectors(t, d, el, sectors) {
  if (!sectors) return false;
  const az = azOf(t, d) / DEG;
  return sectors.some(([a0, a1, e0, e1]) => (a0 <= a1 ? az >= a0 && az <= a1 : az >= a0 || az <= a1) && el >= e0 && el <= e1);   // a0 > a1: the sector wraps through 180
}
// Is a ship-space direction d (unit) inside this turret's arc?
export function turretAllows(t, d) {
  frameOf(t);
  if (t.rules) {   // a destroyer turret: its own limits (destroyerModels.js)
    const r = t.rules, el = elOf(t, d) / DEG;
    if (el < r.elMin || el > r.elMax) return false;
    for (const [x, y, z, deg] of r.cones || []) if (d.dot(cone.set(x, y, z)) > Math.cos(deg * DEG)) return false;
    return !inSectors(t, d, el, r.sectors);
  }
  const T = CONFIG.turrets;
  const el = Math.asin(clamp(d.y * t.up, -1, 1)) / DEG;
  if (el < T.elMin || el > T.elMax) return false;
  if (d.z > Math.cos(T.aftDeg * DEG)) return false;                                   // dead astern
  if (t.up < 0 && -d.z > Math.cos(T.bowDeg * DEG)) return false;                      // ventral: the bow is in the way
  if (t.up > 0 && -d.z > 0 && Math.abs(Math.atan2(d.x, -d.z)) < T.towerAzDeg * DEG && el < T.towerElDeg) return false; // dorsal: the bridge tower
  return !inSectors(t, d, el, t.blocked);   // (a faction's own hull)
}
export const dirOf = (t, az, el, out) => {
  frameOf(t);
  const c = Math.cos(el);
  return out.copy(t.R).multiplyScalar(Math.sin(az) * c).addScaledVector(t.U, Math.sin(el)).addScaledVector(t.F, Math.cos(az) * c);
};

export function createTurretSystem({ parts, host, ctx, fire, shotScale, fireHeavy, waitReady = false }) {
  const T = CONFIG.turrets;
  const turrets = parts.map((p) => frameOf({
    id: p.id, label: p.label || p.id.toUpperCase(), up: p.up, U: p.U, R: p.R, F: p.F, yawSign: p.yawSign, rules: p.rules, blocked: p.blocked, flank: p.flank || 0,
    scale: p.scale || 1, heavy: !!p.heavy, slot: -1, dmg: p.dmg ?? 1,
    base: p.base, yawGroup: p.yawGroup, pitchGroup: p.pitchGroup, muzzles: p.muzzles,
    az: 0, el: 25 * DEG, crew: 'ai', target: null, retarget: Math.random() * 0.4, cooldown: 0, side: 1, aim: new THREE.Vector3(), __rhBeat: -1, firing: false,
  }));
  const byId = {};
  for (const t of turrets) { byId[t.id] = t; pose(t); }
  const v = new THREE.Vector3(), w = new THREE.Vector3(), lead = new THREE.Vector3(), o = new THREE.Vector3(), q = new THREE.Quaternion(), hv = new THREE.Vector3(), tp = new THREE.Vector3();

  // Rhythm mode "rolling broadside" (destroyers): the turrets take turns over each bar's 8 half beats, the heavy
  // triple on the bar line (half beat 0), the rest one after another on half beats 1-7.
  const rolling = turrets.some((t) => t.rules);
  if (rolling) {
    const normal = turrets.filter((t) => !t.heavy);
    normal.forEach((t, i) => { t.slots = []; for (let k = 1 + i; k < 8; k += normal.length) t.slots.push(k); });
    for (const t of turrets) if (t.heavy) t.slots = [0];
  }
  function pose(t) {
    t.yawGroup.rotation.y = t.az * t.yawSign;
    t.pitchGroup.rotation.x = t.el;
    dirOf(t, t.az, t.el, t.aim);
  }
  // Pivot (the barrels' centre of swing) in ship space.
  const pivotLocal = (t, out) => out.copy(t.base).addScaledVector(t.U, T.pivotHeight * t.scale);
  // World position of the pivot, and of one muzzle (index 0 / 1), for the current aim.
  function pivotWorld(t, out) { return pivotLocal(t, out).applyQuaternion(host.quaternion).add(host.position); }
  function muzzleWorld(t, i, out) {
    const side = i === 0 ? -1 : 1;
    if (t.seated) return out.set(side * T.sideGuns.x, -T.sideGuns.drop, -T.sideGuns.muzzle).applyQuaternion(t.guns.quaternion).add(t.guns.position).applyQuaternion(host.quaternion).add(host.position);   // (you sit in it: seats.js)
    pivotLocal(t, out);
    w.copy(t.aim).cross(t.U).normalize();   // sideways across the barrels
    out.addScaledVector(t.aim, T.muzzleLength * t.scale).addScaledVector(w, side * 0.85 * t.scale);
    return out.applyQuaternion(host.quaternion).add(host.position);
  }
  // The mixing deck's ACCURACY fader below normal: an enemy gunner's shot goes off by up to this much, any way round.
  function stray(d) {
    const deg = ctx.mix.spread(host); if (!deg) return d;
    const a = Math.random() * Math.PI * 2, r = Math.tan(deg * DEG) * Math.sqrt(Math.random());
    side.set(d.y, d.z, d.x).cross(d).normalize(); over.crossVectors(d, side);
    return d.addScaledVector(side, Math.cos(a) * r).addScaledVector(over, Math.sin(a) * r).normalize();
  }
  const side = new THREE.Vector3(), over = new THREE.Vector3();
  const aimWorld = (t, out) => out.copy(t.aim).applyQuaternion(host.quaternion);

  // Swing the turret toward a ship-space direction at a limited rate. Returns the angle still to go (radians).
  function slew(t, d, dt, rate) {
    const taz = azOf(t, d), tel = elOf(t, d);
    let da = taz - t.az; da = Math.atan2(Math.sin(da), Math.cos(da));
    const de = tel - t.el, mx = rate * DEG * dt;
    t.az += clamp(da, -mx, mx); t.el += clamp(de, -mx, mx);
    t.az = Math.atan2(Math.sin(t.az), Math.cos(t.az));
    pose(t);
    return Math.hypot(da * Math.cos(t.el), de);
  }

  // Can this turret reach (and see) ship s? (o = the pivot, world)
  function reach(t, s) {
    if (!s || s === host || s.dead || s.team === host.team) return false;
    if (s.position.distanceToSquared(o) >= T.range * T.range) return false;
    v.copy(s.position).sub(o).normalize().applyQuaternion(q.copy(host.quaternion).invert());
    if (!turretAllows(t, v)) return false;
    return !(ctx.solids && ctx.solids.segmentHit(o, s.position, null) >= 0);
  }
  function pickTarget(t) {
    if (ctx.truce) return null;   // (a boss is hailing you: run/bossHail.js)
    pivotWorld(t, o);
    // FOCUS FIRE (destroyers): every turret that can reach the ship's own target takes it first (yours: the target you
    // have locked from the bridge; an AI destroyer's: the ship its captain is chasing)
    if (t.rules) {
      const focus = host === ctx.player ? ctx.targeting && ctx.targeting.selected : host.target;
      if (reach(t, focus)) return focus;
    }
    let best = null, bestD = T.range * T.range;
    for (const s of ctx.ships) {
      if (s === host || s.dead || s.team === host.team) continue;
      const d2 = s.position.distanceToSquared(o);
      if (d2 >= bestD) continue;
      // reachable? (the direction to it, in ship space, is inside the arc) and not hidden behind a rock
      v.copy(s.position).sub(o).normalize().applyQuaternion(q.copy(host.quaternion).invert());
      if (!turretAllows(t, v)) continue;
      if (ctx.solids && ctx.solids.segmentHit(o, s.position, null) >= 0) continue;
      best = s; bestD = d2;
    }
    if (host === ctx.player) for (const s of ctx.groundTargets) {   // (your own gunners also work on what is no ship: a reactor run's turrets and its reactor)
      const d2 = s.position.distanceToSquared(o);
      if (d2 < bestD && reach(t, s)) { best = s; bestD = d2; }
    }
    return best;
  }

  // Where a turret should wait when nobody is in its arc: round toward the closest enemy in range, with the barrels lifted just clear of the
  // blind spot, so it can fire the moment the enemy slips out of it. False = nobody is near.
  function waitDir(t, out) {
    let near = null, best = T.range * T.range;
    for (const s of ctx.ships) {
      if (s === host || s.dead || s.unseen || s.team === host.team) continue;
      const d2 = s.position.distanceToSquared(host.position);
      if (d2 < best) { best = d2; near = s; }
    }
    if (!near) return false;
    pivotWorld(t, o);
    out.copy(near.position).sub(o).normalize().applyQuaternion(q.copy(host.quaternion).invert());
    const az = azOf(t, out);
    for (let el = Math.max(0, elOf(t, out)); el < 90 * DEG; el += 6 * DEG) if (turretAllows(t, dirOf(t, az, el, out))) return true;
    return false;
  }

  // How much of this ship's firepower could reach a target, 0..1 (a heavy triple counts double). d = the direction to it in ship space
  // (unit); only the arcs count, not range or rocks in the way.
  const gunWeight = (t) => (t.heavy ? 2 : 1), allGuns = turrets.reduce((n, t) => n + gunWeight(t), 0) || 1;
  function coverage(d) {
    let n = 0;
    for (const t of turrets) if (turretAllows(t, d)) n += gunWeight(t);
    return n / allGuns;
  }

  const api = {
    turrets, byId, coverage,
    pose, pivotWorld, muzzleWorld, aimWorld,
    setCrew(id, crew) { const t = byId[id]; if (t) { t.crew = crew; t.target = null; } },
    reset() { for (const t of turrets) { t.az = 0; t.el = (t.flank ? 60 : 25) * DEG; t.target = null; pose(t); } },   // (flank turrets start looking out and forward)
    update(dt) {
      if (host.dead) return;
      const rh = ctx.rhythm && ctx.rhythm.enabled, R = CONFIG.rhythm, vol = host.volley && host.volley.phase !== 'free' ? host.volley : null;
      for (const t of turrets) {
        t.cooldown -= dt; t.firing = false;
        if (t.crew !== 'ai') continue;
        t.retarget -= dt;
        if (!t.target || t.target.dead || t.retarget <= 0) { t.retarget = 0.35; pivotWorld(t, o); t.target = vol && reach(t, vol.target) ? vol.target : pickTarget(t); }
        const s = t.target;
        if (!s && waitReady && waitDir(t, v)) { slew(t, v, dt, T.turnRate); continue; }
        if (!s) { slew(t, v.copy(t.U).addScaledVector(t.F, 0.3).normalize(), dt, T.turnRate * 0.4); continue; }   // nothing to shoot: rest looking forward-up
        pivotWorld(t, o);
        hv.copy(host.velocity || v.set(0, 0, 0));
        const th = solveLead(lead, o, hv, s.position, s.velocity || tp.set(0, 0, 0), CONFIG.enemy.boltSpeed, CONFIG.enemy.boltLife, 0.9);
        if (th > 0) w.copy(lead); else w.copy(s.position).sub(o);
        w.normalize().applyQuaternion(q.copy(host.quaternion).invert());   // wanted direction, ship space
        if (!turretAllows(t, w)) { t.target = null; continue; }
        const left = slew(t, w, dt, T.turnRate);
        if (vol && (vol.phase !== 'fire' || t.volleyed === vol.n)) continue;   // (holding its fire for the volley, or reloading after it)
        if (left > T.aimConeDeg * DEG * (vol ? 3 : 1) || (t.cooldown > 0 && !vol)) continue;
        if (th <= 0 || s.position.distanceToSquared(o) > T.range * T.range) continue;
        if (!turretAllows(t, t.aim)) continue;
        if (ctx.solids && ctx.solids.segmentHit(o, s.position, null) >= 0) continue;
        if (vol) t.volleyed = vol.n;
        else if (rh && (t.slots ? !ctx.rhythm.slotReady(t, t.slots) : !ctx.rhythm.aiBeatReady(t))) continue;
        if (t.heavy && fireHeavy) {   // the heavy triple: a flak shell (Rhythm mode: on the bar line only)
          const D = CONFIG.destroyer.heavy;
          t.cooldown = rh ? 0.2 : D.cooldown;
          muzzleWorld(t, 0, v).lerp(muzzleWorld(t, 1, w), 0.5);
          stray(aimWorld(t, w));
          fireHeavy(v.clone(), w.clone(), hv, (rh ? D.rhythmDamage : D.damage) * (vol ? vol.heavy : 1));
          t.firing = true;
          ctx.entities.emit('turretFire', { distance: v.distanceTo(ctx.ship.position), mine: host === ctx.player });
          continue;
        }
        t.cooldown = rh ? 0.2 : 1 / T.fireRate;
        for (let k = vol ? 2 : 1; k > 0; k--) {   // (a volley: both barrels)
          t.side = -t.side;
          muzzleWorld(t, t.side < 0 ? 0 : 1, v);
          stray(aimWorld(t, w));
          fire(v.clone(), w.clone(), hv, (rh ? R.aiDamageMult : 1) * (t.rules ? CONFIG.destroyer.turretDamage : 1) * t.dmg * (vol ? vol.mult : 1), (rh && shotScale ? shotScale() : 1) * (vol ? vol.size : 1));
        }
        t.firing = true;
        ctx.entities.emit('turretFire', { distance: v.distanceTo(ctx.ship.position), mine: host === ctx.player });
      }
    },
  };
  return api;
}
