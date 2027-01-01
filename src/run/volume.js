// ---------------------------------------------------------------------------
// volume.js - harder runs (design doc phase 7d). A run is played at a VOLUME: 6 is normal, each one above it adds a change
// (CONFIG.run.volume.levels) and keeps those before it. Winning at the Core opens the next one (run/career.js keeps that);
// volume 8 also needs the scan of the Oratorio (run/oratorio.js).
//
//   volumeRules(v)          every change that counts at volume v, in one object: { foeLevels, foeSectors, shopLess, price, tempo, bossWave, noRepair, aceAlways }
//   loudSector(sector, i, v)   the sector (CONFIG.run.sectors[i]) as it is flown at that volume
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

const V = CONFIG.run.volume;
export const VOLUME_MAX = V.levels[V.levels.length - 1].at;
export const volumeText = (v) => (V.levels.find((l) => l.at === v) || { text: 'a normal run' }).text;
export const volumeRules = (v) => Object.assign({ foeLevels: 0, foeSectors: 0, shopLess: 0, price: 1, tempo: 1, bossWave: null, noRepair: false, aceAlways: false }, ...V.levels.filter((l) => l.at <= v));

export function loudSector(sector, i, v) {
  const r = volumeRules(v), up = i < r.foeSectors ? r.foeLevels : 0;
  if (!up && !r.bossWave) return sector;
  return { ...sector, levels: sector.levels.map((l) => l + up), bossWave: r.bossWave };
}
