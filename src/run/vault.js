// ---------------------------------------------------------------------------
// vault.js - the ships in STORAGE: what a pilot keeps between runs (design doc phase 7, the starting hangar).
//
//   At the end of each sector you can retire and store ONE of your ships, with its upgrades. When a new run starts you choose
//   which stored ships to take. However the run ends, the ones that survived come home with the upgrades they have by then; one that
//   was shot down (or traded in) is gone. Storage has the same places as a fleet (CONFIG.run.fleet.slots); a ship that is out keeps its place.
//   Saved apart from the run (localStorage 'vrstar.vault'): { v, nextId, ships: [{ id, ship, items, out }] } (out = away on a run).
//   A later version should migrate this, never wipe it. Fields it does not know are kept.
//   In the run, a fleet ship that came from storage carries `vault`: its id here.
//
//   run.vault = { ships, inSlot(ship), full(ship), add(ship, items, replaceId), take(ids), home(id, items), remove(id), recall() }
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { cleanItems } from './items.js';

const KEY = 'vrstar.vault';

export function createVault(run) {
  let data = { v: 1, nextId: 1, ships: [] };
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && Array.isArray(d.ships)) {
      data = { ...d, nextId: Number.isInteger(d.nextId) ? d.nextId : 1, ships: d.ships.filter((s) => s && CONFIG.run.fleet.ships[s.ship]).map((s) => ({ ...s, items: cleanItems(s.items) })) };
    }
  } catch (e) { /* storage blocked or damaged: start empty */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage blocked */ } };
  const vault = {
    get ships() { return data.ships; },
    inSlot: (ship) => data.ships.filter((s) => run.slotOf(s.ship) === run.slotOf(ship)),
    full: (ship) => vault.inSlot(ship).length >= run.slotOf(ship).max,
    // Store a ship (repaired). No place left for it: `replaceId` names the stored ship (same slot) it replaces. False = nothing changed.
    add(ship, items, replaceId = null) {
      let at = data.ships.length;
      if (vault.full(ship)) at = data.ships.findIndex((s) => s.id === replaceId && run.slotOf(s.ship) === run.slotOf(ship));
      if (at < 0) return false;
      data.ships[at] = { id: 'v' + data.nextId++, ship, items: { ...items } };
      save(); return true;
    },
    // Take ships out for a run, in the order asked for.
    take(ids) {
      const out = ids.map((id) => data.ships.find((s) => s.id === id)).filter(Boolean);
      for (const s of out) s.out = true;
      save(); return out;
    },
    // A ship is back from a run, with the upgrades it has now.
    home(id, items) { const s = data.ships.find((x) => x.id === id); if (s) { s.items = { ...items }; delete s.out; save(); } },
    remove(id) { data.ships = data.ships.filter((s) => s.id !== id); save(); },
    // A new run starts: nobody can still be away (a run whose save was lost gives its ships back as they left).
    recall() { for (const s of data.ships) delete s.out; save(); },
  };
  return vault;
}
