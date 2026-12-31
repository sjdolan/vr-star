// HANDS-ON FLYING in an emulated Quest 3 (IWER, set up as in test-quest-emu.mjs): the CONTROLS screen in the headset, then a flight holding the
// stick and the throttle. node scripts/test-hands-on.mjs [outdir for pictures]   Needs vite on :5199, PW_PATH and /tmp/iw/iwer.js.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 900, height: 700 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.controlsScreen);
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.ink.toggle(); window.__draw = c.renderer.render.bind(c.renderer); c.renderer.render = () => { window.__frames = (window.__frames || 0) + 1; if (window.__show) window.__draw(c.scene, c.camera); };   // (drawn only for the pictures)
  const q = window.__iwer.controllers.right.quaternion; q.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2); });
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr);
const frames = (n = 4) => p.evaluate((n) => new Promise((r) => { const to = window.__frames + n, t = setInterval(() => { if (window.__frames >= to) { clearInterval(t); r(); } }, 5); }), n);
const btn = async (h, id, v) => { await p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonValue(id, v), [h, id, v]); await frames(); };
const tap = async (h, id) => { await btn(h, id, 1); await btn(h, id, 0); };
const holdClick = async () => { await btn('right', 'thumbstick', 1); await p.waitForFunction(() => window.__vrstar.paused, null, { timeout: 15000 }); await btn('right', 'thumbstick', 0); };   // pause: hold the right stick click
const stick = async (h, x, y) => { await p.evaluate(([h, x, y]) => window.__iwer.controllers[h].updateAxes('thumbstick', x, y), [h, x, y]); await frames(); };
const shot = async (n) => { if (!out) return; await p.evaluate(() => { window.__show = true; }); await frames(2); await p.screenshot({ path: `${out}/${n}.png` }); await p.evaluate(() => { window.__show = false; }); };
const st = () => p.evaluate(() => { const c = window.__vrstar, k = c.controls, s = c.controlsScreen; return { state: c.game.state, open: s.isOpen, picking: s.picking, sel: s.sel, note: s.note, is: Object.fromEntries(s.rects().map((r) => [r.id, r.sub])), l: Object.fromEntries(s.rects().map((r) => [r.id, r.label])),
  pitch: k.pitch, yaw: k.yaw, roll: k.roll, thr: k.throttle, x: k.thrustX, y: k.thrustY, fire: k.fire, boost: k.boost, paused: !!c.paused, stick: c.grab.stick.held, throttle: c.grab.throttle.held, near: c.grab.stick.near }; });
// Put a hand (its grip) at a handle of the cockpit plus an offset, tilted
const hand = async (h, part, off = [0, 0, 0], tiltX = 0, tiltZ = 0) => { for (let i = 0; i < 3; i++) { await p.evaluate(async ([h, part, off, tx, tz]) => {
  const c = window.__vrstar, d = window.__iwer.controllers[h], V = c.camera.position.constructor, g = c.rig.children.filter((o) => o.userData.hand).find((o) => (o.position.x > c.camera.position.x) === (h === 'right')) || null;
  window.__at = window.__at || {}; const want = window.__at[part] || (window.__at[part] = c.grab.cockpit.handle(part, new V()).clone());
  const e = c.camera.rotation.clone().set(tx * Math.PI / 180, 0, tz * Math.PI / 180), q = c.camera.quaternion.clone().setFromEuler(e); d.quaternion.set(q.x, q.y, q.z, q.w);
  const s = window.__space(h).position, w = want.clone().add(new V(...off)).sub(c.rig.position); d.position.set(d.position.x + w.x - s.x, d.position.y + w.y - s.y, d.position.z + w.z - s.z);
}, [h, part, off, tiltX, tiltZ]); await frames(3); } };
await p.evaluate(() => { const c = window.__vrstar, xr = c.renderer.xr, hs = [0, 1]; window.__space = (h) => { const i = hs.find((k) => { const s = xr.getSession().inputSources[k]; return s && s.handedness === h; }); return xr.getControllerGrip(i); }; });

