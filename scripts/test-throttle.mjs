// Zero throttle stops the ship; boost still works from a standstill; it pulls away again; leaving drift at rest settles. Run with: npm test
import * as THREE from 'three';
import { createFlight } from '../src/ship/flight.js';
import { CONFIG } from '../src/config.js';
let fails = 0;
const ok = (name, pass, extra = '') => { console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!pass) fails++; };
const ship = new THREE.Object3D(), f = createFlight(ship), s = f.state;
const c = { pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false, driftToggle: false, thrustX: 0, thrustY: 0 };
const run = (sec, ctl = {}) => { Object.assign(c, ctl); for (let i = 0; i < sec * 60; i++) f.update(1 / 60, c); };
run(8); ok('full throttle reaches top speed', Math.abs(s.velSpeed - CONFIG.flight.maxSpeed) < 2, s.velSpeed.toFixed(1));
run(10, { throttle: 0 }); ok('zero throttle stops the ship', s.velSpeed < 0.5, s.velSpeed.toFixed(3));
const q = ship.quaternion.clone(); run(1, { yaw: 1 }); ok('it can still turn when stopped', ship.quaternion.angleTo(q) > 0.3);
ok('no stale travel direction', s.velDir.distanceTo(s.forward) < 1e-6);
run(4, { yaw: 0, boost: true }); ok('boost pushes from a standstill', s.velSpeed > CONFIG.flight.minSpeed, s.velSpeed.toFixed(1));
run(10, { boost: false }); run(1 / 60, { driftToggle: true }); run(1, { driftToggle: false }); run(1 / 60, { driftToggle: true }); run(3, { driftToggle: false });
ok('drift on and off at rest settles', !s.drift && !s.realigning && Number.isFinite(s.velSpeed));
run(6, { throttle: 0.5 }); ok('throttling up moves again', s.velSpeed > CONFIG.flight.maxSpeed * 0.45, s.velSpeed.toFixed(1));
process.exit(fails ? 1 : 0);
