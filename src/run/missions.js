// ---------------------------------------------------------------------------
// missions.js - turns a map node into a lobby the launch screen can fly (the existing skirmish, with a purpose).
//
//   missionSpec(kind, ship, sector, row, sectorIdx, standing) -> { kind, key, label, blurb, bonus, map, track, owner, defectors, lobby: { ffa, slots[CONFIG.run.maxShips] } }
// Slot 0 is you (team 1); allies are team 1, foes team 2 (crossfire: two fleets, and you between them). Lives come from CONFIG.run (you get one: death ends the run).
// ---------------------------------------------------------------------------
import { CONFIG, plainNames, baseClass } from '../config.js';

// Campaign foe level 1-5 (CONFIG.difficulty): the sector's level for that row (sectorDef.levels), plus a bonus for elite hunts, aces and bosses.
export function difficultyFor(kind, row, sectorDef = null) {
  const D = CONFIG.difficulty, rows = (sectorDef && sectorDef.levels) || D.runRows;
  const t = rows[Math.min(row, rows.length - 1)] + ((D.runBonus || {})[kind] || 0);
  return Math.max(1, Math.min(D.levels.length, t));
}

// How dangerous the whole mission is, 1-5, for the campaign map: the mission's own `danger`, one less where its `easy` version is flown,
// one more once the enemy pilots are VETERAN or better.
export function dangerFor(kind, row, sectorDef = null) {
  const base = CONFIG.run.missions[missionKey(kind, sectorDef)], M = missionDef(kind, sectorDef);
  const d = base.danger - (base.easy && M !== base ? 1 : 0) + (M.foes.length && difficultyFor(kind, row, sectorDef) >= 3 ? 1 : 0);
  return Math.max(1, Math.min(CONFIG.difficulty.danger.length, d));
}

// The mission a node flies: a boss node flies its sector's own boss (CONFIG.run.sectors[i].boss)
export const missionKey = (kind, sectorDef) => (kind === 'boss' && sectorDef && sectorDef.boss ? sectorDef.boss : kind);
// In a sector marked `easy` (the first) a mission's own `easy` block, if it has one, replaces those parts of it (fewer foes, usually).
export function missionDef(kind, sectorDef = null) {
  const M = CONFIG.run.missions[missionKey(kind, sectorDef)];
  if (M && M.boss && sectorDef && sectorDef.bossWave) return louderBoss(M, sectorDef);
  const D = M && M.easy && sectorDef && sectorDef.easy ? { ...M, ...M.easy } : M;
  if (!D || !/\{damaged\}/.test(D.info || '')) return D;
  const share = (D.scaleBySector || [])[CONFIG.run.sectors.findIndex((s) => sectorDef && s.id === sectorDef.id)] ?? 1;   // (its strength in this sector: said only where it is less than all of it)
  return { ...D, info: D.info.replace('{damaged}', share < 1 ? ' (already damaged)' : '') };
}
// Volume 10 and up (run/volume.js): the boss launches one more wave after its own last one.
function louderBoss(M, sectorDef) {
  const B = sectorDef.bossWave, waves = M.script.waves, last = Math.max(...waves.map((w) => w.at));
  const foes = B.foes.map((s) => [s === 'gunboat' ? B.gunboats[sectorDef.faction] : s, 'ace', null, { hold: 'encore' }]);
  return { ...M, info: `${M.info}, and one more wave`, foes: [...M.foes, ...foes], script: { ...M.script, waves: [...waves, { group: 'encore', at: last + B.after, from: 'boss', msg: B.msg }] } };
}

// --- Faction-owned sectors (phase 5b): the mission lists are written with Collective ships; in a faction's sector each foe
// becomes that faction's ship of the same class (ARP -> SCAT / STACCATO / CANTOR, ...), and the shared big ships take its paint.
export function factionShip(ship, faction) {
  if (!faction || faction === 'collective') return { ship, faction: null };
  const L = CONFIG.classes.list, F = CONFIG.factions[faction];
  const own = (F.ships || []).find((k) => L[k] && L[k].base === ship);
  if (own) return { ship: own, faction };
  return { ship, faction };   // corvette, destroyers, freighter: the same hull in the faction's colours
}
// The ship names in a mission's text, with their class markers; in a faction's sector the Collective names become the owner's.
// One pass, so a name that was swapped in is not looked at again.
export function factionText(str, faction) {
  if (!str) return str;
  const names = { ...plainNames };
  if (faction && faction !== 'collective') {
    const L = CONFIG.classes.list, F = CONFIG.factions[faction];
    const nameOf = (base) => { const k = (F.ships || []).find((x) => L[x] && L[x].base === base); return k ? L[k].label : null; };
    const swaps = { 'BASS DROP': nameOf('bassdrop'), SAWTOOTH: nameOf('talon'), ARP: nameOf('kestrel'), LANCE: F.names.lance, BOOTLEG: (CONFIG.paints[faction] || {}).name };
    for (const [a, b] of Object.entries(swaps)) if (b) names[a] = b;
  }
  return str.replace(new RegExp(`\\b(${Object.keys(names).join('|')})\\b`, 'g'), (n) => names[n]);
}

