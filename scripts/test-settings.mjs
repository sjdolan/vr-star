// SETTINGS on the title screen: every setting changes, opens its screen and comes back, and is remembered after a reload.
// node scripts/test-settings.mjs [outdir for pictures]   Needs vite on :5199 and PW_PATH.
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 720 }, deviceScaleFactor: out ? 2 : 1 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f);
  window.__pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })), vibrationActuator: { playEffect: async (_, o) => { window.__buzz.push(o.strongMagnitude); } } }; window.__buzz = []; navigator.getGamepads = () => [window.__pad];
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const boot = async () => { await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG); await p.evaluate(async () => { await (await import('/src/ui/comic.js')).fontsReady; const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render; c.renderer.render = () => {}; window.__step(40); }); };
const look = () => p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, sel: c.settingsScreen.sel, cal: c.calibrate.phase, deck: c.deck.mode, l: c.settingsScreen.labels() }; });
const key = async (...codes) => { await p.evaluate((codes) => { for (const code of codes) { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(3); } }, codes); return look(); };
const pad = async (...ids) => { await p.evaluate((ids) => { for (const i of ids) { const B = window.__pad.buttons[i]; B.value = 1; B.pressed = true; window.__step(3); B.value = 0; B.pressed = false; window.__step(3); } }, ids); return look(); };
const buzz = () => p.evaluate(() => window.__buzz.splice(0));   // (what the pad was told to shake since last asked)
const shot = async (n) => { if (!out) return; const u = await p.evaluate(() => { const c = window.__vrstar; window.__step(3); window.__draw.call(c.renderer, c.scene, c.camera); return c.renderer.domElement.toDataURL('image/png'); }); (await import('fs')).writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(',')[1], 'base64')); };
// click the middle of button i of the settings screen (canvas 1280 x 960)
const click = async (i) => { const at = await p.evaluate((i) => { const c = window.__vrstar; let m = null; c.ship.traverseVisible((o) => { if (o.isMesh && o.renderOrder === 5000 && o.material.map && o.material.map.image && o.material.map.image.width === 1280) m = o; }); const x = 60 + (i % 2) * 590 + 284, y = 156 + Math.floor(i / 2) * 123 + 51, v = m.position.clone().set(x / 1280 - 0.5, (0.5 - y / 960) * 0.75, 0); m.updateWorldMatrix(true, false); m.localToWorld(v).project(c.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, i); await p.mouse.move(...at); await p.mouse.down(); await p.mouse.up(); await p.evaluate(() => window.__step(4)); return look(); };

await p.goto('http://127.0.0.1:5199/?once'); await boot(); await shot('title');
let s = await key('ArrowRight'); await shot('title-settings'); s = await key('Enter'); ok(s.state === 'settings' && s.sel === 'look', 'SETTINGS opens from the title');
await shot('settings');
ok(s.l[0] === 'LOOK: COMIC INK', s.l[0]); s = await key('Enter'); ok(s.l[0] === 'LOOK: CLASSIC', 'Enter changes the look');
s = await key('ArrowRight', 'Enter'); ok(s.l[1] === 'VR DETAIL: MEDIUM', 'VR detail: ' + s.l[1]);
ok(s.l[6] === 'BEAT VIBRATION: 80%', s.l[6]);
s = await key('ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); const b100 = await buzz(); s = await key('Enter'); const b0 = await buzz(); s = await key('Enter', 'Enter'); const b40 = await buzz();
ok(s.sel === 'vibration' && s.l[6].endsWith('40%'), 'beat vibration: 80 > 100 > off > 20 > ' + s.l[6]);
ok(b100.length === 1 && b0.length === 0 && b40.length === 2 && b40[1] < b100[0] * 0.5, `the pad ticks at each new strength, and not when off ${JSON.stringify([b100, b0, b40])}`);
s = await key('ArrowRight', 'Enter'); ok(s.sel === 'perf' && s.l[7].endsWith('ON'), 'the frame rate readout goes on');
s = await key('ArrowUp', 'ArrowLeft', 'Enter'); ok(s.cal === 'intro', 'CALIBRATE SOUND opens');
s = await key('ArrowDown', 'ArrowRight', 'Escape'); ok(s.cal === 'closed' && s.state === 'settings' && s.sel === 'sound', '...and Esc comes back to the settings, not the title');
for (const [k, m] of [['ArrowUp', 'campaign'], ['ArrowRight', 'skirmish']]) {
  s = await key(k, 'Enter'); ok(s.deck === m && s.state === 'deck', `the mixing deck opens for ${m}`);
  s = await key('ArrowUp', 'Escape'); ok(!s.deck && s.state === 'settings' && s.sel === m, `...and comes back: ${s.l[m === 'campaign' ? 2 : 3]}`);
}
await shot('settings-changed');
const want = s.l;
s = await pad(1); ok(s.state === 'title', 'pad B: the title screen');
await p.reload(); await boot();
s = await pad(15, 0); ok(s.state === 'settings', 'the pad opens it');
ok(JSON.stringify(s.l) === JSON.stringify(want), 'everything is remembered after a reload ' + JSON.stringify(s.l));
s = await pad(0); ok(s.l[0] === 'LOOK: COMIC INK', 'pad A changes the look back');
s = await click(1); ok(s.l[1] === 'VR DETAIL: LOW', 'a mouse click changes VR detail');
s = await click(8); ok(s.l[8] === 'PILOT BODY: FEMALE', 'and the pilot body'); s = await click(10); ok(s.l[10] === 'HANGAR SEAT: OPEN END', 'another seat in the hangar'); s = await click(11); ok(s.state === 'title', 'a click on TITLE MENU goes back');
s = await key('Enter', 'ArrowUp', 'ArrowUp', 'ArrowRight', 'Enter');   // (the title still has SETTINGS chosen)
ok(s.state === 'settings' && s.sel === 'renderer', 'the renderer switch');
await p.waitForTimeout(400); await p.waitForLoadState(); await boot();
ok(await p.evaluate(() => window.__vrstar.multiview && localStorage.getItem('vrstar.renderer') === 'multiview'), '...reloads the game with the test renderer');
await p.evaluate(() => window.__vrstar.openSettings()); s = await key('Enter'); ok(s.l[0] === 'LOOK: CLASSIC', 'the look cannot change with it');
s = await key('ArrowUp', 'ArrowUp', 'ArrowRight', 'Enter'); await p.waitForTimeout(400); await p.waitForLoadState(); await boot();
ok(await p.evaluate(() => !window.__vrstar.multiview), 'and back to the standard renderer');
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
await b.close(); process.exit(fails ? 1 : 0);
