// Screenshots of the corvette: `node scripts/shot-corvette.mjs outdir`. Needs vite dev on :5199 and PW_PATH.
const PW = process.env.PW_PATH || 'playwright';
const { chromium } = await import(PW);
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (/failed|Error/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await p.addInitScript(() => { localStorage.setItem('vrstar.ship', 'corvette'); localStorage.setItem('vrstar.mode', 'duel'); localStorage.setItem('vrstar.rhythmOn', '0'); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(5000);
await p.screenshot({ path: `${out}/menu.png` });
await p.keyboard.press('Space'); await p.waitForTimeout(3500);
await p.screenshot({ path: `${out}/bridge.png` });
console.log(JSON.stringify(await p.evaluate(() => { const c = window.__vrstar; return { cls: c.shipClass, state: c.game.state, shield: c.player.defenses.maxShield, hull: c.player.defenses.maxHull, radius: c.player.radius, maxSpeed: c.flight.state.speed }; })));
// outside view: park the camera behind and above the ship
await p.evaluate(() => { const c = window.__vrstar; c.renderer.setAnimationLoop(null); const cam = c.camera.clone(); cam.position.copy(c.ship.localToWorld(c.ship.position.clone().set(36, 10, 50))); cam.quaternion.copy(c.ship.quaternion); cam.rotation.set(0, 0, 0); cam.parent = null; cam.position.copy(c.ship.localToWorld(new c.ship.position.constructor(34, 6, 46))); cam.up.set(0, 1, 0).applyQuaternion(c.ship.quaternion); cam.lookAt(c.ship.localToWorld(new c.ship.position.constructor(0, -4, -2))); cam.updateMatrixWorld(true); c.ship.children.forEach((o) => { if (o.name === 'cockpit') o.visible = false; }); c.renderer.render(c.scene, cam); });
await p.screenshot({ path: `${out}/outside.png` });
console.log(errs.join('\n') || 'no errors');
await b.close();
