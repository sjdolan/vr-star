// Phase 4 cargo missions (run/objectives.js escort / raid / salvage / rescue): node scripts/test-cargo.mjs [kind ...]   (needs vite on :5199 and PW_PATH)
// Launches each mission from a fresh run, checks the set-up, then forces the outcomes (win and fail) and checks the run screen.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby&once');
await p.evaluate(() => localStorage.removeItem('vrstar.run'));
await p.reload(); await p.waitForTimeout(3500);
await p.evaluate(() => { window.__vrstar.CONFIG.run.sectors[0].easy = false; });   // (the full missions: sector 1 flies lighter ones)
const want = process.argv.slice(2);
const kinds = want.length ? want : ['escort', 'raid', 'salvage', 'rescue'];
const launch = (kind, row = 2) => p.evaluate(({ kind, row }) => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind, row }); return true; }, { kind, row });
const state = () => p.evaluate(() => { const c = window.__vrstar; const o = c.objective.state; return { game: c.game.state, over: c.match.over, result: c.match.result && c.match.result.outcome, last: c.run.last && c.run.last.outcome, money: c.run.currentMoney(), active: c.match.active, t: o && o.t,
  foes: c.ships.filter((s) => s !== c.player && !s.out && s.team !== c.player.team).length, held: c.fighters.all.filter((f) => f.held).length }; });
const waitFor = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await state(); if (fn(s)) return s; await p.waitForTimeout(300); } return await state(); };
const protect = () => p.evaluate(() => { window.__vrstar.player.hit = () => {}; });
const backToMap = async () => { await waitFor((x) => x.game === 'run', 15000); await p.waitForTimeout(500); };

