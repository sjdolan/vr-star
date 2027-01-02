// The very first start (src/run/welcome.js): your name, then the sound calibration, then the title; once only. And a calibration is kept however you leave it.
//   node scripts/test-welcome.mjs [folder for pictures]   Needs vite on :5199, PW_PATH and /tmp/iw/iwer.js (see test-quest-emu.mjs). About two minutes.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const out = process.argv[2], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0; const errs = [], ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
let p, cx;
const fresh = async (vr = false) => { if (cx) await cx.close(); cx = await b.newContext({ viewport: { width: 900, height: 640 }, deviceScaleFactor: out ? 2 : 1 }); p = await cx.newPage(); p.on('pageerror', (e) => errs.push(String(e))); if (vr) await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') }); };
const open = async (q = '') => {
  await p.goto('http://127.0.0.1:5199/' + q); await p.waitForFunction(() => window.__vrstar && window.__vrstar.playersScreen);
  await p.evaluate(() => { const c = window.__vrstar; window.__draw = c.renderer.render; window.__quick = (sc, cam) => { sc.updateMatrixWorld(); if (c.renderer.xr.isPresenting) c.renderer.xr.updateCamera(cam); }; c.renderer.render = window.__quick; }); await p.waitForTimeout(400); return st();
};
const st = () => p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, page: c.playersScreen.page, name: c.playersScreen.name, who: c.profiles.current.name, cal: c.calibrate.phase, ms: c.rhythm.latencyMs, timed: c.rhythm.timed, saved: localStorage.getItem('vrstar.rhythmLatency'), done: localStorage.getItem('vrstar.welcome'), sitting: c.flightDeck.sitting }; });
const key = async (...ks) => { for (const k of ks) { await p.keyboard.down(k); await p.waitForTimeout(90); await p.keyboard.up(k); await p.waitForTimeout(150); } return st(); };
const pic = async (n) => { if (!out) return; fs.mkdirSync(out, { recursive: true }); await p.evaluate(() => { window.__vrstar.renderer.render = window.__draw; }); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/${n}.png`, timeout: 90000 }); await p.evaluate(() => { window.__vrstar.renderer.render = window.__quick; }); await p.waitForTimeout(200); };
// tap `late` seconds after every click, and go on tapping `extra` times after the last one
const taps = (late, extra = 0) => p.evaluate(async ([late, extra]) => {
  const c = window.__vrstar, C = c.CONFIG.calibrate, wait = (ms) => new Promise((r) => setTimeout(r, ms)), hit = () => { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' })), 90); };
  let n = -1; while (!['result', 'failed'].includes(c.calibrate.phase)) { const k = c.calibrate.clock; if (k) { const i = Math.floor((k.now - k.t0 - late) / C.interval); if (i > n && i >= C.leadIn) { n = i; hit(); } } await wait(4); }
  for (let i = 0; i < extra; i++) { await wait(200); hit(); await wait(120); }
}, [late, extra]);
const title = () => p.evaluate(() => { const g = CanvasRenderingContext2D.prototype, real = g.fillText, seen = []; g.fillText = function (s, ...a) { seen.push(s); return real.call(this, s, ...a); }; dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown' })); return new Promise((r) => setTimeout(() => { dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowDown' })); g.fillText = real; r(seen.join(' | ')); }, 400)); });

await fresh(); let s = await open(); ok(s.state === 'players' && s.page === 'name' && s.name === 'PLAYER 1', 'nothing stored: it asks for your name'); await pic('name');
await p.keyboard.type('Nova'); s = await st(); ok(s.name === 'NOVA', 'typed: ' + s.name); await key('Enter'); s = await st();
ok(s.who === 'NOVA' && s.cal === 'intro', 'then the sound, for ' + s.who); await pic('sound');
s = await open(); ok(s.page === 'name' && s.name === 'NOVA', 'the page closed half-way: it asks again, with the name filled in'); await key('ArrowUp');
await p.evaluate(() => window.__vrstar.playersScreen.press('done')); await p.waitForTimeout(300); s = await st(); ok(s.cal === 'intro' && s.who === 'NOVA', 'DONE on the board keeps it: ' + s.who);
await key('Enter'); await taps(0.15, 2); s = await st(); ok(s.cal === 'result' && s.ms > 50 && s.saved === String(s.ms), `measured ${s.ms} ms and saved at once; two taps too many press nothing`); await p.waitForTimeout(900); await pic('result');
const ms = s.ms; s = await key('Enter'); ok(s.cal === 'closed' && s.state === 'title' && s.ms === ms && s.done === '1', 'CONTINUE: the title screen');
let t = await title(); ok(t.includes(`Done: set to +${ms} ms`), 'the title screen shows it'); await pic('title');
s = await open(); ok(s.state === 'title' && s.ms === ms && s.timed, 'the next start: straight to the title, the sound is remembered');
// again, from the settings, and left with Esc
await p.evaluate(() => { const c = window.__vrstar; c.openSettings(); }); await p.waitForTimeout(200); await key('ArrowDown', 'ArrowDown', 'Enter'); s = await st(); ok(s.state === 'settings' && s.cal === 'intro', 'CALIBRATE SOUND in the settings');
await key('Enter'); await taps(0.25); await p.waitForTimeout(1100); s = await st(); const two = s.ms; await pic('result-again'); s = await key('Escape'); ok(s.cal === 'closed' && s.state === 'settings' && two > ms + 50 && s.ms === two && s.saved === String(two), `left with Esc: ${two} ms is kept`);
ok((await p.evaluate(() => window.__vrstar.settingsScreen.labels().length)) === 12, '(the settings are all there)'); await key('Escape'); t = await title(); ok(t.includes(`Done: set to +${two} ms`), 'and the title screen says the same');
await p.evaluate(() => window.__vrstar.calibrate.open()); await p.waitForTimeout(200); await key('Enter'); await taps(0.1); await p.waitForTimeout(1100); s = await key('ArrowDown', 'ArrowDown', 'Enter'); ok(s.cal === 'closed' && s.ms === two && s.saved === String(two), 'only UNDO puts the old one back');
s = await open('?welcome'); ok(s.page === 'name' && s.state === 'players', '?welcome shows it again'); s = await key('Escape'); ok(s.cal === 'intro', 'Esc: the name stays'); s = await key('ArrowDown', 'Enter'); ok(s.state === 'title' && s.cal === 'closed' && s.ms === two && s.done === '1', 'SKIP FOR NOW changes nothing');
// someone who has played before never sees it
await fresh(); await p.addInitScript(() => localStorage.setItem('vrstar.career', '{"v":1,"xp":50}')); s = await open(); ok(s.state === 'title' && s.done === null, 'someone who has played before is not asked');
await fresh(); s = await open('?once'); ok(s.state === 'title', 'nor are the test scripts (?once)');
// the headset: your seat first, then the name with the pointer or the stick, then the sound
await fresh(true); await open();
const button = async (id, v) => { await p.evaluate(([id, v]) => window.__iwer.controllers.right.updateButtonValue(id, v), [id, v]); await p.waitForTimeout(250); };
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr); await p.waitForTimeout(800);
s = await st(); ok(s.sitting, 'in the headset your seat comes first'); await button('a-button', 1); await p.waitForTimeout(900); await button('a-button', 0); await p.waitForTimeout(300);
s = await st(); ok(!s.sitting && s.state === 'players' && s.name === 'PLAYER 1', 'then your name, with nothing pressed yet'); await pic('name-vr');
await button('a-button', 1); await button('a-button', 0); s = await st(); ok(s.name === 'A' || s.name.length === 1, 'A picks a letter: ' + s.name);
await button('b-button', 1); await button('b-button', 0); s = await st(); ok(s.cal === 'intro' && s.who.length === 1, 'B: done, and on to the sound, as ' + s.who); await pic('sound-vr');
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
