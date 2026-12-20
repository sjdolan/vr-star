// ---------------------------------------------------------------------------
// avoidProbe.js - the expensive half of the smart AI's obstacle avoidance, as one pure function.
//
//   probeAvoid(solids, q, out)
//     q   = what the pilot knows this tick (plain numbers / arrays, so it can be posted to a Web Worker):
//           pos, fwd, right, up, h0 (current travel direction), spd, omega (turn rate, rad/s; 0 = straight feelers),
//           want (the wanted heading), look, need (metres), w0 (feeler width), fans (feeler width multipliers),
//           pathTurn (feel along the real turning path, CONFIG.ai.pathTurn), heldBefore (was it already steering round something), choice (the heading it was holding)
//     out = { urgency, held, choice: [x, y, z] }
//
// "How far can it fly along the wanted heading? If not far enough, test a fan of other headings (each with
// five feelers across the ship's width) and take the least-turned one that is clear." This used to live in
// fighter.js; it was moved here unchanged so the same code can run on the main thread (fallback, tests) or
// in src/enemies/avoidWorker.js on another CPU core (see avoidService.js). Same inputs, same answer.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const UP = new THREE.Vector3(0, 1, 0);
const OFFSETS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const FAN = [24, 48, 75, 105], AZ = 8;
const PC_STEPS = 5;

const P = new THREE.Vector3(), cFwd = new THREE.Vector3(), cR = new THREE.Vector3(), cU = new THREE.Vector3();
const pcH0 = new THREE.Vector3(), wantDir = new THREE.Vector3(), choice = new THREE.Vector3();
const candDir = new THREE.Vector3(), bestDir = new THREE.Vector3(), bestTry = new THREE.Vector3(), cHead = new THREE.Vector3(), cross2 = new THREE.Vector3();
const cA = new THREE.Vector3(), cB = new THREE.Vector3();
const pcAxis = new THREE.Vector3(), pcPerp = new THREE.Vector3(), pcH = new THREE.Vector3(), pcP = new THREE.Vector3(), pcQ = new THREE.Vector3(), pcA = new THREE.Vector3(), pcB = new THREE.Vector3();
let pcSpd = 60, pcOmega = 1.5;

// Smallest clear fraction (0..1) of a feeler bundle flying straight along `dir` for `look` metres; 1 = all clear.
function clearance(solids, dir, look, w) {
  let m = 1;
  for (const [ox, oy] of OFFSETS) {
    cA.copy(P).addScaledVector(cR, ox * w).addScaledVector(cU, oy * w);
    cB.copy(cA).addScaledVector(dir, look);
    const u = solids.segmentHit(cA, cB, null);
    if (u >= 0 && u < m) m = u;
  }
  return m;
}

// Like clearance(), but along the path the ship will REALLY fly: it cannot turn on the spot, so it first swings its nose round
// to `dir` at its current turn rate (an arc of radius speed / turn rate), then flies straight. A wall behind a turn-around,
// which a straight feeler along the wanted heading never sees, is on this path. Returns the fraction of `look` flown before the
// first hit (1 = clear). Feelers: centre + four across the ship's width; stops at the first step that touches something.
function pathClear(solids, dir, look, w) {
  const th = Math.acos(clamp(pcH0.dot(dir), -1, 1));
  const turnLen = th > 1e-3 && pcOmega > 1e-3 ? pcSpd * th / pcOmega : 0;
  if (th > 1e-3) { pcAxis.copy(pcH0).cross(dir); if (pcAxis.lengthSq() < 1e-6) pcAxis.copy(cR); pcAxis.normalize(); }
  else pcAxis.copy(cR);
  pcP.copy(P);
  const step = look / PC_STEPS;
  for (let k = 0; k < PC_STEPS; k++) {
    const sMid = (k + 0.5) * step, t = turnLen > 0 ? Math.min(1, sMid / turnLen) : 1, ang = th * t;
    // heading at the middle of this step: h0 rotated by ang about the axis
    pcPerp.copy(pcAxis).cross(pcH0);
    pcH.copy(pcH0).multiplyScalar(Math.cos(ang)).addScaledVector(pcPerp, Math.sin(ang));
    pcPerp.copy(pcAxis).cross(pcH);
    pcQ.copy(pcP).addScaledVector(pcH, step);
    let hitU = -1;
    for (let o = 0; o < 5; o++) {
      pcA.copy(pcP); pcB.copy(pcQ);
      if (o === 1) { pcA.addScaledVector(pcAxis, w); pcB.addScaledVector(pcAxis, w); }
      else if (o === 2) { pcA.addScaledVector(pcAxis, -w); pcB.addScaledVector(pcAxis, -w); }
      else if (o === 3) { pcA.addScaledVector(pcPerp, w); pcB.addScaledVector(pcPerp, w); }
      else if (o === 4) { pcA.addScaledVector(pcPerp, -w); pcB.addScaledVector(pcPerp, -w); }
      const u = solids.segmentHit(pcA, pcB, null);
      if (u >= 0 && (hitU < 0 || u < hitU)) hitU = u;
    }
    if (hitU >= 0) return (k + hitU) / PC_STEPS;
    pcP.copy(pcQ);
  }
  return 1;
}

