// Phase 6 browser test: buy a ship, the Teleporter and a pilot at a trader; the hangar; owned escorts + wingmen fly with you;
// dying with the Teleporter jumps you into your escort (then from the hangar); losses stick; faction contact loans; boss ship reward.
// Needs vite dev on :5199 and PW_PATH (a module exporting playwright's chromium).  node scripts/test-fleet.mjs [outdir]
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '/tmp/fleet';
const fs = await import('fs'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a);
const wait = (ms) => p.waitForTimeout(ms);
// headless frames are slow (dt is capped): poll until a condition holds
const until = async (f, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(300); } return false; };
const alive = () => until(() => !window.__vrstar.player.dead);
const ended = () => until(() => !window.__vrstar.run.inMission && window.__vrstar.game.state === 'run');
await p.goto('http://127.0.0.1:5199/');
await ev(() => localStorage.removeItem('vrstar.run'));
await p.reload(); await wait(3500);
await p.keyboard.press('KeyU'); await wait(1200);
await ev(() => { const c = window.__vrstar; c.run.data.story = []; c.run.data.pending = null; c.run.save(); c.runScreen.show('map'); });
await wait(1600);
let d = await ev(() => { const r = window.__vrstar.run.data; return { fleet: r.fleet, flag: r.flag, ship: r.ship, kinds: r.sector.rows.flat().map((n) => n.kind) }; });
ok(d.fleet.length === 1 && d.fleet[0].ship === 'talon' && d.flag === d.fleet[0].id, 'a new run starts with a fleet of one Sawtooth');
ok(d.kinds.includes('contact'), 'the sector map has a faction contact: ' + d.kinds.join(','));
await p.screenshot({ path: out + '/map.png' });

// --- the trader: a ship, the Teleporter and a pilot for hire ---
await ev(() => { const c = window.__vrstar; c.run.data.money = 3000; const n = c.run.data.sector.rows.flat().find((x) => x.kind === 'trader'); c.run.visit(n); c.runScreen.show('shop'); });
await wait(1600); await p.screenshot({ path: out + '/shop.png' });
const stock = await ev(() => window.__vrstar.run.data.pending.stock.map((e) => e.id));
ok(stock.some((s) => s.startsWith('ship:')) && stock.includes('relic:teleporter') && stock.includes('pilot'), 'trader stocks a ship, the Teleporter and a pilot: ' + stock.join(','));
const bought = await ev(() => { const c = window.__vrstar, st = c.run.data.pending.stock; const res = []; st.forEach((e, i) => { if (!e.id.startsWith('ship:') && e.id !== 'relic:teleporter' && e.id !== 'pilot') return; res.push([e.id, c.run.stockPrice(e), c.run.buy(i)]); }); return res; });
console.log('bought', JSON.stringify(bought));
d = await ev(() => { const r = window.__vrstar.run; return { fleet: r.data.fleet.map((s) => s.ship), patch: r.data.patch.map((w) => w.name + '/' + w.ship), tele: r.hasTeleporter(), money: r.data.money }; });
ok(d.fleet.length === 2 && d.patch.length === 1 && d.tele, 'bought: ' + JSON.stringify(d));
await wait(500); await p.screenshot({ path: out + '/shop-bought.png' });
await ev(() => { window.__vrstar.run.leave(); window.__vrstar.runScreen.show('hangar'); });
await wait(1600); await p.screenshot({ path: out + '/hangar.png' });
// swap and swap back (hull follows the ship)
const sw = await ev(() => { const r = window.__vrstar.run, d = r.data; d.hullFrac = 0.5; const other = d.fleet[1].id, first = d.flag; r.setFlag(other); const a = { ship: d.ship, hull: d.hullFrac }; r.setFlag(first); return { a, back: { ship: d.ship, hull: d.hullFrac } }; });
ok(sw.a.hull === 1 && sw.back.hull === 0.5 && sw.back.ship === 'talon', 'hangar swap keeps each ship\'s hull ' + JSON.stringify(sw));
await ev(() => { window.__vrstar.run.data.hullFrac = 1; });

