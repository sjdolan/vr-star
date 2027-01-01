// Boss fights stay even (CONFIG.run.bossLaunch, bossAlone, standing.bossHelp): node scripts/test-boss-even.mjs   (needs vite on :5199 and PW_PATH)
// Steps the game by hand, shoots ships down, and checks every arrival: the boss never launches past your numbers, help never comes past
// the enemy's, your reserve takes the place of ships you lose, everybody arrives from a distance, the boss runs out of fighters, big ships count for two (the boss for one), the launched-again fighters pay nothing, and nobody is left alone with a boss for ever.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby&once`); await p.evaluate(() => localStorage.clear()); await p.reload();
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
      if (came.length) log.push({ t: +c.objective.state.t.toFixed(1), foes: came.filter((x) => x.team !== c.player.team).length, friends: came.filter((x) => x.team === c.player.team).length, before: last, after: s, unpaid: came.filter((x) => x.noPay).length, who: came.map((x) => x.name),
        near: Math.round(Math.min(...came.map((x) => Math.min(...up.filter((y) => !came.includes(y) && !y.dead).map((y) => y.position.distanceTo(x.position)))))), at: came.map((x) => ({ us: x.team === c.player.team, p: x.position.toArray() })) });
      last = s; was = new Set(up); if (every) every(t);
      if (++n % 300 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return log;
  };
  T.start = (sector, own, standing = { authority: 0, syndicate: 0 }, rest = [], tele = false) => {
    c.run.newRun(); const d = c.run.data; d.sectorIdx = sector; d.standing = standing; for (const s of own) c.run.addShip(s); for (const s of rest) Object.assign(c.run.addShip(s), { rest: true, hull: 0.5 }); if (tele) d.relics.teleporter = true;
    c.player.hit = () => {}; c.run.startMission({ id: 't', kind: 'boss', row: 6, next: [] });
    for (const f of c.fighters.all) if (!T.wrap) { const h = f.hit; f.hit = (dm, pt, ex) => (dm > 9000 ? h.call(f, dm, pt, ex) : undefined); } T.wrap = true;   // (only our own shots count)
    return T.sides();
  };
});
const J = JSON.stringify;
// a big squad: the boss launches till it is out of fighters (5, nobody in reserve), only ever up to even, 56 s apart when the sides are close and 31 s when it is badly outnumbered (3 or more)
let r = await p.evaluate(async () => { const T = window.__t, c = window.__vrstar, s0 = T.start(0, ['kestrel', 'bassdrop', 'talon', 'corvette']); let next = 20; const log = await T.run(330, (t) => { if (t > next) { next += 25; const f = T.foes().find((x) => x.role !== 'boss'); if (f) T.kill(f); } }); return { s0, log, boss: T.foes().some((f) => f.role === 'boss') }; });
console.log(J(r));
let L = r.log.filter((x) => x.foes);
const total = (l) => l.reduce((a, x) => a + x.foes, 0);
ok(L.length >= 3 && total(L) === 5, `five more enemies and no more: at ${L.map((x) => x.t).join(', ')} s`);
ok(L.every((x) => x.after[1] <= x.after[0]), 'never past even numbers: ' + L.map((x) => x.after.join('v')).join(' '));
ok(L.every((x, i) => !i || x.t - L[i - 1].t > 30.9), 'well spaced');
ok(r.log.every((x) => x.near > 1200), 'nobody turns up in the middle of the fight: ' + r.log.map((x) => x.near).join(' '));
ok(L.some((x) => x.unpaid) && L.filter((x) => x.unpaid).every((x) => x.foes <= 3), 'later launches: three at most, unpaid');
r = await p.evaluate(() => { const T = window.__t, c = window.__vrstar, f = T.foes().find((x) => x.noPay) || c.fighters.all.find((x) => x.noPay && !x.dead); if (!f) return null; const m = c.run.mission.money, k = c.run.mission.kills; c.entities.emit('hit', { target: f, point: f.position, damage: 2, heavy: true, perfect: true }); T.kill(f); return { paid: c.run.mission.money - m, kills: c.run.mission.kills - k }; });
ok(!r || (r.paid === 0 && r.kills === 1), 'a fighter launched again counts as a kill but pays nothing ' + J(r));
// good standing: its escorts are all gone or yours, and still it launches, soon and never past even
r = await p.evaluate(async () => { const T = window.__t, S = window.__vrstar.CONFIG.run.standing, was = S.defect; S.defect = [1, 1, 1, 1, 1, 1]; const s0 = T.start(0, ['kestrel', 'bassdrop', 'talon', 'corvette'], { authority: 0, syndicate: 5 }); S.defect = was; return { s0, log: await T.run(70) }; });
L = r.log.filter((x) => x.foes); console.log(J(r));
ok(L.length >= 2 && L[0].t < 20 && L[1].t < 55 && L.every((x) => x.after[1] <= x.after[0]), 'badly outnumbered: it launches early and often: ' + L.map((x) => `${x.t}s ${x.after.join('v')}`).join(', '));
// help from a faction: never past even
r = await p.evaluate(async () => { const T = window.__t, c = window.__vrstar; c.CONFIG.run.standing.bossHelp.chance = [1, 1, 1, 1, 1, 1]; const s0 = T.start(1, [], { authority: 5, syndicate: 5 }); let lost = 0;
  const log = await T.run(190, (t) => { if (t > 15 && lost < 2) { lost++; T.kill(c.ships.find((x) => x !== c.player && !x.out && x.team === c.player.team)); } }); return { s0, log }; });   // (you lose your two wingmen, so there is room for help)
