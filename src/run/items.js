// ---------------------------------------------------------------------------
// items.js - the upgrades you collect during a run (design doc section 8).
//
//   ITEMS[id] = { name, cat, price, blurb(level), fx(level, t) }   max level CONFIG.run.maxLevel (Mk I, Mk II), or the item's own `max`
//   createItems(ctx) -> ctx.items = { apply(levels), restore() }
//     apply({ shieldcap: 1, heavy: 2, ... }) lays the upgrades on top of the CURRENT numbers (after Rhythm mode and the ship class
//       have set theirs) and remembers the old values; restore() puts every number back (called when a mission ends, before the class
//       and Rhythm mode put theirs back: they stack last-in first-out).
//   mult(levels, 'credits') -> the credit multiplier from the items.
// Effects only ever change numbers that are read live from CONFIG (or the player's defenses).
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';

const roman = ['', 'I', 'II', 'III'];
export const levelName = (l) => `Mk ${roman[l] || l}`;

const TR = CONFIG.rhythm.tricks;

// fx(level, t): t.mul(obj, key, factor), t.add(obj, key, amount), t.cfg = CONFIG, t.def = the player's defenses
export const ITEMS = {
  shieldcap: { name: 'SHIELD CAPACITOR', cat: 'SHIELDS', price: 90, blurb: (l) => `+${30 * l}% max shields`, fx: (l, t) => t.mul(t.def, 'maxShield', 1 + 0.3 * l) },
  fluxcoils: { name: 'FLUX COILS', cat: 'SHIELDS', price: 80, blurb: (l) => `shields recharge sooner (-${25 * l}%) and faster (+${40 * l}%)`, fx: (l, t) => { t.mul(t.cfg.defenses, 'rechargeDelay', 1 - 0.25 * l); t.mul(t.cfg.defenses, 'rechargeRate', 1 + 0.4 * l); } },
  armour: { name: 'ARMOUR PLATING', cat: 'HULL', price: 100, blurb: (l) => `+${25 * l}% max hull`, fx: (l, t) => t.mul(t.def, 'maxHull', 1 + 0.25 * l) },
  salvage: { name: 'HULL SALVAGE', cat: 'HULL', price: 85, blurb: (l) => `each kill repairs +${4 * l} more hull`, fx: (l, t) => t.add(t.cfg.duel.killRepair, 'hull', 4 * l) },
  nozzles: { name: 'VECTORED NOZZLES', cat: 'HANDLING', price: 95, blurb: (l) => `turn rates +${12 * l}%`, fx: (l, t) => { for (const k of ['maxPitchRate', 'maxYawRate', 'maxRollRate']) t.mul(t.cfg.flight, k, 1 + 0.12 * l); } },
  afterburner: { name: 'AFTERBURNER', cat: 'HANDLING', price: 75, blurb: (l) => `boost +${20 * l}% stronger`, fx: (l, t) => t.mul(t.cfg.flight, 'boostMultiplier', 1 + 0.2 * l) },
  rcs: { name: 'THRUSTER TUNING', cat: 'HANDLING', price: 70, blurb: (l) => `thrusters +${30 * l}% (and drift nudges)`, fx: (l, t) => { t.mul(t.cfg.thrusters, 'accel', 1 + 0.3 * l); t.mul(t.cfg.thrusters, 'maxNudge', 1 + 0.3 * l); } },
  heavycells: { name: 'HEAVY CELLS', cat: 'WEAPONS', price: 110, blurb: (l) => `on-beat shots hit +${20 * l}% harder`, fx: (l, t) => t.mul(t.cfg.rhythm, 'damageMult', 1 + 0.2 * l) },
  lens: { name: 'FOCUSING LENS', cat: 'WEAPONS', price: 80, blurb: (l) => `cannon auto-aim cone +${3 * l} degrees`, fx: (l, t) => t.add(t.cfg.weapons.gimbal, 'coneDeg', 3 * l) },
  metronome: { name: 'PRECISION METRONOME', cat: 'WEAPONS', price: 90, blurb: (l) => `more forgiving beat window (+${20 * l} ms, GOOD +${20 * l} ms, PERFECT +${10 * l} ms)`, fx: (l, t) => { t.add(t.cfg.rhythm, 'window', 0.02 * l); t.add(t.cfg.rhythm, 'good', 0.02 * l); t.add(t.cfg.rhythm, 'perfect', 0.01 * l); } },
  // These four change how you play (levels go into CONFIG.rhythm.tricks; the shots are in rhythm/rhythm.js, the shove in enemies/fighter.js)
  arpeggiator: { name: 'ARPEGGIATOR', cat: 'RHYTHM', price: 120, blurb: (l) => `every 4th PERFECT in a row fires 3 shots${TR.burstShare[l - 1] < 1 ? ', two of them at half strength' : ', all at full strength'}`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'burst', l) },
  repeater: { name: 'OFFBEAT REPEATER', cat: 'RHYTHM', price: 120, blurb: (l) => `shots on beat 4 fire again on the offbeat${l > 1 ? ', twice as hard' : ''}`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'repeat', l) },
  sidechain: { name: 'SIDECHAIN', cat: 'RHYTHM', price: 110, blurb: (l) => `a PERFECT hit knocks a fighter off course (${l > 1 ? 'every 2 beats' : 'once a bar'})`, fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'sidechain', l) },
  stabiliser: { name: 'LASER STABILISER', cat: 'RHYTHM', price: 90, max: 1, blurb: () => 'the first miss in each bar does not jam your guns', fx: (l, t) => t.add(t.cfg.rhythm.tricks, 'stabiliser', l) },
  salvagerig: { name: 'SALVAGE RIG', cat: 'ECONOMY', price: 120, blurb: (l) => `+${25 * l}% credits from hits and kills`, credits: (l) => 1 + 0.25 * l, fx: () => {} },
};
export const ITEM_IDS = Object.keys(ITEMS);
export const CAT_COL = { SHIELDS: '#4fc8ff', HULL: '#ff9a7a', HANDLING: '#7dff9a', WEAPONS: '#ff6a5a', RHYTHM: '#ff7af0', ECONOMY: '#ffe27a' };

