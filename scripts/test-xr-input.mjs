// Quick check of the VR controller mapping using fake controllers (no headset needed).
// Run with: npm test
import * as THREE from 'three';
import { createXRInput } from '../src/input/xrInput.js';
import { CONFIG } from '../src/config.js';
import { createBuzzGate } from '../src/input/buzz.js';
import { bindings } from '../src/input/bindings.js';

let failures = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) failures++; };

function fakeGamepad() {
  return { axes: [0, 0, 0, 0], buttons: [{ pressed: false, value: 0 }, { pressed: false, value: 0 }] };
}
const fakeXR = { pads: [new THREE.Group(), new THREE.Group()], getController(i) { return this.pads[i]; }, hands: [new THREE.Group(), new THREE.Group()], getControllerGrip(i) { return this.hands[i]; } };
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
check('a quick right stick click does nothing', click([rp]) === '', click([rp]));
check('hold the right stick click = pause', click([rp], 45) === 'pauseToggle');
rp.axes[2] = 1; check('...but not while steering', click([rp], 90) === ''); rp.axes[2] = 0;
check('both stick clicks held = no pause', !click([lp, rp], 45).includes('pauseToggle'));
{ btn(rp, 3, true); for (let i = 0; i < 45; i++) input.update(controls, 1 / 60); btn(rp, 3, false); input.update(controls, 1 / 60); check('letting go after the hold does not close the menu again', !controls.pauseClose && !controls.menuEsc);
  btn(rp, 3, true); input.update(controls, 1 / 60); btn(rp, 3, false); input.update(controls, 1 / 60); check('a quick click resumes', controls.pauseClose); input.update(controls, 1 / 60); }
bindings.set('quest', 'pause', 'b'); btn(rp, 5, true); input.update(controls, 1 / 60); check('pause on B: a press is enough', controls.pauseToggle && bindings.title('quest', 'pause') === 'PAUSE'); btn(rp, 5, false); bindings.reset('quest'); input.update(controls, 1 / 60);
check('named on the CONTROLS screen', bindings.title('quest', 'pause') === 'PAUSE (HOLD)' && bindings.title('pad', 'pause') === 'PAUSE');
check('both stick clicks = recentre only', click([lp, rp]) === 'recenterSeat', click([lp, rp]));
check('hold left stick click = next seat only', click([lp], 45) === 'seatCycle');
input.pulse('right', 0.5, 20); // must not crash even with no haptics
check('haptic pulse without actuator: no crash', true);
{ // a beat tick must not cut a stronger buzz short, and a stronger one always gets through
  let t = 0; const gate = createBuzzGate(() => t), { beatBuzz, barBuzz, shotBuzz } = CONFIG.rhythm;
  gate('right', ...shotBuzz.perfect.quest); t = 30;
  check('beat tick just after a shot: the shot carries on', !gate('right', ...beatBuzz.quest));
  check('...but the other hand still ticks', gate('left', ...beatBuzz.quest));
  t = 1000; check('beat tick on its own plays', gate('right', ...beatBuzz.quest));
  t = 1020; check('a shot just after the beat takes over', gate('right', ...shotBuzz.fair.quest));
  t = 2000; gate('right', ...barBuzz.quest); t = 2020; check('a shot just after the bar line takes over', gate('right', ...shotBuzz.good.quest));
}

// --- the CONTROLS screen's layouts (bindings.js) ---
const step = (n = 1) => { for (let i = 0; i < n; i++) input.update(controls, 1 / 60); };
let moved = bindings.set('quest', 'fire', 'a');
check('fire on A: next target gets the right trigger', moved === 'target' && bindings.sources('quest', 'target')[0] === 'rt');
btn(rp, 4, true); step(); check('A fires, and still clicks in the menus', controls.fire && !controls.targetNext && controls.menuA);
btn(rp, 4, false); btn(rp, 0, true); step(); check('the right trigger picks a target', controls.targetNext && !controls.fire);
btn(rp, 0, false); step();
bindings.set('quest', 'boost', 'rs'); btn(rp, 3, true); step(); check('boost on a stick click holds', controls.boost && !controls.pauseToggle); btn(rp, 3, false); step();
bindings.reset('quest'); check('back to normal', bindings.isStandard('quest') && bindings.sources('quest', 'fire')[0] === 'rt');
bindings.toggle('quest', 'swap'); lp.axes[2] = 1; step(); check('sticks swapped: the left one steers', controls.yaw > 0.9 && controls.roll === 0); lp.axes[2] = 0; bindings.toggle('quest', 'swap');
bindings.toggle('quest', 'invert'); rp.axes[3] = -1; step(); check('reversed: push = nose up', controls.pitch > 0.9); rp.axes[3] = 0; bindings.toggle('quest', 'invert');

