// ---------------------------------------------------------------------------
// difficulty.js - how good an AI pilot is. Every AI card has a level 1-5 (CONFIG.difficulty.levels); level 3 is the AI exactly as tuned.
//   ctx.difficulty.vals(level) -> multipliers { beat, aim, lead, dmg, turn, speed }
//     beat  - chance to fire on a beat it has a shot on (x CONFIG.rhythm.aiFireChance, capped at 1)
//     aim   - size of the aiming wobble (x enemy.aimErrorDeg and ai.gimbalErrorDeg; bigger = sloppier)
//     lead  - how well it leads your ship (x enemy.leadAccuracy, capped at 1)
//     dmg   - damage of its bolts (x rhythm.aiDamageMult)
//     turn  - turn rate (x enemy.turnRate)
//     speed - ship speed (x the speed it would choose)
// ---------------------------------------------------------------------------
import { CONFIG } from './config.js';

export function createDifficulty() {
  const D = CONFIG.difficulty;
  const clampLevel = (l) => Math.max(1, Math.min(D.levels.length, Math.round(+l) || D.default));
  return {
    levels: D.levels.length,
    clamp: clampLevel,
    vals: (level) => D.levels[clampLevel(level) - 1],
  };
}
