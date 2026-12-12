// Quick check of the VR controller mapping using fake controllers (no headset needed).
// Run with: npm test
import * as THREE from 'three';
import { createXRInput } from '../src/input/xrInput.js';
import { CONFIG } from '../src/config.js';

let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) failures++; };

function fakeGamepad() {
  return { axes: [0, 0, 0, 0], buttons: [{ pressed: false, value: 0 }, { pressed: false, value: 0 }] };
}
const fakeXR = { pads: [new THREE.Group(), new THREE.Group()], getController(i) { return this.pads[i]; } };
const rig = new THREE.Group();
const input = createXRInput(fakeXR, rig);
const controls = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false, fire: false, targetNext: false, recenterSeat: false };

// 1. Nothing connected: must not crash, controls stay neutral.
input.update(controls, 0.016);
check('no controllers: no crash, zero stick', controls.pitch === 0 && controls.roll === 0);

// 2. Controller that connects with no gamepad (hand tracking) must not crash.
fakeXR.pads[1].dispatchEvent({ type: 'connected', data: { handedness: 'right', gamepad: null } });
input.update(controls, 0.016);
check('hand-tracking (no gamepad) right: no crash', controls.pitch === 0);

// 3. Real gamepads.
const lp = fakeGamepad(), rp = fakeGamepad();
fakeXR.pads[0].dispatchEvent({ type: 'connected', data: { handedness: 'left', gamepad: lp } });
fakeXR.pads[1].dispatchEvent({ type: 'disconnected' });
fakeXR.pads[1].dispatchEvent({ type: 'connected', data: { handedness: 'right', gamepad: rp } });

// Throttle: push left stick forward (axes[3] = -1) for 1 second
lp.axes[3] = -1;
for (let i = 0; i < 60; i++) input.update(controls, 1 / 60);
check('left stick forward raises throttle', controls.throttle > 0.4 && controls.throttle <= 1, `(throttle=${controls.throttle.toFixed(2)})`);
lp.axes[3] = 1;
for (let i = 0; i < 120; i++) input.update(controls, 1 / 60);
check('left stick back lowers throttle to 0', controls.throttle === 0);
lp.axes[3] = 0.05; // inside dead zone
input.update(controls, 1);
check('dead zone ignores tiny stick', controls.throttle === 0);

// Boost
lp.buttons[0].pressed = true;
input.update(controls, 0.016);
check('left trigger = boost', controls.boost === true);
lp.buttons[0].pressed = false;
input.update(controls, 0.016);
check('boost released', controls.boost === false);

// Seat recenter pulse on left grip press
lp.buttons[1].pressed = true;
input.update(controls, 0.016);
check('left grip requests seat recenter', controls.recenterSeat === true);
controls.recenterSeat = false;
input.update(controls, 0.016);
check('recenter fires only on press edge', controls.recenterSeat === false);
lp.buttons[1].pressed = false;

// Fire: right trigger
check('not firing at rest', controls.fire === false);
rp.buttons[0].pressed = true;
input.update(controls, 0.016);
check('right trigger = fire', controls.fire === true);
rp.buttons[0].pressed = false;
input.update(controls, 0.016);
check('fire released', controls.fire === false);
rp.buttons[4] = { pressed: true, value: 1 };
input.update(controls, 0.016);
check('right A button = select target', controls.targetNext === true);
rp.buttons[4] = { pressed: false, value: 0 };
input.update(controls, 0.016);
check('select target released', controls.targetNext === false);
input.pulse('right', 0.5, 20); // must not crash even with no haptics
check('haptic pulse without actuator: no crash', true);

// Motion stick: wait for the neutral pose to be captured, then tilt.
const r = fakeXR.pads[1];
r.quaternion.set(0, 0, 0, 1);
for (let i = 0; i < 90; i++) input.update(controls, 1 / 60); // > warm-up
check('at neutral: all zero', controls.pitch === 0 && controls.yaw === 0 && controls.roll === 0);

const rot = (axis, deg) => r.quaternion.setFromAxisAngle(axis, deg * Math.PI / 180);
rot(new THREE.Vector3(1, 0, 0), 30); input.update(controls, 0.016);
check('tilt up -> pitch positive (nose up)', controls.pitch > 0.5, `(${controls.pitch.toFixed(2)})`);
rot(new THREE.Vector3(1, 0, 0), -30); input.update(controls, 0.016);
check('tilt down -> pitch negative', controls.pitch < -0.5);
rot(new THREE.Vector3(0, 1, 0), -30); input.update(controls, 0.016); // point right = negative rotation about +Y
check('point right -> yaw positive', controls.yaw > 0.5 && Math.abs(controls.pitch) < 0.05, `(${controls.yaw.toFixed(2)})`);
rot(new THREE.Vector3(0, 0, 1), -40); input.update(controls, 0.016); // clockwise as seen by the pilot
check('clockwise twist -> roll positive (right)', controls.roll > 0.5, `(${controls.roll.toFixed(2)})`);
rot(new THREE.Vector3(1, 0, 0), 3); input.update(controls, 0.016);
check('3 degrees is inside the dead zone', controls.pitch === 0);
rot(new THREE.Vector3(1, 0, 0), 90); input.update(controls, 0.016);
check('over-tilt clamps to 1', controls.pitch === 1);

// Re-centre with right grip: current pose becomes the new neutral.
rp.buttons[1].pressed = true; input.update(controls, 0.016); rp.buttons[1].pressed = false;
check('right grip recentres the stick', controls.pitch === 0);

// Thumbstick fallback mode
CONFIG.xr.rightStickMode = 'thumbstick';
rp.axes[2] = 0.8; rp.axes[3] = -1; lp.axes[2] = -1; lp.axes[3] = 0;
input.update(controls, 0.016);
check('thumbstick: x -> yaw right', controls.yaw > 0.5);
check('thumbstick: forward -> nose down', controls.pitch < -0.5);
check('thumbstick: left stick x -> roll left', controls.roll < -0.5);

// Right controller disconnects: controls zero out.
fakeXR.pads[1].dispatchEvent({ type: 'disconnected' });
input.update(controls, 0.016);
check('right disconnect -> zero', controls.pitch === 0 && controls.yaw === 0);

console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
process.exit(failures ? 1 : 0);
