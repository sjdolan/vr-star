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
//     endMission(result)   called by the launch screen when the match ends (result = { outcome } | null if you quit)
//     last            what the results screen shows: { outcome, node, earned, bonus, kills, hits, onBeat, perfect, repaired, victory }
//   }
//   Money: every hit on an enemy ship pays (more on the beat, most on a PERFECT beat), every kill pays, a won mission pays its bonus.
//   Hull damage carries over from mission to mission; shields refill. Death (your one life) ends the run.
//   Autosaved on the sector map (localStorage 'vrstar.run'), so reloading the page resumes the run at the map.
// Emits: runStart, runMoney { amount, total }, runMissionEnd, runOver.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { makeRng, makeSector, nodeById } from './map.js';
import { missionSpec } from './missions.js';

const KEY = 'vrstar.run', BEST = 'vrstar.runBest', VERSION = 1;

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

  function fresh() {
    const seed = (Math.random() * 4294967296) >>> 0;
    return { v: VERSION, seed, sectorIdx: 0, sector: null, current: null, ship: R.startShip, money: 0, hullFrac: 1, over: false,
      stats: { missions: 0, kills: 0, hits: 0, onBeat: 0, perfect: 0, earned: 0 } };
  }
  function buildSector() {
    // each sector's map comes from the run's seed + its index, so the same run always has the same maps
    data.sector = makeSector(R.sectors[data.sectorIdx], makeRng(data.seed + data.sectorIdx * 7919), data.sectorIdx);
  }
  const save = () => store(KEY, JSON.stringify(data));
  function validSave(d) {
    return d && d.v === VERSION && d.sector && Array.isArray(d.sector.rows) && R.sectors[d.sectorIdx] && !d.over && Number.isFinite(d.money) && Number.isFinite(d.hullFrac);
  }
  run.hasSave = () => { try { return validSave(JSON.parse(load(KEY) || 'null')); } catch (e) { return false; } };
  run.summary = () => { try { const d = JSON.parse(load(KEY) || 'null'); return validSave(d) ? d : null; } catch (e) { return null; } };

  run.newRun = () => {
    data = fresh(); buildSector(); run.last = null; save();
    ctx.entities.emit('runStart', {});
  };
  run.resume = () => {
    const d = run.summary();
    if (!d) { run.newRun(); return; }
    data = d; run.last = null;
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
    mission.money += amount;
    ctx.entities.emit('runMoney', { amount, total: data.money + mission.money });
  }
  ctx.entities.on('hit', (e) => {
    if (!run.inMission || !mission) return;
    mission.hits++;
    if (e.perfect) { mission.perfect++; mission.onBeat++; pay(R.money.perfect); }
    else if (e.heavy) { mission.onBeat++; pay(R.money.onBeat); }
    else pay(R.money.hit);
  });
  ctx.entities.on('enemyDestroyed', (e) => {
    if (!run.inMission || !mission || !e.byPlayer) return;
    mission.kills++; pay(R.money.kill);
  });
  run.currentMoney = () => (data ? data.money : 0) + (mission ? mission.money : 0);

  // --- Mission life-cycle ---
  run.startMission = (node) => {
    mission = { node, money: 0, hits: 0, onBeat: 0, perfect: 0, kills: 0 };
    run.inMission = true;
    ctx.launchMission({ ...missionSpec(node.kind, data.ship, run.sectorDef, node.row), hullFrac: data.hullFrac, endOnPlayerOut: true });
    ctx.entities.emit('runMoney', { amount: 0, total: data.money });
  };

  run.endMission = (result) => {
    const m = mission, node = m.node;
    run.inMission = false;
    const def = R.missions[node.kind];
    const out = { node, kind: node.kind, label: def.label, earned: m.money, bonus: 0, kills: m.kills, hits: m.hits, onBeat: m.onBeat, perfect: m.perfect, repaired: 0, victory: false };
    if (!result) {                                            // you quit to the menu: nothing counts, the node stays open
      out.outcome = 'retreat'; out.earned = 0;
    } else if (result.outcome === 'win') {
      out.outcome = 'win'; out.bonus = def.bonus;
      data.money += m.money + def.bonus;
      const before = ctx.player.defenses.hullFraction;
      data.hullFrac = Math.min(1, before + R.repairAfterWin);
      out.repaired = data.hullFrac - before; out.hullFrac = data.hullFrac;
      node.done = true; data.current = node.id;
      const s = data.stats; s.missions++; s.kills += m.kills; s.hits += m.hits; s.onBeat += m.onBeat; s.perfect += m.perfect; s.earned += m.money + def.bonus;
      if (node.kind === 'boss') {
        if (data.sectorIdx + 1 < R.sectors.length) { data.sectorIdx++; data.current = null; buildSector(); }
        else { out.victory = true; data.over = true; }
      }
      if (out.victory) finishRun(true); else save();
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
  return run;
}
