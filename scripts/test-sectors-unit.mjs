// Node check of phase 5b data: every sector's missions build, foes are the owner's ships, bosses thin out with standing.
import { CONFIG } from '../src/config.js';
import { missionSpec, missionDef, factionText, bossStandingText, bossHelpText, helpShips, shipCount, defectChance } from '../src/run/missions.js';
import { makeSector, makeRng } from '../src/run/map.js';
import { MAPS, MAP_KEYS } from '../src/maps.js';
import { TRACKS } from '../src/rhythm/tracks.js';
import { STORY, storyLines } from '../src/run/story.js';
let bad = 0; const fail = (m) => { console.log('FAIL', m); bad++; };
const R = CONFIG.run;
console.log('lobby maps:', MAP_KEYS.join(','));
// the Celtic and pirate tracks are for skirmish only (Stephen's choice, for now)
for (const i of [...R.songs, ...R.sectors.map((x) => x.bossTrack)]) if (!TRACKS[i] || TRACKS[i].style) fail(`campaign track ${i}`);
R.sectors.forEach((sec, si) => {
  if (!MAPS[sec.map] || !MAPS[sec.bossMap]) fail(`map missing ${sec.id}`);
  if (!R.missions[sec.boss]) fail(`boss missing ${sec.id}`);
  for (const id of ['arrive_' + sec.id, 'boss_' + sec.id, 'beaten_' + sec.id]) if (!STORY[id]) fail('story ' + id);
  const m = makeSector(sec, makeRng(42 + si), si);
  if (m.rows.length !== sec.rows + 2 || sec.levels.length > sec.rows) fail(`${sec.id}: ${m.rows.length - 1} rows before the boss`);
  const kinds = new Set();
  for (const row of m.rows) for (const n of row) {
    kinds.add(n.kind);
    if (!R.missions[n.kind] && !R.nodes[n.kind] && n.kind !== 'boss') fail('kind ' + n.kind);
    if (!R.missions[n.kind] && n.kind !== 'boss') continue;
    const sp = missionSpec(n.kind, 'talon', sec, n.row, si, { authority: 0, syndicate: 0 });
    if (sp.lobby.slots.length !== ((R.missions[n.kind] || {}).maxShips || R.maxShips) + (sp.alone ? R.bossAlone.ships + R.bossLaunch.reserve : 0)) fail('slots ' + n.kind);
    for (const sl of sp.lobby.slots.filter((x) => x.on && x.team === 2)) {
      const C = CONFIG.classes.list[sl.ship];
      if (!C) { fail('no class ' + sl.ship); continue; }
      const fac = C.faction || sl.faction;
      if (sec.faction && fac !== sec.faction) fail(`${sec.id} ${n.kind} foe ${sl.ship} faction ${fac}`);
    }
  }
  const boss = missionSpec('boss', 'talon', sec, sec.rows, si, { authority: 0, syndicate: 0 });
  if (!TRACKS[boss.track] || TRACKS[boss.track].faction !== (sec.id === 'core' ? 'collective' : sec.faction)) fail(`${sec.id}: boss music ${boss.track}`);
  if (R.songs.includes(boss.track)) fail(`${sec.id}: the boss track is also an ordinary song`);
  console.log(`${sec.id}: map ${sec.map}, boss ${boss.key} on ${boss.map}, level ${boss.level}, kinds ${[...kinds].join(' ')}`);
  console.log('   boss foes:', boss.lobby.slots.filter((x) => x.on && x.team === 2).map((x) => `${x.ship}${x.name ? '(' + x.name + ')' : ''}${x.hold ? '[' + x.hold + ']' : ''}`).join(' '));
  for (const lv of [2, 4, 5]) {
    const sp = missionSpec('boss', 'talon', sec, sec.rows, si, { authority: lv, syndicate: lv }, () => 0.1);
    const foes = sp.lobby.slots.filter((x) => x.on && x.team === 2).length, allies = sp.lobby.slots.filter((x) => x.on && x.team === 1).length;
    console.log(`   standing ${lv}: foes ${foes}, allies ${allies} (dropped ${sp.dropped}, defectors ${sp.defectors}, helpers ${sp.helpers})`);
  }
  for (const id of ['arrive_' + sec.id, 'boss_' + sec.id]) storyLines(id, { standing: { authority: 3, syndicate: 3 } });
});
// The story's words: a run after a win starts with the song over again, nobody but the Patchbay remembers; "already damaged" only where it is true
{
  const first = storyLines('intro', {}).join(' '), loop = storyLines('intro', { again: true }).join(' '), met = storyLines('intro', { again: true, oratorio: 1 }).join(' ');
  if (/started over/.test(first) || !/started over/.test(loop) || /Oratorio/.test(loop) || !/Oratorio/.test(met)) fail('the opening page');
  if (storyLines('ending', {}).some((l) => /free/.test(l))) fail('the two-player ending says the beat is free');
  R.sectors.forEach((sec, i) => { const info = missionDef('strike', sec).info; if (/\{/.test(info) || /damaged/.test(info) !== i < 2) fail(`strike ${sec.id}: ${info}`); });
  if (/\{/.test(missionDef('strike').info)) fail('strike without a sector');
}
// Every wave (and the enemies there at the start) has at least your squad's ships less one: Hold the Line, Cargo Escort, Convoy Raid, and a bomber's escorts. Destroyer Strike: the numbers in its own list
R.sectors.forEach((sec, si) => {
  for (const kind of ['holdline', 'escort', 'raid', 'bomber', 'strike']) {
    const row = [];
    for (let n = 0; n <= R.fleet.squad - 1; n++) {
      const sp = missionSpec(kind, 'talon', sec, 2, si, null, () => 0.99, Array.from({ length: n }, (_, i) => ({ ship: i % 2 ? 'kestrel' : 'talon', name: 'S' + i, tag: 'ship:' + i })));
      const esc = sp.lobby.slots.filter((x) => x.on && x.team === 2 && !['freighter', 'lance', 'bassdrop', 'lowdown', 'requiem', 'sforzando'].includes(x.ship)), us = Math.max(2, n + 1);
      if (kind === 'strike') { if (esc.length !== [0, 1, 2, 2, 3, 3][n]) fail(`strike, ${sec.id}: ${esc.length} escorts for ${us} of yours`); row.push(esc.length); continue; }
      const waves = {}; for (const x of esc) waves[x.hold || 'start'] = (waves[x.hold || 'start'] || 0) + 1;
      const all = kind === 'bomber' ? ['start'] : kind === 'holdline' || kind === 'escort' ? ['first', 'a', 'b', 'c'] : ['start', 'a'];
      for (const g of all) if (!(waves[g] >= us - 1) && !(kind === 'escort' && g === 'c' && waves[g] === us - 2)) fail(`${kind}, ${sec.id}: wave ${g} has ${waves[g]} for a squad of ${us}`);
      row.push(all.map((g) => waves[g]).join('+'));
    }
    console.log(`${kind}, ${sec.id}: enemies for a squad of 1 to ${R.fleet.squad}: ${row.join('  ')}`);
  }
});
// A full squad: everybody you chose flies, nothing the mission itself has is dropped, and it grows (or its boss does)
const squad = ['lance', 'corvette', 'talon', 'talon', 'bassdrop'].map((ship, i) => ({ ship, name: 'S' + i, tag: 'ship:' + i }));
R.sectors.forEach((sec, si) => {
  const lines = [];
  for (const kind of [...Object.keys(R.missions).filter((k) => !R.missions[k].boss), 'boss']) {
    const M = missionDef(kind, sec), bare = missionSpec(kind, 'talon', sec, 2, si, { authority: 5, syndicate: 5 }, () => 0.99), sp = missionSpec(kind, 'talon', sec, 2, si, { authority: 5, syndicate: 5 }, () => 0.99, squad);
    const on = sp.lobby.slots.filter((x) => x.on), foes = (s) => s.lobby.slots.filter((x) => x.on && x.team === 2);
    if (sp.lobby.slots.length !== ((R.missions[kind] || {}).maxShips || R.maxShips) + sp.help.reduce((a, h) => a + h.ships, 0) + (sp.alone ? R.bossAlone.ships + R.bossLaunch.reserve : 0)) fail(`squad: ${kind} has ${sp.lobby.slots.length} slots`);
    if (M.solo ? sp.joined.length || sp.squadPay : sp.joined.length !== 5) fail(`squad: ${kind} joined ${sp.joined.length}`);
    if (foes(sp).length !== foes(bare).length + sp.moreFoes) fail(`squad: ${kind} lost foes`);
    if (!M.solo && !sp.moreFoes && !sp.tougher && on.length < R.maxShips) fail(`squad: ${kind} did not grow`);
    const one = missionSpec(kind, 'talon', sec, 2, si, null, Math.random, squad.slice(2, 3));
    if (one.moreFoes + one.tougher > 1 && M.perWave === undefined) fail(`one wingman: ${kind} grew by ${one.moreFoes}`);
    if (!M.solo) lines.push(`${kind} ${on.length} (+${sp.moreFoes}${sp.tougher ? ` boss x${(1 + R.scaling.bossTough * sp.tougher).toFixed(2)}` : ''})`);
  }
  console.log(`squad of six, ${sec.id}: ${lines.join(', ')}`);
});
// Every way to a boss goes through its trader, with a mission (never the other trader) before it
{
  for (let seed = 1; seed <= 400; seed++) R.sectors.forEach((sec, i) => {
    const { rows, boss } = makeSector(sec, makeRng(seed), i), last = rows[rows.length - 2], before = rows[rows.length - 3];
    if (rows.length !== sec.rows + 2 || last.length !== 1 || last[0].kind !== 'trader' || last[0].next.join() !== boss.id || boss.row !== rows.length - 1) fail(`${sec.id}: no trader before the boss`);
    if (before.some((n) => n.next.join() !== last[0].id || n.kind === 'trader')) fail(`${sec.id}: a way round the trader, or two in a row`);
  });
}
// Help in a boss fight: other factions only, from the second sector on, at +2 or more (the Syndicate a little from +1); the ships wait outside the mission's own slots
{
  const help = (si, authority, syndicate) => { const sp = missionSpec('boss', 'talon', R.sectors[si], R.sectors[si].rows, si, { authority, syndicate }, () => 0.99); return { ready: sp.help.reduce((n, x) => n + x.ships, 0), got: sp.help.map((h) => `${h.faction} ${h.chance}`).join(), held: sp.lobby.slots.filter((x) => /^help/.test(x.hold || '') && x.team === 1).length, bosses: sp.lobby.slots.filter((x) => x.hold && !/^help/.test(x.hold)).length }; };
  for (const [si, a, y, want] of [[0, 5, 5, ''], [1, 0, 0, ''], [1, 1.5, -2, ''], [1, 0, 3, 'syndicate 0.45'], [1, 2.5, 5, 'authority 0.3,syndicate 0.6'], [2, 5, 0.5, ''], [2, 5, 1, 'syndicate 0.15'], [2, 5, 2, 'syndicate 0.3'], [3, 4, 0, 'authority 0.6']]) {
    const h = help(si, a, y); if (h.got !== want || h.held !== h.ready || (want && h.ready < 3)) fail(`help in sector ${si + 1} at authority ${a}, syndicate ${y}: "${h.got}", ${h.held} ships`);
    if (h.bosses !== help(si, si === 2 ? a : 0, si === 0 ? y : 0).bosses) fail(`sector ${si + 1}: help pushed out one of the boss's own waves`);
  }
  // how many come: never more than they are ahead of you, more of them the better you stand
  for (const chance of [0.3, 0.45, 0.6]) {
    const row = [];
    for (let foes = 0; foes <= 7; foes++) {
      let sum = 0, top = 0; const N = 4000, most = Math.max(0, Math.min(5, foes));
      for (let i = 0; i < N; i++) { const n = helpShips(foes, { ships: 5, chance }); sum += n; top = Math.max(top, n); if (n > most || (most && n < 1)) fail(`${n} ships against ${foes} enemies`); }
      if (Math.abs(sum / N - (most && 1 + (most - 1) * chance)) > 0.1) fail(`${sum / N} ships on average against ${foes} at ${chance}`);
      row.push(`${foes}: ${(sum / N).toFixed(1)} (max ${top})`);
    }
    console.log(`ships at chance ${chance}, by how far the enemy is ahead: ${row.join('  ')}`);
  }
  // big ships count for two, but not the boss itself; the finale's allied wing never makes you more than they are
  if (shipCount('corvette') !== 2 || shipCount('hihat') !== 2 || shipCount('lance') !== 2 || shipCount('bastion', 'boss') !== 1 || shipCount('scat') !== 1) fail('shipCount');
  const side = (sp, t) => sp.lobby.slots.reduce((a, s) => a + (s.on && s.team === t && !/^(help|alone)/.test(s.hold || '') ? shipCount(s.ship, s.role) : 0), 0);
  for (const n of [0, 5]) {
    const squad = Array.from({ length: n }, (_, i) => ({ ship: i ? 'talon' : 'lance', name: `S${i}`, tag: `ship:${i}`, level: 3, lives: 1 }));
    const sp = missionSpec('boss', 'talon', R.sectors[3], 3, 3, { authority: 5, syndicate: 0 }, () => 0.99, squad);
    console.log(`finale with ${n} of yours: ${side(sp, 1)} v ${side(sp, 2)}, ${sp.helpers} allied wing`);
    if (sp.helpers && side(sp, 1) > side(sp, 2)) fail('the allied wing took you past even');
    if (!n && sp.helpers !== 2) fail('alone at the Core: both wingmen should come');
  }
  for (const [st, want] of [[{ syndicate: 1 }, 'SYNDICATE (15%)'], [{ syndicate: 1.5 }, 'SYNDICATE (15%)'], [{ syndicate: 2 }, 'SYNDICATE (30%)'], [{ syndicate: 0.5 }, ''], [{ authority: 1 }, '']])
    for (const si of [1, 2]) if (!(si === 2 && st.authority)) { const t = bossHelpText(R.sectors[si], si, st); if (want ? !t.endsWith(want) : t) fail(`help at ${JSON.stringify(st)}: ${t}`); }
  console.log('help:', bossHelpText(R.sectors[1], 1, { authority: 2, syndicate: 3 }));
}
// Defectors: every escort of the Syndicate boss rolls on CONFIG.run.standing.defect, the launched ones too; at the Authority boss only the ones
// there from the start. The free wingman stays beside your first own ship.
{
  const st = (v) => ({ authority: v, syndicate: v }), boss = (si, s, rnd, extras) => missionSpec('boss', 'talon', R.sectors[si], R.sectors[si].rows, si, s, rnd, extras);
  const count = (sp, team) => sp.lobby.slots.filter((x) => x.on && x.team === team && x.hold !== 'alone').length;
  for (const [v, want] of [[-1, 0], [0, 0], [0.5, 0.075], [2.5, 0.375], [4, 0.6], [5, 0.6]]) if (Math.abs(defectChance(Math.max(0, v)) - want) > 1e-9) fail(`defect chance at ${v}: ${defectChance(v)}`);
  for (const v of [-1, 0, 0.5, 1, 2, 2.5, 4]) {
    let n = 0; const N = 3000; for (let i = 0; i < N; i++) n += boss(0, st(v), Math.random).defectors;
    const drop = Math.max(0, Math.floor(v / 2)), want = (6 - drop) * defectChance(Math.max(0, v));
    if (Math.abs(n / N - want) > 0.12) fail(`standing ${v}: ${n / N} defectors on average, expected ${want}`);
    console.log(`Syndicate boss, standing ${v}: ${(n / N).toFixed(2)} defectors on average. ${bossStandingText(R.sectors[0], st(v))}`);
  }
  const all = boss(0, st(1), () => 0), some = boss(2, st(1), () => 0);
  if (all.defectors !== 6 || all.lateDefectors !== 4 || all.lobby.slots.filter((s) => s.on && s.team === 2 && s.hold !== 'reserve').length !== 1) fail(`all six can turn: ${all.defectors}, ${all.lateDefectors} late`);
  if (some.defectors !== 4 || some.lateDefectors) fail(`Authority boss: only the four at the start, got ${some.defectors}`);
  if (boss(1, st(5), () => 0).defectors) fail('the Choir never defects');
  const mine = boss(0, st(0), () => 0, squad.slice(2, 3)); if (count(mine, 1) !== 3 || mine.moreFoes) fail('your first own ship should come as well as the free wingman');
}
console.log(factionText('2 ARP scavengers + a SAWTOOTH claim-jumper', 'syndicate'));
console.log(factionText('three BOOTLEG freighters', 'authority'));
// Ring trials turn up in every sector, and grow
{
  const rings = R.sectors.map((sec, i) => { let n = 0; for (let seed = 1; seed <= 400; seed++) n += makeSector(sec, makeRng(seed), i).rows.flat().some((x) => x.kind === 'timetrial') ? 1 : 0; return n; });
  console.log('maps with a ring trial, of 400:', rings.join(', ')); if (rings.some((n) => !n)) fail('a sector never has a ring trial');
  if (R.missions.timetrial.script.countBySector.join() !== '25,30,35,40') fail('rings per sector');
}
console.log(bad ? `${bad} FAILURES` : 'ALL OK');
process.exit(bad ? 1 : 0);
