// ---------------------------------------------------------------------------
// classes.js - which ship the PLAYER flies: the Talon fighter or the Corvette (CONFIG.classes).
//
//   ctx.classes.apply('corvette')  called by the launch screen at launch (after Rhythm mode has set its pacing):
//        scales the flight, thruster, weapon and defence numbers, sets the hit / crash sizes, and swaps
//        the cockpit for the bridge (and adds the corvette's hull around you, which you see out over).
//   ctx.classes.restore()          called when the launch screen comes back: everything goes back.
//   ctx.shipClass                  'talon' | 'corvette' (what the player is flying right now)
// All numbers are multipliers on the CURRENT values, so Rhythm mode's slower pacing still applies.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildCorvette } from '../enemies/corvetteModel.js';
import { createBridge } from './bridge.js';
import { createTurretSystem } from '../weapons/turrets.js';

export function createClasses(ctx, { ship, cockpit, lasers }) {
  const saved = []; // [object, key, oldValue]
  const set = (o, k, v) => { saved.push([o, k, o[k]]); o[k] = v; };
  let bridge = null, exterior = null;
  ctx.shipClass = CONFIG.classes.default;
  const api = {
    get key() { return ctx.shipClass; },
    spec() { return CONFIG.classes.list[ctx.shipClass]; },
    exterior: null,
    // seats.js hides the cockpit / bridge while you sit in a turret
    setInteriorVisible(on) {
      const corv = ctx.shipClass === 'corvette';
      if (bridge) bridge.root.visible = on && corv;
      cockpit.object.visible = on && !corv;
    },
    apply(key) {
      api.restore();
      const C = CONFIG.classes.list[key] || CONFIG.classes.list[CONFIG.classes.default];
      ctx.shipClass = CONFIG.classes.list[key] ? key : CONFIG.classes.default;
      const mul = (obj, mults) => { for (const k of Object.keys(mults || {})) set(obj, k, obj[k] * mults[k]); };
      mul(CONFIG.flight, C.flight);
      mul(CONFIG.thrusters, C.thrusters);
      mul(CONFIG.weapons, C.weapons);
      set(CONFIG.asteroids, 'shipRadius', C.crashRadius);
      if (C.asteroidDamage) set(CONFIG.asteroids, 'damagePer100', CONFIG.asteroids.damagePer100 * C.asteroidDamage);
      if (C.gunOffset) set(CONFIG.weapons, 'gunOffset', C.gunOffset);
      const d = ctx.player.defenses;
      if (C.defenses) { set(d, 'maxShield', d.maxShield * (C.defenses.maxShield || 1)); set(d, 'maxHull', d.maxHull * (C.defenses.maxHull || 1)); }
      d.reset();
      set(ctx.player, 'radius', C.hitRadius);
      set(ctx.player, 'cls', ctx.shipClass);   // (the AI looks at this: fighters sneak in behind a corvette)
      // the corvette: bridge instead of the fighter cockpit, and its hull round you
      if (ctx.shipClass === 'corvette') {
        if (!bridge) bridge = createBridge(ship, cockpit.glowMat);
        if (!exterior) {
          exterior = buildCorvette('player', 0x35e0ff); ship.add(exterior.root); api.exterior = exterior;
          // the turrets: AI-crewed unless you are sitting in one (seats.js). Their bolts are yours (lasers.fireBolt).
          ctx.turrets = createTurretSystem({ parts: exterior.turrets, host: ctx.player, ctx, fire: (o, d, inh, dmg, sc) => lasers.fireBolt(o, d, inh, dmg * CONFIG.turrets.rhythmDamage, sc), shotScale: () => CONFIG.rhythm.boltScale * 0.9 });
        }
        ctx.turrets.reset();
        for (const t of ctx.turrets.turrets) ctx.turrets.setCrew(t.id, 'ai');
        bridge.root.visible = true; exterior.root.visible = true; cockpit.object.visible = false;
      }
      ctx.flight.reset();
      ctx.entities.emit('shipClass', { key: ctx.shipClass });
    },
    restore() {
      while (saved.length) { const [o, k, v] = saved.pop(); o[k] = v; }
      if (bridge) bridge.root.visible = false;
      if (exterior) exterior.root.visible = false;
      if (ctx.seats) ctx.seats.reset();
      cockpit.object.visible = true;
      ctx.shipClass = CONFIG.classes.default;
      ctx.entities.emit('shipClass', { key: ctx.shipClass });
    },
  };
  ctx.classes = api;
  return api;
}
