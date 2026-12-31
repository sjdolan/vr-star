// The events behind an UNKNOWN SIGNAL (src/run/events.js): node scripts/test-events.mjs [rules derelict relics wreck crate favour sound]   (needs vite on :5199 and PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = (n) => p.screenshot({ path: `${out}/event-${n}.png` });
const until = async (f, a, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a)) return true; await wait(250); } return false; };
const ready = (m) => until((m) => { const S = window.__vrstar.runScreen; return window.__vrstar.game.state === 'run' && S.mode === m && S.armed; }, m);
const said = () => until(() => { const s = window.__vrstar.runScreen.story; return s && s.shown >= s.lines.length; });
const key = async (k) => { await p.keyboard.press(k); await wait(350); };
const press = async (i = 0) => { await key('Enter'); await said(); if (i) await key('ArrowRight'); await key('Enter'); };   // read the page, then its first or second button
const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
await p.goto('http://127.0.0.1:5199/?lobby&once'); await ev(() => localStorage.clear()); await p.reload(); await wait(3500);

// a new run on its map; the first stop is a signal
const fresh = async (kind = 'signal') => {
  await ev((kind) => { const c = window.__vrstar; c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.sector.rows[0][0].kind = kind; c.runScreen.show('map'); }, kind);
  await ready('map');
};
const begin = async (id, change = {}) => { await ev(({ id, change }) => { const c = window.__vrstar, n = c.run.data.sector.rows[0][0]; c.run.events.visit(n, id); Object.assign(c.run.data.event, change); c.run.save(); c.runScreen.show('map'); c.openRun(); }, { id, change }); await ready('story'); };
const D = () => ev(() => { const c = window.__vrstar, d = c.run.data; return { mode: c.runScreen.mode, money: Math.round(d.money), hull: d.hullFrac, event: d.event, story: d.story, pending: d.pending, owed: d.owed, crate: d.crate, cur: d.current, node: d.sector.rows[0][0], st: d.standing, items: d.items, patch: d.patch, over: d.over }; });
const flying = async () => { const r = await until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.match.active); await ev(() => { window.__vrstar.player.hit = () => {}; }); return r; };
const killAll = () => ev(() => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.dead && f.team !== c.player.team) for (let i = 0; i < 5; i++) f.hit(99999, f.position, { source: c.player }); });
const winIt = async () => { for (let i = 0; i < 60; i++) { await killAll(); await wait(500); if (await ev(() => window.__vrstar.match.over || window.__vrstar.game.state === 'run')) break; } await ready('result'); return ev(() => window.__vrstar.run.last); };

