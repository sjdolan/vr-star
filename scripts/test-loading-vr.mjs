// Loading a mission (src/loading.js) in an emulated Quest 3: both eyes keep being drawn, the view follows your head, and the mission begins.
// node scripts/test-loading-vr.mjs   Needs vite on :5199, PW_PATH and the IWER bundle of test-quest-emu.mjs. SHOTS = a folder for pictures.
import fs from 'fs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
const until = async (f, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(80); } return false; };
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.goto('http://127.0.0.1:5199/?lobby'); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(2500);
await p.click('#VRButton'); ok(await until(() => window.__vrstar.renderer.xr.isPresenting, 10000), 'in VR'); await wait(1000);
await ev(() => { const c = window.__vrstar; c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.place = 'garrison'; c.runScreen.show('map'); c.run.flyMission({ id: 'x1', kind: 'skirmish', row: 1, next: [] }); });
ok(await until(() => window.__vrstar.loading.busy, 5000), 'loading starts');
const head = () => ev(() => { const c = window.__vrstar, e = c.renderer.xr.getCamera().matrixWorld.elements; return [e[8], e[9], e[10]].map((x) => +x.toFixed(2)); });
const a = await head(); await ev(() => { const q = window.__iwer.quaternion, t = Math.PI / 8; q.set ? q.set(0, Math.sin(t), 0, Math.cos(t)) : Object.assign(q, { x: 0, y: Math.sin(t), z: 0, w: Math.cos(t) }); }); await wait(700);
const z = await head(), still = await ev(() => window.__vrstar.loading.busy);
await p.screenshot({ path: `${out}/loading-vr.png` });
ok(still && a.join() !== z.join(), `the view follows your head while it loads: ${a} -> ${z}`);
ok(await until(() => !window.__vrstar.loading.busy && window.__vrstar.game.state === 'playing'), 'the mission begins ' + JSON.stringify(await ev(() => window.__vrstar.loading.took)));
await wait(2500); await p.screenshot({ path: `${out}/loaded-vr.png` });
ok(await ev(() => { let blind = 0; window.__vrstar.scene.traverse((o) => { if (o.isMesh && o.layers.mask === 0) blind++; }); return !blind && window.__vrstar.game.sortieTime > 0; }), 'nothing stays hidden');
ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | ').slice(0, 500));
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
