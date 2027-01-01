// The pilot's body and gloves (src/ship/pilotBody.js) in an emulated Quest 3 (IWER, set up as in test-quest-emu.mjs).
//   node scripts/test-body-vr.mjs [outdir for pictures]   Needs vite on :5199 and /tmp/iw/iwer.js.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: +(process.env.SCALE || 1) });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.body);
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render.bind(c.renderer); window.__iwer.stereoEnabled = false;
  c.renderer.render = () => { window.__frames = (window.__frames || 0) + 1; c.camera.updateMatrixWorld(); if (window.__show) window.__draw(c.scene, c.camera); }; });   // (drawn only for the pictures)
const frames = (n = 4) => p.evaluate((n) => new Promise((r) => { const to = window.__frames + n, t = setInterval(() => { if (window.__frames >= to) { clearInterval(t); r(); } }, 5); }), n);
await frames(); ok(await p.evaluate(() => !window.__vrstar.body.mesh.visible), 'no body on a PC');
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr);
const draw = async () => { await p.evaluate(() => { window.__show = true; }); await frames(3); await p.evaluate(() => { window.__show = false; }); };
const shot = async (n) => { await p.evaluate(() => { window.__show = true; }); await frames(3); if (out) await p.screenshot({ path: `${out}/${n}.png` }); await p.evaluate(() => { window.__show = false; }); };
// head and hands: metres from the seat's eye point, degrees about x, y, z
const quat = (...deg) => { const [s1, s2, s3] = deg.map((d) => Math.sin(d * Math.PI / 360)), [c1, c2, c3] = deg.map((d) => Math.cos(d * Math.PI / 360)); return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3]; };
const put = async (o) => { await p.evaluate((o) => { const d = window.__iwer; for (const k in o) { const x = k === 'head' ? d : d.controllers[k], [pos, q] = o[k]; x.position.set(pos[0], 1.2 + pos[1], pos[2]); x.quaternion.set(...q); } }, Object.fromEntries(Object.entries(o).map(([k, [a, r]]) => [k, [a, quat(...r)]]))); await frames(6); };
const btn = async (h, id, v) => { await p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonValue(id, v), [h, id, v]); await frames(); };
const LAP = { left: [[-0.2, -0.38, -0.33], [20, -10, 0]], right: [[0.2, -0.38, -0.33], [20, 10, 0]] };
await put({ head: [[0, 0, 0], [0, 0, 0]], ...LAP }); await draw(); await p.evaluate(() => { window.__vrstar.controls.recenterSeat = true; window.__vrstar.renderer.xr.getSession(); }); await frames(8);
await put({ head: [[0, 0, 0], [-25, 0, 0]] }); await shot('menu');
ok(await p.evaluate(() => window.__vrstar.body.mesh.visible), 'a body in the headset, in the menus too');
await p.evaluate(() => { const c = window.__vrstar; c.launchMission(null); c.CONFIG.enemy.fireRange = 0; }); await p.waitForFunction(() => window.__vrstar.game.state === 'playing', null, { timeout: 30000 }); await frames(20);

// how the arms join up: [glove to controller, longest stretch of an arm bone, elbow below the shoulder]
const look = () => p.evaluate(() => { const c = window.__vrstar, B = c.body, V = c.ship.position.constructor, xr = c.renderer.xr, S = xr.getSession().inputSources, e = (i) => B.bones[i].matrixWorld.elements;
  return [0, 1].map((h) => { const k = [0, 1].find((i) => S[i] && S[i].handedness === (h ? 'right' : 'left')), g = xr.getControllerGrip(k), want = g.position.clone().applyQuaternion(c.rig.quaternion).add(c.rig.position);
    const at = (i) => new V(e(i)[12], e(i)[13], e(i)[14]), len = (i) => Math.hypot(e(i)[4], e(i)[5], e(i)[6]);
    const tip = new V(0, -0.265, 0).applyMatrix4(B.bones[6 + h].matrixWorld);
    return { off: B.hand[h].pos.distanceTo(want), stretch: Math.max(len(4 + h), len(6 + h)), wrist: tip.distanceTo(at(h ? 8 + 16 : 8)), elbow: at(4 + h).y - at(6 + h).y, hold: B.hand[h].hold, nan: B.bones.some((x) => x.matrixWorld.elements.some((v) => !Number.isFinite(v))) }; }); });
