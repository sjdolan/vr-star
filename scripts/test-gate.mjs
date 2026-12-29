// The way from one campaign mission to the next: jump gate (src/run/departure.js), hyperspace (src/effects/hyperspace.js), arrival.
// node scripts/test-gate.mjs [talon corvette lance fight endings maps]   (needs vite on :5199 and PW_PATH; SHOTS = a folder for pictures)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots', want = process.argv.slice(2), part = (x) => !want.length || want.includes(x), ships = ['talon', 'corvette', 'lance'].filter(part);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = (n) => p.screenshot({ path: `${out}/gate-${n}.png` });
const until = async (f, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(50); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby'); await ev(() => localStorage.clear()); await p.reload(); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1500);
const start = (ship, kind, o = {}) => ev(({ ship, kind, o }) => { const c = window.__vrstar; c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.place = 'orbit'; d.ship = ship; d.fleet[0].ship = ship; d.sectorIdx = o.sector || 0;
  if (o.mate) c.run.addWingman({ name: 'TESTER', ship: 'talon', pilot: 'ace' }); for (let i = 0; i < (o.more || 0); i++) c.run.addWingman({ name: 'MATE' + i, ship: 'talon', pilot: 'ace' }); c.runScreen.show('map'); c.run.flyMission({ id: 'g1', kind, row: 1, next: [] }); }, { ship, kind, o });
const playing = () => until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy);
const decide = (outcome) => ev((r) => window.__vrstar.match.conclude(r), outcome);

