// ---------------------------------------------------------------------------
// people.js - the PEOPLE who remember you between runs (design doc phase 7c): your wingmen, the Choir's aces, and the factions.
//
//   ROSTER    A Patch wingman alive when a run ends waits at the Patchbay (CONFIG.run.people.rosterMax). Some ranks let you start a run with one.
//             One who was shot down is MISSING, and may be the pilot to save in a rescue mission of a LATER run.
//   ACES      The Descant: five named Choir pilots (CONFIG.run.people.aces). Which ones fly a mission depends only on the run's seed and the
//             node, so the map can tell you. One who shoots you down comes back a level higher; one you beat ejects, sits out the rest
//             of the run, and comes back in a later one with a scar and a new habit.
//   STANDING  Half of your standing with the Authority and the Syndicate carries over to the next run, within limits.
//
//   run.people = {
//     roster, missing, take(ids), recall(), startMates        the wingmen; how many may come along at the start of a run
//     shotDown(w), stranded()                                 a wingman was lost; the pilot a rescue mission is about (or null)
//     acesFor(node), known(), missionEnd(m, outcome)          the aces of a node; what the Patchbay shows; news lines after a mission
//     standing(), runEnd()                                    what a new run starts with; the run is over: news lines
//   }
//   Saved in localStorage 'vrstar.people': { v, nextId, roster: [{ id, name, ship, pilot, runs, out }], missing: [{ name, ship, pilot, run }],
//   aces: { id: { met, won, lost, level, habits, mood } }, standing }. Fields it does not know are kept; migrate, never wipe.
//   In the run: a wingman from the roster carries `roster` (its id here); run.data.acesOut = the aces you beat in this run.
// Emits: radio { speaker, text, color }.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { makeRng } from './map.js';
import { missionDef } from './missions.js';
import { readSave, writeSave } from './saves.js';

const KEY = 'vrstar.people';
const isPilot = (w) => !!w && typeof w.name === 'string' && !!CONFIG.classes.list[w.ship];
const count = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const seedOf = (str) => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