// --- hands-on flying (grab.js) ---
const [LH, RH] = fakeXR.hands, H = CONFIG.xr.handsOn, spots = { stick: new THREE.Vector3(0.28, -0.34, -0.5), throttle: new THREE.Vector3(-0.28, -0.35, -0.5) };
let seated = true;
input.grab.cockpit = { active: () => seated, gunner: () => !seated, handle: (n, out) => out.copy(spots[n]), toShip: (v) => v };
bindings.handsOn = true; controls.throttle = 0.5; controls.throttleHold = null;
RH.position.copy(spots.stick); LH.position.copy(spots.throttle);
rp.axes[3] = -1; step(); check('hands on: the thumbstick no longer steers', controls.pitch === 0 && controls.yaw === 0); rp.axes[3] = 0;
RH.position.x += 0.5; btn(rp, 0, true); step(); check('a trigger far from the stick grabs nothing (and does not fire)', !input.grab.stick.held && !controls.fire);
btn(rp, 0, false); RH.position.copy(spots.stick); step(); btn(rp, 0, true); step();
check('trigger at the stick: held, still centred', input.grab.stick.held && controls.pitch === 0 && controls.yaw === 0 && !controls.fire);
const tilt = (x, z) => { RH.quaternion.setFromEuler(new THREE.Euler(x * Math.PI / 180, 0, z * Math.PI / 180)); step(); };
tilt(20, 0); check('tilt back = nose up', controls.pitch > 0.3 && Math.abs(controls.yaw) < 0.01, `(${controls.pitch.toFixed(2)})`);
tilt(-40, 0); check('tilt right forward = full nose down', controls.pitch === -1);
tilt(0, -20); check('tilt right = turn right', controls.yaw > 0.3 && Math.abs(controls.pitch) < 0.01, `(${controls.yaw.toFixed(2)})`);
tilt(0, 0); RH.position.z -= 0.06; step(); check('moving the hand forward works too', controls.pitch < -0.2);
btn(rp, 4, true); step(); check('A fires while you hold on', controls.fire && !controls.targetNext); btn(rp, 4, false);
btn(rp, 0, false); step(); check('let go: the stick springs to the middle', controls.pitch === 0 && !input.grab.stick.held);
btn(lp, 0, true); step(); check('taking hold of the throttle leaves it where it is', input.grab.throttle.held && Math.abs(controls.throttle - 0.5) < 1e-9 && !controls.boost);
LH.position.z -= 0.05; step(); check('push = faster', Math.abs(controls.throttle - 0.75) < 1e-6, `(${controls.throttle.toFixed(2)})`);
LH.position.z -= 0.3; step(); check('and stops at full', controls.throttle === 1);
LH.position.z += 0.3 + 0.05 + 0.1 + H.throttleGap; step(); check('it catches at zero', controls.throttle === 0, `(${controls.throttle})`);
LH.position.z += 0.3; step(); check('further back = reverse', controls.throttle === -CONFIG.flight.reverseMax);
controls.throttle = 0.4; step(); check('something else moved the throttle: carries on from there', Math.abs(controls.throttle - 0.4) < 1e-9);
btn(lp, 0, false); step(30); check('let go: the throttle stays', Math.abs(controls.throttle - 0.4) < 1e-9);
lp.axes[2] = 1; step(); check('left thumbstick = thrusters', controls.thrustX > 0.9 && controls.roll === 0); lp.axes[2] = 0; lp.axes[3] = -1; step(); check('forward = up', controls.thrustY > 0.9 && Math.abs(controls.throttle - 0.4) < 1e-9); lp.axes[3] = 0;
btn(rp, 1, true, 1); step(); check('right grip = roll right', controls.roll > 0.9 && controls.thrustX === 0); btn(rp, 1, false, 0.2); step(); check('a light grip does not roll', controls.roll === 0); btn(rp, 1, false, 0);
btn(lp, 4, true); step(); check('X = boost', controls.boost); btn(lp, 4, false); step();
seated = false; btn(rp, 0, true); step(); check('in a turret the right trigger fires', controls.fire && !input.grab.stick.held); btn(rp, 0, false); seated = true;
bindings.handsOn = false; step(); btn(rp, 0, true); step(); check('switched off: the right trigger fires again', controls.fire && !input.grab.stick.held); btn(rp, 0, false); step();

// Right controller disconnects: controls zero out.
fakeXR.pads[1].dispatchEvent({ type: 'disconnected' });
input.update(controls, 0.016);
check('right disconnect -> no fire', controls.fire === false && controls.thrustX === 0);

console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
process.exit(failures ? 1 : 0);
