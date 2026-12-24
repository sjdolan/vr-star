// Boss fights stay even (CONFIG.run.bossLaunch, bossAlone, standing.bossHelp): node scripts/test-boss-even.mjs   (needs vite on :5199 and PW_PATH)
// Steps the game by hand, shoots ships down, and checks every arrival: the boss never launches past your numbers, help never comes past
// the enemy's, big ships count for two (the boss for one), the launched-again fighters pay nothing, and nobody is left alone with a boss for ever.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(2500);
await p.evaluate(async () => {
  const c = window.__vrstar, T = window.__t = { now: 100 }, { shipCount } = await import('/src/run/missions.js');
  performance.now = () => T.now * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false;
  T.sides = () => { const w = (l) => l.reduce((a, s) => a + shipCount(s === c.player ? c.shipClass : s.cls, s.role), 0), up = c.ships.filter((s) => !s.out); return [w(up.filter((s) => s.team === c.player.team)), w(up.filter((s) => s.team !== c.player.team))]; };
  T.foes = () => c.ships.filter((s) => s !== c.player && !s.out && !s.dead && s.team !== c.player.team);
  T.kill = (f) => { f.lives = Math.min(f.lives, 1); for (let i = 0; i < 6 && !f.dead; i++) f.hit(99999, f.position, { source: c.player }); };
  // step the game; every(t) may shoot; returns what arrived: { t, foe, n, before, after }
  T.run = async (seconds, every) => {
    const log = [], dt = 1 / 30; let last = T.sides(), was = new Set(c.ships.filter((s) => !s.out)), n = 0;
    for (let t = 0; t < seconds && !c.match.over; t += dt) {
      T.now += dt; c.elapsed += dt; c.player.dead = false; c.match.update(dt); c.entities.update(dt, c);
      const s = T.sides(), up = c.ships.filter((x) => !x.out), came = up.filter((x) => !was.has(x));
      if (came.length) log.push({ t: +c.objective.state.t.toFixed(1), foes: came.filter((x) => x.team !== c.player.team).length, friends: came.filter((x) => x.team === c.player.team).length, before: last, after: s, unpaid: came.filter((x) => x.noPay).length });
      last = s; was = new Set(up); if (every) every(t);
      if (++n % 300 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return log;
  };
  T.start = (sector, own, standing = { authority: 0, syndicate: 0 }) => {
    c.run.newRun(); const d = c.run.data; d.sectorIdx = sector; d.standing = standing; for (const s of own) c.run.addShip(s);
    c.player.hit = () => {}; c.run.startMission({ id: 't', kind: 'boss', row: 6, next: [] });
    for (const f of c.fighters.all) if (!T.wrap) { const h = f.hit; f.hit = (dm, pt, ex) => (dm > 9000 ? h.call(f, dm, pt, ex) : undefined); } T.wrap = true;   // (only our own shots count)
    return T.sides();
  };
});
const J = JSON.stringify;
// a big squad: the boss launches to the end, only ever up to even, 45 s apart when the sides are close and 25 s when it is badly outnumbered (3 or more)
let r = await p.evaluate(async () => { const T = window.__t, c = window.__vrstar, s0 = T.start(0, ['kestrel', 'bassdrop', 'talon', 'corvette']); let next = 20; const log = await T.run(330, (t) => { if (t > next) { next += 25; const f = T.foes().find((x) => x.role !== 'boss'); if (f) T.kill(f); } }); return { s0, log, boss: T.foes().some((f) => f.role === 'boss') }; });
console.log(J(r));
let L = r.log.filter((x) => x.foes);
ok(L.length >= 5 && L[L.length - 1].t > 240, `the boss launches all the way through: at ${L.map((x) => x.t).join(', ')} s`);
ok(L.every((x) => x.after[1] <= x.after[0]), 'never past even numbers: ' + L.map((x) => x.after.join('v')).join(' '));
ok(L.every((x, i) => !i || x.t - L[i - 1].t > 24.9), 'well spaced');
ok(L.some((x) => x.unpaid) && L.filter((x) => x.unpaid).every((x) => x.foes <= 3), 'later launches: three at most, unpaid');
r = await p.evaluate(() => { const T = window.__t, c = window.__vrstar, f = T.foes().find((x) => x.noPay) || c.fighters.all.find((x) => x.noPay && !x.dead); if (!f) return null; const m = c.run.mission.money, k = c.run.mission.kills; c.entities.emit('hit', { target: f, point: f.position, damage: 2, heavy: true, perfect: true }); T.kill(f); return { paid: c.run.mission.money - m, kills: c.run.mission.kills - k }; });
ok(!r || (r.paid === 0 && r.kills === 1), 'a fighter launched again counts as a kill but pays nothing ' + J(r));
// good standing: most of its escorts are gone or yours, and still it launches, soon and never past even
r = await p.evaluate(async () => { const T = window.__t, s0 = T.start(0, ['kestrel', 'bassdrop', 'talon', 'corvette'], { authority: 0, syndicate: 5 }); return { s0, log: await T.run(70) }; });
L = r.log.filter((x) => x.foes); console.log(J(r));
ok(L.length >= 2 && L[0].t < 16 && L[1].t < 45 && L.every((x) => x.after[1] <= x.after[0]), 'badly outnumbered: it launches early and often: ' + L.map((x) => `${x.t}s ${x.after.join('v')}`).join(', '));
// help from a faction: never past even
r = await p.evaluate(async () => { const T = window.__t, c = window.__vrstar; c.CONFIG.run.standing.bossHelp.chance = [1, 1, 1, 1, 1, 1]; const s0 = T.start(1, [], { authority: 5, syndicate: 5 }); let lost = 0;
  const log = await T.run(190, (t) => { if (t > 15 && lost < 2) { lost++; T.kill(c.ships.find((x) => x !== c.player && !x.out && x.team === c.player.team)); } }); return { s0, log }; });   // (you lose your two wingmen, so there is room for help)
L = r.log.filter((x) => x.friends); console.log(J(r));
ok(L.length && L.every((x) => x.after[0] <= x.after[1]), 'help never takes you past even: ' + L.map((x) => x.after.join('v')).join(' '));
// only you and the boss left
r = await p.evaluate(async () => {
  const T = window.__t, c = window.__vrstar; c.CONFIG.run.bossAlone.chance = 1; T.start(0, [], { authority: 0, syndicate: 0 });
  const clear = () => { for (const f of c.fighters.all) if (f.active && !f.out && !f.dead && f.role !== 'boss') { f.lives = 1; T.kill(f); } };
  const alone = []; const log = await T.run(200, (t) => { if (t < 100) clear(); });
  return { log };
});
L = r.log.filter((x) => x.friends); console.log(J(r));
ok(L.length && L[0].before.join() === '1,1', 'alone with the boss: somebody comes ' + J(L[0]));
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