export function createPeople(ctx, run) {
  const C = CONFIG.run.people;
  let data, fight = null;   // fight = { aces: ids flying now, beaten: Set, killer: id, call: seconds until the first one calls you }
  const save = () => writeSave(KEY, data);
  function reload() {
    const d = readSave(KEY), o = d && typeof d === 'object' ? d : {}, aces = o.aces && typeof o.aces === 'object' ? o.aces : {};
    data = { v: 1, ...o, nextId: count(o.nextId) || 1, aces: {}, standing: {} };
    data.roster = (Array.isArray(o.roster) ? o.roster : []).filter(isPilot);
    data.missing = (Array.isArray(o.missing) ? o.missing : []).filter(isPilot);
    for (const a of C.aces) {
      const s = aces[a.id] || {};
      data.aces[a.id] = { ...s, met: count(s.met), won: count(s.won), lost: count(s.lost), level: Math.min(C.levelMax, count(s.level)), habits: (Array.isArray(s.habits) ? s.habits : []).filter((h) => C.habits[h]) };
    }
    for (const f of ['authority', 'syndicate']) data.standing[f] = Math.max(-C.standingMax, Math.min(C.standingMax, Number((o.standing || {})[f]) || 0));
  }

  // --- the roster ---
  const names = () => [...data.roster, ...data.missing].map((w) => w.name);
  function enrol(w) {   // -> did they get a place?
    const old = data.roster.find((x) => (w.roster ? x.id === w.roster : x.name === w.name));
    data.missing = data.missing.filter((x) => x.name !== w.name);
    if (old) { delete old.out; old.runs = count(old.runs) + 1; return true; }
    if (data.roster.length >= C.rosterMax) return false;
    data.roster.push({ id: 'p' + data.nextId++, name: w.name, ship: w.ship, pilot: w.pilot, runs: 1 });
    return true;
  }

  // --- the aces ---
  const aceDef = (id) => C.aces.find((a) => a.id === id);
  function aceNow(id) {   // the pilot as they fly today: a level up for each grudge, and their habits
    const a = aceDef(id), s = data.aces[id], out = { id, name: a.name, ship: a.ship, pilot: a.pilot, level: s.level, speed: 1, scale: 1 + s.level * C.levelScale };
    for (const h of s.habits) { const H = C.habits[h]; out.speed *= H.speed || 1; out.scale *= H.scale || 1; if (H.swapStyle) out.pilot = a.pilot === 'ace' ? 'hunter' : 'ace'; }
    return out;
  }
  const call = (id, text) => ctx.entities.emit('radio', { speaker: aceDef(id).name, text, color: '#ff9a3a' });
  const aceOf = (f) => (f && f.aceId && data.aces[f.aceId] ? f.aceId : null);
  ctx.entities.on('playerDestroyed', (e) => { if (fight && run.inMission) { const id = aceOf(e.killer); if (id) { fight.killer = id; call(id, aceDef(id).gloat); } } });
  ctx.entities.on('enemyDestroyed', (e) => { const id = fight && run.inMission && aceOf(e.enemy); if (id && !fight.beaten.has(id)) { fight.beaten.add(id); call(id, C.eject); } });

  const people = {
    reload,
    get roster() { return data.roster; },
    get missing() { return data.missing; },
    names,
    get startMates() { return ['wingman:1', 'wingman:2'].filter((u) => run.career.has(u)).length; },
    // Wingmen who come along on a new run: they are away until it ends.
    take(ids) {
      const out = ids.slice(0, people.startMates).map((id) => data.roster.find((w) => w.id === id)).filter(Boolean);
      for (const w of out) w.out = true;
      save(); return out;
    },
    recall() { for (const w of data.roster) delete w.out; save(); },   // (a new run starts: nobody can still be away)
    shotDown(w) {
      data.roster = data.roster.filter((x) => x.id !== w.roster);
      data.missing = [...data.missing.filter((x) => x.name !== w.name), { name: w.name, ship: w.ship, pilot: w.pilot, run: run.data.seed }].slice(-C.missingMax);
      save();
    },
    // Whoever has been missing longest, but never somebody lost on this same run or already flying with you
    stranded: () => data.missing.find((w) => w.run !== run.data.seed && !run.data.patch.some((p) => p.name === w.name)) || null,
    found(name) { const w = data.missing.find((x) => x.name === name); if (w) { data.missing = data.missing.filter((x) => x !== w); save(); } return w || null; },
    enrol(w) { const ok = enrol(w); save(); return ok; },

    acesFor(node) {
      const d = run.data, M = d && missionDef(node.kind, run.sectorDef);
      const places = M ? M.foes.filter((f) => f[3] && f[3].ace).length : 0;
      if (!places) return [];
      const rnd = makeRng(seedOf(`${d.seed}|${d.sectorIdx}|${node.id}`));
      if (M.elite && !M.solo && rnd() >= C.eliteChance && !run.rules.aceAlways) return [];
      const free = C.aces.filter((a) => !(d.acesOut || []).includes(a.id)).map((a) => ({ id: a.id, key: rnd() + (data.aces[a.id].mood === 'grudge' ? -1 : 0) }));   // (one who shot you down last time comes looking for you)
      return free.sort((a, b) => a.key - b.key).slice(0, places).map((a) => aceNow(a.id));
    },
    known: () => C.aces.map((a) => ({ id: a.id, name: a.name, ...data.aces[a.id], habits: data.aces[a.id].habits.map((h) => C.habits[h].text) })),
    missionStart(aces) { fight = { aces: aces.map((a) => a.id), beaten: new Set(), killer: null, call: C.callAfter }; },
    missionEnd(m) {
      const news = [], f = fight, d = run.data; fight = null;
      if (!f || !f.aces.length || d.trial) return news;   // (a single mission: nobody remembers it)
      d.acesOut = d.acesOut || [];
      for (const id of f.aces) {
        const s = data.aces[id], name = aceDef(id).name; s.met++;
        if (f.killer === id) { s.won++; s.level = Math.min(C.levelMax, s.level + 1); s.mood = 'grudge'; news.push(`${name} shot you down, and will remember it`); }
        if (f.beaten.has(id)) {
          s.lost++; d.acesOut.push(id);
          if (f.killer !== id) s.mood = 'scarred';
          const fresh = Object.keys(C.habits).filter((h) => !s.habits.includes(h)), h = fresh[Math.floor(Math.random() * fresh.length)];
          if (h) s.habits = [...s.habits, h].slice(-C.habitsMax);
          news.push(`${name} ejected: you will meet again on another run`);
        }
      }
      save(); return news;
    },

    standing: () => ({ ...data.standing }),
    // The run is over, however it ended: your wingmen go home, and the factions remember half of what they think of you.
    runEnd() {
      const d = run.data, home = [], full = [];
      for (const w of d.patch || []) (enrol(w) ? home : full).push(w.name);
      if (d.stats.missions > 0) for (const f of Object.keys(data.standing)) data.standing[f] = Math.max(-C.standingMax, Math.min(C.standingMax, Math.round((d.standing[f] || 0) * C.standingShare * 2) / 2)) || 0;
      save();
      return [...(home.length ? [`${home.join(', ')} wait${home.length > 1 ? '' : 's'} for you at the Patchbay`] : []), ...(full.length ? [`no room at the Patchbay for ${full.join(', ')}`] : [])];
    },
  };
  ctx.entities.add({
    name: 'people',
    update(dt) {   // the first words of an ace you meet
      if (!fight || !run.inMission || fight.call <= 0 || !fight.aces.length || (ctx.bossHail && ctx.bossHail.active)) return;   // (never over a boss's own words)
      fight.call -= dt;
      if (fight.call > 0) return;
      const id = fight.aces[0], a = aceDef(id), mood = data.aces[id].mood;
      call(id, mood === 'grudge' ? C.grudge : mood === 'scarred' ? C.scarred : a.hello);
    },
  });
  reload();
  return people;
}
