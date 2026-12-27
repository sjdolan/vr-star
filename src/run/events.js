// ---------------------------------------------------------------------------
// events.js - what an UNKNOWN SIGNAL on the sector map turns out to be: a short scene on the radio with a choice that you feel in a later fight.
//
//   derelict   a dead ship, searched deck by deck: better loot and a higher risk each time (mission evDerelict if somebody is aboard)
//   crate      the Fat Cat's sealed crate: Authority hunters join your next fights, then he pays. Or open it, from the map
//   favour     one of your own wingmen has a score to settle (mission evFavour)
//   sound      a pirate DJ's beat contest (mission evSound, run/soundcheck.js)
//   distress   the DISTRESS CALL, which has its own file (distress.js)
//
//   eventPage(data) -> { speaker, faction, ship, voice, lines, buttons: [label, label?], note, pulse }   the page run.data.event is at (run/story.js, id 'event')
//     pulse = the reactor you hear while the page is open: 'steady' (nobody aboard) or 'stumble' (somebody is). The words say it too.
//   createEvents(...) -> run.events = {
//     visit(node)         a signal is answered: picks the event (never the same one twice in a run) and opens its first page
//     choose(i)           a button of the page: 'page' (there is another one), 'done', or { fly: node } (a mission)
//     openCrate()         the crate on the map was chosen
//     hunted(kind)        will the crate's hunters come to this mission?   hunters(spec, kind) puts them in
//     missionEnd(out, node, kind)   after a mission that did not end the run: loot, delivery, a wingman who was away. Adds news lines to out.fleet
//   }
//   Saved in run.data: event (the open page), events (the ones you have had), crate { left, pay }, owed (upgrade cards and relics still to come);
//   on a wingman: away (sits out the next mission), gone (will not come back from it), level and lives (after a favour).
//   relic (on the event and the crate) = the relic waiting in it, or null: then the best prize is a Mk II upgrade.
//   Every roll is made when the signal is answered, so reloading the page does not change your luck.
// Numbers: CONFIG.run.events.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { makeRng, nodeById } from './map.js';
import { missionDef, difficultyFor, factionShip } from './missions.js';

const E = CONFIG.run.events, pct = (v) => `${Math.round(100 * v)}%`, sgn = (v) => (v > 0 ? '+' : '') + v;
const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || 'nothing');

// --- the words ---
const DRONE = { speaker: 'YOUR DRONE', faction: 'collective', ship: 'freighter', dead: true, voice: 'wing' };
const CAT = { speaker: 'THE FAT CAT', faction: 'syndicate' };
const DJ = { speaker: 'DJ DEAD AIR', faction: 'syndicate', ship: 'corvette', voice: 'caller' };
const FOUND = {
  hold: (l) => [`The cargo hold is open. I found ${l}.`, 'The way to the engine room is clear.'],
  engine: (l) => [`The engine room is dark. I found ${l}.`, 'There is a ladder up to the bridge.'],
  bridge: () => ['I am on the bridge. The computer still holds upgrade plans. I am copying them.', 'There is a sealed vault behind the captain\'s chair.'],
  vault: (l) => [l === 'a relic' ? 'The vault is open. I do not know what this is. I do not think anybody does.' : 'The vault is open. This is military grade, and nobody has ever used it.', 'That was the last door. I am coming home.'],
};
const FAVOUR = [
  (w) => ['The pilot who shot down my old wing is close by. I know that engine sound.', 'I am going after them.', 'Are you coming?'],
  (w) => [`${w} here. Somebody out there still owes me for my last ship.`, 'They fly with two friends. I would like to bring one.', 'What do you say?'],
  (w) => ['I just heard a voice on the radio that I hoped never to hear again.', 'I have to finish this. It will not take long.', 'Fly with me?'],
];

const deckNote = (d) => (d.risk ? `${d.name}: ${d.finds}. Risk of trouble: ${pct(d.risk)}` : `${d.name}: ${d.finds}, no risk`);
const lootWords = (loot) => loot.map((l) => (l.money ? `${l.money} credits` : l.repair ? 'parts for a hull repair' : l.relic ? 'a relic' : l.top ? 'a Mk II upgrade' : 'an upgrade'));

