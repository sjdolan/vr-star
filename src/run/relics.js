// ---------------------------------------------------------------------------
// relics.js - RELICS: rare finds that change a rule of the game. One of each per run; they belong to YOU, whichever ship you fly.
//
//   RELICS[id] = { name, blurb, fx(t)?, guns? }   fx: numbers laid on top of the upgrades (run/items.js apply); guns: it needs forward cannons (not offered while you fly a destroyer)
//   Saved in the run: data.relics = { id: true } (the trader's TELEPORTER is kept there too, but it is not one of these)
//   run.hasRelic(id)       run.relics() -> ids you have
//   run.rollRelic(rnd)     a random one you do not have (rnd() -> 0..1), WITHOUT giving it. Null = you have them all
//   run.giveRelic(id)      yours from now on, saved. False = unknown, or you have it already
//   run.payMult()          what OVERDRIVE makes missions pay (1 without it)
// Where they come from: a win in one of CONFIG.run.relics.from (run.js endMission: pick 1 of 2). Numbers: CONFIG.run.relics.
// The flying ones are run by createRelics(ctx) -> ctx.relics, only while a campaign mission is on.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const N = CONFIG.run.relics, pct = (v) => Math.round(v * 100);
export const RELICS = {
  slingshot: { name: 'SLINGSHOT', blurb: `your first PERFECT after a drift hits ${N.slingshot.mult} times as hard` },
  sidestep: { name: 'SIDESTEP', blurb: `a thruster kick exactly on the beat: nothing can hurt you for ${N.sidestep.seconds} s (once a bar)` },
  slipstream: { name: 'SLIPSTREAM', blurb: 'flying fast and close past a rock or a wreck refills your boost' },
  laststand: { name: 'LAST STAND', blurb: 'the first of your ships shot down in each mission limps home instead of being lost (not the one you fly)' },
  overdrive: { name: 'OVERDRIVE', blurb: `missions pay ${pct(N.overdrive.pay - 1)}% more credits, but no free hull repair after a win` },
  powerchord: { name: 'POWER CHORD', guns: true, blurb: `every ${N.chord.every} PERFECTs add a bolt to your cannons, up to ${N.chord.max}; a miss drops you back to two`, fx: (t) => t.add(t.cfg.rhythm.tricks, 'chord', 1) },
  thedrop: { name: 'THE DROP', guns: true, blurb: 'fire, keep the trigger held to charge, let go on beat 1: a huge beam goes through every ship in its path', fx: (t) => t.add(t.cfg.rhythm.tricks, 'drop', 1) },
  syncopation: { name: 'SYNCOPATION', blurb: `fire on the half beats too, but you must be ${pct(1 - N.syncopation.window)}% closer to the beat`,
    fx: (t) => { t.add(t.cfg.rhythm.tricks, 'sync', 1); for (const k of ['perfect', 'good', 'window']) t.mul(t.cfg.rhythm, k, N.syncopation.window); } },
};
export const RELIC_IDS = Object.keys(RELICS);

// the part that belongs to the run's state (called by run.js)
export function addRelics(run) {
  const own = () => (run.data && run.data.relics) || {};
  run.hasRelic = (id) => !!own()[id];
  run.relics = () => RELIC_IDS.filter((id) => own()[id]);
  const noGuns = () => !!(CONFIG.classes.list[run.data && run.data.ship] || {}).noGuns;
  const free = () => RELIC_IDS.filter((id) => !own()[id] && !(RELICS[id].guns && noGuns()) && !(id === 'overdrive' && run.rules.noRepair));   // (a loud run has no free repair to give up)
  run.relicsLeft = () => free().length;
  run.rollRelics = (rnd, n) => { const l = free(), out = []; while (l.length && out.length < n) out.push(l.splice(Math.floor(rnd() * l.length), 1)[0]); return out; };
  run.rollRelic = (rnd = Math.random) => run.rollRelics(rnd, 1)[0] || null;
  run.giveRelic = (id) => { if (!run.data || !RELICS[id] || own()[id]) return false; run.data.relics = { ...own(), [id]: true }; run.save(); return true; };
  run.payMult = () => (run.hasRelic('overdrive') ? N.overdrive.pay : 1);
  // LAST STAND: this ship of yours is about to be shot down for good. True = it gets away, badly hurt (fleetEnd keeps it).
  run.limpHome = (f) => {
    const m = run.mission;
    if (!run.inMission || !m || !m.lost || m.limped || !f.runTag || f.lives > 1 || m.lost.has(f.runTag) || !run.hasRelic('laststand')) return false;
    m.limped = f.runTag; return true;
  };
}

