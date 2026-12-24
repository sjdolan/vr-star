// Kestrel (light fighter) check: lobby with you in a Kestrel against a Talon and a Kestrel. Needs vite dev on :5199 and PW_PATH.
const { chromium } = await import(process.env.PW_PATH);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 650 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
const slot = (ship, team) => ({ on: true, ship, team });
await p.addInitScript(() => { localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'kestrel', team: 1 }, { on: true, ship: 'kestrel', team: 2 }, { on: true, ship: 'talon', team: 2 }, ...Array(5).fill({ on: false, ship: 'talon', team: 2 })] })); localStorage.setItem('vrstar.rhythmOn', '0'); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4000);
await p.screenshot({ path: '/mnt/project-files/vr-star/m49/lobby-kestrel.png' });
await p.keyboard.press('Space'); await p.waitForTimeout(3000);
const info = await p.evaluate(() => { const c = window.__vrstar; const d = c.player.defenses; return { cls: c.player.cls, maxShield: d.maxShield, maxHull: d.maxHull, pitch: c.cfg ? 0 : 0, others: c.fighters.all.filter(f => f.active).map(f => [f.cls, f.maxShield, f.maxHull, f.radius]) }; });
console.log(JSON.stringify(info));
// put a foe Kestrel in front of the camera for a portrait
await p.evaluate(() => { const c = window.__vrstar; const f = c.fighters.all.find(x => x.active && x.cls === 'kestrel' && x.team !== c.player.team); const fwd = new c.ship.position.constructor(0, 0, -1).applyQuaternion(c.ship.quaternion); f.position.copy(c.ship.position).addScaledVector(fwd, 22).add(new c.ship.position.constructor(7, 2, 0)); f.root && 0; });
await p.waitForTimeout(150);
await p.screenshot({ path: '/mnt/project-files/vr-star/m49/kestrel.png' });
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close();
