// The destroyers' glass bridges from the pilot seat: ahead, left, right, up, down-left. Needs vite on :5199 and PW_PATH. OUT=dir, FACTION=syndicate etc.
const PWM = await import(process.env.PW_PATH); const { chromium } = PWM.default || PWM;
const OUT = process.env.OUT || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1100, height: 680 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
const slot = (ship, team, on = true) => ({ on, ship, team, pilot: 'ace' });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(1500);
for (const cls of (process.env.CLS || 'lance,bastion').split(',')) {
  await p.evaluate(([cls, faction]) => { localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ ...slot0(cls), faction }, { on: true, ship: 'talon', team: 2, pilot: 'ace' }, ...Array(8).fill({ on: false, ship: 'talon', team: 2, pilot: 'ace' })] })); function slot0(c) { return { on: true, ship: c, team: 1, pilot: 'ace' }; } }, [cls, process.env.FACTION || 'collective']);
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(3500);
  await p.keyboard.press('Space'); await p.waitForTimeout(1500);
  // keep the enemy far off (so it cannot end the match) and you unhittable
  await p.evaluate(() => { const c = window.__vrstar; c.player.hit = () => {}; setInterval(() => { for (const f of c.fighters.all) if (f.active) f.position.copy(c.ship.position).add({ x: 0, y: 3000, z: 0 }); }, 50); });
  await p.waitForTimeout(1000);
  for (const [name, yaw, pitch] of (process.env.VIEWS ? JSON.parse(process.env.VIEWS) : [['ahead', 0, 0], ['left', 1.4, 0], ['right', -1.4, 0], ['up', 0, 1.0], ['downleft', 0.9, -0.7]])) {
    await p.evaluate(([yaw, pitch]) => {
      const c = window.__vrstar, r = c.renderer;
      if (!r.__orig) r.__orig = r.render.bind(r);
      // the main camera (the turret windows have their own): turn the head on it just before the draw
      r.render = (s, cam) => { if (s === c.scene && cam.fov === c.CONFIG.render.desktopFov) cam.rotation.set(pitch, yaw, 0, 'YXZ'); r.__orig(s, cam); };
    }, [yaw, pitch]);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/${cls}-bridge-${name}.png` });
  }
}
console.log(errs.slice(0, 5).join('\n') || 'no errors'); await b.close();
