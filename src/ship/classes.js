// ---------------------------------------------------------------------------
// classes.js - which ship the PLAYER flies: Talon / Kestrel fighter, the Corvette, or a Lance / Bastion destroyer (CONFIG.classes).
//
//   ctx.classes.apply('corvette')  called by the launch screen at launch (after Rhythm mode has set its pacing):
//        scales the flight, thruster, weapon and defence numbers, sets the hit / crash sizes, and swaps
//        the cockpit for the bridge (and adds the corvette's hull around you, which you see out over).
//   ctx.classes.restore()          called when the launch screen comes back: everything goes back.
//   ctx.shipClass                  'talon' | 'kestrel' | 'bassdrop' | 'corvette' | 'lance' | 'bastion' (what the player is flying right now)
//   ctx.classes.big()              true for a ship with a bridge and turrets (corvette, destroyers)
// A destroyer has no forward guns: from its bridge you fly it and lock targets (its turrets focus on your lock).
// All numbers are multipliers on the CURRENT values, so Rhythm mode's slower pacing still applies.
// ---------------------------------------------------------------------------
import { wear } from './paint.js';
import * as THREE from 'three';
import { CONFIG, factionOf, baseClass } from '../config.js';
import { buildCorvette } from '../enemies/corvetteModel.js';
import { buildDestroyer } from '../enemies/destroyerModels.js';
import { createBridge } from './bridge.js';
import { createDestroyerBridge } from './destroyerBridge.js';
import { createCollectiveBridge } from './collectiveBridge.js';
import { drain } from '../steps.js';
import { buildShipModel } from '../enemies/buildShip.js';
import { SHIPS as FIGHTERS } from './collectiveCockpit.js';
import { createTurretSystem } from '../weapons/turrets.js';

