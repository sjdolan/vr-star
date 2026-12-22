// Run screens on an Xbox pad (fake gamepad): d-pad to the CAMPAIGN RUN button, A opens the map, d-pad chooses, A flies, Start in the mission pauses.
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
await p.goto('http://127.0.0.1:5199/?lobby'); await p.waitForTimeout(4500);
const st = () => p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, inMission: c.run.inMission, paused: !!c.paused }; });
for (let i = 0; i < 11; i++) await p.evaluate(() => window.__press(15));   // d-pad right: cards 1..9, LAUNCH, RUN
await p.evaluate(() => window.__press(0)); await p.waitForTimeout(600);
let s = await st(); ok(s.state === 'run', 'A on CAMPAIGN RUN opens the map');
await p.waitForTimeout(800);
await p.evaluate(() => window.__press(13)); await p.waitForTimeout(300);   // d-pad down: next node
await p.evaluate(() => window.__press(0)); await p.waitForTimeout(2500);
s = await st(); ok(s.state === 'playing' && s.inMission, 'A flies the chosen mission');
await p.evaluate(() => window.__press(9)); await p.waitForTimeout(500);   // Start
s = await st(); ok(s.paused, 'Start pauses');
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close(); process.exit(fails || errs.length ? 1 : 0);
