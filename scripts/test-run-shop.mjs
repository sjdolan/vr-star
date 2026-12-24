// Campaign phase 2: upgrades change the numbers in a mission and come off afterwards; trader buys; repair dock; map has a trader + dock.
// Needs vite dev on :5199 and PW_PATH (module exporting chromium).
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('KeyU'); await p.waitForTimeout(1200);
const ev = (f) => p.evaluate(f);
const toMap = () => ev(() => { const c = window.__vrstar; c.run.data.story = []; c.run.data.pending = null; c.runScreen.show('map'); });
await toMap(); await p.waitForTimeout(900);   // (past the story cards and the free starting upgrade)
// the map has a trader and a repair dock
const kinds = await ev(() => window.__vrstar.run.data.sector.rows.flat().map((n) => n.kind));
ok(kinds.includes('trader') && kinds.includes('repair'), 'map has a trader and a repair dock: ' + kinds.join(','));
// items: give some, fly, check numbers
await ev(() => { const r = window.__vrstar.run; r.data.items = { shieldcap: 2, armour: 1, heavycells: 2, nozzles: 1, salvagerig: 1 }; r.data.money = 500; });
await p.waitForTimeout(500);
await p.screenshot({ path: out + '/map-items.png' });
const before = await ev(() => { const c = window.__vrstar; return { sh: c.player.defenses.maxShield, hull: c.player.defenses.maxHull, dm: c.CONFIG.rhythm.damageMult, pitch: c.CONFIG.flight.maxPitchRate }; });
await ev(() => { for (const n of window.__vrstar.run.data.sector.rows[0]) n.kind = 'skirmish'; });   // (row 0 can now be a ring trial or mining)
await p.keyboard.press('Enter'); await p.waitForFunction(() => window.__vrstar.runScreen.mode === 'cover' && window.__vrstar.runScreen.armed, null, { timeout: 20000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);   // (the mission's cover first)
const during = await ev(() => { const c = window.__vrstar; return { sh: c.player.defenses.maxShield, hull: c.player.defenses.maxHull, dm: c.CONFIG.rhythm.damageMult, pitch: c.CONFIG.flight.maxPitchRate, shield: c.player.defenses.shield }; });
ok(Math.abs(during.sh - before.sh * 1.6) < 0.01, `shield capacitor Mk II +60% (${before.sh} -> ${during.sh})`);
ok(Math.abs(during.hull - before.hull * 1.25) < 0.01, `armour Mk I +25% (${before.hull} -> ${during.hull})`);
ok(during.dm > before.dm * 1.39, `heavy cells Mk II (${before.dm} -> ${during.dm})`);
ok(Math.abs(during.pitch - 85 * 1.12) < 0.01, 'nozzles +12% on the Rhythm-mode turn rate (' + during.pitch + ')');
ok(Math.abs(during.shield - during.sh) < 0.01, 'shields start full');
await ev(() => { const c = window.__vrstar; c.entities.emit('hit', { target: null, point: c.ship.position, heavy: true, perfect: false }); });
ok((await ev(() => window.__vrstar.run.mission.money)) === 3.5, 'salvage rig: on-beat hit pays 2.8 x 1.25 = 3.5');
await ev(() => window.__vrstar.openMenu(null)); await p.waitForTimeout(800);   // quit to the menu (what the pause menu does)
const after = await ev(() => { const c = window.__vrstar; return { st: c.game.state, sh: c.player.defenses.maxShield, dm: c.CONFIG.rhythm.damageMult, pitch: c.CONFIG.flight.maxPitchRate, mode: c.runScreen.mode }; });
ok(after.st === 'run' && after.mode === 'result', 'quit returns to the run screens (' + JSON.stringify(after) + ')');
ok(Math.abs(after.dm - before.dm) < 1e-9 && Math.abs(after.pitch - before.pitch) < 1e-9 && Math.abs(after.sh - before.sh) < 1e-9, 'numbers restored after the mission');
// trader
await ev(() => { const c = window.__vrstar; c.run.data.items = {}; c.run.data.money = 500; c.run.data.hullFrac = 0.4; const n = c.run.data.sector.rows.flat().find((x) => x.kind === 'trader'); c.run.visit(n); c.runScreen.show('shop'); });
await p.waitForTimeout(900); await p.screenshot({ path: out + '/shop.png' });
const m0 = await ev(() => window.__vrstar.run.data.money);
await p.keyboard.press('Enter'); await p.waitForTimeout(500);   // buys the first card
const s1 = await ev(() => { const r = window.__vrstar.run.data; return { money: r.money, n: Object.keys(r.items).length }; });
ok(s1.n === 1 && s1.money < m0, 'bought an upgrade (' + JSON.stringify(s1) + ')');
await p.keyboard.press('Enter'); await p.waitForTimeout(400);   // same card again: sold, nothing happens
ok((await ev(() => window.__vrstar.run.data.money)) === s1.money, 'cannot buy a sold card twice');
await ev(() => { window.__vrstar.run.data.money = 10; });
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
ok((await ev(() => Object.keys(window.__vrstar.run.data.items).length)) === 1, 'too poor to buy');
await p.keyboard.press('Escape'); await p.waitForTimeout(700);
ok((await ev(() => window.__vrstar.runScreen.mode)) === 'map' && (await ev(() => window.__vrstar.run.data.pending)) === null, 'leaving the trader returns to the map');
// dock: repair
await ev(() => { const c = window.__vrstar; c.run.data.items = { lens: 1, armour: 2 }; const n = c.run.data.sector.rows.flat().find((x) => x.kind === 'repair'); c.run.visit(n); c.runScreen.show('dock'); });
await p.waitForTimeout(900); await p.screenshot({ path: out + '/dock.png' });
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(600);   // second card: overhaul the first upgradable item
const d2 = await ev(() => ({ items: window.__vrstar.run.data.items, mode: window.__vrstar.runScreen.mode }));
ok(d2.mode === 'map' && Object.values(d2.items).includes(2) && d2.items.lens === 2, 'dock overhauls a Mk I upgrade ' + JSON.stringify(d2.items));
// reload with a pending reward comes back to it
await ev(() => { const c = window.__vrstar; c.run.data.pending = { type: 'reward', offers: ['rcs', 'afterburner', 'lens'], from: 'TEST' }; c.run.data.items = {}; });
await ev(() => { window.__vrstar.run.visit; });
await ev(() => { const c = window.__vrstar; localStorage.setItem('vrstar.run', JSON.stringify(c.run.data)); });
await p.reload(); await p.waitForTimeout(3500); await p.keyboard.press('KeyU'); await p.waitForTimeout(1000);
ok((await ev(() => window.__vrstar.runScreen.mode)) === 'reward', 'a saved reward screen resumes after reload');
await p.screenshot({ path: out + '/reward.png' });
console.log(errs.slice(0, 8).join('\n') || 'no errors');
await b.close(); process.exit(fails || errs.length ? 1 : 0);
