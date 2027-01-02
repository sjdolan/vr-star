// The hangar the game starts in (src/deck/), with an emulated Quest: the "take a seat" panel and what its press does, the title menu in the hangar, and the
// flight out of it into a skirmish.
//   node scripts/test-flight-deck.mjs [folder for pictures]   Needs vite on :5199 and /tmp/iw/iwer.js (see test-quest-emu.mjs). About a minute.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const out = process.argv[2], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => localStorage.setItem('vrstar.welcome', '1'));   // (not the first time: run/welcome.js)
await p.goto('http://127.0.0.1:5199/'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.titleScreen);
await p.evaluate(() => {
  const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render; window.__quick = (sc, cam) => { sc.updateMatrixWorld(); if (c.renderer.xr.isPresenting) c.renderer.xr.updateCamera(cam); };   // (nothing drawn, everything in its place) c.renderer.render = window.__quick;
  window.__look = (x, y, z, yaw) => { const d = window.__iwer; d.position.set(x, y, z); d.quaternion.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); const k = [Math.sin(yaw), Math.cos(yaw)]; for (const [h, s] of [['left', -1], ['right', 1]]) { const q = d.controllers[h]; q.position.set(x + s * 0.2 * k[1] - 0.35 * k[0], y - 0.35, z - s * 0.2 * k[0] - 0.35 * k[1]); q.quaternion.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); } };
  window.__eye = () => { const c = window.__vrstar, V = c.ship.position.constructor, e = new V(), f = new V(); c.camera.updateWorldMatrix(true, false); c.camera.getWorldPosition(e); c.ship.worldToLocal(e); c.camera.getWorldDirection(f); return { x: e.x, y: e.y, z: e.z, yaw: Math.atan2(-f.x, -f.z) }; };
  window.__st = () => ({ state: c.game.state, docked: c.flightDeck.docked, sitting: c.flightDeck.sitting, fly: c.flightDeck.launching, home: c.ship.parent === c.flightDeck.scene, hyper: c.hyper.on, z: c.ship.position.z });
});
const st = () => p.evaluate(() => window.__st()), eye = () => p.evaluate(() => window.__eye());
const button = async (id, v, h = 'right') => { await p.evaluate(([id, v, h]) => window.__iwer.controllers[h].updateButtonValue(id, v), [id, v, h]); await p.waitForTimeout(200); };
const pic = async (name) => { if (!out) return; await p.evaluate(() => { const r = window.__vrstar.renderer; r.render = window.__draw; }); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/${name}.png`, timeout: 90000 }); await p.evaluate(() => { window.__vrstar.renderer.render = window.__quick; }); await p.waitForTimeout(200); };
let s = await st(); ok(s.docked && s.home && s.state === 'title' && !s.sitting, 'the title menu is in the hangar; a PC is not asked to sit');
await p.evaluate(() => window.__look(0.2, 1.75, 0.1, 0));   // (standing)
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr); await p.waitForTimeout(800);
s = await st(); ok(s.sitting, 'in the headset it asks you to take a seat first');
await pic('seat');
// sit down a metre to the side, turned 70 degrees to the left
await p.evaluate(() => window.__look(1.1, 1.18, -0.6, 70 * Math.PI / 180)); await p.waitForTimeout(300);
let e = await eye(); ok(Math.abs(e.yaw) > 1, `before the press you look past it (${(e.yaw * 57.3).toFixed(0)} degrees)`);
await button('a-button', 1); await p.waitForTimeout(300); e = await eye();
ok(Math.hypot(e.x, e.y, e.z) < 0.03 && Math.abs(e.yaw) < 0.02, `the press puts your eyes in the seat, looking ahead (${Math.hypot(e.x, e.y, e.z).toFixed(3)} m, ${(e.yaw * 57.3).toFixed(1)} degrees off)`);
await p.waitForTimeout(900); ok((await st()).sitting, 'it waits until you let go'); await button('a-button', 0); await p.waitForTimeout(200);
s = await st(); ok(!s.sitting && s.state === 'title', 'then the title menu is up, and nothing on it was pressed');
await pic('title');
await p.evaluate(() => window.__vrstar.vrDetail.next()); await p.waitForTimeout(900); e = await eye();
ok(Math.hypot(e.x, e.y, e.z) < 0.05 && Math.abs(e.yaw) < 0.03, 'your seat survives a change of VR detail');
// out into a skirmish
await p.evaluate(() => { const c = window.__vrstar; c.openLobby(); }); await p.waitForTimeout(300); s = await st(); ok(s.docked && s.state === 'menu', 'the lobby is in the hangar too');
await p.evaluate(() => { window.__log = []; const c = window.__vrstar; window.__t = setInterval(() => { const f = c.flightDeck.launching; if (f !== window.__log[window.__log.length - 1]) window.__log.push(f); window.__far = Math.min(window.__far || 0, c.ship.parent === c.flightDeck.scene ? c.ship.position.z : 0); }, 5); c.loadMission(null); });
await p.waitForFunction(() => window.__vrstar.flightDeck.launching === 'run', null, { timeout: 30000 }); e = await eye(); ok(Math.hypot(e.x, e.y, e.z) < 0.05, 'you sit in the cockpit for the way out'); await p.waitForTimeout(1200); await pic('run');
await p.waitForFunction(() => window.__vrstar.hyper.on, null, { timeout: 60000 }); s = await st();
ok(!s.home && !s.docked, 'a flash, and you are in hyperspace'); await pic('hyper');
await p.waitForFunction(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy, null, { timeout: 120000 }); s = await st();
const log = await p.evaluate(() => [window.__log, window.__far]);
ok(log[0].filter(Boolean).join() === 'out,build,rest,run,flash' && log[1] < -190, `the whole flight: ${log[0].filter(Boolean).join()}, ${log[1].toFixed(0)} m`);
ok(!s.home, 'the mission starts in the arena');
await p.evaluate(() => { const c = window.__vrstar; c.openMenu(null); }); await p.waitForTimeout(400); s = await st(); ok(s.docked && s.home && s.state === 'title', 'quitting brings you back to the hangar');
// another seat: the hangar moves round you, and the flight still starts on the runway
const hall = () => p.evaluate(() => { const f = window.__vrstar.flightDeck, r = f.scene.getObjectByName('flightDeck'), q = []; f.scene.traverse((o) => { if (o.name.startsWith('chair:') && o.visible) q.push(o.name.slice(6)); }); return { seat: f.seat.id, at: r.position.length(), chairs: q.join(), kept: localStorage.getItem('vrstar.hangarSeat') }; });
let h = await hall(); ok(h.seat === 'walkway' && h.chairs === 'step' && !h.kept, 'you start on the walkway'); await p.evaluate(() => window.__vrstar.flightDeck.nextSeat()); h = await hall(); ok(h.seat === 'edge' && h.kept === 'edge' && h.chairs === 'ring' && h.at > 100, `HANGAR SEAT: ${h.seat}, ${h.at.toFixed(0)} m from the runway's end`);
// a second time, cut short by a button
await p.evaluate(() => { const c = window.__vrstar; window.__log = []; c.openSingle(); c.loadMission(c.CONFIG.tutorial.mission); });
await p.waitForFunction(() => window.__vrstar.flightDeck.launching === 'rest', null, { timeout: 30000 }); await p.waitForTimeout(150); h = await hall(); ok(h.at === 0 && !h.chairs, '...and from there the flight still starts on the runway'); const t0 = Date.now(); await button('trigger', 1); await p.waitForTimeout(100); await button('trigger', 0);
await p.waitForFunction(() => !window.__vrstar.flightDeck.inside, null, { timeout: 20000 }); const far = await p.evaluate(() => window.__log.filter(Boolean).join()); ok(far === 'out,build,rest,flash', `a button skips the flight (${far}, ${Date.now() - t0} ms)`);
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
