// ---------------------------------------------------------------------------
// run.js - the campaign run: its state, saving, money and the mission life-cycle.
//
//   ctx.run = {
//     data            the saved state: { seed, sectorIdx, sector, current, ship, money, hullFrac, stats, over }
//     inMission       true while a mission is being flown (the launch screen hands the match over to us when it ends)
//     hasSave()       is there a run to continue?
//     open()          show the run screens (continue the saved run, or start a fresh one)
//     newRun()        throw the saved run away and start again
//     available()     the nodes you may fly next
//     startMission(node)   fly it (launchScreen.launchMission)
//     endMission(result)   called by the launch screen when the match ends (result = { outcome } | null if you quit: you keep the damage and
//                          the losses, get no pay, and the mission is closed; a boss stays open)
//     noteHull()           called just before that, while the ship's class and upgrades are still on: remembers your hull share
//     last            what the results screen shows: { outcome, node, earned, bonus, kills, hits, onBeat, perfect, repaired, victory }
//   }
//   Money: every hit on an enemy ship pays (more on the beat, most on a PERFECT beat), every kill pays, a won mission pays its bonus.
//   Hull damage carries over from mission to mission; shields refill. Death (your one life) ends the run.
//   Autosaved on the sector map (localStorage 'vrstar.run'), so reloading the page resumes the run at the map.
// Emits: runStart, runMoney { amount, total }, runMissionEnd, runOver.
// ---------------------------------------------------------------------------
import { style } from '../ship/style.js';
import { CONFIG } from '../config.js';
import { makeRng, makeSector, nodeById } from './map.js';
import { missionSpec, missionDef, scanRelief } from './missions.js';
import { placeFor } from './places.js';
import { ITEM_IDS, fits, priceOf, creditMult, maxLevel } from './items.js';
import { createFleet } from './fleet.js';
import { createVault } from './vault.js';
import { createCareer } from './career.js';
import { createPeople } from './people.js';
import { createCodex } from './codex.js';
import { volumeRules, loudSector } from './volume.js';
import { readSave } from './saves.js';
import { makeCall } from './distress.js';
import { createEvents } from './events.js';
import { singleData } from './single.js';
import { addRelics } from './relics.js';
import { addCarrier, startsCarrier, markSector, partOf } from './carrierBuild.js';

const KEY = 'vrstar.run', BEST = 'vrstar.runBest', VERSION = 2;   // (v2: phase 5b sectors)
// How to bring an older save up to date: MIGRATE[2] = (d) => { ...; d.v = 3; }. Raising VERSION without a step here ends the run a player has in progress.
const MIGRATE = {};