export const maxLevel = (id) => (ITEMS[id] && ITEMS[id].max) || CONFIG.run.maxLevel;
// price of taking item `id` to the next level, in sector `sectorIdx`
export const priceOf = (id, nextLevel, sectorIdx = 0) => Math.round(ITEMS[id].price * (nextLevel === 1 ? 1 : 1.6) * (1 + CONFIG.run.sectorPriceRise * sectorIdx) / 5) * 5;
export const creditMult = (levels) => { let m = 1; for (const [id, l] of Object.entries(levels || {})) if (ITEMS[id] && ITEMS[id].credits) m *= ITEMS[id].credits(l); return m; };
export const upgradable = (levels) => ITEM_IDS.filter((id) => (levels[id] || 0) < maxLevel(id));

export function createItems(ctx) {
  const saved = [];   // [object, key, oldValue]
  const t = {
    cfg: CONFIG,
    get def() { return ctx.player.defenses; },
    mul(o, k, f) { saved.push([o, k, o[k]]); o[k] = o[k] * f; },
    add(o, k, v) { saved.push([o, k, o[k]]); o[k] = o[k] + v; },
  };
  const api = {
    apply(levels) {
      api.restore();
      for (const [id, l] of Object.entries(levels || {})) if (ITEMS[id] && l > 0) ITEMS[id].fx(l, t);
      const d = ctx.player.defenses; d.shield = d.maxShield; d.hull = Math.min(d.hull, d.maxHull);
    },
    restore() { while (saved.length) { const [o, k, v] = saved.pop(); o[k] = v; } },
  };
  ctx.items = api;
  return api;
}