L = r.log.filter((x) => x.friends); console.log(J(r));
ok(L.length && L.every((x) => x.after[0] <= x.after[1]), 'help never takes you past even: ' + L.map((x) => x.after.join('v')).join(' '));
// your reserve: nobody sends help at the third boss, so for every ship you lose one of yours comes in, damage and all; the boss gets as many more
r = await p.evaluate(async () => {
  const T = window.__t, c = window.__vrstar, chance = c.CONFIG.run.standing.bossHelp.chance; c.CONFIG.run.standing.bossHelp.chance = [0, 0, 0, 0, 0, 0];
  const s0 = T.start(2, ['talon'], undefined, ['kestrel', 'bassdrop', 'corvette'], true); let next = 5, lost = 0; const lives = [c.player.lives];
  const mine = () => c.ships.filter((x) => x !== c.player && !x.out && !x.dead && x.team === c.player.team);
  const log = await T.run(100, (t) => { if (t > next && lost < 3) { next += 30; lost++; T.kill(mine()[0]); lives.push(c.player.lives); } if (t > 95 && lives.length < 5) lives.push(c.player.lives); });
  const m = c.run.mission, waiting = [...m.waiting], hulls = c.fighters.all.filter((f) => f.runTag && f.slot && f.name.startsWith('YOUR') && f.active && !f.out).map((f) => +(f.hull / f.maxHull).toFixed(2));
  c.match.conclude('win'); await T.run(0); const D = c.run.data; m.squad = 0; c.run.fleetEnd(m, true);
  c.CONFIG.run.standing.bossHelp.chance = chance;
  return { s0, lost, log, bench: m.spec.bench.length, waiting: waiting.length, hulls, lives, home: D.fleet.filter((s) => s.rest).map((s) => s.hull) };
});
L = r.log.filter((x) => x.friends); console.log(J(r));
const inn = L.reduce((a, x) => a + x.friends, 0);
ok(r.bench === 3 && inn >= 1 && inn <= r.lost && inn === 3 - r.waiting, `${r.lost} lost, ${inn} of the reserve came in`);
ok(L.every((x) => x.after[0] <= x.after[1]), 'the reserve never takes you past even: ' + L.map((x) => x.after.join('v')).join(' '));
ok(r.home.length && r.home.every((h) => h === 0.5), 'a ship that stayed in reserve is no better and no worse ' + J(r.home));
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), spots = r.log.flatMap((x) => x.at), us = spots.filter((x) => x.us), them = spots.filter((x) => !x.us);
if (us.length && them.length) ok(us.every((a) => them.every((b) => Math.hypot(...a.p.map((v, i) => v - b.p[i])) > 1200)), 'the two sides arrive in different places');
// only you and the boss left
r = await p.evaluate(async () => {
  const T = window.__t, c = window.__vrstar; c.CONFIG.run.bossAlone.chance = 1; T.start(0, [], { authority: 0, syndicate: 0 });
  const clear = () => { for (const f of c.fighters.all) if (f.active && !f.out && !f.dead && f.role !== 'boss') { f.lives = 1; T.kill(f); } };
  const alone = []; const log = await T.run(200, (t) => { if (t < 100) clear(); });
  return { log };
});
L = r.log.filter((x) => x.friends); console.log(J(r));
ok(L.length && L[0].before.join() === '1,1', 'alone with the boss: somebody comes ' + J(L[0]));
// a long fight: you and a destroyer at the Core count for three, so the sides are even and no faction comes; after bossLong.after one ally does, for sure, and the boss does not answer it
r = await p.evaluate(async () => {
  const T = window.__t, c = window.__vrstar, R = c.CONFIG.run, was = R.standing.bossHelp.chance; R.standing.bossHelp.chance = [1, 1, 1, 1, 1, 1];
  T.start(3, ['lance'], { authority: 5, syndicate: 0 }); const mine = () => c.ships.filter((x) => x !== c.player && !x.out && x.team === c.player.team && x.cls !== 'lance');
  const log = await T.run(R.bossLong.after + 90, (t) => { if (t < 5) for (const f of [...mine(), ...T.foes().filter((x) => x.role !== 'boss')]) { f.lives = 1; T.kill(f); } });
  R.standing.bossHelp.chance = was; return { after: R.bossLong.after, log: log.filter((x) => x.t > 6) };
});
L = r.log.filter((x) => x.friends); console.log(J(r));
ok(L.length === 1 && L[0].friends === 1 && L[0].t >= r.after && L[0].t < r.after + 5 && /AUTHORITY/.test(L[0].who[0]), 'a long fight: nobody comes while the sides are even, then one ally for sure ' + J(L.map((x) => [x.t, x.who, x.before, x.after])));
// friends on the radio (story.js, the lines after the boss's own two): only if they are really there. And a faction that comes twice says something else the second time
r = await p.evaluate(async () => { const T = window.__t, c = window.__vrstar, out = [], R = []; c.entities.on('radio', (e) => R.push(`${e.speaker}: ${e.text}`)); const nap = (ms) => new Promise((f) => setTimeout(f, ms));
  for (const [sector, st] of [[2, { authority: 2, syndicate: 0 }], [2, { authority: 5, syndicate: 0 }], [3, { authority: 3, syndicate: 3 }], [3, { authority: 0, syndicate: 0 }]]) for (let i = 0; i < (sector === 2 ? 2 : 1); i++) {
    const none = () => { const x = c.objective.state.spec; return x.defectors - (x.lateDefectors || 0) === 0; };   // (the first of the four: a fight in which nobody changes sides)
    let n = 0; do { R.length = 0; T.start(sector, ['talon'], st); } while (sector === 2 && st.authority === 2 && !i && !none() && ++n < 60);
    const sp = c.objective.state.spec, now = sp.defectors - (sp.lateDefectors || 0), wings = c.fighters.all.filter((f) => f.active && / WING \d/.test(f.name)).map((f) => f.name);
    await nap(sector === 2 ? 1800 : 6300); out.push({ sector, now, late: sp.lateDefectors || 0, wings, pilot: R.filter((x) => /^AUTHORITY PILOT/.test(x)).length, said: R.filter((x) => / WING: /.test(x)) }); }
  return out; });
console.log(J(r)); ok(r.some((x) => x.sector === 2 && !x.now) && r.some((x) => x.now) && r.filter((x) => x.sector === 2).every((x) => x.pilot === (x.now > 0 ? 1 : 0)), 'the Authority pilot speaks only if somebody changed sides');
ok(r.filter((x) => x.sector === 3).every((x) => x.said.length === new Set(x.wings.map((n) => n.replace(/^\S+ (\w+ WING) \d$/, '$1'))).size), 'an allied wing speaks only if it is there');
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
