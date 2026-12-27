// ---------------------------------------------------------------------------
// defenses.js - shields + hull, shared by the player and the enemy.
//
// Damage drains the shields first; whatever is left over goes to the hull.
// Shields recharge slowly after a quiet spell. The hull never recharges.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

export function createDefenses(opts = CONFIG.defenses) {
  const d = {
    maxShield: opts.maxShield,
    maxHull: opts.maxHull,
    shield: opts.maxShield,
    hull: opts.maxHull,
    sinceHit: 999,
    floor: 0,                  // somebody else holds these shields up: they cannot fall below this, and nothing gets through (run/bossTricks.js)
    delayMul: 1, rateMul: 1,   // this ship's own recharge upgrades (run/items.js); CONFIG.defenses is shared by every ship

    // Returns what happened so callers can pick the right sound / effect.
    damage(amount) {
      d.sinceHit = 0;
      if (d.floor > 0) { d.shield = Math.max(Math.min(d.shield, d.floor), d.shield - amount); return { shieldHit: true, hullHit: false, shieldBroke: false, destroyed: false, held: d.shield <= d.floor }; }
      const wasUp = d.shield > 0;
      const soaked = Math.min(d.shield, amount);
      d.shield -= soaked;
      const rest = amount - soaked;
      if (rest > 0) d.hull = Math.max(0, d.hull - rest);
      return { shieldHit: soaked > 0, hullHit: rest > 0, shieldBroke: wasUp && d.shield <= 0, destroyed: d.hull <= 0 };
    },
    update(dt) {
      d.sinceHit += dt;
      if (d.sinceHit > opts.rechargeDelay * d.delayMul && d.hull > 0) {
        d.shield = Math.min(d.maxShield, d.shield + opts.rechargeRate * d.rateMul * dt);
      }
    },
    repair({ shield = 0, hull = 0 } = {}) {
      d.shield = Math.min(d.maxShield, d.shield + shield);
      d.hull = Math.min(d.maxHull, d.hull + hull);
    },
    reset() { d.shield = d.maxShield; d.hull = d.maxHull; d.sinceHit = 999; d.floor = 0; },
    get shieldFraction() { return d.shield / d.maxShield; },
    get hullFraction() { return d.hull / d.maxHull; },
  };
  return d;
}
