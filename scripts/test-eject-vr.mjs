// The ejector seat in an emulated Quest 3 (IWER, set up as in test-quest-emu.mjs): the handle, then the choices out in space.
//   node scripts/test-eject-vr.mjs [outdir for pictures]   Needs vite on :5199 and /tmp/iw/iwer.js.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.addInitScript(() => { const s = (ship, team, on = true) => ({ on, ship, team, pilot: 'ace' }); localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [s('talon', 1), s('kestrel', 1), s('talon', 2), ...Array(7).fill(s('talon', 2, false))] })); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.eject);
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render.bind(c.renderer); c.renderer.render = () => { window.__frames = (window.__frames || 0) + 1; if (window.__show) window.__draw(c.scene, c.camera); }; });
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr);
const frames = (n = 4) => p.evaluate((n) => new Promise((r) => { const to = window.__frames + n, t = setInterval(() => { if (window.__frames >= to) { clearInterval(t); r(); } }, 5); }), n);
const btn = async (h, id, v) => { await p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonValue(id, v), [h, id, v]); await frames(); };
const stick = async (h, x, y) => { await p.evaluate(([h, x, y]) => window.__iwer.controllers[h].updateAxes('thumbstick', x, y), [h, x, y]); await frames(); };
const shot = async (n) => { if (!out) return; await p.evaluate(() => { window.__show = true; }); await frames(2); await p.screenshot({ path: `${out}/${n}.png` }); await p.evaluate(() => { window.__show = false; }); };
const st = () => p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, pull: c.eject.pull, phase: c.eject.phase, want: c.eject.want, sel: c.eject.sel, adrift: c.player.adrift, roll: c.controls.roll, x: c.controls.thrustX, y: c.ship.quaternion.toArray() }; });
await p.evaluate(() => { const xr = window.__vrstar.renderer.xr; window.__space = (h) => xr.getControllerGrip([0, 1].find((k) => { const s = xr.getSession().inputSources[k]; return s && s.handedness === h; })); });
// a hand this far from the handle (metres, seen from the seat)
const hand = async (h, off) => { for (let i = 0; i < 3; i++) { await p.evaluate(([h, off]) => {
  const c = window.__vrstar, d = window.__iwer.controllers[h], V = c.ship.position.constructor, S = c.CONFIG.seat, s = window.__space(h).position;
  const want = new V(0, 0.35, -0.36).add(new V(...off)); if (S.q) want.applyQuaternion(S.q); want.add(new V(S.x, S.y, S.z)).sub(c.rig.position).applyQuaternion(c.rig.quaternion.clone().invert());
  d.position.set(d.position.x + want.x - s.x, d.position.y + want.y - s.y, d.position.z + want.z - s.z);
}, [h, off]); await frames(3); } };
const fresh = async () => { await p.evaluate(() => { const c = window.__vrstar; c.launchMission(null); c.CONFIG.enemy.fireRange = 0; for (const f of c.fighters.all) f.hit = () => {}; }); await frames(20); };
await fresh(); let s = await st(); ok(s.state === 'playing', 'flying');
await hand('left', [-0.25, 0.1, 0]); await btn('left', 'squeeze', 1); s = await st(); ok(s.x < -0.5, 'the left grip slides, as ever'); await hand('left', [0, 0, 0]); await hand('left', [0, -0.25, 0]); s = await st(); ok(!s.pull && !s.adrift, 'a hand already closed that passes the handle does nothing'); await btn('left', 'squeeze', 0);
await hand('right', [0.03, 0.02, 0]);
await p.evaluate(() => { const d = window.__iwer, a = 0.6 / 2; d.quaternion.set(Math.sin(a), 0, 0, Math.cos(a)); }); await frames(); await shot('handle');
await hand('right', [0.03, 0.02, 0]); await btn('right', 'squeeze', 1); await hand('right', [0.03, -0.06, 0]); s = await st(); ok(s.pull > 0.4 && s.pull < 0.6 && !s.x && !s.adrift, `half way: ${s.pull.toFixed(2)}, and the ship does not slide`); await shot('pulling');
await btn('right', 'squeeze', 0); s = await st(); ok(!s.pull && !s.adrift, 'let go: it drops back');
await hand('right', [0, 0, 0]); await btn('right', 'squeeze', 1); await hand('right', [0, -0.2, 0]); await btn('right', 'squeeze', 0); s = await st(); ok(s.adrift, 'all the way: out');
await p.evaluate(() => window.__iwer.quaternion.set(0, 0, 0, 1)); await p.waitForFunction(() => window.__vrstar.eject.phase === 'out'); await p.waitForTimeout(1200); await shot('adrift');
await p.evaluate(() => { const a = -0.85 / 2; window.__iwer.quaternion.set(Math.sin(a), 0, 0, Math.cos(a)); }); await frames(); await shot('adrift-down');
await p.evaluate(() => window.__iwer.quaternion.set(0, 0, 0, 1));
const y = (await st()).y; await stick('right', 1, 0); const y1 = (await st()).y; await frames(10); s = await st(); const turn = (a, b2) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((k, x, i) => k + x * b2[i], 0)))); ok(Math.abs(turn(y, y1) - Math.PI / 6) < 0.01 && turn(s.y, y1) < 1e-3, 'the right stick turns the seat one step'); await stick('right', 0, 0);
s = await st(); await stick('left', -1, 0); await stick('left', 0, 0); const s2 = await st(); ok(s.sel === 1 && s2.sel === 0, 'the left stick chooses'); await stick('left', 1, 0); await stick('left', 0, 0);
await p.evaluate(() => { const c = window.__iwer.controllers.right; c.quaternion.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2); }); await frames();   // (pointing away from the panel)
await btn('right', 'a-button', 1); await btn('right', 'a-button', 0); s = await st(); ok(s.want === 'help', 'A: help me');
await p.evaluate(() => { const c = window.__vrstar, f = c.eject.helper; f.position.copy(c.ship.position).x += 160; }); await p.waitForFunction(() => !window.__vrstar.player.adrift, null, { timeout: 30000 });
await frames(5); s = await p.evaluate(() => ({ cls: window.__vrstar.shipClass, dead: window.__vrstar.player.dead })); ok(s.cls === 'kestrel' && !s.dead, 'fetched'); await p.waitForTimeout(1200); await shot('fetched');
// the turret seat of a corvette has the handle too
await p.evaluate(() => { const c = window.__vrstar; c.classes.apply('corvette'); c.seats.go('dorsal'); }); await p.waitForFunction(() => window.__vrstar.seats.current === 'dorsal'); await p.waitForTimeout(700);
await p.evaluate(() => { const a = 0.6 / 2; window.__iwer.quaternion.set(Math.sin(a), 0, 0, Math.cos(a)); }); await frames(30); await shot('turret-handle'); await p.evaluate(() => window.__iwer.quaternion.set(0, 0, 0, 1)); await frames();
await hand('left', [0, 0, 0]); await btn('left', 'squeeze', 1); await hand('left', [0, -0.2, 0]); s = await st(); ok(s.adrift, 'and it works there');
// what it hangs from reaches the roof in every ship and seat
const posts = await p.evaluate(async () => {
  const c = window.__vrstar, out = [], wait = (n) => new Promise((r) => { const to = window.__frames + n, t = setInterval(() => { if (window.__frames >= to) { clearInterval(t); r(); } }, 5); });
  c.launchMission(null); await wait(20);
  for (const [cls, fac, seats] of [['talon'], ['kestrel'], ['bassdrop'], ['talon', 'choir'], ['kestrel', 'syndicate'], ['bassdrop', 'authority'], ['corvette', null, ['dorsal', 'ventral']], ['corvette', 'choir', ['dorsal']], ['lance', null, [1]], ['lance', 'choir', [1]], ['bastion', null, [1, 4]]]) {
    c.seats.reset(); c.classes.apply(cls, fac || null); await wait(4); out.push([cls, fac, 'pilot', c.eject.post.visible ? +c.eject.post.scale.y.toFixed(3) : 0, +(c.eject.post.rotation.x * -57.3).toFixed(0)]);
    for (const s of seats || []) { const id = typeof s === 'string' ? s : c.turrets.turrets[s - 1].id; c.seats.go(id); for (let k = 0; k < 60 && c.seats.current !== id; k++) await wait(2); await wait(4); out.push([cls, fac, c.seats.current, c.eject.post.visible ? +c.eject.post.scale.y.toFixed(3) : 0, +(c.eject.post.rotation.x * -57.3).toFixed(0)]); }
  } return out; });
