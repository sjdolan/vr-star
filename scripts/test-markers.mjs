// Class markers in front of ship names (config.js markers, shipMarker, applyMarkers). No browser needed.   node scripts/test-markers.mjs
import assert from 'node:assert';
import { CONFIG, shipMarker, withMarker } from '../src/config.js';
import { factionText, missionSpec } from '../src/run/missions.js';
import { createModes } from '../src/modes.js';

const letters = Object.values(CONFIG.factions).map((F) => F.letter);
assert.equal(new Set(letters).size, letters.length, 'two factions share a letter');
for (const [f, F] of Object.entries(CONFIG.factions)) {   // every ship a faction flies has its own marker, and shows it
  const marks = [...F.ships, 'freighter'].map((k) => shipMarker(k, f));
  assert.equal(new Set(marks).size, marks.length, `${f}: ${marks}`);
  for (const k of F.ships) { const n = F.names[k] || CONFIG.classes.list[k].label; assert(n.startsWith(shipMarker(k, f) + ' '), n); }
  console.log(f.padEnd(11), [...F.ships, 'freighter'].map((k) => F.names[k] || CONFIG.classes.list[k].label).join(', '));
}
assert.equal(CONFIG.classes.list.talon.label, 'SF2 SAWTOOTH');
assert.equal(withMarker('YOUR SF1 ARP', 'SF1'), 'YOUR SF1 ARP');
assert.equal(factionText('2 ARP scavengers + a SAWTOOTH', null), '2 SF1 ARP scavengers + a SF2 SAWTOOTH');
assert.equal(factionText('2 ARP scavengers + a SAWTOOTH', 'syndicate'), '2 OF1 SCAT scavengers + a OF2 SHUFFLE');

// Every mission in every sector: each pilot's in-flight name starts with (or holds) one marker.
const fighter = () => ({ configure(s) { this.active = !!s; Object.assign(this, s || {}); } });
const ctx = { player: {}, fighters: { all: Array.from({ length: 9 }, fighter) } };
createModes(ctx);
const seen = new Set();
for (const sec of CONFIG.run.sectors) for (const kind of Object.keys(CONFIG.run.missions)) {
  if (kind !== 'boss' && /^boss|^finale/.test(kind)) continue;
  const extras = [{ ship: 'talon', name: 'FUZZ' }, { ship: 'allegro', faction: 'authority', name: 'AUTHORITY ALLEGRO 1' }, { ship: 'corvette', name: `YOUR ${CONFIG.classes.list.corvette.label}` }];
  const spec = missionSpec(kind, 'talon', sec, 2, 1, { authority: 5, syndicate: 5 }, Math.random, extras);
  ctx.applyLobby(spec.lobby);
  for (const f of ctx.fighters.all) if (f.name && f.cls) { assert.equal((f.name.match(/\b[SOMP][FGCDTB]\d\b/g) || []).length, 1, `${kind}: ${f.name}`); seen.add(f.name.replace(/ \d+$/, '')); }
}
console.log([...seen].sort().join(' | '));
console.log('ok');
