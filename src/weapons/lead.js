// ---------------------------------------------------------------------------
// lead.js - "where do I have to point to hit a moving target?"
//
// A bolt leaves a ship at boltSpeed RELATIVE to that ship (so it also carries the
// ship's own velocity). To hit a target at relative position D moving at relative
// velocity V we need a time t with |D + V*t| = boltSpeed*t. The direction to fire
// is then D + V*t (a vector from the gun). Used by the player's lead pip + gimbal
// and by the Talon's aiming.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const rel = new THREE.Vector3(), relV = new THREE.Vector3();

function interceptTime(D, V, bs) {
  const a = V.dot(V) - bs * bs, b = 2 * D.dot(V), c = D.dot(D);
  if (Math.abs(a) < 1e-6) return b < 0 ? -c / b : -1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc), t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a);
  const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
  return lo > 0 ? lo : hi > 0 ? hi : -1;
}

// Fills `out` with the aiming vector (from the gun, world space, not normalised) and
// returns the flight time, or -1 if a bolt cannot get there within boltLife.
// `scale` < 1 gives a lazier lead (the Talon uses it to be imperfect).
export function solveLead(out, gunPos, shipVel, targetPos, targetVel, boltSpeed, boltLife, scale = 1) {
  rel.copy(targetPos).sub(gunPos);
  relV.copy(targetVel).sub(shipVel);
  const t = interceptTime(rel, relV, boltSpeed);
  if (t <= 0 || t > boltLife) return -1;
  out.copy(rel).addScaledVector(relV, t * scale);
  return t;
}
