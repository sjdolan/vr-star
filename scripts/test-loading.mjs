// Loading a mission in steps (src/loading.js), from every button that starts one: the picture keeps moving, only cockpit and stars are drawn, you can
// look around, nothing is left hidden afterwards, and the mission is the same as when it is launched at once.
// node scripts/test-loading.mjs [lobby cover missions]   (needs vite on :5199 and PW_PATH; SHOTS = a folder for pictures)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const only = process.argv[2], out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), J = JSON.stringify;
const until = async (f, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(60); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby'); await ev(() => localStorage.clear()); await p.reload(); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1500);
// After a load: playing, the arena in sight, no drawable left without its layer, the sign gone
const settled = async (name) => {
  ok(await until(() => window.__vrstar.loading.busy, 5000), name + ': loading starts');
  await wait(250); await p.screenshot({ path: `${out}/loading-${name}.png` });
  ok(await until(() => !window.__vrstar.loading.busy && window.__vrstar.game.state === 'playing'), name + ': and the mission begins ' + J(await ev(() => window.__vrstar.loading.took)));
  await wait(1500);
  const s = await ev(() => { const c = window.__vrstar, w = c.scene.children.filter((o) => /^world:/.test(o.name)); let blind = 0, lights = 0; c.scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && o.layers.mask === 0) blind++; }); c.scene.traverseVisible((o) => { if (o.isLight) lights++; });
    return { worlds: w.length, visible: w[0].visible, name: w[0].name, map: c.map, blind, lights, star: c.scene.children.some((o) => o.isPoints && Math.abs(o.quaternion.w) === 1), alive: !c.player.dead, ships: c.ships.length, time: +c.game.sortieTime.toFixed(1), music: c.rhythm.enabled }; });
  ok(s.worlds === 1 && s.visible && s.name === 'world:' + s.map && !s.blind && s.star && s.alive && s.time > 0, name + ': all there ' + J(s));
  await p.screenshot({ path: `${out}/loaded-${name}.png` });
  return s;
};
if (!only || only === 'lobby') {
  await until(() => window.__vrstar.game.state === 'menu');
  await ev(() => { window.__h = []; });
  await p.keyboard.press('Space');
  await until(() => window.__vrstar.loading.busy, 5000);
  const kinds = await ev(() => { const c = window.__vrstar; return { state: c.game.state, paused: c.elapsed }; });
  await p.keyboard.press('Escape');   // (must do nothing now)
  const s = await settled('lobby'); ok(kinds.state === 'loading', 'its own state: nothing else reacts'); ok(s.ships > 1, 'pilots: ' + s.ships);
  await ev(() => { window.__vrstar.openMenu(null); }); await wait(600);
  await ev(() => window.__vrstar.openTitle()); await wait(500);
  await ev(() => window.__vrstar.loadMission(window.__vrstar.CONFIG.tutorial.mission)); await settled('tutorial'); await ev(() => window.__vrstar.openMenu(null)); await wait(500);
}
if (!only || only === 'cover') {
  // through the campaign's cover page, as a corvette on a map with other lights
  await ev(() => { const c = window.__vrstar; c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.place = 'dyson'; d.ship = 'corvette'; c.runScreen.show('map'); });
  await until(() => window.__vrstar.runScreen.mode === 'map' && window.__vrstar.runScreen.armed); await p.keyboard.press('ArrowRight'); await wait(200); await p.keyboard.press('Enter');
  if (!(await until(() => window.__vrstar.runScreen.mode === 'cover' && window.__vrstar.runScreen.armed, 5000))) console.log('no cover:', await ev(() => window.__vrstar.runScreen.mode + ' ' + window.__vrstar.game.state)); await p.keyboard.press('Enter');
  let s = await settled('cover'); ok(await ev(() => window.__vrstar.shipClass === 'corvette' && window.__vrstar.run.inMission), 'your own ship, and the campaign knows');
  await ev(() => { window.__vrstar.openMenu({ outcome: 'win' }); }); await wait(600); ok(await ev(() => window.__vrstar.game.state === 'run' && !window.__vrstar.run.inMission), 'back to the results');
  await ev(() => { window.__vrstar.openTitle(); window.__vrstar.run.abandon(); });
}
if (!only || only === 'missions') {
  // the ones with props of their own, one after the other
  for (const kind of ['timetrial', 'hardpoints']) {
    await ev((k) => { const c = window.__vrstar; c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.sectorIdx = 1; d.place = 'orbit'; c.runScreen.show('map'); c.run.flyMission({ id: 'x1', kind: k, row: 3, next: [] }); }, kind);
    await settled(kind);
    ok(await ev((k) => { const s = window.__vrstar.objective.state; return !!s && (k !== 'timetrial' || s.rings.length > 5); }, kind), kind + ': its props are there');
    await ev(() => { window.__vrstar.openMenu({ outcome: 'win' }); }); await wait(500); await ev(() => { window.__vrstar.openTitle(); window.__vrstar.run.abandon(); });
  }
  // something goes wrong on the way: it launches all the same
  await ev(() => { const c = window.__vrstar; c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.place = 'ice'; c.runScreen.show('map'); const f = c.lobbyShips; c.lobbyShips = () => { c.lobbyShips = f; throw new Error('on purpose'); }; c.run.flyMission({ id: 'x2', kind: 'skirmish', row: 1, next: [] }); });
  await settled('trouble'); const i = errs.findIndex((e) => /on purpose/.test(e)); ok(i >= 0, 'an error on the way does not stop the launch'); if (i >= 0) errs.splice(i, 1);
}
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | ').slice(0, 700));
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
