// ---------------------------------------------------------------------------
// buildShip.js - builds the 3D model of any ship class: the one place that knows which builder makes what.
// Used by the AI fighters (fighter.js) and the campaign hangar's ship pictures (run/shipPicture.js).
//
//   buildShipModel(cls, { ally, color, faction, paint }) -> { root, body, hullMats, turrets? }
//     ally = on your side (its look and colours)   color = its light / bolt colour
//     faction = whose ship (null = the Collective)   paint = a freighter's paint
// ---------------------------------------------------------------------------
import { hasFactionModel, buildFactionShip } from './factionModels.js';
import { buildTalon, buildSabre, buildKestrel, buildBassDrop } from './shipModels.js';
import { buildCorvette } from './corvetteModel.js';
import { buildDestroyer } from './destroyerModels.js';
import { buildFreighter } from './freighterModel.js';
import { buildStationPart } from './stationParts.js';
import { CONFIG } from '../config.js';

export function buildShipModel(cls, { ally = false, color, faction = null, paint = null }) {
  const side = ally ? 'ally' : 'foe';
  if (hasFactionModel(cls)) return buildFactionShip(cls, color);   // a faction's own fighter or gunboat
  if ((CONFIG.classes.list[cls] || {}).fixed) return buildStationPart(cls, color, faction);
  if (cls === 'freighter') return buildFreighter(paint || faction || (ally ? 'collective' : 'syndicate'), color);
  if (cls === 'lance' || cls === 'bastion') return buildDestroyer(cls, side, color, faction);
  if (cls === 'corvette') return buildCorvette(side, color, faction);
  if (cls === 'kestrel') return buildKestrel(color);
  if (cls === 'bassdrop') return buildBassDrop(color);
  return ally ? buildSabre() : buildTalon(color);
}
