// The combo (CONFIG.rhythm.combo) in a real mission on a hand-cranked clock: what builds it, what it pays, what it does to the song.
// node scripts/test-combo.mjs [outdir for pictures]   (vite :5199 or URL=; PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => {
  let now = 1000, q = [];
  performance.now = () => now;
  window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.__step = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(); now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once');
await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG, null, { timeout: 60000 });
const ev = (f, a) => p.evaluate(f, a);
await ev(() => {
  const c = window.__vrstar, V = c.ship.position.constructor; c.CONFIG.audio.enabled = false; c.CONFIG.eject.lastChance = 0;
  window.__render = c.renderer.render; c.renderer.render = () => {}; window.__step(30);
  window.__begin = (kind, relics = []) => {
    if (c.run.inMission) { c.openMenu(null); window.__step(20); }
    c.run.newRun(); const d = c.run.data; d.pending = null; d.story = []; d.muster = false; for (const r of relics) c.run.giveRelic(r);
    c.run.startMission({ id: 't', kind, row: 0, next: [] });
    window.__step(60); for (let i = 0; i < 600 && !c.rhythm.started; i++) window.__step(1);
    c.solids.segmentHit = () => -1; c.CONFIG.weapons.gimbal.enabled = false;
  };
  window.__beat = () => { const k = c.rhythm.clock(); return (k.m - k.t0) / k.spb; };
  window.__bar = () => Math.ceil(window.__beat() / 4) * 4 + 4;
  window.__foes = () => c.ships.filter((s) => s !== c.player && s.team !== c.player.team && !s.dead);
  // the first foe is held `z` metres ahead (or behind, z < 0), healed; nobody can hurt you
  window.__at = 200;
  window.__hold = () => { const d = c.player.defenses; d.shield = d.maxShield; d.hull = d.maxHull; window.__foes().forEach((f, i) => { const e = f.defenses; e.shield = e.maxShield; e.hull = e.maxHull; f.position.copy(c.ship.localToWorld(new V(i ? 4000 : 0, 0, i ? 0 : -window.__at))); }); };
  // press fire at these beats, then let the last bolts land; returns the combo after it
  window.__press = (beats) => {
    const todo = beats.flatMap((x) => [[x, 'keydown'], [x + 0.15, 'keyup']]);
    while (todo.length) window.__step(1, () => { window.__hold(); while (todo.length && window.__beat() >= todo[0][0]) window.dispatchEvent(new KeyboardEvent(todo.shift()[1], { code: 'KeyF', key: 'f' })); });
    window.__step(50, window.__hold); return [c.rhythm.combo, c.rhythm.comboStep];
  };
  window.__on = (n, late = 0.02) => { const q = window.__bar(); return Array.from({ length: n }, (_, i) => q + i + late); };
});
let r = await ev(() => { const o = {}, c = window.__vrstar; window.__begin('patrol'); const hits = window.__hits = []; c.entities.on('hit', (e) => hits.push(e.damage));
  o.hit = window.__press(window.__on(3)); window.__at = -300; o.wide = window.__press(window.__on(3)); window.__at = 200; o.more = window.__press(window.__on(1));
  const m0 = c.run.mission.money, h0 = c.run.mission.perfect; o.pay1 = (window.__press(window.__on(2)), (c.run.mission.money - m0) / (c.run.mission.perfect - h0));
  o.up = window.__press(window.__on(6)); const m1 = c.run.mission.money, h1 = c.run.mission.perfect; window.__press(window.__on(2)); o.pay2 = (c.run.mission.money - m1) / (c.run.mission.perfect - h1);
  const g = window.__bar(); o.miss = window.__press([g + 0.5]); return o; });