for (const [name, o] of Object.entries({
  lap: { head: [[0, 0, 0], [-38, 0, 0]], ...LAP },
  down: { head: [[0, -0.03, -0.05], [-70, 0, 0]] },
  gloves: { head: [[0, 0, 0], [-20, 0, 0]], left: [[-0.14, -0.12, -0.36], [60, -60, 20]], right: [[0.14, -0.12, -0.36], [60, 50, -10]] },
  reach: { head: [[0, 0, 0], [0, 0, 0]], left: [[-0.5, 0.1, -0.5], [30, 20, 0]], right: [[0.3, 0.3, -0.5], [60, 0, 0]] },
  side: { head: [[-0.1, 0, 0], [-30, 50, 0]], left: [[-0.45, -0.3, -0.2], [20, 40, 0]], right: [[0.3, -0.5, 0.05], [0, -30, 0]] },
})) { await put(o); await frames(25); const s = await look(); ok(s.every((h) => h.off < 0.002 && h.wrist < 0.01 && h.stretch < 1.35 && !h.nan && !h.hold), `${name}: the gloves are at the controllers and the arms reach them ${JSON.stringify(s.map((h) => [h.off, h.wrist, h.stretch, h.elbow].map((x) => +x.toFixed(3))))}`); if (name === 'lap') ok(s.every((h) => h.elbow > 0.1), 'hands low: the elbows hang down'); await shot(name); }

await p.evaluate(() => { window.__vrstar.body.mode = 'female'; });
for (const [name, o] of Object.entries({ 'f-lap': { head: [[0, 0, 0], [-38, 0, 0]], ...LAP }, 'f-down': { head: [[0, -0.03, -0.05], [-70, 0, 0]] }, 'f-gloves': { head: [[0, 0, 0], [-20, 0, 0]], left: [[-0.14, -0.12, -0.36], [60, -60, 20]], right: [[0.14, -0.12, -0.36], [60, 50, -10]] } })) {
  await put(o); await frames(25); const s = await look(); ok(s.every((h) => h.off < 0.002 && h.wrist < 0.01 && h.stretch < 1.35 && !h.nan), `${name}: the female body's gloves and arms fit too`); await shot(name); }
await p.evaluate(() => { window.__vrstar.body.mode = 'male'; });

// the fingers, on both hands alike, in flight and in the pause menu
const touch = async (h, id, v) => { await p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonTouch(id, v), [h, id, v]); await frames(25); };
const bend = (h) => p.evaluate((h) => { const c = window.__vrstar.body.hand[h].curl, s = (i) => c[i] + c[i + 1] + c[i + 2]; return { thumb: s(1), index: s(4), rest: s(7) }; }, h);
await put({ head: [[0, 0, 0], [-20, 0, 0]], left: [[-0.14, -0.1, -0.36], [30, -20, 0]], right: [[0.14, -0.1, -0.36], [30, 20, 0]] });
for (const paused of [false, true]) {
  await p.evaluate((x) => { window.__vrstar.paused = x; }, paused); const got = [];
  for (const [h, side, face] of [[0, 'left', 'x-button'], [1, 'right', 'a-button']]) {
    await frames(25); const up = await bend(h); if (h && !paused) await shot('fingers-up');
    await touch(side, 'trigger', true); await touch(side, face, true); const on = await bend(h);
    await btn(side, 'squeeze', 1); await frames(25); const grip = await bend(h); await btn(side, 'squeeze', 0); await p.evaluate(() => { window.__vrstar.grab.release(); });
    await btn(side, 'trigger', 1); await frames(25); const pull = await bend(h); if (h && !paused) await shot('fingers-pull'); await btn(side, 'trigger', 0); await touch(side, 'trigger', false); await touch(side, face, false);
    ok(up.index > -0.4 && on.index < up.index - 1 && pull.index < on.index - 0.3, `${side}${paused ? ', paused' : ''}: the index finger points, rests, pulls (${[up, on, pull].map((x) => x.index.toFixed(2)).join(' > ')})`);
    ok(on.thumb < up.thumb - 0.5 && grip.rest < on.rest - 0.8, `...the thumb comes down (${up.thumb.toFixed(2)} > ${on.thumb.toFixed(2)}), the grip closes the others (${on.rest.toFixed(2)} > ${grip.rest.toFixed(2)})`); got.push([up, on, grip, pull]);
  }
  ok(JSON.stringify(got[0], (k, v) => (v.toFixed ? +v.toFixed(1) : v)) === JSON.stringify(got[1], (k, v) => (v.toFixed ? +v.toFixed(1) : v)), 'both hands do the same');
}
await p.evaluate(() => { window.__vrstar.paused = false; });
await put({ right: [[0, 0.36, -0.36], [60, 0, 90]] }); await btn('right', 'squeeze', 1); await frames(25); ok((await look())[1].hold === 'loop', 'a hand on the ejection handle holds it'); await put({ head: [[0, 0, 0], [25, 0, 0]] }); await shot('handle'); await btn('right', 'squeeze', 0);

