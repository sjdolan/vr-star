// Corvette turret check: `node scripts/shot-turret.mjs outdir [seconds]`. Needs vite dev on :5199 and PW_PATH.
const PW = process.env.PW_PATH || 'playwright';
const { chromium } = await import(PW);
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (/failed|Error/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await p.addInitScript(() => { localStorage.setItem('vrstar.ship', 'corvette'); localStorage.setItem('vrstar.mode', 'duel'); localStorage.setItem('vrstar.rhythmOn', '0'); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
await p.keyboard.press('Space'); await p.waitForTimeout(3000);
const st = () => p.evaluate(() => { const c = window.__vrstar; return { seat: c.seats.current, auto: c.seats.autopilot, pos: c.ship.position.toArray().map(Math.round), speed: Math.round(c.flight.state.speed), t: c.turrets.turrets.map((t) => [t.id, t.crew, Math.round(t.az * 57.3), Math.round(t.el * 57.3), t.target ? 'tgt' : '-']), foe: c.fighters.foes[0].dead ? 'dead' : Math.round(c.fighters.foes[0].position.distanceTo(c.ship.position)), hp: [c.player.defenses.shield.toFixed(1), c.player.defenses.hull.toFixed(1)], fade: c.match.fade.alpha.toFixed(2) }; });
console.log('pilot', JSON.stringify(await st()));
await p.keyboard.press('Digit2'); await p.waitForTimeout(1500);
console.log('dorsal', JSON.stringify(await st()));
await p.screenshot({ path: `${out}/turret-dorsal.png` });
for (let i = 0; i < +(process.argv[3] || 6); i++) { await p.waitForTimeout(2000); console.log(' ...', JSON.stringify(await st())); }
await p.screenshot({ path: `${out}/turret-dorsal2.png` });
await p.keyboard.press('Digit3'); await p.waitForTimeout(1500);
console.log('ventral', JSON.stringify(await st()));
await p.screenshot({ path: `${out}/turret-ventral.png` });
await p.keyboard.press('Digit1'); await p.waitForTimeout(1500);
console.log('pilot again', JSON.stringify(await st()));
console.log(errs.join('\n') || 'no errors');
await b.close();
