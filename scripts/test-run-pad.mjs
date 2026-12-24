// Run screens on an Xbox pad (fake gamepad): A on the title screen's CAMPAIGN opens the run, d-pad chooses, A flies, Start in the mission pauses.
// Needs vite dev on :5199 and PW_PATH (a module exporting chromium, or playwright itself).
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 650 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript(() => {
  if (!sessionStorage.getItem('wiped')) { localStorage.removeItem('vrstar.run'); sessionStorage.setItem('wiped', '1'); }
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
  window.__pad = pad; navigator.getGamepads = () => [pad];
  window.__press = async (i, ms = 120) => { pad.buttons[i].value = 1; pad.buttons[i].pressed = true; await new Promise((r) => setTimeout(r, ms)); pad.buttons[i].value = 0; pad.buttons[i].pressed = false; await new Promise((r) => setTimeout(r, 160)); };
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?once'); await p.waitForTimeout(4500);
const st = () => p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, inMission: c.run.inMission, paused: !!c.paused }; });
await p.evaluate(() => window.__press(0)); await p.waitForTimeout(600);
let s = await st(); ok(s.state === 'patchbay', 'A on CAMPAIGN opens the Patchbay');
await p.evaluate(() => { Object.defineProperty(navigator, 'userActivation', { value: { isActive: false } }); return window.__press(13); }); await p.waitForTimeout(300);   // (Playwright counts as a click; a real pad does not)
ok(await p.evaluate(() => window.__vrstar.patchbay.sel) === 'people', 'd-pad down: the row of buttons below');
for (let i = 0; i < 2; i++) { await p.evaluate(() => window.__press(15)); await p.waitForTimeout(300); }
ok(await p.evaluate(() => window.__vrstar.patchbay.sel) === 'save', 'd-pad right: along the row');
await p.evaluate(() => window.__press(0)); await p.waitForTimeout(300);
ok(/mouse or keyboard/.test(await p.evaluate(() => (window.__vrstar.patchbay.note || {}).text || '')), 'the pad cannot open the browser\'s files: it says so');
await p.evaluate(() => window.__press(12)); await p.waitForTimeout(300); await p.evaluate(() => window.__press(14)); await p.waitForTimeout(300); await p.evaluate(() => window.__press(0)); await p.waitForTimeout(600);
s = await st(); ok(s.state === 'run', 'A on NEW RUN opens the run');
await p.evaluate(() => { const c = window.__vrstar; c.run.data.story = []; c.run.data.pending = null; for (const n of c.run.data.sector.rows[0]) n.kind = 'skirmish'; c.runScreen.show('map'); }); await p.waitForTimeout(1000);   // (past the story cards and the free upgrade)
await p.evaluate(() => window.__press(13)); await p.waitForTimeout(300);   // d-pad down: next node
await p.evaluate(() => window.__press(0)); await p.waitForFunction(() => window.__vrstar.runScreen.mode === 'cover' && window.__vrstar.runScreen.armed, null, { timeout: 20000 }); await p.evaluate(() => window.__press(0)); await p.waitForTimeout(2500);   // (the mission's cover first)
s = await st(); ok(s.state === 'playing' && s.inMission, 'A flies the chosen mission');
await p.evaluate(() => window.__press(9)); await p.waitForTimeout(500);   // Start
s = await st(); ok(s.paused, 'Start pauses');
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close(); process.exit(fails || errs.length ? 1 : 0);
