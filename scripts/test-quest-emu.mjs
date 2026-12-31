// Emulated Quest 3 check (IWER): lobby buttons, launch, flight, pause, pointer click. Needs vite dev on :5199, plus an IWER bundle at /tmp/iw/iwer.js:
//   cd /tmp/iw && npm i iwer esbuild && echo "import { XRDevice, metaQuest3 } from 'iwer'; const d = new XRDevice(metaQuest3); d.installRuntime({ forceInstall: true }); window.__iwer = d;" > entry.js && npx esbuild entry.js --bundle --format=iife --outfile=iwer.js
import pw from '/opt/node-tools/node_modules/playwright/index.js'; const { chromium } = pw;
import fs from 'fs';
const out = process.argv[2] || '/tmp/iw';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.addInitScript(() => { localStorage.clear(); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
console.log('button:', await p.evaluate(() => document.getElementById('VRButton') && document.getElementById('VRButton').textContent)); await p.evaluate(() => { const q = window.__iwer.controllers.right.quaternion; q.set(Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)); }); await p.click('#VRButton', { force: true });
await p.waitForTimeout(2500);
const R = (h) => `window.__iwer.controllers.${h}`;
const btn = (h, id, v) => p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonValue(id, v), [h, id, v]);
const axes = (h, x, y) => p.evaluate(([h, x, y]) => window.__iwer.controllers[h].updateAxes('thumbstick', x, y), [h, x, y]);
const tap = async (h, id) => { await btn(h, id, 1); await p.waitForTimeout(250); await btn(h, id, 0); await p.waitForTimeout(250); };
const holdClick = async () => { await btn('right', 'thumbstick', 1); await p.waitForFunction(() => window.__vrstar.paused, null, { timeout: 15000 }); await btn('right', 'thumbstick', 0); };   // pause: hold the right stick click
const st = () => p.evaluate(() => { const c = window.__vrstar; return { vr: c.renderer.xr.isPresenting, state: c.game.state, rhythm: c.game.rhythm, paused: !!c.paused, throttle: +c.controls.throttle.toFixed(2), pitch: c.controls.pitch, yaw: c.controls.yaw, roll: +(c.controls.roll||0).toFixed(2), thrustX: c.controls.thrustX, thrustY: c.controls.thrustY, throttleShip: 0, fire: c.controls.fire, drift: c.flight.state.drift, t: +c.elapsed.toFixed(1), ink: c.ink && c.ink.on, lobbyShip: c.lobby().slots[0].ship, team1: c.lobby().slots[1].team }; });
await p.screenshot({ path: out + '/quest-help.png', clip: { x: 315, y: 440, width: 375, height: 55 } });
console.log('entered', JSON.stringify(await st()));
// point the right controller at the panel (straight ahead), then trigger on things
await p.evaluate(() => { const d = window.__iwer; d.controllers.right.position.set(0.2, 1.4, -0.3); d.controllers.right.quaternion.set(Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)); d.controllers.left.position.set(-0.2, 1.4, -0.3); });
await p.waitForTimeout(500);
await p.screenshot({ path: out + '/quest-lobby-pointer.png' });
await p.waitForTimeout(10);
await p.evaluate(() => { const q = window.__iwer.controllers.right.quaternion; const a = Math.PI / 2; q.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2)); });
await p.waitForTimeout(300);
// lobby buttons: Y ship, B team (cursor on card 0 = you; move right to card 1 for team)
await tap('left', 'y-button'); console.log('after Y (ship)', JSON.stringify(await st()));
// aim away from panel: point up
await axes('left', 1, 0); await p.waitForTimeout(250); await axes('left', 0, 0); await p.waitForTimeout(250);
await tap('right', 'b-button'); console.log('after right + B (team card1)', JSON.stringify(await st()));
await tap('left', 'y-button'); // back to... cycle ships on card 1
// launch: move cursor to LAUNCH with stick then A (card 1 -> card 0 -> CAMPAIGN -> LAUNCH)
for (let i = 0; i < 3; i++) { await axes('left', -1, 0); await p.waitForTimeout(120); await axes('left', 0, 0); await p.waitForTimeout(120); }
await tap('right', 'a-button');
await p.waitForTimeout(1500);
console.log('after LAUNCH + A', JSON.stringify(await st()));
// flight
await axes('left', 0, -1); await p.waitForTimeout(1500); await axes('left', 0.9, 0); await btn('left', 'y-button', 1); await btn('left', 'squeeze', 1);
await axes('right', 0.8, -0.8); await btn('right', 'trigger', 1); await p.waitForTimeout(300);
console.log('flying', JSON.stringify(await st()));
await axes('left', 0, 0); await axes('right', 0, 0); await btn('left', 'squeeze', 0); await btn('left', 'y-button', 0); await btn('right', 'trigger', 0);
await tap('right', 'b-button'); console.log('B drift', JSON.stringify(await st()));
await tap('right', 'b-button');
await holdClick(); await p.waitForTimeout(300);
const a = await st(); await p.waitForTimeout(800); const a2 = await st();
console.log('R click pause', JSON.stringify(a), a.t === a2.t ? 'time frozen' : 'TIME MOVED');
// point at LOOK item and trigger (pause panel ahead; level pointer)
await p.evaluate(() => { const q = window.__iwer.controllers.right.quaternion; q.set(0, 0, 0, 1); });
await p.waitForTimeout(400);
await p.screenshot({ path: out + '/quest-pause-pointer.png' });
await tap('right', 'trigger'); console.log('trigger at centre item (LOOK -> ink off?)', JSON.stringify(await st()));
await tap('right', 'thumbstick'); await p.waitForTimeout(300); console.log('R click again', JSON.stringify(await st()));
// visibility blur -> pause
await p.evaluate(() => { const s = window.__vrstar.renderer.xr.getSession(); s.dispatchEvent(Object.assign(new Event('visibilitychange'), {})); });
await p.waitForTimeout(300);
console.log('visibilitychange (state still visible) ->', JSON.stringify(await st()));
console.log(errs.slice(0, 8).join('\n') || 'no errors');
await b.close();
