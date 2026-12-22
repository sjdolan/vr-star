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
    dead: false,
    spectator: false, // out of lives but the match goes on: you can fly, not shoot; nobody can hit or target you (dead stays true)
    protect: 0,       // seconds of protection after coming back on a new life
    lives: 0, out: false,
    shake: 0, // 0..1, used by main.js to rattle the desktop camera
    hit(damage, point, extra = {}) {
      if (player.dead || player.protect > 0) return;
      const r = defenses.damage(damage);
      player.shake = Math.min(1, player.shake + (extra.shake !== undefined ? extra.shake : r.hullHit ? 0.8 : 0.35));
      ctx.entities.emit('playerHit', { ...r, point, ...extra });
      if (r.destroyed) {
        player.dead = true;
        ctx.explosions.spawn(ship.position, 0.8);
        ctx.entities.emit('playerDestroyed', {});
      }
    },
    // Back in the fight with full shields and hull (called when you press Launch).
    respawn() {
      player.dead = false; player.spectator = false;
      player.shake = 0;
      defenses.reset();
      ctx.entities.emit('playerRespawn', {});
    },
  };
  ctx.player = player;
  return {
    player,
    update(dt) {
      player.shake = Math.max(0, player.shake - dt * 2.5);
      if (player.dead) return;
      defenses.update(dt);
    },
  };
}