if (on('rules')) {
  const r = await ev(() => {
    const c = window.__vrstar, seen = {}; let twice = 0, lonely = 0;
    for (let i = 0; i < 200; i++) {
      c.run.abandon(); c.run.newRun(); const d = c.run.data, had = [];
      for (let k = 0; k < 3; k++) { const n = d.sector.rows[k][0]; d.event = null; d.distress = null; d.story = []; n.kind = 'signal'; c.run.visit(n); had.push(d.events[d.events.length - 1]); }
      for (const x of had) seen[x] = (seen[x] || 0) + 1; if (new Set(had).size < 3) twice++; if (had.includes('favour')) lonely++;
    }
    return { seen, twice, lonely };
  });
  ok(!r.twice && !r.lonely && Object.keys(r.seen).length === 4, 'never the same event twice, no favour without a wingman ' + JSON.stringify(r));
}
if (on('derelict')) {
  await fresh(); await shot('map');
  await begin('derelict', { awake: false, rolls: [0.9, 0.9, 0.9, 0.1] }); let d = await D(); const m0 = d.money;
  await key('Enter'); await said(); await shot('derelict-start'); await key('Enter'); await said(); await wait(300); await shot('derelict-hold');
  await key('Enter'); await said(); await shot('derelict-engine');
  await ev(() => { const c = window.__vrstar; c.run.resume(); c.runScreen.show('map'); c.openRun(); }); await ready('story'); d = await D(); ok(d.event.deck === 1 && d.event.loot.length === 2, 'a reload comes back to the same deck');
  await press(); await said(); await shot('derelict-bridge'); await key('Enter'); await said(); await shot('derelict-boom');
  d = await D(); ok(d.event.step === 'boom' && Math.abs(d.hull - 0.85) < 0.001, 'the vault blows up: hull ' + d.hull);
  await key('Enter'); await ready('reward'); await shot('derelict-reward'); d = await D();
  ok(d.money - m0 === 180 && d.pending.offers.length === 2 && !d.pending.top && d.node.done && d.node.kind === 'signal' && !d.event && !d.story.length, 'you keep what you found ' + JSON.stringify([d.money - m0, d.pending, d.node.kind]));
  await key('Enter'); await ready('map'); d = await D(); ok(Object.values(d.items).join() === '1', 'the upgrade is fitted ' + JSON.stringify(d.items));
  await fresh(); await begin('derelict', { awake: false, rolls: [0.9, 0.9, 0.9, 0.9], relic: null }); for (let i = 0; i < 4; i++) await press(); await said(); await shot('derelict-vault'); await key('Enter'); await ready('reward');
  await key('Enter'); await wait(800); await ready('reward'); await shot('derelict-mk2'); await key('Enter'); await ready('map'); d = await D(); ok(Object.values(d.items).includes(2), 'the vault: an upgrade at Mk II ' + JSON.stringify(d.items));
  await fresh(); await begin('derelict'); await press(1); await ready('map'); d = await D(); ok(d.node.done && !d.pending && d.hull === 1, 'FLY ON: nothing happens');
}
if (on('relics')) {
  // how often each event holds one, and that a reload cannot change it
  const r = await ev(() => {
    const c = window.__vrstar, n = { derelict: 0, crate: 0, sound: 0, favour: 0 }, N = 400; let same = 0;
    for (const id of Object.keys(n)) for (let i = 0; i < N; i++) {
      c.run.abandon(); c.run.newRun(); if (id === 'favour') c.run.addWingman({ name: 'ECHO', ship: 'talon', pilot: 'ace' });
      const k = c.run.data.sector.rows[0][0]; k.kind = 'signal'; c.run.events.visit(k, id); const a = c.run.data.event.relic; if (a) n[id]++;
      c.run.data.event = null; c.run.events.visit(k, id); if ((c.run.data.event.relic || null) === (a || null)) same++;
    }
    c.run.abandon(); c.run.newRun(); for (let i = 0; i < 9; i++) { const x = c.run.rollRelic(); if (x) c.run.giveRelic(x); } const k = c.run.data.sector.rows[0][0]; c.run.events.visit(k, 'sound'); const all = c.run.data.event.relic;
    return { n, same: same / (4 * N), all };
  });
  ok(r.n.derelict > 100 && r.n.derelict < 167 && r.n.crate > 70 && r.n.crate < 130 && r.n.sound === 400 && !r.n.favour && r.same === 1 && r.all === null, 'how often, of 400: ' + JSON.stringify(r));
  const has = () => ev(() => window.__vrstar.run.relics().join());
  // the vault
  await fresh(); await begin('derelict', { awake: false, rolls: [0.9, 0.9, 0.9, 0.9], relic: 'slingshot' }); for (let i = 0; i < 4; i++) await press(); await said(); await shot('relic-vault'); await key('Enter'); await ready('reward');
  await key('Enter'); await wait(800); await ready('relic'); await shot('relic-card'); await key('Enter'); await ready('map'); let d = await D(); ok(await has() === 'slingshot' && !d.pending && !d.owed?.length, 'the vault: a relic, after the bridge\'s upgrade ' + JSON.stringify([d.pending, d.owed]));
  // the crate: the relic is in it from the start; one you already have becomes the Mk II
  for (const own of [false, true]) {
    await fresh(); await begin('crate', { relic: 'sidestep' }); await press(); await ready('map'); d = await D(); ok(d.crate.relic === 'sidestep', 'it is in the crate you carry');
    await ev((own) => { const c = window.__vrstar; if (own) c.run.giveRelic('sidestep'); c.run.events.openCrate(); c.runScreen.show('map'); c.openRun(); }, own); await ready('story');
    await press(); await said(); await key('Enter'); await ready(own ? 'reward' : 'relic'); d = await D(); ok(!d.crate && (own ? d.pending.top : d.pending.offers.join() === 'sidestep'), own ? 'found one since: a Mk II instead' : 'opened: the relic');
    await key('Enter'); await ready('map'); ok(await has() === 'sidestep', 'and it is yours');
  }
}
if (on('wreck')) {
  for (const win of [true, false]) {
    await fresh(); await begin('derelict', { awake: true, rolls: [0.9, 0.1, 0, 0] }); const m0 = (await D()).money;
    await press(); await press(); await said(); await shot('derelict-woke'); await key('Enter'); ok(await flying(), 'somebody is aboard: the fight starts'); await wait(1500); await shot('wreck');
    if (win) { ok(await until(() => window.__vrstar.fighters.all.filter((f) => f.active && f.team !== window.__vrstar.player.team).length >= 2), 'fighters leave the wreck'); await wait(800); await shot('wreck-2'); const l = await winIt(); const d = await D(); ok(l.outcome === 'win' && d.money - m0 >= 60 + 120 && l.fleet.some((x) => /derelict/.test(x)) && d.node.kind === 'signal' && d.node.done && !d.event, 'won: paid with the loot ' + JSON.stringify([l.fleet, d.money - m0])); await shot('wreck-won'); } else { await ev(() => window.__vrstar.openMenu(null)); await ready('result'); const d = await D(); ok(d.money === m0 && !d.event && d.node.done, 'left: the loot is lost'); }
  }
}
if (on('crate')) {
  await fresh(); await begin('crate', { relic: null }); await key('Enter'); await said(); await shot('crate-offer'); await key('Enter'); await ready('map');
  let d = await D(); ok(d.crate && d.crate.left === 2, 'the crate is aboard ' + JSON.stringify(d.crate)); const s0 = d.st.syndicate;
  for (const [i, kind] of [[1, 'skirmish'], [2, 'ambush']]) {
    await ev(({ i, kind }) => { const c = window.__vrstar; c.run.available().forEach((n) => { n.kind = kind; }); c.runScreen.show('map'); }, { i, kind }); await ready('map'); await wait(600); await shot('crate-map-' + i);
    await key('Enter'); await ready('cover'); if (i === 1) await shot('crate-cover'); await key('Enter'); ok(await flying(), kind + ' flies');
    const held = await ev(() => window.__vrstar.fighters.all.filter((f) => f.held && f.held.group === 'customs').length); ok(held === 2, kind + ': two hunters are on their way');
    await ev(() => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.active && x.team !== c.player.team); for (let k = 0; k < 5; k++) f.hit(99999, f.position, { source: c.player }); });
    ok(await until(() => window.__vrstar.fighters.all.filter((f) => f.active && f.faction === 'authority').length === 2), kind + ': they arrive after the first kill'); await wait(700); if (i === 1) await shot('crate-hunters');
    const l = await winIt(); ok(l.outcome === 'win', kind + ' won ' + JSON.stringify(l.fleet)); if (i === 2) { await shot('crate-paid'); d = await D(); ok(!d.crate && l.fleet.some((x) => /250 credits/.test(x)), 'delivered and paid; Syndicate ' + s0 + ' -> ' + d.st.syndicate); }
    await ev(() => { const d = window.__vrstar.run.data; d.pending = null; d.story = []; });
  }
  await fresh(); await begin('crate', { relic: null }); await press(); await ready('map'); await ev(() => { window.__vrstar.run.data.standing.syndicate = 0; });
  await key('ArrowLeft'); await shot('crate-chosen'); await key('Enter'); await ready('story'); await key('Enter'); await said(); await shot('crate-open'); await key('Enter'); await said(); await shot('crate-after'); await key('Enter'); await ready('reward'); await shot('crate-reward');
  d = await D(); ok(!d.crate && d.st.syndicate === -2 && d.pending.top && d.pending.offers.length === 1, 'opened: one Mk II upgrade, Syndicate -2');
  await key('Enter'); await ready('map'); d = await D(); ok(Object.values(d.items).includes(2), 'fitted at Mk II ' + JSON.stringify(d.items));
  await fresh(); await begin('crate', { relic: null }); await press(1); await ready('map'); d = await D(); ok(!d.crate && d.node.done, 'refused: nothing happens');
}
if (on('favour')) {
  const mates = () => ev(() => { const r = window.__vrstar.run; r.addWingman({ name: 'ECHO', ship: 'talon', pilot: 'ace' }); r.addWingman({ name: 'FUZZ', ship: 'kestrel', pilot: 'ace' }); });
  await fresh(); await mates(); await begin('favour'); let d = await D(); const who = d.event.name, tag = 'wing:' + d.event.wing;
  await key('Enter'); await said(); await shot('favour'); await key('Enter'); ok(await flying(), 'the favour flies'); await wait(1500); await shot('favour-fight');
  const o = await ev(() => { const c = window.__vrstar; return { mine: c.ships.filter((s) => s !== c.player && s.team === c.player.team).map((s) => s.runTag), foes: c.ships.filter((s) => s.team !== c.player.team).map((s) => s.name) }; });
  ok(o.mine.join() === tag && o.foes.length === 3, 'just the two of you against three ' + JSON.stringify(o));
  const l = await winIt(); d = await D(); const w = d.patch.find((x) => x.name === who); ok(l.outcome === 'win' && w && w.level === 4 && w.lives === 2 && d.patch.length === 2, 'won: ' + JSON.stringify([l.fleet, w])); await shot('favour-won');
  const x = await ev(() => window.__vrstar.run.fleetExtras().map((e) => [e.name, e.level, e.lives])); ok(x.some((e) => e[0] === who && e[1] === 4 && e[2] === 2), 'and flies so from now on ' + JSON.stringify(x));
  for (const gone of [false, true]) {
    await fresh(); await mates(); await begin('favour', { gone }); const n = (await D()).event.name; await press(1); await said(); if (gone) await shot('favour-no'); await key('Enter'); await ready('map');
    const ex = await ev(() => window.__vrstar.run.fleetExtras().map((e) => e.name)); ok(!ex.includes(n) && ex.length === 1, 'refused: ' + n + ' stays away ' + ex);
    if (gone) { await ev(() => { window.__vrstar.runScreen.show('hangar'); }); await wait(600); await shot('favour-hangar'); await ev(() => window.__vrstar.runScreen.show('map')); await ready('map'); }
    await ev(() => { const c = window.__vrstar, m = c.run.available()[0]; m.kind = 'patrol'; c.run.startMission(m); }); await flying(); const r = await winIt(); d = await D(); ok(d.patch.some((q) => q.name === n && !q.away) === !gone && d.patch.length === (gone ? 1 : 2), (gone ? 'gone for good ' : 'back after one mission ') + JSON.stringify(r.fleet));
  }
}
if (on('sound')) {
  // the patterns and the score
  const u = await ev(async () => {
    const { makePattern, scoreOf } = await import('/src/run/soundcheck.js'), S = window.__vrstar.CONFIG.run.missions.evSound.script; let bad = 0;
    for (const r of S.rounds) for (let i = 0; i < 300; i++) { const q = makePattern(r), on = q.filter(Boolean); if (q.length !== 4 * (r.bars || 1) || on.length !== r.notes || !q[0] || new Set(on).size !== Math.min(r.sounds, r.notes)) bad++; }
    return { bad, best: scoreOf(['perfect', 'perfect'], 0, S), stray: scoreOf(['perfect', 'perfect'], 1, S), wrong: scoreOf(['perfect', 'wrong'], 0, S), fair: scoreOf(['fair', 'fair'], 0, S) };
  });
  ok(!u.bad && u.best.flawless && u.best.score === 1 && !u.stray.flawless && u.stray.score === 0.75 && u.wrong.score === 0.5 && !u.fair.flawless, 'patterns and score ' + JSON.stringify(u));
  // a player on real keys' path (the controls object), right on time / 1 in 4 wrong / silent
  const robot = (how) => ev((how) => {
    const c = window.__vrstar, S = c.objective.sound, own = S.hands; window.__asked = 0; let hit = new Set(), n = 0; const jam = c.audio.jam; window.__jams = [];
    c.audio.jam = (id, at) => { if (at) { const q = c.rhythm.clock(); window.__jams.push([(at - q.t0) / q.spb, id]); } jam(id, at); };
    S.hands = (ctl) => {
      const st = S.state, q = c.rhythm.clock(); ctl.fire = ctl.boost = ctl.targetNext = false; ctl.throttle = 0.7;
      // after round 1 it asks: once again, then carry on
      if (st && st.asking) { const b = (q.m - q.t0) / q.spb; if (b > st.asking.from + 3 && !st.asking.told) { st.asking.told = true; window.__asked = (window.__asked || 0) + 1; ctl[window.__asked === 1 ? 'fire' : 'boost'] = true; } }
      if (st && st.rounds && how !== 'silent') { const b = (q.m - q.t0) / q.spb, k = Math.floor(b), R = st.rounds.find((r) => k >= r.answer && k < r.end);
        if (R && R.pattern[k - R.answer] && !hit.has(k)) { hit.add(k); let id = R.pattern[k - R.answer]; if (how === 'sloppy' && ++n % 4 === 0) id = id === 'fire' ? 'boost' : 'fire'; ctl[id === 'target' ? 'targetNext' : id] = true; } }
      own(ctl); window.__ctl = [ctl.fire, ctl.boost, ctl.targetNext, ctl.throttle];
    };
    window.__undo = () => { S.hands = own; c.audio.jam = jam; };
  }, how);
  for (const [how, pics] of [['look', true], ['good', false], ['sloppy', false], ['silent', false]].filter(([h]) => !process.env.HOW || process.env.HOW === h)) {
    // (look = the pictures: each one freezes the game for a moment, so that run is not scored. The others fly in a small window, for the frame rate)
    await p.setViewportSize(pics ? { width: 1280, height: 720 } : { width: 480, height: 270 });
    await fresh(); await begin('sound'); const m0 = (await D()).money; await key('Enter'); await said(); if (pics) await shot('sound-page');
    await ev(() => { if (window.__notes) return; window.__notes = []; for (const P of [OscillatorNode, AudioBufferSourceNode]) { const go = P.prototype.start; P.prototype.start = function (t = 0, ...a) { if (t) window.__notes.push(t); return go.call(this, t, ...a); }; } });   // (every sound booked ahead: the music, the metronome, the DJ)
    await robot(how); await key('Enter'); ok(await flying(), how + ': the contest starts');
    // the song is off: in a count-in, nothing is booked but the metronome (one note a beat, two on the bar line)
    if (!pics) {
    await until(() => { const s = window.__vrstar.objective.sound.state, q = window.__vrstar.rhythm.clock(); return s && s.rounds && s.asked && (q.m - q.t0) / q.spb > s.rounds[1].ready + 3.9; }, null, 90000);
    ok(await ev(() => window.__asked) === 2, 'round 1 once again, then on with round 2');
    const quiet = await ev(() => { const c = window.__vrstar, q = c.rhythm.clock(), r = c.objective.sound.state.rounds[1].ready; return window.__notes.map((t) => (t - q.t0) / q.spb).filter((b) => b > r - 0.01 && b < r + 3.9).map((b) => +(b - r).toFixed(2)); });
    ok(quiet.length === 5 && quiet.every((b) => b % 1 === 0), 'no music, only the metronome ' + JSON.stringify(quiet));
    }
    if (pics) {
      const phase = async (n, f) => { ok(await until(([i, w]) => { const s = window.__vrstar.objective.sound.state, q = window.__vrstar.rhythm.clock(), b = (q.m - q.t0) / q.spb; return s && s.rounds && (i === 0 || s.asked) && b > s.rounds[i][w] + 1.1; }, f, 90000), 'reached ' + n); await shot('sound-' + n); };
      await phase('intro', [0, 'intro']); await phase('count', [0, 'ready']); await phase('listen', [0, 'call']);
      ok(await until(() => { const s = window.__vrstar.objective.sound.state; return s && s.asking; }, null, 60000), 'it asks after round 1'); await shot('sound-ask');
      ok(await until(() => window.__asked === 1 && !window.__vrstar.objective.sound.state.asking, null, 60000), 'fire: once more'); await shot('sound-again'); await phase('next', [1, 'ready']); await phase('count2', [1, 'set']); await phase('turn', [1, 'answer']); await phase('new', [4, 'intro']); await phase('blind', [6, 'answer']);
      const x = await ev(() => { const c = window.__vrstar; return { ctl: window.__ctl, speed: c.flight.state.velSpeed, off: Math.max(...window.__jams.map(([b]) => Math.abs(b - Math.round(b)))), n: window.__jams.length, clicks: window.__jams.filter(([b, id]) => id === 'tick' || id === 'tock').map(([b, id]) => [Math.round(b), id]) }; });
      ok(x.clicks.length > 60 && x.clicks.every(([b, id], i) => (!i || b === x.clicks[i - 1][0] + 1) && (id === 'tock') === (b % 4 === 0)), 'the metronome: every beat once, the bar line higher ' + x.clicks.length); delete x.clicks;
      ok(!x.ctl.some(Boolean) && Math.abs(x.speed) < 2 && x.off < 0.001 && x.n > 10, 'the ship is parked, nothing fires, the DJ is exactly on the beat ' + JSON.stringify(x));
    }
    ok(await until(() => window.__vrstar.game.state === 'run' && window.__vrstar.runScreen.mode === 'result', null, 200000), 'it ends by itself'); await ready('result'); if (pics) await shot('sound-result');
    await ev(() => window.__undo());
    const l = await ev(() => ({ last: window.__vrstar.run.last, contest: window.__vrstar.run.contest })), d = await D(), info = JSON.stringify([l.contest, l.last.outcome, l.last.detail, l.last.why, l.last.fleet, d.money - m0, d.pending]);
    if (how === 'good') ok(l.contest.flawless && d.pending && d.pending.type === 'relic' && d.pending.offers.length === 1 && d.money - m0 === 120, 'flawless: credits and a relic ' + info);
    if (how === 'sloppy') ok(l.last.outcome === 'win' && !d.pending && d.money - m0 === 120, 'a quarter wrong: only the credits ' + info);
    if (how === 'silent') ok(l.last.outcome === 'fail' && !d.pending && d.money === m0 && d.hull === 1, 'silent: nothing lost ' + info);
    ok(d.node.done && d.node.kind === 'signal' && !d.event, 'the signal is dealt with');
  }
}
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
