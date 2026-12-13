// ---------------------------------------------------------------------------
// xrInput.js - turns Quest controllers into the shared `controls` object.
//
//   RIGHT controller = flight stick
//       'motion' mode: tilt up/down = pitch, point left/right = yaw,
//                      twist wrist (tilt sideways) = roll.
//                      Measured against a "neutral pose" captured shortly after
//                      the game starts, and again whenever you squeeze the
//                      RIGHT grip button (recentre your stick).
//                      RIGHT trigger = fire the laser cannons.
//                      RIGHT A or B button = select / cycle target.
//       'thumbstick' mode (see config.js): right thumbstick = pitch/yaw,
//                      left thumbstick left/right = roll.
//   LEFT controller  = throttle: thumbstick forward/back changes the throttle
//                      target; left trigger = boost; left X or Y = drift mode on/off; left grip = recentre seat.
//
// Controllers can connect late, disconnect, or be hand-tracking (no gamepad),
// so every read below is null-checked.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;

// Dead zone + response curve for a value already scaled to -1..1.
export function shapeAxis(v, deadZone, curve) {
  const a = Math.abs(v);
  if (a <= deadZone) return 0;
  const n = Math.min(1, (a - deadZone) / (1 - deadZone));
  return Math.sign(v) * Math.pow(n, curve);
}

// Quest layout: axes[2], axes[3] = thumbstick x, y. (Some profiles give only 2 axes.)
export function readStick(gamepad) {
  const axes = gamepad && gamepad.axes;
  if (!axes || axes.length < 2) return { x: 0, y: 0 };
  const i = axes.length >= 4 ? 2 : 0;
  return { x: axes[i] || 0, y: axes[i + 1] || 0 };
}

// Button 0 = trigger, button 1 = grip (squeeze).
export function readButton(gamepad, index) {
  const b = gamepad && gamepad.buttons && gamepad.buttons[index];
  return !!b && (b.pressed || b.value > 0.5);
}

