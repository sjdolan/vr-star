// ---------------------------------------------------------------------------
// bossTricks.js - each boss's own TRICK: something to solve before the battleship is easy prey.
//
//   THE FAT CAT   one of his escorts carries a JAMMER: while it flies, your boost does not light. Shoot it down and the boost is back.
//                 His second Scat swarm brings another one.
//
//   ctx.bossTricks = { jammed, jammers(), begin(), update(dt) }
//     begin    objectives.js, as a boss fight begins (after the hail)
//     update   main.js, every frame, BEFORE the ship moves: sets flight.state.boostJammed (ship/flight.js, and the autopilot in enemies/fighter.js)
// A jammer is a ship with role 'jammer' in the mission's list (config.js): it never changes sides, and a good standing does not send it away.
// Numbers: CONFIG.run.bossTricks. Events: 'jam' { on }, 'jamPress' {} (you tried to boost all the same).
// An easier mix on the mixing deck makes it gentler: a weaker jammer, and no second one.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export function createBossTricks(ctx, { scene }) {
  const J = CONFIG.run.bossTricks.jammer, col = new THREE.Color(J.color);
  const up = (f) => f.active && f.role === 'jammer' && !f.held && !f.dead && !f.out;
  const list = [];
  const gentle = () => !!ctx.mix && ctx.mix.xp('campaign') < 1;
  let pressed = false, told = 0, seen = 0;

  // the jammer's mark: rings that spread from it on every beat, so you can tell it from the others
  const geo = new THREE.RingGeometry(0.9, 1, 40);
  const rings = Array.from({ length: J.rings }, () => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    m.visible = false; m.name = 'jammerRing'; scene.add(m); return m;
  });

  const api = {
    jammed: false,
    jammers: () => list,
    begin() {
      if (!gentle()) return;
      for (const f of ctx.fighters.all) {
        if (f.held && f.held.slot.role === 'jammer') { f.held.slot = { ...f.held.slot, role: undefined, name: J.plainName }; continue; }
        if (up(f)) { const d = f.defenses; d.hull = d.maxHull *= J.gentle; d.shield = d.maxShield *= J.gentle; }
      }
    },
    update(dt) {
      const on = ctx.game && ctx.game.state === 'playing' && ctx.match && ctx.match.active && !ctx.match.over && !ctx.truce && ctx.fighters;
      list.length = 0;
      if (on) for (const f of ctx.fighters.all) if (up(f) && f.team !== ctx.player.team) list.push(f);
      const was = api.jammed, st = ctx.flight.state;
      api.jammed = st.boostJammed = list.length > 0;
      told -= dt;
      if (api.jammed && list.length > seen) { warn(!was); ctx.entities.emit('jam', { on: true }); }
      else if (was && !api.jammed && on) { ctx.rhythm.say('BOOST IS BACK', '#7dff9a', 'jammer destroyed'); ctx.entities.emit('jam', { on: false }); }
      seen = list.length;
      const press = !!ctx.controls.boost && !ctx.player.dead;
      if (api.jammed && press && !pressed && told <= 0) { told = J.tellEvery; ctx.rhythm.say('BOOST JAMMED', J.color, 'shoot down the JAMMER'); ctx.entities.emit('jamPress', {}); }
      pressed = press;
      draw();
    },
  };
  function warn(first) {
    ctx.rhythm.say('BOOST JAMMED', J.color, 'shoot down the JAMMER'); told = J.tellEvery;
    ctx.entities.emit('radio', first ? { speaker: 'THE FAT CAT', text: J.taunt, color: CONFIG.factions.syndicate.color || J.color, voice: 'syndicate' }
      : { speaker: 'THE FAT CAT', text: J.again, color: CONFIG.factions.syndicate.color || J.color, voice: 'syndicate' });
  }
  function draw() {
    const c = ctx.rhythm.clock(), beat = c.started ? Math.max(0, (c.m - c.t0) / c.spb) : ctx.elapsed * 2, each = Math.max(1, Math.floor(rings.length / Math.max(1, list.length)));
    rings.forEach((m, i) => {
      const f = list[Math.floor(i / each)];
      m.visible = !!f && !f.jumping;
      if (!m.visible) return;
      const k = (beat / each + (i % each) / each) % 1, far = f.position.distanceTo(ctx.ship.position);
      m.position.copy(f.position); m.quaternion.copy(ctx.ship.quaternion);
      m.scale.setScalar(Math.max(J.size, far * J.sizeFar) * (0.35 + 0.65 * k)); m.material.opacity = J.glow * (1 - k);
    });
  }
  ctx.bossTricks = api;
  return api;
}
