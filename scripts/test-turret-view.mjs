// How much of what each turret can reach you can see from its seat (emulated Quest, set up as in test-turret-vr.mjs): rays from your head through
// every direction in the gun's arc, against the solid parts of the gunner's cockpit and of the ship. The cockpit and barrels may hide 12% at most, and 3% within 40 degrees of straight ahead. (Your own ship hides some too: most for the corvette's top turret, 9%.)
// node scripts/test-turret-view.mjs [ship=corvette] [outdir for pictures]   Needs vite on :5199, PW_PATH and /tmp/iw/iwer.js.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PW.default || PW;
const ship = process.argv[2] || 'corvette', out = process.argv[3]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 900, height: 700 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
await p.addInitScript((ship) => { localStorage.clear(); localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship, team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(8).fill(0).map(() => ({ on: false, ship: 'talon', team: 2 }))] })); }, ship);
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.seats && window.__vrstar.game);
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render.bind(c.renderer); c.renderer.render = () => { window.__frames = (window.__frames || 0) + 1; if (window.__show) window.__draw(c.scene, c.camera); };   // (drawn only for the pictures)
  window.__iwer.controllers.right.quaternion.set(Math.SQRT1_2, 0, 0, Math.SQRT1_2); });
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr);
const frames = (n = 4) => p.evaluate((n) => new Promise((r) => { const to = window.__frames + n, t = setInterval(() => { if (window.__frames >= to) { clearInterval(t); r(); } }, 5); }), n);
const btn = async (h, id, v) => { await p.evaluate(([h, id, v]) => window.__iwer.controllers[h].updateButtonValue(id, v), [h, id, v]); await frames(); };
const stick = async (h, x, y) => { await p.evaluate(([h, x, y]) => window.__iwer.controllers[h].updateAxes('thumbstick', x, y), [h, x, y]); await frames(); };
// turn a device: yaw (left +) and pitch (up +) in degrees
const turn = (what, yaw, pitch) => p.evaluate(([what, yaw, pitch]) => { const d = window.__iwer, o = what === 'head' ? d : d.controllers.right, y = yaw * Math.PI / 360, x = pitch * Math.PI / 360; o.quaternion.set(Math.sin(x) * Math.cos(y), Math.cos(x) * Math.sin(y), -Math.sin(x) * Math.sin(y), Math.cos(x) * Math.cos(y)); }, [what, yaw, pitch]);
const shot = async (n) => { if (!out) return; await p.evaluate(() => { window.__show = true; }); await frames(2); await p.screenshot({ path: `${out}/${ship}-${n}.png` }); await p.evaluate(() => { window.__show = false; }); };
await p.evaluate(() => window.__vrstar.openLobby()); await frames(); await p.waitForTimeout(700); for (let i = 0; i < 2; i++) { await stick('left', -1, 0); await stick('left', 0, 0); } await btn('right', 'a-button', 1); await btn('right', 'a-button', 0);
await p.waitForFunction(() => window.__vrstar.game.state === 'playing' && window.__vrstar.match.phase === 'alive', null, { timeout: 25000 });
const ids = await p.evaluate(() => window.__vrstar.turrets.turrets.map((t) => t.id));
for (const id of ids) {
  await p.waitForFunction((id) => window.__vrstar.seats.go(id), id); await p.waitForFunction((id) => window.__vrstar.seats.current === id, id);
  await p.evaluate(() => { window.__show = true; }); await frames(4); await p.evaluate(() => { window.__show = false; });   // (three.js only reads the headset's place when it draws)
  await turn('hand', 0, 0); await p.waitForTimeout(1000); await frames(10);   // aim straight ahead
  const r = await p.evaluate(async () => {
    const c = window.__vrstar, t = c.seats.gunner, V = c.ship.position.constructor, { turretAllows } = await import('/src/weapons/turrets.js'), { Raycaster } = await import('/node_modules/.vite/deps/three.js');
    c.ship.updateMatrixWorld(true);
    const seat = c.CONFIG.seat, eye = new V(seat.x, seat.y, seat.z), back = seat.q.clone().invert(), from = c.ship.localToWorld(eye), ray = new Raycaster(); ray.near = 0.02; ray.far = 60;
    const solid = (o, l = []) => { if (o.visible) { if (o.isMesh && !o.material.transparent && !o.userData.noInk && !/ink|outline/i.test(o.name)) l.push(o); o.children.forEach((k) => solid(k, l)); } return l; };
    const pod = solid(c.seats.pod), guns = solid(t.guns), rest = solid(c.ship).filter((o) => !pod.includes(o) && !guns.includes(o));
    const n = { all: 0, pod: 0, guns: 0, ship: 0, ahead: 0, aheadClear: 0 }, N = 2000;
    for (let i = 0; i < N; i++) {
      const y = 1 - 2 * (i + 0.5) / N, a = i * 2.399963, h = Math.sqrt(1 - y * y), d = new V(Math.cos(a) * h, y, Math.sin(a) * h); if (!turretAllows(t, d)) continue;
      const ahead = -d.clone().applyQuaternion(back).z > Math.cos(40 * Math.PI / 180); n.all++; if (ahead) n.ahead++;
      ray.set(from, d.applyQuaternion(c.ship.quaternion));
      const by = [['pod', pod], ['guns', guns], ['ship', rest]].find(([, l]) => ray.intersectObjects(l, false).length); if (by) n[by[0]]++; else if (ahead) n.aheadClear++;
    }
    const pc = (x, y = n.all) => Math.round(1000 * x / y) / 10;
    return { clear: pc(n.all - n.pod - n.guns - n.ship), ahead: pc(n.aheadClear, n.ahead), pod: pc(n.pod), guns: pc(n.guns), ship: pc(n.ship) };
  });
  ok(r.pod + r.guns <= 12 && r.ahead >= 97, `${id}: ${r.clear}% of the arc is clear, ${r.ahead}% near straight ahead (hidden by the cockpit ${r.pod}%, the barrels ${r.guns}%, the ship ${r.ship}%)`);
  if (out) { await shot(id + '-ahead'); await turn('head', 0, -45); await shot(id + '-down'); await turn('head', -80, 0); await shot(id + '-right'); await turn('head', 0, 0); await turn('hand', -50, 10); await p.waitForTimeout(900); await shot(id + '-aside'); await turn('hand', 0, 0); await turn('head', 0, 0); }
}
ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | '));
await b.close(); console.log(fails ? `${fails} FAILED` : 'all good'); process.exit(fails ? 1 : 0);
