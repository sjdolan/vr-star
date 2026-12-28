// ---------------------------------------------------------------------------
// items.js - the upgrades you collect during a run (design doc section 8).
//
//   ITEMS[id] = { name, cat, price, blurb(level), fx(level, t) }   max level CONFIG.run.maxLevel (Mk I, Mk II), or the item's own `max`
//   createItems(ctx) -> ctx.items = { apply(levels), restore() }
//     apply({ shieldcap: 1, heavy: 2, ... }, relics) lays the upgrades on top of the CURRENT numbers (after Rhythm mode and the ship class
//       have set theirs) and remembers the old values; restore() puts every number back (called when a mission ends, before the class
//       and Rhythm mode put theirs back: they stack last-in first-out).
//   mult(levels, 'credits') -> the credit multiplier from the items.
// Effects only ever change numbers that are read live from CONFIG (or the player's defenses).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { RELICS } from './relics.js';

const roman = ['', 'I', 'II', 'III'];
export const levelName = (l) => `Mk ${roman[l] || l}`;

const TR = CONFIG.rhythm.tricks;

// fx(level, t): t.mul(obj, key, factor), t.add(obj, key, amount), t.cfg = CONFIG, t.def = the player's defenses, t.thr = the player's thruster multipliers, t.guns = the player's weapon multiplier
// An upgrade belongs to ONE ship. fx is for the ship you fly; CONFIG.defenses and CONFIG.thrusters are read by the AI ships too, so
// never change those there. ai(level, u) is the same upgrade on a ship of yours that the AI flies: it changes that ship's own numbers
// (NO_TUNE below; enemies/fighter.js f.tune). An upgrade without `ai` is about your timing or your credits: it only works while you fly the ship.
export const ITEMS = {
  shieldcap: { name: 'SHIELD CAPACITOR', cat: 'SHIELDS', price: 90, blurb: (l) => `+${30 * l}% max shields`, ai: (l, u) => { u.maxShield *= 1 + 0.3 * l; }, fx: (l, t) => t.mul(t.def, 'maxShield', 1 + 0.3 * l) },
  fluxcoils: { name: 'FLUX COILS', cat: 'SHIELDS', price: 80, blurb: (l) => `shields recharge sooner (-${25 * l}%) and faster (+${40 * l}%)`, ai: (l, u) => { u.delayMul *= 1 - 0.25 * l; u.rateMul *= 1 + 0.4 * l; }, fx: (l, t) => { t.mul(t.def, 'delayMul', 1 - 0.25 * l); t.mul(t.def, 'rateMul', 1 + 0.4 * l); } },
  armour: { name: 'ARMOUR PLATING', cat: 'HULL', price: 100, blurb: (l) => `+${25 * l}% max hull`, ai: (l, u) => { u.maxHull *= 1 + 0.25 * l; }, fx: (l, t) => t.mul(t.def, 'maxHull', 1 + 0.25 * l) },
  salvage: { name: 'HULL SALVAGE', cat: 'HULL', price: 85, blurb: (l) => `each kill repairs +${4 * l} more hull`, fx: (l, t) => t.add(t.cfg.duel.killRepair, 'hull', 4 * l) },
  nozzles: { name: 'VECTORED NOZZLES', cat: 'HANDLING', price: 95, blurb: (l) => `turn rates +${12 * l}%`, ai: (l, u) => { u.turn *= 1 + 0.12 * l; }, fx: (l, t) => { for (const k of ['maxPitchRate', 'maxYawRate', 'maxRollRate']) t.mul(t.cfg.flight, k, 1 + 0.12 * l); } },
  engines: { name: 'UPTEMPO ENGINES', cat: 'HANDLING', price: 85, blurb: (l) => `top speed +${8 * l}%`, ai: (l, u) => { u.speed *= 1 + 0.08 * l; }, fx: (l, t) => t.mul(t.cfg.flight, 'maxSpeed', 1 + 0.08 * l) },
  afterburner: { name: 'AFTERBURNER', cat: 'HANDLING', price: 75, blurb: (l) => `boost +${20 * l}% stronger`, ai: (l, u) => { u.boost *= 1 + 0.2 * l; }, fx: (l, t) => t.mul(t.cfg.flight, 'boostMultiplier', 1 + 0.2 * l) },
  rcs: { name: 'THRUSTER TUNING', cat: 'HANDLING', price: 70, blurb: (l) => `thrusters +${30 * l}% (and drift nudges)`, ai: (l, u) => { u.accel *= 1 + 0.3 * l; u.maxNudge *= 1 + 0.3 * l; }, fx: (l, t) => { t.mul(t.thr, 'accel', 1 + 0.3 * l); t.mul(t.thr, 'maxNudge', 1 + 0.3 * l); } },
  heavycells: { name: 'HEAVY CELLS', cat: 'WEAPONS', price: 110, blurb: (l) => `on-beat shots hit +${20 * l}% harder`, ai: (l, u) => { u.dmg *= 1 + 0.2 * l; }, fx: (l, t) => t.mul(t.cfg.rhythm, 'damageMult', 1 + 0.2 * l) },
  poweramp: { name: 'POWER AMPLIFIER', cat: 'WEAPONS', price: 125, blurb: (l) => `every weapon hits +${15 * l}% harder: guns, turrets, bombs`, ai: (l, u) => { u.dmg *= 1 + 0.15 * l; u.shells *= 1 + 0.15 * l; }, fx: (l, t) => t.mul(t.guns, 'damage', 1 + 0.15 * l) },
  lens: { name: 'FOCUSING LENS', cat: 'WEAPONS', guns: true, price: 80, blurb: (l) => `cannon auto-aim cone +${3 * l} degrees`, ai: (l, u) => { u.gimbal += 3 * l; }, fx: (l, t) => t.add(t.cfg.weapons.gimbal, 'coneDeg', 3 * l) },
  metronome: { name: 'PRECISION METRONOME', cat: 'WEAPONS', price: 90, blurb: (l) => `more forgiving beat window (+${20 * l} ms, GOOD +${20 * l} ms, PERFECT +${10 * l} ms)`, fx: (l, t) => { t.add(t.cfg.rhythm, 'window', 0.02 * l); t.add(t.cfg.rhythm, 'good', 0.02 * l); t.add(t.cfg.rhythm, 'perfect', 0.01 * l); } },
  // These four change how you play (levels go into CONFIG.rhythm.tricks; the shots are in rhythm/rhythm.js, the shove in enemies/fighter.js)
  arpeggiator: { name: 'ARPEGGIATOR', cat: 'RHYTHM', price: 120, blurb: (l) => `every 4th PERFECT in a row fires 3 shots${TR.burstShare[l - 1] < 1 ? ', two of them at half strength' : ', all at full strength'}`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'burst', l) },
  repeater: { name: 'OFFBEAT REPEATER', cat: 'RHYTHM', price: 120, blurb: (l) => `shots on beat 4 fire again on the offbeat${l > 1 ? ', twice as hard' : ''}`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'repeat', l) },
  sidechain: { name: 'SIDECHAIN', cat: 'RHYTHM', price: 110, blurb: (l) => `a PERFECT hit knocks a fighter off course (${l > 1 ? 'every 2 beats' : 'once a bar'})`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'sidechain', l) },
  stabiliser: { name: 'LASER STABILISER', cat: 'RHYTHM', price: 90, max: 1, blurb: () => 'the first miss in each bar does not jam your guns', fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'stabiliser', l) },
  // These join the cards as your rank goes up (CONFIG.run.career.ranks)
  reverb: { name: 'REVERB', cat: 'RHYTHM', price: 130, blurb: (l) => `every shot fires again one beat later at ${l > 1 ? 'half' : 'a third'} strength`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'reverb', l) },
  encore: { name: 'ENCORE', cat: 'RHYTHM', price: 120, blurb: (l) => `after a kill your next ${TR.encoreShots[l - 1]} shots count as PERFECT`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'encore', l) },
  crowdsurfing: { name: 'CROWD SURFING', cat: 'RHYTHM', price: 90, blurb: (l) => `PERFECT hits refill your boost (up to ${Math.round(TR.surfBoost[l - 1] * 200)}% a shot)`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'surf', l) },
  glasscannon: { name: 'GLASS CANNON', cat: 'RHYTHM', price: 110, max: 1, blurb: () => 'half the shields, but PERFECT shots hit twice as hard', fx: (l, t) => { t.mul(t.def, 'maxShield', 0.5); t.mul(t.cfg.rhythm, 'perfectMult', 2); } },
  backing: { name: 'BACKING VOCALS', cat: 'RHYTHM', price: 130, max: 3, blurb: (l) => `${l === 1 ? 'a drone flies' : l + ' drones fly'} with you and fire${l === 1 ? 's' : ''} on every offbeat`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'backing', l) },
  salvagerig: { name: 'SALVAGE RIG', cat: 'ECONOMY', price: 120, blurb: (l) => `+${25 * l}% credits from hits and kills`, credits: (l) => 1 + 0.25 * l, fx: () => {} },
};
export const ITEM_IDS = Object.keys(ITEMS);
export const CAT_COL = { SHIELDS: '#4fc8ff', HULL: '#ff9a7a', HANDLING: '#7dff9a', WEAPONS: '#ff6a5a', RHYTHM: '#ff7af0', ECONOMY: '#ffe27a' };
// what KIND of thing a card offers (trader, rewards, repair dock): one colour each. `other` = hull repair, relic
export const CARD_COL = { upgrade: '#4fb8ff', rhythm: '#ff6fd0', ship: '#ff9a2e', wingman: '#7dff9a', other: '#d9d4e8' };

