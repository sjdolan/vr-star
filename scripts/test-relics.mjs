// The relics (run/relics.js): the ones you fly with on a hand-cranked clock, then where they come from, Last Stand, Overdrive and the screens.
// node scripts/test-relics.mjs [outdir for pictures]   (vite :5199 or URL=; PW_PATH)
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
  const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.CONFIG.eject.lastChance = 0;
  window.__render = c.renderer.render; c.renderer.render = () => {}; window.__step(30);
  window.__begin = (relics, kind = 'patrol', fleet = []) => {
    if (c.run.inMission) { c.openMenu(null); window.__step(20); }
    c.run.newRun(); const d = c.run.data; d.pending = null; d.story = []; d.muster = false; for (const s of fleet) c.run.addShip(s); for (const r of relics) c.run.giveRelic(r);
    c.run.startMission({ id: 't', kind, row: 0, next: [] });
    window.__step(60); for (let i = 0; i < 600 && !c.rhythm.started; i++) window.__step(1);
  };
  window.__beat = () => { const k = c.rhythm.clock(); return (k.m - k.t0) / k.spb; };
  window.__safe = () => { const d = c.player.defenses; d.shield = d.maxShield; d.hull = d.maxHull; };
  window.__key = (t, code) => window.dispatchEvent(new KeyboardEvent(t, { code, key: code.slice(3).toLowerCase() }));
  // press fire at these beats; returns the judged shots { beat, dmg, grade } and misses
  window.__shoot = (beats) => {
    const got = [], miss = [], take = c.rhythm.takeShot, m = (e) => miss.push(window.__beat()); c.entities.on('rhythmMiss', m);
    c.rhythm.takeShot = () => { const s = take(); if (s) got.push({ beat: window.__beat(), dmg: s.damage, grade: s.grade }); return s; };
    const todo = [...beats]; let down = false;
    while ((todo.length || down) && window.__beat() < 400) window.__step(1, () => { window.__safe(); if (down) { window.__key('keyup', 'KeyF'); down = false; } else if (todo.length && window.__beat() >= todo[0]) { todo.shift(); window.__key('keydown', 'KeyF'); down = true; } });
    window.__step(3); c.rhythm.takeShot = take; return { got, miss: miss.slice() };
  };
});
let r = await ev(() => {
  const c = window.__vrstar, R = c.CONFIG.rhythm, w = () => [R.perfect, R.good, R.window], base = w(); window.__begin(['syncopation']);
  const inside = w(), at = Math.ceil(window.__beat()) + 1, on = window.__shoot(Array.from({ length: 12 }, (_, i) => at + i / 2 + 0.02)), n = Math.ceil(window.__beat()) + 1, late = window.__shoot([n + 0.1]);
  c.openMenu(null); window.__step(20); const after = w();
  window.__begin([]); const a2 = Math.ceil(window.__beat()) + 1, without = window.__shoot([a2 + 0.02, a2 + 0.52]);
  return { base, inside, after, n: on.got.length, dmg: [...new Set(on.got.map((s) => s.dmg.toFixed(2)))], misses: on.miss.length, late: late.got[0].grade, without: [without.got.length, without.miss.length] };
});
ok(r.n === 12 && r.misses === 0 && r.dmg.length === 1, `Syncopation: 12 presses, half a beat apart, 12 full shots (${JSON.stringify(r)})`);
ok(r.inside.every((v, i) => Math.abs(v - r.base[i] * 0.8) < 1e-9) && r.after.join() === r.base.join() && r.late === 'good', '...the windows are 20% shorter in the mission, and back to normal after it');
ok(r.without[0] === 1 && r.without[1] === 1, '...without it the half beat is a miss');
r = await ev(() => {
  const c = window.__vrstar; window.__begin(['slingshot']); const fl = c.flight.state, tap = () => { window.__key('keydown', 'KeyV'); window.__step(3, window.__safe); window.__key('keyup', 'KeyV'); window.__step(3, window.__safe); };
  tap(); const drifting = fl.drift; window.__step(20, window.__safe); tap(); const short = c.relics.armed; tap(); window.__step(75, window.__safe); tap(); const long = c.relics.armed;
  const a = Math.ceil(window.__beat()) + 1, s = window.__shoot([a + 0.17, a + 1.02, a + 2.02]).got; return { drifting, short, long, s: s.map((x) => [x.grade, +x.dmg.toFixed(2)]) };
});
ok(r.drifting && !r.short && r.long, 'Slingshot: a real drift arms it, a tap does not ' + JSON.stringify(r));
ok(r.s[0][0] !== 'perfect' && r.s[1][0] === 'perfect' && Math.abs(r.s[1][1] / r.s[2][1] - 3) < 0.02, '...the first PERFECT hits three times as hard, a GOOD before it does not use it up');
r = await ev(() => {
  const c = window.__vrstar; window.__begin(['sidestep']); const res = [];
  const kick = (beat) => { while (window.__beat() < beat) window.__step(1, window.__safe); window.__key('keydown', 'KeyL'); window.__step(4, window.__safe); window.__key('keyup', 'KeyL'); const h = () => { const d = c.player.defenses, s = d.shield; c.player.hit(1, c.ship.position.clone(), {}); return d.shield < s; }; const hurt = h(); window.__step(2, window.__safe); return hurt; };
  const a = Math.ceil(window.__beat()) + 1; res.push(kick(a + 0.02)); window.__step(33, window.__safe); { const d = c.player.defenses, s = d.shield; c.player.hit(1, c.ship.position.clone(), {}); res.push(d.shield < s); }
  res.push(kick(a + 2.02)); res.push(kick(a + 4.02)); res.push(kick(a + 9.4)); return res;
});
ok(r.join() === 'false,true,true,false,true', 'Sidestep: safe on the beat, over after half a second, not again in the same bar, again a bar later, never off the beat ' + r);
r = await ev(() => {
  const c = window.__vrstar; window.__begin(['slipstream']); const fl = c.flight.state, V = c.ship.position.constructor, real = c.solids.providers.slice(), P = c.solids.providers, res = {};
  const wall = (d, kind) => ({ focus() {}, segmentHit: () => -1, blocked: () => false, contact: (pos, rad, o) => { if (rad <= d || rad < 20) return false; o.depth = rad - d; o.kind = kind; o.normal = new V(0, 1, 0); return true; } });
  const gain = (list, thr) => { P.splice(0, P.length, ...list); c.controls.throttle = thr; fl.boostCharge = 0.2; window.__step(60, () => { window.__safe(); c.controls.throttle = thr; fl.speed = thr * c.CONFIG.flight.maxSpeed; }); return +(fl.boostCharge - 0.2).toFixed(2); };
  res.far = gain([wall(200, 'rock')], 1); res.rock = gain([wall(30, 'rock')], 1); res.debris = gain([wall(30, 'debris')], 1); res.slow = gain([wall(30, 'rock')], 0.2); P.splice(0, P.length, ...real); return res;
});
ok(r.rock > r.far + 0.3 && Math.abs(r.debris - r.far) < 0.06 && Math.abs(r.slow - r.far) < 0.06, 'Slipstream: boost gained in a second far off, by a rock, by debris, by a rock but slow: ' + JSON.stringify(r));
r = await ev(() => {
  const c = window.__vrstar, res = {};
  for (const have of [true, false]) {
    window.__begin(have ? ['laststand'] : [], 'skirmish', ['talon', 'kestrel']); const l = c.fighters.all.filter((f) => f.active && f.runTag && f.runTag.startsWith('ship:'));
    for (const f of l) { f.blowUp(null); window.__step(5, window.__safe); } const gone = l.every((f) => f.out);
    c.match.conclude('win'); for (let i = 0; i < 1200 && c.run.inMission; i++) window.__step(1);
    res[have] = { flew: l.length, gone, left: c.run.data.fleet.length, hulls: c.run.data.fleet.map((s) => +s.hull.toFixed(2)), news: c.run.last.fleet.filter((x) => /LAST STAND|LOST/.test(x)) };
  }
  return res;
});
ok(r.true.flew === 2 && r.true.gone && r.true.left === 2 && r.false.left === 1 && r.true.news.length === 2, 'Last Stand: of two ships shot down one comes home, without it none ' + JSON.stringify(r));
r = await ev(() => {
  const c = window.__vrstar, res = {};
  for (const have of [true, false]) { window.__begin(have ? ['overdrive'] : []); c.run.data.hullFrac = 0.5; c.entities.emit('hit', { target: null, point: c.ship.position, heavy: true, perfect: true }); const hit = c.run.mission.money; c.player.defenses.hull = c.player.defenses.maxHull * 0.5; c.match.conclude('win'); for (let i = 0; i < 1200 && c.run.inMission; i++) window.__step(1); res[have] = { hit, bonus: c.run.last.bonus, repaired: +c.run.last.repaired.toFixed(2) }; }
  return res;
});
ok(Math.abs(r.true.hit / r.false.hit - 1.5) < 1e-6 && Math.abs(r.true.bonus / r.false.bonus - 1.5) < 0.01 && r.true.repaired === 0 && r.false.repaired > 0.25, 'Overdrive: hits and bonus pay half as much again, no repair ' + JSON.stringify(r));
r = await ev(() => {
  const c = window.__vrstar, res = {};
  for (const kind of ['elite', 'aceduel', 'strike', 'patrol', 'hardpoints', 'trench']) { c.openMenu(null); window.__step(5); window.__begin([], kind); c.match.conclude('win'); for (let i = 0; i < 1500 && c.run.inMission; i++) window.__step(1); const q = c.run.data.pending; res[kind] = q && q.type + (q.type === 'relic' ? q.offers.length + q.next.type : ''); }
  window.__begin([], 'elite'); c.match.conclude('win'); for (let i = 0; i < 1500 && c.run.inMission; i++) window.__step(1);
  const q = c.run.data.pending, [a] = q.offers, saved = JSON.parse(localStorage.getItem('vrstar.run')); c.run.data.story = []; res.saved = saved.pending.type;
  res.bad = c.run.takeRelic('nonsense'); res.took = c.run.takeRelic(a); res.has = c.run.hasRelic(a); res.next = c.run.data.pending.type;
  for (const id of ['slingshot', 'sidestep', 'slipstream', 'laststand', 'overdrive', 'syncopation', 'powerchord', 'thedrop']) c.run.giveRelic(id); res.none = c.run.rollRelic(() => 0.5); res.twice = c.run.giveRelic('slingshot'); return res;
});
ok(r.elite === 'relic2reward' && r.aceduel === 'relic2reward' && r.strike === 'relic2reward' && r.patrol === 'reward' && r.hardpoints === 'reward' && r.trench === 'reward', 'only the three hard missions give a relic ' + JSON.stringify(r));
ok(r.saved === 'relic' && !r.bad && r.took && r.has && r.next === 'reward' && r.none === null && !r.twice, '...saved, taken once, the upgrade comes next, none left when you have them all');
// an old run with Syncopation as an upgrade
r = await ev(() => { const c = window.__vrstar; c.run.newRun(); const d = JSON.parse(JSON.stringify(c.run.data)); d.fleet[0].items = { syncopation: 2, lens: 1 }; d.relics = {}; d.pending = { type: 'reward', offers: ['syncopation', 'lens'], from: 'X' }; localStorage.setItem('vrstar.run', JSON.stringify(d)); c.run.resume(); return { items: c.run.data.items, relic: c.run.hasRelic('syncopation'), offers: c.run.data.pending.offers }; });
ok(r.relic && !r.items.syncopation && r.items.lens === 1 && r.offers.join() === 'lens', 'an old run: the Syncopation upgrade becomes the relic ' + JSON.stringify(r));
// pictures
const shot = async (name, f) => { await ev(f); await ev(() => { const c = window.__vrstar; window.__step(90); c.renderer.render = window.__render; window.__step(1); c.renderer.render = () => {}; }); await p.screenshot({ path: `${out}/${name}.png` }); };
await shot('relic-pick', () => { const c = window.__vrstar; c.run.newRun(); c.run.data.story = []; c.run.data.pending = { type: 'relic', offers: ['slingshot', 'syncopation'], from: 'ELITE HUNT', next: { type: 'reward', offers: ['lens'], from: 'ELITE HUNT' } }; c.run.save(); c.openRun(); window.__step(10); });
ok(await ev(() => window.__vrstar.runScreen.mode === 'relic' && window.__vrstar.run.data.pending.offers.join() === 'slingshot,syncopation'), 'a saved choice of relics comes back as it was');
r = await ev(() => { const c = window.__vrstar; window.__step(60); const k = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'Enter', key: 'Enter' })); k('keydown'); window.__step(3); k('keyup'); window.__step(60); return [c.runScreen.mode, c.run.relics()]; });
ok(r[0] === 'reward' && r[1].join() === 'slingshot', 'Enter picks the relic, then the upgrade screen opens ' + JSON.stringify(r));
await shot('relic-map', () => { const c = window.__vrstar; c.run.data.pending = null; for (const id of ['slingshot', 'overdrive', 'syncopation']) c.run.giveRelic(id); c.run.data.sector.rows[0][0].kind = 'elite'; c.runScreen.show('map'); });
await shot('relic-overview', () => { const c = window.__vrstar; for (const id of ['sidestep', 'slipstream', 'laststand', 'powerchord', 'thedrop']) c.run.giveRelic(id); c.runScreen.show('ship'); });
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