// --- a skirmish: your escort + wingman fly with you; dying teleports you into the escort ---
await ev(() => { const c = window.__vrstar; c.runScreen.show('map'); c.run.startMission({ id: 't1', kind: 'skirmish', row: 0, next: [] }); });
await wait(2500);
let m = await ev(() => { const c = window.__vrstar; return { lives: c.player.lives, joined: c.run.mission.spec.joined.map((e) => e.name), mine: c.fighters.all.filter((f) => f.active && f.runTag).map((f) => f.runTag + '/' + f.cls + '/' + f.team), myTeam: c.player.team }; });
console.log(JSON.stringify(m));
ok(m.lives === 2, 'Teleporter + 1 other ship = 2 lives');
ok(m.mine.length === 2 && m.mine.every((x) => x.endsWith('/' + m.myTeam)), 'escort and wingman are on your side: ' + m.mine.join(' '));
const escortCls = await ev(() => window.__vrstar.run.data.fleet[1].ship);
await ev(() => { const c = window.__vrstar; c.player.protect = 0; c.player.hit(99999, c.ship.position); });
await wait(1000); await alive();
m = await ev(() => { const c = window.__vrstar; const esc = c.fighters.all.find((f) => f.runTag && f.runTag.startsWith('ship:')); return { dead: c.player.dead, cls: c.shipClass, flag: c.run.mission.flag, escActive: esc ? esc.active : null, inShips: esc ? c.ships.includes(esc) : null, lives: c.player.lives, state: c.game.state, over: c.match.over }; });
console.log(JSON.stringify(m));
ok(!m.dead && m.cls === escortCls && m.escActive === false && m.inShips === false && !m.over, `teleported into the escort ${escortCls} (it left the field)`);
await p.screenshot({ path: out + '/teleported.png' });
// the wingman is shot down
await ev(() => { const c = window.__vrstar; const w = c.fighters.all.find((f) => f.runTag && f.runTag.startsWith('wing:')); w.hit(99999, w.position, {}); });
await wait(500);
await ev(() => window.__vrstar.match.conclude('win')); await ended();
m = await ev(() => { const c = window.__vrstar, r = c.run; return { mode: c.runScreen.mode, fleet: r.data.fleet.map((s) => s.ship), ship: r.data.ship, patch: r.data.patch.length, news: r.last && r.last.fleet }; });
console.log(JSON.stringify(m));
ok(m.fleet.length === 1 && m.ship === escortCls && m.patch === 0, 'after the win: the old ship is lost, you own the escort, the wingman is gone');
await p.screenshot({ path: out + '/result.png' });

// --- faction contact: a job for the Authority = a loan ---
await ev(() => { const c = window.__vrstar; c.run.data.pending = null; c.run.data.standing = { authority: 1, syndicate: 0 }; const n = c.run.data.sector.rows.flat().find((x) => x.kind === 'contact') || { id: 'cx', kind: 'contact', row: 0, next: [] }; c.run.visit(n); c.runScreen.show('contact'); });
await wait(1600); await p.screenshot({ path: out + '/contact.png' });
const job = await ev(() => { const r = window.__vrstar.run; r.doJob('authority'); return { st: r.data.standing, loans: r.data.loans.map((l) => l.ship + '/' + l.left) }; });
ok(job.st.authority === 3 && job.st.syndicate === -1 && job.loans.length === 2 && job.loans[0].startsWith('allegro'), 'Authority job: standing 3, two ALLEGRO on loan ' + JSON.stringify(job));
await ev(() => { const c = window.__vrstar; c.runScreen.show('map'); c.run.startMission({ id: 't2', kind: 'skirmish', row: 0, next: [] }); });
await wait(2500);
m = await ev(() => { const c = window.__vrstar; return c.fighters.all.filter((f) => f.active && f.runTag).map((f) => f.runTag + '/' + f.cls + '/' + f.faction); });
ok(m.filter((x) => x.startsWith('loan:')).length === 2, 'loaners fly with you: ' + m.join(' '));
await ev(() => window.__vrstar.match.conclude('win')); await ended();
m = await ev(() => window.__vrstar.run.data.loans.map((l) => l.left));
ok(m.length === 2 && m.every((x) => x === 1), 'one loan mission used: ' + JSON.stringify(m));

