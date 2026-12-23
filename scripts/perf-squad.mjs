// What a full campaign squad costs: the same Core boss fight with 10 ships (three allies, the old limit) and with 14 (the squad of six).
// CPU ms per frame in the game's own update, draw calls and triangles; nobody can die, every wave is out. The order alternates, because the
// machine warms up. node scripts/perf-squad.mjs [secs per round]   (needs vite on :5199 and PW_PATH; run it alone)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const secs = +(process.argv[2] || 7), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.runScreen, null, { timeout: 30000 }); await p.waitForTimeout(1500);
for (const ships of [10, 14, 10, 14]) {
  await p.evaluate((ships) => {
    const c = window.__vrstar, R = c.CONFIG.run; R.maxShips = ships; R.fleet.squad = ships === 10 ? 4 : 6;
    for (const M of Object.values(R.missions)) if (M.boss && M.script && M.script.waves) for (const w of M.script.waves) w.at = 0.1;   // all launch at once
    c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.sectorIdx = 3;
    ['talon', 'talon', 'talon', 'corvette', 'lance'].forEach((k) => c.run.addShip(k)); c.runScreen.show('map');
    c.run.startMission({ id: 'b', kind: 'boss', row: 3, next: [] });
  }, ships);
  await p.waitForFunction(() => window.__vrstar.game.state === 'playing', null, { timeout: 30000 }); await p.waitForTimeout(2500);
  const r = await p.evaluate(async (secs) => {
    const c = window.__vrstar;
    const keep = setInterval(() => { for (const s of [c.player.defenses, ...c.fighters.all.filter((f) => f.active).map((f) => f.defenses || f)]) if (s && s.maxHull) { s.hull = s.maxHull; s.shield = s.maxShield; } }, 50);
    let n = 0, ms = 0, calls = 0, tris = 0, cnt = 0; const eu = c.entities.update, rr = c.renderer.render;
    c.entities.update = function (...a) { const t = performance.now(), v = eu.apply(this, a); ms += performance.now() - t; n++; cnt += 1 + c.fighters.all.filter((f) => f.active && !f.held && !f.dead).length; return v; };
    c.renderer.render = function (...a) { const v = rr.apply(this, a); calls += c.renderer.info.render.calls; tris += c.renderer.info.render.triangles; return v; };
    await new Promise((res) => setTimeout(res, secs * 1000)); clearInterval(keep); c.entities.update = eu; c.renderer.render = rr;
    c.match.conclude('win'); return { frames: n, flying: +(cnt / n).toFixed(1), cpuMs: +(ms / n).toFixed(2), calls: Math.round(calls / n), tris: Math.round(tris / n) };
  }, secs);
  console.log(`limit ${ships}:`, JSON.stringify(r));
  await p.waitForFunction(() => !window.__vrstar.run.inMission, null, { timeout: 30000 }); await p.waitForTimeout(500);
}
console.log(errs.length ? 'errors ' + errs.slice(0, 3).join(' | ') : 'no page errors'); await b.close();
