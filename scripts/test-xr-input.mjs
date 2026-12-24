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

const btn = (pad, i, on, v) => { pad.buttons[i] = { pressed: on, value: v ?? (on ? 1 : 0) }; };
for (let i = 2; i < 6; i++) { btn(lp, i, false); btn(rp, i, false); }

// Y / X: slide up / down, without touching the throttle
btn(lp, 5, true); input.update(controls, 0.016);
check('Y held = slide up', controls.thrustY === 1 && controls.throttle === 0);
btn(lp, 4, true); input.update(controls, 0.016);
check('Y and X together cancel out', controls.thrustY === 0);
btn(lp, 5, false); input.update(controls, 0.016);
check('X held = slide down', controls.thrustY === -1 && controls.throttle === 0);
btn(lp, 4, false); input.update(controls, 0.016);
check('Y / X released = no slide', controls.thrustY === 0);
// Left stick: roll and throttle
lp.axes[2] = 1; input.update(controls, 0.016);
check('left stick right = roll right', controls.roll > 0.9 && controls.thrustX === 0 && controls.yaw === 0);
lp.axes[2] = 0; lp.axes[3] = -1;
for (let i = 0; i < 60; i++) input.update(controls, 1 / 60);
check('left stick forward raises throttle', controls.throttle > 0.4 && controls.pitch === 0, `(throttle=${controls.throttle.toFixed(2)})`);
lp.axes[3] = 1;
for (let i = 0; i < 65; i++) input.update(controls, 1 / 60);
check('left stick back lowers throttle, and it catches at zero', controls.throttle === 0);
for (let i = 0; i < 120; i++) input.update(controls, 1 / 60);
check('keep pulling back = reverse', controls.throttle === -0.5);
controls.throttle = 0;
lp.axes[3] = 0; input.update(controls, 0.016);

// Right stick: pitch and yaw
rp.axes[2] = 0.8; rp.axes[3] = -1; input.update(controls, 0.016);
check('right stick right -> yaw right', controls.yaw > 0.5 && controls.roll === 0);
check('right stick forward -> nose down', controls.pitch < -0.5);
rp.axes[2] = 0; rp.axes[3] = 0; input.update(controls, 0.016);
check('right stick centred -> no turn', controls.pitch === 0 && controls.yaw === 0);

// Grips: slide left / right (analogue)
btn(lp, 1, true, 1); input.update(controls, 0.016);
check('left grip -> slide left', controls.thrustX < -0.9 && controls.roll === 0);
btn(lp, 1, false, 0); btn(rp, 1, false, 0.5); input.update(controls, 0.016);
check('half right grip -> gentle slide right', controls.thrustX > 0.2 && controls.thrustX < 0.8, `(${controls.thrustX.toFixed(2)})`);
btn(rp, 1, false, 0.04); input.update(controls, 0.016);
check('resting finger on grip ignored', controls.thrustX === 0);
btn(rp, 1, false, 0);

// Triggers
btn(lp, 0, true); input.update(controls, 0.016);
check('left trigger = boost', controls.boost === true);
btn(lp, 0, false); input.update(controls, 0.016);
check('boost released', controls.boost === false);
check('not firing at rest', controls.fire === false);
btn(rp, 0, true); input.update(controls, 0.016);
check('right trigger = fire', controls.fire === true && controls.menuA === true);
btn(rp, 0, false); input.update(controls, 0.016);
check('fire released', controls.fire === false);

// Face buttons
btn(rp, 4, true); input.update(controls, 0.016);
check('A = next target', controls.targetNext === true && controls.xr.a);
btn(rp, 4, false); btn(rp, 5, true); input.update(controls, 0.016);
check('B = drift', controls.driftToggle === true && !controls.targetNext);
btn(rp, 5, false); input.update(controls, 0.016);
// stick clicks (act on release)
const click = (pads, frames = 5) => { const seen = {}; const note = () => { for (const k of ['weaponSwap', 'pauseToggle', 'seatCycle', 'recenterSeat']) if (controls[k]) seen[k] = true; };
  controls.recenterSeat = false; for (const pd of pads) btn(pd, 3, true); for (let i = 0; i < frames; i++) { input.update(controls, 1 / 60); note(); }
  for (const pd of pads) btn(pd, 3, false); input.update(controls, 1 / 60); note(); input.update(controls, 1 / 60); note(); return Object.keys(seen).sort().join(','); };
check('left stick click = weapon swap', click([lp]) === 'weaponSwap', click([lp]));
check('right stick click = pause', click([rp]) === 'pauseToggle');
check('both stick clicks = recentre only', click([lp, rp]) === 'recenterSeat', click([lp, rp]));
check('hold left stick click = next seat only', click([lp], 45) === 'seatCycle');
input.pulse('right', 0.5, 20); // must not crash even with no haptics
check('haptic pulse without actuator: no crash', true);

// Right controller disconnects: controls zero out.
fakeXR.pads[1].dispatchEvent({ type: 'disconnected' });
input.update(controls, 0.016);
check('right disconnect -> no fire', controls.fire === false && controls.thrustX === 0);

console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
process.exit(failures ? 1 : 0);
