// The two relics that change your shot (run/relics.js): POWER CHORD and THE DROP, in a real mission on a hand-cranked clock.
// node scripts/test-gun-relics.mjs [outdir for pictures]   (vite :5199 or URL=; PW_PATH). About a minute.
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
  const c = window.__vrstar; c.CONFIG.audio.enabled = false; c.CONFIG.eject.lastChance = 0; c.CONFIG.rhythm.combo.damage = [1, 1, 1, 1];   // (the relics' own damage only)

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

await ev(() => {
  const c = window.__vrstar, V = c.ship.position.constructor, k0 = window.__key;
  // hold fire over these stretches of beats [[down, up], ...]; hold() also keeps the foes where `place` puts them. Returns every shot.
  window.__hold = (spans, place) => {
    const got = [], miss = [], on = { fire: (e) => { if (e.heavy) got.push({ beat: +window.__beat().toFixed(2), bolts: e.bolts, drop: +(e.drop || 0).toFixed(2), grade: e.grade }); }, rhythmMiss: () => miss.push(+window.__beat().toFixed(2)) };
    for (const [n, f] of Object.entries(on)) c.entities.on(n, f);
    const todo = spans.flatMap(([a, z]) => [[a, 'keydown'], [z, 'keyup']]);
    while (todo.length && window.__beat() < 900) window.__step(1, () => { window.__safe(); if (place) place(); while (todo.length && window.__beat() >= todo[0][0]) k0(todo.shift()[1], 'KeyF'); });
    window.__step(4, () => { window.__safe(); if (place) place(); });
    return { got: got.slice(), miss: miss.slice() };   // (listeners cannot be taken off: they go on filling their own lists)
  };
  window.__bar = () => Math.ceil(window.__beat() / 4) * 4 + 4;   // a bar line that is still to come
  window.__foes = () => c.ships.filter((s) => s !== c.player && s.team !== c.player.team && !s.dead);
  // keep foe i straight ahead at at[i] metres, healed unless heal is false; no rocks in the way
  window.__line = (at, side = [], heal = true) => () => window.__foes().forEach((f, i) => { const d = f.defenses; if (heal) { d.shield = d.maxShield; d.hull = d.maxHull; } f.position.copy(c.ship.localToWorld(new V(at[i] === undefined ? 0 : side[i] || 0, at[i] === undefined ? 3000 : 0, -(at[i] || 0)))); });
  window.__solid = c.solids.segmentHit;
  window.__clear = (wall = 0) => { c.solids.segmentHit = (a, b, n) => { if (!wall) return -1; const q = new V(0, 0, -1).applyQuaternion(c.ship.quaternion), u = a.clone().sub(c.ship.position).dot(q), v = b.clone().sub(c.ship.position).dot(q); if (u < wall && v >= wall) { if (n) n.copy(q).negate(); return (wall - u) / (v - u); } return -1; }; };
  window.__damage = () => { const d = new Map(); for (const f of c.fighters.all) { if (!f.__hit0) f.__hit0 = f.hit; f.hit = (x, p, e) => { d.set(f, (d.get(f) || 0) + x); return f.__hit0(x, p, e); }; } return d; };
});
// ---- POWER CHORD
let r = await ev(() => { const c = window.__vrstar; window.__begin(['powerchord']); window.__clear(); const b = window.__bar(), t = (x, l = 0.02) => [x + l, x + l + 0.2];
  const run = window.__hold([...Array.from({ length: 9 }, (_, i) => t(b + i)), t(b + 9, 0.17), t(b + 10), [b + 11.42, b + 11.5], t(b + 13)]); window.__begin([]); const p = window.__bar(); return { run, plain: window.__hold(Array.from({ length: 5 }, (_, i) => t(p + i))) }; });
ok(r.run.got.map((s) => s.bolts).join() === '2,3,3,4,4,5,5,6,6,6,6,2', 'Power Chord: every second PERFECT adds a bolt up to 6, a GOOD keeps them, a miss is back to 2: ' + r.run.got.map((s) => s.bolts + s.grade[0]).join(' '));
ok(r.run.miss.length === 1 && r.plain.got.every((s) => s.bolts === 2), '...without the relic always 2');
r = await ev(() => { const c = window.__vrstar; window.__begin(['powerchord']); window.__clear(); const hits = [], G = c.CONFIG.weapons.gimbal; G.enabled = false;   // (straight ahead: the foe is carried along in front of the guns, so there is nothing to lead)
  c.entities.on('hit', (e) => hits.push(e)); const d = window.__damage(), place = window.__line([300]), b = window.__bar(), f = window.__foes()[0], m0 = c.run.mission.money, h0 = c.run.mission.hits;
  window.__hold(Array.from({ length: 10 }, (_, i) => [b + i + 0.02, b + i + 0.2]), place); window.__step(40, place); G.enabled = true; const n = hits.length, first = hits.slice(0, 2).map((e) => e.damage), last = hits.slice(-6).map((e) => e.damage);
  return { n, first, last, total: d.get(f), credited: c.run.mission.hits - h0 }; });
ok(r.last.reduce((a, x) => a + x, 0) === 9 && r.first.reduce((a, x) => a + x, 0) === 4.5, 'six bolts do twice the damage of two, all on a ship 300 m ahead ' + JSON.stringify(r));
ok(r.credited === 20, '...and pay no more than two: ' + r.credited + ' hits credited for 10 shots');
// ---- THE DROP
r = await ev(() => { const c = window.__vrstar; window.__begin(['thedrop'], 'skirmish'); window.__clear(); const d = window.__damage(), at = [150, 400, 700, 500], place = window.__line(at, [0, 0, 0, 60]); place(); const foes = window.__foes(), b = window.__bar(), m0 = c.run.mission.hits;
  const run = window.__hold([[b + 1.02, b + 4.02]], () => { place(); if (window.__beat() > b + 2 && !window.__on) { window.__on = 1; d.clear(); } });
  return { run, n: foes.length, dmg: foes.map((f) => +(d.get(f) || 0).toFixed(2)), credited: c.run.mission.hits - m0 }; });
