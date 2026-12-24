// The reactor run (src/run/trench.js, trenchTrack.js, trenchGuns.js): node scripts/test-trench.mjs   (needs vite on :5199 and PW_PATH)
// The place, the trench's own coordinates, solid walls, the band, turrets, the reactor, the way out, running out of time. The ship is moved by hand.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
const until = async (f, a, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a)) return true; await wait(100); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await ev(() => localStorage.clear()); await p.reload(); await until(() => window.__vrstar && window.__vrstar.run); await wait(1500);

const launch = async (sec) => {
  await ev((sec) => { const c = window.__vrstar; clearInterval(window.__iv); c.run.newRun(); c.run.data.sectorIdx = sec; c.run.startMission({ id: 't', kind: 'trench', row: 3, col: 0, next: [] }); }, sec);
  await until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.match.active && window.__vrstar.objective.state);
  await ev(() => { const c = window.__vrstar; window.__hits = []; c.player.hit = (d, pt, ex = {}) => window.__hits.push([d, ex.planet ? 'burn' : ex.source ? 'gun' : 'crash']); });
};
// hold the ship d metres along the trench, x to the right, y over the hull, looking down it
const hold = async (d, x, y, secs) => {
  await ev(([d, x, y]) => { const c = window.__vrstar, T = c.objective.state.track, V = c.ship.position.constructor; clearInterval(window.__iv); const f = () => { if (!c.objective.state) return; T.at(d, x, y, c.ship.position); c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(c.ship.position, T.at(d + 300, x, y, new V()), new V(0, 1, 0))); c.flight.state.speed = 0; c.controls.throttle = 0; }; f(); window.__iv = setInterval(f, 5); window.__hits = []; }, [d, x, y]);
  const t0 = await ev(() => window.__vrstar.objective.state.t); await until((t) => { const o = window.__vrstar.objective.state; return !o || o.t > t; }, t0 + secs);
};

