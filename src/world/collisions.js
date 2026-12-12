// ---------------------------------------------------------------------------
// collisions.js - asteroids are solid. Simple sphere against sphere.
//
// When a ship touches a rock:
//   - it is pushed back out so it never sinks in or sticks
//   - if it was moving INTO the rock hard enough, it takes damage (shields first,
//     then hull) scaled by the impact speed
//   - it loses speed, gets a rebound push away from the rock, and its nose is
//     knocked away (smoothly, over about a third of a second, so VR stays comfy)
// The player and the Talon follow the same rules (CONFIG.asteroids).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const A = CONFIG.asteroids;
const DEG = Math.PI / 180;

export function createCollisions(ctx) {
  const c = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3(), f = new THREE.Vector3(),
    r = new THREE.Vector3(), axis = new THREE.Vector3(), qd = new THREE.Quaternion();
  let playerGrace = 0, enemyGrace = 0;
  let turn = { axis: new THREE.Vector3(0, 1, 0), left: 0 }; // player's pending nose knock (radians)

  // Finds the rock the ship is touching (the deepest overlap), or null. Fills c (centre) and n (outward normal).
  function touching(pos, shipRadius) {
    let best = -1, bestDepth = 0;
    const list = ctx.asteroids.list;
    for (let i = 0; i < list.length; i++) {
      ctx.asteroids.near(i, pos, c);
      const reach = list[i].radius + shipRadius;
      const d2 = c.distanceToSquared(pos);
      if (d2 < reach * reach) {
        const depth = reach - Math.sqrt(d2);
        if (depth > bestDepth) { bestDepth = depth; best = i; }
      }
    }
    if (best < 0) return null;
    ctx.asteroids.near(best, pos, c);
    n.copy(pos).sub(c);
    if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
    n.normalize();
    return { depth: bestDepth, radius: list[best].radius };
  }

  // Axis to swing the nose from f toward r. Dead head-on, f and r are opposite, so any
  // sideways axis works: use the ship's own "up".
  function knockAxis(q) {
    axis.crossVectors(f, r);
    if (axis.lengthSq() < 1e-6) axis.set(0, 1, 0).applyQuaternion(q);
    axis.normalize();
  }

  const damageFor = (impact) => impact < A.minImpactSpeed ? 0 : (impact / 100) * A.damagePer100;

  function updatePlayer(dt) {
    const player = ctx.player;
    playerGrace -= dt;
    // Finish any nose knock from an earlier hit.
    if (turn.left > 1e-4) {
      const step = turn.left * Math.min(1, dt * 8);
      qd.setFromAxisAngle(turn.axis, step);
      ctx.ship.quaternion.premultiply(qd).normalize();
      turn.left -= step;
    }
    if (player.dead) return;
    const ship = ctx.ship, fl = ctx.flight.state;
    const hit = touching(ship.position, A.shipRadius);
    if (!hit) return;

    // Always get out of the rock.
    ship.position.copy(c).addScaledVector(n, hit.radius + A.shipRadius + 0.2);

    // How fast were we going into it? (flight direction + any rebound push)
    v.copy(fl.forward).multiplyScalar(fl.speed).add(fl.impulse);
    const into = -v.dot(n);
    if (into <= 1) return; // already moving away: nothing more to do

    // Rebound: lose speed, get pushed away, nose knocked away from the rock.
    fl.speed *= 1 - A.speedLoss;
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
      const dmg = damageFor(into);
      if (dmg > 0) player.hit(dmg, ship.position, { asteroid: true, impact: into, shake: Math.min(1, 0.4 + into / 250) });
    }
  }

  function updateEnemy(dt) {
    const e = ctx.enemy;
    if (!e || e.dead) return;
    enemyGrace -= dt;
    const hit = touching(e.position, e.radius * 0.8);
    if (!hit) return;
    e.position.copy(c).addScaledVector(n, hit.radius + e.radius * 0.8 + 0.2);
    f.set(0, 0, -1).applyQuaternion(e.quaternion);
    const into = -f.dot(n) * e.speed;
    if (into <= 1) return;
    e.speed *= 1 - A.speedLoss;
    // Knock the nose away from the rock (a quick shove; the AI steers on from there).
    r.copy(f).addScaledVector(n, 2 * -f.dot(n)).normalize();
    knockAxis(e.quaternion);
    const ang = Math.min(f.angleTo(r), A.bounceTurnDeg * DEG);
    if (ang > 1e-3) { qd.setFromAxisAngle(axis, ang); e.quaternion.premultiply(qd).normalize(); }
    ctx.explosions.spawn(e.position, 0.3);
    if (enemyGrace <= 0) {
      enemyGrace = A.grace;
      const dmg = damageFor(into);
      if (dmg > 0) e.hit(dmg);
    }
  }

  return {
    update(dt) {
      if (!ctx.asteroids) return;
      updatePlayer(dt);
      updateEnemy(dt);
    },
  };
}