ok(r.run.got.length === 2 && r.run.got[1].drop === 1 && r.run.got[1].grade === 'perfect' && r.run.miss.length === 0, 'The Drop: fire on beat 2, hold, let go on beat 1 ' + JSON.stringify(r));
ok(r.dmg.slice(0, Math.min(3, r.n)).every((x) => x === 31.5) && (r.n < 4 || r.dmg[3] === 0), '...31.5 damage to every ship in line, none to one 60 m beside it');
r = await ev(() => { const b = window.__bar(), g = (s) => window.__hold(s, window.__line([200])), out = {};
  out.two = g([[b + 2.02, b + 4.02]]).got.map((s) => s.drop); let q = window.__bar(); out.beat3 = g([[q + 0.02, q + 2.02]]); q = window.__bar(); out.after = g([[q + 0.02, q + 0.2], [q + 1.02, q + 1.5]]); q = window.__bar(); out.late = g([[q + 1.02, q + 4.4]]); q = window.__bar(); out.long = g([[q + 1.02, q + 8.15]]).got; q = window.__bar(); out.loop = g([[q + 1.02, q + 4.02], [q + 5.02, q + 8.02]]).got.map((s) => s.drop); return out; });
ok(r.two[1] === 0.67, '...held two beats: a smaller one ' + r.two);
ok(r.beat3.got.length === 1 && !r.beat3.miss.length && r.late.got.length === 1 && !r.late.miss.length && r.after.got.length === 2, '...let go anywhere else the charge is lost: no miss, no jam');
ok(r.long.length === 2 && r.long[1].drop === 1 && r.long[1].grade === 'good' && r.loop.join() === '0,1,0,1', '...held over a bar line it keeps, and one every bar works');
r = await ev(() => { const c = window.__vrstar, res = {}; const d = window.__damage(), foes = window.__foes(), place = window.__line([150, 400]); window.__clear(300); const b = window.__bar(); window.__hold([[b + 1.02, b + 4.02]], () => { place(); if (window.__beat() > b + 2 && !res.z) { res.z = 1; d.clear(); } }); res.wall = foes.slice(0, 2).map((f) => d.get(f) || 0); window.__clear();
  c.player.dead = true; window.__step(2); c.player.dead = false; window.__begin([]); window.__clear(); const q = window.__bar(); res.plain = window.__hold([[q + 1.02, q + 4.02]]).got.length; return res; });
ok(r.wall[0] === 31.5 && r.wall[1] === 0, 'a rock stops the beam ' + r.wall); ok(r.plain === 1, 'without the relic holding does nothing');
r = await ev(() => { const c = window.__vrstar, D = Object.getOwnPropertyDescriptor(c.mix, 'triggerNow'); Object.defineProperty(c.mix, 'triggerNow', { configurable: true, get: () => 'auto' }); window.__begin(['thedrop']); window.__clear(); const b = window.__bar(), g = window.__hold([[b + 1, b + 12.5]]).got; if (D) Object.defineProperty(c.mix, 'triggerNow', D); else delete c.mix.triggerNow; return g.map((s) => s.drop); });
ok(r.length === 12 && r.join() === '0,0,0,1,0,0,0,1,0,0,0,1', 'Auto-Tune: hold, and beat 1 of each bar is a Drop ' + r);
r = await ev(() => { const c = window.__vrstar; window.__begin([]); const roll = (ship) => { c.run.data.ship = ship; const s = new Set(); for (let i = 0; i < 300; i++) for (const id of c.run.rollRelics(Math.random, 2)) s.add(id); return ['powerchord', 'thedrop'].filter((x) => s.has(x)).length; }; return [roll('talon'), roll('lance')]; });
ok(r.join() === '2,0', 'offered to a fighter, never to a destroyer (it has no cannons) ' + r);
// ---- pictures: charging, the beam, six bolts
await ev(() => { const c = window.__vrstar; c.solids.segmentHit = window.__solid; window.__begin(['thedrop', 'powerchord'], 'skirmish'); window.__clear(); });
const snap = async (name) => { await ev(() => { const c = window.__vrstar; c.renderer.render = window.__render; window.__step(1, window.__place); c.renderer.render = () => {}; }); await p.screenshot({ path: `${out}/${name}.png` }); };
const to = (beat) => ev((b) => { while (window.__beat() < b) window.__step(1, window.__place); }, beat), key = (t) => ev((x) => window.__key(x, 'KeyF'), t);
const b0 = await ev(() => { window.__place = () => { window.__safe(); window.__line([170, 420], [6, 14])(); }; return window.__bar(); });
await to(b0 + 1.01); await key('keydown'); await to(b0 + 3.2); await snap('drop-charging'); await to(b0 + 4.01); await key('keyup'); await ev(() => window.__step(2, window.__place)); await snap('drop-1'); await ev(() => window.__step(6, window.__place)); await snap('drop-2'); await ev(() => window.__step(12, window.__place)); await snap('drop-3');
for (let i = 5; i < 16; i++) { await to(b0 + i + 0.01); await key('keydown'); await ev(() => window.__step(3, window.__place)); if (i === 15) await snap('chord-1'); await key('keyup'); } await ev(() => window.__step(3, window.__place)); await snap('chord-2');
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
