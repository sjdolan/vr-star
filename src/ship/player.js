// ---------------------------------------------------------------------------
// player.js - the player's ship as something that can be shot.
//
// Registers ctx.player = { position, radius, defenses, dead, hit(damage, point) }.
// Enemy bolts are checked against it. Emits: playerHit, playerDestroyed, playerRespawn.
// When destroyed the controls are dead for a few seconds, then everything resets.
// ---------------------------------------------------------------------------
import { CONFIG } from '../config.js';
import { createDefenses } from './defenses.js';

export function createPlayer(ship, ctx) {
  const defenses = createDefenses();
  let respawnIn = 0;
  const player = {
    name: 'PLAYER',
    position: ship.position,
    radius: 5,
    defenses,
    dead: false,
    shake: 0, // 0..1, used by main.js to rattle the desktop camera
    hit(damage, point, extra = {}) {
      if (player.dead) return;
      const r = defenses.damage(damage);
      player.shake = Math.min(1, player.shake + (extra.shake !== undefined ? extra.shake : r.hullHit ? 0.8 : 0.35));
      ctx.entities.emit('playerHit', { ...r, point, ...extra });
      if (r.destroyed) {
        player.dead = true;
        respawnIn = CONFIG.duel.playerRespawnDelay;
        ctx.explosions.spawn(ship.position, 0.8);
        ctx.entities.emit('playerDestroyed', {});
      }
    },
  };
  ctx.player = player;
  return {
    player,
    update(dt) {
      player.shake = Math.max(0, player.shake - dt * 2.5);
      if (player.dead) {
        respawnIn -= dt;
        if (respawnIn <= 0) {
          player.dead = false;
          defenses.reset();
          ctx.entities.emit('playerRespawn', {});
        }
        return;
      }
      defenses.update(dt);
    },
  };
}
