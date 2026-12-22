// Lobby on an Xbox pad (fake gamepad): d-pad right moves the cursor to LAUNCH, A on a card changes ship, A on LAUNCH launches. Needs vite dev on :5199 and PW_PATH.
const { chromium } = await import(process.env.PW_PATH);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 650 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript(() => {
  localStorage.removeItem('vrstar.lobby');
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
  window.__pad = pad; navigator.getGamepads = () => [pad];
  window.__press = async (i, ms = 120) => { pad.buttons[i].value = 1; await new Promise(r => setTimeout(r, ms)); pad.buttons[i].value = 0; await new Promise(r => setTimeout(r, 120)); };
});
await p.goto('http://127.0.0.1:5199/?lobby'); await p.waitForTimeout(4500);
const st = () => p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, ship0: c.lobby().slots[0].ship }; });
console.log('start       ', JSON.stringify(await st()));
await p.evaluate(() => window.__press(0)); console.log('A on card 0 ', JSON.stringify(await st()), '(ship should change)');
for (let i = 0; i < 8; i++) await p.evaluate(() => window.__press(15));   // d-pad right x8: cards 1..7 then LAUNCH
await p.screenshot({ path: '/mnt/project-files/vr-star/m53/lobby-launch-focus.png' });
console.log('on LAUNCH   ', JSON.stringify(await st()), '(still menu)');
await p.evaluate(() => window.__press(0)); await p.waitForTimeout(800);
console.log('A on LAUNCH ', JSON.stringify(await st()));
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close();