// the pedals do the roll, the stick the turn: the feet push along, whichever control scheme
const roll = (r, y) => p.evaluate(async ([r, y]) => { const c = window.__vrstar; if (!c.__feed) { c.__feed = [0, 0]; for (const k of ['roll', 'yaw']) Object.defineProperty(c.controls, k, { configurable: true, get: () => c.__feed[k === 'roll' ? 0 : 1], set() {} }); } c.__feed = [r, y]; }, [r, y]);
const feet = () => p.evaluate(() => { const B = window.__vrstar.body.bones, n = B.length; let st = null; window.__vrstar.ship.traverse((o) => { if (o.name === 'instruments') st = o; }); return { l: B[2].matrixWorld.elements[14], r: B[3].matrixWorld.elements[14], lean: window.__vrstar.cockpitHandles.frame('stick', st.matrix.clone()).elements[4] }; });
await put({ head: [[0, 0.02, -0.12], [-62, 0, 0]], left: [[-0.45, -0.3, -0.2], [20, 40, 0]], right: [[0.45, -0.3, -0.2], [20, -40, 0]] });
await roll(0, 0); await frames(40); const f0 = await feet(); await roll(1, 0); await frames(40); const fr = await feet(); await shot('roll-right'); await roll(-1, 0); await frames(40); const fl = await feet(); await shot('roll-left'); await roll(0, 1); await frames(40); const fy = await feet(); await shot('turn-right'); await roll(0, 0); await frames(20);
ok(fr.r < f0.r - 0.03 && fr.l > f0.l + 0.03 && fl.l < f0.l - 0.03 && Math.abs(fr.lean - f0.lean) < 0.01, 'rolling right pushes the right pedal, rolling left the left one; the stick stays');
ok(Math.abs(fy.r - f0.r) < 0.002 && fy.lean > f0.lean + 0.2, 'turning leans the stick and leaves the pedals');

// what it costs: orders to the graphics card and triangles for the picture, and the time to work it out
await put({ head: [[0, 0, 0], [0, 0, 0]], ...LAP }); await p.evaluate(() => { window.__vrstar.body.mode = 'gloves'; }); await shot('gloves-only');
const C = await p.evaluate(() => { const c = window.__vrstar, i = c.renderer.info, out = {}; c.ink.scan(); i.autoReset = false;   // (all at one moment, so that only the body differs)
  for (const m of ['off', 'gloves', 'male', 'female', 'off']) { c.body.mode = m; c.body.update(true); i.reset(); window.__draw(c.scene, c.camera); out[m] = [i.render.calls, i.render.triangles]; } i.autoReset = true; return out; });
await frames(); ok(await p.evaluate(() => !window.__vrstar.body.mesh.visible), 'OFF: gone');
ok(C.male[0] - C.off[0] <= 2 * 2 && C.female[0] - C.off[0] <= 2 * 2 && C.male[1] - C.off[1] < 2 * 30000, 'the whole body is one drawing and one outline for each eye');
await p.evaluate(() => { window.__vrstar.body.mode = 'male'; }); const ms = await p.evaluate(() => { const B = window.__vrstar.body, t = performance.now(); for (let i = 0; i < 2000; i++) B.update(true); return (performance.now() - t) / 2000; });
console.log(`     cost: ${JSON.stringify(C)} [drawings, triangles] for one picture; ${ms.toFixed(3)} ms of code a frame`);
ok(!errs.length, `no page errors ${errs.slice(0, 3)}`);
await b.close(); process.exit(fails ? 1 : 0);
