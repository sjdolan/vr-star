// ---------------------------------------------------------------------------
// codex.js - the CODEX: which enemy ships, bosses and aces you have beaten, kept between runs (design doc phase 7d).
// The Patchbay shows it (run/codexPage.js).
//
//   run.codex = {
//     pages       [{ id, label, col, entries: [{ key, type: 'ship' | 'boss' | 'ace', name, ship, faction, text, where, beaten, tough? }] }]   one page per faction (tough: a boss's share of its class's shields and hull)
//     found, total      entries filled in / in all
//     missionStart(), missionEnd() -> news lines, reload()
//   }
//   What is in it comes from the mission lists in CONFIG.run, so every entry can be met in a run (some only from Volume 10 on).
//   The aces' part is kept by run/people.js. The rest is saved in localStorage 'vrstar.codex': { v, beaten: { key: times } }.
//   Fields it does not know are kept; migrate, never wipe.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { missionDef, factionShip } from './missions.js';
import { loudSector, VOLUME_MAX } from './volume.js';
import { readSave, writeSave } from './saves.js';

const KEY = 'vrstar.codex', FACTIONS = ['syndicate', 'choir', 'authority'];
const shipKey = (faction, cls) => `${faction}:${cls}`, bossKey = (name) => `boss:${name}`;

const BOSS_TEXT = {
  'HONKY-TONK': 'The Fat Cat\'s own battleship. It keeps its distance and sends the Scats.',
  MAGNIFICAT: 'The Choir\'s battleship at the pulsar, guarded by the Descant.',
  MAESTOSO: 'Il Maestro\'s battleship. It holds the blockade, and never breaks step.',
  'THE AMEN': 'The Precentor\'s flagship. It reached the Core first. It wants every pulsar to keep one time: the Choir\'s.',
  'THE PRECENTOR': 'Leads the Choir, and flies a Chorister like nobody else.',
};
// (the big ships are the same hulls everywhere, with a name of their own in each faction)
const nameOf = (cls, faction) => CONFIG.factions[faction].names[cls] || CONFIG.classes.list[cls].label;

function contents() {   // every enemy the campaign can send at you, in the order the sectors bring them
  const pages = Object.fromEntries(FACTIONS.map((f) => [f, { ships: new Map(), bosses: new Map() }])), R = CONFIG.run, R2 = CONFIG.classes.list;
  const add = (sector, where) => {
    for (const kind of [...new Set(sector.kinds.flatMap((k) => R.rowKinds[k])), 'boss']) {
      for (const [s, , , o = {}] of missionDef(kind, sector).foes) {
        if (R2[s] && R2[s].fixed) continue;   // (a part of a station)
        const { ship, faction } = o.faction ? { ship: s, faction: o.faction } : factionShip(s, sector.faction);
        const [into, key] = o.role === 'boss' ? [pages[faction].bosses, o.name] : [pages[faction].ships, ship];
        if (!into.has(key)) into.set(key, { ship, where, tough: o.role === 'boss' ? o.scale || 1 : 1 });
      }
    }
  };
  for (const s of R.sectors) add(s, s.name);
  R.sectors.forEach((s, i) => add(loudSector(s, i, VOLUME_MAX), `the boss fights from Volume ${R.volume.levels.find((l) => l.bossWave).at}`));   // what only a loud run brings
  return pages;
}

export function createCodex(ctx, run) {
  const all = contents(), bossNames = FACTIONS.flatMap((f) => [...all[f].bosses.keys()]);
  const known = new Set(FACTIONS.flatMap((f) => [...[...all[f].ships.keys()].map((s) => shipKey(f, s)), ...[...all[f].bosses.keys()].map(bossKey)]));
  let data, tally = {};   // tally = beaten in the mission being flown
  function reload() {
    const d = readSave(KEY), o = d && typeof d === 'object' ? d : {}, b = o.beaten && typeof o.beaten === 'object' ? o.beaten : {};
    const was = b['boss:CHOIR FLAGSHIP'];   // (its name until 1 Jan 2027)
    if (Number.isFinite(was)) { b['boss:THE AMEN'] = (b['boss:THE AMEN'] || 0) + was; delete b['boss:CHOIR FLAGSHIP']; }
    data = { v: 1, ...o, beaten: Object.fromEntries(Object.entries(b).filter(([, n]) => Number.isFinite(n) && n > 0)) };
  }
  // Any enemy that goes down in one of your missions counts, whoever fired the last shot.
  ctx.entities.on('enemyDestroyed', ({ enemy: f }) => {
    if (!run.inMission || !f || f.aceId) return;
    const boss = bossNames.find((n) => f.name.endsWith(n));   // (in the fight the name has a class marker in front)
    const key = boss ? bossKey(boss) : shipKey(f.faction, f.cls);
    if (known.has(key)) tally[key] = (tally[key] || 0) + 1;
  });

  const codex = {
    reload,
    missionStart() { tally = {}; },
    missionEnd() {
      const fresh = Object.keys(tally).filter((k) => !data.beaten[k]);
      for (const [k, n] of Object.entries(tally)) data.beaten[k] = (data.beaten[k] || 0) + n;
      if (Object.keys(tally).length) writeSave(KEY, data);
      tally = {};
      return fresh.length ? [`new in the codex: ${codex.pages.flatMap((p) => p.entries).filter((e) => fresh.includes(e.key)).map((e) => e.name).join(', ')}`] : [];
    },
    get pages() {
      return FACTIONS.map((f) => {
        const F = CONFIG.factions[f], L = CONFIG.classes.list, n = (k) => data.beaten[k] || 0;
        const entries = [
          ...[...all[f].ships].map(([ship, e]) => ({ key: shipKey(f, ship), type: 'ship', name: nameOf(ship, f), ship, faction: f, text: L[ship].blurb, where: e.where, beaten: n(shipKey(f, ship)) })),
          ...[...all[f].bosses].map(([name, e]) => ({ key: bossKey(name), type: 'boss', name, ship: e.ship, faction: f, text: BOSS_TEXT[name] || '', where: e.where, tough: e.tough, beaten: n(bossKey(name)) })),
        ];
        if (f === 'choir') for (const a of run.people.known()) entries.push({ key: `ace:${a.id}`, type: 'ace', name: a.name, ship: CONFIG.run.people.aces.find((x) => x.id === a.id).ship, faction: f, text: `One of the Descant, the Choir's ace squadron.${a.habits.length ? ` Now with ${a.habits.join(' and ')}.` : ''}`, where: 'elite hunts, ace duels and the Choir\'s bosses', beaten: a.lost });
        return { id: f, label: F.short, col: '#' + F.badge.toString(16).padStart(6, '0'), entries };
      });
    },
    get total() { return codex.pages.reduce((a, p) => a + p.entries.length, 0); },
    get found() { return codex.pages.reduce((a, p) => a + p.entries.filter((e) => e.beaten).length, 0); },
  };
  reload();
  return codex;
}