// --- the screen, in the headset ---
await p.evaluate(() => window.__vrstar.controlsScreen.open()); await frames();
let s = await st(); ok(s.open && s.sel === 'hands' && /OFF$/.test(s.l.hands), 'CONTROLS opens on the Quest page, HANDS-ON FLYING off');
await tap('right', 'a-button'); s = await st(); ok(/ON$/.test(s.l.hands), 'A switches it on'); await shot('vr-controls');
await stick('left', 0, 1); await stick('left', 0, 0); await tap('right', 'a-button'); s = await st(); ok(s.picking === 'fire', 'A on FIRE asks for a button');
await tap('right', 'trigger'); s = await st(); ok(s.picking === 'fire', 'a trigger is not one of them'); await shot('vr-press');
await tap('left', 'x-button'); s = await st(); ok(!s.picking && s.is.fire === 'X' && s.is.boost === 'A', s.note);
await tap('right', 'a-button'); await tap('right', 'a-button'); s = await st(); ok(s.is.fire === 'A' && s.is.boost === 'X', 'and back');
await tap('right', 'b-button'); s = await st(); ok(!s.open, 'B closes it');

// --- a flight ---
await p.evaluate(() => window.__vrstar.openLobby()); await frames();
await p.waitForTimeout(700); for (let i = 0; i < 2; i++) { await stick('left', -1, 0); await stick('left', 0, 0); } await tap('right', 'a-button');   // two to the left of the first card: LAUNCH
await p.waitForFunction(() => window.__vrstar.game.state === 'playing', null, { timeout: 15000 }); await frames(10);
await p.evaluate(() => { const c = window.__vrstar; c.player.protect = 1e6; });
await hand('right', 'stick'); await hand('left', 'throttle'); s = await st(); ok(s.near && !s.stick, 'hand at the stick'); await shot('vr-near');
const thr = s.thr; await btn('right', 'trigger', 1); await btn('left', 'trigger', 1); s = await st();
ok(s.stick && s.throttle && !s.fire && !s.boost && Math.abs(s.pitch) < 0.01 && Math.abs(s.thr - thr) < 0.05, `both held, nothing jumps (throttle ${thr.toFixed(2)} > ${s.thr.toFixed(2)})`);
await hand('right', 'stick', [0.03, 0, 0.03], 15, -10); s = await st(); ok(s.pitch > 0.3 && s.yaw > 0.2, `stick back and right: pitch ${s.pitch.toFixed(2)} yaw ${s.yaw.toFixed(2)}`);
await hand('left', 'throttle', [0, 0, -0.1]); s = await st(); ok(s.thr > thr + 0.3, `throttle forward: ${s.thr.toFixed(2)}`); await shot('vr-held');
await btn('right', 'a-button', 1); s = await st(); ok(s.fire && s.stick, 'A fires while holding on'); await btn('right', 'a-button', 0);
await stick('left', 0.9, 0); s = await st(); ok(s.x > 0.5 && !s.roll, 'left thumbstick slides'); await stick('left', 0, 0);
await btn('right', 'squeeze', 1); s = await st(); ok(s.roll > 0.9, 'right grip rolls'); await btn('right', 'squeeze', 0);
await tap('right', 'thumbstick'); s = await st(); ok(!s.paused, 'a quick right stick click does not pause'); await holdClick(); s = await st(); ok(s.paused && !s.stick, 'holding it pauses, and lets go'); await tap('right', 'thumbstick'); s = await st(); ok(!s.paused, 'and resumes');
await btn('right', 'trigger', 0); await btn('left', 'trigger', 0); const t1 = (await st()).thr; await frames(20); s = await st(); ok(s.pitch === 0 && s.yaw === 0 && s.thr === t1, 'let go: the stick centres, the throttle stays');
ok(!errs.length, `no page errors ${errs.slice(0, 3)}`);
await b.close(); process.exit(fails ? 1 : 0);
