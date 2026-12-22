// ---------------------------------------------------------------------------
// shipAvoid.js - AI pilots look ahead for other ships (CONFIG.shipCollisions.avoid) so they do not ram them.
// For every other live ship (any team, the pilot's own target too) it works out when the two will pass closest,
// assuming both keep their current velocity. If that pass is closer than both ships' sizes plus a margin and
// comes within `seconds`, the wanted heading is bent away from it, harder the closer and sooner it is.
// Ships are solid to each other now (world/shipCollisions), so ramming hurts both: this keeps the AI from doing it.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { shipShape } from '../world/shipShapes.js';

const p = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Vector3(), away = new THREE.Vector3(), push = new THREE.Vector3();

// me: the AI ship (position, velocity, quaternion, cls); desired: its wanted heading (unit, changed in place).
// Returns the worst urgency (0..1).
export function avoidShips(me, desired, ctx) {
  const K = CONFIG.shipCollisions && CONFIG.shipCollisions.avoid;
  if (!K || !K.enabled || !CONFIG.shipCollisions.enabled || !ctx.ships) return 0;
  const myR = shipShape(me.cls, me.faction).bound;
  const T = K.seconds * (myR > 40 ? 3 : myR > 20 ? 2 : 1);   // a corvette turns slowly: it has to start its swerve twice as early (a destroyer three times)
  let worst = 0;
  push.set(0, 0, 0);
  for (const s of ctx.ships) {
    if (!s || s === me || s.dead || s.position === me.position) continue;
    const R = myR + shipShape(s === ctx.player ? (ctx.shipClass || 'talon') : s.cls, s.faction).bound + K.margin;
    p.copy(s.position).sub(me.position);
    const dist = p.length();
    if (dist > R + 600) continue;   // far away (nobody closes 600 m in the look-ahead time... nearly)
    v.copy(s.velocity).sub(me.velocity);
    const vv = v.lengthSq();
    let t = vv > 1 ? Math.max(0, -p.dot(v) / vv) : 0;
    if (t > T) continue;
    c.copy(p).addScaledVector(v, t);   // where it will be (relative to me) at the closest pass
    const d = c.length();
    if (d >= R) continue;
    const u = (1 - d / R) * (1 - t / T);
    if (u <= worst * 0.25) continue;
    // swerve away from the closest-pass point; dead head-on, sideways (away from its side of my nose)
    if (d > 1) away.copy(c).multiplyScalar(-1 / d);
    else { away.set(1, 0, 0).applyQuaternion(me.quaternion); if (away.dot(p) > 0) away.negate(); }
    push.addScaledVector(away, u);
    worst = Math.max(worst, u);
  }
  me.shipAvoid = worst;
  if (worst <= 0) return 0;
  push.normalize();
  const k = Math.min(1, worst * K.gain);
  desired.multiplyScalar(1 - k).addScaledVector(push, k);
  if (desired.lengthSq() < 1e-6) desired.copy(push);
  desired.normalize();
  return worst;
}
