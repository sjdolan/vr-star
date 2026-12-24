// ---------------------------------------------------------------------------
// throttle.js - moves the throttle for every kind of controls (Quest, keyboard, Xbox pad).
// The throttle runs from -CONFIG.flight.reverseMax (full reverse) through 0 (stop) to 1 (full ahead). It catches at 0 for a moment
// (throttleCatch seconds) on the way through, so pulling right back still stops you; keep pulling, or let go and pull again, for reverse.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

// push = how fast the stick or keys move it (per second, - = back).
export function stepThrottle(controls, push, dt) {
  const F = CONFIG.flight, was = controls.throttle, dir = Math.sign(push), held = controls.throttleHold;
  if (held && held.dir === dir && was === 0) {
    held.t -= dt;
    if (held.t > 0) return;
  }
  controls.throttleHold = null;
  let t = Math.max(-F.reverseMax, Math.min(1, was + push * dt));
  if ((was > 0 && t <= 0) || (was < 0 && t >= 0)) { t = 0; controls.throttleHold = { dir, t: F.throttleCatch }; }
  controls.throttle = t;
}
