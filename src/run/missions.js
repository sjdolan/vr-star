// ---------------------------------------------------------------------------
// missions.js - turns a map node into a lobby the launch screen can fly (the existing skirmish, with a purpose).
//
//   missionSpec(kind, ship, sector) -> { kind, label, blurb, bonus, map, lobby: { ffa, slots[10] } }
// Slot 0 is you (team 1); allies are team 1, foes team 2. Lives come from CONFIG.run (you get one: death ends the run).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

export function missionDef(kind) { return CONFIG.run.missions[kind]; }

export function missionSpec(kind, ship, sectorDef) {
  const R = CONFIG.run, M = R.missions[kind], N = CONFIG.lobby.maxPilots;
  const slots = [{ on: true, ship, team: 1, pilot: 'ace', lives: R.playerLives }];
  for (const [s, pilot] of M.allies) slots.push({ on: true, ship: s, team: 1, pilot, lives: R.allyLives });
  for (const [s, pilot, lives] of M.foes) slots.push({ on: true, ship: s, team: 2, pilot, lives: lives || R.enemyLives });
  while (slots.length < N) slots.push({ on: false, ship: 'talon', team: 2, pilot: 'ace' });
  return { kind, label: M.label, blurb: M.blurb, bonus: M.bonus, elite: !!M.elite, boss: !!M.boss, map: sectorDef.map, lobby: { ffa: false, slots } };
}
