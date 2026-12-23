// Team starts and respawns on every map and lobby layout (Rhythm mode, headless, no rendering).
// Start: how tight each team's group is and how far apart the groups are. Then a fight (you spectate);
// every respawn (AI, plus a test "player" respawn every 8 s) logs how far it lands from the nearest living enemy.
// Needs vite dev on :5199 and PW_PATH.   node scripts/test-spawns.mjs [seconds] [maps...]
const { chromium } = await import(process.env.PW_PATH);
const SECS = +process.argv[2] || 60;
const maps = process.argv.slice(3).length ? process.argv.slice(3) : ['orbit', 'ice', 'neutron'];
const T = (ship, team, pilot = 'ace') => ({ on: true, ship, team, pilot });
const OFF = { on: false, ship: 'talon', team: 1, pilot: 'ace' };
const layouts = {
  '1v1': { ffa: false, slots: [T('talon', 1), T('talon', 2), OFF, OFF, OFF, OFF, OFF, OFF] },
  '2v2': { ffa: false, slots: [T('talon', 1), T('talon', 1), T('talon', 2), T('talon', 2), OFF, OFF, OFF, OFF] },
  '4 teams': { ffa: false, slots: [T('talon', 1), T('kestrel', 1), T('talon', 2), T('talon', 2), T('talon', 3), T('kestrel', 3), T('talon', 4), T('talon', 4)] },
  'fleet 4v4': { ffa: false, slots: [T('talon', 1), T('corvette', 1), T('talon', 1), T('talon', 1), T('corvette', 2), T('talon', 2), T('talon', 2), T('talon', 2)] },
  'ffa 8': { ffa: true, slots: [T('talon', 1), T('talon', 2), T('talon', 3), T('kestrel', 4), T('talon', 1), T('talon', 2), T('talon', 3), T('talon', 4)] },
};
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.goto('http://127.0.0.1:5199/?lobby&once');
for (const id of maps) {
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload(); await p.waitForTimeout(3500);
  for (const [name, lobby] of Object.entries(layouts)) {
    const r = await p.evaluate(({ lobby, secs }) => {
      const c = window.__vrstar;
      c.renderer.setAnimationLoop(null);
      c.ship.position.set(0, 0, 0); c.ship.quaternion.identity(); c.flight.reset();
      c.game.state = 'playing'; c.rhythm.begin(true);
      // the beat on the simulation clock (headless, the audio clock does not run at sim speed)
      { const spb = c.rhythm.spb, T0 = c.elapsed + 0.8, R = c.rhythm.cfg; c.rhythm.aiBeatReady = (ship) => { const x = (c.elapsed - T0) / spb, k = Math.floor(x); if (k < 0 || (x - k) * spb > 0.06 || ship.__rhBeat === k) return false; ship.__rhBeat = k; return Math.random() < R.aiFireChance; }; }
      c.applyLobby(lobby); c.player.respawn(); c.match.start(9);
      const ships = c.ships, d = (a, b) => a.position.distanceTo(b.position);
      let intra = 0, inter = 1e9, blocked = 0, minAlt = 1e9;
      for (const a of ships) {
        if (c.solids.blocked(a.position, 30)) blocked++;
        if (c.planet) minAlt = Math.min(minAlt, c.planet.altitude(a.position));
        for (const o of ships) if (o !== a) { if (o.team === a.team) intra = Math.max(intra, d(a, o)); else inter = Math.min(inter, d(a, o)); }
      }
      const res = { ships: ships.length, teamSpread: Math.round(intra), nearestOtherTeam: Math.round(inter), blocked, minAlt: Math.round(minAlt) };
      // the fight: you spectate (respawns of the AI are logged)
      c.player.dead = true; c.player.spectator = true;
      const spawnD = [];
      const orig = c.spawns.respawnFor;
      const nearestFoe = (ship, pos) => { let m = 1e9; for (const s of c.ships) if (s !== ship && !s.dead && s.team !== ship.team) m = Math.min(m, s.position.distanceTo(pos)); return m; };
      c.spawns.respawnFor = (ship, pos, quat) => { const r = orig(ship, pos, quat); spawnD.push(nearestFoe(ship, pos)); return r; };
      const dummy = { team: c.player.team, position: c.ship.position.clone() }, dp = c.ship.position.clone(), dq = c.ship.quaternion.clone();
      const playerD = []; let kills = 0;
      c.entities.on('enemyDestroyed', () => kills++);
      const dt = 1 / 60;
      for (let i = 0; i < secs / dt; i++) {
        c.elapsed += dt; c.match.update(dt); c.entities.update(dt, c);
        if (i % 480 === 240) { orig(dummy, dp, dq); playerD.push(nearestFoe(dummy, dp)); }
      }
      c.spawns.respawnFor = orig;
      const st = (a) => a.length ? { n: a.length, min: Math.round(Math.min(...a)), median: Math.round(a.slice().sort((x, y) => x - y)[a.length >> 1]) } : null;
      res.kills = kills; res.aiRespawns = st(spawnD.filter((x) => x < 1e9)); res.playerRespawns = st(playerD.filter((x) => x < 1e9));
      c.match.active = false; c.game.state = 'menu'; c.entities.emit('menuOpen', {});
      return res;
    }, { lobby, secs: SECS });
    console.log(id.padEnd(8), name.padEnd(10), JSON.stringify(r));
  }
}
console.log(errs.slice(0, 10).join('\n') || 'no errors');
await b.close();