export const maxLevel = (id) => (ITEMS[id] && ITEMS[id].max) || CONFIG.run.maxLevel;
// price of taking item `id` to the next level, in sector `sectorIdx`
export const priceOf = (id, nextLevel, sectorIdx = 0) => Math.round(ITEMS[id].price * (nextLevel === 1 ? 1 : 1.6) * (1 + CONFIG.run.sectorPriceRise * sectorIdx) / 5) * 5;
export const creditMult = (levels) => { let m = 1; for (const [id, l] of Object.entries(levels || {})) if (ITEMS[id] && ITEMS[id].credits) m *= ITEMS[id].credits(l); return m; };
export const upgradable = (levels) => ITEM_IDS.filter((id) => (levels[id] || 0) < maxLevel(id));

// can this class use the upgrade at all? (`guns`: it needs forward cannons, and a destroyer has none)
export const fits = (id, ship) => !(ITEMS[id].guns && (CONFIG.classes.list[ship] || {}).noGuns);
export const cleanItems = (levels) => Object.fromEntries(Object.entries(levels || {}).filter(([id, l]) => ITEMS[id] && l > 0));
// what a ship's upgrades do to it while the AI flies it: multipliers on its own numbers (gimbal: degrees added; dmg = its bolts, shells = its bombs and flak)
export const NO_TUNE = Object.freeze({ maxShield: 1, maxHull: 1, delayMul: 1, rateMul: 1, turn: 1, speed: 1, boost: 1, accel: 1, maxNudge: 1, dmg: 1, shells: 1, gimbal: 0 });
export function aiTune(levels) {
  const u = { ...NO_TUNE };
  for (const [id, l] of Object.entries(levels || {})) if (ITEMS[id] && ITEMS[id].ai && l > 0) ITEMS[id].ai(l, u);
  return u;
}

