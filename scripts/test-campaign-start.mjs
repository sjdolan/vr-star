// How a campaign starts (src/run/arrival.js), with an emulated Quest: your ship is chosen, so you fly out of the hangar, come out of hyperspace where the Fat
// Cat is, and only there hear the messages. Then a mission, and the way back to the hangar. Also that the ink in the hangar stays put.
//   node scripts/test-campaign-start.mjs [folder for pictures]   Needs vite on :5199 and /tmp/iw/iwer.js (see test-quest-emu.mjs). About a minute.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const out = process.argv[2], b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.addInitScript(() => localStorage.setItem('vrstar.welcome', '1'));   // (not the first start: no questions about your name and the sound)
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.titleScreen);
await p.evaluate(() => {
  const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render; window.__quick = (sc, cam) => { sc.updateMatrixWorld(); if (c.renderer.xr.isPresenting) c.renderer.xr.updateCamera(cam); }; c.renderer.render = window.__quick;
  const d = window.__iwer; d.position.set(0, 1.2, 0); d.quaternion.set(0, 0, 0, 1);
  window.__st = () => { const S = c.run.data; return { state: c.game.state, docked: c.flightDeck.docked, fly: c.flightDeck.launching, here: c.meeting.here, looking: c.meeting.looking, hyper: c.hyper.on, mode: c.runScreen.mode, story: S ? S.story.slice() : null, cat: !!c.scene.getObjectByName('arrival'), map: c.map, roomy: c.flightDeck.roomy }; };
});
const st = () => p.evaluate(() => window.__st()), until = (f, ms = 60000) => p.waitForFunction(f, null, { timeout: ms });
const button = async (id, h = 'right') => { for (const v of [1, 0]) { await p.evaluate(([id, v, h]) => window.__iwer.controllers[h].updateButtonValue(id, v), [id, v, h]); await p.waitForTimeout(250); } };
const pic = async (name) => { if (!out) return; await p.evaluate(() => { window.__vrstar.renderer.render = window.__draw; }); await p.waitForTimeout(3000); await p.screenshot({ path: `${out}/${name}.png`, timeout: 90000 }); await p.evaluate(() => { window.__vrstar.renderer.render = window.__quick; }); };
// the ink in the hangar: lines that are part of the model, none that are pushed out on the screen
const ink = await p.evaluate(() => { const n = { fixed: 0, pushed: 0 }; window.__vrstar.flightDeck.scene.getObjectByName('flightDeck').traverse((o) => { if (o.name === 'inkOutline') n[o.geometry.attributes.inkNormal ? 'pushed' : 'fixed']++; }); return n; });
ok(ink.fixed > 8 && !ink.pushed, `the ink in the hangar lies on the models (${ink.fixed} pieces, ${ink.pushed} of the other kind)`);
await p.click('#VRButton', { force: true }); await until(() => window.__vrstar.flightDeck.sitting); await p.waitForTimeout(500); await button('a-button'); await p.waitForTimeout(1200);
const scale = () => p.evaluate(() => window.__vrstar.vrDetail.scale), wide = await scale(); ok((await st()).roomy, 'the hangar is drawn sharper');
// a new campaign
await p.evaluate(() => window.__vrstar.openRun()); await p.waitForTimeout(150); let s = await st();
ok(s.fly && s.mode !== 'story' && s.story[0] === 'intro', 'your ship is chosen: you fly out before anybody speaks');
await until(() => window.__vrstar.flightDeck.launching === 'run'); await button('a-button');
await until(() => window.__vrstar.meeting.here && !window.__vrstar.loading.busy); s = await st();
ok(s.looking && s.cat && !s.hyper && !s.docked && s.state === 'run', 'you come out of hyperspace where the Fat Cat is, and can look round first');
const less = await scale(); ok(less < wide, `out there the picture has its usual size (${wide} -> ${less})`);
await until(() => !window.__vrstar.meeting.looking); await p.waitForTimeout(300); s = await st(); ok(s.mode === 'story' && s.here, 'then the first message comes'); await pic('fat-cat');
const seen = []; for (let i = 0; i < 12 && (s = await st()).mode === 'story'; i++) { if (seen[seen.length - 1] !== s.story[0]) seen.push(s.story[0]); await p.waitForTimeout(500); await button('a-button'); }
ok(seen.join() === 'intro,arrive_syndicate' && s.mode === 'reward' && s.here, `messages: ${seen.join()}, then ${s.mode}`);
await p.evaluate(() => { window.__vrstar.run.data.pending = null; window.__vrstar.run.save(); window.__vrstar.runScreen.show('map'); }); await p.waitForTimeout(300); s = await st(); ok(s.here && !s.hyper && s.cat, 'you choose your first mission there');
// back to the hangar, and out again: nobody says it all twice
await p.evaluate(() => window.__vrstar.openPatchbay()); await p.waitForTimeout(400); s = await st(); ok(s.docked && !s.here && !s.cat, 'the Patchbay is in the hangar');
await p.evaluate(() => window.__vrstar.openRun()); await until(() => window.__vrstar.flightDeck.launching === 'rest'); await button('a-button'); await until(() => window.__vrstar.meeting.here && !window.__vrstar.meeting.looking); await p.waitForTimeout(200); s = await st(); ok(s.mode === 'map' && s.cat, 'going on with the run brings you back there, straight to the map');
// the first mission
await p.evaluate(() => { const c = window.__vrstar; c.run.flyMission(c.run.available().find((n) => c.CONFIG.run.missions[n.kind])); }); await p.waitForTimeout(300); s = await st(); ok(s.hyper && !s.fly, 'the first mission: through hyperspace');
await until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy, 90000); await p.waitForTimeout(200); s = await st(); ok(!s.here && !s.cat, 'his ships are gone');
await p.evaluate(() => { const c = window.__vrstar; c.openMenu(null); c.run.data.current = c.run.data.current || c.run.data.sector.rows[0][0].id; c.runScreen.show('map'); }); await p.waitForTimeout(400); s = await st(); ok(s.hyper && !s.docked, 'between missions you stay in hyperspace');
// a run with a mission behind it: out of the hangar, into hyperspace
await p.evaluate(() => { const c = window.__vrstar; c.run.save(); c.openPatchbay(); }); await p.waitForTimeout(400); await p.evaluate(() => window.__vrstar.openRun()); await until(() => window.__vrstar.flightDeck.launching === 'rest'); await button('a-button');
await until(() => window.__vrstar.hyper.on && window.__vrstar.game.state === 'run'); s = await st(); ok(!s.docked && !s.here && s.mode !== 'story', `a run you go on with: out of the hangar and into hyperspace (${s.mode})`);
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
