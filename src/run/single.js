// ---------------------------------------------------------------------------
// single.js - SINGLE MISSION (title screen): fly any campaign mission straight away, with any fleet. Mostly for trying missions out.
//
//   A setup is { kind, sector, volume, place, upgrades, fleet }:
//     kind      a mission of CONFIG.run.missions, or 'boss' (the sector's own boss)
//     sector    0-3: whose ships you meet, and how good their pilots are
//     volume    6 to 11, as for a run (run/volume.js), all of them open here. At the last sector's boss it also picks what the Oratorio does: chapterAt()
//     place     a map id, or null = any place that sector would fly it in
//     upgrades  index into UPGRADES
//     fleet     six ship classes: yours first, then the wingmen (null = nobody)
//   loadSetup() / saveSetup(setup)     remembered in localStorage 'vrstar.single'
//   singleData(setup) -> { data, node }  a throwaway run for run.js (data.trial = true: nothing in it is ever saved)
// The screen is run/singleScreen.js.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { missionDef } from './missions.js';
import { placeFor } from './places.js';
import { ITEM_IDS, fits, maxLevel } from './items.js';
import { RELIC_IDS } from './relics.js';
import { readSave, writeSave } from './saves.js';
import { volumeRules, VOLUME_MAX } from './volume.js';
import { PART_IDS } from './carrierBuild.js';

const R = CONFIG.run, KEY = 'vrstar.single';
export const KINDS = ['patrol', 'skirmish', 'ambush', 'elite', 'aceduel', 'crossfire', 'bomber', 'holdline', 'strike', 'hardpoints', 'trench', 'escort', 'raid', 'rescue', 'salvage', 'mining', 'timetrial', 'asteroidrun', 'dive', 'sosPilot', 'sosShip', 'sosTrap', 'evDerelict', 'evFavour', 'evSound', 'boss', 'oratorio1', 'oratorio2', 'oratorio3'];
const LABELS = { sosPilot: 'DISTRESS: PILOT', sosShip: 'DISTRESS: FREIGHTER', sosTrap: 'DISTRESS: TRAP', evFavour: 'OLD SCORES', boss: 'SECTOR BOSS', oratorio1: 'CARRIER: ESCAPE', oratorio2: 'CARRIER: SCAN', oratorio3: 'CARRIER: SHOWDOWN' };
export const kindLabel = (kind) => LABELS[kind] || R.missions[kind].label;
export const SHIPS = Object.keys(R.fleet.ships);

const TYPICAL = ['shieldcap', 'armour', 'heavycells', 'nozzles'];   // about what a run has fitted to a ship half-way
export const UPGRADES = [
  { label: 'NONE', items: () => ({}) },
  { label: 'TYPICAL', items: () => Object.fromEntries(TYPICAL.map((id) => [id, 1])) },
  { label: 'EVERYTHING', items: (ship) => Object.fromEntries(ITEM_IDS.filter((id) => id !== 'glasscannon' && fits(id, ship)).map((id) => [id, maxLevel(id)])), relics: Object.fromEntries(RELIC_IDS.map((id) => [id, true])) },   // (the glass cannon costs you half your shields)
];

// The first row of the sector's map that can hold this mission (it sets the enemy pilots' level), or the middle one if none does
export function rowFor(kind, sectorIdx) {
  const sec = R.sectors[sectorIdx];
  if (kind === 'boss') return sec.rows;
  const at = sec.kinds.findIndex((k) => R.rowKinds[k].includes(kind));
  return at >= 0 ? at : Math.floor((sec.kinds.length - 1) / 2);
}
// Every map this sector could fly the mission in
export function placesOf(kind, sectorIdx) {
  const sec = R.sectors[sectorIdx], out = new Set();
  for (let row = 0; row < sec.rows; row++) for (let col = 0; col < 6; col++) out.add(placeFor({ kind, row, col }, sec));
  return [...out];
}

export const VOLUMES = Array.from({ length: VOLUME_MAX - R.volume.base + 1 }, (_, i) => R.volume.base + i);
// What the Oratorio does after the last boss at this volume, as in a campaign where every volume before it was finished: you meet it, you scan it, and from then on you bring a carrier of your own
export const chapterAt = (v) => (v < R.oratorio.scanVolume ? 'escape' : v === R.oratorio.scanVolume ? 'scan' : 'showdown');
// What this volume changes in this mission (traders, prices and repairs do not count here)
export function volumeNotes({ kind, sector, volume }) {
  const r = volumeRules(volume), M = missionDef(kind, R.sectors[sector]), out = [];
  if (sector < r.foeSectors && M.foes.length) out.push('enemy pilots are a level better');
  if (r.tempo > 1) out.push(`the song plays ${Math.round((r.tempo - 1) * 100)}% faster`);
  if (r.bossWave && kind === 'boss') out.push('one more wave, with a gunboat');
  if (r.aceAlways && M.elite && !M.solo) out.push('an ace is always there');
  return out;
}

const clean = (s) => {
  const o = s && typeof s === 'object' ? s : {}, within = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0), list = Array.isArray(o.fleet) ? o.fleet : ['talon'];
  const out = { kind: KINDS.includes(o.kind) ? o.kind : 'skirmish', sector: within(o.sector, R.sectors.length), volume: VOLUMES.includes(o.volume) ? o.volume : R.volume.base, place: o.place || null, upgrades: within(o.upgrades, UPGRADES.length),
    fleet: Array.from({ length: R.fleet.squad }, (_, i) => (SHIPS.includes(list[i]) ? list[i] : i ? null : 'talon')) };
  if (!placesOf(out.kind, out.sector).includes(out.place)) out.place = null;
  return out;
};
export const loadSetup = () => clean(readSave(KEY));
export const saveSetup = (s) => writeSave(KEY, s);

export function singleData(setup) {
  const s = clean(setup), sec = R.sectors[s.sector], seed = (Math.random() * 4294967296) >>> 0;
  const node = { id: 'single', kind: s.kind, row: rowFor(s.kind, s.sector), col: 0, next: [] };
  if (s.kind === 'sosShip') node.caller = ['authority', 'syndicate'].find((f) => f !== sec.faction);   // (whoever calls is not the sector's owner)
  const fleet = s.fleet.filter(Boolean).map((ship, i) => ({ id: `f${i + 1}`, ship, hull: 1, items: UPGRADES[s.upgrades].items(ship) }));
  return { node, data: { trial: true, place: s.place, seed, rs: 1, sectorIdx: s.sector, sector: { rows: [[node]] }, current: null, ship: fleet[0].ship, fleet, flag: 'f1', money: 0, hullFrac: 1, over: false, pending: null, relics: UPGRADES[s.upgrades].relics || {},
    volume: s.volume, carrier: { parts: PART_IDS, extras: { stock: 1, domes: 1, refill: 1 } },   // (your own carrier, as a run would typically have built it)
    standing: { authority: 0, syndicate: 0 }, acesOut: [], story: [], flags: {}, sectorWins: 0, stats: { missions: 0, kills: 0, hits: 0, onBeat: 0, perfect: 0, earned: 0 } } };
}
export const fliesAlone = (setup) => !!missionDef(setup.kind, R.sectors[setup.sector]).solo;
