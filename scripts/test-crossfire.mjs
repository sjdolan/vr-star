// The rules of crossfire (src/run/crossfire.js): node scripts/test-crossfire.mjs   (needs vite on :5199 and PW_PATH; SHOTS=dir saves pictures)
// Neutral at first, one stray hit forgiven, two hits = you joined the others, reserves, the extra ships, and each of the three ends with its pay and standing.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
await p.goto('http://127.0.0.1:5199/?lobby'); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(3000);
const shot = async (n) => { if (!process.env.SHOTS) return; await p.evaluate(() => { const c = window.__vrstar; c.renderer.render(c.scene, c.camera); }); await p.screenshot({ path: `${process.env.SHOTS}/crossfire-${n}.png` }); };

await p.evaluate(() => {
  const c = window.__vrstar, S = window.__sim = { t: 100 }; performance.now = () => S.t * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false;
  window.go = (s) => { const dt = 1 / 30; for (let n = 0; n < s * 30; n++) { S.t += dt; c.elapsed += dt; c.flight.update(dt, c.controls); c.match.update(dt); c.entities.update(dt, c); } };
  window.side = (n) => c.fighters.all.filter((f) => f.active && f.team === 'team' + n && !f.out);
  window.held = (g) => c.fighters.all.filter((f) => f.held && f.held.group === g).length;
  // Nobody dies but by our hand
  window.steady = true; c.entities.add({ update() { if (window.steady) for (const f of c.fighters.all) if (f.active && !f.dead) { f.shield = f.maxShield; f.hull = f.maxHull; } } });
  const hurt = c.player.hit; c.player.hit = (...a) => { if (!window.steady) hurt(...a); };
  window.tap = (n, dmg = 1) => { const f = side(n).find((x) => !x.dead); f.hit(dmg, f.position.clone(), { source: c.player }); c.entities.emit('hit', { target: f, point: f.position.clone() }); };
  window.kill = (n, by = c.player) => { const f = side(n).find((x) => !x.dead); if (f) f.hit(99999, f.position.clone(), { source: by }); };
  window.begin = () => { if (c.run.inMission) { for (let i = 0; i < 60 && c.run.inMission; i++) go(1); } c.run.newRun(); const d = c.run.data; d.sectorIdx = 1; d.story = []; d.standing.authority = d.standing.syndicate = 0; c.controls.throttle = 0; c.run.startMission({ id: 't', kind: 'crossfire', row: 2, col: 0, next: [] }); go(1); };
  // To the end of the mission: a win counts only once we are through the jump gate, so fly there
  window.land = () => { for (let i = 0; i < 900 && c.run.inMission; i++) { if (c.departure.on) { c.ship.lookAt(c.departure.gate.position); c.ship.rotateY(Math.PI); c.controls.throttle = 1; } go(0.1); } c.controls.throttle = 0; };
  window.look = () => { const o = c.objective.state, r = c.match.result, d = c.run.data; return { side: o && o.side, team: c.player.team, unseen: !!c.player.unseen, one: side(1).length, two: side(2).length, r1: held('r1'), r2: held('r2'), x1: held('x1'), x2: held('x2'),
    hunters: c.fighters.all.filter((f) => f.active && !f.dead && f.target === c.player).length, over: c.match.over, out: r && r.outcome, detail: r && r.detail, sided: r && r.sided, money: d.money, standing: { ...d.standing } }; };
});
const run = (f, a) => p.evaluate(f, a);
let a, m0;

a = await run(() => { begin(); go(12); return look(); });
ok(a.one === 5 && a.two === 5 && a.r1 === 2 && a.r2 === 2, `five ships a side and two more in reserve: ${a.one} v ${a.two}`);
ok(a.unseen && !a.side && !a.hunters, 'neutral: nobody is after you'); await shot('neutral');
a = await run(() => { tap(1); go(1); return look(); }); ok(!a.side && a.unseen, 'one stray hit is forgiven');
a = await run(() => { go(14); tap(1); go(1); return look(); }); ok(!a.side, 'and forgotten after a while');
a = await run(() => { tap(1); go(0.1); tap(1); return look(); }); ok(a.side === 2 && a.team === 'team2' && !a.unseen, 'hit the Authority twice: you are with the Syndicate');
a = await run(() => { go(6); return look(); }); ok(a.one === 7 && !a.x1 && !a.x2 && a.two === 5, `the Authority calls two more: ${a.one} v ${a.two}`); await shot('joined');
m0 = await run(() => window.__vrstar.run.data.money);
a = await run(() => { for (let i = 0; i < 40 && !window.__vrstar.match.over; i++) { kill(1); go(1); } const l = look(); land(); return { ...l, standing: { ...window.__vrstar.run.data.standing }, purse: window.__vrstar.run.data.money }; });
ok(a.out === 'win' && /Pay \d+/.test(a.detail || ''), `the Authority is gone: won. ${a.detail}`); ok(a.purse > m0, `credits ${m0} -> ${a.purse}`);
ok(a.standing.syndicate === 2 && a.standing.authority === -2, 'standing: Syndicate +2, Authority -2 ' + JSON.stringify([a.standing, a.sided]));

a = await run(() => { begin(); tap(2); go(1); tap(2); go(3); for (let i = 0; i < 40 && !window.__vrstar.match.over; i++) { kill(1, side(2)[0]); go(1); } const l = look(); land(); return { ...l, standing: { ...window.__vrstar.run.data.standing }, alive: !!window.__vrstar.run.data }; });
ok(a.side === 1 || a.team === 'team1', 'hit the Syndicate twice: you are with the Authority'); ok(a.out === 'fail' && a.alive, 'your side is gone: lost, and the run goes on');
ok(a.standing.authority === 1 && a.standing.syndicate === -1, 'standing: Authority +1, Syndicate -1');

a = await run(() => { begin(); go(2); for (let i = 0; i < 40 && !window.__vrstar.match.over; i++) { kill(1, side(2)[0]); go(1); } const l = look(); land(); return { ...l, standing: { ...window.__vrstar.run.data.standing } }; });
ok(a.out === 'fail' && !a.sided && !a.standing.authority && !a.standing.syndicate, 'never chose: no win, and nobody holds it against you');
a = await run(() => { begin(); const before = look(); kill(1, side(2)[0]); go(4); return { before, now: look() }; });
ok(a.before.one === 5 && a.before.r1 === 2 && a.now.one === 5 && a.now.r1 === 1, 'a lost ship brings one from the reserve ' + JSON.stringify([a.before.one, a.before.r1, a.now.one, a.now.r1]));
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
