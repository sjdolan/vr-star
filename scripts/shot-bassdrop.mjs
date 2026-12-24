// Bass Drop (heavy fighter) check: you in a Talon vs a Bass Drop; portraits + lobby. Needs vite dev on :5199 and PW_PATH. Usage: node scripts/shot-bassdrop.mjs outdir
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 650 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript(() => { localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'talon', team: 1 }, { on: true, ship: 'bassdrop', team: 2 }, ...Array(6).fill({ on: false, ship: 'talon', team: 2 })] })); localStorage.setItem('vrstar.rhythmOn', '0'); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4000);
await p.screenshot({ path: out + '/lobby-bassdrop.png' });
await p.keyboard.press('Space'); await p.waitForTimeout(3000);
for (const [name, off, yaw] of [['side', [0, 2, 0], 1.5], ['rear34', [-3, 3, 0], 0.5], ['below', [-3, -6, 0], 0.3]]) {
  await p.evaluate(([off, yaw]) => { const c = window.__vrstar; const f = c.fighters.all.find(x => x.active && x.cls === 'bassdrop'); const Vc = c.ship.position.constructor; const fwd = new Vc(0, 0, -1).applyQuaternion(c.ship.quaternion);
    clearInterval(window.__pin); window.__pin = setInterval(() => { f.position.copy(c.ship.position).addScaledVector(fwd, 36).add(new Vc(off[0], off[1], 0)); f.quaternion.copy(c.ship.quaternion).multiply(new c.ship.quaternion.constructor().setFromAxisAngle(new Vc(0, 1, 0), yaw)); f.speed = 0; }, 4); }, [off, yaw]);
  await p.waitForTimeout(300);
  await p.screenshot({ path: out + `/bassdrop-${name}.png` });
}
console.log(await p.evaluate(() => { const c = window.__vrstar; return JSON.stringify(c.fighters.all.filter(f => f.active).map(f => [f.cls, f.radius])); }));
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close();