for (const ship of ships) {
  console.log('--- ' + ship);
  await start(ship, 'skirmish', { mate: ship === 'talon' });
  ok(await until(() => window.__vrstar.hyper.on && window.__vrstar.loading.busy, 8000), 'the mission loads in hyperspace'); await wait(900); await shot(ship + '-1-loading');
  await playing(); ok(await ev(() => window.__vrstar.arrival.active && !window.__vrstar.hyper.on), 'you drop out of it'); await shot(ship + '-2-arrival');
  ok(await until(() => !window.__vrstar.arrival.active, 15000), 'and the streaks are gone after a moment'); await wait(300);
  await ev(() => { window.__hp = window.__vrstar.player.defenses.hull; }); await decide('win');
  let s = await ev(() => { const c = window.__vrstar, g = c.departure.gate; return { phase: c.match.leaving && !c.match.over ? 'leaving' : c.match.phase, on: c.departure.on, d: Math.round(g.position.distanceTo(c.ship.position)), foes: c.fighters.all.filter((f) => f.active && !f.dead && f.team !== c.player.team && !(f.jumping > 0)).length, blocked: c.solids.blocked(g.position, c.departure.radius) }; });
  ok(s.phase === 'leaving' && s.on && s.d > 300 && s.foes === 2 && !s.blocked, 'a gate opens, the enemies stay ' + JSON.stringify(s));
  await wait(3000); await shot(ship + '-3-gate');
  ok(await ev(async () => { const c = window.__vrstar, f = c.departure.foes()[0], a = f.position.clone(), D = c.player.defenses; await new Promise((r) => setTimeout(r, 400)); D.shield = 5; c.player.protect = 0; c.player.hit(2, c.ship.position); const hurt = D.shield < 5; D.shield = D.maxShield; c.player.protect = 60; return hurt && f.position.distanceTo(a) > 5; }), 'they fly on, and you can be hurt');   // (protected from here on: this test is about the way out)
  // fly there: point at it, full throttle (the big ship's autopilot flies itself, from a turret)
  if (ship === 'lance') { await ev(() => window.__vrstar.seats.go('' + window.__vrstar.turrets.turrets[0].id)); ok(await until(() => !!window.__vrstar.seats.gunner, 8000), 'you can still change seats'); }
  else await ev(() => { const c = window.__vrstar; window.__fly = setInterval(() => { if (!c.departure.on) { clearInterval(window.__fly); return; } const m = c.ship.matrix.clone().lookAt(c.ship.position, c.departure.gate.position, c.ship.up); c.ship.quaternion.setFromRotationMatrix(m); c.flight.state.speed = 160; }, 10); });
  const t0 = await ev(() => window.__vrstar.elapsed);
  ok(await until(() => { const c = window.__vrstar; if (c.departure.on && c.ship.position.distanceTo(c.departure.gate.position) < 260) window.__near = true; return window.__near; }, 90000), 'close to it'); await shot(ship + '-4-near');
  ok(await until(() => window.__vrstar.game.state === 'run', 60000), `through after ${((await ev(() => window.__vrstar.elapsed)) - t0).toFixed(1)} s of flight`);
  s = await ev(() => { const c = window.__vrstar; window.__near = false; return { on: c.hyper.on, last: c.run.last.outcome, gate: c.departure.on, left: c.fighters.all.filter((f) => f.goto).length, lost: c.run.last.fleet, patch: c.run.data.patch.length, protect: c.match.phase }; });
  ok(s.on && s.last === 'win' && !s.gate && !s.left, 'the results come up in hyperspace ' + JSON.stringify(s)); if (ship === 'talon') ok(s.patch === 1, 'the wingman who jumped is still yours');
  await wait(1800); await shot(ship + '-5-results'); await ev(() => { const c = window.__vrstar; c.run.data.pending = null; c.run.data.story = []; c.runScreen.show('map'); }); await wait(500); await shot(ship + '-6-map');
}
if (part('endings')) {
  console.log('--- the other endings');
  const goes = async (name, kind, outcome, o, gate, then = null) => { await start('talon', kind, o); await playing(); await wait(300); if (then) await ev(then); await decide(outcome); const ph = await ev(() => (window.__vrstar.match.leaving ? 'gate' : window.__vrstar.match.phase)); ok((ph === 'gate') === gate, `${name}: ${ph}`); };
  await goes('a boss', 'boss', 'win', {}, true); await wait(2500); await shot('boss');
  await ev(() => window.__vrstar.openMenu(null)); ok(await ev(() => window.__vrstar.run.last.outcome === 'retreat' && !window.__vrstar.departure.on), 'quitting on the way to the gate: not won');
  await goes('the last boss (the Oratorio comes first: test-oratorio.mjs)', 'boss', 'win', { sector: 3 }, true); ok(await ev(() => !window.__vrstar.departure.gate.visible), 'its gate is not open yet'); await ev(() => window.__vrstar.openMenu(null));
  await goes('failed', 'skirmish', 'fail', {}, false); ok(await until(() => window.__vrstar.game.state === 'run'), 'then the results'); await wait(300);
  await goes('beaten', 'skirmish', 'lose', {}, false); await until(() => window.__vrstar.game.state === 'run'); await wait(300); ok(!(await ev(() => window.__vrstar.hyper.on)), 'a run that is over does not travel on');
  await ev(() => window.__vrstar.openTitle()); await wait(300); ok(!(await ev(() => window.__vrstar.hyper.on)), 'no tunnel on the title screen');
}
if (part('fight')) {
  console.log('--- the way there');
  const S = (f, a) => ev(f, a), go = async (kind, o) => { await start('talon', kind, o); await playing(); await ev(() => { window.__vrstar.player.protect = 0; window.__vrstar.CONFIG.eject.lastChance = 0; }); await wait(300); };
  const clear = () => S(() => { const c = window.__vrstar; for (const f of c.departure.foes()) { f.lives = 1; f.defenses.shield = 0; f.hit(9999, f.position.clone()); } });
  // everybody shot down: two of them cut you off, and pay nothing
  await go('skirmish', { mate: true }); await clear(); ok(await until(() => window.__vrstar.match.leaving, 8000), 'the last enemy is down: the gate opens'); const money = await S(() => window.__vrstar.run.mission.money);
  ok(await until(() => window.__vrstar.departure.foes().length === 2, 12000), 'two hunters cut you off');
  let r = await S(() => { const c = window.__vrstar, P = c.ship.position, g = c.departure.gate.position; return c.departure.foes().map((f) => [Math.round(f.position.distanceTo(P)), Math.round(f.position.distanceTo(g)), Math.round(P.distanceTo(g))]); }); ok(r.every((x) => x[0] < x[2] && x[1] < x[2]), 'between you and the gate ' + JSON.stringify(r)); await shot('hunters');
  await clear(); await wait(500); ok(await S((m) => window.__vrstar.run.mission.money === m && window.__vrstar.match.leaving, money), 'they pay nothing, and you still have to fly there');
  // shot down on the way: lost
  await S(() => { const c = window.__vrstar; c.player.protect = 0; c.player.hit(9999, c.ship.position); }); ok(await until(() => window.__vrstar.game.state === 'run', 30000) && await S(() => window.__vrstar.run.last.outcome === 'lose' && !window.__vrstar.departure.on), 'shot down on the way: the run is over');
  // your side leaves one at a time, the last one with you
  await go('holdline', { mate: true, more: 2 }); await S(() => { const c = window.__vrstar; c.CONFIG.hyperspace.gate.chase.ships = 0; window.__jumps = []; window.__ward = c.objective.ward(); c.entities.on('shipJumped', (e) => window.__jumps.push([c.elapsed, e.ship === window.__ward ? 'WARD' : e.ship.name])); c.match.conclude('win'); });
  let most = 0; const t1 = Date.now(); while (Date.now() - t1 < 45000) { const n = await S(() => { const c = window.__vrstar; c.player.protect = 9; c.controls.throttle = 0; return [c.fighters.all.filter((f) => !f.out && !(f.jumping > 0) && f.goto === c.departure.gate.position).length, c.fighters.all.filter((f) => f.active && !f.out && f.team === c.player.team).length]; }); most = Math.max(most, n[0]); if (n[1] <= 1) break; await wait(100); }
  r = await S(() => ({ j: window.__jumps.map(([t, n], i, l) => [n, i ? +(t - l[i - 1][0]).toFixed(1) : 0]), left: window.__vrstar.fighters.all.filter((f) => f.active && !f.out && f.team === window.__vrstar.player.team).length })); ok(most === 1 && r.j.length === 3 && r.j[0][1] === 0 && r.j[0][0] === 'WARD' && r.j.slice(1).every((x) => x[1] >= 1.9) && r.left === 1, 'they jump one at a time, the ship you protected first, and one stays with you ' + JSON.stringify([most, r]));
  await S(() => { window.__vrstar.CONFIG.hyperspace.gate.chase.ships = 2; });
  // out in your ejector seat: nobody leaves, and with no enemy left you are picked up
  await S(() => window.__vrstar.openMenu(null)); await go('skirmish', { mate: true }); await decide('win'); await S(() => window.__vrstar.eject.go()); await wait(4000);
  ok(await S(() => { const c = window.__vrstar; return c.player.adrift && c.match.leaving && !c.fighters.all.some((f) => f.goto === c.departure.gate.position); }), 'ejected on the way: the fight goes on, and your side stays');
  await clear(); ok(await until(() => window.__vrstar.game.state === 'run', 15000), 'nobody left: it ends ' + await S(() => window.__vrstar.run.last.outcome)); await wait(300);
  // decided while your ship is going down
  await go('holdline', {}); await S(() => { const c = window.__vrstar; c.CONFIG.eject.lastChance = 1.5; c.player.hit(9999, c.ship.position); c.match.conclude('win'); }); ok(await S(() => !window.__vrstar.match.over && !window.__vrstar.departure.on && window.__vrstar.player.critical > 0), 'time is up while you go down: not won yet');
  ok(await until(() => window.__vrstar.game.state === 'run', 30000) && await S(() => window.__vrstar.run.last.outcome === 'lose'), 'and lost if you do');
}
if (part('maps')) {
  // a gate has room in every place, wherever you happen to be
  for (const map of ['orbit', 'ice', 'neutron', 'gas', 'lava', 'neon', 'moon', 'ring', 'topo', 'dyson']) {
    const r = await ev((m) => { const c = window.__vrstar; if (!c.setMap) return null; c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.place = m; try { c.run.startMission({ id: 'g2', kind: 'skirmish', row: 1, next: [] }); } catch (e) { return String(e); }
      const res = []; let worst = 0; for (let i = 0; i < 12; i++) { let n = 0; do { c.ship.position.set((Math.random() - 0.5) * 2400, (Math.random() - 0.3) * 700, (Math.random() - 0.5) * 2400); } while (c.solids.blocked(c.ship.position, 12) && n++ < 50); c.ship.quaternion.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); c.ship.updateMatrixWorld(true);
        const t = performance.now(), yes = c.departure.wanted() && c.departure.open(); worst = Math.max(worst, performance.now() - t); res.push(yes); c.entities.emit('menuOpen', {}); }
      c.openMenu(null); return { map: c.map, found: res.filter(Boolean).length, of: res.length, worst: Math.round(worst) }; }, map);
    ok(r && r.found === r.of, 'room for a gate: ' + map + ' ' + JSON.stringify(r)); await wait(100);
  }
}
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | ').slice(0, 700));
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
