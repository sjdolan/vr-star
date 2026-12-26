// The hangar and the way back from a boss mission with Quest 3 buttons (IWER, set up as in test-quest-emu.mjs): left X = hangar, right B = back, right A = choose.
//   node scripts/test-boss-hangar-vr.mjs   Needs vite on :5199 and /tmp/iw/iwer.js.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.runScreen);
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.renderer.render = () => {}; });   // (nothing to look at: quick frames)
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr);
await p.evaluate(() => { const { run, runScreen } = window.__vrstar; run.newRun(); const d = run.data, rows = d.sector.rows; d.pending = null; d.story = []; d.muster = false; d.current = rows[rows.length - 2][0].id; runScreen.show('map'); });
const press = async (h, id) => { await p.waitForFunction(() => window.__vrstar.runScreen.armed); for (const v of [1, 0]) { await p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonValue(id, v), [h, id, v]); await p.waitForTimeout(250); } };
const go = async (h, id, mode, m) => { await press(h, id); const s = await p.evaluate(() => ({ mode: window.__vrstar.runScreen.mode, flying: window.__vrstar.run.inMission })); ok(s.mode === mode && !s.flying, `${m} ${JSON.stringify(s)}`); };
await go('left', 'x-button', 'hangar', 'X on the map: the hangar'); await go('right', 'b-button', 'map', 'B: the map');
await go('right', 'a-button', 'cover', 'A: the boss\'s cover'); await go('left', 'x-button', 'hangar', 'X on the cover: the hangar'); await go('right', 'b-button', 'cover', 'B: the cover');
await go('right', 'a-button', 'story', 'A: the taunt'); await go('right', 'b-button', 'cover', 'B on the taunt: the cover, no fight'); await go('right', 'b-button', 'map', 'B: the map');
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