export function createRelics(ctx) {
  const out = { depth: 0, normal: new THREE.Vector3(), damageScale: 1 };
  let drifted = 0, armed = false, held = false, lastKick = -99, nextStep = 0, look = 0, near = false, told = 0;
  const api = {
    get armed() { return armed; }, get near() { return near; },
    // rhythm.js: a shot has just been judged. Returns how much harder it hits.
    shot(perfect) { if (!armed || !perfect) return 1; armed = false; return N.slingshot.mult; },
    update(dt) {
      const run = ctx.run, p = ctx.player, fl = ctx.flight.state;
      if (!run || !run.inMission || !run.data || p.dead || p.adrift || p.critical > 0) { drifted = 0; armed = held = near = false; lastKick = -99; nextStep = 0; return; }
      if (run.hasRelic('slingshot')) {
        if (fl.drift) drifted += dt;
        else { if (drifted >= N.slingshot.drift) { armed = true; ctx.rhythm.say('SLINGSHOT', '#ffd21a', `next PERFECT x${N.slingshot.mult}`); } drifted = 0; }
      }
      if (run.hasRelic('sidestep')) sidestep();
      if (run.hasRelic('slipstream')) slipstream(dt, fl);
    },
  };
  // A fresh push of the thrusters, close enough to a beat. Hammering them does not count: the push before it must be a while ago.
  function sidestep() {
    const c = ctx.controls, push = Math.hypot(c.thrustX || 0, c.thrustY || 0, c.thrustZ || 0), on = push > (held ? 0.25 : 0.5), fresh = on && !held, S = N.sidestep;
    held = on;
    if (!fresh || !ctx.rhythm.enabled) return;
    const { t0, spb, m, started } = ctx.rhythm.clock(), beat = (m - t0) / spb, calm = beat - lastKick >= S.gap; lastKick = beat;
    if (!started || beat < 0 || !calm || beat < nextStep || Math.abs(beat - Math.round(beat)) * spb > S.window) return;
    nextStep = Math.round(beat) + S.rest - 0.5; ctx.player.untouchable = S.seconds;
    ctx.rhythm.say('SIDESTEP', '#35e0ff', 'untouchable'); ctx.entities.emit('sidestep', {});
  }
  // something big within `reach` metres (the little debris is everywhere: it does not count)
  function rockNear(reach) {
    for (const s of ctx.solids ? ctx.solids.providers : []) { out.kind = ''; if (s.contact(ctx.ship.position, reach, out) && out.kind !== 'debris') return true; }
    return false;
  }
  function slipstream(dt, fl) {
    const S = N.slipstream;
    told -= dt;
    if ((look -= dt) <= 0) {   // (looking for rocks ten times a second is plenty)
      look = 0.1;
      const was = near;
      near = fl.velocity.length() >= CONFIG.flight.maxSpeed * S.speed && rockNear(S.reach);
      if (near && !was && fl.boostCharge < 0.95 && told <= 0) { told = 5; ctx.rhythm.say('SLIPSTREAM', '#7dff9a', 'boost refills'); }
    }
    if (near) fl.boostCharge = Math.min(1, fl.boostCharge + dt / S.fill);
  }
  ctx.relics = api;
  return api;
}