export function eventPage(data) {
  const e = data && data.event; if (!e) return { ...DRONE, lines: [], buttons: ['CONTINUE'] };
  if (e.id === 'derelict') {
    const D = E.derelict.decks, next = D[e.deck + 1], pulse = e.awake ? 'stumble' : 'steady', got = `on board so far: ${listed(lootWords(e.loot))}`;
    if (e.step === 'start') return { ...DRONE, pulse, note: `${deckNote(D[0])}   |   fly on: nothing happens`, buttons: ['SEND THE DRONE', 'FLY ON'],
      lines: ['There is a dead ship out there. No lights, no answer.', e.awake ? 'Its reactor still ticks, very slowly. It keeps losing the beat.' : 'Its reactor still ticks, very slowly. As regular as a clock.', 'I can go aboard and look, one deck at a time.'] };
    if (e.step === 'found') return { ...DRONE, pulse, lines: FOUND[D[e.deck].id](lootWords(e.loot.slice(-1))[0]), note: next ? `${got}   |   ${deckNote(next)}` : got, buttons: next ? [`SEARCH THE ${next.name}`, 'LEAVE'] : ['TAKE IT ALL'] };
    if (e.step === 'boom') return { ...DRONE, lines: ['Something is overheating in here. Get back!', `KABOOM! The blast tore into our hull: ${pct(E.derelict.blast)} of it is gone.`, e.loot.length ? 'The search is over, but I held on to what we found.' : 'The search is over.'], note: e.loot.length ? `you keep ${listed(lootWords(e.loot))}` : '', buttons: ['CONTINUE'] };
    return { ...DRONE, pulse, lines: ['Something moved. We are not alone in here.', 'They are powering up their fighters!'], note: e.loot.length ? `win and you keep ${listed(lootWords(e.loot))}   |   leave the fight and it is lost` : '', buttons: ['FIGHT!'] };
  }
  if (e.id === 'crate') return { ...CAT, lines: ['I have a little job for you, kid. Carry this crate for me.', 'Do not open it. Do not ask why it hums.', 'The Authority may ask. With guns.'], buttons: ['TAKE IT', 'REFUSE'],
    note: `${e.pay} credits and Syndicate ${sgn(E.crate.standing)} after ${E.crate.fights} fights   |   in each, ${E.crate.hunters.length} hunters jump in   |   refuse: no change` };
  if (e.id === 'open') return e.step === 'start' ? { ...DRONE, speaker: 'THE CRATE', ship: 'talon', dead: false, voice: 'caller', lines: ['Hmmmmmm.', 'It hums louder when you put your hand on the lid.'], buttons: ['OPEN IT', 'LEAVE IT SHUT'], note: `inside: a Mk II upgrade or a relic   |   you lose the ${data.crate ? data.crate.pay : 0} credits, and Syndicate ${sgn(E.crate.opened)}` }
    : { ...CAT, lines: ['Funny thing, kid. The humming stopped.', 'I notice when the humming stops.'], note: `Syndicate standing ${sgn(E.crate.opened)}   |   the hunters will leave you alone now`, buttons: ['CONTINUE'] };
  if (e.id === 'sound') return { ...DJ, lines: ['You are listening to Dead Air, the station the Authority cannot find!', 'I play a beat, you play it back. Fire, boost, target: three buttons, three sounds.', 'I count you in: four, three, two, one. Or are you all lasers and no rhythm?'], buttons: ['PLAY', 'FLY ON'],
    note: `${e.pay} credits from ${pct(CONFIG.run.missions.evSound.script.pass)}, and an upgrade from ${pct(E.sound.upgrade)}. Flawless: ${e.relic ? 'a relic' : 'a Mk II'}   |   play badly: nothing happens` };
  if (e.id === 'favour') {
    const me = { speaker: e.name, faction: 'collective', ship: e.ship, voice: 'wing' };
    return e.step === 'start' ? { ...me, lines: FAVOUR[e.text % FAVOUR.length](e.name), buttons: ['GO WITH THEM', 'NOT NOW'], note: `go: you two against three   |   not now: ${e.name} sits out your next mission, and may not come back` }
      : { ...me, lines: ['I see. Then I will deal with it myself.', 'Do not wait up for me.'], buttons: ['CONTINUE'], note: `${e.name} sits out your next mission` };
  }
  return { ...DRONE, lines: [], buttons: ['CONTINUE'] };
}

