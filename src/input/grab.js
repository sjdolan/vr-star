// ---------------------------------------------------------------------------
// grab.js - HANDS-ON FLYING (Quest, off by default: CONTROLS in the settings). You fly by holding the cockpit's own stick and throttle.
//
//   Reach for the stick with your right hand (or the throttle with your left) and hold the trigger to take hold; let go of the trigger to let go.
//   STICK      tilt or move your hand: back = nose up, sideways = turn. It is measured from where you took hold. Let go and it springs to the middle.
//   THROTTLE   push your hand forward for faster, pull back for slower. It stays where you leave it, and catches at zero (reverse is behind that).
//
//   const grab = createGrab({ pulse, spaceOf });   grab.update(controls, triggers, dt) every frame, from xrInput.js
//   grab.cockpit = { active(), handle(name, out), toShip(v) }     set by main.js: may you grab now, and where the handles are (ship space)
//   grab.stick / grab.throttle    { held, near }   for the handles' glow (instruments.js) and hiding the hand (main.js)
// Tuning: CONFIG.xr.handsOn. Hands are measured inside your play space, so the ship's own movement does not matter.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createGrab({ pulse, spaceOf, shape }) {
  const cfg = CONFIG.xr.handsOn;
  const part = (name, hand) => ({ name, hand, held: false, near: false, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), from: 0, wrote: null, caught: false });
  const stick = part('stick', 'right'), throttle = part('throttle', 'left');
  const p = new THREE.Vector3(), h = new THREE.Vector3(), q = new THREE.Quaternion();

  // The lever's travel in metres for a throttle setting and back, with a gap at zero that you have to pull through.
  const toLever = (t) => t * cfg.throttleTravel + Math.sign(t) * cfg.throttleGap;
  const toThrottle = (m) => (Math.abs(m) <= cfg.throttleGap ? 0 : clamp((m - Math.sign(m) * cfg.throttleGap) / cfg.throttleTravel, -CONFIG.flight.reverseMax, 1));

  // Take hold, keep hold or let go. Returns the hand while it holds.
  function hold(P, trigger) {
    const space = spaceOf(P.hand), can = !!space && !!api.cockpit && api.cockpit.active();
    if (!can) { P.held = P.near = false; return null; }
    const wasNear = P.near;
    api.cockpit.toShip(p.copy(space.position));
    P.near = p.distanceTo(api.cockpit.handle(P.name, h)) < cfg.reach;
    if (!trigger) { if (P.held) pulse(P.hand, 0.2, 25); P.held = false; if (P.near && !wasNear) pulse(P.hand, 0.15, 15); return null; }
    if (!P.held && P.near) { P.held = true; P.wrote = null; P.pos.copy(space.position); P.quat.copy(space.quaternion); pulse(P.hand, 0.5, 40); }
    return P.held ? space : null;
  }

  const api = {
    stick, throttle, cockpit: null,
    update(controls, triggers, invert) {
      controls.pitch = controls.yaw = 0;
      const s = hold(stick, triggers.right);
      if (s) {
        // how far the hand has turned since it took hold, as a turn about the ship's axes (x = back, -z = to the right)
        q.copy(stick.quat).invert().premultiply(s.quaternion); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        const n = Math.hypot(q.x, q.y, q.z), k = n > 1e-6 ? 2 * Math.atan2(n, q.w) / n / (cfg.tiltDeg * DEG) : 0;
        const back = q.x * k + (s.position.z - stick.pos.z) / cfg.stickTravel, side = -q.z * k + (s.position.x - stick.pos.x) / cfg.stickTravel;
        controls.pitch = shape(clamp(back, -1, 1), cfg.deadZone, cfg.curve) * (invert ? -1 : 1);
        controls.yaw = shape(clamp(side, -1, 1), cfg.deadZone, cfg.curve);
      }
      const t = hold(throttle, triggers.left);
      if (t) {
        // from where it is now: also after something else moved it (a new sortie, the pause menu)
        if (throttle.wrote === null || throttle.wrote !== controls.throttle) { throttle.from = toLever(controls.throttle); throttle.pos.copy(t.position); }
        const was = controls.throttle, now = toThrottle(throttle.from + throttle.pos.z - t.position.z);
        controls.throttle = throttle.wrote = now;
        if ((now === 0) !== (was === 0) || (now === 1 && was < 1)) pulse('left', 0.4, 25);   // a click at zero and at full
      }
    },
    release() { for (const P of [stick, throttle]) P.held = P.near = false; },
  };
  return api;
}
