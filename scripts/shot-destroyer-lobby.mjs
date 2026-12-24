// Lobby with the Fleet 5v5 preset (10 cards) + a launch as the Lance. Needs vite on :5199 and PW_PATH. OUT=dir for screenshots.
const PW = process.env.PW_PATH || 'playwright';
const { chromium } = (await import(PW)).default || await import(PW);
const OUT = process.env.OUT || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.addInitScript(() => { localStorage.setItem('vrstar.rhythmOn', '1'); localStorage.removeItem('vrstar.lobby'); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4000);
await p.keyboard.press('Digit5'); await p.waitForTimeout(500);
await p.screenshot({ path: OUT + '/lobby-5v5.png' });
// you take the Lance: card 0 ship cycle until lance
for (let i = 0; i < 6; i++) { const s = await p.evaluate(() => window.__vrstar.lobby().slots[0].ship); if (s === (process.env.SHIP || 'lance')) break; await p.keyboard.press('KeyC'); await p.waitForTimeout(80); }
await p.keyboard.press('Space'); await p.waitForTimeout(4000);
await p.screenshot({ path: OUT + '/bridge.png' });
const info = await p.evaluate(() => { const c = window.__vrstar; return { cls: c.shipClass, ships: c.ships.map((s) => [s.name || 'you', s.cls, s.team]), turrets: c.turrets && c.turrets.turrets.map((t) => t.id) }; });
console.log(JSON.stringify(info));
for (const k of ['Digit2', 'Digit3']) { await p.keyboard.press(k); await p.waitForTimeout(1200); await p.screenshot({ path: `${OUT}/seat-${k}.png` }); }
console.log(errs.slice(0, 8).join('\n') || 'no errors');
await b.close();
