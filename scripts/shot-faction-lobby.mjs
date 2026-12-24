// Lobby with the FACTION WAR preset, a K faction switch on your card, then launch in a Choir Chorister (tinted cockpit).
// Needs vite dev on :5199 and PW_PATH.   node scripts/shot-faction-lobby.mjs outdir
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(4000);
await p.keyboard.press('Digit8'); await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/lobby-faction-war.png` });
const before = await p.evaluate(() => window.__vrstar.lobby().slots.slice(0, 3).map((s) => s.ship + '/' + (s.faction || '')));
await p.keyboard.press('KeyK'); await p.keyboard.press('KeyK'); await p.keyboard.press('KeyK'); await p.waitForTimeout(400);   // you: Collective Talon -> Syndicate -> Authority -> Choir (medium fighter each time)
const after = await p.evaluate(() => window.__vrstar.lobby().slots[0].ship);
await p.screenshot({ path: `${out}/lobby-you-chorister.png` });
await p.keyboard.press('Space'); await p.waitForTimeout(5000);
const info = await p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, cls: c.player.cls, faction: c.shipFaction, ships: c.ships.map((s) => `${s.team}:${s.cls}${s.faction ? '/' + s.faction : ''}:${s.name || ''}`) }; });
await p.screenshot({ path: `${out}/cockpit-chorister.png` });
console.log(JSON.stringify({ before, after, info }, null, 1));
console.log(errs.slice(0, 8).join('\n') || 'no errors'); await b.close();