// Your standing with the owner of a sector's boss (0 if it is bad, or an enemy for good), and each of its escorts' chance to defect with it.
const goodWith = (sectorDef, standing) => (sectorDef && sectorDef.faction && sectorDef.faction !== 'choir' ? Math.max(0, (standing || {})[sectorDef.faction] || 0) : 0);
export function defectChance(good) {
  const T = CONFIG.run.standing.defect, i = Math.min(T.length - 1, Math.floor(good)), j = Math.min(T.length - 1, i + 1);
  return T[i] + (T[j] - T[i]) * Math.min(1, good - i);
}
// What your standing does at this sector's boss, in words for the map and the mission cover ('' = nothing).
export function bossStandingText(sectorDef, standing) {
  const good = goodWith(sectorDef, standing); if (!good) return '';
  const fewer = Math.floor(good / CONFIG.run.standing.dropPerPoints);
  return `${CONFIG.factions[sectorDef.faction].short} standing +${good}: ${fewer ? `${fewer} fewer escort${fewer > 1 ? 's' : ''}, and ` : ''}each may defect to you (${Math.round(100 * defectChance(good))}% chance)`;
}

// The factions that may send help to this sector's boss fight, and how likely each is per roll (CONFIG.run.standing.bossHelp).
export function bossHelpers(sectorDef, sectorIdx, standing) {
  const H = CONFIG.run.standing.bossHelp;
  if (!standing || sectorIdx + 1 < H.from) return [];
  return ['authority', 'syndicate'].filter((f) => f !== (sectorDef && sectorDef.faction))
    .map((faction) => { const i = Math.max(0, Math.min(H.chance.length - 1, Math.floor(standing[faction] || 0))); return { faction, chance: (H.easier[faction] || [])[i] ?? H.chance[i] }; }).filter((h) => h.chance > 0);
}
export function bossHelpText(sectorDef, sectorIdx, standing) {
  const hs = bossHelpers(sectorDef, sectorIdx, standing);
  return hs.length ? `May send you help, once each: ${hs.map((h) => `${CONFIG.factions[h.faction].short} (${Math.round(100 * h.chance)}%)`).join(', ')}` : '';
}

// Who jumps in to help with the scan of the Oratorio (run/oratorio.js; CONFIG.run.oratorio.scan.help): { faction (null = The Patch and Collective command), ships, slots }.
// pilots = the wingmen who wait at the Patchbay: they come first, in their own ships. Nobody of these is yours, so nobody is lost for good.
export const reliefFaction = (standing, H = CONFIG.run.oratorio.scan.help) => ['authority', 'syndicate'].filter((f) => ((standing && standing[f]) || 0) >= H.standing).sort((a, b) => standing[b] - standing[a])[0] || null;
export function scanRelief(standing, pilots = [], makePilot = () => ({ name: 'PATCH' })) {
  const H = CONFIG.run.oratorio.scan.help, L = CONFIG.classes.list;
  const faction = reliefFaction(standing);
  const slot = (ship, fac, name) => ({ on: true, ship, faction: fac || undefined, team: 1, pilot: 'ace', lives: 1, level: H.level, defector: true, hold: 'relief', name });
  const slots = [faction ? slot(H.gunboats[faction], faction, `${CONFIG.factions[faction].short} GUNBOAT`) : slot('corvette', null, 'PATCHBAY')];   // (the big one first)
  const mates = pilots.filter((w) => L[w.ship] && shipCount(w.ship) === 1);
  for (let i = 0; i < H.fighters; i++) {
    if (faction) { const x = factionShip('talon', faction); slots.push(slot(x.ship, x.faction, `${CONFIG.factions[faction].short} RELIEF ${i + 1}`)); } else slots.push(slot(mates[i] ? mates[i].ship : 'talon', null, (mates[i] || makePilot()).name));
  }
  return { faction, ships: slots.length, slots };
}

