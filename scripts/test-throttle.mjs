// Zero throttle stops the ship; boost still works from a standstill; it pulls away again; leaving drift at rest settles. Run with: npm test
import * as THREE from 'three';
import { createFlight } from '../src/ship/flight.js';
import { CONFIG } from '../src/config.js';
import { stepThrottle } from '../src/input/throttle.js';
import { cornerSpeed, turnMul } from '../src/ship/cornering.js';
import { throttleSteps } from '../src/ship/throttleArc.js';
import { speedSteps, turnSpeed } from '../src/ship/speedArc.js';
let fails = 0;
const ok = (name, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!pass) fails++; };
const ship = new THREE.Object3D(), f = createFlight(ship), s = f.state;
const c = { pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false, driftToggle: false, thrustX: 0, thrustY: 0 };
const run = (sec, ctl = {}) => { Object.assign(c, ctl); for (let i = 0; i < sec * 60; i++) f.update(1 / 60, c); };
run(8); ok('full throttle reaches top speed', Math.abs(s.velSpeed - CONFIG.flight.maxSpeed) < 2, s.velSpeed.toFixed(1));
run(10, { throttle: 0 }); ok('zero throttle stops the ship', s.velSpeed < 0.5, s.velSpeed.toFixed(3));
const q = ship.quaternion.clone(); run(1, { yaw: 1 }); ok('it can still turn when stopped', ship.quaternion.angleTo(q) > 0.3);
ok('no stale travel direction', s.velDir.distanceTo(s.forward) < 1e-6);
run(3, { yaw: 0, boost: true }); ok('boost pushes from a standstill', s.velSpeed > CONFIG.flight.minSpeed, s.velSpeed.toFixed(1));
run(10, { boost: false }); run(1 / 60, { driftToggle: true }); run(1, { driftToggle: false }); run(1 / 60, { driftToggle: true }); run(3, { driftToggle: false });
ok('drift on and off at rest settles', !s.drift && !s.realigning && Number.isFinite(s.velSpeed));
run(6, { throttle: 0.5 }); ok('throttling up moves again', s.velSpeed > CONFIG.flight.maxSpeed * 0.45, s.velSpeed.toFixed(1));
// Boost charge: 4 s, then it cuts out until the button is let go; 10 s to refill.
f.reset(); let on = 0; Object.assign(c, { throttle: 1, boost: true });
for (let i = 0; i < 6 * 60; i++) { f.update(1 / 60, c); if (s.boosting) on++; }
ok('a full charge lasts about 4 s, and holding on does not relight it', Math.abs(on / 60 - 4) < 0.1, (on / 60).toFixed(2));
f.reset(); run(4.1, { boost: true }); run(5, { boost: false }); ok('half full after 5 s', Math.abs(s.boostCharge - 0.5) < 0.03, s.boostCharge.toFixed(2));
run(5.2); ok('full again after 10 s', s.boostCharge === 1);
run(0.5, { boost: true }); ok('it lights again', s.boosting);
// Reverse: half of top speed backwards; the boost follows the throttle, not the way the ship is moving.
const along = () => s.vel.dot(s.forward), F = CONFIG.flight;
f.reset(); run(8, { boost: false, throttle: -F.reverseMax });
ok('full reverse = half of top speed backwards', Math.abs(along() + F.maxSpeed * F.reverseMax) < 2, along().toFixed(1));
run(3, { boost: true }); ok('boost in reverse goes faster backwards', along() < -F.maxSpeed * F.reverseMax * 1.3, along().toFixed(1));
run(12, { boost: false });
run(1, { throttle: 0.3 }); const plain = along();
f.reset(); run(12, { throttle: -F.reverseMax }); run(1, { throttle: 0.3, boost: true }); ok('throttle ahead + boost while going backwards pushes ahead', along() > plain + 10, `${plain.toFixed(1)} -> ${along().toFixed(1)}`);
f.reset(); run(12, { throttle: 0.8, boost: false }); run(0.5, { throttle: -0.1, boost: true }); const before = along(); run(3); ok('throttle just below zero + boost goes backwards', before > 0 && along() < 0, along().toFixed(1));
f.reset(); run(10, { throttle: -F.reverseMax, boost: false }); run(1 / 60, { driftToggle: true }); run(1, { driftToggle: false }); run(1 / 60, { driftToggle: true }); run(4, { driftToggle: false });
ok('drift out of reverse and back settles in reverse', !s.realigning && Math.abs(along() + F.maxSpeed * F.reverseMax) < 3, along().toFixed(1));
// The throttle catches at zero, then goes on into reverse
const k = { throttle: 0.3 }; const pull = (sec, push) => { for (let i = 0; i < sec * 60; i++) stepThrottle(k, push, 1 / 60); };
pull(0.7, -0.5); ok('it catches at zero', k.throttle === 0, k.throttle);
pull(0.6, -0.5); ok('and goes on into reverse if you keep pulling', k.throttle < -0.1, k.throttle.toFixed(2));
pull(5, -0.5); ok('no further than full reverse', k.throttle === -F.reverseMax);
pull(1.05, 0.5); ok('it catches at zero on the way up too', k.throttle === 0); pull(0.05, 0); pull(0.1, -0.5); ok('let go and pull again: straight into reverse', k.throttle < 0);
// Responsiveness (Stephen, 24 Dec: twice as quick): stick held forward from a stop reaches 90% of top speed in under 2 s; it took over 3.5 s.
for (const [name, rate] of [['Quest', CONFIG.xr.throttleRate], ['PC', CONFIG.desktop.throttleRate]]) {
  f.reset(); run(8, { throttle: 0, boost: false }); let t = 0;
  while (t < 10 && s.velSpeed < F.maxSpeed * 0.9) { stepThrottle(c, rate, 1 / 60); f.update(1 / 60, c); t += 1 / 60; }
  ok(`${name}: stop to 90% speed in under 2 s`, t < 2, t.toFixed(2));
}
// Turning: full rate from a third of top speed, and so well before full reverse (Stephen, 24 Dec)
const corner = cornerSpeed(F.maxSpeed), tm = (v) => turnMul(v, F.minSpeed, F.maxSpeed);
ok('full turning from a third of top speed', Math.abs(corner / F.maxSpeed - 0.33) < 0.01 && tm(corner) === 1 && tm(corner * 0.9) < 1 && tm(0) === CONFIG.cornering.slowMul, corner.toFixed(0));
ok('and in reverse with throttle to spare', tm(-F.maxSpeed * F.reverseMax * 0.7) === 1);
ok('an AI ship (higher lowest speed) turns by the same rule', [0, 15, 30, 36.3, 60].every((v) => Math.abs(turnMul(v, 40, 110) - turnMul(v, 20, 110)) < 0.02) && turnMul(0, 40, 110) === CONFIG.cornering.slowMul);
// The throttle arc on the head-up display: full ahead and full reverse fill it, zero is empty, a touch of throttle always shows
const A = CONFIG.hud.throttleArc, n = (t) => throttleSteps(t, A.step);
ok('throttle arc: right number of steps', n(1) === 20 && n(-F.reverseMax) === -10 && n(0) === 0 && n(0.01) === 1 && n(-0.01) === -1);
// The speed arc: same scale as the throttle arc in steady flight, a piece of its own for the boost, and the speed that turning goes by
const S = CONFIG.hud.speedArc, B = F.boostMultiplier, st = (v) => speedSteps(v, F.maxSpeed, B, S, F.reverseMax), top = Math.round(1 / S.step);
ok('speed arc: standstill, top speed, full reverse', st(0) === 0 && st(1) === 1 && st(F.maxSpeed) === top && st(-F.maxSpeed * F.reverseMax) === -top * F.reverseMax);
ok('speed arc: boost fills the top piece, boosted reverse stays full', st(F.maxSpeed * B) === top + S.boostSteps && st(F.maxSpeed * 1.05) > top && st(-F.maxSpeed) === -top * F.reverseMax);
f.reset(); run(10, { throttle: 0.6, boost: false }); ok('speed arc matches the throttle arc in steady flight', Math.abs(st(turnSpeed(s)) * S.step - n(0.6) * A.step) < 0.03, st(turnSpeed(s)));
run(1 / 60, { driftToggle: true }); run(1, { driftToggle: false, yaw: 1 }); ok('...and in a drift shows the slide', s.drift && Math.abs(turnSpeed(s) - s.vel.length()) < 1e-6 && st(turnSpeed(s)) > 0);
process.exit(fails ? 1 : 0);