export function createXRInput(xr, rig) {
  const cfg = CONFIG.xr;

  // Two controller slots; three.js fills in the inputSource when each connects.
  const controllers = [0, 1].map((i) => {
    const c = xr.getController(i);
    c.userData.inputSource = null;
    c.addEventListener('connected', (e) => {
      c.userData.inputSource = e.data;
      c.userData.age = 0;
      c.userData.gripWasDown = false;
    });
    c.addEventListener('disconnected', () => { c.userData.inputSource = null; });
    rig.add(c);
    return c;
  });

  const byHand = (hand) => controllers.find((c) =>
    c.userData.inputSource && c.userData.inputSource.handedness === hand);

  // Right-hand neutral pose
  const neutral = new THREE.Quaternion();
  let neutralSet = false;
  let lastRight = null;
  const rel = new THREE.Quaternion();
  const euler = new THREE.Euler();
  let leftGripWasDown = false;

  function captureNeutral(c) { neutral.copy(c.quaternion); neutralSet = true; }

  function updateRight(controls, dt) {
    const right = byHand('right');
    controls.menuNav = 0; controls.menuNavY = 0;
    if (!right) { controls.pitch = controls.yaw = controls.roll = 0; controls.fire = false; controls.targetNext = false; lastRight = null; return; }
    const gp = right.userData.inputSource.gamepad;
    const stick = readStick(gp);
    controls.menuNav = stick.x;        // (launch screen: left / right picks the mode)
    controls.menuNavY = -stick.y;      // (launch screen: up / down sets the lives)
    controls.pauseNavY = -stick.y;     // (pause menu: up / down)
    controls.fire = readButton(gp, 0); // right trigger
    controls.targetNext = readButton(gp, 4) || readButton(gp, 5); // A or B
    if (readButton(gp, 3)) controls.seatCycle = true;              // click the thumbstick: next seat (corvette)

    if (cfg.rightStickMode === 'thumbstick') {
      const p = shapeAxis(stick.y, cfg.thumbDeadZone, cfg.thumbCurve) * (cfg.invertThumbPitch ? -1 : 1);
      controls.pitch = p;                  // push forward (y<0) = nose down
      controls.yaw = shapeAxis(stick.x, cfg.thumbDeadZone, cfg.thumbCurve);
      const left = byHand('left');
      const ls = left ? readStick(left.userData.inputSource.gamepad) : { x: 0 };
      controls.roll = shapeAxis(ls.x, cfg.thumbDeadZone, cfg.thumbCurve);
      return;
    }

    // --- motion mode ---
    right.userData.age = (right.userData.age || 0) + dt;
    if (right !== lastRight) { neutralSet = false; lastRight = right; }
    const gripDown = readButton(gp, 1);
    if (!neutralSet && right.userData.age >= cfg.neutralWarmupSeconds) captureNeutral(right);
    if (gripDown && !right.userData.gripWasDown) captureNeutral(right); // re-centre
    right.userData.gripWasDown = gripDown;

    if (!neutralSet) { controls.pitch = controls.yaw = controls.roll = 0; return; }

    // Rotation of the controller relative to its neutral pose, in the neutral's own axes.
    rel.copy(neutral).invert().multiply(right.quaternion);
    euler.setFromQuaternion(rel, 'YXZ'); // x = tilt up/down, y = point left/right, z = wrist twist
    const r = cfg.motionRangeDeg;
    const dz = cfg.motionDeadZone;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    controls.pitch = shapeAxis(clamp(euler.x / (r.pitch * DEG)), dz, cfg.motionCurve);   // up = nose up
    controls.yaw = shapeAxis(clamp(-euler.y / (r.yaw * DEG)), dz, cfg.motionCurve);      // point right = yaw right
    controls.roll = shapeAxis(clamp(-euler.z / (r.roll * DEG)), dz, cfg.motionCurve);    // tilt right = roll right
  }

  function updateLeft(controls, dt) {
    const left = byHand('left');
    if (!left) { controls.boost = false; controls.driftToggle = false; return; }
    const gp = left.userData.inputSource.gamepad;
    if (readButton(gp, 3)) controls.pauseToggle = true;            // click the left thumbstick: pause menu
    const stick = readStick(gp);
    controls.menuNav = Math.abs(stick.x) > Math.abs(controls.menuNav || 0) ? stick.x : controls.menuNav; // launch screen: left / right picks the mode
    if (Math.abs(stick.y) > Math.abs(controls.menuNavY || 0)) controls.menuNavY = -stick.y;
    // Push forward (y < 0) raises the throttle target; pull back lowers it.
    const t = shapeAxis(-stick.y, cfg.thumbDeadZone, cfg.thumbCurve);
    controls.throttle = Math.max(0, Math.min(1, controls.throttle + t * cfg.throttleRate * dt));
    controls.boost = readButton(gp, 0);
    controls.driftToggle = readButton(gp, 4) || readButton(gp, 5); // left X or Y: drift mode on/off
    const grip = readButton(gp, 1);
    if (grip && !leftGripWasDown) controls.recenterSeat = true;
    leftGripWasDown = grip;
  }

  // Short buzz in a controller ('left' or 'right'). Safe if there is no haptics support.
  function pulse(hand, intensity, ms) {
    const c = byHand(hand);
    const gp = c && c.userData.inputSource.gamepad;
    const act = gp && ((gp.hapticActuators && gp.hapticActuators[0]) || gp.vibrationActuator);
    try {
      if (act && act.pulse) act.pulse(intensity, ms);
      else if (act && act.playEffect) act.playEffect('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
    } catch (e) { /* haptics are optional */ }
  }

  return {
    controllers,
    pulse,
    // Where the right controller points, in ship space (the corvette's turret follows it). False if there is no right controller.
    pointer(out) {
      const c = byHand('right');
      if (!c) return false;
      out.set(0, 0, -1).applyQuaternion(c.quaternion);
      return true;
    },
    update(controls, dt) {
      controls.seatCycle = false; controls.menuA = false; controls.keyLaunch = false; controls.pauseToggle = false; controls.seatPick = 0; controls.menuPreset = 0;
      updateRight(controls, dt);
      updateLeft(controls, dt);
    },
  };
}
