// Shader programs built AFTER a sortie starts (each one is a stutter on the Quest). node scripts/perf-compiles.mjs [fleet|duel|rings|garrisonfleet]
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
for (const s of (process.argv[2] || 'fleet,rings').split(',')) {
  const map = s.startsWith('garrison') ? 'garrison' : s.startsWith('ice') ? 'ice' : 'orbit';
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
  await p.reload(); await p.waitForTimeout(3500);
  await p.evaluate(() => { const c = window.__vrstar, R = c.renderer, orig = R.compile; window.__newProg = []; let last = R.info.programs.length;
    const f = () => { const n = R.info.programs.length; if (n > last) { window.__newProg.push({ t: +(c.elapsed).toFixed(2), n: n - last, state: c.game.state, sortie: +(c.game.sortieTime || 0).toFixed(2), names: R.info.programs.slice(last).map((x) => (x.cacheKey || "").split(",").slice(0, 3).join(" ")).join(" | ") }); last = n; } requestAnimationFrame(f); }; f(); });
  if (s === 'rings') await p.evaluate(() => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind: 'timetrial', row: 2 }); });
  else { await p.keyboard.press(s.endsWith('fleet') ? 'Digit5' : 'Digit1'); await p.waitForTimeout(300); await p.keyboard.press('Space'); }
  await p.waitForTimeout(5000);
  // shoot a few ships down (explosions, wrecks) and keep playing
  for (let i = 0; i < 4; i++) { await p.evaluate(() => { const c = window.__vrstar; const f = c.fighters.all.find((x) => x.active && !x.dead && x.team !== c.player.team); if (f) { f.position.copy(c.ship.position).add(new c.ship.position.constructor(0, 0, -200).applyQuaternion(c.ship.quaternion)); f.hit(99999, f.position, { source: c.player }); } }); await p.waitForTimeout(1500); }
  await p.keyboard.down('KeyF'); await p.waitForTimeout(3000); await p.keyboard.up('KeyF');
  console.log(s, JSON.stringify(await p.evaluate(() => window.__newProg), null, 0));
}
await b.close();
