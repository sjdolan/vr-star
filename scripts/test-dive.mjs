// Phase 8 planet dive (src/run/dive.js): node scripts/test-dive.mjs   (needs vite on :5199 and PW_PATH)
// The route on every world, hiding and being seen, the burn line, a missed marker, the win and running out of time. The ship is moved by hand.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = (n) => p.screenshot({ path: `${out}/dive-${n}.png` });
const until = async (f, a, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a)) return true; await wait(200); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await ev(() => localStorage.clear()); await p.reload(); await wait(3500);

const places = await ev(async () => {
  const { placeFor } = await import('/src/run/places.js'), { MAPS } = await import('/src/maps.js'), C = window.__vrstar.CONFIG, bad = [], seen = new Set();
  for (const s of C.run.sectors) for (let row = 0; row < 6; row++) for (let col = 0; col < 3; col++) for (let seed = 0; seed < 6; seed++) { const id = placeFor({ kind: 'dive', row, col }, s, seed); seen.add(id); if (((MAPS[id].config.planet || {}).kind || 'planet') !== 'planet') bad.push(id); }
  return { bad, seen: [...seen] };
});
ok(!places.bad.length && places.seen.length > 3, 'always over a world: ' + JSON.stringify(places));

const launch = async (sec, row, col = 0) => {
  await ev(([sec, row, col]) => { const c = window.__vrstar; c.run.newRun(); c.run.data.sectorIdx = sec; c.run.startMission({ id: 't', kind: 'dive', row, col, next: [] }); }, [sec, row, col]);
  await until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.match.active && window.__vrstar.objective.state);
  await ev(() => { window.__vrstar.player.hit = () => {}; });
};
const route = () => ev(() => { const c = window.__vrstar, o = c.objective.state, P = c.planet; let prev = c.ship.position, clear = 0; const alts = [], legs = []; for (const g of o.gates) { alts.push(Math.round(P.altitude(g.pos))); legs.push(Math.round(g.pos.distanceTo(prev))); if (c.solids.blocked(g.pos, g.radius) || (prev !== c.ship.position && c.solids.segmentHit(prev, g.pos, null) >= 0)) { clear++; c.__hit = [alts.length - 1, c.solids.blocked(g.pos, g.radius), Math.round(prev.distanceTo(c.ship.position))]; } prev = g.pos; } return { alts, legs, blocked: clear, hit: c.__hit, limit: Math.round(o.limit), burn: P.damageAlt, map: c.run.data && c.map && c.map.id }; });
for (const [sec, row, col] of [[0, 2, 0], [0, 3, 1], [2, 2, 1], [3, 1, 0]]) { await launch(sec, row, col); const r = await route(); ok(r.alts.length === 25 && Math.min(...r.alts) >= r.burn + 15 && !r.blocked, `sector ${sec + 1} row ${row}: ` + JSON.stringify(r)); }

await launch(0, 2); await shot('start');
// at = a height over the burn line, beside the way to the next marker
const place = (k) => ev((k) => { const c = window.__vrstar, P = c.planet, o = c.objective.state, u = P.up(c.ship.position, c.ship.position.clone()); c.ship.position.addScaledVector(u, P.damageAlt + k - P.altitude(c.ship.position)); o.prev.copy(c.ship.position); }, k);
const clock = () => ev(() => window.__vrstar.objective.state.t);
const hold = async (k, ms) => { const t0 = await clock(), w0 = Date.now(); while ((await clock()) - t0 < ms / 1000 && Date.now() - w0 < 40000) { await place(k); await wait(60); } };   // (game time: a busy machine runs slow)
const seen = () => ev(() => { const c = window.__vrstar; return { unseen: !!c.player.unseen, on: c.fighters.all.filter((f) => f.active && !f.held && !f.dead && f.target === c.player).length, up: c.fighters.all.filter((f) => f.active && !f.held && !f.dead).length }; });
await hold(500, 6500); let s = await seen(); ok(!s.unseen && s.up >= 4 && s.on >= 2, 'up high: they hunt you ' + JSON.stringify(s));
await hold(45, 4500); s = await seen(); ok(s.unseen && s.on === 0, 'low: they lost you ' + JSON.stringify(s)); await shot('hidden');
await ev(() => window.__vrstar.entities.emit('fire', { linked: true })); await hold(45, 700); s = await seen(); ok(!s.unseen, 'a shot gives you away'); for (let i = 0; i < 12 && !s.unseen; i++) { await hold(45, 1000); s = await seen(); } ok(s.unseen, 'and then they lose you again');
await hold(500, 700); s = await seen(); ok(!s.unseen, 'out in the open they see you');
// through the markers: a jump from just before to just behind each
const through = (off = 0) => ev((off) => { const c = window.__vrstar, o = c.objective.state, g = o.gates[o.next], side = c.planet.up(g.pos, g.pos.clone()).cross(g.normal).normalize().multiplyScalar(off); o.prev.copy(g.pos).addScaledVector(g.normal, -15).add(side); c.ship.position.copy(g.pos).addScaledVector(g.normal, 5).add(side); return o.next; }, off);
await ev(() => { window.__vrstar.flight.state.boostCharge = 0.1; });
await through(); await wait(300); let o = await ev(() => { const c = window.__vrstar, o = c.objective.state; return { next: o.next, passed: o.passed, boost: +c.flight.state.boostCharge.toFixed(2), money: c.run.mission.money }; });
ok(o.next === 1 && o.passed === 1 && o.boost > 0.4 && o.money >= 15, 'a marker counts, pays and tops up the boost ' + JSON.stringify(o));
await through(150); await wait(300); o = await ev(() => { const o = window.__vrstar.objective.state; return { next: o.next, passed: o.passed }; }); ok(o.next === 2 && o.passed === 1, 'a missed one is skipped ' + JSON.stringify(o));
for (let i = 2; i < 24; i++) { await through(); await wait(150); if (i === 4) await shot('low'); }
await through(200); await wait(300); ok(await ev(() => !window.__vrstar.match.over && window.__vrstar.objective.state.next === 24), 'missing the escape point does not end it');
await through(); await until(() => window.__vrstar.match.over); o = await ev(() => ({ out: window.__vrstar.match.result.outcome, detail: window.__vrstar.match.result.detail, unseen: window.__vrstar.player.unseen }));
ok(o.out === 'win', 'escape = win ' + JSON.stringify(o));
await until(() => window.__vrstar.game.state === 'run'); ok(await ev(() => !window.__vrstar.player.unseen && window.__vrstar.run.last.outcome === 'win'), 'back on the map, and visible again');
await launch(0, 2); await ev(() => { const o = window.__vrstar.objective.state; o.t = o.limit; }); await until(() => window.__vrstar.match.over);
ok(await ev(() => window.__vrstar.match.result.outcome) === 'fail', 'out of time = a fail, the run goes on');
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