for (const kind of kinds) {
  console.log('--- ' + kind);
  await launch(kind); await p.waitForTimeout(2500); await protect();
  let s = await state();
  ok(s.game === 'playing' && s.active, kind + ' launched');
  if (kind === 'escort') {
    // a quiet start: nobody there for ten seconds, then the first group arrives and a wingman says so
    ok(s.foes === 0 && s.held === 9, `quiet start: ${s.foes} enemies, ${s.held} to come`);
    await p.evaluate(() => { const c = window.__vrstar; window.__said = []; if (!window.__hear) { window.__hear = true; c.entities.on('radio', (e) => window.__said.push(e.speaker + ': ' + e.text)); } });
    if (s.t < 9) { await p.evaluate(() => { window.__vrstar.objective.state.t = 9; }); }
    ok((await state()).foes === 0, 'still nobody after 9 s'); s = await waitFor((x) => x.foes > 0, 15000);
    ok(s.foes > 0 && s.t >= 10 && s.held === 6, `the first ones arrive at ${(+s.t).toFixed(1)} s (${s.foes})`);
    await waitFor(() => false, 6000); const said = await p.evaluate(() => window.__said);
    ok(said.some((x) => /(ahead|behind|left|right|above( us)?|below( us)?|around us)!$/.test(x)), 'a wingman calls them out: ' + JSON.stringify(said));
    const r = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state, w = o.ward; return { cls: w && w.cls, name: w && w.name, route: w && w.route && w.route.length, len: Math.round(o.routeLen), speed: Math.round(w.speed), allyGuards: c.fighters.all.filter((f) => f.active && f.team === c.player.team && f.guard === w).length, d: Math.round(w.position.distanceTo(c.ship.position)) }; });
    console.log(JSON.stringify(r));
    ok(r.cls === 'freighter' && r.route === 2, 'freighter on its route');
    ok(r.allyGuards >= 1, 'wingman guards the freighter');
    const p0 = await p.evaluate(() => window.__vrstar.objective.state.ward.position.clone());
    const t0 = (await state()).t; await waitFor((x) => x.t >= t0 + 4);   // (mission seconds: a slow machine runs behind the wall clock)
    const moved = await p.evaluate((p0) => { const w = window.__vrstar.objective.state.ward; return Math.round(w.position.distanceTo(p0)); }, p0);
    ok(moved > 60, 'freighter flies its route (moved ' + moved + ' m in 4 mission seconds)');
    await p.screenshot({ path: `${out}/cargo-escort.png` });
    await p.evaluate(() => { window.__vrstar.objective.state.t = 33; }); await p.waitForTimeout(800);
    s = await state(); ok(s.held === 4, 'wave a released ahead of the freighter (held ' + s.held + ')');
    // room for one ship only: one of the next wave comes, the other follows once something is shot down
    const most = await p.evaluate(() => { const c = window.__vrstar, R = c.CONFIG.run, was = R.maxShips; R.maxShips = c.ships.filter((x) => !x.out).length + 1; c.objective.state.t = 51; return was; });
    await p.waitForTimeout(800); s = await state(); ok(s.held === 3, 'a full sky: one of wave b comes, the other waits (held ' + s.held + ')');
    await p.evaluate(() => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.active && !x.held && !x.dead && x.team !== c.player.team); f.hit(99999, f.position, { source: c.fighters.all.find((x) => x.active && x.team === c.player.team) }); });
    s = await waitFor((x) => x.held === 2, 15000); ok(s.held === 2, 'the other follows when there is room (held ' + s.held + ')');
    await p.evaluate((n) => { window.__vrstar.CONFIG.run.maxShips = n; }, most);
    // reach the gate WITHOUT having helped: the freighter jumps but the job is a fail
    const toGate = () => p.evaluate(() => { const w = window.__vrstar.objective.state.ward; w.position.copy(w.route[w.route.length - 1]); });
    const shootRaider = (src) => p.evaluate((src) => { const c = window.__vrstar; const f = c.fighters.all.find((x) => x.active && !x.dead && x.team !== c.player.team); f.hit(99999, f.position, { source: src ? c.player : c.fighters.all.find((x) => x.active && x.team === c.player.team && x.cls !== 'freighter') }); }, src);
    const m0 = (await state()).money;
    await shootRaider(false); await toGate();
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'freighter jumped with only the wingman defending -> still a win: ' + s.result);
    const lowPay = s.money - m0;
    await backToMap();
    await launch(kind); await p.waitForTimeout(2500); await protect(); await p.evaluate(() => { window.__vrstar.objective.state.t = 10; }); await waitFor((x) => x.foes > 0);
    const m1 = (await state()).money;
    await shootRaider(true); await p.waitForTimeout(300); await toGate();
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'you shot a raider, freighter jumped -> win: ' + s.result);
    const highPay = (await state()).money - m1;
    ok(highPay > lowPay * 2, `pay follows your part: wingman-only ${lowPay}, you did the shooting ${highPay}`);
    const det = await p.evaluate(() => window.__vrstar.match.result.detail); ok(/Cargo pay/.test(det || ''), 'pay breakdown: ' + det);
    await backToMap(); s = await state(); ok(s.last === 'win', 'run screen: win');
    // losing the freighter = fail (the run goes on)
    await launch(kind); await p.waitForTimeout(2500); await protect();
    await p.evaluate(() => { const w = window.__vrstar.objective.state.ward; for (let i = 0; i < 5; i++) w.hit(99999, w.position, {}); });
    s = await waitFor((x) => x.over, 15000); ok(s.result === 'fail', 'freighter lost -> fail: ' + s.result);
    await backToMap(); const ro = await p.evaluate(() => ({ last: window.__vrstar.run.last.outcome, over: window.__vrstar.run.data.over })); ok(ro.last === 'fail' && !ro.over, 'run goes on after a fail ' + JSON.stringify(ro));
    await p.screenshot({ path: `${out}/cargo-fail-screen.png` });
  }
  if (kind === 'raid') {
    const r = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; return { frs: o.frs.map((f) => [f.name, f.cargo, Math.round(f.defenses.maxHull), f.route.length, Math.round(f.position.distanceTo(c.ship.position))]), guards: c.fighters.all.filter((f) => f.active && f.team !== c.player.team && f.cls !== 'freighter').map((f) => f.guard && f.guard.cargo) }; });
    console.log(JSON.stringify(r));
    ok(r.frs.length === 3 && r.frs.every((x) => x[3] === 2), 'three freighters on routes');
    ok(r.guards.filter((g) => g === 'TECH').length >= 2, 'TECH freighter guarded by 2 escorts');
    await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/cargo-raid.png` });
    const m0 = (await state()).money;
    await p.evaluate(() => { const c = window.__vrstar, f = c.objective.state.frs.find((x) => x.cargo === 'TECH'); for (let i = 0; i < 5; i++) f.hit(99999, f.position, { source: c.player }); });
    await p.waitForTimeout(500); const m1 = (await state()).money; ok(m1 - m0 >= 210, `TECH shot by you pays its full cargo (+${m1 - m0})`);
    // the other two reach the gate
    await p.evaluate(() => { for (const f of window.__vrstar.objective.state.frs) if (!f.dead) { f.position.copy(f.route[f.route.length - 1]); } });
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'one down, two escaped -> win: ' + s.result);
    await backToMap();
    // a freighter only your wingman shot does not count
    await launch(kind); await p.waitForTimeout(2500); await protect();
    await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state, wing = c.fighters.all.find((x) => x.active && x.team === c.player.team); const f = o.frs[0]; for (let i = 0; i < 5; i++) f.hit(99999, f.position, { source: wing }); });
    await p.evaluate(() => { for (const f of window.__vrstar.objective.state.frs) if (!f.dead) { f.position.copy(f.route[f.route.length - 1]); } });
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'only the wingman downed a freighter -> still a win: ' + s.result);
    await backToMap();
    await launch(kind); await p.waitForTimeout(2500); await protect();
    await p.evaluate(() => { for (const f of window.__vrstar.objective.state.frs) { f.position.copy(f.route[f.route.length - 1]); } });
    s = await waitFor((x) => x.over); ok(s.result === 'fail', 'all escaped -> fail: ' + s.result);
    await backToMap();
  }
  if (kind === 'salvage') {
    const r = await p.evaluate(() => { const o = window.__vrstar.objective.state; return { pods: o.pods.length, scav: o.scav.length }; });
    ok(r.pods >= 10 && r.scav === 2, 'pods + scavengers ' + JSON.stringify(r));
    await p.waitForTimeout(6000);
    const h = await p.evaluate(() => { const o = window.__vrstar.objective.state; return { goto: o.scav.map((f) => !!f.goto), haul: o.scav.map((f) => f.haul), taken: o.pods.filter((x) => x.taken).length }; });
    console.log(JSON.stringify(h)); ok(h.goto.some(Boolean), 'scavengers head for pods');
    await p.screenshot({ path: `${out}/cargo-salvage.png` });
    // grab them all yourself
    for (let i = 0; i < 30; i++) { const left = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; if (!o) return 0; const q = o.pods.find((x) => !x.taken); if (q) c.ship.position.copy(q.pos); return o.pods.filter((x) => !x.taken).length; }); if (!left) break; await p.waitForTimeout(150); }
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'most pods -> win: ' + s.result);
    await backToMap();
    // the scavenger drops its haul when shot down
    await launch(kind); await p.waitForTimeout(2500); await protect();
    const d = await p.evaluate(async () => { const c = window.__vrstar, o = c.objective.state, f = o.scav[0]; f.haul = 3; const n0 = o.pods.length; f.hit(99999, f.position, { source: c.player }); f.hit(99999, f.position, { source: c.player }); return o.pods.length - n0; });
    ok(d === 3, 'scavenger dropped its haul (' + d + ' pods)');
    await p.evaluate(() => { window.__vrstar.objective.state.scav[1].haul = 50; window.__vrstar.objective.state.timeLeft = 0.1; });
    s = await waitFor((x) => x.over); ok(s.result === 'fail', 'out-scavenged -> fail: ' + s.result);
    await backToMap();
  }
  if (kind === 'rescue') {
    const r = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; return { d: Math.round(o.pod.distanceTo(c.ship.position)), held: c.fighters.all.filter((f) => f.held).map((f) => f.held.group), pickets: c.fighters.all.filter((f) => f.role === 'picket' && f.guard).length }; });
    console.log(JSON.stringify(r)); ok(r.d > 900 && r.pickets === 2 && r.held.includes('rescued'), 'wreck placed, pickets circling');
    await p.evaluate(() => { const c = window.__vrstar; c.ship.position.copy(c.objective.state.pod).add({ x: 0, y: 0, z: 200 }); c.ship.lookAt(c.objective.state.pod); });
    await p.waitForTimeout(400); await p.screenshot({ path: `${out}/cargo-rescue-wreck.png` });
    await p.evaluate(() => { const c = window.__vrstar; c.ship.position.copy(c.objective.state.pod); });
    await p.waitForTimeout(800);
    const q = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; return { picked: o.picked, saved: o.saved && o.saved.name, active: o.saved && o.saved.active && !o.saved.dead, held: c.fighters.all.filter((f) => f.held).length }; });
    ok(q.picked && q.active && q.held === 0, 'pilot back online, hunters in ' + JSON.stringify(q));
    for (let i = 0; i < 12; i++) { await p.evaluate(() => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.dead && f.team !== c.player.team) f.hit(99999, f.position, { source: c.player }); }); await p.waitForTimeout(300); }
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'cleared -> win: ' + s.result);
    await backToMap(); const rs = await p.evaluate(() => window.__vrstar.run.data.rescued); ok(rs && rs.length === 1, 'rescued pilot noted on the run: ' + JSON.stringify(rs));
  }
}
await p.screenshot({ path: `${out}/cargo-end.png` });
if (errs.length) { console.log('ERRORS', errs.slice(0, 8)); fails++; }
console.log(fails ? `${fails} FAILED` : 'all ok');
await b.close();
process.exit(fails ? 1 : 0);
