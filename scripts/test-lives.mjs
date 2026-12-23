// Per-ship lives: Fleet 5v5 preset, LIVES 3 -> destroyers 1, corvettes 2, fighters 3; L on a card sets it by hand.
// Needs vite on :5199 and PW_PATH. OUT=dir saves a lobby screenshot.
const PWM = await import(process.env.PW_PATH); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => { localStorage.clear(); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(3500);
await p.keyboard.press('Digit5'); await p.waitForTimeout(200);
await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');   // pilot 4 (Talon)
await p.keyboard.press('KeyL'); await p.keyboard.press('KeyL'); await p.waitForTimeout(300);   // 3 -> 5
if (process.env.OUT) await p.screenshot({ path: process.env.OUT + '/lobby-lives.png' });
await p.keyboard.press('Space'); await p.waitForTimeout(2000);
const r = await p.evaluate(() => window.__vrstar.ships.map((s) => [s.name || 'PLAYER', s.cls, s.lives]));
console.log(JSON.stringify(r));
const want = { lance: 1, bastion: 1, corvette: 2, talon: 3, kestrel: 3 };
const bad = r.filter(([n, c, l], i) => i !== 3 && l !== want[c || 'talon']);
console.log(r[3][2] === 5 && !bad.length ? 'PASS' : 'FAIL ' + JSON.stringify(bad), errs.join('\n') || 'no errors');
await b.close();
