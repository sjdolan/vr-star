// ---------------------------------------------------------------------------
// cornering.js - turn rate depends on engine speed.
// Crawling along at minimum throttle used to be the best way to win a close fight: the turn RATE was fixed,
// so the slower you flew the tighter your circle. Now a ship that is barely moving has weak control authority
// (it turns at CONFIG.cornering.slowMul of full rate); full rate comes back at the "corner speed", a share of
// the way from minimum to maximum speed. So the best way to turn is to keep the engine up, not to stall.
// It goes by real speed, never throttle: a fast drift (engine cut) still turns at full rate; a slow one does not.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

// The speed at which a ship turns best.
export function cornerSpeed(minSpeed, maxSpeed) {
  return minSpeed + CONFIG.cornering.cornerFrac * (maxSpeed - minSpeed);
}

// Multiplier (slowMul..1) for the turn rate at this engine speed. Backwards counts the same as forwards.
export function turnMul(speed, minSpeed, maxSpeed) {
  const C = CONFIG.cornering;
  if (!C.enabled) return 1;
  const span = cornerSpeed(minSpeed, maxSpeed) - minSpeed;
  if (span < 1) return 1;
  const x = Math.max(0, Math.min(1, (Math.abs(speed) - minSpeed) / span));
  return C.slowMul + (1 - C.slowMul) * x * x * (3 - 2 * x);
}
