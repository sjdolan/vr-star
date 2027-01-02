// ---------------------------------------------------------------------------
// fleet.js - phase 6 of the campaign: the ships you own, the Teleporter, your wingmen (The Patch) and fighters on loan.
//
//   Saved in run.data:
//     fleet   [{ id, ship, hull, order, items }]   every ship you own; data.flag = the id of the one you fly (its hull is data.hullFrac)
//             vault = its id in storage, if it came from there (run/vault.js)
//             items = the upgrades fitted to that ship ({ id: level }). data.items is a shortcut to those of the ship you fly (not saved twice).
//             rest = true: it waits in reserve. So do wingmen and loaners with `rest`; everybody else is your SQUAD and flies with you
//             (CONFIG.run.fleet.squad at most, you included). When a mission costs you squad members, reserves take their places.
//     relics  { teleporter: true, ... }  (the rest: run/relics.js)   the TELEPORTER: when your ship dies you jump into one of your other ships that is flying with you
//     patch   [{ id, name, ship, pilot, roster }]   permanent wingmen (one life: shot down = gone for the run; between runs: run/people.js)
//     loans   [{ id, faction, ship, name, left }]   faction fighters lent for `left` more combat missions
//   Places: four fighters, one corvette and one destroyer (CONFIG.run.fleet.slots). When a slot is full, a new ship replaces one in it.
//   Any ship of yours that is shot down (by AI or under you) is LOST for the run.
//
//   Another player may fly one of your squad (src/net/campaign.js): run.mate() = that ship, wingman or loaner.
//
//   run.fleetExtras()   the pilots to add to a mission (run/missions.js missionSpec extras), in priority order
//   ctx.teleport        the hook match.js calls when your ship dies: { active(), canJump(), jump(), arrived(tp) }
// ---------------------------------------------------------------------------
import { style, ownLabel } from '../ship/style.js';
import { CONFIG } from '../config.js';
import { factionShip } from './missions.js';
import { cleanItems, priceOf } from './items.js';

const label = (k) => (CONFIG.classes.list[k] || {}).label || String(k).toUpperCase();
export const shipLabel = label;

// What you can tell an AI ship to do (run/objectives.js carries it out; it overrides the mission's own plan for that ship).
export const ORDERS = {
  free: { label: 'NO ORDERS', tag: '', text: 'Its pilot decides: picks its own fights and follows the mission plan.' },
  attack: { label: 'ATTACK OBJECTIVE', tag: 'ATTACK', text: 'Goes for the mission target: boss, destroyer, bomber or convoy. If there is none, it hunts whoever threatens what you protect, or the nearest enemy.' },
  defend: { label: 'DEFEND OBJECTIVE', tag: 'DEFEND', text: 'Stays with what you must protect: freighter, corvette or stranded pilot. If there is nothing to protect, it guards you.' },
  stay: { label: 'STAY WITH ME', tag: 'WITH YOU', text: 'Flies on your wing and only fights enemies that come close to you.' },
};