export function createItems(ctx) {
  const saved = [];   // [object, key, oldValue]
  const t = {
    cfg: CONFIG,
    get def() { return ctx.player.defenses; },
    get guns() { return ctx.player.guns; },
    get thr() { return ctx.flight.state.thrusterMul; },
    mul(o, k, f) { saved.push([o, k, o[k]]); o[k] = o[k] * f; },
    add(o, k, v) { saved.push([o, k, o[k]]); o[k] = o[k] + v; },
  };
  const api = {
    tune: NO_TUNE,   // the same upgrades as seen by the autopilot (it flies your ship while you are in a turret)
    apply(levels, relics = null) {   // relics: { id: true }, yours whatever ship you fly (run/relics.js)
      api.restore(); api.tune = aiTune(levels);
      for (const [id, l] of Object.entries(levels || {})) if (ITEMS[id] && l > 0) ITEMS[id].fx(l, t);
      for (const id of Object.keys(relics || {})) if (RELICS[id] && RELICS[id].fx) RELICS[id].fx(t);
      const d = ctx.player.defenses; d.shield = d.maxShield; d.hull = Math.min(d.hull, d.maxHull);
    },
    restore() { api.tune = NO_TUNE; while (saved.length) { const [o, k, v] = saved.pop(); o[k] = v; } },
  };
  ctx.items = api;
  return api;
}
