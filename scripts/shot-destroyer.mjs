// Screenshots of the destroyers in the game: AI Lance and Bastion parked in front of you, then your own Bastion's
// bridge and a flank turret seat. Needs vite on :5199 and PW_PATH. OUT=dir.
const PW = process.env.PW_PATH || 'playwright';
const PWM = await import(PW); const { chromium } = PWM.default || PWM;
const OUT = process.env.OUT || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 760 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
const slot = (ship, team, on = true) => ({ on, ship, team, pilot: 'ace' });
const lobby = (me) => ({ ffa: false, slots: [slot(me, 1), slot('lance', 2), slot('bastion', 2), slot('talon', 1), ...Array(6).fill(slot('talon', 2, false))] });
async function launch(me) {
  if (p.url() === 'about:blank') { await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(1500); }
  await p.evaluate((l) => { localStorage.setItem('vrstar.lobby', JSON.stringify(l)); localStorage.setItem('vrstar.rhythmOn', '1'); }, lobby(me));
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(3500);
  await p.keyboard.press('Space'); await p.waitForTimeout(3000);
}
// park one AI destroyer side-on in front of you (its turrets keep working: they track you), screenshot it
const park = (cls, dist) => p.evaluate(([cls, dist]) => {
  const c = window.__vrstar, V = c.ship.position.constructor, Q = c.ship.quaternion.constructor;
  const fwd = new V(0, 0, -1).applyQuaternion(c.ship.quaternion);
  for (const f of c.fighters.all) {
    if (!f.active) continue;
    if (f.cls !== cls) { f.position.set(0, 1e5, 0); continue; }
    f.position.copy(c.ship.position).addScaledVector(fwd, dist).add(new V(0, -22, 0).applyQuaternion(c.ship.quaternion));
    f.quaternion.copy(c.ship.quaternion).multiply(new Q().setFromAxisAngle(new V(0, 1, 0), 1.25));
    f.velocity.set(0, 0, 0);
  }
}, [cls, dist]);
await launch('talon');
await p.evaluate(() => { window.__vrstar.player.hit = () => {}; });   // (so the parked ships' turrets do not kill the camera)
for (const cls of ['lance', 'bastion']) {
  for (let i = 0; i < 40; i++) { await park(cls, cls === 'lance' ? 175 : 150); await p.waitForTimeout(40); }
  await p.screenshot({ path: `${OUT}/${cls}-ingame.png` });
}
await launch('bastion');
await p.screenshot({ path: OUT + '/bastion-bridge.png' });
await p.keyboard.press('Digit3'); await p.waitForTimeout(1500);
await p.screenshot({ path: OUT + '/bastion-flank-turret.png' });
console.log(await p.evaluate(() => window.__vrstar.seats.label && window.__vrstar.seats.label()));
await p.keyboard.press('Digit1'); await p.waitForTimeout(800);
await launch('corvette');
await p.keyboard.press('Digit3'); await p.waitForTimeout(1500);
await p.screenshot({ path: OUT + '/corvette-ventral.png' });
console.log(errs.slice(0, 8).join('\n') || 'no errors');
await b.close();