for (const sec of [0, 1, 2, 3]) {
  await launch(sec);
  const r = await ev(() => {
    const c = window.__vrstar, o = c.objective.state, T = o.track, V = c.ship.position.constructor, out = {}, n = new V(); let off = 0, wall = 0, open = 0, inside = 0;
    for (let d = 3; d < T.length; d += 31) for (const x of [-140, -60, 0, 90]) { const q = T.near(T.at(d, x, 50, new V())); off = Math.max(off, Math.abs(q.d - d), Math.abs(q.x - x)); }
    for (let d = 100; d < T.length - 100; d += 97) for (const m of [-1, 1]) { const from = T.half - 8, u = T.solid.segmentHit(T.at(d, m * from, 158, new V()), T.at(d, m * 200, 158, new V()), n); /* (from beside the wall: a barrier may stand in the middle) */ if (Math.abs(from + u * (200 - from) - T.half) < 3 && n.dot(T.frame(d).n) * m < -0.9) wall++; else open++; }
    const V2 = T.at(700, T.half + 3, 60, new V()), k = {normal: new V()}; out.push = T.solid.contact(V2, 5, k) && k.normal.dot(T.frame(700).n) < -0.9;
    for (let i = 1; i < o.gates.length; i++) { const g = o.gates[i]; if (c.solids.blocked(g.pos, 8)) inside++; }
    for (const g of o.guns.list) if (g.d < T.length && c.solids.blocked(g.position, 5)) inside++;
    return { ...out, map: c.map, off, wall, open, inside, rings: o.ringCount, guides: o.gates.filter((g) => g.guide).length, guns: o.guns.list.length, alt: Math.round(c.planet.altitude(c.ship.position)) };
  });
  ok(r.map.startsWith('fortress_') && r.off < 3 && !r.open && r.push && !r.inside && r.rings >= 15 && r.guides === 3 && r.guns >= 35, `sector ${sec + 1}: ` + JSON.stringify(r));
}
await hold(1500, 0, 70, 3); let s = await ev(() => ({ seen: window.__vrstar.objective.state.seen, hits: window.__hits })); ok(!s.seen && !s.hits.some((h) => h[1] === 'burn'), 'in the band: not seen, no burn ' + s.hits.length + ' hits');
await hold(1500, 0, 12, 1.5); ok(await ev(() => window.__hits.some((h) => h[1] === 'burn')), 'too low: the shield burns');
await hold(1500, 0, 240, 5); s = await ev(() => ({ seen: window.__vrstar.objective.state.seen, n: window.__hits.filter((h) => h[1] === 'gun').length })); ok(s.seen && s.n >= 2, 'too high: they see you and hit ' + JSON.stringify(s));
await hold(1500, 400, 70, 2.5); ok(await ev(() => window.__vrstar.objective.state.seen), 'low, but outside the trench: seen too');
s = await ev(() => { const c = window.__vrstar, o = c.objective.state, g = o.guns.list.find((x) => x.open && !x.dead), m0 = c.run.mission.money; g.hit(99); return { dead: g.dead, gone: !c.targets.includes(g), pay: c.run.mission.money - m0, shot: o.shot }; }); ok(s.dead && s.gone && s.pay > 0 && s.shot === 1, 'a turret goes down and pays ' + JSON.stringify(s));
// the way in: rings from the start down into the mouth, which pay nothing
await launch(1); s = await ev(() => { const c = window.__vrstar, o = c.objective.state, g = o.gates[0], n = o.track.near(c.ship.position); return { d: Math.round(n.d), y: Math.round(n.y), first: g.d, facing: new g.pos.constructor(0, 0, -1).applyQuaternion(c.ship.quaternion).dot(g.pos.clone().sub(c.ship.position).normalize()) }; });
ok(s.d < s.first && s.first < 0 && s.facing > 0.97, 'you start over the hull, facing the first guide ring ' + JSON.stringify(s));
s = await ev(() => { const c = window.__vrstar, o = c.objective.state; window.__m0 = c.run.mission.money; o.prev = { d: o.gates[0].d - 5 }; o.track.at(o.gates[0].d + 2, 0, o.gates[0].y, c.ship.position); }); await wait(300);
s = await ev(() => { const c = window.__vrstar, o = c.objective.state; return { next: o.next, passed: o.passed, pay: c.run.mission.money - window.__m0 }; }); ok(s.next === 1 && !s.passed && !s.pay, 'a guide ring shows the way and pays nothing ' + JSON.stringify(s));
// a ring
s = await ev(() => { clearInterval(window.__iv); const c = window.__vrstar, o = c.objective.state; o.next = 5; const g = o.gates[5]; o.prev = { d: g.d - 5 }; o.track.at(g.d + 2, g.x, g.y, c.ship.position); return o.passed; }); await wait(300); ok(await ev((n) => window.__vrstar.objective.state.passed === n + 1, s), 'a ring counts');
// the shield: straight to the reactor = it stays shut, and stops shots; the trench flown low = it falls; flown high = the relays stay lit
await launch(1); await hold(8119 + 100, 0, 72, 0.5);
const shield = () => ev(() => { const c = window.__vrstar, o = c.objective.state, at = o.core.position; return { stage: o.stage, open: c.targets.includes(o.core), left: o.relays.left, stops: c.solids.segmentHit(at.clone().addScaledVector(o.track.frame(o.track.length).t, -300), at, null) >= 0, aim: o.astray }; });
s = await shield(); ok(s.stage === 'trench' && !s.open && s.stops && s.aim, 'straight to the reactor: shielded, and you are sent to the relays ' + JSON.stringify(s));
const fly = (y) => ev((y) => new Promise((done) => { const c = window.__vrstar, o = c.objective.state; clearInterval(window.__iv); let d = 50; const n0 = o.relays.left, iv = setInterval(() => { const next = Math.floor(d / 100); if (!window.__seenAt || window.__seenAt !== c.elapsed) { window.__seenAt = c.elapsed; o.track.at(d, 0, y, c.ship.position); c.flight.state.speed = 0; d += 50; } if (next > 81) { clearInterval(iv); done(n0 - o.relays.left); } }, 4); }), y);
ok(await fly(200) === 0, 'over the blue line no relay goes out'); ok(await fly(60) > 60, 'low down the trench they do'); s = await shield(); ok(s.left <= 0 && !s.stops, 'and the shield is down ' + JSON.stringify(s));
s = await ev(() => { const c = window.__vrstar, o = c.objective.state, T = o.track, V = c.ship.position.constructor; return c.solids.segmentHit(T.at(T.length - 100, 0, 72, new V()), T.at(T.length + 1700, 0, 72, new V()), null) < 0; }); ok(s, 'nothing stands on the line from the trench through the reactor and out');
// the hull guns: silent while you are in the band, and all three kinds fire once you are seen
s = await ev(() => { const L = window.__vrstar.objective.state.guns.list.filter((g) => g.kind); return { n: L.length, kinds: [...new Set(L.map((g) => g.kind))].length, listed: L.filter((g) => g.open).length }; }); ok(s.n > 60 && s.kinds === 3, 'hull guns of three kinds ' + JSON.stringify(s));
await hold(2500, 0, 60, 2); ok(await ev(() => !window.__vrstar.objective.state.guns.list.some((g) => g.kind && g.open)), 'they leave you alone in the band');
await hold(2500, 0, 260, 6); s = await ev(() => window.__hits.filter((h) => h[1] === 'gun').reduce((a, h) => a + h[0], 0)); ok(s > 40, 'over it they do ' + Math.round(s) + ' damage in 6 s');
// the reactor and the way out
await hold(8119 + 100, 0, 72, 0.5); s = await ev(() => { const c = window.__vrstar, o = c.objective.state; return { stage: o.stage, open: c.targets.includes(o.core) }; }); ok(s.stage === 'core' && s.open, 'the bowl: the reactor can be hit ' + JSON.stringify(s));
await ev(() => window.__vrstar.objective.state.core.hit(999)); await wait(200); ok(await ev(() => window.__vrstar.objective.state.stage === 'out'), 'reactor down: get out');
await hold(8119 + 2100, 0, 400, 0.2); await until(() => window.__vrstar.match.over); s = await ev(() => window.__vrstar.match.result); ok(s.outcome === 'win', 'away in time = win: ' + s.detail);
await ev(() => clearInterval(window.__iv)); await until(() => window.__vrstar.game.state === 'run');
s = await ev(() => { const c = window.__vrstar; return { t: c.targets.filter((x) => x.team === 'station').length, g: c.groundTargets.length, p: c.solids.providers.length }; }); ok(!s.t && !s.g, 'nothing left behind ' + JSON.stringify(s));
await launch(1); await ev(() => { const o = window.__vrstar.objective.state; o.t = o.limit; }); await until(() => window.__vrstar.match.over); ok(await ev(() => window.__vrstar.match.result.outcome) === 'fail', 'out of time = a fail, the run goes on');
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
