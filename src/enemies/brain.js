// ---------------------------------------------------------------------------
// brain.js - the neural-net pilot (step 2 of "evolve the AI").
//
// A small neural network makes the COMBAT decisions; the scripted pilot (fighter.js) still does everything else:
// obstacle avoidance, the planet, getting out of the station, smooth turning, and firing on the beat when lined up.
//
// Each frame the net sees the fight from the ship's own point of view (where the target is, which way it is going,
// whether its nose is on us, our shields, the beat...) and answers with:
//   - how much it wants each of five manoeuvres: LEAD (point at where the target will be), LAG (chase its tail),
//     BREAK (pull hard across the target's line of fire), EXTEND (run straight away), VERTICAL (pull up out of the plane),
//     plus a small free nudge of its own; the wanted heading is the blend of these
//   - a speed (slowest .. fastest), side / up thruster pushes, and whether to cut the engine (drift)
// The numbers inside the net (weights) are found by evolution (scripts/evolve-brain.mjs) and stored in src/enemies/brains/*.json.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export const BRAIN_INPUTS = 22, BRAIN_OUTPUTS = 11;

// A plain 2-layer network: inputs -> hidden (tanh) -> outputs (tanh).
export function createNet(w) {
  const { nIn, nHid, nOut } = w;
  const h = new Float32Array(nHid), o = new Float32Array(nOut);
  return {
    w,
    run(x) {
      for (let j = 0; j < nHid; j++) {
        let s = w.b1[j];
        for (let i = 0; i < nIn; i++) s += w.w1[j * nIn + i] * x[i];
        h[j] = Math.tanh(s);
      }
      for (let k = 0; k < nOut; k++) {
        let s = w.b2[k];
        for (let j = 0; j < nHid; j++) s += w.w2[k * nHid + j] * h[j];
        o[k] = Math.tanh(s);
      }
      return o;
    },
  };
}

// Flat list of numbers <-> network (what the evolution script mutates).
export function netSize(nIn = BRAIN_INPUTS, nHid = 16, nOut = BRAIN_OUTPUTS) { return nHid * nIn + nHid + nOut * nHid + nOut; }
export function unflatten(flat, nIn = BRAIN_INPUTS, nHid = 16, nOut = BRAIN_OUTPUTS) {
  let k = 0; const take = (n) => { const a = flat.slice(k, k + n); k += n; return a; };
  return { nIn, nHid, nOut, w1: take(nHid * nIn), b1: take(nHid), w2: take(nOut * nHid), b2: take(nOut) };
}

