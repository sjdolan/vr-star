// ---------------------------------------------------------------------------
// collisions.js - rocks, debris and wrecks are solid (ctx.solids): sphere ship against them.
//
// When a ship touches something solid:
//   - it is pushed back out so it never sinks in or sticks
//   - if it was moving INTO the rock hard enough, it takes damage (shields first,
//     then hull) scaled by the impact speed
//   - it loses speed, gets a rebound push away from the rock, and its nose is
//     knocked away (smoothly, over about a second (CONFIG.asteroids.bounceTurnRate), so VR stays comfy)
// The player and the Talon follow the same rules (CONFIG.asteroids).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const A = CONFIG.asteroids;
const DEG = Math.PI / 180;

export function createCollisions(ctx) {
  const c = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3(), f = new THREE.Vector3(),
    r = new THREE.Vector3(), axis = new THREE.Vector3(), qd = new THREE.Quaternion();
  let playerGrace = 0;
  let turn = { axis: new THREE.Vector3(0, 1, 0), left: 0 }; // player's pending nose knock (radians)

  // Is the sphere at `pos` touching anything solid (rock, debris or wreck)? If so fills n (outward
  // normal) and returns { depth, scale } (how far in, and the damage multiplier of that kind of solid).
  const out = { depth: 0, normal: new THREE.Vector3(), damageScale: 1 };
  function touching(pos, shipRadius) {
    if (!ctx.solids.contact(pos, shipRadius, out)) return null;
    n.copy(out.normal);
    return { depth: out.depth, scale: out.damageScale, kind: out.kind };
  }

  // Axis to swing the nose from f toward r. Dead head-on, f and r are opposite, so any
  // sideways axis works: use the ship's own "up".
  function knockAxis(q) {
    axis.crossVectors(f, r);
    if (axis.lengthSq() < 1e-6) axis.set(0, 1, 0).applyQuaternion(q);
    axis.normalize();
  }

  const damageFor = (impact, scale = 1) => impact < A.minImpactSpeed ? 0 : (impact / 100) * A.damagePer100 * scale;

  function updatePlayer(dt) {
    const player = ctx.player;
    playerGrace -= dt;
    // Finish any nose knock from an earlier hit.
    if (turn.left > 1e-4) {
      const step = turn.left * Math.min(1, dt * A.bounceTurnRate);
      qd.setFromAxisAngle(turn.axis, step);
      ctx.ship.quaternion.premultiply(qd).normalize();
      turn.left -= step;
    }
    if (player.dead) return;
    const ship = ctx.ship, fl = ctx.flight.state;
    const hit = touching(ship.position, A.shipRadius);
    if (!hit) return;

    // Always get out of the rock.
    ship.position.addScaledVector(n, hit.depth + 0.2);

    // How fast were we going into it? (flight direction + any rebound push)
    v.copy(fl.velocity);
    const into = -v.dot(n);
    if (into <= 1) return; // already moving away: nothing more to do

    // Rebound: lose speed, get pushed away, nose knocked away from the rock.
    fl.speed *= 1 - A.speedLoss;
    fl.vel.multiplyScalar(1 - A.speedLoss); // (matters in drift mode, where vel is the real velocity)
    fl.impulse.addScaledVector(n, into * A.bounceSpeed);
    r.copy(v).addScaledVector(n, 2 * into).normalize();      // mirror direction of travel
    f.copy(fl.forward);
    knockAxis(ship.quaternion);
    const ang = Math.min(f.angleTo(r), A.bounceTurnDeg * DEG);
    if (ang > 1e-3) { turn.axis.copy(axis); turn.left = ang; }

    ctx.explosions.spawn(ship.position.clone().addScaledVector(n, -A.shipRadius), 0.25 + Math.min(0.5, into / 400));
    ctx.entities.emit('asteroidBump', { impact: into });
    if (playerGrace <= 0) {
      playerGrace = A.grace;
      const dmg = damageFor(into, hit.scale);
      if (dmg > 0) player.hit(dmg, ship.position, { asteroid: true, impact: into, shake: Math.min(1, 0.4 + into / 250) });
    }
  }

  function updateEnemy(e, dt) {
    if (!e || e.dead) return;
    e.grace -= dt;
    const hit = touching(e.position, e.radius * 0.8);
    if (!hit) return;
    e.position.addScaledVector(n, hit.depth + 0.2);
    f.set(0, 0, -1).applyQuaternion(e.quaternion);
    const into = e.vel ? -e.velocity.dot(n) : -f.dot(n) * e.speed;
    if (into <= 1) return;
    e.speed *= 1 - A.speedLoss;
    if (e.vel) { e.vel.multiplyScalar(1 - A.speedLoss); e.nudge.multiplyScalar(0.3); }
    // Knock the nose away from the rock (a quick shove; the AI steers on from there).
    r.copy(f).addScaledVector(n, 2 * -f.dot(n)).normalize();
    knockAxis(e.quaternion);
    const ang = Math.min(f.angleTo(r), A.bounceTurnDeg * DEG);
    if (ang > 1e-3) { qd.setFromAxisAngle(axis, ang); e.quaternion.premultiply(qd).normalize(); }
    ctx.explosions.spawn(e.position, 0.3);
    if (e.grace <= 0) {
      e.grace = A.grace;
      const dmg = damageFor(into, hit.scale);
      if (e.stats) { e.stats.crashes++; e.stats.crashDamage = (e.stats.crashDamage || 0) + dmg; const k = 'crash_' + e.state; e.stats[k] = (e.stats[k] || 0) + 1; if (e.realigning) e.stats.crash_realigning = (e.stats.crash_realigning || 0) + 1; if (e.drift) e.stats.crash_drifting = (e.stats.crash_drifting || 0) + 1; if (e.nudge && e.nudge.length() > 15) e.stats.crash_nudged = (e.stats.crash_nudged || 0) + 1;
      { const k3 = (e.avoidUrgency || 0) < 0.05 ? 'crash_unseen' : 'crash_seen'; e.stats[k3] = (e.stats[k3] || 0) + 1; e.stats.crashSpeed = (e.stats.crashSpeed || 0) + into; }
      const k2 = 'hit_' + hit.kind; e.stats[k2] = (e.stats[k2] || 0) + 1; }
      if (dmg > 0) e.hit(dmg);
    }
  }

  return {
    update(dt) {
      if (!ctx.solids) return;
      updatePlayer(dt);
      for (const e of ctx.fighters.all) updateEnemy(e, dt); // every AI ship crashes like you do
    },
  };
}
