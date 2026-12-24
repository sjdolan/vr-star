// Turret over-the-top check: hold "stick back" in the dorsal turret and watch elevation pass 90 degrees. Needs vite dev on :5199 and PW_PATH.
const { chromium } = await import(process.env.PW_PATH);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 600 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript(() => { localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'corvette', team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(6).fill({ on: false, ship: 'talon', team: 2 })] })); localStorage.setItem('vrstar.rhythmOn', '0'); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4000);
await p.keyboard.press('Space'); await p.waitForTimeout(3500);
await p.keyboard.press('Digit2'); await p.waitForTimeout(2000);
const st = () => p.evaluate(() => { const t = window.__vrstar.seats.gunner; return t ? { id: t.id, az: Math.round(t.az * 57.3), el: Math.round(t.el * 57.3) } : null; });
console.log('start ', JSON.stringify(await st()));
await p.keyboard.down('ArrowDown'); await p.waitForTimeout(1500); console.log('1.5 s ', JSON.stringify(await st()));
await p.waitForTimeout(1200); console.log('2.7 s ', JSON.stringify(await st()));
await p.screenshot({ path: '/mnt/project-files/vr-star/m52/over-the-top.png' });
await p.waitForTimeout(1500); console.log('4.2 s ', JSON.stringify(await st()));
await p.keyboard.up('ArrowDown');
await p.keyboard.down('ArrowUp'); await p.waitForTimeout(4500); await p.keyboard.up('ArrowUp'); console.log('back  ', JSON.stringify(await st()));
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close();
