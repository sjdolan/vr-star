// AI on every map: a 2v2 of smart AI pilots (you spectate) in Rhythm mode, headless, no rendering.
// Counts kills, crash deaths, burn time in the danger zone (planet / ice giant / neutron disk) and what the pilots did.
// Needs vite dev on :5199 and PW_PATH.   node scripts/test-maps-ai.mjs [seconds] [maps...]
const { chromium } = await import(process.env.PW_PATH);
const SECS = +process.argv[2] || 120;
const maps = process.argv.slice(3).length ? process.argv.slice(3) : ['orbit', 'ice', 'neutron'];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.goto('http://127.0.0.1:5199/?lobby&once');
for (const id of maps) {
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload(); await p.waitForTimeout(3500);
  const r = await p.evaluate((secs) => {
    const c = window.__vrstar;
    c.renderer.setAnimationLoop(null);
    c.game.state = 'playing'; c.rhythm.begin(true);
    const F = c.fighters.all.slice(0, 4);
    for (const f of c.fighters.all) f.configure(null);
    F.forEach((f, i) => f.configure({ team: i < 2 ? 'A' : 'B', name: 'P' + i }));
    for (const f of F) for (const k of Object.keys(f.stats)) f.stats[k] = 0;
    c.ships = [c.player, ...F];
    const res = { map: c.map, station: !!c.station, kills: 0, crashDeaths: 0, lowAltSec: 0, minAlt: 1e9 };
    c.entities.on('enemyDestroyed', (e) => { if (e.killer && e.killer !== e.enemy) res.kills++; else res.crashDeaths++; });
    c.match.start(99); c.player.dead = true; c.player.spectator = true;
    const dt = 1 / 60;
    for (let i = 0; i < secs / dt; i++) {
      c.elapsed += dt; c.match.update(dt); c.entities.update(dt, c);
      if (c.planet) for (const f of F) if (!f.dead) { const a = c.planet.altitude(f.position); res.minAlt = Math.min(res.minAlt, Math.round(a)); if (a < c.planet.entryAlt) res.lowAltSec += dt; }
    }
    res.lowAltSec = Math.round(res.lowAltSec);
    const st = {}; for (const f of F) for (const [k, v] of Object.entries(f.stats)) st[k] = (st[k] || 0) + v;
    res.stats = st;
    return res;
  }, SECS);
  console.log(JSON.stringify(r));
}
console.log(errs.slice(0, 10).join('\n') || 'no errors');
await b.close();
