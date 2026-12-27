// ---------------------------------------------------------------------------
// flight.js - the arcade flight model.
// Normally the ship flies along its nose: stick turns it, throttle sets how fast.
// DRIFT mode (toggle) cuts the engine: the velocity vector is frozen while the nose
// turns freely, so you can swing round and shoot back along your path. Nothing here touches the
// camera: the camera is just a passenger inside the ship, which keeps VR comfy.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { turnMul } from './cornering.js';

const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export function createFlight(ship, onToggle) {
  const f = CONFIG.flight, D = CONFIG.drift;
  const ctx_emit = onToggle;
  const state = {
    speed: f.minSpeed,    // metres per second right now, along the nose (- = going backwards)
    throttle: 0,          // actual throttle -reverseMax..1 (eases toward controls.throttle)
    boosting: false,
    boostJammed: false,   // a boss's jammer is about: the afterburner does not light (run/bossTricks.js)
    boostCharge: 1,       // 0..1 of the afterburner's charge (CONFIG.flight.boostSeconds)
    speedFraction: 0,     // 0..1 of the top boosted speed, handy for gauges
    forward: new THREE.Vector3(0, 0, -1),
    impulse: new THREE.Vector3(), // extra world-space push (e.g. rebound off an asteroid); fades out by itself
    nudge: new THREE.Vector3(), // thruster velocity (world space) added on top of vel; fades in normal flight, sticks in drift
    thrusterMul: { accel: 1, maxNudge: 1 },   // your ship's thruster upgrades (run/items.js): CONFIG.thrusters is shared with the AI ships
    drift: false,         // true = engine off, momentum preserved
    realigning: false,    // true while the travel direction swings back to the nose after drift
    vel: new THREE.Vector3(0, 0, -f.minSpeed), // the ship's own velocity (world space), without rebound pushes
    velocity: new THREE.Vector3(0, 0, -f.minSpeed), // total world velocity (vel + rebound push): use this for aiming and physics
    velDir: new THREE.Vector3(0, 0, -1),            // unit direction of travel
    velSpeed: f.minSpeed,                           // length of velocity
  };
  let lastToggle = false;
  let boostSpent = false;   // ran dry with the button held: let go before it will light again (no stuttering on the trickle of charge)
  const target = new THREE.Vector3();
  // Smoothed stick values, so abrupt input does not jerk the ship.
  const smooth = { pitch: 0, yaw: 0, roll: 0 };
  const dq = new THREE.Quaternion();
  const thrustVec = new THREE.Vector3();
  const clampU = (v) => Math.max(-1, Math.min(1, v));
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
  const speedAt = (t) => (t >= 0 ? f.idleSpeed + (f.maxSpeed - f.idleSpeed) * t : f.maxSpeed * t);   // engine speed for a throttle setting
  const EPS_ALIGN = 1.0 * DEG;

  return {
    state,
    // Back to a standing start (used by the launch screen). The caller puts the ship itself back.
    reset() {
      state.speed = f.minSpeed; state.throttle = f.launchThrottle; state.boosting = false; state.boostCharge = 1; boostSpent = false; state.speedFraction = 0;
      state.drift = false; state.realigning = false; state.impulse.set(0, 0, 0); state.nudge.set(0, 0, 0);
      state.vel.set(0, 0, -f.minSpeed); state.velocity.copy(state.vel); state.velDir.set(0, 0, -1); state.velSpeed = f.minSpeed;
      smooth.pitch = smooth.yaw = smooth.roll = 0;
    },
    update(dt, controls) {
      if (f.turnRamp > 0) {
        // Heavy ships (corvette, destroyers): the turn and roll rates build up gradually, taking
        // turnRamp seconds to reach full rate from rest, and wind down a bit quicker when you let go.
        const up = dt / f.turnRamp, down = up * 1.5;
        for (const a of ['pitch', 'yaw', 'roll']) {
          const want = controls[a], d = want - smooth[a];
          const step = Math.abs(want) < Math.abs(smooth[a]) || want * smooth[a] < 0 ? down : up;
          smooth[a] += Math.max(-step, Math.min(step, d));
        }
      } else {
        const k = ease(f.inputSmoothing, dt);
        smooth.pitch += (controls.pitch - smooth.pitch) * k;
        smooth.yaw += (controls.yaw - smooth.yaw) * k;
        smooth.roll += (controls.roll - smooth.roll) * k;
      }

      // Slow ship = weak control (cornering.js), by real speed, so a fast drift still turns sharply.
      const cm = turnMul(state.drift ? state.vel.length() : state.speed, f.minSpeed, f.maxSpeed);
      // Turn: rotations are applied in the ship's OWN axes.
      // pitch + = nose up, yaw + = nose right, roll + = right wing down.
      dq.setFromAxisAngle(X, smooth.pitch * f.maxPitchRate * cm * DEG * dt); ship.quaternion.multiply(dq);
      dq.setFromAxisAngle(Y, -smooth.yaw * f.maxYawRate * cm * DEG * dt); ship.quaternion.multiply(dq);
      dq.setFromAxisAngle(Z, -smooth.roll * f.maxRollRate * cm * DEG * dt); ship.quaternion.multiply(dq);
      ship.quaternion.normalize();

      // Drift toggle (edge-triggered: one press = one switch).
      const slow = Number.isFinite(controls.slow) ? controls.slow : null;   // the most throttle allowed just now (a boss hails you: run/bossHail.js); your own setting comes back after it
      const pressed = !!controls.driftToggle && slow === null;
      if (pressed && !lastToggle) {
        state.drift = !state.drift;
        if (state.drift) {
          if (!state.realigning) state.vel.copy(state.forward).multiplyScalar(state.speed);
          state.realigning = false;
        } else {
          state.realigning = true;
          state.speed = state.vel.length() * (controls.throttle < 0 ? -1 : 1); // engine relights from the current speed (in reverse: backing away from the nose)
        }
        state.driftChanged = (state.driftChanged || 0) + 1;
        if (ctx_emit) ctx_emit(state.drift);
      }
      lastToggle = pressed;

      state.forward.set(0, 0, -1).applyQuaternion(ship.quaternion);
      // Thrusters: controls.thrustX (+right), thrustY (+up), thrustZ (+forward), each -1..1, in the ship's own axes.
      const T = CONFIG.thrusters, up = state.thrusterMul;
      const tx = clampU(controls.thrustX || 0), ty = clampU(controls.thrustY || 0), tz = clampU(controls.thrustZ || 0);
      if (tx || ty || tz) {
        thrustVec.set(tx, ty, -tz).applyQuaternion(ship.quaternion).multiplyScalar(T.accel * up.accel * dt);
        state.nudge.add(thrustVec);
        const n = state.nudge.length();
        if (n > T.maxNudge * up.maxNudge) state.nudge.multiplyScalar(T.maxNudge * up.maxNudge / n);
      }
      if (!state.drift) state.nudge.multiplyScalar(Math.exp(-T.decay * dt));
      state.throttle += ((slow === null ? controls.throttle : Math.max(-slow, Math.min(slow, controls.throttle))) - state.throttle) * ease(f.throttleEase, dt);
      if (!controls.boost) boostSpent = false;
      state.boosting = !!controls.boost && slow === null && !state.drift && !boostSpent && !state.boostJammed && state.boostCharge > 0; // no afterburner with the engine cut
      if (state.boosting) {
        state.boostCharge = Math.max(0, state.boostCharge - dt / f.boostSeconds);
        if (state.boostCharge === 0) boostSpent = true;
      } else state.boostCharge = Math.min(1, state.boostCharge + dt / f.boostRefillSeconds);

      if (state.drift) {
        // Engine off: velocity never changes (except rebounds and optional drag). Only the nose turns.
        state.vel.add(state.impulse); state.impulse.set(0, 0, 0);
        if (slow !== null) state.vel.multiplyScalar(Math.exp(-1.5 * dt));
        if (D.drag > 0) { const dk = Math.exp(-D.drag * dt); state.vel.multiplyScalar(dk); state.nudge.multiplyScalar(dk); }
        state.speed = state.vel.length();
      } else {
        // Speed: the throttle eases to its target, then speed eases to the throttle's speed.
        // Zero throttle = idleSpeed (a stop); the afterburner always pushes, even from a standstill.
        // It pushes the way the THROTTLE is set, whichever way the ship is moving: throttle below zero = harder into reverse.
        let tgt = speedAt(state.throttle);
        if (state.boosting) { const way = controls.throttle < 0 ? -1 : 1; tgt = way * Math.max(tgt * way, f.minSpeed) * f.boostMultiplier; }
        // Past top speed (only boost gets there) the build-up and fall back are slower, so a boost covers the same ground however snappy the throttle is.
        state.speed += (tgt - state.speed) * ease(Math.abs(state.speed) >= f.maxSpeed * 0.99 ? f.boostEase : f.speedEase, dt);
        target.copy(state.forward).multiplyScalar(state.speed);
        if (state.realigning) {
          // Swing the travel direction round to the nose, not an instant snap.
          const k2 = ease(D.realignRate, dt), len = state.vel.length() + (Math.abs(state.speed) - state.vel.length()) * k2;
          state.vel.lerp(target, k2);
          if (state.vel.lengthSq() > 1e-6) state.vel.setLength(len); // keep speed steady while the direction swings round
          if ((Math.abs(state.speed) < 1 || state.vel.angleTo(target) < EPS_ALIGN) && Math.abs(state.vel.length() - Math.abs(state.speed)) < 3) state.realigning = false;
        } else {
          state.vel.copy(target); // normal flight: you go exactly where the nose points
        }
      }
      state.speedFraction = (state.drift ? state.speed : Math.max(state.speed, state.vel.length())) / (f.maxSpeed * f.boostMultiplier);

      ship.position.addScaledVector(state.vel, dt);
      ship.position.addScaledVector(state.nudge, dt);
      ship.position.addScaledVector(state.impulse, dt);
      state.impulse.multiplyScalar(Math.exp(-2.5 * dt));
      state.velocity.copy(state.vel).add(state.impulse).add(state.nudge);
      state.velSpeed = state.velocity.length();
      if (state.velSpeed > 0.01) state.velDir.copy(state.velocity).divideScalar(state.velSpeed);
      if (state.velSpeed < 0.5) state.velDir.copy(state.forward);   // stopped: no travel direction, so no drift marker off the nose
    },
  };
}
