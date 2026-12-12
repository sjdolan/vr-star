// ---------------------------------------------------------------------------
// flight.js - the arcade flight model.
// The ship (a THREE.Group) always flies forward along its nose. The player's
// stick input turns it, the throttle sets how fast. Nothing here touches the
// camera: the camera is just a passenger inside the ship, which keeps VR comfy.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export function createFlight(ship) {
  const f = CONFIG.flight;
  const state = {
    speed: f.minSpeed,    // metres per second right now
    throttle: 0,          // actual throttle 0..1 (eases toward controls.throttle)
    boosting: false,
    speedFraction: 0,     // 0..1 of the top boosted speed, handy for gauges
    forward: new THREE.Vector3(0, 0, -1),
    impulse: new THREE.Vector3(), // extra world-space push (e.g. rebound off an asteroid); fades out by itself
  };
  // Smoothed stick values, so abrupt input does not jerk the ship.
  const smooth = { pitch: 0, yaw: 0, roll: 0 };
  const dq = new THREE.Quaternion();
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

  return {
    state,
    update(dt, controls) {
      const k = ease(f.inputSmoothing, dt);
      smooth.pitch += (controls.pitch - smooth.pitch) * k;
      smooth.yaw += (controls.yaw - smooth.yaw) * k;
      smooth.roll += (controls.roll - smooth.roll) * k;

      // Turn: rotations are applied in the ship's OWN axes.
      // pitch + = nose up, yaw + = nose right, roll + = right wing down.
      dq.setFromAxisAngle(X, smooth.pitch * f.maxPitchRate * DEG * dt); ship.quaternion.multiply(dq);
      dq.setFromAxisAngle(Y, -smooth.yaw * f.maxYawRate * DEG * dt); ship.quaternion.multiply(dq);
      dq.setFromAxisAngle(Z, -smooth.roll * f.maxRollRate * DEG * dt); ship.quaternion.multiply(dq);
      ship.quaternion.normalize();

      // Speed: the throttle eases to its target, then speed eases to the throttle's speed.
      state.throttle += (controls.throttle - state.throttle) * ease(f.throttleEase, dt);
      state.boosting = !!controls.boost;
      let target = f.minSpeed + (f.maxSpeed - f.minSpeed) * state.throttle;
      if (state.boosting) target *= f.boostMultiplier;
      state.speed += (target - state.speed) * ease(f.speedEase, dt);
      state.speedFraction = state.speed / (f.maxSpeed * f.boostMultiplier);

      // Always move along the nose.
      state.forward.set(0, 0, -1).applyQuaternion(ship.quaternion);
      ship.position.addScaledVector(state.forward, state.speed * dt);
      ship.position.addScaledVector(state.impulse, dt);
      state.impulse.multiplyScalar(Math.exp(-2.5 * dt));
    },
  };
}