// Pilot glue: fills `desired` (world direction), and returns { speed01, thrustX, thrustY, drift } for fighter.js.
const qi = new THREE.Quaternion(), toT = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), lead = new THREE.Vector3();
const dLead = new THREE.Vector3(), dLag = new THREE.Vector3(), dBreak = new THREE.Vector3(), dExt = new THREE.Vector3(), dUp = new THREE.Vector3(), dFree = new THREE.Vector3();
const X = new Float32Array(BRAIN_INPUTS);
// What the net sees (fills and returns X). Also used to record a scripted pilot's decisions for behaviour cloning.
export function brainInputs(s) {
  // s = { pos, quat, vel, fwd, up, right, tgt, aim, dist, shieldF, hullF, beatSin, beatCos, avoid, drift, desired }
  qi.copy(s.quat).invert();
  toT.copy(s.tgt.position).sub(s.pos);
  const d = Math.max(1, toT.length());
  const tl = tmp.copy(toT).divideScalar(d).applyQuaternion(qi);
  X[0] = tl.x; X[1] = tl.y; X[2] = tl.z;
  X[3] = Math.min(3, d / 500);
  const rv = tmp.copy(s.tgt.velocity).sub(s.vel).applyQuaternion(qi).multiplyScalar(1 / 100);
  X[4] = rv.x; X[5] = rv.y; X[6] = rv.z;
  const tf = tmp.set(0, 0, -1).applyQuaternion(s.tgt.quaternion);
  const theirAim = -tf.dot(tmp2.copy(toT).divideScalar(d));          // 1 = its nose is right on us
  tf.applyQuaternion(qi);
  X[7] = tf.x; X[8] = tf.y; X[9] = tf.z; X[10] = theirAim;
  X[11] = s.vel.length() / 100;
  X[12] = s.shieldF; X[13] = s.hullF;
  X[14] = s.tgt.maxShield ? (s.tgt.shield + s.tgt.hull) / (s.tgt.maxShield + s.tgt.maxHull) : (s.tgt.defenses ? (s.tgt.defenses.shield + s.tgt.defenses.hull) / (s.tgt.defenses.maxShield + s.tgt.defenses.maxHull) : 1);
  X[15] = s.beatSin; X[16] = s.beatCos;
  X[17] = s.avoid;
  const al = lead.copy(s.aim).sub(s.pos).normalize().applyQuaternion(qi);
  X[18] = al.x; X[19] = al.y; X[20] = al.z;
  X[21] = s.drift ? 1 : -1;
  return X;
}
// A "direct" net (behaviour-cloned from the Ace pilot, then evolved) answers with the heading itself, in the ship's own axes,
// plus speed, thrusters and drift: outputs [dirX, dirY, dirZ, speed, thrustX, thrustY, drift].
export const DIRECT_OUTPUTS = 7;
export function brainStep(net, s) {
  brainInputs(s);
  const o = net.run(X);
  if (net.w.kind === 'direct') {
    tmp.set(o[0], o[1], o[2]);
    if (tmp.lengthSq() < 1e-3) tmp.set(0, 0, -1);
    s.desired.copy(tmp.normalize()).applyQuaternion(s.quat);
    return { speed01: Math.min(1, Math.max(0, (o[3] + 1) * 0.5)), thrustX: o[4], thrustY: o[5], drift: o[6] > 0.3 ? 1 : o[6] < -0.3 ? -1 : 0, mix: [0, 0, 0, 0, 0] };
  }
  // the five manoeuvres (world directions)
  dLead.copy(s.aim).sub(s.pos).normalize();
  dLag.copy(s.tgt.position).addScaledVector(tmp.set(0, 0, -1).applyQuaternion(s.tgt.quaternion), -90).sub(s.pos).normalize();
  dBreak.copy(toT).addScaledVector(s.fwd, -toT.dot(s.fwd)); if (dBreak.lengthSq() < 1) dBreak.copy(s.right); dBreak.normalize();
  dExt.copy(toT).normalize().negate();
  dUp.copy(s.up);
  dFree.set(o[5], o[6], -0.3).normalize().applyQuaternion(s.quat);
  // weights: tanh -> 0..1 (squared, so a manoeuvre can be switched right off)
  const w = (v) => { const u = (v + 1) * 0.5; return u * u; };
  const wl = w(o[0]), wg = w(o[1]), wb = w(o[2]), we = w(o[3]), wu = w(o[4]);
  s.desired.set(0, 0, 0).addScaledVector(dLead, wl).addScaledVector(dLag, wg).addScaledVector(dBreak, wb).addScaledVector(dExt, we).addScaledVector(dUp, wu).addScaledVector(dFree, 0.35);
  if (s.desired.lengthSq() < 1e-4) s.desired.copy(dLead);
  s.desired.normalize();
  return { speed01: (o[7] + 1) * 0.5, thrustX: o[8], thrustY: o[9], drift: o[10] > 0.6 ? 1 : o[10] < -0.2 ? -1 : 0, mix: [wl, wg, wb, we, wu] };
}

// A net that starts out as a plain chaser: LEAD on, everything else off, medium speed, no thrusters, engine lit.
export function chaserWeights(nHid = 16, rnd = Math.random, noise = 0.05) {
  const flat = new Array(netSize(BRAIN_INPUTS, nHid, BRAIN_OUTPUTS)).fill(0).map(() => (rnd() * 2 - 1) * noise);
  const w = unflatten(flat, BRAIN_INPUTS, nHid, BRAIN_OUTPUTS);
  w.b2[0] = 1.2; w.b2[1] = -1.5; w.b2[2] = -1.5; w.b2[3] = -2; w.b2[4] = -2; w.b2[7] = 0.2; w.b2[10] = -1;
  return w;
}
export function flatten(w) { return [...w.w1, ...w.b1, ...w.w2, ...w.b2]; }
