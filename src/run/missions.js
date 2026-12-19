// ---------------------------------------------------------------------------
// missions.js - turns a map node into a lobby the launch screen can fly (the existing skirmish, with a purpose).
//
//   missionSpec(kind, ship, sector) -> { kind, label, blurb, bonus, map, lobby: { ffa, slots[10] } }
// Slot 0 is you (team 1); allies are team 1, foes team 2. Lives come from CONFIG.run (you get one: death ends the run).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

// Campaign foe level 1-5 (CONFIG.difficulty): by the row on the sector map, plus a bonus for elite hunts and bosses.
export function difficultyFor(kind, row) {
  const D = CONFIG.difficulty, rows = D.runRows;
  const t = rows[Math.min(row, rows.length - 1)] + ((D.runBonus || {})[kind] || 0);
  return Math.max(1, Math.min(D.levels.length, t));
}

export function missionDef(kind) { return CONFIG.run.missions[kind]; }

// A pilot entry is [ship, personality, lives?, opts?]; opts = { hold: 'wave', scale: 0.4, level: +1, paint, cargo, role }:
//   hold   the ship is not there at the start: the mission script brings it in later (run/objectives.js)
//   scale  a share of the class's shields + hull (a crippled destroyer in sector 1)
//   level  added to the foe level
//   paint  a faction paint (CONFIG.paints) for a reskinnable ship (the freighter); cargo = what a freighter carries (CONFIG.run.cargo)
//   role   a job in the mission script ('scavenger', 'rescued', ...: run/objectives.js)
// Threat budget: the mission's own `scaleBySector` list (if any) gives that share of shields + hull for a foe by sector.
export function missionSpec(kind, ship, sectorDef, row = 0, sectorIdx = 0) {
  const R = CONFIG.run, M = R.missions[kind], N = CONFIG.lobby.maxPilots;
  const slots = [{ on: true, ship, team: 1, pilot: 'ace', lives: R.playerLives }];
  for (const [s, pilot, lives, o = {}] of M.allies) slots.push({ on: true, ship: s, team: 1, pilot, lives: lives || R.allyLives, hold: o.hold, scale: o.scale, paint: o.paint, cargo: o.cargo, role: o.role });
  const foeLevel = difficultyFor(kind, row);
  const bySector = M.scaleBySector ? M.scaleBySector[Math.min(sectorIdx, M.scaleBySector.length - 1)] : 0;
  for (const [s, pilot, lives, o = {}] of M.foes) slots.push({ on: true, ship: s, team: 2, pilot, lives: lives || R.enemyLives, level: Math.max(1, Math.min(CONFIG.difficulty.levels.length, foeLevel + (o.level || 0))), hold: o.hold, speed: o.speed, scale: o.scale || (o.strike ? bySector : 0), paint: o.paint, cargo: o.cargo, role: o.role });
  while (slots.length < N) slots.push({ on: false, ship: 'talon', team: 2, pilot: 'ace' });
  return { kind, label: M.label, blurb: M.blurb, bonus: M.bonus, elite: !!M.elite, boss: !!M.boss, map: sectorDef.map, level: foeLevel, script: M.script ? { ...M.script, sectorIdx, row } : null, roles: M.roles || null, lobby: { ffa: false, slots } };
}