// How many ships one counts for when the sides of a boss fight are compared (CONFIG.run.bossLaunch.counts; the boss itself is always 1)
export const shipCount = (cls, role = '') => (role === 'boss' ? 1 : CONFIG.run.bossLaunch.counts[(CONFIG.classes.list[cls] || {}).gunboat ? 'corvette' : baseClass(cls)] || 1);

// How many ships a faction sends when the enemy has `room` more ships than your side (0 = they do not come yet): never past even numbers.
export function helpShips(room, h, rnd = Math.random) {
  const most = Math.min(h.ships, room);
  let n = most > 0 ? 1 : 0;
  for (let i = 1; i < most; i++) if (rnd() < h.chance) n++;
  return n;
}

// How many ships of your squad fly: you, your own ships and wingmen, and the one the mission lends you (not the ship you protect, or rescue).
const squadSize = (slots) => slots.filter((s, i) => i === 0 || (s.on && s.team === 1 && !s.hold && !s.role && (s.own || (!s.paint && (s.ship === 'talon' || s.ship === 'kestrel'))))).length;

// A mission with `perWave`: every group of enemies (the ones there at the start, and each wave) has at least as many fighters as your squad has
// ships, plus perWave (-1 = one fewer). The mission's own list is the least that comes.
function growWaves(slots, M, level, owner, max, out) {
  const S = CONFIG.run.scaling, want = squadSize(slots) + M.perWave, groups = [undefined, ...((M.script && M.script.waves) || []).map((w) => w.group)];
  for (let n = 1; n <= want; n++) for (const g of groups) {   // (one more for each group in turn: if the room runs out, no wave is left behind)
    if (slots.filter((s) => s.team === 2 && s.hold === g && s.ship !== 'freighter' && !(M.roles && M.roles.escort === 'foe' && baseClass(s.ship) === 'bassdrop')).length >= n || slots.length >= max) continue;
    const [s, pilot] = S.ships[out.moreFoes % S.ships.length], fs = factionShip(s, owner);
    slots.push({ on: true, ship: fs.ship, faction: fs.faction || undefined, team: 2, pilot, lives: CONFIG.run.enemyLives, level, hold: g, extra: true });
    out.moreFoes++;
  }
  return out;
}

const clampLv = (v) => Math.max(1, Math.min(CONFIG.difficulty.levels.length, v));

// The mission grows with the squad you bring (CONFIG.run.scaling): more enemy fighters, spread over the start and the mission's own waves.
// Returns { moreFoes, tougher, squadPay }: enemies added, steps the boss got tougher because there was no room for more, and the extra win bonus.
function growFoes(slots, M, joined, given, level, owner, max, mate) {
  const S = CONFIG.run.scaling, out = { moreFoes: 0, tougher: 0, squadPay: 0 };
  if (M.perWave !== undefined) return growWaves(slots, M, level, owner, max, out);
  const points = joined.reduce((a, e) => a + (S.weight[e.ship] || 1), 0) - given;
  if (M.neutral || (M.solo && !mate) || !M.foes.length || (points <= 0 && !M.escorts)) return out;
  const want = M.solo ? S.duoFoes : M.escorts ? M.escorts[Math.min(joined.length, M.escorts.length - 1)] : Math.round(points * (M.growBy || S.foes)), waves = ((M.script && M.script.waves) || []).map((w) => w.group);
  const when = M.script && (M.script.type === 'rescue' || M.script.derelict) ? waves : [undefined, ...waves];   // (a rescue starts quietly: they come with the hunters)
  while (out.moreFoes < want && slots.length < max) {
    const [s, pilot] = S.ships[out.moreFoes % S.ships.length], fs = factionShip(s, owner);
    slots.push({ on: true, ship: fs.ship, faction: fs.faction || undefined, team: 2, pilot, lives: CONFIG.run.enemyLives, level, hold: when[out.moreFoes % when.length], extra: true });
    out.moreFoes++;
  }
  const boss = slots.find((s) => s.role === 'boss' && s.team === 2);
  if (boss) { out.tougher = want - out.moreFoes; boss.scale = (boss.scale || 1) * (1 + S.bossTough * out.tougher); }
  out.squadPay = S.pay * (out.moreFoes + out.tougher);
  return out;
}

