// The campaign squad: up to six of yours in a mission, chosen in the hangar; reserves that step up after losses; missions that grow with the
// squad; an older save. Needs vite on :5199 and PW_PATH (a module exporting playwright's chromium). node scripts/test-squad.mjs [outdir]
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '/tmp/squad'; (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 4).join(' '))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
const until = async (f, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(200); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1500);
await ev(() => {
  window.__setup = (fleet, loans, patch) => {
    const c = window.__vrstar; c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false;
    d.fleet = fleet.map((ship, i) => ({ id: 'f' + (i + 1), ship, hull: 1, items: {} })); d.flag = 'f1';
    d.loans = Array.from({ length: loans }, (_, i) => ({ id: 'l' + (i + 1), faction: 'authority', ship: 'allegro', name: 'AUTHORITY ALLEGRO ' + (i + 1), left: 2 }));
    d.patch = ['FUZZ', 'ECHO', 'GLIDE'].slice(0, patch).map((name, i) => ({ id: 'w' + (i + 1), name, ship: 'talon', pilot: 'ace' })); c.run.save(); c.run.resume(); c.runScreen.show('hangar');
  };
  window.__who = () => window.__vrstar.run.squad().map((e) => e.id).join();
  window.__press = (id, re) => { const h = window.__vrstar.runScreen.hangar, i = h.list().findIndex((e) => e.id === id); h.reset(); for (let k = 0; k < i; k++) h.move(0, 1); const j = h.rows().bottom.findIndex((x) => re.test(x.label)); if (j < 0) return null; const r = h.rows().bottom[j].rect, l = h.rows().bottom[j].label; h.click({ x: r.x + 5, y: r.y + 5 }); return l; };
});
// --- choosing ---
let r = await ev(() => { window.__setup(['talon', 'corvette', 'lance', 'talon', 'kestrel', 'bassdrop'], 2, 3); return window.__who(); });
ok(r.split(',').length === 5 && r.startsWith('f3,f2'), 'eleven to choose from: the first five fly, the rest wait in reserve: ' + r);
r = await ev(() => { const full = window.__press('w1', /SQUAD/), a = window.__who(); window.__press('f2', /RESERVE/); const mid = window.__who(), j = window.__press('w1', /JOIN/); return { full, a, mid, j, now: window.__who(), saved: JSON.parse(localStorage.getItem('vrstar.run')).patch[0].rest }; });
ok(r.full === 'SQUAD IS FULL' && !r.mid.includes('f2') && r.j === 'JOIN SQUAD' && r.now.includes('w1') && r.now.split(',').length === 5 && !r.saved, 'a full squad takes nobody; rest one and another can join: ' + JSON.stringify(r));
await wait(1200); await p.screenshot({ path: out + '/hangar.png' });
r = await ev(() => { const run = window.__vrstar.run; run.setFlag('f2'); const a = window.__who(), old = run.data.fleet[0].rest; run.setFlag('f1'); return { a, old, back: window.__who() }; });
ok(r.old === true && r.a === r.back, 'flying a ship from reserve: it changes places with yours');
await ev(() => window.__vrstar.runScreen.show('map')); await wait(1200); await ev(() => { const s = window.__vrstar; s.run.data.sectorIdx = 1; const n = s.run.available(); n.forEach((x) => { x.kind = 'elite'; }); s.runScreen.show('hangar'); s.runScreen.show('map'); }); await wait(1200); await p.screenshot({ path: out + '/map.png' });

// --- a big boss fight: six of yours, eight of theirs, and who is left steps up ---
await ev(() => { window.__setup(['talon', 'corvette', 'lance', 'talon', 'kestrel', 'bassdrop'], 1, 1); window.__vrstar.runScreen.show('map'); window.__vrstar.run.startMission({ id: 'b', kind: 'boss', row: 4, next: [] }); });
await until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.ships.length > 5); await wait(2500);
r = await ev(() => { const c = window.__vrstar, F = c.fighters.all, sp = c.run.mission.spec; return { pool: F.length, mine: F.filter((f) => f.active && f.runTag).length, held: F.filter((f) => f.held && f.held.group !== "bench").length, bench: F.filter((f) => f.held && f.held.group === "bench").length, foes: F.filter((f) => f.active && f.team !== c.player.team).length, tougher: sp.tougher, pay: sp.squadPay, bonus: c.CONFIG.run.missions.bossSyndicate.bonus }; });
ok(r.pool === 19 + r.bench && r.bench === 2 && r.mine === 5 && r.held === 10 && r.foes === 3 && r.tougher > 0, 'the first boss: five with you, all 7 of its ships there or still to launch (with its four spare fighters, and two to rescue you), a tougher boss, and your own reserve standing by: ' + JSON.stringify(r));
await p.screenshot({ path: out + '/boss.png' });
const paid = r.bonus + r.pay;
await ev(() => { const c = window.__vrstar; c.fighters.all.filter((f) => f.active && f.runTag === 'ship:f3').forEach((f) => c.entities.emit('shipOut', { ship: f })); c.match.conclude('win'); });
await until(() => !window.__vrstar.run.inMission);
r = await ev(() => ({ who: window.__who(), news: window.__vrstar.run.last.fleet, bonus: window.__vrstar.run.last.bonus }));
ok(!r.who.includes('f3') && r.who.split(',').length === 5 && r.news.some((x) => /steps up from reserve/.test(x)), 'the destroyer is lost and a reserve steps up: ' + JSON.stringify(r));
ok(r.bonus === paid, 'the win pays for the squad you brought: ' + r.bonus);
// --- an older save ---
r = await ev(() => { window.__setup(['talon', 'corvette', 'talon'], 0, 1); const o = JSON.parse(localStorage.getItem('vrstar.run')); o.escorts = false; localStorage.setItem('vrstar.run', JSON.stringify(o)); window.__vrstar.run.resume(); return { who: window.__who(), old: window.__vrstar.run.data.escorts }; });
ok(r.who === 'w1' && r.old === undefined, 'an older save with its ships kept home: they are in reserve');
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