export function createRun(ctx) {
  const R = CONFIG.run;
  const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* storage blocked: the run just will not be saved */ } };
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  let data = null, mission = null, loud = {};
  const run = {
    get data() { return data; },
    inMission: false,
    last: null,
    best: null,
    get mission() { return mission; },
    get volume() { return (data && data.volume) || R.volume.base; },   // how hard this run is (run/volume.js; a run from before volumes: normal)
    get rules() { return volumeRules(run.volume); },
    get sectorDef() {
      const i = data.sectorIdx, v = run.volume;
      if (loud.i !== i || loud.v !== v) loud = { i, v, def: loudSector(R.sectors[i], i, v) };
      return loud.def;
    },
  };
  ctx.run = run;
  createFleet(ctx, run);   // phase 6: owned ships, Teleporter, The Patch, loans (run/fleet.js)
  addRelics(run);          // rare finds (run/relics.js)
  addCarrier(run);         // building your own carrier (run/carrierBuild.js)
  run.vault = createVault(run);   // ships kept between runs
  run.career = createCareer();    // XP, ranks and the free starting ship
  run.people = createPeople(ctx, run);   // wingmen, rival aces and factions who remember you
  run.codex = createCodex(ctx, run);   // the ships, bosses and aces you have beaten
  const readBest = () => {
    run.best = { money: 0, missions: 0, victories: 0, runs: 0, ...readSave(BEST) };
    if (run.best.victories > 0) run.career.openVolume(R.volume.base + 1);   // (you won before there were volumes)
  };
  readBest();
  run.reload = () => { data = null; run.last = null; run.vault.reload(); run.career.reload(); run.people.reload(); run.codex.reload(); style.reload(); readBest(); };   // a backup was loaded: read everything again

  function fresh() {
    const seed = (Math.random() * 4294967296) >>> 0;
    return { v: VERSION, seed, rs: 1, sectorIdx: 0, sector: null, current: null, ship: run.career.starter, money: 0, hullFrac: 1, over: false, pending: null, volume: run.career.volume, oratorio: run.career.oratorio, again: run.best.victories > 0, carrier: startsCarrier(run.career.oratorio, run.career.volume),
      standing: run.people.standing(), acesOut: [], story: [], flags: {}, sectorWins: 0,
      stats: { missions: 0, kills: 0, hits: 0, onBeat: 0, perfect: 0, earned: 0 } };
  }
  function buildSector() {
    // each sector's map comes from the run's seed + its index, so the same run always has the same maps
    data.sector = makeSector(R.sectors[data.sectorIdx], makeRng(data.seed + data.sectorIdx * 7919), data.sectorIdx);
    if (data.carrier) markSector(data.sector, R.sectors[data.sectorIdx], makeRng(data.seed + data.sectorIdx * 7919 + 4242), data.seed + data.sectorIdx);   // (dice of its own: the map stays the same)
  }
  const save = () => { if (!data.trial) store(KEY, JSON.stringify(data)); };   // (a single mission is never saved: run/single.js)
  run.save = save;
  function validSave(d) {
    while (d && d.v < VERSION && MIGRATE[d.v]) MIGRATE[d.v](d);
    return d && d.v === VERSION && d.sector && Array.isArray(d.sector.rows) && R.sectors[d.sectorIdx] && !d.over && Number.isFinite(d.money) && Number.isFinite(d.hullFrac);
  }
  run.hasSave = () => { try { return validSave(JSON.parse(load(KEY) || 'null')); } catch (e) { return false; } };
  run.summary = () => { try { const d = JSON.parse(load(KEY) || 'null'); return validSave(d) ? d : null; } catch (e) { return null; } };

  run.newRun = () => {
    run.vault.recall(); run.people.recall();
    data = fresh(); run.initFleet(data); buildSector(); run.last = null;
    data.story = [data.carrier ? 'build_start' : 'intro', 'arrive_' + R.sectors[0].id];   // story cards (run/story.js) come first, then the free upgrade
    data.pending = { type: 'reward', offers: pickOffers(run.career.has('offers') ? R.career.rankOffers : R.rewardChoices), from: 'START' };   // a free upgrade to start with (pick one, or skip for credits)
    data.muster = run.vault.ships.length > 0 || (run.people.startMates > 0 && run.people.roster.length > 0);   // ships in storage, or wingmen waiting: first choose who comes along (run.muster)
    save();
    ctx.entities.emit('runStart', {});
  };
  // The start of a run: the stored ships you take (vault ids). You fly the first one; the starter comes too if there is a place for it.
  // mates: the wingmen from the roster who come along (run/people.js ids).
  run.muster = (ids, mates = []) => {
    if (!data || !data.muster) return;
    const starter = data.fleet[0], taken = run.vault.take(ids);
    if (taken.length) {
      data.fleet = taken.map((s) => ({ id: `f${data.nextId++}`, ship: s.ship, hull: 1, items: { ...s.items }, vault: s.id }));
      if (!run.slotFull(starter.ship)) data.fleet.push(starter);
      data.flag = data.fleet[0].id; data.hullFrac = 1; data.ship = data.fleet[0].ship;
    }
    for (const w of run.people.take(mates)) run.addWingman({ name: w.name, ship: w.ship, pilot: w.pilot, roster: w.id });
    run.fitSquad(); data.muster = false; save();
  };
  run.resume = () => {
    const d = run.summary();
    if (!d) { run.newRun(); return; }
    data = d; run.last = null;
    data.pending = data.pending || null; data.rs = data.rs || 1;   // (saves from the first build have none of these)
    for (let q = data.pending; q; q = q.next) if (q.type !== 'relic') for (const k of ['offers', 'stock']) if (q[k]) q[k] = q[k].filter((e) => (e.id || e) !== 'syncopation');   // (it was an upgrade once, now a relic)
    data.standing = data.standing || { authority: 0, syndicate: 0 }; data.story = data.story || []; data.flags = data.flags || {}; data.sectorWins = data.sectorWins || 0;
    run.initFleet(data);   // (a save from before phase 6: the ship you fly becomes your fleet of one)
  };
  run.available = () => {
    if (!data) return [];
    if (!data.current) return data.sector.rows[0];
    const n = nodeById(data.sector, data.current);
    return n ? n.next.map((id) => nodeById(data.sector, id)) : [];
  };
  // however a run ends, the ships from storage that are still in one piece go home
  // (so do your wingmen). Returns news lines.
  const sendHome = () => {
    const ships = data.fleet.filter((s) => s.vault);
    for (const s of ships) run.vault.home(s.vault, s.items);
    return [...(ships.length ? [`${ships.length} ship${ships.length > 1 ? 's' : ''} from storage came home`] : []), ...run.people.runEnd()];
  };
  run.abandon = () => { if (!data && run.hasSave()) run.resume(); if (data && !data.over) sendHome(); data = null; store(KEY, null); run.last = null; };

  // --- Money ---
  function pay(amount, items = null) {   // items: of the ship the second player flies, for what they earn
    if (!mission || amount <= 0) return;
    const me = data.fleet.find((s) => s.id === mission.flag) || run.flagship();   // (the ship you are in now: its Salvage Rig counts)
    amount *= creditMult(items || me.items) * run.payMult();
    mission.money += amount;
    ctx.entities.emit('runMoney', { amount, total: data.money + mission.money });
  }
  run.award = (amount) => pay(amount);
  // A pilot you rescued and brought home (rescue mission): kept on the run for the wingman roster (design doc phase 6, The Patch)
  run.noteRescued = (name) => {
    if (!data || data.trial) return; data.rescued = data.rescued || []; if (!data.rescued.includes(name)) data.rescued.push(name);
    const old = run.people.found(name);   // (a wingman you lost on an earlier run comes back in the ship they flew)
    if (mission && mission.recruits && !mission.recruits.some((w) => w.name === name)) mission.recruits.push({ name, ship: old ? old.ship : 'talon', pilot: old ? old.pilot : 'ace' });   // joins The Patch when the mission ends
  };   // credits from a mission script (run/objectives.js: rings, ore)
  ctx.entities.on('hit', (e) => {
    if (!run.inMission || !mission || (e.target && e.target.ore)) return;
    if (e.chord) return;   // (an added bolt of the Power Chord: more damage, not more credits)
    mission.hits++;
    if (e.perfect) mission.perfect++;
    if (e.perfect || e.grade === 'fair' || e.heavy) mission.onBeat++;
    if (e.target && e.target.noPay) return;   // (a fighter the boss launched again: run/objectives.js bossLaunches)
    pay(hitPay(e) * (e.pays || 1) * share() * comboPay(e.shot !== undefined && ctx.rhythm ? ctx.rhythm.comboStep : 0));   // (pays: THE DROP stands for several shots)
  });
  const hitPay = (e) => (e.perfect ? R.money.perfect : e.grade === 'fair' ? R.money.fair : e.heavy ? R.money.onBeat : R.money.hit);
  const comboPay = (step) => CONFIG.rhythm.combo.pay[step] || 1;   // (your combo makes hits on the beat worth more)
  const share = () => (mission.two ? CONFIG.net.campaign.pay : 1);   // (two players: both earn, half as much each)
  run.mateHit = (e, items) => { if (run.inMission && mission && mission.two) pay(hitPay(e) * (e.pays || 1) * share() * comboPay(e.combo), items); };
  // your timing, for the XP: every trigger press counts (a miss while jammed too)
  ctx.entities.on('rhythmShot', (e) => { if (run.inMission && mission) mission.shots[e.grade]++; });
  for (const miss of ['rhythmMiss', 'rhythmJammed']) ctx.entities.on(miss, () => { if (run.inMission && mission) mission.misses++; });
  ctx.entities.on('enemyDestroyed', (e) => {
    if (!run.inMission || !mission) return;
    const mate = mission.two && e.killer && e.killer.remote && !e.killer.remote.ai;   // (the second player's kill pays into your purse)
    if (!e.byPlayer && !mate) return;
    if (e.byPlayer) mission.kills++;
    if (!(e.enemy && e.enemy.noPay)) pay(R.money.kill * share(), mate ? e.killer.slot.items || {} : null);
  });
  run.currentMoney = () => Math.round((data ? data.money : 0) + (mission ? mission.money : 0));

  // --- Mission life-cycle ---
  run.placeOf = (node) => data.place || placeFor(node, run.sectorDef, data.seed);
  // (only = the tag of the one wingman who flies with you: a favour)
  run.specFor = (kind, row = 0, aces = [], only = null) => missionSpec(kind, data.ship, run.sectorDef, row, data.sectorIdx, data.standing, Math.random, only ? [...run.fleetExtras(), ...run.fleetExtras(true)].filter((e) => e.tag === only) : run.fleetExtras(), aces, run.together(kind) ? run.tagOf(run.mate()) : null, run.fleetExtras(true));
  // A second player flies along in this mission (src/net/campaign.js)?
  run.together = (kind) => !!run.party && !data.trial && CONFIG.net.campaign.missions.includes(kind) && !!run.mate();
  // flyMission = the way in for a player: loads in small steps first (loading.js). startMission = at once (the test scripts).
  run.flyMission = (node) => {
    const two = run.together(node.kind), plan = planMission(node), spec = two ? run.party.prepare(plan) : plan;
    ctx.loadMission(spec, () => begin(node, spec, two));
  };
  run.startMission = (node) => begin(node, planMission(node));
  function planMission(node) {
    const spec = run.events.hunters(run.specFor(node.kind, node.row, run.people.acesFor(node), node.wing ? 'wing:' + node.wing : null), node.kind, node.row);
    if (node.caller) for (const s of spec.lobby.slots) if (s.role === 'caller') s.paint = node.caller;   // (whose freighter called)
    spec.map = run.placeOf(node);   // (where on the way to the core: run/places.js)
    // Music: a boss has its faction's own track; other missions take the usual songs in turn (the seed picks which comes first).
    if (!Number.isInteger(spec.track)) {
      data.songsPlayed = data.songsPlayed || 0;
      spec.track = R.songs[(data.seed + data.songsPlayed++) % R.songs.length];
      save();
    }
    // with the TELEPORTER every other ship of yours that flies with you is one more "life" (match.js asks ctx.teleport where to put you)
    const me = spec.lobby.slots[0];
    me.lives = R.playerLives + (run.hasTeleporter() ? spec.joined.filter((e) => e.tag.startsWith('ship:')).length : 0);
    spec.tempo = run.rules.tempo;
    if (ctx.oratorio && ['scan', 'showdown'].includes(ctx.oratorio.chapterFor(node, spec))) {   // (the scan of the Oratorio, or the last battle against it: somebody will come and help)
      const here = new Set(spec.lobby.slots.map((s) => s.name));
      spec.relief = scanRelief(data.standing, data.trial ? [] : run.people.roster.filter((w) => !w.out && !here.has(w.name)), () => run.makePilot(Math.random));
      spec.lobby.slots.push(...spec.relief.slots);
    }
    return spec;
  }
  function begin(node, spec, two = false) {
    mission = { node, two, money: 0, hits: 0, onBeat: 0, perfect: 0, kills: 0, shots: { perfect: 0, good: 0, fair: 0 }, misses: 0 };
    run.inMission = true;
    mission.spec = spec;
    ctx.fighters.ensure(mission.spec.lobby.slots.length - 1);
    ctx.launchMission({ ...spec, hullFrac: data.hullFrac, endOnPlayerOut: true, items: data.items, relics: data.relics });
    run.fleetBegin(mission); run.people.missionStart(mission.spec.aces); run.codex.missionStart();
    ctx.entities.emit('runMoney', { amount: 0, total: Math.round(data.money) });
  }

  // SINGLE MISSION (run/single.js): a throwaway run of one mission. The campaign you have in progress is on disk, and stays as it is.
  run.startSingle = (setup, smooth = false) => {
    const s = singleData(setup);
    data = s.data; run.last = null; run.initFleet(data); (smooth ? run.flyMission : run.startMission)(s.node);
  };
  function endSingle(result) {   // no pay, XP, codex, losses or standing: only what happened
    const m = mission, lost = [...m.lost].filter((t) => t !== 'ship:' + m.flag).map((t) => ctx.fighters.all.find((f) => f.runTag === t)).filter(Boolean).map((f) => f.name);
    run.people.missionEnd(m); data = null; mission = null;
    ctx.entities.emit('singleOver', { outcome: result ? result.outcome : 'quit', detail: (m.encore && (m.encore.chapter === 'showdown' ? (m.encore.beaten ? 'the Oratorio is destroyed' : 'the Oratorio is still there') : m.encore.scanned ? `the Oratorio is scanned${m.encore.escaped ? ', and you got away' : ''}` : m.encore.fell ? 'you did not get away' : 'you got away')) || (result && (result.detail || (result.outcome === 'fail' && result.names))) || '', label: m.spec.label, kills: m.kills, lost, time: ctx.game.sortieTime });
  }

  // The second player is gone in the middle of a mission: back to the map as if it had never been flown (then call ctx.openMenu(null)).
  run.scrapMission = () => { if (mission && run.inMission) mission.scrapped = true; };
  let endHull = 1;
  run.noteHull = () => { endHull = Math.max(0, Math.min(1, ctx.player.defenses.hullFraction)); };
  run.endMission = (result) => {
    const m = mission, node = m.node, kind = node.kind;   // (a signal's stop gets its own kind back in events.missionEnd)
    run.inMission = false;
    if (data.trial) { endSingle(result); return; }
    if (m.scrapped && !result) { run.people.missionStart([]); run.people.missionEnd(m); run.codex.missionStart(); mission = null; ctx.entities.emit('runScrapped', {}); return; }
    if (!result && m.encore && m.encore.chapter !== 'showdown') { m.encore.fell = !m.encore.escaped; result = { outcome: 'win', names: '', core: true }; }   // (you quit, but the last boss is down: won)
    const def = missionDef(node.kind, run.sectorDef), sec = run.sectorDef;
    const lastBoss = node.kind === 'boss' && data.sectorIdx + 1 >= R.sectors.length;   // (read before a win moves you on to the next sector)
    m.money = Math.round(m.money);
    const openWas = run.career.volumeOpen;
    const out = { node, kind: node.kind, label: def.label, earned: m.money, bonus: 0, kills: m.kills, hits: m.hits, onBeat: m.onBeat, perfect: m.perfect, repaired: 0, victory: false, fleet: [] };
    endCall();   // (a distress call is dealt with, however it went)
    if (!result && ctx.player.dead) endHull = run.leaveWreck(m);   // you quit while waiting to teleport: you are in that ship now
    if (result && (result.outcome === 'win' || result.outcome === 'fail')) endHull = run.goHome(m) ?? endHull;   // the fight ended while you were out in your ejector seat (ship/eject.js)
    out.fleet = run.fleetEnd(m, !def.solo && def.foes.length > 0);   // lost ships / wingmen / loans; the ship you ended in is now yours to fly
    out.fleet.unshift(...run.people.missionEnd(m));
    if (!result) {                                            // you quit: no pay, but the damage and losses are real and the mission is gone (a boss waits for you)
      out.outcome = 'retreat'; out.earned = 0; out.stays = node.kind === 'boss';
      data.hullFrac = Math.max(R.minHull, endHull); run.repairFleet(0); out.hullFrac = data.hullFrac;
      if (!out.stays) { node.done = true; data.current = node.id; }
      save();
    } else if (result.outcome === 'win') {
      const bonus = Math.round((def.bonus + (m.spec.squadPay || 0)) * run.payMult());   // (more for the enemies your squad drew: missions.js growFoes)
      out.outcome = 'win'; out.bonus = bonus; out.detail = result.detail || '';   // (a mission script's pay breakdown, run/objectives.js)
      data.money += m.money + bonus;
      const before = endHull;
      data.hullFrac = before; run.repairFleet(run.rules.noRepair || run.hasRelic('overdrive') ? 0 : R.repairAfterWin);   // (every ship you own gets the repair)
      out.repaired = data.hullFrac - before; out.hullFrac = data.hullFrac;
      node.done = true; data.current = node.id;
      const s = data.stats; s.missions++; s.kills += m.kills; s.hits += m.hits; s.onBeat += m.onBeat; s.perfect += m.perfect; s.earned += m.money + bonus;
      if (node.kind !== 'boss') {   // standing: a win against a faction's ships in its sector shifts how the two "friend or foe" factions see you
        if (node.caller) { const other = node.caller === 'authority' ? 'syndicate' : 'authority'; shiftStanding({ [node.caller]: R.distress.standing, [other]: R.distress.rival }); out.fleet.unshift(`${CONFIG.factions[node.caller].short} standing +${R.distress.standing}, ${CONFIG.factions[other].short} ${R.distress.rival}`); }
        const had = data.standing.syndicate || 0;
        if (result.sided) out.fleet.unshift(choseSide(result.sided, true));   // (crossfire)
        else if (def.foes.length) shiftStanding((R.standing.onWin || {})[sec.faction]);
        data.sectorWins++;
        if (sec.id === 'syndicate' && data.sectorWins === 1 && !data.flags.offer) { data.flags.offer = true; data.story.push('offer_syndicate'); }   // the Fat Cat calls
        else if (!result.sided && sec.id === 'syndicate' && had > data.standing.syndicate && rng()() < R.standing.overlook.chance) {   // ...and may call again: a cut of this mission's pay, and he forgets it
          data.overlook = { price: Math.max(1, Math.round((m.money + bonus) * R.standing.overlook.cut)), standing: had - data.standing.syndicate };
          data.story.push('offer_overlook');
        }
      }
      out.story = []; out.place = sec.name;   // (a beaten boss's page belongs to the sector you have just won, not to the next one)
      if (node.kind === 'boss') {
        const e = out.encore = m.encore || null;   // (the Oratorio came: run/oratorio.js)
        if (e) { data.encore = { ...e }; run.career.meet(e.scanned ? 2 : 1); out.story.push('core_' + e.chapter); } else out.story.push('beaten_' + sec.id);
        const part = data.carrier && partOf(sec); if (part && !data.carrier.parts.includes(part)) { data.carrier.parts.push(part); out.story.push('part_' + part); }
        if (data.sectorIdx + 1 < R.sectors.length) { data.sectorIdx++; data.current = null; data.sectorWins = 0; buildSector(); data.crossroads = true; }   // (carry on or retire: run.carryOn / run.retire)
        else { out.victory = true; data.over = true; data.crossroads = true; if (!e) out.story.push('ending'); }
      }
      if (!out.victory) {
        data.pending = { type: 'reward', offers: pickOffers(R.rewardChoices), from: def.label };   // pick 1 of 3 (or skip) before the map
        if (node.kind === 'boss' && R.fleet.bossShip) { const ks = shuffled(run.shipsForSale().filter((k) => R.fleet.bossShips.includes(k))); if (ks.length) data.pending.offers[data.pending.offers.length - 1] = 'ship:' + ks[0]; }   // a boss pays out a free ship (no room for it? you may swap one of yours)
      }
      if (!out.victory && run.haulOf(node)) data.pending.offers.push('carrier:' + run.haulOf(node));   // (a marked mission: or take this, for the carrier)
      if (!out.victory && R.relics.from.includes(kind)) {   // a hard one: first a relic (pick 1 of 2), then the upgrade
        const offers = run.rollRelics(rng(), R.relics.choices);
        if (offers.length) data.pending = { type: 'relic', offers, from: def.label, next: data.pending };
      }
      if (out.victory) out.fleet.push(...finishRun(true)); else save();
    } else if (result.outcome === 'fail') {                  // a cargo mission failed but you got away: no bonus or reward, the run goes on
      out.outcome = 'fail'; out.why = result.names || ''; out.rescued = !!result.rescued; out.stays = out.rescued && node.kind === 'boss';   // (rescued: a ship of yours collected you after a lost fight. A boss waits for you)
      data.money += m.money;
      data.hullFrac = Math.max(R.minHull, endHull); run.repairFleet(0); out.hullFrac = data.hullFrac;
      if (!out.stays) { node.done = true; data.current = node.id; }
      if (result.sided) out.fleet.unshift(choseSide(result.sided, false));   // (crossfire)
      const s = data.stats; s.kills += m.kills; s.hits += m.hits; s.onBeat += m.onBeat; s.perfect += m.perfect; s.earned += m.money;
      save();
    } else {                                                  // beaten (or a draw): the run is over
      out.outcome = 'lose'; out.stranded = !!result.stranded; out.showdown = !!(m.encore && m.encore.fought);
      data.over = true; data.money += m.money;
      const s = data.stats; s.kills += m.kills; s.hits += m.hits; s.onBeat += m.onBeat; s.perfect += m.perfect; s.earned += m.money;
      out.fleet.push(...finishRun(false));
    }
    if (!data.over) run.events.missionEnd(out, node, kind);
    out.fleet.push(...run.codex.missionEnd());
    out.xp = run.career.earn(out.outcome, kind, lastBoss, m, ctx.mix.missionXp);   // (an easier mix earns less)
    out.total = data.money; out.volume = run.volume;
    if (out.victory) {
      run.career.openVolume(run.volume + 1);
      if (run.career.volumeOpen > openWas) out.louder = run.career.volumeOpen;
      else if (run.volume >= run.career.volumeCap && run.career.oratorio < 2) out.locked = run.career.volumeCap + 1;   // (won, but the Oratorio is not scanned yet)
    }
    run.last = out; mission = null;
    ctx.entities.emit('runMissionEnd', out);
  };
  function finishRun(won) {
    const news = sendHome();
    store(KEY, null);
    const b = run.best;
    b.runs++; b.money = Math.max(b.money, data.money); b.missions = Math.max(b.missions, data.stats.missions); if (won) { b.victories++; b.volumes = { ...b.volumes, [run.volume]: ((b.volumes || {})[run.volume] || 0) + 1 }; }   // (wins per volume)
    store(BEST, JSON.stringify(b));
    ctx.entities.emit('runOver', { won });
    return news;
  }

  // --- Standing (phase 5b): -5..+5 with the Authority and the Syndicate (CONFIG.run.standing) ---
  function shiftStanding(d) {
    if (!d || !data.standing) return;
    const S = R.standing;
    for (const [k, v] of Object.entries(d)) data.standing[k] = Math.max(S.min, Math.min(S.max, (data.standing[k] || 0) + v));
  }
  // CROSSFIRE: the side you fought for likes you better, won or lost, and the other one does not -> a line for the results
  function choseSide({ faction, other }, won) {
    const [up, down] = won ? R.standing.sided.won : R.standing.sided.lost;
    shiftStanding({ [faction]: up, [other]: down });
    return `${CONFIG.factions[faction].short} standing +${up}, ${CONFIG.factions[other].short} ${down}`;
  }
  run.shiftStanding = (d) => { shiftStanding(d); save(); };
  // --- Story cards (run/story.js): queued in data.story, shown by the run screen before anything else ---
  run.nextStory = () => (data && data.story && data.story.length ? data.story[0] : null);
  run.doneStory = () => { if (data && data.story && data.story.length) { data.story.shift(); save(); } };
  // The Fat Cat's offers (story.js `choice`): pay (credits for standing) or refuse
  //   'offer' = his deal after your first win;  'overlook' = he forgets the mission you just won (data.overlook) for a cut of its pay
  run.offerTerms = (choice) => {
    const O = R.standing.offer, sgn = (v) => (v > 0 ? '+' : '') + v;
    if (choice === 'overlook') { const o = data.overlook || { price: 0, standing: 0 }; return { price: o.price, note: `pay: Syndicate ${sgn(o.standing)}   |   refuse: no change` }; }
    return { price: O.price, note: `pay: Syndicate ${sgn(O.pay.syndicate)}, Authority ${sgn(O.pay.authority)}   |   refuse: Syndicate ${sgn(O.refuse.syndicate)}, Authority ${sgn(O.refuse.authority)}` };
  };
  run.answerOffer = (pay, choice = 'offer') => {
    if (choice === 'overlook') {
      const o = data.overlook;
      if (pay && o) { if (data.money < o.price) return false; data.money -= o.price; shiftStanding({ syndicate: o.standing }); }
      data.overlook = null; save(); return true;
    }
    const O = R.standing.offer;
    if (pay) { if (data.money < O.price) return false; data.money -= O.price; shiftStanding(O.pay); data.flags.paid = true; }
    else shiftStanding(O.refuse);
    save(); return true;
  };

  // --- The distress call (run/distress.js): the message is a story card that stays queued until you fly on, or the mission it led to is over ---
  // (so a page closed in mid-flight comes back to the same message, with the same truth behind it)
  function endCall() { if (data.distress) { data.distress = null; data.story = data.story.filter((id) => id !== 'distress'); } }
  run.answerCall = () => { const n = nodeById(data.sector, data.distress.node); n.kind = data.distress.kind; n.caller = data.distress.faction; return n; };   // the mission to fly
  run.ignoreCall = () => { const n = nodeById(data.sector, data.distress.node); n.kind = data.distress.was || 'distress'; delete n.caller; n.done = true; data.current = n.id; endCall(); save(); };

  // --- Items: rewards, the trader and the repair dock ---
  run.events = createEvents(run, { data: () => data, save, shiftStanding, nextOwed, distress: hearCall });   // what an UNKNOWN SIGNAL turns out to be
  // Upgrade cards an event still owes you: they wait until the screen that is open now is done. top = straight to Mk II.
  function nextOwed() {
    while (!data.pending && data.owed && data.owed.length) {
      const o = data.owed.shift();
      if (o.relic && !run.hasRelic(o.relic)) { data.pending = { type: 'relic', offers: [o.relic], from: o.from, event: true }; return; }   // (found one like it since? Then it is the upgrade)
      data.pending = { type: 'reward', offers: [], from: o.from, top: !!o.top }; data.pending.offers = pickOffers(o.n);
      if (!data.pending.offers.length) { data.pending = null; data.money += R.skipCredits; }   // (nothing left to upgrade)
    }
  }
  const rng = () => makeRng((data.seed ^ Math.imul(data.rs++, 2654435761)) >>> 0);
  function shuffled(arr) { const r = rng(), a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function pickOffers(n) { return shuffled(ITEM_IDS.filter((id) => run.career.has('item:' + id) && run.fitChoices(id).length)).slice(0, n); }
  // (a second level costs more, so the price depends on the ship; without one: the cheapest fit)
  run.itemPrice = (id, s = null) => Math.round(priceOf(id, s ? run.nextLevel(id, s) : Math.min(maxLevel(id), ...run.fitChoices(id).map((x) => run.nextLevel(id, x))), data.sectorIdx) * run.priceMult() / 5) * 5;
  // what a shelf entry costs: an upgrade, a ship, the Teleporter or a pilot for hire (prices rise by sector; standing with the owner helps)
  run.stockPrice = (e) => {
    const rise = (1 + R.sectorPriceRise * data.sectorIdx) * run.priceMult(), r5 = (v) => Math.round(v / 5) * 5;
    if (e.id.startsWith('ship:')) return run.shipPrice(e.ship);
    if (e.id === 'relic:teleporter') return r5(R.fleet.teleporter.price * rise);
    if (e.id === 'pilot') return r5(R.patch.hirePrice * rise);
    return run.itemPrice(e.id);
  };
  run.repairPrice = () => Math.round(R.repairPrice * run.priceMult() / 5) * 5;
  // Upgrades belong to one ship. nextLevel: what this ship would get; fitChoices: the ships that can take it (overhaul: that already have it).
  run.nextLevel = (id, s) => Math.max(data.pending && data.pending.top ? 2 : 1, ((s.items || {})[id] || 0) + 1);
  run.canFit = (id, s, overhaul = false) => fits(id, s.ship) && run.nextLevel(id, s) <= maxLevel(id) && (!overhaul || run.nextLevel(id, s) > 1);
  run.fitChoices = (id, overhaul = false) => [run.flagship(), ...run.reserves()].filter((s) => run.canFit(id, s, overhaul));
  // the ship an upgrade goes to: the one asked for, else the one you fly, else the first that can take it (null = it cannot go there)
  const target = (id, shipId, overhaul) => { const c = run.fitChoices(id, overhaul); return shipId ? c.find((s) => s.id === shipId) || null : c[0] || null; };
  const give = (id, s) => { s.items = { ...s.items, [id]: run.nextLevel(id, s) }; };
  const clearPending = () => { data.pending = null; nextOwed(); save(); };

  // the reward after a won mission: take one (id), or skip (null) for a few credits
  // (shipId: the ship that gets the upgrade; or, when a free ship has no place in the fleet, the ship of yours that goes:
  // without one, nothing happens and the offer stays)
  run.takeReward = (id, shipId = null) => {
    if (!data.pending || data.pending.type !== 'reward') return false;
    if (id && id.startsWith('ship:') && data.pending.offers.includes(id)) { if (!run.addShip(id.slice(5), shipId)) return false; }
    else if (id && id.startsWith('carrier:') && data.pending.offers.includes(id)) { if (!run.fitCarrier(id.slice(8))) return false; }
    else if (id && data.pending.offers.includes(id)) { const s = target(id, shipId); if (!s) return false; give(id, s); } else data.money += run.skipPay(R.skipCredits);
    clearPending(); return true;
  };
  // a relic after a hard mission: take one, or neither (null) for a few credits. Whatever was waiting behind it (the upgrade) comes next.
  run.takeRelic = (id) => {
    const p = data.pending;
    if (!p || p.type !== 'relic' || (id && (!p.offers.includes(id) || !run.giveRelic(id)))) return false;
    if (!id) data.money += run.skipPay(R.relics.skip);
    data.pending = p.next || null; nextOwed(); save(); return true;
  };
  run.skipPay = (v) => Math.round(v * run.payMult());
  // choosing a non-combat node: its screen opens (saved, so a reload comes back to it)
  // (the message first; you are not there until you answer it or fly on)
  function hearCall(node) {
    let h = data.seed; for (const c of node.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    data.distress = { node: node.id, was: node.kind, ...makeCall(makeRng(h >>> 0), run.sectorDef) }; data.story.push('distress'); save();
  }
  run.visit = (node) => {
    if (node.kind === 'signal') { run.events.visit(node); return; }
    if (node.kind === 'distress') { hearCall(node); return; }   // (a map from before the signals)
    data.current = node.id; node.done = true;
    if (node.kind === 'trader') {
      const stock = pickOffers(R.shopItems - run.rules.shopLess).map((id) => ({ id, sold: false }));
      for (const k of shuffled(run.shipsForSale()).slice(0, R.fleet.shipOffers)) stock.push({ id: 'ship:' + k, ship: k, sold: false });   // the shipyard
      if (!run.hasTeleporter()) stock.push({ id: 'relic:teleporter', sold: false });
      if (data.patch.length < R.patch.max) stock.push({ id: 'pilot', pilot: run.makePilot(rng()), sold: false });   // a pilot for hire
      data.pending = { type: 'shop', stock, repairSold: false };
    } else if (node.kind === 'contact') data.pending = { type: 'contact', used: false };
    else data.pending = { type: 'dock', used: false };
    save();
  };
  // shipId: the ship an upgrade is for; or the ship you trade in when a new one has no place in the fleet (its value comes off the price)
  run.buy = (i, shipId = null) => {
    const p = data.pending, e = p && p.type === 'shop' && p.stock[i];
    if (!e || e.sold) return false;
    const fit = !e.ship && ITEM_IDS.includes(e.id) ? target(e.id, shipId) : null;
    if (ITEM_IDS.includes(e.id) && !fit) return false;
    let price = fit ? run.itemPrice(e.id, fit) : run.stockPrice(e);
    if (e.ship && run.slotFull(e.ship)) { const old = data.fleet.find((s) => s.id === shipId); if (!old) return false; price -= run.tradeIn(old); }
    if (data.money < price) return false;
    if (e.id.startsWith('ship:')) { if (!run.addShip(e.ship, shipId)) return false; }
    else if (e.id === 'relic:teleporter') data.relics.teleporter = true;
    else if (e.id === 'pilot') { if (!run.addWingman(e.pilot)) return false; }
    else give(e.id, fit);
    data.money -= price; e.sold = true; save(); return true;
  };
  run.buyRepair = () => {
    const p = data.pending;
    if (!p || p.type !== 'shop' || p.repairSold || data.money < run.repairPrice() || !run.fleetNeedsRepair()) return false;
    data.money -= run.repairPrice(); run.repairFleet(R.repairShare); p.repairSold = true; save(); return true;
  };
  run.dockRepair = () => { const p = data.pending; if (!p || p.type !== 'dock' || p.used) return false; run.repairFleet(R.dockRepairShare); clearPending(); return true; };
  run.dockUpgrade = (id, shipId = null) => { const p = data.pending, s = p && p.type === 'dock' && !p.used ? target(id, shipId, true) : null; if (!s) return false; give(id, s); clearPending(); return true; };
  run.leave = () => { if (data && data.pending && !['reward', 'relic'].includes(data.pending.type)) clearPending(); };
  run.upgradableOwned = () => ITEM_IDS.filter((id) => run.fitChoices(id, true).length);

  // --- The end of a sector: carry on, or retire and put one ship into storage for later runs (run/vault.js) ---
  run.carryOn = () => {
    if (!data || !data.crossroads) return;
    data.crossroads = false; data.story.push('arrive_' + R.sectors[data.sectorIdx].id); save();
  };
  // Store a ship you gained and end the run (after the last sector the run is over already). replaceId: see vault.add. False = nothing changed.
  run.retire = (id, replaceId = null) => {
    const s = data && data.crossroads ? data.fleet.find((x) => x.id === id) : null;
    if (!s || (!s.vault && !run.vault.add(s.ship, s.items, replaceId))) return false;   // (one that came from storage has its place there already)
    if (replaceId) for (const x of data.fleet) if (x.vault === replaceId) x.vault = null;   // (it gave up its place)
    data.crossroads = false;
    if (data.over) return true;
    data.over = true;
    run.last = { outcome: 'retired', label: '', stored: s.ship, fleet: finishRun(false), total: data.money };
    return true;
  };
  return run;
}