// A pilot entry is [ship, personality, lives?, opts?]; opts = { hold: 'wave', scale: 0.4, level: +1, paint, cargo, role, name, faction }:
//   hold   the ship is not there at the start: the mission script brings it in later (run/objectives.js)
//   scale  a share of the class's shields + hull (a crippled destroyer in sector 1; a boss battleship)
//   level  added to the foe level;  minLevel / maxLevel = never a weaker / better pilot than this, however early / late in the run
//   paint  a faction paint (CONFIG.paints) for a reskinnable ship (the freighter); cargo = what a freighter carries (CONFIG.run.cargo)
//   role   a job in the mission script ('scavenger', 'rescued', 'boss', ...: run/objectives.js)
//   side   1 or 2: in a mission with `neutral` (crossfire) the foes are two fleets fighting each other, and you start on neither (team 3)
//   duo    only there when two players fly the mission
//   keep   this wingman always flies: your own ships come as well instead of taking its place
//   mark   a class code for its marker instead of its own (a battleship: 'B1');  name  a call sign (bosses, aces);  faction  whose ship it is (boss lists name their ships directly)
// Threat budget: the mission's own `scaleBySector` list (if any) gives that share of shields + hull by sector to its ships marked { strike: true }.
// standing = { authority, syndicate } (run.data.standing): at a boss, good standing with the owner thins out and turns its escorts
//   (lateDefectors = the ones among them that come with a later wave).
// extras = your own pilots for this mission (phase 6, run/fleet.js): [{ ship, pilot, faction, name, tag, level, lives, order }] in priority order.
//   They take a generic mission wingman's place first (a plain SAWTOOTH / ARP on your side), then any free slot; the rest sit it out.
//   A solo mission (M.solo: duels, races, mining) takes none.
// mate = the tag of the ship another player flies in this mission (src/net/campaign.js), or null: that one comes along on a solo mission too,
//   with CONFIG.run.scaling.duoFoes more enemies, and always gets slot 1.
// rest = your pilots in reserve, the same way: at a boss they may join when ships on your side are shot down (run/objectives.js bossHelp).
// aces = the Descant pilots who fly this one (run/people.js acesFor): they take the foes marked `ace`, first come first served.
export function missionSpec(kind, ship, sectorDef, row = 0, sectorIdx = 0, standing = null, rnd = Math.random, extras = null, aces = [], mate = null, rest = []) {
  const R = CONFIG.run, key = missionKey(kind, sectorDef), M = missionDef(kind, sectorDef), N = M.maxShips || R.maxShips;
  const owner = (sectorDef && sectorDef.faction) || null;
  const slots = [{ on: true, ship, team: M.neutral ? 3 : 1, pilot: 'ace', lives: R.playerLives }];
  const bySector = M.scaleBySector ? M.scaleBySector[Math.min(sectorIdx, M.scaleBySector.length - 1)] : 0;
  for (const [s, pilot, lives, o = {}] of M.allies) slots.push({ on: true, ship: s, team: 1, pilot, lives: lives || R.allyLives, hold: o.hold, scale: o.scale || (o.strike ? bySector : 0), paint: o.paint, cargo: o.cargo, role: o.role, name: o.name, mark: o.mark, keep: o.keep });
  const foeLevel = difficultyFor(kind, row, sectorDef);
  const foes = [], comers = [...aces];
  for (const [s0, pilot0, lives, o0 = {}] of M.foes) {
    if (o0.duo && !mate) continue;
    const ace = o0.ace ? comers.shift() : null, s = ace ? ace.ship : s0, pilot = ace ? ace.pilot : pilot0;
    const o = ace ? { ...o0, faction: null, name: ace.name, level: (o0.level || 0) + ace.level, speed: (o0.speed || 1) * ace.speed, scale: (o0.scale || 1) * ace.scale } : o0;
    const fs = o.faction || (CONFIG.classes.list[s] || {}).faction ? { ship: s, faction: o.faction || null } : factionShip(s, owner);
    const paint = s === 'freighter' && owner ? owner : o.paint;
    foes.push({ on: true, ship: fs.ship, faction: fs.faction || undefined, team: o.side || 2, pilot, lives: lives || R.enemyLives, level: clampLv(Math.min(o.maxLevel || 9, Math.max(foeLevel + (o.level || 0), o.minLevel || 0))), hold: o.hold, speed: o.speed, scale: o.scale || (o.strike ? bySector : 0), paint, cargo: o.cargo, role: o.role, guns: o.guns, name: o.name, mark: o.mark, ace: ace ? ace.id : undefined });
  }
  // --- standing at a boss: fewer escorts, and some of the rest defect to your side (never the Choir) ---
  let defectors = 0, lateDefectors = 0, dropped = 0, helpers = 0;
  if (M.boss && standing) {
    const S = R.standing, fac = owner;
    const good = fac && fac !== 'choir' ? Math.max(0, standing[fac] || 0) : 0;
    if (good > 0) {
      const escorts = foes.filter((f) => f.role !== 'boss');
      dropped = Math.min(Math.max(0, escorts.length - 1), Math.floor(good / S.dropPerPoints));
      for (let i = 0; i < dropped; i++) { const j = foes.lastIndexOf(escorts[escorts.length - 1 - i]); if (j >= 0) foes.splice(j, 1); }
      const chance = defectChance(good);
      for (const f of foes) if (f.role !== 'boss' && (!f.hold || M.wavesDefect) && rnd() < chance) { f.team = 1; f.defector = true; f.level = 3; defectors++; if (f.hold) lateDefectors++; }
    }
    const friends = key === 'finale' ? ['authority', 'syndicate'].filter((f) => (standing[f] || 0) >= S.finaleHelp) : [];
    for (const fac2 of friends) {   // at the core, a faction you stood well with sends help (2 fighters; 1 each if both do)
      const light = factionShip('talon', fac2);
      for (let i = 0; i < (friends.length > 1 ? 1 : 2); i++) { foes.push({ on: true, ship: light.ship, faction: fac2, team: 1, pilot: 'ace', lives: R.allyLives, level: 3, defector: true, wing: true, name: `${CONFIG.factions[fac2].short} WING ${i + 1}` }); helpers++; }
    }
  }
  // The boss's trick (run/bossTricks.js): of each of these groups, the first ship that is still against you carries a jammer. All of them on your side? No jammer.
  (M.jammers || []).forEach((g, i) => {
    const j = foes.findIndex((f) => f.team === 2 && !f.role && (f.hold || '') === g);
    if (j >= 0) Object.assign(foes[j], { role: 'jammer', name: i ? `JAMMER ${i + 1}` : 'JAMMER' });
  });
  for (const f of foes) slots.push(f);
  // --- your fleet, wingmen and loaners (phase 6) ---
  const joined = [], benched = [], given = slots.filter((s, i) => i > 0 && s.team === 1 && !s.hold && !s.role && !s.paint && !s.defector && (s.ship === 'talon' || s.ship === 'kestrel')).length;
  if (extras && extras.length) {
    const list = M.solo ? extras.filter((e) => e.tag === mate) : extras.slice(0, R.fleet.squad - 1).sort((a, b) => (b.tag === mate) - (a.tag === mate));
    for (const e of extras) if (!list.includes(e)) benched.push(e);
    const generic = (sl, i) => i > 0 && sl.team === 1 && !sl.hold && !sl.role && !sl.scale && !sl.paint && !sl.defector && !sl.name && !sl.own && !sl.keep && (sl.ship === 'talon' || sl.ship === 'kestrel');
    for (const e of list) {
      const slot = { on: true, ship: e.ship, faction: e.faction || undefined, team: slots[0].team, pilot: e.pilot || 'ace', lives: e.lives || 1, level: e.level, name: e.name, tag: e.tag, order: e.order || null, items: e.items, own: true, look: e.look };
      const gi = slots.findIndex(generic);
      if (gi > 0) { slots[gi] = slot; joined.push(e); }
      else if (slots.length < N) { slots.splice(1 + joined.length, 0, slot); joined.push(e); }
      else benched.push(e);
    }
  }
  const grown = growFoes(slots, M, joined, given, foeLevel, owner, N, mate);
  // the finale's allied wing stays away if it would make you more than they are, their later waves counted
  const count = (t) => slots.reduce((a, s) => a + (s.on && s.team === t ? shipCount(s.ship, s.role) : 0), 0);
  for (let j; helpers && count(1) > count(2) && (j = slots.findLastIndex((s) => s.wing)) > 0; helpers--) slots.splice(j, 1);
  while (slots.length > N) { const j = slots.findIndex((x, i) => i > 0 && x.hold); slots.splice(j > 0 ? j : slots.length - 1, 1); }   // (the pilot pool is full: drop a late wave ship first)
  // A quiet start (script.quiet): the enemies who would be there from the beginning come as the first wave instead
  const quiet = M.script && M.script.quiet;
  if (quiet) for (const s of slots) if (s.on && s.team === 2 && !s.hold) s.hold = 'first';
  const at = mate ? slots.findIndex((s) => s.tag === mate) : -1;
  if (at > 1) slots.splice(1, 0, slots.splice(at, 1)[0]);   // (the other player comes right after you)
  while (slots.length < N) slots.push({ on: false, ship: 'talon', team: 2, pilot: 'ace' });
  // Help on call (standing.bossHelp): extra slots beyond the mission's own, held back until a roll brings them in (objectives.js bossHelp).
  const help = [];
  if (M.boss) {
    const H = R.standing.bossHelp, most = Math.min(H.max, slots.filter((s) => s.on && s.team === 2).reduce((a, s) => a + shipCount(s.ship, s.role), 0) - 1);
    for (const h of most > 0 ? bossHelpers(sectorDef, sectorIdx, standing) : []) {
      const x = factionShip(H.ship, h.faction), group = `help-${h.faction}`;
      for (let i = 0; i < most; i++) slots.push({ on: true, ship: x.ship, faction: x.faction || h.faction, team: 1, pilot: 'ace', lives: R.allyLives, level: H.level, defector: true, hold: group, name: `${CONFIG.factions[h.faction].short} RELIEF ${i + 1}` });
      help.push({ group, ships: most, ...h });
    }
  }
  // Your own reserve, waiting to take the place of ships you lose
  const bench = M.boss ? rest : [];
  for (const e of bench) slots.push({ on: true, ship: e.ship, faction: e.faction || undefined, team: 1, pilot: e.pilot || 'ace', lives: e.lives || 1, level: e.level, name: e.name, tag: e.tag, order: e.order || null, items: e.items, own: true, look: e.look, hold: 'bench' });
  // The boss's reserve (CONFIG.run.bossLaunch): light fighters of its own that never change sides, launched when it is outnumbered (objectives.js bossLaunches)
  if (M.boss) {
    const x = factionShip('kestrel', owner);
    for (let i = 0; i < R.bossLaunch.reserve; i++) slots.push({ on: true, ship: x.ship, faction: x.faction || undefined, team: 2, pilot: i % 2 ? 'hunter' : 'ace', lives: R.enemyLives, level: foeLevel, hold: 'reserve' });
  }
  // ...and two more for when only you and the boss are left (CONFIG.run.bossAlone), from whoever likes you best
  let alone = null;
  if (M.boss) {
    const best = bossHelpers(sectorDef, R.standing.bossHelp.from, standing).sort((a, b) => b.chance - a.chance)[0], fac = best ? best.faction : null, x = factionShip(R.standing.bossHelp.ship, fac);
    for (let i = 0; i < R.bossAlone.ships; i++) slots.push({ on: true, ship: x.ship, faction: fac || undefined, team: 1, pilot: 'ace', lives: 1, level: R.standing.bossHelp.level, defector: true, hold: 'alone', name: `${fac ? CONFIG.factions[fac].short : 'COLLECTIVE'} RESCUE ${i + 1}` });
    alone = { faction: fac, chance: Math.max(R.bossAlone.chance, best ? best.chance : 0) };
  }
  const map = kind === 'boss' && sectorDef && sectorDef.bossMap ? sectorDef.bossMap : sectorDef.map;
  return { kind, key, label: M.label, blurb: factionText(M.blurb, owner), bonus: M.bonus, elite: !!M.elite, neutral: !!M.neutral, boss: !!M.boss, map, owner, track: kind === 'boss' && sectorDef ? sectorDef.bossTrack : null, level: foeLevel,
    defectors, lateDefectors, dropped, helpers, help, alone, joined, benched, bench, aces: aces.filter((a) => slots.some((x) => x.ace === a.id)), ...grown,
    script: M.script ? { ...M.script, ...(quiet ? { waves: [{ group: 'first', at: quiet.seconds, from: quiet.from, msg: quiet.msg }, ...M.script.waves] } : {}), sectorIdx, row } : null, roles: M.roles || null, lobby: { ffa: false, slots } };
}
