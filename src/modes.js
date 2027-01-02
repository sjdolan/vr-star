// ---------------------------------------------------------------------------
// modes.js - which ships take part in a sortie, from the lobby on the launch screen.
//
//   ctx.applyLobby(lobby)   lobby = { ffa, slots: [{ on, ship, team, pilot, lives }] x 10 } (pilot = AI personality: 'ace' | 'hunter'), slot 0 = YOU.
//     - gives you a team, switches the chosen AI pilots on (ship class, team, colour, name) and the rest off
//     - rebuilds ctx.ships, the list every AI and every bolt checks: you plus the active fighters
//   A ship's `team` decides who it may shoot: never its own team. Pilots on YOUR team fly as friends (green).
//   In free-for-all every pilot is on a team of one. Presets are in CONFIG.lobby.
// ---------------------------------------------------------------------------
import { CONFIG, factionOf, shipMarker, withMarker } from './config.js';

import { drain } from './steps.js';

export function createModes(ctx) {
  const L = CONFIG.lobby;
  ctx.ships = [ctx.player];
  // The same pilots in the same order, only to have their ships built: one step each, then all off again (loading.js).
  ctx.lobbyShips = function* (lobby) {
    const run = seatPilots(lobby); let r; do { r = run.next(); if (!r.done) yield; } while (!r.done);
    for (const f of ctx.fighters.all) { f.configure(null); f.held = null; }
  };
  ctx.applyLobby = (lobby) => { drain(seatPilots(lobby)); ctx.ships = [ctx.player, ...ctx.fighters.all.filter((f) => f.active)]; };   // (ships held back for a later wave are not in the list yet)
  function* seatPilots(lobby) {
    for (const f of ctx.fighters.all) { f.configure(null); f.startLives = 0; f.held = null; f.scale = 0; f.runTag = null; f.aceId = null; f.order = null; }
    const me = lobby.slots[0];
    ctx.player.startLives = me.lives || 0;   // each card can carry its own lives (launch screen)
    ctx.player.team = lobby.ffa ? 'ffa0' : 'team' + me.team;
    ctx.player.faction = factionOf(me.ship, me.faction || 'collective');   // (an Authority flight forms up on you if you fly one of theirs)
    let n = 0;
    for (const [i, s] of lobby.slots.entries()) {
      if (i === 0 || !s.on || n >= ctx.fighters.all.length) continue;
      const f = ctx.fighters.all[n++];
      const team = lobby.ffa ? 'ffa' + i : 'team' + s.team;
      const friendly = !lobby.ffa && s.team === me.team;
      const accent = lobby.ffa ? CONFIG.foeColors[(i - 1) % CONFIG.foeColors.length] : L.teamColors[(s.team - 1) % L.teamColors.length];
      const fac = factionOf(s.ship, s.faction || null), FN = fac && fac !== 'collective' ? CONFIG.factions[fac] : null, SC = CONFIG.classes.list[s.ship] || {};
      const base = SC.faction ? SC.label : FN && FN.names[s.ship] && s.ship !== 'freighter' ? FN.names[s.ship] : s.ship === 'freighter' ? ((CONFIG.paints[s.paint || (friendly ? 'collective' : 'syndicate')] || {}).name || 'FREIGHTER') + (s.cargo ? ' ' + s.cargo : '') : (CONFIG.factions.collective.names[s.ship] || SC.label || 'SAWTOOTH');
      const nm = s.name ? withMarker(s.name, shipMarker(s.ship, s.ship === 'freighter' ? s.paint : fac, s.mark)) : `${base} ${i + 1}`;   // (a boss or an ace carries its own call sign, behind its class marker)
      f.configure({ team, name: nm, cls: s.ship, friendly, accent, pilot: s.pilot, level: s.level, speed: s.speed, turn: s.turn, paint: s.paint, cargo: s.cargo, role: s.role, guns: s.guns, faction: fac, items: s.items, remote: s.remote, look: s.look });
      f.startLives = s.lives || 0;
      f.runTag = s.tag || null;   // a campaign ship, wingman or loaner of yours (run/fleet.js keeps track of it)
      f.aceId = s.ace || null;     // one of the Descant (run/people.js)
      f.order = s.order || null;   // your standing order for it (campaign hangar; run/objectives.js carries it out)
      if (s.hold) { f.held = { slot: { team, name: nm, cls: s.ship, friendly, accent, pilot: s.pilot, level: s.level, speed: s.speed, turn: s.turn, paint: s.paint, cargo: s.cargo, role: s.role, guns: s.guns, faction: fac, items: s.items, remote: s.remote, look: s.look }, group: s.hold, lives: s.lives || 0, scale: s.scale || 0 }; f.active = false; }   // arrives later (run/objectives.js)
      if (s.scale && !s.hold) f.scale = s.scale;
      yield;
    }
  }
  return { presets: Object.keys(L.presets) };
}
