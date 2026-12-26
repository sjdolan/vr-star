// Returning people (run/people.js): the wingman roster, wingmen lost and found, the Descant aces, carried standing, and the Patchbay's page for them.
// Needs vite on :5199 and PW_PATH (a module exporting playwright's chromium). node scripts/test-people.mjs [outdir]
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '/tmp/people'; (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 4).join(' '))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), J = JSON.stringify;
const until = async (f, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(150); } return false; };
const flying = () => until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.fighters.all.some((f) => f.active && !f.dead));
const landed = () => until(() => !window.__vrstar.run.inMission && window.__vrstar.game.state === 'run');
await p.goto('http://127.0.0.1:5199/?lobby&once'); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1000);
await ev(() => {
  window.__xp = (xp) => { localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp })); window.__vrstar.run.career.reload(); };
  window.__fresh = (sector = 0) => { const c = window.__vrstar, d0 = c.run; d0.abandon(); d0.newRun(); const d = d0.data; d.story = []; d.pending = null; if (sector) d.sectorIdx = sector; d0.save(); if (c.game.state === 'run') c.runScreen.show('map'); return d; };
  window.__fly = (kind, row = 4, id = 'x1') => { const c = window.__vrstar; c.run.data.muster = false; c.runScreen.show('map'); c.run.startMission({ id, kind, row, next: [] }); };
});
// --- the roster ---
let r = await ev(() => {
  const { run } = window.__vrstar; window.__xp(0); const d = window.__fresh(); const muster0 = d.muster;
  run.addWingman({ name: 'FUZZ', ship: 'talon', pilot: 'ace' }); run.addWingman({ name: 'ECHO', ship: 'kestrel', pilot: 'hunter' });
  d.stats.missions = 3; d.standing = { authority: 5, syndicate: -1 }; run.abandon();
  const low = window.__fresh().muster; run.abandon(); const st0 = run.people.standing(); window.__xp(300); const d2 = window.__fresh();
  return { muster0, low, names: run.people.roster.map((w) => w.name + w.runs), st0, st: d2.standing, muster: d2.muster, free: new Set(Array.from({ length: 60 }, () => run.makePilot(Math.random).name)).has('FUZZ') };
});
ok(!r.muster0 && !r.low && r.names.join() === 'FUZZ1,ECHO1' && r.muster && !r.free, 'wingmen alive at the end of a run wait for you; from 300 XP one can start with you: ' + J(r));
ok(r.st.authority === 2 && r.st.syndicate === -0.5 && r.st0.authority === 2, 'half your standing carries over, 2 at most; a run with no missions leaves it alone: ' + J(r.st));
await ev(() => window.__vrstar.openRun()); await until(() => window.__vrstar.runScreen.mode === 'muster' && window.__vrstar.runScreen.armed);
await p.keyboard.press('Enter'); await wait(300); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await wait(700);
await p.screenshot({ path: out + '/muster.png' });
await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await wait(500);
r = await ev(() => { const { run } = window.__vrstar; return { patch: run.data.patch.map((w) => w.name + w.roster), out: run.people.roster.map((w) => !!w.out), squad: run.squad().length }; });
ok(r.patch.join() === 'FUZZp1' && r.out.join() === 'true,false' && r.squad === 1, 'FUZZ comes along; a second one needs a higher rank: ' + J(r));
// --- lost, then found on a later run ---
await ev(() => { window.__vrstar.run.data.story = []; window.__vrstar.run.data.pending = null; window.__fly('skirmish'); }); await flying();
await ev(() => { const c = window.__vrstar; c.fighters.all.filter((f) => f.active && (f.runTag || '').startsWith('wing:')).forEach((f) => c.entities.emit('shipOut', { ship: f })); c.match.conclude('win'); }); await landed();
r = await ev(() => { const { run } = window.__vrstar, a = { news: run.last.fleet, roster: run.people.roster.map((w) => w.name), missing: run.people.missing.map((w) => w.name), same: run.people.stranded() }; window.__fresh(); run.data.muster = false; run.data.rs++; a.later = (run.people.stranded() || {}).name; return a; });
ok(r.roster.join() === 'ECHO' && r.missing.join() === 'FUZZ' && !r.same && r.later === 'FUZZ', 'shot down: missing, and only a later run can find them: ' + J(r));
await ev(() => window.__fly('rescue')); await flying();
await ev(() => { const { run } = window.__vrstar; run.noteRescued(window.__vrstar.objective.state.name); window.__vrstar.match.conclude('win'); }); await landed();
r = await ev(() => { const { run } = window.__vrstar; return { patch: run.data.patch.map((w) => w.name), missing: run.people.missing.length }; });
ok(r.patch.join() === 'FUZZ' && r.missing === 0, 'the rescue mission was about FUZZ, who flies with you again: ' + J(r));

