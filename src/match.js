// ---------------------------------------------------------------------------
// match.js - the structure of a match: lives, respawning, spectating and the end.
//
//   Everyone (you and every AI ship) starts with the same number of lives, chosen on the launch screen.
//   A ship that is destroyed loses a life. With lives left it comes back; with none left it is OUT.
//   The match ends when one team (or, in free-for-all, one ship) is left standing.
//
//   YOU: when destroyed, a warm glow fills the cockpit and fades gently to black (no shake, no spin),
//   holds black a moment, then you return on a fresh life (fading in slowly, with a few seconds of
//   protection) or, when out of lives with the match still running, you become a SPECTATOR: you can fly
//   around but not shoot, the AI cannot see you and bolts pass through you.
//   When the match ends the screen fades to black and the launch screen returns with the result.
//
//   Exposes ctx.match = { active, lives, over, shipDown(ship), start(lives), standing() ... }
//   Emits: matchStart, shipOut { ship }, playerReturned { lives }, spectate, matchOver { outcome }, matchEnd.
// All timings live in CONFIG.match.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createFade } from './effects/fade.js';

const rand = (a, b) => a + Math.random() * (b - a);

export function createMatch(ctx, camera) {
  const M = CONFIG.match;
  const fade = createFade(camera);
  const match = {
    active: false, over: false, lives: M.livesDefault, phase: 'idle', result: null,
    get controlsLocked() { return match.active && match.phase === 'dying'; }, // no steering while your ship is a wreck
    fade,
  };
  ctx.match = match;
  let t = 0, step = 0, finishAfterDeath = false;

  const ships = () => ctx.ships || [];
  // Teams that still have a ship in the match (a ship waiting to respawn still counts).
  function standingShips() { return ships().filter((s) => !s.out); }
  function standingTeams() { return new Set(standingShips().map((s) => s.team)); }
  match.standing = standingShips;

  match.start = (lives) => {
    match.lives = lives; match.active = true; match.over = false; match.result = null;
    match.phase = 'alive'; finishAfterDeath = false; t = 0; step = 0;
    for (const s of ships()) { s.lives = lives; s.out = false; }
    ctx.player.spectator = false; ctx.player.protect = 0;
    fade.set(0);
    ctx.entities.emit('matchStart', { lives });
  };

  // Called by an AI ship when it is destroyed.
  match.shipDown = (s) => {
    if (!match.active) return;
    s.lives = Math.max(0, (s.lives || 0) - 1);
    if (s.lives <= 0) { s.out = true; ctx.entities.emit('shipOut', { ship: s }); }
  };

  ctx.entities.on('playerDestroyed', () => {
    if (!match.active) return;
    const p = ctx.player;
    p.shake = 0;                                        // never rattle the view at the moment of death
    p.lives = Math.max(0, p.lives - 1);
    if (p.lives <= 0) p.out = true;
    match.phase = 'dying'; t = 0; step = 0;
  });

  // Where to bring you back: a clear spot, facing an opponent.
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  function respawnPlayer() {
    const p = ctx.player;
    const foes = ships().filter((s) => s !== p && !s.dead && s.team !== p.team);
    const focus = foes.length ? foes[Math.floor(Math.random() * foes.length)] : null;
    const base = focus ? focus.position : ctx.ship.position;
    let placed = false;
    for (let i = 0; i < 30 && !placed; i++) {
      v.set(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize().multiplyScalar(rand(M.respawnMin, M.respawnMax)).add(base);
      if (ctx.solids && ctx.solids.blocked(v, 60)) continue;
      if (ctx.planet && ctx.planet.altitude(v) < ctx.planet.entryAlt + 400) continue; // never back in over the planet's atmosphere
      if (ships().some((s) => s !== p && !s.dead && s.position.distanceToSquared(v) < 200 * 200)) continue;
      placed = true;
    }
    if (!placed) v.copy(base).add(new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)).normalize().multiplyScalar(M.respawnMax));
    ctx.ship.position.copy(v);
    if (focus) { m4.lookAt(v, focus.position, UP); ctx.ship.quaternion.setFromRotationMatrix(m4); }
    ctx.flight.reset();
    ctx.controls.throttle = 0;
    p.respawn();
    p.protect = M.respawnProtect;
    ctx.entities.emit('playerReturned', { lives: p.lives });
  }

  function finish() {
    match.active = false; match.phase = 'idle';
    ctx.player.spectator = false;
    ctx.entities.emit('matchEnd', { result: match.result });
    if (ctx.finishMatch) ctx.finishMatch(match.result);
    fade.go({ alpha: 0, color: 0x000000, seconds: M.endFadeSeconds }); // the results screen fades in
  }

  function decideResult() {
    const left = standingShips();
    const p = ctx.player;
    const teams = new Set(left.map((s) => s.team));
    let outcome = 'draw', names = '';
    if (teams.size === 1) {
      const team = [...teams][0];
      outcome = team === p.team ? 'win' : 'lose';
      names = left.map((s) => s.name).join(' + ');
    }
    return { outcome, names };
  }

  match.update = (dt) => {
    fade.update(dt);
    if (!match.active) return;
    const p = ctx.player;
    p.protect = Math.max(0, (p.protect || 0) - dt);
    t += dt;

    // Has the match been decided? (not while the ending is already under way)
    if (!match.over && standingTeams().size <= 1) {
      match.over = true;
      match.result = decideResult();
      ctx.entities.emit('matchOver', match.result);
      if (match.phase === 'dying') finishAfterDeath = true; // let the death fade play out first
      else { match.phase = 'ending'; t = 0; }
    }

    if (match.phase === 'dying') {
      const blackAt = M.deathGlowSeconds, doneAt = blackAt + M.deathBlackSeconds + M.blackHoldSeconds;
      if (step === 0) { fade.go({ alpha: M.deathGlowAlpha, color: M.deathGlowColor, seconds: M.deathGlowSeconds }); step = 1; }
      if (step === 1 && t >= blackAt) { fade.go({ alpha: 1, color: 0x000000, seconds: M.deathBlackSeconds }); step = 2; }
      if (t >= doneAt) {
        if (finishAfterDeath) { finish(); return; }
        if (p.lives > 0) {
          respawnPlayer();
          match.phase = 'alive';
          fade.go({ alpha: 0, color: 0x000000, seconds: M.respawnFadeSeconds });
        } else {
          p.spectator = true;                        // stays "dead": no shooting, no targeting, bolts pass through
          match.phase = 'spectating';
          ctx.entities.emit('spectate', {});
          fade.go({ alpha: 0, color: 0x000000, seconds: M.respawnFadeSeconds });
        }
      }
    } else if (match.phase === 'ending') {
      if (t >= M.endDelay) { fade.go({ alpha: 1, color: 0x000000, seconds: M.endFadeSeconds }); match.phase = 'fadeout'; t = 0; }
    } else if (match.phase === 'fadeout') {
      if (t >= M.endFadeSeconds + 0.3) finish();
    }
  };
  return match;
}
