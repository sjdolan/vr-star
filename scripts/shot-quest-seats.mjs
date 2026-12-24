// Emulated Quest 3 (IWER, see test-quest-emu.mjs) screenshots from turret seats: node scripts/shot-quest-seats.mjs corvette dorsal,ventral
import pw from '/opt/node-tools/node_modules/playwright/index.js'; const { chromium } = pw;
import fs from 'fs';
const [ship, seatsArg] = [process.argv[2], process.argv[3]];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 900, height: 600 } });
const errs = []; p.on('pageerror', e => errs.push(String(e)));
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.addInitScript((ship) => { localStorage.clear(); localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship, team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(8).fill(0).map(() => ({ on: false, ship: 'talon', team: 2 }))] })); }, ship);
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
await p.evaluate(() => { const q = window.__iwer.controllers.right.quaternion; q.set(Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)); });
await p.click('#VRButton', { force: true }); await p.waitForTimeout(2500);
// launch: cursor to LAUNCH
for (let i = 0; i < 1; i++) { await p.evaluate(() => window.__iwer.controllers.left.updateAxes('thumbstick', -1, 0)); await p.waitForTimeout(100); await p.evaluate(() => window.__iwer.controllers.left.updateAxes('thumbstick', 0, 0)); await p.waitForTimeout(100); if (await p.evaluate(() => 0)) break; }
await p.evaluate(() => window.__iwer.controllers.right.updateButtonValue('a-button', 1)); await p.waitForTimeout(200); await p.evaluate(() => window.__iwer.controllers.right.updateButtonValue('a-button', 0));
await p.waitForTimeout(2000);
console.log('state', await p.evaluate(() => window.__vrstar.game.state + ' ' + window.__vrstar.shipClass));
for (const s of seatsArg.split(',')) {
  await p.evaluate((s) => window.__vrstar.seats.go(s), s); await p.waitForTimeout(1500);
  const info = await p.evaluate(() => { const c = window.__vrstar; const v = c.camera.getWorldPosition(new c.camera.position.constructor()); const sh = c.ship.worldToLocal(v.clone()); return { seat: c.seats.current, headShip: sh.toArray().map(x => +x.toFixed(2)), eye: c.seats.eye.toArray().map(x => +x.toFixed(2)), rig: c.rig.position.toArray().map(x => +x.toFixed(2)) }; });
  console.log(JSON.stringify(info));
  for (const [name, yaw, pitch] of [['fwd', 0, 0], ['down', 0, -60], ['back', 180, 0]]) {
    await p.evaluate(([y, pt]) => { const d = window.__iwer; const e = { x: pt * Math.PI / 180, y: y * Math.PI / 180 }; const cy = Math.cos(e.y / 2), sy = Math.sin(e.y / 2), cx = Math.cos(e.x / 2), sx = Math.sin(e.x / 2); d.quaternion.set(sx * cy, sy * cx, -sx * sy * 0, cx * cy); }, [yaw, pitch]);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `/tmp/iw/seat-${ship}-${s}-${name}.png` });
  }
  await p.evaluate(() => window.__iwer.quaternion.set(0, 0, 0, 1));
}
console.log(errs.slice(0, 4).join('\n') || 'no errors');
await b.close();