// The widest feeler (x the normal width): sets the size of the ball the solids are narrowed to.
export function maxFan(fans) { let m = 1; for (const k of fans || []) if (k > m) m = k; return m; }

export function probeAvoid(solids, q, out) {
  P.fromArray(q.pos); cFwd.fromArray(q.fwd); cR.fromArray(q.right); cU.fromArray(q.up); pcH0.fromArray(q.h0);
  wantDir.fromArray(q.want); choice.fromArray(q.choice);
  pcSpd = q.spd; pcOmega = q.omega;
  const look = q.look, need = q.need, w0 = q.w0, fans = q.fans || [1, 0.4];
  const clear = (dir, w) => (q.pathTurn ? pathClear(solids, dir, look, w) : clearance(solids, dir, look, w)) * look;
  // Every feeler below stays within look + feeler width of the ship: only the solids in that ball are tested (same answers, far less work).
  solids.focus(P, look + w0 * maxFan(fans) + 2);
  let held = false;
  try {
    // How far can it fly along the wanted heading? Fine as long as it is clear for `need` metres (about 2 s of flight).
    const d0 = clear(wantDir, w0);
    out.urgency = d0 >= need ? 0 : 1 - d0 / need;
    if (d0 < need) {
      // A fan of alternatives around the wanted heading; take the least-turned one that is clear for `need` metres.
      // In tight spaces (tunnels, between girders) nothing is clear with full-width feelers, so try again with narrow ones.
      cHead.copy(wantDir).cross(Math.abs(wantDir.y) > 0.95 ? cR : UP).normalize();      // a perpendicular axis
      cross2.copy(wantDir).cross(cHead).normalize();
      let found = false, bestScore = Infinity, bestDist = -1;
      for (const wk of fans) {
        const w = w0 * wk;
        for (const ang of FAN) {
          for (let a = 0; a < AZ; a++) {
            const az = (a / AZ) * Math.PI * 2, ca = Math.cos(ang * DEG), sa = Math.sin(ang * DEG);
            candDir.copy(wantDir).multiplyScalar(ca).addScaledVector(cHead, sa * Math.cos(az)).addScaledVector(cross2, sa * Math.sin(az)).normalize();
            const dd = clear(candDir, w);
            if (dd >= need) {
              const score = Math.acos(clamp(candDir.dot(cFwd), -1, 1));   // prefer the heading that needs the least turning
              if (score < bestScore) { bestScore = score; bestDir.copy(candDir); found = true; }
            } else if (!found && dd > bestDist) { bestDist = dd; bestTry.copy(candDir); }
          }
          if (found) break;
        }
        if (found) break;
      }
      held = true;
      if (found) choice.copy(bestDir);
      else {
        // Nothing is clear (hemmed in): keep the heading we had unless the new one is clearly better. Switching every 50 ms is how ships get stuck.
        const keep = q.heldBefore ? clearance(solids, choice, look, w0 * 0.4) * look : -1;
        if (keep < bestDist * 0.85) choice.copy(bestTry);
      }
    }
  } finally { solids.unfocus(); }
  out.held = held;
  out.choice[0] = choice.x; out.choice[1] = choice.y; out.choice[2] = choice.z;
  return out;
}
