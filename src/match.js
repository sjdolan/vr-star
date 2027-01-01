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
//   A campaign mission is not over when its objective is done: then a jump gate opens (run/departure.js) and match.leaving is true. The fight goes
//   on, you can still be shot down (and lose), and it is won once you are through. Decided while your ship is going down? That plays out first.
//
//   Exposes ctx.match = { active, lives, over, shipDown(ship), start(lives), standing() ... }
//   Emits: matchStart, shipOut { ship }, playerReturned { lives }, spectate, matchOver { outcome }, matchEnd.
// All timings live in CONFIG.match.
// ---------------------------------------------------------------------------
import { CONFIG } from './config.js';
import { createFade } from './effects/fade.js';

export function createMatch(ctx, camera) {
  const M = CONFIG.match, V = CONFIG.hyperspace.veil;
  const fade = createFade(camera);
  const match = {
    active: false, over: false, leaving: false, lives: M.livesDefault, phase: 'idle', result: null,
    endOnPlayerOut: false,   // set by a campaign run mission (see run/run.js)
    scripted: false,         // a campaign mission with its own win rule (run/objectives.js): the last team standing does not end it
    get controlsLocked() { return match.active && (match.phase === 'dying' || match.phase === 'ejected' || ctx.player.critical > 0 || !!ctx.player.adrift); }, // no steering while your ship is a wreck, or without one (ship/eject.js)
    fade,
  };
  ctx.match = match;
  let t = 0, step = 0, finishAfterDeath = false, won = false;   // (won = the objective is done, and you are not on your way out yet)

  const ships = () => ctx.ships || [];
  // Teams that still have a ship in the match (a ship waiting to respawn still counts).
  // (On your last life and out in your ejector seat (ship/eject.js) you do not hold the field by yourself.)
  function standingShips() { return ships().filter((s) => !s.out && !(s === ctx.player && s.adrift && s.lives <= 1)); }
  function standingTeams() { return new Set(standingShips().map((s) => s.team)); }
  match.standing = standingShips;

  match.start = (lives) => {
    match.lives = lives; match.active = true; match.over = match.leaving = won = false; match.result = null;
    match.phase = 'alive'; finishAfterDeath = false; t = 0; step = 0; match.scripted = false;
    for (const s of ships()) { s.lives = s.startLives || lives; s.out = false; }   // (startLives: this ship's own lives, from the lobby card)
    ctx.player.spectator = false; ctx.player.protect = 0;
    fade.set(0);
    if (ctx.formation) ctx.formation.begin();
    if (ctx.spawns) {   // every team in its own group, the groups well apart; you go to your team's place
      ctx.spawns.plan();
      if (ctx.spawns.startFor(ctx.player, ctx.ship.position, ctx.ship.quaternion)) { ctx.flight.reset(); ctx.controls.throttle = CONFIG.flight.launchThrottle; }
    }
    ctx.entities.emit('matchStart', { lives });
  };

  // It is decided. A won campaign mission: out through a jump gate first; anything else is over, and fades to black after a moment.
  function decide(result) {
    match.result = result;
    if (result.outcome === 'win' && ctx.departure && ctx.departure.wanted()) { won = true; wayOut(); } else end();
  }
  function wayOut() {
    const p = ctx.player;
    if (p.adrift && !showdown()) { end(); return; }   // (you are out in your ejector seat: the fight is won, ship/eject.js)
    if (!(showdown() && p.adrift) && (match.phase !== 'alive' || p.dead || p.critical > 0)) return;   // (your ship is going down: first see how that ends)
    won = false;
    if (ctx.departure.open()) match.leaving = true; else end();
  }
  // The last boss is down and the Oratorio has come, or is about to (run/oratorio.js): from here on the run is won, whatever happens to you.
  // Not when your own carrier comes too: that fight has to be won as well (match.fightOn).
  const showdown = () => !!ctx.oratorio && ctx.oratorio.final;
  const core = () => (won || match.leaving) && !!ctx.oratorio && ctx.oratorio.due() && !showdown();
  const lost = () => (core() ? ctx.oratorio.fell() : { outcome: 'lose', names: '' });
  function end() {
    if (match.result.outcome === 'win' && ctx.player.adrift && core()) match.result = ctx.oratorio.fell();
    match.over = true; match.leaving = won = false;
    if (ctx.battle && ctx.battle.final) match.result.core = true;   // (the showdown: won or lost, wherever you are)
    if (ctx.eject) ctx.eject.verdict(match.result);
    ctx.entities.emit('matchOver', match.result);
    if (match.phase === 'dying') finishAfterDeath = true; else { match.phase = 'ending'; t = 0; }   // (let the death fade play out first)
  }

  // A scripted mission decides its own ending (run/objectives.js): 'win' | 'lose'.
  match.conclude = (outcome, names = '') => {
    if (!match.active || match.over) return;
    if ((won || match.leaving) && outcome === 'win') return;   // (known)
    decide({ outcome, names });
  };

  // The last boss is down, but it goes on: carrier against carrier (run/oratorio.js). From here on you launch again from your own (world/carrierBattle.js).
  match.fightOn = () => { won = match.leaving = false; match.result = null; match.scripted = true; match.endOnPlayerOut = false; };

  // You were only watching, and there is a ship for you after all (src/net/coop.js): ctx.teleport puts you in it.
  match.rejoin = () => {
    if (!match.active || match.over || match.phase !== 'spectating') return;
    const p = ctx.player; p.spectator = false; p.out = false; p.lives = 1;
    match.phase = 'dying'; step = 2; t = Infinity;
  };

  // Called by an AI ship when it is destroyed.
  match.shipDown = (s) => {
    if (!match.active) return;
    s.lives = Math.max(0, (s.lives || 0) - 1);
    if (s.lives <= 0) { s.out = true; ctx.entities.emit('shipOut', { ship: s }); }
  };

  ctx.entities.on('playerDestroyed', (e = {}) => {
    if (!match.active) return;
    const p = ctx.player;
    p.shake = 0;                                        // never rattle the view at the moment of death
    p.lives = Math.max(0, p.lives - 1);
    if (p.lives <= 0) p.out = true;
    match.phase = 'dying'; t = 0; step = 0;
    if (e.adrift) { t = M.deathGlowSeconds; step = 1; }   // (you gave up in your ejector seat: no fire round you, straight to black)
    if (match.endOnPlayerOut && p.out && !match.over) {   // a campaign run: when you are out the mission is lost, no spectating
      match.result = lost(); match.over = true; match.leaving = won = false; finishAfterDeath = true;
      ctx.entities.emit('matchOver', match.result);
    }
  });

  // Where to bring you back: the clear spot furthest from every living enemy, facing the nearest (src/spawns.js).
  // A campaign run with the TELEPORTER (run/fleet.js): instead of a fresh life you jump into the next ship you own (ctx.teleport).
  function respawnPlayer() {
    const p = ctx.player;
    const tp = ctx.teleport && ctx.teleport.active() ? ctx.teleport.jump() : null;   // swaps the ship class; may put you where that ship was
    if (!tp || !tp.placed) ctx.spawns.respawnFor(p, ctx.ship.position, ctx.ship.quaternion);
    ctx.flight.reset();
    ctx.controls.throttle = CONFIG.flight.launchThrottle;
    p.respawn();
    p.protect = M.respawnProtect;
    if (tp) ctx.teleport.arrived(tp);   // (the hull that ship had)
    ctx.entities.emit('playerReturned', { lives: p.lives, teleport: tp });
  }

  // You quit in the middle of it: nothing goes on behind the menus.
  ctx.entities.on('menuOpen', () => { match.leaving = won = false; if (match.active) { match.active = false; match.phase = 'idle'; fade.set(0); } });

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
    if (!left.length && p.adrift) outcome = 'win';   // (you ejected, and there is no enemy left either)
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
    if (won) wayOut();
    else if (match.leaving) {
      if (p.adrift) { if (ctx.oratorio && ctx.oratorio.on ? ctx.oratorio.adrift(dt) : !ctx.departure.foes().length) end(); }   // (nobody left to fight: your side picks you up)
      else if (match.phase === 'alive' && ctx.departure.update(dt)) {   // through the gate: that is the end of it
        match.over = true; match.leaving = false; match.phase = 'jump'; t = 0;
        ctx.entities.emit('matchOver', match.result);
        fade.go({ alpha: 1, color: V.color, seconds: V.in });
      }
    } else if (!match.over && !match.scripted && ships().length > 1 && standingTeams().size <= 1) decide(decideResult());   // (alone in SOLO FLIGHT: it never ends)

    if (match.phase === 'dying') {
      const blackAt = M.deathGlowSeconds, doneAt = blackAt + M.deathBlackSeconds + M.blackHoldSeconds;
      if (step === 0) { fade.go({ alpha: M.deathGlowAlpha, color: M.deathGlowColor, seconds: M.deathGlowSeconds }); step = 1; }
      if (step === 1 && t >= blackAt) { fade.go({ alpha: 1, color: 0x000000, seconds: M.deathBlackSeconds }); step = 2; }
      if (t >= doneAt) {
        if (finishAfterDeath) { finish(); return; }
        if (p.lives > 0 && ctx.teleport && ctx.teleport.active() && !ctx.teleport.canJump()) {   // every ship you own is gone
          p.lives = 0; p.out = true;
          if (match.endOnPlayerOut && !match.over) { match.result = lost(); match.over = true; match.leaving = won = false; ctx.entities.emit('matchOver', match.result); finish(); return; }
        }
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
    } else if (match.phase === 'jump') {
      p.protect = 1;
      if (t >= V.in) { ctx.hyper.enter(); finish(); fade.set(1, V.color); fade.go({ alpha: 0, color: V.color, seconds: V.out }); }   // (the results come up in the tunnel)
    } else if (match.phase === 'ending') {
      if (t >= M.endDelay) { fade.go({ alpha: 1, color: 0x000000, seconds: M.endFadeSeconds }); match.phase = 'fadeout'; t = 0; }
    } else if (match.phase === 'fadeout') {
      if (t >= M.endFadeSeconds + 0.3) finish();
    }
  };
  return match;
}