export function createFleet(ctx, run) {
  const R = CONFIG.run, FL = R.fleet;
  const D = () => run.data;

  // --- saved state ---
  run.initFleet = (d) => {   // a fresh run, or an older save that has no fleet yet
    if (!Array.isArray(d.fleet) || !d.fleet.length) { d.fleet = [{ id: 'f1', ship: d.ship || R.startShip, hull: d.hullFrac ?? 1 }]; d.flag = 'f1'; }
    if (!d.fleet.some((s) => s.id === d.flag)) d.flag = d.fleet[0].id;
    if (d.escorts === false) for (const s of d.fleet) if (s.id !== d.flag) s.rest = true;   // (an older save: one switch for all your other ships)
    delete d.escorts;
    d.relics = d.relics || {}; d.patch = d.patch || []; d.loans = d.loans || []; d.nextId = d.nextId || 10;
    d.ship = run.flagship(d).ship;
    if (d.fleet.some((s) => (s.items || {}).syncopation)) d.relics.syncopation = true;   // (a run from when it was an upgrade: now it is a relic)
    for (const s of d.fleet) s.items = cleanItems(s.items);
    const old = Object.getOwnPropertyDescriptor(d, 'items');   // (an older save had one set of upgrades, for the ship you fly)
    if (old && old.enumerable) { if (!Object.keys(run.flagship(d).items).length) run.flagship(d).items = cleanItems(old.value); delete d.items; }
    Object.defineProperty(d, 'items', { configurable: true, enumerable: false, get: () => { const f = run.flagship(d); return f ? f.items || (f.items = {}) : {}; }, set: (v) => { run.flagship(d).items = v; } });
    run.fitSquad(d);
  };
  run.flagship = (d = D()) => d.fleet.find((s) => s.id === d.flag) || d.fleet[0];
  // your other ships, in the order they get a place in a mission: destroyer and corvette first, so a full fleet does not leave them at home
  run.reserves = (d = D()) => { const at = (s) => FL.slots.indexOf(run.slotOf(s.ship)); return d.fleet.filter((s) => s.id !== d.flag).sort((a, b) => at(b) - at(a)); };
  // --- the squad: who flies with you, and who waits in reserve ---
  // everybody but you, first come first served: your ships, then loaners (use them or lose them), then The Patch
  const others = (d = D()) => [...run.reserves(d), ...d.loans, ...d.patch];
  run.squad = (d = D()) => others(d).filter((e) => !e.rest);
  run.squadFull = () => run.squad().length >= FL.squad - 1;
  run.overflowing = () => others().length > FL.squad - 1;   // more pilots than places: time to choose (run/runScreen.js shows a reminder)
  run.fitSquad = (d = D()) => { run.squad(d).slice(FL.squad - 1).forEach((e) => { e.rest = true; }); };
  run.setRest = (id, rest) => {   // false: nothing changed (you, or the squad is full)
    const e = others().find((x) => x.id === id);
    if (!e || !!e.rest === rest || (!rest && run.squadFull())) return false;
    if (rest) e.rest = true; else delete e.rest;
    run.save(); return true;
  };
  const enlist = (e) => { if (run.squadFull()) e.rest = true; return e; };   // (a newcomer flies with you if there is a place)
  const newId = (p) => `${p}${D().nextId++}`;
  const syncFlag = () => { const d = D(), f = run.flagship(); if (f) { f.hull = d.hullFrac; d.ship = f.ship; } };   // (data.hullFrac is the flagship's hull. No ship left: the run was won, but you went down on the way out, run/oratorio.js)

  // swap the ship you fly (hangar)
  run.setFlag = (id) => {
    const d = D(), to = d.fleet.find((s) => s.id === id);
    if (!to || id === d.flag) return false;
    syncFlag();
    const from = run.flagship(); if (to.rest) from.rest = true; else delete from.rest;   // (they change places)
    delete to.rest;
    d.flag = id; d.hullFrac = to.hull; d.ship = to.ship;
    run.save(); return true;
  };
  // Standing orders (hangar): each ship, wingman or loaner the AI flies keeps its own until you change it. See ORDERS below.
  run.crewOf = (id) => { const d = D(); return [...d.fleet, ...d.loans, ...d.patch].find((x) => x.id === id) || null; };
  run.setOrder = (id, order) => { const e = run.crewOf(id); if (!e) return false; e.order = ORDERS[order] && order !== 'free' ? order : null; run.save(); return true; };
  // Places in the fleet. (An older save may hold more ships than a slot allows: they all stay, but a new one means a swap.)
  run.slotOf = (ship) => FL.slots.find((s) => s.ships.includes(ship)) || FL.slots[0];
  run.shipsInSlot = (slot) => D().fleet.filter((s) => run.slotOf(s.ship) === slot);
  run.slotFull = (ship) => { const slot = run.slotOf(ship); return run.shipsInSlot(slot).length >= slot.max; };
  run.hullOf = (s) => (s.id === D().flag ? D().hullFrac : s.hull);
  // A new ship, in perfect shape. If its slot is full, `swapId` names the ship (in the same slot) that goes in exchange;
  // swap out the one you fly and you fly the new one. Returns null, changing nothing, if there is no place for it.
  run.addShip = (ship, swapId = null) => {
    const d = D(), full = run.slotFull(ship);
    const at = full ? d.fleet.findIndex((s) => s.id === swapId && run.slotOf(s.ship) === run.slotOf(ship)) : d.fleet.length;
    if (at < 0) return null;
    const s = { id: newId('f'), ship, hull: 1, items: {} }, old = d.fleet[at];
    if (old ? old.rest : run.squadFull()) s.rest = true;
    d.fleet[at] = s;
    if (old && old.vault) run.vault.remove(old.vault);
    if (old && old.id === d.flag) { d.flag = s.id; d.hullFrac = 1; d.ship = ship; }
    return s;
  };
  // what a trader gives you for one of your ships when you swap it (a damaged one is worth less; its upgrades go with it and count too)
  run.tradeIn = (s) => {
    const p = FL.ships[s.ship]; let up = 0;
    for (const [id, l] of Object.entries(s.items || {})) for (let k = 1; k <= l; k++) up += priceOf(id, k);
    return Math.round(((p ? p.price : 0) * (FL.tradeInWreck + (1 - FL.tradeInWreck) * run.hullOf(s)) + up) * FL.tradeIn / 5) * 5;
  };
  run.hasTeleporter = () => !!(D().relics || {}).teleporter;
  run.addWingman = (w) => { const d = D(); if (d.patch.length >= CONFIG.run.patch.max) return null; const e = enlist({ id: newId('w'), ...w }); d.patch.push(e); return e; };
  // --- a second player in one of your ships (src/net/campaign.js sets run.party while they are connected) ---
  // They fly fighters: no gunboat, corvette or destroyer.
  run.matesCanFly = (ship) => { const C = CONFIG.classes.list[ship] || {}; return ship !== 'corvette' && !C.capital && !C.gunboat && !C.noGuns && !C.npcOnly && !C.aiOnly; };
  const fit = (e) => !e.rest && !e.away && run.matesCanFly(e.ship);
  // Whom they fly: the one you connected them to, else a wingman of The Patch, else whoever there is; null = nobody (or no second player)
  run.mate = () => { const d = D(); if (!run.party || !d) return null; const l = run.squad().filter(fit); return l.find((e) => e.id === d.mate) || l.find((e) => d.patch.includes(e)) || l[0] || null; };
  run.setMate = (id) => { const e = run.squad().find((x) => x.id === id); if (!e || !fit(e)) return false; D().mate = id; run.save(); return true; };
  run.tagOf = (e) => { const d = D(); return (d.fleet.includes(e) ? 'ship:' : d.loans.includes(e) ? 'loan:' : 'wing:') + e.id; };
  // Nobody for them to fly: once a run, a wingman in a light fighter turns up. Returns the newcomer, or null.
  run.welcomeMate = () => {
    const d = D(); if (!run.party || !d || d.over || d.muster || run.mate() || (d.flags || {}).freeMate || run.squadFull()) return null;
    const e = run.addWingman({ ...run.makePilot(Math.random), ship: 'kestrel', pilot: 'ace' }); if (!e) return null;
    d.flags = { ...d.flags, freeMate: true }; run.save(); return e;
  };
  // hull repairs (trader, dock, after a win) fix every ship you own
  run.repairFleet = (share) => { const d = D(); d.hullFrac = Math.min(1, d.hullFrac + share); for (const s of d.fleet) if (s.id !== d.flag) s.hull = Math.min(1, s.hull + share); syncFlag(); };
  run.fleetNeedsRepair = () => { const d = D(); return d.hullFrac < 0.999 || run.reserves().some((s) => s.hull < 0.999); };

  // ships the shipyard may sell in this sector: any class you do not own yet, and a second one of a class while its slot has room
  run.shipsForSale = () => { const d = D(); return Object.entries(FL.ships).filter(([k, v]) => CONFIG.classes.list[k] && (v.from || 0) <= d.sectorIdx && (!run.slotFull(k) || !d.fleet.some((s) => s.ship === k))).map(([k]) => k); };
  run.shipPrice = (k) => Math.round(FL.ships[k].price * (1 + R.sectorPriceRise * D().sectorIdx) * run.priceMult() / 5) * 5;
  // a pilot for hire: a random name not already in The Patch
  run.makePilot = (rnd) => {
    const P = R.patch, used = new Set([...D().patch.map((w) => w.name), ...run.people.names()]), free = P.names.filter((n) => !used.has(n));
    return { name: free.length ? free[Math.floor(rnd() * free.length)] : `PILOT ${D().nextId}`, ship: P.ships[Math.floor(rnd() * P.ships.length)], pilot: P.pilots[Math.floor(rnd() * P.pilots.length)] };
  };
  // standing with the sector's owner changes its traders' prices
  run.priceMult = () => run.standingPrice() * run.rules.price;   // (a loud run's traders charge more: run/volume.js)
  run.standingPrice = () => {
    const d = D(), own = R.sectors[d.sectorIdx].faction, st = own && d.standing && d.standing[own] !== undefined ? d.standing[own] : 0;
    return Math.max(0.75, Math.min(1.25, 1 - R.loans.priceStanding * st));
  };

  // --- loans: a faction contact's job ---
  run.loanSize = (st) => { let n = 0; for (const [at, k] of R.loans.byStanding) if (st >= at) n = k; return n; };
  run.doJob = (fac) => {
    const d = D(), p = d.pending;
    if (!p || p.type !== 'contact' || p.used) return false;
    const rival = fac === 'authority' ? 'syndicate' : 'authority';
    run.shiftStanding({ [fac]: R.loans.job, [rival]: R.loans.rival });
    const n = run.loanSize(d.standing[fac] || 0), sh = factionShip('talon', fac).ship, short = CONFIG.factions[fac].short;
    d.loans = d.loans.filter((l) => l.faction !== fac);   // a new job replaces that faction's old loan
    for (let i = 0; i < n; i++) d.loans.push(enlist({ id: newId('l'), faction: fac, ship: sh, name: `${short} ${label(sh)} ${i + 1}`, left: R.loans.missions }));
    p.used = true; p.result = { fac, n };
    d.pending = null; run.save();
    return { fac, n };
  };

  // --- a mission's extra pilots: your squad (rest = the ones in reserve instead, who may join a boss fight later) ---
  run.fleetExtras = (rest = false) => {
    const d = D(), out = [], on = (e) => !!e.rest === rest;
    for (const s of run.reserves()) if (on(s)) out.push({ ship: s.ship, pilot: 'ace', name: `YOUR ${ownLabel(s.ship)}`, order: s.order, items: s.items, look: style.look(s.ship), tag: 'ship:' + s.id, level: CONFIG.difficulty.default, lives: FL.escortLives });
    for (const l of d.loans) if (on(l)) out.push({ ship: l.ship, faction: l.faction, pilot: 'ace', name: l.name, order: l.order, tag: 'loan:' + l.id, level: R.loans.level, lives: R.loans.lives });
    for (const w of d.patch) if (on(w) && !w.away) out.push({ ship: w.ship, pilot: w.pilot, name: w.name, order: w.order, tag: 'wing:' + w.id, level: w.level || R.patch.level, lives: w.lives || R.patch.lives });   // (better after a favour, away after a refused one: run/events.js)
    return out;
  };

  // --- during a mission ---
  // m = run.mission: m.flag (the ship you are in), m.lost (tags gone), m.recruits (wingmen won), m.spec.joined
  const showdown = () => !!(ctx.battle && ctx.battle.final);   // (the last battle: whoever is shot down launches again from your carrier, and no ship is lost)
  const fighterOf = (tag) => ctx.fighters.all.find((f) => f.active && f.runTag === tag);
  run.fleetBegin = (m) => {
    m.squad = run.squad().length;
    m.flag = D().flag; m.lost = new Set(); m.recruits = [];
    m.waiting = new Set((m.spec.bench || []).map((e) => e.tag));   // (in reserve: not in the fight yet)
    // owned escorts carry their damage, like your own ship
    for (const s of run.reserves()) { const f = fighterOf('ship:' + s.id); if (f && f.setHullFrac) f.setHullFrac(s.hull); }
  };
  // A ship of your reserve joins the boss fight (run/objectives.js): it brings its damage, and with the TELEPORTER it is one more to jump into
  run.reserveIn = (f) => {
    const m = run.mission, s = D().fleet.find((x) => 'ship:' + x.id === f.runTag);
    m.waiting.delete(f.runTag);
    if (s) { f.setHullFrac(s.hull); if (run.hasTeleporter() && !ctx.player.out) ctx.player.lives++; }
  };
  // the ships you could still jump into: your own ships alive on the field, nearest first (one left in the hangar is out of reach)
  const kept = (f) => (ctx.duel && ctx.duel.keeps ? ctx.duel.keeps(f) : 0);   // (the second player's ship, or the one kept for them, comes last)
  function candidates() {
    const m = run.mission, d = D();
    if (!m) return [];
    const out = [];
    for (const s of d.fleet) {
      if (s.id === m.flag || m.lost.has('ship:' + s.id)) continue;
      const f = fighterOf('ship:' + s.id);
      if (!f || f.dead || f.out) continue;
      out.push({ s, f, dist: f.position.distanceTo(ctx.ship.position) });
    }
    return out.sort((a, b) => (kept(a.f) - kept(b.f)) || a.dist - b.dist);
  }
  ctx.entities.on('playerDestroyed', () => { const m = run.mission; if (run.inMission && m && m.lost && !showdown()) { m.lost.add('ship:' + m.flag); m.adrift = false; } });
  ctx.entities.on('shipOut', (e) => {
    run.shipLost(e.ship && e.ship.runTag);
  });
  run.shipLost = (tag) => {
    const m = run.mission;
    if (!run.inMission || !m || !m.lost || !tag || m.lost.has(tag) || showdown()) return;
    m.lost.add(tag);
    if (tag.startsWith('ship:') && run.hasTeleporter() && !ctx.player.out) ctx.player.lives = Math.max(1, ctx.player.lives - 1);   // one ship fewer to jump into
  };
  ctx.teleport = {
    active: () => !!(run.inMission && run.mission && run.mission.lost && run.hasTeleporter() && !showdown()),
    canJump: () => candidates().length > 0,
    jump() { const c = candidates()[0]; if (!c) return null; run.mission.jumped = true; return takeOver(c); },
    arrived(tp) { const d = ctx.player.defenses; d.hull = Math.max(1, Math.min(d.maxHull, d.maxHull * tp.hull)); },
  };
  function takeOver(c) {
    const m = run.mission;
    // you take the escort's place (and its damage)
    const hull = c.f.maxHull ? c.f.hull / c.f.maxHull : c.s.hull;
    ctx.ship.position.copy(c.f.position); ctx.ship.quaternion.copy(c.f.quaternion);
    c.f.vanish();
    ctx.ships = ctx.ships.filter((x) => x !== c.f);
    m.flag = c.s.id;
    if (ctx.items) ctx.items.restore();             // (your old ship's upgrades come off, the new class goes on, then that ship's own upgrades)
    ctx.classes.apply(c.s.ship);
    if (ctx.items) ctx.items.apply(c.s.items, D().relics);
    return { placed: true, ship: c.s.ship, label: ownLabel(c.s.ship), hull, from: c.f };
  }

  // --- the ejector seat (ship/eject.js) ---
  ctx.entities.on('playerEjected', () => { const m = run.mission; if (run.inMission && m && m.lost && !showdown()) { m.lost.add('ship:' + m.flag); m.adrift = true; } });
  run.rescuers = () => candidates().filter((c) => !kept(c.f)).map((c) => c.f);   // your own ships that the AI flies: the only ones with a seat for you
  run.board = (f) => {
    const c = candidates().find((x) => x.f === f); if (!c) return null;
    const m = run.mission, tp = takeOver(c);
    m.adrift = m.jumped = false;
    if (run.hasTeleporter()) ctx.player.lives = Math.max(1, ctx.player.lives - 1);   // (one ship fewer to jump into)
    return tp;
  };
  // The ship that takes you home when the fight ends while you are out there: a fighter if there is one, the one in the best shape. { s, hull } or null.
  run.survivor = () => {
    const m = run.mission; if (!m || !m.lost) return null;
    const hullOf = (s) => { const f = fighterOf('ship:' + s.id); return f && f.maxHull && !f.dead ? f.hull / f.maxHull : s.hull; };
    return D().fleet.filter((s) => s.id !== m.flag && !m.lost.has('ship:' + s.id)).map((s) => ({ s, hull: hullOf(s) }))
      .sort((a, b) => FL.slots.indexOf(run.slotOf(a.s.ship)) - FL.slots.indexOf(run.slotOf(b.s.ship)) || b.hull - a.hull)[0] || null;
  };
  run.goHome = (m) => { const c = m.adrift && run.survivor(); if (!c) return null; m.flag = c.s.id; return Math.max(0.05, c.hull); };   // after the mission: you are in that ship. Returns its hull share.

  // You quit while your ship was a wreck and the TELEPORTER was about to jump: you end up in that ship. Returns its hull share.
  run.leaveWreck = (m) => {
    const c = candidates()[0];
    if (!c) return 0;
    m.flag = c.s.id;
    return c.f.maxHull ? c.f.hull / c.f.maxHull : c.s.hull;
  };

  // After the mission: lost ships, wingmen and loans go; the ship you ended in is your flagship. Returns news lines.
  run.fleetEnd = (m, combat) => {
    const d = D(), news = [];
    if (!m.lost) return news;
    // escorts that made it home keep their damage
    for (const s of run.reserves()) { const f = ctx.fighters.all.find((x) => x.runTag === 'ship:' + s.id); if (f && !m.waiting.has('ship:' + s.id) && !m.lost.has('ship:' + s.id) && s.id !== m.flag && f.maxHull) s.hull = Math.max(0.05, f.hull / f.maxHull); }
    const old = d.flag;
    if (m.flag !== old) { const L = ownLabel(run.flagship({ ...d, flag: m.flag }).ship); news.push(m.adrift ? `your ${L} brought you home: it is now your ship (the HANGAR lets you pick another)` : m.jumped ? `TELEPORTED into your ${L}: it is now your ship` : `your ${L} picked you up: it is now your ship`); d.flag = m.flag; }
    if (m.limped) {   // LAST STAND: the first of yours shot down came home after all
      const e = others(d).find((x) => run.tagOf(x) === m.limped) || d.fleet.find((x) => 'ship:' + x.id === m.limped);
      m.lost.delete(m.limped);
      if (e) { if (d.fleet.includes(e)) e.hull = R.relics.laststand.hull; news.push(`LAST STAND: ${e.name || 'your ' + ownLabel(e.ship)} limped home`); }
    }
    for (const s of [...d.fleet]) if (m.lost.has('ship:' + s.id)) { d.fleet = d.fleet.filter((x) => x !== s); if (s.vault) run.vault.remove(s.vault); news.push(`your ${ownLabel(s.ship)} was destroyed: LOST`); }
    for (const w of [...d.patch]) if (m.lost.has('wing:' + w.id)) { d.patch = d.patch.filter((x) => x !== w); run.people.shotDown(w); news.push(`${w.name} was shot down: gone for this run`); }
    for (const l of [...d.loans]) if (m.lost.has('loan:' + l.id)) { d.loans = d.loans.filter((x) => x !== l); news.push(`${l.name} (on loan) was shot down`); }
    if (combat) for (const l of [...d.loans]) { l.left--; if (l.left <= 0) { d.loans = d.loans.filter((x) => x !== l); news.push(`${l.name} returns to the ${CONFIG.factions[l.faction].short}: loan over`); } }
    for (const w of m.recruits || []) { const e = run.addWingman(w); news.push(e ? `${w.name} joins THE PATCH (your wingmen)` : `${w.name} is safe, but THE PATCH is full${run.people.enrol(w) ? ': waits for you at the Patchbay' : ''}`); }
    if (d.fleet.length) {
      const f = run.flagship(); d.ship = f.ship; delete f.rest;
      for (const e of others()) {   // reserves step up until the squad is as big as it was
        if (run.squad().length >= m.squad) break;
        if (e.rest) { delete e.rest; news.push(`${e.name || 'your ' + ownLabel(e.ship)} steps up from reserve`); }
      }
    }
    return news;
  };
  return run;
}