ok(r.hit.join() === '3,0', '3 shots that hit: combo 3 (a shot is two bolts, and counts once) ' + r.hit);
ok(r.wide.join() === '3,0', 'shots on the beat that hit nothing leave it alone ' + r.wide);
ok(r.more.join() === '4,1', 'the 4th hit reaches step 1 ' + r.more);
ok(r.up.join() === '12,2', 'step 2 at 10 ' + r.up);
ok(Math.abs(r.pay2 / r.pay1 - 1.25 / 1.1) < 1e-6, 'credits per hit: ' + r.pay1.toFixed(2) + ' at step 1, ' + r.pay2.toFixed(2) + ' at step 2');
r.dmg = await ev(() => { const h = window.__hits; return [h[0], h[h.length - 1]]; });
ok(Math.abs(r.dmg[1] / r.dmg[0] - 1.1) < 1e-6, 'damage: 10% more at step 2 ' + r.dmg);
ok(r.miss.join() === '4,1', 'a press off the beat: one step down ' + r.miss);
r = await ev(() => { const o = {}, c = window.__vrstar; o.top = window.__press(window.__on(18)); c.player.dead = true; window.__step(2); c.player.dead = false; o.dead = [c.rhythm.combo, c.rhythm.comboStep]; return o; });
ok(r.top.join() === '22,3' && r.dead.join() === '0,0', 'the top step, and nothing left after your ship is lost ' + JSON.stringify(r));
r = await ev(() => { window.__begin('patrol', ['thedrop']); const q = window.__bar(), c = window.__vrstar, k = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyF', key: 'f' })); const todo = [[q + 1.02, 'keydown'], [q + 4.02, 'keyup']];
  while (todo.length) window.__step(1, () => { window.__hold(); if (window.__beat() >= todo[0][0]) k(todo.shift()[1]); }); window.__step(50, window.__hold); return c.rhythm.combo; });
ok(r === 2, 'The Drop counts as one hit ' + r);
r = await ev(() => { const c = window.__vrstar, D = Object.getOwnPropertyDescriptor(c.mix, 'triggerNow'); window.__begin('patrol'); window.__press(window.__on(5)); Object.defineProperty(c.mix, 'triggerNow', { configurable: true, get: () => 'loose' }); const q = window.__bar(), res = window.__press([q + 0.5]); Object.defineProperty(c.mix, 'triggerNow', D); return res; });
ok(r.join() === '0,0', 'Cacophony: a shot off the beat hits, but costs a step ' + r);
r = await ev(() => { const c = window.__vrstar; window.__begin('timetrial'); const o = [c.rhythm.combo]; window.__press(window.__on(2)); o.push(c.rhythm.combo); return o; });
ok(r.join() === '0,0', 'rings: shots into empty space do nothing');
r = await ev(() => { const c = window.__vrstar, cur = c.objective.state; const R = cur.rings[cur.next]; const n = new R.normal.constructor().copy(R.normal); const side = Math.sign(c.ship.position.clone().sub(R.pos).dot(n)) || 1;
  const q = window.__bar(); while (window.__beat() < q - 0.3) window.__step(1); c.ship.position.copy(R.pos).addScaledVector(n, side * 2); window.__step(1); c.ship.position.copy(R.pos).addScaledVector(n, -side * 2); window.__step(1); const before = c.rhythm.combo;
  const k = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyF', key: 'f' })); while (window.__beat() < q + 0.02) window.__step(1); k('keydown'); window.__step(6); k('keyup'); window.__step(6); return [before, c.rhythm.combo, cur.boosts]; });
ok(r && r.join() === '0,1,1', 'a ring boost on the beat: combo 1 ' + JSON.stringify(r));
// pictures: the three dashes above the crosshair
await ev(() => { window.__begin('patrol'); window.__press(window.__on(21)); const c = window.__vrstar; window.__press(window.__on(1)); c.renderer.render = window.__render; window.__step(1, window.__hold); });
await p.screenshot({ path: `${out}/combo-top.png` });
ok(!errs.length, 'no errors ' + errs.slice(0, 3).join(' | '));
await b.close(); process.exit(fails ? 1 : 0);
