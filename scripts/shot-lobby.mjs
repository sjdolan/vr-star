const { chromium } = await import(process.env.PW_PATH);
const b = await chromium.launch({ args: ['--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on('pageerror', e => errs.push(String(e)));
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:5199/?lobby&once');
await p.waitForTimeout(4000);
await p.screenshot({ path: '/mnt/project-files/vr-star/m48/lobby.png' });
// try keys: preset 3 (ffa?), then launch
await p.keyboard.press('Digit4'); await p.waitForTimeout(500);
await p.screenshot({ path: '/mnt/project-files/vr-star/m48/lobby-fleet.png' });
await p.keyboard.press('Space'); await p.waitForTimeout(6000);
const info = await p.evaluate(() => { const c = window.__vrstar; return c ? { state: c.game.state, cls: c.player.cls, team: c.player.team, ships: c.ships.map(s => [s.team, s.cls, s.out]) } : 'no ctx'; });
console.log(JSON.stringify(info));
await p.screenshot({ path: '/mnt/project-files/vr-star/m48/lobby-launch.png' });
console.log(errs.slice(0, 8).join('\n') || 'no errors');
await b.close();