export function createClasses(ctx, { ship, cockpit, lasers }) {
  const saved = []; // [object, key, oldValue]
  const set = (o, k, v) => { saved.push([o, k, o[k]]); o[k] = v; };
  let bridge = null, exterior = null;
  const bridges = {};   // one bridge per big class: the corvette's, and a glass battleship bridge per destroyer ('|own' = the Collective's)
  const bridgeKey = (key, faction) => key + (paintOf(key, faction) ? '' : '|own');
  const wrecks = {};      // a fighter from outside, for the ejector seat (eject.js): your ship as it drops away below you
  const exteriors = {};   // one hull per big class, built the first time you fly it
  const paintOf = (key, faction) => { const f = factionOf(key, faction || 'collective'); return f !== 'collective' ? f : null; };
  const wreckKey = (key, faction) => key + '|' + (paintOf(key, faction) || '');
  const isBig = (k) => k === 'corvette' || !!(CONFIG.classes.list[k] || {}).capital;
  ctx.shipClass = CONFIG.classes.default;
  const api = {
    get key() { return ctx.shipClass; },
    spec() { return CONFIG.classes.list[ctx.shipClass]; },
    exterior: null,
    big: () => isBig(ctx.shipClass),
    // seats.js hides the cockpit / bridge while you sit in a turret
    setInteriorVisible(on) {
      const corv = isBig(ctx.shipClass);
      if (bridge) bridge.root.visible = on && corv;
      cockpit.object.visible = on && !corv;
    },
    apply(key, faction = null) {
      api.restore();
      const C = CONFIG.classes.list[key] || CONFIG.classes.list[CONFIG.classes.default];
      ctx.shipClass = CONFIG.classes.list[key] ? key : CONFIG.classes.default;
      const mul = (obj, mults) => { for (const k of Object.keys(mults || {})) set(obj, k, obj[k] * mults[k]); };
      mul(CONFIG.flight, C.flight);
      mul(CONFIG.thrusters, C.thrusters);
      set(CONFIG.flight, 'turnRamp', C.turnRamp || 0);   // heavy ships: seconds for the turn rate to build up
      mul(CONFIG.weapons, C.weapons);
      set(CONFIG.asteroids, 'shipRadius', C.crashRadius);
      if (C.asteroidDamage) set(CONFIG.asteroids, 'damagePer100', CONFIG.asteroids.damagePer100 * C.asteroidDamage);
      if (C.gunOffset) set(CONFIG.weapons, 'gunOffset', C.gunOffset);
      const d = ctx.player.defenses;
      if (C.defenses) { set(d, 'maxShield', d.maxShield * (C.defenses.maxShield || 1)); set(d, 'maxHull', d.maxHull * (C.defenses.maxHull || 1)); }
      d.reset();
      set(ctx.player, 'radius', C.hitRadius);
      set(ctx.player, 'cls', ctx.shipClass);
      ctx.shipFaction = factionOf(ctx.shipClass, faction || 'collective');   // (phase 5a: a faction's fighter tints the cockpit; a big ship takes its paint)
      const fac = ctx.shipFaction !== 'collective' ? ctx.shipFaction : null;   // (the AI looks at this: fighters sneak in behind a corvette)
      // the corvette: bridge instead of the fighter cockpit, and its hull round you
      drain(api.build(key, faction));   // (does nothing when loading.js has built it already)
      if (isBig(ctx.shipClass)) {
        bridge = api.bridgeOf(key, faction); exterior = api.exteriorOf(key, faction);
        for (const b2 of Object.values(bridges)) b2.root.visible = false;
        api.exterior = exterior; ctx.turrets = exterior.turretSys;
        for (const e of Object.values(exteriors)) e.root.visible = e === exterior;
        ctx.turrets.reset();
        for (const t of ctx.turrets.turrets) ctx.turrets.setCrew(t.id, 'ai');
        bridge.root.visible = true; exterior.root.visible = true; cockpit.object.visible = false;
      }
      ctx.flight.reset();
      ctx.entities.emit('shipClass', { key: ctx.shipClass, base: baseClass(ctx.shipClass), faction: ctx.shipFaction });
    },
    // The bridge and the hull of a big ship, built the first time you fly it (in two steps, for loading.js). A fighter: only what you see of it when you eject.
    * build(key, faction = null) {
      if (!isBig(key)) {
        const k = wreckKey(key, faction); if (wrecks[k] || !CONFIG.classes.list[key]) return;
        const root = new THREE.Group(), m = buildShipModel(key, { ally: true, color: 0x35e0ff, faction: paintOf(key, faction) }).root, F = FIGHTERS[key];
        m.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(m);
        if (F) { m.scale.setScalar(F.scale); m.position.set(...F.eye).multiplyScalar(-F.scale); }   // (its canopy round your head, as in the cockpit)
        else m.position.set(0, -box.min.y - (box.max.y - box.min.y) * 0.8, 0);
        root.name = 'wreck'; root.add(m); root.visible = false; ship.add(root); if (!paintOf(key, faction)) wear(m, key); wrecks[k] = { root };
        yield; return;
      }
      const bk = bridgeKey(key, faction);
      if (!bridges[bk]) {
        bridges[bk] = !paintOf(key, faction) ? createCollectiveBridge(ship, cockpit.glowMat, key) : key === 'corvette' ? createBridge(ship, cockpit.glowMat) : createDestroyerBridge(ship, cockpit.glowMat, key);
        bridges[bk].root.visible = false; yield;
      }
      const fac = paintOf(key, faction), ek = key + '|' + (fac || '');
      if (!exteriors[ek]) {
          const ex = exteriors[ek] = key === 'corvette' ? buildCorvette('player', 0x35e0ff, fac) : buildDestroyer(key, 'player', 0x35e0ff, fac);
          ex.root.visible = false; ship.add(ex.root);
          // the turrets: AI-crewed unless you are sitting in one (seats.js). Their bolts are yours (lasers.fireBolt);
          // a destroyer's heavy triple fires flak (turretGuns.fireAI, owned by you)
          ex.turretSys = createTurretSystem({ parts: ex.turrets, host: ctx.player, ctx, fire: (o, d, inh, dmg, sc) => lasers.fireBolt(o, d, inh, dmg * CONFIG.turrets.rhythmDamage, sc), shotScale: () => CONFIG.rhythm.boltScale * 0.9,
            fireHeavy: (o, d, inh, dmg) => ctx.turretGuns && ctx.turretGuns.fireAI(o, d, inh, dmg, null) });
          yield;
      }
    },
    // Your ship from outside, whatever it is: { root }, with your eyes at (0,0,0).
    wreck: () => (api.big() ? exterior : wrecks[wreckKey(ctx.shipClass, ctx.shipFaction)] || null),
    wreckOf: (key, faction = null) => wrecks[wreckKey(key, faction)] || null,
    bridgeOf: (key, faction = null) => bridges[bridgeKey(key, faction)] || null,
    exteriorOf: (key, faction = null) => exteriors[key + '|' + (paintOf(key, faction) || '')] || null,
    // Only the looks: sit in this ship's cockpit or bridge while the mission loads. (apply() starts from restore(), so this leaves no trace.)
    show(key, faction = null) {
      const big = isBig(key); if (!CONFIG.classes.list[key]) return;
      for (const b2 of Object.values(bridges)) b2.root.visible = big && b2 === api.bridgeOf(key, faction);
      for (const e of Object.values(exteriors)) e.root.visible = big && e === api.exteriorOf(key, faction);
      cockpit.object.visible = !big;
      ctx.entities.emit('shipClass', { key, base: baseClass(key), faction: factionOf(key, faction || 'collective') });
    },
    restore() {
      while (saved.length) { const [o, k, v] = saved.pop(); o[k] = v; }
      for (const b2 of Object.values(bridges)) b2.root.visible = false;
      for (const e of Object.values(exteriors)) e.root.visible = false;
      if (ctx.seats) ctx.seats.reset();
      cockpit.object.visible = true;
      ctx.shipClass = CONFIG.classes.default; ctx.shipFaction = 'collective';
      ctx.entities.emit('shipClass', { key: ctx.shipClass, base: ctx.shipClass, faction: 'collective' });
    },
  };
  ctx.classes = api;
  return api;
}
