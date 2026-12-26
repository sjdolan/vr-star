// Campaign run smoke test: lobby -> RUN -> map -> fly a mission -> win it -> results -> map again -> lose -> run over.
// Needs the dev server (npx vite --port 5199) and PW_PATH pointing at playwright.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby&once');
await p.evaluate(() => localStorage.removeItem('vrstar.run'));
await p.reload();
await p.waitForTimeout(3500);
const st = () => p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, inMission: c.run.inMission, money: c.run.currentMoney(), last: c.run.last && c.run.last.outcome, ships: c.ships.length, cur: c.run.data && c.run.data.current, hull: c.run.data && c.run.data.hullFrac, mm: c.match.active, rhythm: c.rhythm.enabled }; });
await p.screenshot({ path: out + '/lobby.png' });
await p.keyboard.press('KeyU'); await p.waitForTimeout(900);
let s = await st(); ok(s.state === 'run', 'U opens the run screens');
for (let i = 0; i < 8 && (await p.evaluate(() => window.__vrstar.runScreen.mode)) === 'story'; i++) { await p.keyboard.press('Enter'); await p.waitForTimeout(400); }   // (the story cards come first: phase 5b)
ok((await p.evaluate(() => window.__vrstar.runScreen.mode)) === 'reward', 'a new run opens on the FREE starting upgrade');
await p.waitForTimeout(800); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
ok((await p.evaluate(() => Object.keys(window.__vrstar.run.data.items).length)) === 1, 'start pick fitted one upgrade');
await p.evaluate(() => { for (const n of window.__vrstar.run.data.sector.rows[0]) n.kind = 'skirmish'; });   // (row 0 can now be a ring trial or mining)
await p.screenshot({ path: out + '/map.png' });
await p.waitForTimeout(800);
await p.keyboard.press('Enter'); await p.waitForFunction(() => window.__vrstar.runScreen.mode === 'cover' && window.__vrstar.runScreen.armed, null, { timeout: 20000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);   // (the mission's cover first)
s = await st(); ok(s.state === 'playing' && s.inMission && s.mm, 'Enter flies the mission'); ok(s.rhythm, 'rhythm on'); ok(s.ships >= 2, 'ships: ' + s.ships);
// on-beat hit pays
await p.evaluate(() => { const c = window.__vrstar; const f = c.fighters.all.find((x) => x.active); c.entities.emit('hit', { target: f, point: f.position, damage: 2, heavy: true, perfect: true }); });
s = await st(); ok(s.money === 6, 'perfect hit pays 6 (money ' + s.money + ')');
await p.screenshot({ path: out + '/mission.png' });
// kill every foe (each has 2 lives: keep going until the match is decided)
for (let i = 0; i < 30; i++) {
  await p.evaluate(() => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.dead && f.team !== c.player.team) f.hit(9999, f.position, { source: c.player }); });
  await p.waitForTimeout(400);
}
await p.waitForTimeout(8000);
s = await st(); ok(s.state === 'run' && s.last === 'win', 'win -> results (' + JSON.stringify(s) + ')');
ok(s.money > 100, 'credits banked ' + s.money);
await p.screenshot({ path: out + '/result.png' });
await p.keyboard.press('Enter'); await p.waitForTimeout(900);
const mode = () => p.evaluate(() => window.__vrstar.runScreen.mode);
ok((await mode()) === 'story' && (await p.evaluate(() => window.__vrstar.runScreen.story.id)) === 'offer_syndicate', "first Syndicate-sector win: the Fat Cat's offer");
for (let i = 0; i < 90 && !(await p.evaluate(() => { const y = window.__vrstar.runScreen.story; return y.shown >= y.lines.length; })); i++) { await p.waitForTimeout(500); }   // (all lines shown: slow headless frames made one timed key press unreliable)
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(900);   // REFUSE
ok((await p.evaluate(() => window.__vrstar.run.data.standing.syndicate)) < 0, 'refusing costs Syndicate standing');
ok((await mode()) === 'reward', 'a win offers a reward pick');
await p.screenshot({ path: out + '/reward.png' });
const offered = await p.evaluate(() => window.__vrstar.run.data.pending.offers.length);
ok(offered === 3, 'three upgrades offered');
await p.keyboard.press('Enter'); await p.waitForTimeout(700);
ok((await mode()) === 'map', 'picking returns to the map');
ok(await p.evaluate(() => Object.values(window.__vrstar.run.data.items).reduce((a, l) => a + l, 0) === 2), 'start upgrade + reward owned');
await p.screenshot({ path: out + '/map2.png' });
s = await st(); ok(s.state === 'run' && s.cur, 'back on the map, node cleared');
// reload resumes
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('KeyU'); await p.waitForTimeout(800);
const s2 = await st(); ok(s2.state === 'run' && s2.cur === s.cur && s2.money === s.money, 'resume after reload');
// fly again and lose
await p.waitForTimeout(800);
await p.evaluate(() => { for (const n of window.__vrstar.run.available()) n.kind = 'skirmish'; });   // (the only way on may be a trader or a dock)
await p.keyboard.press('Enter'); await p.waitForFunction(() => window.__vrstar.runScreen.mode === 'cover' && window.__vrstar.runScreen.armed, null, { timeout: 20000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);   // (the mission's cover first)
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.eject.lastChance = 0; c.player.hit(9999, c.ship.position); });
await p.waitForTimeout(14000);
s = await st(); ok(s.state === 'run' && s.last === 'lose', 'death ends the run (' + JSON.stringify(s) + ')');
await p.screenshot({ path: out + '/over.png' });
const saved = await p.evaluate(() => localStorage.getItem('vrstar.run'));
ok(saved === null, 'save cleared');
await p.keyboard.press('Enter'); await p.waitForTimeout(900);
s = await st(); ok(s.state === 'run' && s.last === null && s.cur === null, 'NEW RUN starts a fresh map');
for (let i = 0; i < 8 && (await p.evaluate(() => window.__vrstar.runScreen.mode)) === 'story'; i++) { await p.keyboard.press('Enter'); await p.waitForTimeout(400); }
ok((await p.evaluate(() => window.__vrstar.runScreen.mode)) === 'reward', 'NEW RUN also opens on the FREE starting upgrade');
console.log(errs.slice(0, 8).join('\n') || 'no errors');
await b.close();
process.exit(fails || errs.length ? 1 : 0);
