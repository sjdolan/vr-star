// ---------------------------------------------------------------------------
// player.js - the player's ship as something that can be shot.
//
// Registers ctx.player = { position, radius, defenses, dead, hit(damage, point) }.
// Enemy bolts are checked against it. Emits: playerHit, playerDestroyed, playerRespawn.
// When destroyed the ship stays dead until the launch screen calls player.respawn().
// ---------------------------------------------------------------------------
import { createDefenses } from './defenses.js';

export function createPlayer(ship, ctx) {
  const defenses = createDefenses();
  const player = {
    name: 'PLAYER',
    team: 'player',                                       // your wingman shares it; everyone else is hostile
    position: ship.position,
    quaternion: ship.quaternion,
    get velocity() { return ctx.flight.state.velocity; }, // (the AI reads these to lead its shots)
    get speed() { return ctx.flight.state.speed; },
    radius: 5,
    defenses,
    guns: { damage: 1 },   // your weapon upgrades (run/items.js): multiplies every bolt, shell and bomb of yours as it leaves the ship
    dead: false,
    spectator: false, // out of lives but the match goes on: you can fly, not shoot; nobody can hit or target you (dead stays true)
    untouchable: 0,   // seconds left of the Sidestep relic (run/relics.js)
    protect: 0,       // seconds of protection after coming back on a new life
    lives: 0, out: false,
    lastHitBy: null, hitAge: 99,   // whoever shot you last, and how long ago (a crash just after counts as theirs)
    shake: 0, // 0..1, used by main.js to rattle the desktop camera
    hit(damage, point, extra = {}) {
      if (player.dead || player.protect > 0 || player.untouchable > 0 || player.critical > 0) return;   // (critical: the ship is already blowing up, eject.js)
      if (extra.source && extra.source.remote && !extra.source.remote.ai && !extra.net && !extra.mine) return;   // a duel: the shooter's machine decides whether its bolt hit you (src/net/duel.js); here it is only a picture
      const r = defenses.damage(damage * ctx.mix.damage(player, extra.source));   // (the mixing deck: src/mix.js)
      if (extra.source) { player.lastHitBy = extra.source; player.hitAge = 0; }
      player.shake = Math.min(1, player.shake + (extra.shake !== undefined ? extra.shake : r.hullHit ? 0.8 : 0.35));
      ctx.entities.emit('playerHit', { ...r, point, ...extra });
      if (r.destroyed && !(ctx.eject && ctx.eject.lastChance())) player.die(player.hitAge < 4 ? player.lastHitBy : null);   // (a moment to pull the handle first: eject.js)
    },
    die(killer) {
      player.dead = true;
      ctx.explosions.spawn(ship.position, 0.8);
      ctx.entities.emit('playerDestroyed', { killer });
    },
    // Back in the fight with full shields and hull (called when you press Launch).
    respawn() {
      player.dead = false; player.spectator = false;
      player.shake = 0; player.untouchable = 0; player.lastHitBy = null; player.hitAge = 99;
      defenses.reset();
      ctx.entities.emit('playerRespawn', {});
    },
  };
  ctx.player = player;
  return {
    player,
    update(dt) {
      player.shake = Math.max(0, player.shake - dt * 2.5);
      player.hitAge += dt;
      player.untouchable = Math.max(0, player.untouchable - dt);
      if (player.dead || player.critical > 0) return;
      defenses.update(dt);
    },
  };
}
