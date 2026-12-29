// ---------------------------------------------------------------------------
// places.js - where a campaign mission is flown. The run starts at the barren rim of the galaxy and heads for the core, so the
// places grow from ice, gas and dead rock to settled worlds, cities and megastructures. The lists: CONFIG.run.places.
//   placeFor(node, sectorDef, seed) -> a map id (src/maps.js). The same node of the same run is always flown in the same place,
//   and the nodes of a row are spread over the row's places, so choosing a mission is also choosing where to go.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { MAPS } from '../maps.js';

export function placeFor(node, sectorDef, seed = 0) {
  if (node.kind === 'boss') return sectorDef.bossMap || sectorDef.map;
  if (node.kind === 'trench') return 'fortress_' + sectorDef.faction;   // (its own map: a giant fortress station)
  const PL = CONFIG.run.places, rows = PL[sectorDef.id];
  if (!rows) return sectorDef.map;
  if (/^oratorio/.test(node.kind)) return 'core';   // (the only map with room for it: run/oratorio.js)
  let list = rows[Math.min(node.row || 0, rows.length - 1)].filter((id) => MAPS[id]);
  if (PL.planet.includes(node.kind)) { const over = (id) => ({ ...CONFIG.planet, ...MAPS[id].config.planet }).kind === 'planet'; list = list.filter(over); if (!list.length) list = PL.worlds; }
  if (PL.stations.kinds.includes(node.kind)) list = PL.stations[sectorDef.id] || PL.stations.choir;   // (only where there is a station)
  if (PL.long.includes(node.kind)) list = list.filter((id) => !MAPS[id].narrow);
  return list.length ? list[((node.col || 0) + (node.row || 0) + (seed % 6)) % list.length] : sectorDef.map;
}
