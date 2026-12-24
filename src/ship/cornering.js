// ---------------------------------------------------------------------------
// cornering.js - turn rate depends on engine speed.
// Crawling along at minimum throttle used to be the best way to win a close fight: the turn RATE was fixed,
// so the slower you flew the tighter your circle. Now a ship that is barely moving has weak control authority
// (it turns at CONFIG.cornering.slowMul of full rate); full rate comes back at the "corner speed", a share of
// its top speed without boost. So the best way to turn is to keep the engine up, not to stall.
// It goes by real speed, never throttle: a fast drift (engine cut) still turns at full rate; a slow one does not.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

// The slowest speed at which a ship has its full turn rate (so it flies its tightest circle there).
export function cornerSpeed(maxSpeed) {
  return CONFIG.cornering.cornerFrac * maxSpeed;
}

// Multiplier (slowMul..1) for the turn rate at this engine speed. Backwards counts the same as forwards.
export function turnMul(speed, minSpeed, maxSpeed) {
  const C = CONFIG.cornering;
  if (!C.enabled) return 1;
  // The AI's lowest cruising speed is above yours, so the slow end is capped: everyone turns by the same rule.
  const lo = Math.min(minSpeed, C.slowFrac * maxSpeed);
  const x = Math.max(0, Math.min(1, (Math.abs(speed) - lo) / Math.max(1, cornerSpeed(maxSpeed) - lo)));
  return C.slowMul + (1 - C.slowMul) * x * x * (3 - 2 * x);
}
