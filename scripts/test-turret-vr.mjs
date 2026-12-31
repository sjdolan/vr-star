// Turret seats on an emulated Quest 3 (IWER, set up as in test-quest-emu.mjs): the gun always gets to where you point (or as near as its arc
// allows), wherever it was before; the seat looks straight out from the hull; the stick turns it; menus come up in front of it.
// node scripts/test-turret-vr.mjs [ship=corvette] [outdir for pictures]   Needs vite on :5199, PW_PATH and /tmp/iw/iwer.js.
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
await p.evaluate(() => { window.__vrstar.player.hit = () => {}; });
const ids = await p.evaluate(() => window.__vrstar.turrets.turrets.map((t) => t.id));
for (const id of ids) {
  await p.waitForFunction((id) => window.__vrstar.seats.go(id), id); await p.waitForFunction((id) => window.__vrstar.seats.current === id, id);
  await p.evaluate(() => { window.__show = true; }); await frames(4); await p.evaluate(() => { window.__show = false; });   // (three.js only reads the headset's place when it draws)
  const s = await p.evaluate(async () => {
    const c = window.__vrstar, S = c.seats, t = S.gunner, V = c.ship.position.constructor, Q = c.ship.quaternion.constructor, { turretAllows } = await import('/src/weapons/turrets.js');
    const head = c.camera.getWorldPosition(new V()), hq = c.camera.getWorldQuaternion(new Q());
    c.ship.worldToLocal(head); hq.premultiply(c.ship.quaternion.clone().invert());
    const look = new V(0, 0, -1).applyQuaternion(hq);
    // where the gun ends up for 400 random directions, one after another, against a search of the whole sky
    const sky = []; for (let i = 0; i < 40000; i++) { const y = 1 - 2 * (i + 0.5) / 40000, a = i * 2.399963, r = Math.sqrt(1 - y * y), d = new V(Math.cos(a) * r, y, Math.sin(a) * r); if (turretAllows(t, d)) sky.push(d); }
    const want = new V(), fake = { pointer: (o) => o.copy(want), pulse() {} }, no = { seatTurn: 0 };
    let worst = 0, stuck = 0, slow = 0, bad = 0, maxStep = 0; const prev = new V();
    for (let k = 0; k < 400; k++) {
      want.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      let n = 0; for (; n < 400; n++) { prev.copy(t.aim); S.update(1 / 90, no, true, fake); const st = prev.angleTo(t.aim); maxStep = Math.max(maxStep, st); if (st < 1e-5) break; }
      let best = 9; for (const d of sky) best = Math.min(best, 1 - d.dot(want));
      const off = (t.aim.angleTo(want) - Math.acos(1 - best)) * 180 / Math.PI;
      worst = Math.max(worst, off); if (off > 5.5) stuck++;   // (it may keep to an edge that is up to 5 degrees further: turretArc.js KEEP)
      if (n >= 400) slow++; if (!turretAllows(t, t.aim) && !sky.some((d) => d.dot(t.aim) > 0.9998)) bad++;   // (on the edge itself, give or take a rounding)
    }
    const t0 = performance.now(); want.copy(t.U).negate(); for (let i = 0; i < 200; i++) { want.x += 0.001; S.update(1 / 90, no, true, fake); } const ms = (performance.now() - t0) / 200;
    return { head: head.distanceTo(new V(c.CONFIG.seat.x, c.CONFIG.seat.y, c.CONFIG.seat.z)), lean: 90 - look.angleTo(t.U) * 180 / Math.PI, allowed: turretAllows(t, look), worst, stuck, slow, bad, maxStep: maxStep * 180 / Math.PI, ms, reach: sky.length / 400 };
  });
  ok(s.head < 0.05 && s.lean > 89 && s.allowed, `${id}: you look ${s.lean.toFixed(0)} degrees out from the hull, at a place the gun can reach (it covers ${s.reach.toFixed(0)}% of the sky)`);
  ok(!s.stuck && !s.slow && !s.bad, `${id}: 400 random swings all end as near as the arc allows (worst ${s.worst.toFixed(1)} degrees off; ${s.stuck} stuck, ${s.slow} never settle, ${s.bad} in a blind spot; ${s.ms.toFixed(2)} ms a frame at the edge)`);
  const lvl = await p.evaluate(() => {   // a gun at each side of you, pointing where you aim, and the shots leave from their muzzles
    const c = window.__vrstar, t = c.seats.gunner, V = c.ship.position.constructor; c.ship.updateMatrixWorld(true);
    const S = c.CONFIG.turrets.sideGuns, at = [0, 1].map((i) => t.guns.worldToLocal(c.seats.muzzle(i, new V()))), aim = new V(0, 0, -1).applyQuaternion(t.guns.quaternion);
    return { aim: aim.angleTo(t.aim), off: Math.max(...at.map((m, i) => m.distanceTo(new V((i ? 1 : -1) * S.x, -S.drop, -S.muzzle)))), shown: t.guns.visible && !t.pitchGroup.visible };
  });
  ok(lvl.aim < 0.01 && lvl.off < 0.01 && lvl.shown, `${id}: a gun at each side of you points where you aim (${JSON.stringify(lvl)})`);
  // the real controller
  const aimed = () => p.evaluate(() => { const c = window.__vrstar, V = c.ship.position.constructor, Q = c.ship.quaternion.constructor; const d = new V(0, 0, -1).applyQuaternion(window.__iwer.controllers.right.quaternion).applyQuaternion(c.rig.quaternion);
    const viewUp = new V(0, 1, 0).applyQuaternion(c.view.quaternion).applyQuaternion(new Q().copy(c.CONFIG.seat.q).invert()); return { off: d.angleTo(c.seats.gunner.aim) * 180 / Math.PI, edge: c.seats.atEdge, up: viewUp.y }; });
  await turn('hand', 0, 0); await p.waitForTimeout(1300); await frames(30); let a = await aimed(); ok(a.off < 1 && !a.edge && a.up > 0.98, `${id}: pointing straight ahead aims straight ahead, head-up display upright (${JSON.stringify(a)})`);
  await shot(id + '-ahead');
  await turn('hand', 0, -70); await turn('head', 0, -25); await p.waitForTimeout(900); await frames(10); await shot(id + '-down');
  await turn('head', 0, 0); await turn('hand', 0, 0);
  const q0 = await p.evaluate(() => window.__vrstar.CONFIG.seat.q.toArray());
  await stick('right', 1, 0); await frames(10); await stick('right', 0, 0);
  const tr = await p.evaluate((q0) => { const c = window.__vrstar, Q = c.ship.quaternion.constructor, V = c.ship.position.constructor, q = new Q().fromArray(q0), h = c.ship.worldToLocal(c.camera.getWorldPosition(new V())); const f = new V(0, 0, -1).applyQuaternion(c.CONFIG.seat.q).applyQuaternion(q.clone().invert()); return { right: f.x, head: h.distanceTo(new V(c.CONFIG.seat.x, c.CONFIG.seat.y, c.CONFIG.seat.z)), rig: c.rig.quaternion.angleTo(c.CONFIG.seat.q) }; }, q0);
  ok(tr.right > 0.3 && tr.head < 0.05 && tr.rig < 0.01, `${id}: one push of the stick turns the seat one step to the right, your head stays put (${JSON.stringify(tr)})`);
  await shot(id + '-turned');
  await stick('right', -1, 0); await stick('right', 0, 0);
}
// the pause menu
await btn('right', 'thumbstick', 1); await p.waitForFunction(() => window.__vrstar.paused, null, { timeout: 15000 }); await btn('right', 'thumbstick', 0); await frames(6);   // (held)
const m = await p.evaluate(() => { const c = window.__vrstar, V = c.ship.position.constructor; c.ship.updateMatrixWorld(true); const seen = []; c.ship.traverse((o) => { if (o.renderOrder === 5000 && o.visible && o.isMesh) seen.push(-c.camera.worldToLocal(o.getWorldPosition(new V())).normalize().z); }); return Math.max(...seen); });
ok(m > 0.98, `the pause menu comes up in front of the seat (${m})`); await shot('pause');
ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | '));
await b.close(); console.log(fails ? `${fails} FAILED` : 'all good'); process.exit(fails ? 1 : 0);