// --- jump in from the hangar (escorts off), then the last ship dies = run over ---
await ev(() => { const r = window.__vrstar.run; r.data.pending = null; r.data.loans = []; r.addShip('kestrel'); r.setEscorts(false); r.save(); window.__vrstar.runScreen.show('map'); });
await wait(1200);
await ev(() => window.__vrstar.run.startMission({ id: 't3', kind: 'patrol', row: 0, next: [] }));
await wait(2500);
m = await ev(() => { const c = window.__vrstar; return { lives: c.player.lives, mine: c.fighters.all.filter((f) => f.active && f.runTag).length }; });
ok(m.lives === 2 && m.mine === 0, 'escorts off: nobody of yours on the field, still 2 lives ' + JSON.stringify(m));
await ev(() => { const c = window.__vrstar; c.player.protect = 0; c.player.hit(99999, c.ship.position); });
await wait(1000); await alive();
m = await ev(() => ({ dead: window.__vrstar.player.dead, cls: window.__vrstar.shipClass }));
ok(!m.dead && m.cls === 'kestrel', 'jumped in from the hangar into the ARP ' + JSON.stringify(m));
await ev(() => { const c = window.__vrstar; c.player.protect = 0; c.player.hit(99999, c.ship.position); });
await ended();
m = await ev(() => ({ mode: window.__vrstar.runScreen.mode, out: window.__vrstar.run.last && window.__vrstar.run.last.outcome, over: window.__vrstar.run.data.over }));
ok(m.out === 'lose' && m.over, 'last ship destroyed: run over ' + JSON.stringify(m));

// --- boss reward has a free ship ---
await ev(() => { const c = window.__vrstar; c.run.newRun(); c.run.data.story = []; c.run.data.pending = null; c.run.startMission({ id: 'b', kind: 'boss', row: 3, next: [] }); });
await wait(2500);
await ev(() => window.__vrstar.match.conclude('win')); await ended();
m = await ev(() => window.__vrstar.run.data.pending);
ok(m && m.offers.some((o) => o.startsWith('ship:')), 'boss reward offers a free ship: ' + JSON.stringify(m && m.offers));
await ev(() => { const c = window.__vrstar; c.run.data.story = []; c.runScreen.show('reward'); }); await wait(1600);
await p.screenshot({ path: out + '/boss-reward.png' });
// picking the ship card on the screen (not just calling the run) must put the ship in the hangar
await ev(() => { const c = window.__vrstar, d = c.run.data; d.story = []; d.pending = { type: 'reward', offers: ['shieldcap', 'armour', 'ship:corvette'], from: 'TEST BOSS' }; c.runScreen.show('reward'); });
await wait(2500);
const before = await ev(() => window.__vrstar.run.data.money);
for (const k of ['ArrowRight', 'ArrowRight', 'Enter']) { await p.keyboard.press(k); await wait(900); }   // (slow headless frames: one key per few frames)
const got = await ev(() => { const d = window.__vrstar.run.data; return { ships: d.fleet.map((s) => s.ship), money: d.money, pending: d.pending }; });
ok(got.ships.includes('corvette') && got.money === before && !got.pending, 'picking the free ship card adds it to the fleet: ' + JSON.stringify({ ...got, before }));
await ev(() => window.__vrstar.runScreen.show('hangar')); await wait(1600);
await p.screenshot({ path: out + '/hangar-free-ship.png' });

ok(!errs.length, 'no page errors ' + errs.slice(0, 5).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK');
await b.close();
process.exit(fails ? 1 : 0);
