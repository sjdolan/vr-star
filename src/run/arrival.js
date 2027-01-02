// ---------------------------------------------------------------------------
// arrival.js - how a campaign begins: you have chosen your ship, so you fly out of the hangar (deck/flightDeck.js) and into hyperspace, and you come out
// where the Fat Cat is waiting. Only there do the radio messages, the free upgrade and the first choice of missions come (run/runScreen.js).
//
//   ctx.meeting = { here, leave(done) }
//     leave(done)   you are in the hangar and the run goes on: fly out, then done(). A run with no mission flown yet: out of hyperspace at the Fat Cat's
//                   place first. Any other: done() in hyperspace, on your way to the next one. Not in the hangar, or no flight (?once, two players): done() at once
//     looking       you have only just arrived: for CONFIG.run.arrival.look seconds there is nothing but the view
//     here          you are at the Fat Cat's place, until you fly a mission or go back to the hangar: the run's menus hang there, and not in hyperspace
// His ships are models only: nobody flies them, and they are gone when you leave. Tuning: CONFIG.run.arrival.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { buildShipModel } from '../enemies/buildShip.js';

export function createArrival(ctx, { scene, ship, flight, fade }) {
  const A = CONFIG.run.arrival, V = CONFIG.hyperspace.veil, DEG = Math.PI / 180;
  let here = false, host = null, t = 0, then = null;   // then: what comes once you have had a look round

  function build() {
    const color = CONFIG.factions.syndicate.bolt || 0x9dff3a; host = new THREE.Group(); host.name = 'arrival';
    for (const s of A.ships) {
      const m = buildShipModel(s.cls, { color, faction: 'syndicate' }).root, g = new THREE.Group();
      m.scale.setScalar(s.scale || 1); g.add(m); g.position.set(...s.at); g.rotation.set(0, s.turn * DEG, 0); g.userData = { y: s.at[1], sway: s.sway, turn: s.turn * DEG, circle: s.circle };
      host.add(g);
    }
    pose(); scene.add(host);
  }
  function pose() {
    host.children.forEach((g, i) => {
      const u = g.userData, a = t * 0.35 + i * 1.7; g.position.y = u.y + Math.sin(a) * u.sway; g.rotation.z = Math.sin(a * 0.7) * 0.03;
      if (u.circle) { const [x, z, r, speed] = u.circle, b = -t * speed / r + i * 1.1; g.position.x = x + Math.cos(b) * r; g.position.z = z + Math.sin(b) * r; g.rotation.y = -b; g.rotation.z = 0.35; }   // (round and round the big one, banked into the turn)
    });
  }
  function gone() {
    here = false; then = null; if (!host) return; host.removeFromParent();
    host.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); host = null;
  }

  ctx.meeting = {
    get here() { return here; },
    get looking() { return !!then; },   // (just arrived: no menu yet, and the ship stands still)
    leave(done) {
      const d = ctx.run.data, f = ctx.run.flagship();
      if (!ctx.flightDeck.docked || !f || d.over) { done(); return; }
      const me = { on: true, ship: f.ship, faction: f.faction || undefined, team: 1, pilot: 'ace', lives: 1 }, first = !d.stats.missions && !d.current && !d.sectorIdx;
      ctx.flightDeck.launch(me, (flown) => {
        if (!flown) { done(); return; }
        if (!first) { ctx.hyper.enter(); fade.set(1, V.color); fade.go({ alpha: 0, color: V.color, seconds: V.out }); done(); return; }
        ctx.loading.start({ map: A.map, lobby: { slots: [me] }, label: ctx.run.sectorDef.name, music: null, hyper: true }, () => {
          if (ctx.setMap) ctx.setMap(A.map);
          ship.position.set(...A.you); ship.quaternion.identity(); flight.reset(); flight.state.speed = flight.state.velSpeed = 0; here = true; t = 0; build(); then = done; ctx.game.state = 'run';
        });
      });
    },
    update(dt) {
      if (!here || ctx.loading.busy) return;
      if (ctx.flightDeck.docked || ctx.game.state === 'playing') { gone(); return; }
      t += dt; pose();
      if (then && t > A.look) { const go = then; then = null; go(); }
    },
  };
  return ctx.meeting;
}
