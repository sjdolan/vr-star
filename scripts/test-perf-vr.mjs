// Perf readout in (emulated) VR: world panel shows in the lobby and in flight. Needs vite dev on :5199 and /tmp/iw/iwer.js (see test-quest-emu.mjs).
import pw from '/opt/node-tools/node_modules/playwright/index.js'; const { chromium } = pw;
import fs from 'fs';
const out = process.argv[2] || '/tmp/iw';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.addInitScript(() => { localStorage.clear(); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
await p.click('#VRButton', { force: true }); await p.waitForTimeout(2500);
await p.evaluate(() => { const d = window.__iwer; d.controllers.right.quaternion.set(0, 0, 0, 1); window.__vrstar.perf.toggle(); });
await p.waitForTimeout(2500);
await p.screenshot({ path: out + '/perf-vr-lobby.png' });
const info = () => p.evaluate(() => { const c = window.__vrstar; const s = c.renderer.xr.getSession(); return { on: c.perf.on, state: c.game.state, rate: s && s.frameRate, rates: s && s.supportedFrameRates && Array.from(s.supportedFrameRates) }; });
console.log('lobby', JSON.stringify(await info()));
await p.evaluate(() => { const q = window.__iwer.controllers.right.quaternion; q.set(Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)); }); await p.waitForTimeout(300);
const btn = (h, id, v) => p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonValue(id, v), [h, id, v]);
const axes = (h, x, y) => p.evaluate(([h, x, y]) => window.__iwer.controllers[h].updateAxes('thumbstick', x, y), [h, x, y]);
await p.evaluate(() => { window.__vrstar.game.state = 'playing'; });   // (cheat: just to see the panel with stats counting)
await p.waitForTimeout(12000);
console.log('flying', JSON.stringify(await info()));
await p.screenshot({ path: out + '/perf-vr-game.png' });
console.log(errs.slice(0, 6).join('\n') || 'no errors');
await b.close();
