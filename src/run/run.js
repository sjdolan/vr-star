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
import { CONFIG } from '../config.js';
import { makeRng, makeSector, nodeById } from './map.js';
import { missionSpec, missionDef } from './missions.js';
import { placeFor } from './places.js';
import { upgradable, priceOf, creditMult, maxLevel } from './items.js';
import { createFleet, shipLabel } from './fleet.js';

const KEY = 'vrstar.run', BEST = 'vrstar.runBest', VERSION = 2;   // (v2: phase 5b sectors; an older save starts a fresh run)

export function createRun(ctx) {
  const R = CONFIG.run;
  const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* storage blocked: the run just will not be saved */ } };
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  let data = null, mission = null;
  const run = {
    get data() { return data; },
    inMission: false,
    last: null,
    best: JSON.parse(load(BEST) || 'null') || { money: 0, missions: 0, victories: 0, runs: 0 },
    get mission() { return mission; },
    get sectorDef() { return R.sectors[data.sectorIdx]; },
  };
  ctx.run = run;
  createFleet(ctx, run);   // phase 6: owned ships, Teleporter, The Patch, loans (run/fleet.js)

  function fresh() {
    const seed = (Math.random() * 4294967296) >>> 0;
    return { v: VERSION, seed, rs: 1, sectorIdx: 0, sector: null, current: null, ship: R.startShip, money: 0, hullFrac: 1, over: false, items: {}, pending: null,
      standing: { authority: 0, syndicate: 0 }, story: [], flags: {}, sectorWins: 0,
      stats: { missions: 0, kills: 0, hits: 0, onBeat: 0, perfect: 0, earned: 0 } };
  }
  function buildSector() {
    // each sector's map comes from the run's seed + its index, so the same run always has the same maps
    data.sector = makeSector(R.sectors[data.sectorIdx], makeRng(data.seed + data.sectorIdx * 7919), data.sectorIdx);
  }
  const save = () => store(KEY, JSON.stringify(data));
  run.save = save;
  function validSave(d) {
    return d && d.v === VERSION && d.sector && Array.isArray(d.sector.rows) && R.sectors[d.sectorIdx] && !d.over && Number.isFinite(d.money) && Number.isFinite(d.hullFrac);
  }
  run.hasSave = () => { try { return validSave(JSON.parse(load(KEY) || 'null')); } catch (e) { return false; } };
  run.summary = () => { try { const d = JSON.parse(load(KEY) || 'null'); return validSave(d) ? d : null; } catch (e) { return null; } };

  run.newRun = () => {
    data = fresh(); run.initFleet(data); buildSector(); run.last = null;
    data.story = ['intro', 'arrive_' + R.sectors[0].id];   // story cards (run/story.js) come first, then the free upgrade
    data.pending = { type: 'reward', offers: pickOffers(R.rewardChoices), from: 'START' };   // a free upgrade to start with (pick one, or skip for credits)
    save();
    ctx.entities.emit('runStart', {});
  };
  run.resume = () => {
    const d = run.summary();
    if (!d) { run.newRun(); return; }
    data = d; run.last = null;
    data.items = data.items || {}; data.pending = data.pending || null; data.rs = data.rs || 1;   // (saves from the first build have no items yet)
    data.standing = data.standing || { authority: 0, syndicate: 0 }; data.story = data.story || []; data.flags = data.flags || {}; data.sectorWins = data.sectorWins || 0;
    run.initFleet(data);   // (a save from before phase 6: the ship you fly becomes your fleet of one)
  };
  run.available = () => {
    if (!data) return [];
    if (!data.current) return data.sector.rows[0];
    const n = nodeById(data.sector, data.current);
    return n ? n.next.map((id) => nodeById(data.sector, id)) : [];
  };
  run.abandon = () => { data = null; store(KEY, null); run.last = null; };

  // --- Money ---
  function pay(amount) {
    if (!mission || amount <= 0) return;
    amount *= creditMult(data.items);
    mission.money += amount;
    ctx.entities.emit('runMoney', { amount, total: data.money + mission.money });
  }
  run.award = (amount) => pay(amount);
  // A pilot you rescued and brought home (rescue mission): kept on the run for the wingman roster (design doc phase 6, The Patch)
  run.noteRescued = (name) => {
    if (!data) return; data.rescued = data.rescued || []; if (!data.rescued.includes(name)) data.rescued.push(name);
    if (mission && mission.recruits && !mission.recruits.some((w) => w.name === name)) mission.recruits.push({ name, ship: 'talon', pilot: 'ace' });   // joins The Patch when the mission ends
  };   // credits from a mission script (run/objectives.js: rings, ore)
  ctx.entities.on('hit', (e) => {
    if (!run.inMission || !mission || (e.target && e.target.ore)) return;
    mission.hits++;
    if (e.perfect) { mission.perfect++; mission.onBeat++; pay(R.money.perfect); }
    else if (e.grade === 'fair') { mission.onBeat++; pay(R.money.fair); }
    else if (e.heavy) { mission.onBeat++; pay(R.money.onBeat); }
    else pay(R.money.hit);
  });
  ctx.entities.on('enemyDestroyed', (e) => {
    if (!run.inMission || !mission || !e.byPlayer) return;
    mission.kills++; pay(R.money.kill);
  });
  run.currentMoney = () => Math.round((data ? data.money : 0) + (mission ? mission.money : 0));

  // --- Mission life-cycle ---
  run.placeOf = (node) => placeFor(node, run.sectorDef, data.seed);
  run.specFor = (kind, row = 0) => missionSpec(kind, data.ship, run.sectorDef, row, data.sectorIdx, data.standing, Math.random, run.fleetExtras());
  run.startMission = (node) => {
    mission = { node, money: 0, hits: 0, onBeat: 0, perfect: 0, kills: 0 };
    run.inMission = true;
    mission.spec = run.specFor(node.kind, node.row);
    mission.spec.map = run.placeOf(node);   // (where on the way to the core: run/places.js)
    // Music: a boss has its faction's own track; other missions take the usual songs in turn (the seed picks which comes first).
    if (!Number.isInteger(mission.spec.track)) {
      data.songsPlayed = data.songsPlayed || 0;
      mission.spec.track = R.songs[(data.seed + data.songsPlayed++) % R.songs.length];
      save();
    }
    // with the TELEPORTER every other ship of yours that flies with you is one more "life" (match.js asks ctx.teleport where to put you)
    const me = mission.spec.lobby.slots[0];
    me.lives = R.playerLives + (run.hasTeleporter() ? mission.spec.joined.filter((e) => e.tag.startsWith('ship:')).length : 0);
    ctx.launchMission({ ...mission.spec, hullFrac: data.hullFrac, endOnPlayerOut: true, items: data.items });
    run.fleetBegin(mission);
    ctx.entities.emit('runMoney', { amount: 0, total: Math.round(data.money) });
  };

  let endHull = 1;
  run.noteHull = () => { endHull = Math.max(0, Math.min(1, ctx.player.defenses.hullFraction)); };
  run.endMission = (result) => {
    const m = mission, node = m.node;
    run.inMission = false;
    const def = missionDef(node.kind, run.sectorDef), sec = run.sectorDef;
    m.money = Math.round(m.money);
    const out = { node, kind: node.kind, label: def.label, earned: m.money, bonus: 0, kills: m.kills, hits: m.hits, onBeat: m.onBeat, perfect: m.perfect, repaired: 0, victory: false, fleet: [] };
    if (!result && ctx.player.dead) endHull = run.leaveWreck(m);   // you quit while waiting to teleport: you are in that ship now
    out.fleet = run.fleetEnd(m, !def.solo && def.foes.length > 0);   // lost ships / wingmen / loans; the ship you ended in is now yours to fly
    if (!result) {                                            // you quit: no pay, but the damage and losses are real and the mission is gone (a boss waits for you)
      out.outcome = 'retreat'; out.earned = 0; out.stays = node.kind === 'boss';
      data.hullFrac = Math.max(R.minHull, endHull); run.repairFleet(0); out.hullFrac = data.hullFrac;
      if (!out.stays) { node.done = true; data.current = node.id; }
      save();
    } else if (result.outcome === 'win') {
      out.outcome = 'win'; out.bonus = def.bonus; out.detail = result.detail || '';   // (a mission script's pay breakdown, run/objectives.js)
      data.money += m.money + def.bonus;
      const before = endHull;
      data.hullFrac = before; run.repairFleet(R.repairAfterWin);   // (every ship you own gets the repair)
      out.repaired = data.hullFrac - before; out.hullFrac = data.hullFrac;
      node.done = true; data.current = node.id;
      const s = data.stats; s.missions++; s.kills += m.kills; s.hits += m.hits; s.onBeat += m.onBeat; s.perfect += m.perfect; s.earned += m.money + def.bonus;
      if (node.kind !== 'boss') {   // standing: a win in a faction's sector shifts how the two "friend or foe" factions see you
        shiftStanding((R.standing.onWin || {})[sec.faction]);
        data.sectorWins++;
        if (sec.id === 'syndicate' && data.sectorWins === 1 && !data.flags.offer) { data.flags.offer = true; data.story.push('offer_syndicate'); }   // the Fat Cat calls
      }
      out.story = [];
      if (node.kind === 'boss') {
        out.story.push('beaten_' + sec.id);
        if (data.sectorIdx + 1 < R.sectors.length) { data.sectorIdx++; data.current = null; data.sectorWins = 0; buildSector(); data.story.push('arrive_' + R.sectors[data.sectorIdx].id); }
        else { out.victory = true; data.over = true; out.story.push('ending'); }
      }
      if (!out.victory) {
        data.pending = { type: 'reward', offers: pickOffers(R.rewardChoices), from: def.label };   // pick 1 of 3 (or skip) before the map
        if (node.kind === 'boss' && R.fleet.bossShip && !run.fleetFull()) { const ks = shuffled(run.shipsForSale()); if (ks.length) data.pending.offers[data.pending.offers.length - 1] = 'ship:' + ks[0]; }   // a boss pays out a free ship
      }
      if (out.victory) finishRun(true); else save();
    } else if (result.outcome === 'fail') {                  // a cargo mission failed but you got away: no bonus or reward, the run goes on
      out.outcome = 'fail'; out.why = result.names || '';
      data.money += m.money;
      data.hullFrac = Math.max(R.minHull, endHull); run.repairFleet(0); out.hullFrac = data.hullFrac;
      node.done = true; data.current = node.id;
      const s = data.stats; s.kills += m.kills; s.hits += m.hits; s.onBeat += m.onBeat; s.perfect += m.perfect; s.earned += m.money;
      save();
    } else {                                                  // beaten (or a draw): the run is over
      out.outcome = 'lose';
      data.over = true; data.money += m.money;
      const s = data.stats; s.kills += m.kills; s.hits += m.hits; s.onBeat += m.onBeat; s.perfect += m.perfect; s.earned += m.money;
      finishRun(false);
    }
    out.total = data.money;
    run.last = out; mission = null;
    ctx.entities.emit('runMissionEnd', out);
  };
  function finishRun(won) {
    store(KEY, null);
    const b = run.best;
    b.runs++; b.money = Math.max(b.money, data.money); b.missions = Math.max(b.missions, data.stats.missions); if (won) b.victories++;
    store(BEST, JSON.stringify(b));
    ctx.entities.emit('runOver', { won });
  }

  // --- Standing (phase 5b): -5..+5 with the Authority and the Syndicate (CONFIG.run.standing) ---
  function shiftStanding(d) {
    if (!d || !data.standing) return;
    const S = R.standing;
    for (const [k, v] of Object.entries(d)) data.standing[k] = Math.max(S.min, Math.min(S.max, (data.standing[k] || 0) + v));
  }
  run.shiftStanding = (d) => { shiftStanding(d); save(); };
  // --- Story cards (run/story.js): queued in data.story, shown by the run screen before anything else ---
  run.nextStory = () => (data && data.story && data.story.length ? data.story[0] : null);
  run.doneStory = () => { if (data && data.story && data.story.length) { data.story.shift(); save(); } };
  // the Fat Cat's offer: pay (credits for standing) or refuse
  run.answerOffer = (pay) => {
    const O = R.standing.offer;
    if (pay) { if (data.money < O.price) return false; data.money -= O.price; shiftStanding(O.pay); data.flags.paid = true; }
    else shiftStanding(O.refuse);
    save(); return true;
  };

  // --- Items: rewards, the trader and the repair dock ---
  const rng = () => makeRng((data.seed ^ Math.imul(data.rs++, 2654435761)) >>> 0);
  function shuffled(arr) { const r = rng(), a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function pickOffers(n) { return shuffled(upgradable(data.items)).slice(0, n); }
  run.itemPrice = (id) => Math.round(priceOf(id, (data.items[id] || 0) + 1, data.sectorIdx) * run.priceMult() / 5) * 5;
  // what a shelf entry costs: an upgrade, a ship, the Teleporter or a pilot for hire (prices rise by sector; standing with the owner helps)
  run.stockPrice = (e) => {
    const rise = (1 + R.sectorPriceRise * data.sectorIdx) * run.priceMult(), r5 = (v) => Math.round(v / 5) * 5;
    if (e.id.startsWith('ship:')) return run.shipPrice(e.ship);
    if (e.id === 'relic:teleporter') return r5(R.fleet.teleporter.price * rise);
    if (e.id === 'pilot') return r5(R.patch.hirePrice * rise);
    return run.itemPrice(e.id);
  };
  run.repairPrice = () => Math.round(R.repairPrice * run.priceMult() / 5) * 5;
  const give = (id) => { data.items[id] = Math.min(maxLevel(id), (data.items[id] || 0) + 1); };
  const clearPending = () => { data.pending = null; save(); };

  // the reward after a won mission: take one (id), or skip (null) for a few credits
  run.takeReward = (id) => {
    if (!data.pending || data.pending.type !== 'reward') return;
    if (id && id.startsWith('ship:') && data.pending.offers.includes(id)) run.addShip(id.slice(5));
    else if (id && data.pending.offers.includes(id)) give(id); else data.money += R.skipCredits;
    clearPending();
  };
  // choosing a non-combat node: its screen opens (saved, so a reload comes back to it)
  run.visit = (node) => {
    data.current = node.id; node.done = true;
    if (node.kind === 'trader') {
      const stock = pickOffers(R.shopItems).map((id) => ({ id, sold: false }));
      for (const k of shuffled(run.shipsForSale()).slice(0, R.fleet.shipOffers)) stock.push({ id: 'ship:' + k, ship: k, sold: false });   // the shipyard
      if (!run.hasTeleporter()) stock.push({ id: 'relic:teleporter', sold: false });
      if (data.patch.length < R.patch.max) stock.push({ id: 'pilot', pilot: run.makePilot(rng()), sold: false });   // a pilot for hire
      data.pending = { type: 'shop', stock, repairSold: false };
    } else if (node.kind === 'contact') data.pending = { type: 'contact', used: false };
    else data.pending = { type: 'dock', used: false };
    save();
  };
  run.buy = (i) => {
    const p = data.pending, e = p && p.type === 'shop' && p.stock[i];
    if (!e || e.sold) return false;
    const price = run.stockPrice(e);
    if (data.money < price) return false;
    if (e.id.startsWith('ship:')) { if (!run.addShip(e.ship)) return false; }
    else if (e.id === 'relic:teleporter') data.relics.teleporter = true;
    else if (e.id === 'pilot') { if (!run.addWingman(e.pilot)) return false; }
    else give(e.id);
    data.money -= price; e.sold = true; save(); return true;
  };
  run.buyRepair = () => {
    const p = data.pending;
    if (!p || p.type !== 'shop' || p.repairSold || data.money < run.repairPrice() || !run.fleetNeedsRepair()) return false;
    data.money -= run.repairPrice(); run.repairFleet(R.repairShare); p.repairSold = true; save(); return true;
  };
  run.dockRepair = () => { const p = data.pending; if (!p || p.type !== 'dock' || p.used) return false; run.repairFleet(R.dockRepairShare); clearPending(); return true; };
  run.dockUpgrade = (id) => { const p = data.pending; if (!p || p.type !== 'dock' || p.used || !data.items[id] || data.items[id] >= maxLevel(id)) return false; give(id); clearPending(); return true; };
  run.leave = () => { if (data && data.pending && data.pending.type !== 'reward') clearPending(); };
  run.upgradableOwned = () => Object.keys(data.items).filter((id) => data.items[id] < maxLevel(id));
  return run;
}
