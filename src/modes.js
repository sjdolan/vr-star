// ---------------------------------------------------------------------------
// modes.js - which ships take part in a sortie.
//
//   ctx.applyMode('duel' | 'team' | 'ffa')  (called by the launch screen when you launch)
//     - switches the chosen AI fighters on (with their team and name) and the rest off
//     - rebuilds ctx.ships, the list every AI and every bolt checks: the player plus the active fighters
//   The recipes are in CONFIG.modes. A ship's `team` decides who it may shoot: never its own team.
// ---------------------------------------------------------------------------
import { CONFIG } from './config.js';

export function createModes(ctx) {
  const M = CONFIG.modes;
  ctx.ships = [ctx.player];
  // shipKey: what you fly. Choosing the corvette swaps in the mode's rosterCorvette (an enemy corvette, Talon escorts), see config.
  ctx.applyMode = (key, shipKey) => {
    const mode = M.list[key] || M.list[M.default];
    for (const f of ctx.fighters.all) f.configure(null);
    for (const r of (shipKey === 'corvette' && mode.rosterCorvette) || mode.roster) {
      const f = r.slot === 'ally' ? ctx.fighters.ally : ctx.fighters.foes[r.slot];
      f.configure({ team: r.team, name: r.name, cls: r.cls });
    }
    ctx.ships = [ctx.player, ...ctx.fighters.all.filter((f) => f.active)];
    return mode;
  };
  return {
    keys: Object.keys(M.list),
    label: (key) => M.list[key].label,
    blurb: (key, shipKey) => (shipKey === 'corvette' && M.list[key].blurbCorvette) || M.list[key].blurb,
  };
}