// --- the Descant ---
r = await ev(() => {
  const c = window.__vrstar, { run } = c; window.__fresh(1); const n = (id, kind) => ({ id, kind, row: 4, next: [] }), names = (x) => run.people.acesFor(x).map((a) => a.id);
  let elites = 0, same = true; for (let i = 0; i < 200; i++) { const x = n('e' + i, 'elite'), a = names(x); if (a.length) elites++; if (a.join() !== names(x).join()) same = false; }
  return { duel: names(n('d', 'aceduel')), boss: names(n('b', 'boss')), none: names(n('s', 'skirmish')), elites, same };
});
ok(r.duel.length === 1 && r.boss.length === 3 && !r.none.length && r.elites > 90 && r.elites < 150 && r.same, 'one ace in a duel, three at the Choir boss, one in most elite hunts, always the same ones for a place: ' + J(r));
await ev(() => { window.__fly('aceduel', 4, 'd'); }); await flying();
r = await ev(() => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.aceId); window.__ace = f.aceId; return { id: f.aceId, name: f.name, level: f.level }; });
console.log('     flying against ' + J(r));
await ev(() => { window.__heard = []; window.__vrstar.entities.on('radio', (e) => window.__heard.push(e.text)); });
await until(() => window.__heard.length > 0, 30000); await wait(300); await p.screenshot({ path: out + '/radio.png' });
r = await ev(() => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.aceId), lv = f.level; c.player.protect = 0; c.CONFIG.eject.lastChance = 0; c.player.hit(9999, c.ship.position.clone(), { source: f }); return { heard: window.__heard.length, lv }; });
ok(r.heard >= 1, 'the ace calls you: ' + J(await ev(() => window.__heard)));
await landed(); await wait(900); await p.screenshot({ path: out + '/lost.png' });
r = await ev((lv) => { const c = window.__vrstar, { run } = c, s = run.people.known().find((a) => a.id === window.__ace); const news = run.last.fleet; let n = 0; for (let i = 0; i < 10; i++) { window.__fresh(1); if (run.people.acesFor({ id: 'd', kind: 'aceduel', row: 4 })[0].id === window.__ace) n++; } return { s, news, n, home: run.last }; }, r.lv);
ok(r.s.won === 1 && r.s.level === 1 && r.s.mood === 'grudge' && r.n === 10 && r.news.some((x) => /will remember it/.test(x)), 'they shot you down: a level better, and come looking for you on the next run: ' + J({ s: r.s, news: r.news, n: r.n }));
await ev(() => { window.__fresh(1); window.__fly('elite', 4, 'none'); }); await flying();
r = await ev(() => { const c = window.__vrstar, id = window.__ace; c.match.conclude('win'); return id; }); await landed();
await ev(() => { window.__fresh(1); window.__fly('aceduel', 4, 'd'); }); await flying();
r = await ev(() => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.aceId), v = { id: f.aceId, level: f.level }; f.hit(99999, f.position.clone(), { source: c.player }); return v; });
await landed(); await wait(300);
r = { ...r, ...(await ev(() => { const { run } = window.__vrstar, s = run.people.known().find((a) => a.id === window.__ace); return { ace: window.__ace, s, news: run.last.fleet, out: run.data.acesOut, again: run.people.acesFor({ id: 'd2', kind: 'boss', row: 4 }).map((a) => a.id) }; })) };
ok(r.id === r.ace && r.s.lost === 1 && r.s.mood === 'scarred' && r.s.habits.length === 1 && r.out.join() === r.ace && !r.again.includes(r.ace), 'beaten: they eject, sit out this run, and will come back with a new habit: ' + J(r));
// --- the Patchbay, the backup, a broken save ---
await ev(() => { const c = window.__vrstar; window.__fresh(1); c.run.data.stats.missions = 1; c.run.addWingman({ name: 'GLIDE', ship: 'bassdrop', pilot: 'ace' }); c.run.abandon(); c.openPatchbay(); }); await wait(1200);
await p.screenshot({ path: out + '/home.png' });
const btn = await ev(() => { const m = window.__vrstar.patchbay; return m.buttons().map((x) => x.id); });
const hold = async (k) => { await p.keyboard.down(k); await wait(350); await p.keyboard.up(k); await wait(250); };   // (this screen reads the keys once a frame: a quick tap can fall between two on a busy machine)
await hold('ArrowDown'); for (let i = 0; i < 5 && (await ev(() => window.__vrstar.patchbay.sel)) !== 'people'; i++) await hold('ArrowRight');
await hold('Enter'); await wait(900); await p.screenshot({ path: out + '/people.png' });
ok(btn.includes('people') && (await ev(() => window.__vrstar.patchbay.buttons().find((x) => x.id === 'people').label)) === 'RANKS AND SHIPS', 'the Patchbay has a page for them');
r = await ev(async () => {
  const S = await import('/src/run/saves.js'), { run } = window.__vrstar, text = S.makeBackup(), was = run.people.roster.length; localStorage.setItem('vrstar.people', '{"roster":[{"name":5},null],"aces":{"kyrie":{"level":99,"habits":["nonsense"]}},"standing":{"authority":"x"}}'); run.people.reload();
  const bad = { n: run.people.roster.length, k: run.people.known()[0], st: run.people.standing() }; const back = S.readBackup(text); S.applyBackup(back.data); run.reload(); return { was, bad, now: run.people.roster.length };
});
ok(r.was > 0 && r.now === r.was && r.bad.n === 0 && r.bad.k.level === 2 && !r.bad.k.habits.length && r.bad.st.authority === 0, 'the backup file holds them, and a broken save does no harm: ' + J(r));
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
