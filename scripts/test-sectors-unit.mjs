// Node check of phase 5b data: every sector's missions build, foes are the owner's ships, bosses thin out with standing.
import { CONFIG } from '../src/config.js';
import { missionSpec, missionDef, factionText, bossStandingText } from '../src/run/missions.js';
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
  if (m.rows.length !== sec.rows + 1 || sec.levels.length > sec.rows) fail(`${sec.id}: ${m.rows.length - 1} rows before the boss`);
  const kinds = new Set();
  for (const row of m.rows) for (const n of row) {
    kinds.add(n.kind);
    if (!R.missions[n.kind] && !R.nodes[n.kind] && n.kind !== 'boss') fail('kind ' + n.kind);
    if (!R.missions[n.kind] && n.kind !== 'boss') continue;
    const sp = missionSpec(n.kind, 'talon', sec, n.row, si, { authority: 0, syndicate: 0 });
    if (sp.lobby.slots.length !== R.maxShips) fail('slots ' + n.kind);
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
// A full squad: everybody you chose flies, nothing the mission itself has is dropped, and it grows (or its boss does)
const squad = ['lance', 'corvette', 'talon', 'talon', 'bassdrop'].map((ship, i) => ({ ship, name: 'S' + i, tag: 'ship:' + i }));
R.sectors.forEach((sec, si) => {
  const lines = [];
  for (const kind of [...Object.keys(R.missions).filter((k) => !R.missions[k].boss), 'boss']) {
    const M = missionDef(kind, sec), bare = missionSpec(kind, 'talon', sec, 2, si, { authority: 5, syndicate: 5 }, () => 0.99), sp = missionSpec(kind, 'talon', sec, 2, si, { authority: 5, syndicate: 5 }, () => 0.99, squad);
    const on = sp.lobby.slots.filter((x) => x.on), foes = (s) => s.lobby.slots.filter((x) => x.on && x.team === 2);
    if (sp.lobby.slots.length !== R.maxShips) fail(`squad: ${kind} has ${sp.lobby.slots.length} slots`);
    if (M.solo ? sp.joined.length || sp.squadPay : sp.joined.length !== 5) fail(`squad: ${kind} joined ${sp.joined.length}`);
    if (foes(sp).length !== foes(bare).length + sp.moreFoes) fail(`squad: ${kind} lost foes`);
    if (!M.solo && !sp.squadPay && on.length < R.maxShips) fail(`squad: ${kind} did not grow`);
    const one = missionSpec(kind, 'talon', sec, 2, si, null, Math.random, squad.slice(2, 3));
    if (one.moreFoes + one.tougher > 1) fail(`one wingman: ${kind} grew by ${one.moreFoes}`);
    if (!M.solo) lines.push(`${kind} ${on.length} (+${sp.moreFoes}${sp.tougher ? ` boss x${(1 + R.scaling.bossTough * sp.tougher).toFixed(2)}` : ''})`);
  }
  console.log(`squad of six, ${sec.id}: ${lines.join(', ')}`);
});
// The Fat Cat's offer: paid = one sure defector at the Syndicate boss, two with good standing; nothing bought at the other bosses. The free wingman stays.
{
  const st = (syndicate, paid) => ({ authority: 0, syndicate, paid }), boss = (si, s, extras) => missionSpec('boss', 'talon', R.sectors[si], R.sectors[si].rows, si, s, () => 0.99, extras);
  const count = (sp, team) => sp.lobby.slots.filter((x) => x.on && x.team === team).length;
  for (const [s, n] of [[st(0, false), 0], [st(-1, true), 1], [st(0.5, true), 1], [st(2, true), 2], [st(5, true), 2]]) {
    const sp = boss(0, s), turned = sp.lobby.slots.filter((x) => x.defector);
    if (sp.defectors !== n || turned.length !== n || turned.some((x) => x.hold || x.team !== 1) || count(sp, 2) !== 7 - n) fail(`offer: ${JSON.stringify(s)} gave ${sp.defectors} defectors, ${count(sp, 2)} foes`);
    console.log(`offer ${JSON.stringify(s)}: ${sp.defectors} defect, ${count(sp, 1)} v ${count(sp, 2)}: ${bossStandingText(R.sectors[0], s)}`);
  }
  if (boss(1, st(5, true)).defectors || boss(2, st(5, true)).defectors) fail('offer: defectors at another boss');
  const mine = boss(0, st(0, false), squad.slice(2, 3)); if (count(mine, 1) !== 3 || mine.moreFoes) fail('your first own ship should come as well as the free wingman');
}
console.log(factionText('2 ARP scavengers + a SAWTOOTH claim-jumper', 'syndicate'));
console.log(factionText('three BOOTLEG freighters', 'authority'));
console.log(bad ? `${bad} FAILURES` : 'ALL OK');
process.exit(bad ? 1 : 0);
