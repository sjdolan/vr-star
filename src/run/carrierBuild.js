// ---------------------------------------------------------------------------
// carrierBuild.js - building the LOOP STATION, the Collective's own carrier, over a run (CONFIG.run.loopStation). Needs the scan of the Oratorio, and volume 8 or louder.
//
//   run.data.carrier = { parts: ['engine', ...], extras: { stock: 1, ... } }, or null in a run that builds none
//   parts    one from each of the first three sector bosses, so it is always whole at the Core
//   extras   from marked missions on the map (node.haul = an id of EXTRAS): after a win it lies among the upgrades, and you take one of them: for your ship, or for the carrier
//   run.carrier()  what it is worth now: { parts, whole, stock, guests: [{ faction, n }], dome (x their usual health), refill (seconds for a new fighter) }, or null
// The page that shows it: carrierPage.js.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

const C = CONFIG.run.loopStation, R = CONFIG.run;
const sum = (list, n) => list.slice(0, n).reduce((a, b) => a + b, 0);
export const PARTS = {
  engine: { name: 'THE ENGINE', does: 'so it can jump to the core' },
  domes: { name: 'THE SHIELD DOMES', does: 'so it survives the big guns' },
  guns: { name: 'THE BIG GUNS', does: 'so it can break the Oratorio\'s shields' },
};
export const EXTRAS = {
  stock: { name: 'MORE FIGHTERS', text: (l) => `${C.stock.add[l - 1]} more fighters in its launch bays` },
  domes: { name: 'THICKER DOMES', text: (l) => `its shield domes take ${Math.round(C.domes.add[l - 1] * 100)}% more damage` },
  refill: { name: 'FASTER WORKSHOPS', text: (l) => `it builds a new fighter every ${C.refill.base - sum(C.refill.add, l)} seconds, not ${C.refill.base - sum(C.refill.add, l - 1)}` },
};
export const EXTRA_IDS = Object.keys(EXTRAS), PART_IDS = Object.keys(PARTS);
export const maxExtra = (id) => C[id].add.length;

export const startsCarrier = (oratorio, volume) => (C.on && oratorio === 2 && volume >= C.fromVolume ? { parts: [], extras: {} } : null);
export const partOf = (sector) => C.parts[sector.id] || null;

// Marks some of a new sector's missions, each in a row of its own, and never the whole of it: you can always go another way
export function markSector(sector, def, rand, first) {
  const rows = sector.rows.map((row) => row.filter((n) => n.kind !== 'boss' && R.missions[n.kind])).filter((row) => row.length);
  for (let k = 0; k < (C.marks[def.id] || 0) && rows.length; k++) rand.pick(rows.splice(rand.int(rows.length), 1)[0]).haul = EXTRA_IDS[(first + k) % EXTRA_IDS.length];
}

export function addCarrier(run) {
  const level = (id) => ((run.data.carrier || {}).extras || {})[id] || 0;
  const open = (id) => !!run.data.carrier && level(id) < maxExtra(id);
  run.extraLevel = level;
  // what you would find at a marked stop: its own extra, or another one if you have all of that already (null = nothing)
  run.haulOf = (node) => (node && node.haul && run.data.carrier ? [node.haul, ...EXTRA_IDS].find(open) || null : null);
  run.fitCarrier = (id) => { if (!EXTRAS[id] || !open(id)) return false; const c = run.data.carrier; c.extras = { ...c.extras, [id]: level(id) + 1 }; return true; };
  run.carrier = () => {
    const c = run.data && run.data.carrier; if (!c) return null;
    const st = run.data.standing || {}, guests = ['authority', 'syndicate'].map((faction) => ({ faction, n: Math.min(C.guests, Math.max(0, Math.floor(st[faction] || 0))) })).filter((e) => e.n);
    return { parts: c.parts, whole: PART_IDS.every((p) => c.parts.includes(p)), stock: C.stock.base + sum(C.stock.add, level('stock')), guests, dome: 1 + sum(C.domes.add, level('domes')), refill: C.refill.base - sum(C.refill.add, level('refill')) };
  };
}
