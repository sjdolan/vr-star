// The CONTROLS screen on a PC: from the settings and the pause menu, changing the pad's buttons by pressing them, the Quest page from a list,
// and that a changed pad flies the way it says while the menus stay as they were.
// node scripts/test-controls.mjs [outdir for pictures]   Needs vite on :5199 and PW_PATH.
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 720 }, deviceScaleFactor: out ? 2 : 1 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f);
  window.__pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; navigator.getGamepads = () => [window.__pad];
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const boot = async () => { await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG && window.__vrstar.controlsScreen); await p.evaluate(async () => { await (await import('/src/ui/comic.js')).fontsReady; const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render; c.renderer.render = () => {}; window.__step(40); }); };
const look = () => p.evaluate(() => { const c = window.__vrstar, s = c.controlsScreen; return { state: c.game.state, paused: !!c.paused, open: s.isOpen, tab: s.tab, picking: s.picking, note: s.note, sel: s.sel, is: Object.fromEntries(s.rects().map((r) => [r.id, r.sub])), l: Object.fromEntries(s.rects().map((r) => [r.id, r.label])) }; });
const key = async (...codes) => { await p.evaluate((codes) => { for (const code of codes) { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(3); } }, codes); return look(); };
const pad = async (...ids) => { await p.evaluate((ids) => { for (const i of ids) { const B = window.__pad.buttons[i]; B.value = 1; B.pressed = true; window.__step(3); B.value = 0; B.pressed = false; window.__step(3); } }, ids); return look(); };
const hold = (i) => p.evaluate((i) => { const c = window.__vrstar, B = window.__pad.buttons[i]; B.value = 1; window.__step(1); const k = c.controls, r = { fire: k.fire, boost: k.boost, target: k.targetNext, drift: k.driftToggle, x: k.thrustX, y: k.thrustY, roll: k.roll, pause: k.pauseToggle }; B.value = 0; window.__step(2); return r; }, i);
const shot = async (n) => { if (!out) return; const u = await p.evaluate(() => { const c = window.__vrstar; window.__step(3); window.__draw.call(c.renderer, c.scene, c.camera); return c.renderer.domElement.toDataURL('image/png'); }); (await import('fs')).writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(',')[1], 'base64')); };
const click = async (id) => { const at = await p.evaluate((id) => { const c = window.__vrstar, s = c.controlsScreen, r = s.rects().find((q) => q.id === id).r, m = s.pointerTarget.panel, v = m.position.clone().set((r.x + r.w / 2) / 1280 - 0.5, (0.5 - (r.y + r.h / 2) / 960) * 0.75, 0); m.updateWorldMatrix(true, false); m.localToWorld(v).project(c.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, id); await p.mouse.move(...at); await p.mouse.down(); await p.mouse.up(); await p.evaluate(() => window.__step(4)); return look(); };

await p.goto('http://127.0.0.1:5199/?once'); await boot();
let s = await key('ArrowRight', 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter');
ok(s.open && s.tab === 'pad' && s.sel === 'fire' && s.is.fire === 'X / RT', `SETTINGS > CONTROLS opens on the pad's page: fire = ${s.is.fire}`); await shot('pad');
s = await pad(0); ok(s.picking === 'fire', 'A on FIRE asks for a button'); await shot('pad-press');
s = await pad(5); ok(!s.picking && s.is.fire === 'RB' && s.is.rollR === 'X', `RB fires now, roll right moved: ${s.note}`);
s = await key('ArrowRight', 'Enter'); ok(s.picking === 'boost', 'the arrows move, Enter chooses'); s = await key('Escape'); ok(s.open && !s.picking && s.is.boost === 'A / LT', 'Esc leaves it as it is');
s = await click('drift'); ok(s.picking === 'drift', 'a click chooses DRIFT'); s = await click('y'); ok(s.is.drift === 'Y' && s.is.target === 'B', `...and a click on Y sets it: ${s.note}`);
s = await click('invert'); ok(/DOWN/.test(s.l.invert), s.l.invert); await click('invert');
s = await click('tab-quest'); ok(s.tab === 'quest' && s.is.fire === 'R TRIGGER' && s.is.slideU === 'Y', 'the Quest page is separate'); await shot('quest');
s = await click('fire'); await shot('quest-list'); s = await click('a'); ok(s.is.fire === 'A' && s.is.target === 'R TRIGGER', `without a headset: from the list. ${s.note}`);
s = await click('hands'); ok(/ON$/.test(s.l.hands) && s.is.fire === 'A' && s.is.rollL === 'L GRIP' && !s.is.slideU, 'HANDS-ON FLYING has its own layout'); await shot('quest-hands');
s = await click('hands'); s = await click('reset'); ok(s.is.fire === 'R TRIGGER' && /OFF$/.test(s.l.hands), 'BACK TO NORMAL');
s = await click('done'); ok(!s.open && s.state === 'settings', 'DONE goes back to the settings');
await p.reload(); await boot(); await p.evaluate(() => window.__vrstar.openSettings()); await p.evaluate(() => { window.__step(3); window.__vrstar.controlsScreen.open(); window.__step(3); });
s = await look(); ok(s.is.fire === 'RB' && s.is.drift === 'Y', 'remembered after a reload'); await key('Escape');
await p.evaluate(() => { window.__vrstar.openLobby(); window.__step(60); }); await shot('lobby');
const ship0 = await p.evaluate(() => JSON.stringify(window.__vrstar.game.state)); ok(ship0 === '"menu"', 'the lobby');
await key('Enter'); await p.waitForFunction(() => { window.__step(5); return window.__vrstar.game.state === 'playing'; }); await p.evaluate(() => window.__step(60));
let c = await hold(5); ok(c.fire && !c.roll, 'in flight RB fires'); c = await hold(2); ok(!c.fire && c.roll === 1, 'X rolls right'); c = await hold(3); ok(c.drift && !c.target, 'Y drifts'); c = await hold(12); ok(c.y === 1, 'the d-pad still slides'); c = await hold(7); ok(!c.fire, 'RT does nothing');
s = await pad(9); ok(s.paused, 'Start pauses'); await shot('pause');
s = await pad(13, 13, 13, 0); ok(s.paused && s.open, 'the pause menu opens CONTROLS'); s = await pad(1); ok(s.paused && !s.open, 'B goes back to it'); s = await pad(9); ok(!s.paused, 'Start resumes');
// even with a strange layout the pause menu works
await p.evaluate(async () => { const { bindings } = await import('/src/input/bindings.js'); bindings.set('pad', 'pause', 'a'); }); s = await pad(0); ok(s.paused, 'pause on A'); s = await pad(13, 13, 13, 0); ok(s.open, '...and A still chooses in the menu'); s = await pad(1, 9); ok(!s.paused, '...and Start resumes');
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`);
await b.close(); process.exit(fails ? 1 : 0);