// tools = { data(), save(), shiftStanding(d), distress(node), nextOwed() } from run.js
export function createEvents(run, tools) {
  const R = CONFIG.run, D = () => tools.data();
  const seeded = (node) => { let h = D().seed ^ 0x51f1; for (const c of node.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return makeRng(h >>> 0); };
  const wingmen = () => D().patch.filter((w) => !w.away);
  function open(e) { const d = D(); d.event = e; if (!d.story.includes('event')) d.story.push('event'); tools.save(); }
  function close() {   // the signal has been dealt with
    const d = D(), n = d.event && d.event.node ? nodeById(d.sector, d.event.node) : null;
    if (n) { n.kind = 'signal'; delete n.wing; n.done = true; d.current = n.id; }
    d.event = null; d.story = d.story.filter((id) => id !== 'event'); tools.nextOwed(); tools.save();
  }
  const pay = (n) => { const d = D(); d.money += n; d.stats.earned += n; };
  const owe = (o) => { const d = D(); d.owed = [...(d.owed || []), o]; };
  function collect(loot) {
    for (const l of loot) {
      if (l.money) pay(l.money); else if (l.repair) run.repairFleet(l.repair); else owe({ n: E.derelict.choices, top: !!l.top, relic: l.relic, from: 'THE DERELICT' });
    }
  }
  function search(e, deck) {
    const d = D(), S = E.derelict, at = S.decks[deck];
    if (e.rolls[deck] < at.risk) {
      e.step = e.awake ? 'woke' : 'boom';
      if (!e.awake) d.hullFrac = Math.max(Math.min(d.hullFrac, S.leastHull), d.hullFrac - S.blast);
    } else {
      e.step = 'found'; e.deck = deck;
      e.loot.push(at.item ? { item: true } : at.top ? { top: true, relic: e.relic } : at.repair && d.hullFrac < S.repairBelow ? { repair: at.repair } : { money: at.money });
    }
    tools.save(); return 'page';
  }

  const api = {
    // which events a signal may still be (the distress call can come again once you have had everything else)
    pool() {
      const d = D(), had = d.events || [];
      const list = E.list.filter((id) => !had.includes(id) && (id !== 'favour' || wingmen().length) && (id !== 'crate' || !d.crate));
      return list.length ? list : ['distress'];
    },
    visit(node, force = null) {
      const d = D(), rand = seeded(node), id = force || rand.pick(api.pool());
      d.events = [...(d.events || []), id];
      if (id === 'distress') { tools.distress(node); return; }
      const e = { id, node: node.id, step: 'start' };
      if (id === 'derelict') Object.assign(e, { deck: -1, loot: [], awake: rand() < E.derelict.awake, rolls: E.derelict.decks.map(() => rand()) });
      if (id === 'crate') e.pay = Math.round(E.crate.pay * (1 + R.sectorPriceRise * d.sectorIdx) / 5) * 5;
      if (id === 'sound') e.pay = Math.round(E.sound.pay * (1 + R.sectorPriceRise * d.sectorIdx) / 5) * 5;
      if (id === 'favour') { const w = rand.pick(wingmen()); Object.assign(e, { wing: w.id, name: w.name, ship: w.ship, text: rand.int(FAVOUR.length), gone: rand() < E.favour.gone }); }
      if (E.relic[id]) e.relic = rand() < E.relic[id] ? run.rollRelic(rand) : null;   // (null too when you have them all)
      open(e);
    },
    openCrate() { if (D().crate) open({ id: 'open', node: null, step: 'start' }); },
    choose(i) {
      const d = D(), e = d.event; if (!e) return 'done';
      const fly = (kind) => { const n = nodeById(d.sector, e.node); n.kind = kind; if (e.wing) n.wing = e.wing; return { fly: n }; };
      if (e.id === 'derelict') {
        if (e.step === 'woke') return fly('evDerelict');
        if (i === 0 && (e.step === 'start' || (e.step === 'found' && e.deck + 1 < E.derelict.decks.length))) return search(e, e.deck + 1);
        collect(e.loot);
      } else if (e.id === 'sound') { if (i === 0) return fly('evSound');
      } else if (e.id === 'crate') { if (i === 0) d.crate = { left: E.crate.fights, pay: e.pay, relic: e.relic };
      } else if (e.id === 'open') {
        if (e.step === 'start' && i === 0) { const { relic } = d.crate; d.crate = null; tools.shiftStanding({ syndicate: E.crate.opened }); owe({ n: 1, top: true, relic, from: 'THE CRATE' }); e.step = 'after'; tools.save(); return 'page'; }
      } else if (e.id === 'favour' && e.step === 'start') {
        if (i === 0) return fly('evFavour');
        const w = d.patch.find((x) => x.id === e.wing); if (w) { w.away = true; w.gone = e.gone; }
        e.step = 'after'; tools.save(); return 'page';
      }
      close(); return 'done';
    },

    // The crate: only fights count that your squad flies too (no duels, races or bosses), and none that a signal led to
    hunted(kind) { const M = missionDef(kind, run.sectorDef); return !!(D().crate && M && M.foes.length && !M.solo && !M.boss && !E.crate.never.includes(kind)); },
    hunters(spec, kind, row) {
      if (!api.hunted(kind)) return spec;
      const S = spec.lobby.slots, level = difficultyFor(kind, row, run.sectorDef);
      for (const [ship, pilot] of E.crate.hunters) {
        const x = factionShip(ship, 'authority'), slot = { on: true, ship: x.ship, faction: 'authority', team: 2, pilot, lives: R.enemyLives, level, hold: 'customs' }, free = S.findIndex((s) => !s.on);
        if (free > 0) S[free] = slot; else S.push(slot);
      }
      spec.customs = E.crate.arrive;   // (run/objectives.js brings them in)
      return spec;
    },

    missionEnd(out, node, kind) {
      const d = D(), won = out.outcome === 'win', news = [];
      if (d.crate && out.outcome !== 'retreat' && api.hunted(kind) && --d.crate.left <= 0) {
        pay(d.crate.pay); tools.shiftStanding({ syndicate: E.crate.standing });
        news.push(`the crate is delivered: +${d.crate.pay} credits, Syndicate ${sgn(E.crate.standing)}`); d.crate = null;
      }
      for (const w of d.patch.filter((x) => x.away)) {
        const gone = w.gone; delete w.away; delete w.gone;
        if (gone) { d.patch = d.patch.filter((x) => x !== w); run.people.shotDown(w); news.push(`${w.name} went alone, and did not come back`); } else news.push(`${w.name} is back from their own business`);
      }
      const e = d.event;
      if (e && e.node === node.id) {
        if (e.id === 'derelict') { if (won) { collect(e.loot); if (e.loot.length) news.push(`from the derelict: ${listed(lootWords(e.loot))}`); } else if (e.loot.length) news.push('what you found on the derelict is lost'); }
        if (e.id === 'sound' && won) {   // (instead of the cards every won mission gives)
          const c = run.contest || { score: 0 }; d.pending = null; pay(e.pay); news.push(`the DJ pays up: +${e.pay} credits`);
          if (c.flawless || c.score >= E.sound.upgrade) owe({ n: E.sound.choices, top: !!c.flawless, relic: c.flawless ? e.relic : null, from: 'DEAD AIR' });
        }
        const w = e.id === 'favour' && won && d.patch.find((x) => x.id === e.wing);
        if (w) { w.level = Math.min(CONFIG.difficulty.levels.length, (w.level || R.patch.level) + E.favour.level); w.lives = E.favour.lives; news.push(`${w.name} settled the score: flies a level better, and has a spare life in every mission`); }
        close();
      }
      out.fleet.unshift(...news);
    },
  };
  return api;
}
