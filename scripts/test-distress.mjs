// Phase 8 distress call (src/run/distress.js): node scripts/test-distress.mjs [message trap pilot ship]   (needs vite on :5199 and PW_PATH)
// The stop on the map, its message, both buttons, a reload in the middle, and each of the three truths flown to its end.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = (n) => p.screenshot({ path: `${out}/distress-${n}.png` });
const until = async (f, a, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a)) return true; await wait(300); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await ev(() => localStorage.clear()); await p.reload(); await wait(3500);

// --- the odds and the maps ---
const st = await ev(async () => {
  const { makeCall, callLines } = await import('/src/run/distress.js'), { makeSector, makeRng } = await import('/src/run/map.js'), R = window.__vrstar.CONFIG.run;
  const n = { pilot: 0, ship: 0, trap: 0 }; let empty = 0, own = 0, withStop = 0, stuck = 0, maps = 0;
  R.sectors.forEach((sec, i) => { for (let s = 0; s < 500; s++) {
    const c = makeCall(makeRng(s * 7919 + i), sec); n[c.truth]++; if (!callLines(c, sec).length) empty++; if (c.faction && c.faction === sec.faction) own++;
    const m = makeSector(sec, makeRng(s * 104729 + i), i); maps++; if (m.rows.flat().some((x) => x.kind === 'distress')) withStop++;
    if (m.rows.some((r) => !r[0].id.endsWith('last') && r.every((x) => R.nodes[x.kind] && x.kind !== 'distress'))) stuck++;
  } });
  return { n, empty, own, withStop, stuck, maps };
});
console.log(JSON.stringify(st));
ok(Object.values(st.n).every((x) => x > 500), 'all three truths come up'); ok(!st.empty && !st.own, 'every call has a message, and no owner of a sector calls for help there');
ok(st.withStop > st.maps * 0.5, `most sector maps have a call (${Math.round(100 * st.withStop / st.maps)}%)`); ok(!st.stuck, 'no row is services only (but the trader before the boss)');

// --- a run whose first row holds the call; force = the truth behind it ---
let d, o;
const setup = async (truth) => {
  await ev(async (truth) => {
    const c = window.__vrstar, { makeCall } = await import('/src/run/distress.js'), { makeRng } = await import('/src/run/map.js');
    c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null;
    const n = d.sector.rows[0][0]; n.kind = 'distress';
    for (let s = 1; ; s++) { d.seed = s; let h = s; for (const x of n.id) h = Math.imul(h ^ x.charCodeAt(0), 16777619); if (makeCall(makeRng(h >>> 0), c.run.sectorDef).truth === truth) break; }
    c.game.toRun ? c.game.toRun() : 0; c.runScreen.show('map');
  }, truth);
  await wait(2000);
};
const data = () => ev(() => { const c = window.__vrstar, d = c.run.data; return { mode: c.runScreen.mode, call: d.distress, story: d.story, node: d.sector.rows[0][0], cur: d.current, standing: d.standing, patch: d.patch.map((x) => x.name), over: d.over, state: c.game.state }; });

const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
if (on('message')) {
await setup('trap'); await shot('map');
await p.keyboard.press('Enter'); await wait(2500);
d = await data(); ok(d.call && d.call.truth === 'trap' && d.story[0] === 'distress' && !d.node.done, 'LISTEN opens the message: ' + JSON.stringify(d.call) + ' mode ' + d.mode);
await p.keyboard.press('Enter'); await wait(1200); await shot('message');
const before = d.call;
await ev(() => { const c = window.__vrstar; c.run.resume(); }); d = await data();
ok(JSON.stringify(d.call) === JSON.stringify(before) && d.story[0] === 'distress', 'a reload brings back the same call');
await p.keyboard.press('ArrowRight'); await wait(300); await p.keyboard.press('Enter'); await wait(1500);
d = await data(); ok(d.node.done && d.node.kind === 'distress' && !d.call && !d.story.length && d.mode === 'map' && d.cur === d.node.id, 'FLY ON closes the stop: ' + JSON.stringify([d.mode, d.node, d.standing]));
}

const answer = async (truth) => {
  await setup(truth);
  const ready = (m) => until((m) => { const S = window.__vrstar.runScreen; return S.mode === m && S.armed; }, m);
  await ready('map'); await p.keyboard.press('Enter'); await ready('story'); await until(() => { const s = window.__vrstar.runScreen.story; return s && s.shown >= s.lines.length; }); if (truth !== 'trap') await shot('message-' + truth);
  await p.keyboard.press('Enter'); ok(await until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.match.active), truth + ': ANSWER IT launches the mission');
  await wait(2000); await ev(() => { window.__vrstar.player.hit = () => {}; });
};
const killAll = () => ev(() => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.dead && f.team !== c.player.team) for (let i = 0; i < 5; i++) f.hit(99999, f.position, { source: c.player }); });
const toCaller = (m) => ev((m) => { const c = window.__vrstar, pod = c.objective.state.pod; c.ship.position.copy(pod).x += m; }, m);
const won = async () => { let r = false; for (let i = 0; i < 20 && !r; i++) { await killAll(); await wait(700); r = await ev(() => window.__vrstar.match.over); } return ev(() => window.__vrstar.match.result && window.__vrstar.match.result.outcome); };

if (on('trap')) {
await answer('trap'); await shot('trap-1');
await toCaller(250); await wait(1200); await shot('trap-2');
o = await ev(() => { const c = window.__vrstar; return { sprung: c.objective.state.sprung, foes: c.fighters.all.filter((f) => f.active && !f.held && f.team !== c.player.team).length }; });
ok(o.sprung && o.foes >= 2, 'trap: sprung near the beacon ' + JSON.stringify(o)); ok(await won() === 'win', 'trap: clearing them wins');
await until(() => window.__vrstar.game.state === 'run'); d = await data(); ok(d.node.done && !d.call && !d.over, 'trap: the stop is done');
}

if (on('pilot')) {
await answer('pilot'); const n0 = (await data()).patch.length;
await toCaller(10); await wait(1200); await shot('pilot');
o = await ev(() => { const o = window.__vrstar.objective.state; return { picked: o.picked, saved: o.saved && o.saved.name }; }); ok(o.picked && o.saved, 'pilot: back online ' + JSON.stringify(o));
ok(await won() === 'win', 'pilot: win'); await until(() => window.__vrstar.game.state === 'run'); await wait(500);
o = await ev(() => { const c = window.__vrstar; return { patch: c.run.data.patch.map((x) => x.name), fleet: c.run.last.fleet }; }); ok(o.patch.length === n0 + 1, 'pilot: joins The Patch ' + JSON.stringify(o)); await shot('pilot-end');
}

if (on('ship')) {
await answer('ship'); await shot('ship');
d = await data(); const f = d.node.caller;
o = await ev(() => { const w = window.__vrstar.objective.state.ward; return { cls: w.cls, paint: w.paint, team: w.team === window.__vrstar.player.team, name: w.name }; });
ok(f && o.cls === 'freighter' && o.paint === f && o.team, 'ship: a freighter in its own colours ' + JSON.stringify(o));
const s0 = d.standing[f];
await ev(() => { const w = window.__vrstar.objective.state.ward; w.position.copy(w.route[w.route.length - 1]); });
await until(() => window.__vrstar.match.over); await until(() => window.__vrstar.game.state === 'run'); await wait(500);
d = await data(); ok(d.standing[f] - s0 >= 1.5, `ship: ${f} standing ${s0} -> ${d.standing[f]}`); await shot('ship-end');
}

ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
