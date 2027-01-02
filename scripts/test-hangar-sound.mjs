// The sound of the hangar (src/deck/flightDeck.js, rhythm.nextDoor): a song of the campaign next door, out of the way of SOUND TIMING and the Patchbay's
// jukebox, gone on the way out; and no boost on the way to hyperspace. It checks what is asked of the sound, not how it sounds.
//   node scripts/test-hangar-sound.mjs   Needs vite on :5199 and PW_PATH. About a minute.
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 480, height: 300 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const until = (f, ms = 30000) => p.waitForFunction(f, null, { timeout: ms, polling: 50 }).then(() => true, () => false);
await p.addInitScript(() => localStorage.setItem('vrstar.welcome', '1'));   // (not the first time: run/welcome.js)
await p.goto('http://127.0.0.1:5199/'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.titleScreen);
await p.evaluate(() => { const c = window.__vrstar, a = c.audio, e = a.engine.bind(a); c.renderer.render = () => {}; window.__eng = []; a.engine = (f, boost, cut) => { if (c.flightDeck.launching) window.__eng.push([f, boost]); e(f, boost, cut); }; });
await p.mouse.click(5, 5); await p.evaluate(() => window.__vrstar.audio.start());
ok(await until(() => window.__vrstar.rhythm.roomClock()), 'a song starts next door once sound is allowed');
ok(!(await p.evaluate(() => window.__vrstar.rhythm.started || window.__vrstar.rhythm.enabled)), '...with no game behind it');
await p.evaluate(() => { const c = window.__vrstar; c.openSettings(); c.calibrate.open(() => {}); }); ok(await until(() => !window.__vrstar.rhythm.roomClock(), 5000), 'SOUND TIMING: it stops');
await p.keyboard.press('Escape', { delay: 150 }); ok(await until(() => !window.__vrstar.calibrate.isOpen && window.__vrstar.rhythm.roomClock()), '...and comes back after it');
await p.evaluate(() => window.__vrstar.rhythm.listen(1)); ok(await until(() => !window.__vrstar.rhythm.roomClock(), 5000), "the jukebox takes its place"); await p.waitForTimeout(1500);
await p.evaluate(() => window.__vrstar.rhythm.listen(null)); ok(await until(() => window.__vrstar.rhythm.roomClock()), '...and gives it back');
await p.evaluate(() => { const c = window.__vrstar; c.openLobby(); window.__rest = null; window.__t = setInterval(() => { if (c.flightDeck.launching === 'rest') window.__rest = !!c.rhythm.roomClock(); }, 10); c.loadMission(null); });
ok(await until(() => window.__vrstar.flightDeck.launching === 'run'), 'the flight out'); await p.waitForTimeout(300);
ok(await p.evaluate(() => window.__rest && !window.__vrstar.rhythm.roomClock()), 'it plays until you leave, then dies away');
ok(await until(() => !window.__vrstar.flightDeck.inside, 60000), 'out of the hangar');
const eng = await p.evaluate(() => window.__eng), top = Math.max(...eng.map((x) => x[0])); ok(eng.length > 10 && !eng.some((x) => x[1]) && top < 0.5, `only the engine's hum on the way: up to ${top.toFixed(2)}, never boosting`);
ok(await until(() => window.__vrstar.rhythm.started, 120000), 'the mission has its own song');
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