ok(posts.length === 18 && posts.every((x) => x[3] !== 0.132 && x[3] < 1.7), 'it hangs from the roof in every ship and seat: ' + posts.map((x) => x.filter((y) => y !== null && y !== undefined).join(' ')).join(', '));
if (out) { await p.evaluate(() => { const a = 0.6 / 2; window.__iwer.quaternion.set(Math.sin(a), 0, 0, Math.cos(a)); }); await frames(); await shot('flank'); await p.evaluate(() => { const c = window.__vrstar; c.seats.reset(); c.classes.apply('corvette'); }); await frames(4); await p.evaluate(() => window.__vrstar.seats.go('ventral')); await p.waitForFunction(() => window.__vrstar.seats.current === 'ventral'); await p.waitForTimeout(900); await shot('ventral'); await p.evaluate(() => window.__iwer.quaternion.set(0, 0, 0, 1)); }
// the last step of the tutorial
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.tutorial.fetchedReadSeconds = 3; c.launchMission(c.CONFIG.tutorial.mission); }); await frames(20);
const pullOut = async () => { await btn('left', 'squeeze', 0); await hand('left', [0, 0, 0]); await btn('left', 'squeeze', 1); await hand('left', [0, -0.2, 0]); await btn('left', 'squeeze', 0); };
await pullOut(); s = await st(); ok(!s.adrift, 'tutorial: the handle does nothing in the other steps');
await p.evaluate(() => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.team !== c.player.team) f.held = null; c.objective.tutorial.goTo('eject'); }); await frames(20); await shot('lesson-1');
await pullOut(); s = await st(); ok(s.adrift, 'tutorial: the handle gets you out'); await p.waitForFunction(() => window.__vrstar.eject.phase === 'out'); await p.waitForTimeout(1200); await shot('lesson-2');
s = await p.evaluate(() => { const e = window.__vrstar.eject, ids = e.choices().map((c) => c.id).join(); e.choose('quit'); e.choose('quit'); e.choose('wait'); const r = { ids, phase: e.phase, want: e.want }; e.air = 0.001; return r; });
ok(s.ids === 'quit,wait,help' && s.phase === 'out' && !s.want, 'tutorial: exit and wait only tell you to try HELP ME'); await frames(10);
s = await p.evaluate(() => ({ air: window.__vrstar.eject.air, phase: window.__vrstar.eject.phase })); ok(s.air > 80 && s.phase === 'out', 'tutorial: the air never runs out');
for (let i = 0; i < 2; i++) { await stick('left', 1, 0); await stick('left', 0, 0); } await btn('right', 'a-button', 1); await btn('right', 'a-button', 0); s = await st(); ok(s.want === 'help', 'tutorial: HELP ME'); await shot('lesson-3');
await p.waitForFunction(() => !window.__vrstar.player.adrift, null, { timeout: 60000 }); await p.waitForTimeout(1500); await shot('lesson-4');
await p.waitForFunction(() => window.__vrstar.match.over || window.__vrstar.game.state !== 'playing', null, { timeout: 20000 }); s = await p.evaluate(() => (window.__vrstar.match.result || {}).outcome); ok(s === 'win', 'tutorial: fetched, and the lesson is over');
ok(!errs.length, `no page errors ${errs.slice(0, 3)}`);
await b.close(); process.exit(fails ? 1 : 0);
