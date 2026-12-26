// Fleet places browser test: 4 fighters + 1 corvette + 1 destroyer; swapping a ship at a trader (trade-in) and for a boss's free ship;
// old saves; who joins a mission; upgrades fitted to one ship; storing a ship at the end of a sector and taking it on the next run. Needs vite on :5199 and PW_PATH (a module exporting playwright's chromium).
// node scripts/test-swap.mjs [outdir] [places | storage]   (one half of it only; both by default)
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const out = process.argv[2] || '/tmp/swap';
const fs = await import('fs'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 4).join(' ')));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const part = process.argv[3] || 'all';
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
const key = async (...ks) => { for (const k of ks) { await until(() => window.__vrstar.runScreen.armed); await p.keyboard.press(k); await wait(900); } };   // (a new screen takes a moment to accept input)
const until = async (f, ms = 40000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(300); } return false; };
const st = () => ev(() => { const c = window.__vrstar, d = c.run.data; return { mode: c.runScreen.mode, sel: c.runScreen.sel, ships: d.fleet.map((s) => s.ship), flag: d.ship, hull: d.hullFrac, money: d.money, pending: d.pending }; });
await p.goto('http://127.0.0.1:5199/?lobby&once');
await ev(() => ['vrstar.run', 'vrstar.vault'].forEach((k) => localStorage.removeItem(k)));
await p.reload(); await wait(3500);
await p.keyboard.press('KeyU'); await wait(1200);

// --- the places ---
let r, s;
if (part !== 'storage') {
r = await ev(() => {
  const run = window.__vrstar.run, d = run.data; d.story = []; d.pending = null; d.sectorIdx = 2;
  const add = (k) => !!run.addShip(k);
  return { adds: ['kestrel', 'talon', 'bassdrop', 'kestrel', 'corvette', 'corvette', 'lance', 'bastion'].map((k) => k + ':' + add(k)), ships: d.fleet.map((s) => s.ship), sale: run.shipsForSale(), extras: run.fleetExtras().map((e) => e.ship) };
});
ok(r.adds.join() === 'kestrel:true,talon:true,bassdrop:true,kestrel:false,corvette:true,corvette:false,lance:true,bastion:false', '4 fighters + 1 corvette + 1 destroyer, no more: ' + r.adds.join(' '));
ok(r.sale.join() === 'bastion', 'all classes but the Bastion owned: only that is on offer: ' + r.sale.join());
ok(r.extras.slice(0, 2).join() === 'lance,corvette', 'destroyer and corvette get the first places in a mission: ' + r.extras.join());
await ev(() => window.__vrstar.runScreen.show('hangar')); await wait(1600); await p.screenshot({ path: out + '/hangar.png' });
await ev(() => window.__vrstar.runScreen.show('map')); await wait(1600); await p.screenshot({ path: out + '/map.png' });

// --- trader: trade in the ship you fly ---
await ev(() => { const c = window.__vrstar, d = c.run.data; d.fleet = d.fleet.filter((s) => s.ship !== 'bassdrop'); c.run.addShip('kestrel'); d.money = 5000; d.hullFrac = 0.5;
  d.pending = { type: 'shop', repairSold: false, stock: [{ id: 'ship:bassdrop', ship: 'bassdrop', sold: false }, { id: 'ship:bastion', ship: 'bastion', sold: false }] }; c.runScreen.show('shop'); });
await wait(1800); await p.screenshot({ path: out + '/shop.png' });
const before = await st();
await key('Enter');
s = await st(); ok(s.mode === 'swap' && s.ships.join() === before.ships.join() && s.sel === 4, 'fighters full: choosing the ship opens the swap screen, cursor on KEEP MY SHIPS');
await p.screenshot({ path: out + '/swap-shop.png' });
await key('Enter');
s = await st(); ok(s.mode === 'shop' && s.sel === 0 && s.money === before.money && !s.pending.stock[0].sold, 'KEEP MY SHIPS goes back to the trader, nothing sold');
const price = await ev(() => { const run = window.__vrstar.run, d = run.data; return { price: run.stockPrice(d.pending.stock[0]), trade: run.tradeIn(run.flagship()) }; });
await key('Enter', 'ArrowRight', 'Enter');
s = await st();
ok(s.mode === 'shop' && s.ships.length === 6 && s.flag === 'bassdrop' && s.hull === 1 && s.money === before.money - price.price + price.trade && s.pending.stock[0].sold, `traded in the ship you fly (list ${price.price}, trade-in ${price.trade}): you fly the new one ` + JSON.stringify([s.ships, s.flag, s.money]));
// not enough money, even with the trade-in; a ship from another slot cannot pay for it
r = await ev(() => { const run = window.__vrstar.run, d = run.data, id = (k) => d.fleet.find((x) => x.ship === k).id; d.money = 100; const a = run.buy(1, id('lance')); d.money = 9000; const wrong = run.buy(1, id('kestrel')), none = run.buy(1), good = run.buy(1, id('lance')); return { a, wrong, none, good, ships: d.fleet.map((x) => x.ship) }; });
ok(!r.a && !r.wrong && !r.none && r.good && r.ships.includes('bastion') && !r.ships.includes('lance'), 'too poor, wrong slot and no choice are refused; Lance for Bastion works: ' + JSON.stringify(r));

// --- a boss's free ship with a full slot ---
await ev(() => { const c = window.__vrstar; c.run.data.pending = { type: 'reward', offers: ['shieldcap', 'armour', 'ship:lance'], from: 'TEST BOSS' }; c.runScreen.show('reward'); });
await wait(1800); await key('ArrowRight', 'ArrowRight'); await p.screenshot({ path: out + '/reward.png' }); await key('Enter');
await p.screenshot({ path: out + '/swap-reward.png' });
await key('Enter'); s = await st(); ok(s.mode === 'reward' && s.pending && s.sel === 2, 'keeping your ships leaves the reward open');
await key('Enter', 'ArrowRight', 'Enter'); r = await st();
ok(r.mode === 'map' && !r.pending && r.ships.includes('lance') && !r.ships.includes('bastion') && r.money === s.money, 'the free ship replaces the one you chose, at no cost: ' + r.ships.join());

// --- saves ---
r = await ev(() => {
  const run = window.__vrstar.run, d = run.data; run.save();
  const old = JSON.parse(localStorage.getItem('vrstar.run'));   // an older save: two destroyers were possible
  old.fleet = ['corvette', 'lance', 'bastion', 'talon'].map((ship, i) => ({ id: 'o' + i, ship, hull: 1 })); old.flag = 'o1'; old.ship = 'lance';
  localStorage.setItem('vrstar.run', JSON.stringify(old)); run.resume();
  return { ships: run.data.fleet.map((x) => x.ship), full: run.slotFull('lance'), flag: run.data.ship };
});
ok(r.ships.length === 4 && r.full && r.flag === 'lance', 'an old save with two destroyers keeps them both: ' + JSON.stringify(r));

// --- upgrades are for your ship only: every AI ship keeps its own recharge and thrusters ---
r = await ev(() => {
  const c = window.__vrstar, all = Object.fromEntries(['fluxcoils', 'rcs', 'nozzles', 'afterburner', 'shieldcap', 'armour'].map((k) => [k, 2]));
  const foe = c.fighters.all[0], charge = (d) => { d.shield = 0; d.hull = d.maxHull; d.sinceHit = 2.5; d.update(0.5); const early = d.shield; d.sinceHit = 99; d.shield = 0; d.update(1); const v = d.shield; d.reset(); return [early, v].map((x) => +x.toFixed(3)); };
  c.items.restore(); const a = { foe: charge(foe.defenses), me: charge(c.player.defenses), foeMax: foe.defenses.maxShield, thr: { ...c.flight.state.thrusterMul } };
  c.items.apply(all); const b = { foe: charge(foe.defenses), me: charge(c.player.defenses), foeMax: foe.defenses.maxShield, thr: { ...c.flight.state.thrusterMul } };
  c.items.restore(); return { a, b, back: charge(c.player.defenses) };
});
ok(JSON.stringify(r.a.foe) === JSON.stringify(r.b.foe) && r.a.foeMax === r.b.foeMax && r.b.me[0] > 0 && r.a.me[0] === 0 && r.b.me[1] > r.a.me[1] && r.b.thr.accel > 1.5 && r.back[1] === r.a.me[1], 'Flux Coils and Thruster Tuning change your ship, not the enemy: ' + JSON.stringify(r));

// --- a boss win offers a ship even when the slots are full, and a full fleet flies ---
await ev(() => { const c = window.__vrstar; c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; ['kestrel', 'talon', 'talon', 'corvette', 'lance'].forEach((k) => c.run.addShip(k)); c.runScreen.show('map'); c.run.startMission({ id: 'b', kind: 'boss', row: 3, next: [] }); });
await wait(2500);
r = await ev(() => { const c = window.__vrstar; return { joined: c.run.mission.spec.joined.map((e) => e.ship), field: c.fighters.all.filter((f) => f.active && f.runTag).map((f) => f.cls) }; });
ok(r.joined.length === 5 && r.joined[0] === 'lance' && r.field.length === 5, 'the first boss has room for your whole squad (14 ships at most), the destroyer first: ' + JSON.stringify(r));
await ev(() => window.__vrstar.match.conclude('win'));
await until(() => !window.__vrstar.run.inMission && window.__vrstar.game.state === 'run');
r = await ev(() => { const d = window.__vrstar.run.data; return { offers: d.pending && d.pending.offers, n: d.fleet.length }; });
ok(r.offers && r.offers.some((o) => o.startsWith('ship:')), 'full fighters: the boss still offers a free ship: ' + JSON.stringify(r));

}
if (part !== 'places') {
// --- an upgrade goes to the ship you choose, also when the AI flies it ---
await ev(() => { const c = window.__vrstar; c.run.newRun(); const d = c.run.data; d.story = []; c.run.addShip('corvette'); c.run.addShip('lance'); d.pending = { type: 'reward', offers: ['shieldcap', 'lens', 'metronome'], from: 'TEST' }; c.runScreen.show('reward'); });
await wait(1800); await key('Enter');
await p.screenshot({ path: out + '/fit.png' });
s = await st(); ok(s.mode === 'fit' && s.pending, 'with three ships, picking an upgrade asks which ship');
await key('ArrowRight', 'ArrowRight', 'Enter');
const items = () => ev(() => Object.fromEntries(window.__vrstar.run.data.fleet.map((x) => [x.ship, x.items])));
let it = await items(); ok(it.corvette.shieldcap === 1 && !it.talon.shieldcap && !it.lance.shieldcap && (await st()).mode === 'map', 'the corvette got it, nobody else: ' + JSON.stringify(it));
r = await ev(() => { const run = window.__vrstar.run, id = (k) => run.data.fleet.find((x) => x.ship === k).id; run.data.pending = { type: 'reward', offers: ['lens'], from: 'T' }; const no = run.takeReward('lens', id('lance')); run.data.pending = null;
  const f = run.data.fleet.find((x) => x.ship === 'corvette'); f.items = { shieldcap: 2, armour: 1, nozzles: 2, heavycells: 1, rcs: 1, fluxcoils: 1 }; return { no, trade: run.tradeIn(f), plain: run.tradeIn({ ...f, items: {} }) }; });
ok(r.no === false && r.trade > r.plain, 'a destroyer cannot take the Focusing Lens; upgrades raise the trade-in: ' + JSON.stringify(r));
await ev(() => { const c = window.__vrstar; c.runScreen.show('map'); c.run.startMission({ id: 'u', kind: 'skirmish', row: 0, next: [] }); }); await wait(2500);
r = await ev(() => { const c = window.__vrstar, by = (t) => c.fighters.all.find((f) => f.active && t(f)), mine = by((f) => f.runTag && f.cls === 'corvette'), foe = by((f) => !f.runTag && f.team !== c.player.team);
  const C = window.__vrstar.run, base = 12 * 1.0; return { mine: { ...mine.tune, shield: mine.maxShield, d: mine.defenses.delayMul }, foe: { ...foe.tune, d: foe.defenses.delayMul }, me: c.player.defenses.maxShield, myThr: c.flight.state.thrusterMul.accel }; });
ok(r.mine.maxShield === 1.6 && r.mine.turn === 1.24 && r.mine.dmg === 1.2 && r.mine.accel === 1.3 && r.mine.d === 0.75 && Object.entries(r.foe).every(([k, v]) => v === (k === 'gimbal' ? 0 : 1)) && r.myThr === 1, 'the AI-flown corvette has its upgrades; the enemy and your own ship do not: ' + JSON.stringify(r));
await ev(() => window.__vrstar.match.conclude('win'));
await until(() => !window.__vrstar.run.inMission && window.__vrstar.game.state === 'run');
// an older save: one set of upgrades, no per-ship ones
r = await ev(() => { const run = window.__vrstar.run; window.__vrstar.runScreen.show('map'); run.data.pending = null; run.save(); const o = JSON.parse(localStorage.getItem('vrstar.run')); const had = 'items' in o; o.fleet.forEach((f) => delete f.items); o.items = { rcs: 2, armour: 1 }; localStorage.setItem('vrstar.run', JSON.stringify(o)); run.resume(); run.save(); const o2 = JSON.parse(localStorage.getItem('vrstar.run')); return { had, now: run.data.fleet.map((f) => f.items), mine: run.data.items, again: 'items' in o2 }; });
ok(!r.had && !r.again && r.mine.rcs === 2 && r.now[0].armour === 1 && !Object.keys(r.now[1]).length, 'an old save\'s upgrades go to the ship you fly: ' + JSON.stringify(r));

// the upgrades overview (HANGAR > UPGRADES) draws
await ev(() => { const c = window.__vrstar; c.runScreen.show('hangar'); c.runScreen.show('ship'); }); await wait(1500); await p.screenshot({ path: out + '/overview.png' });
ok(!errs.length, 'the upgrades overview draws without errors ' + errs.slice(0, 1).join());

// --- the end of a sector: carry on, or retire and store a ship ---
const boss = async () => { await ev(() => { const c = window.__vrstar; c.run.data.pending = null; c.run.data.story = []; c.runScreen.show('map'); c.run.startMission({ id: 'b', kind: 'boss', row: 3, next: [] }); }); await wait(2500); await ev(() => window.__vrstar.match.conclude('win')); await until(() => !window.__vrstar.run.inMission && window.__vrstar.runScreen.mode === 'story'); };
const past = async (mode) => { for (let i = 0; i < 14 && (await st()).mode !== mode; i++) { const m = await st(); if (m.mode === 'reward' || m.mode === 'fit') await key(...(m.mode === 'reward' ? ['ArrowLeft', 'Enter'] : ['Enter'])); else await key('Enter'); } return (await st()).mode === mode; };
await ev(() => { const c = window.__vrstar, d = c.run.data; d.fleet.find((x) => x.ship === 'corvette').items = { shieldcap: 2 }; });
await boss();
ok(await past('camp'), 'after the boss: last words, results, reward, then the end-of-sector choice'); await p.screenshot({ path: out + '/camp.png' });
await ev(() => { const c = window.__vrstar; c.run.save(); c.run.resume(); }); ok(await ev(() => window.__vrstar.run.data.crossroads), 'the choice survives a reload');
await key('Enter'); s = await st(); ok(s.mode === 'story' && await ev(() => !window.__vrstar.run.data.crossroads), 'CARRY ON: the next sector\'s arrival card');
await ev(() => { window.__vrstar.run.data.story = []; });
await boss(); await past('camp');
await key('ArrowRight', 'ArrowRight', 'Enter'); ok((await st()).mode === 'camp' && await ev(() => window.__vrstar.run.vault.ships.length === 0), 'storing asks a second time'); await p.screenshot({ path: out + '/camp-sure.png' });
await key('Enter');
r = await ev(() => { const c = window.__vrstar; return { mode: c.runScreen.mode, out: c.run.last.outcome, stored: c.run.vault.ships, save: c.run.hasSave() }; });
const kept = r.stored[0] || {};
ok(r.mode === 'result' && r.out === 'retired' && r.stored.length === 1 && !r.save && kept.ship, 'retired: one ship stored, the run is over: ' + JSON.stringify(r)); await p.screenshot({ path: out + '/retired.png' });

// --- the next run ---
await ev(() => { const v = window.__vrstar.run.vault; v.add('talon', { rcs: 1 }); });
await key('Enter'); s = await st(); ok(s.mode === 'muster', 'NEW RUN starts with the ships in storage'); await p.screenshot({ path: out + '/muster.png' });
await key('Enter'); await p.screenshot({ path: out + '/muster-taking.png' }); await key('ArrowLeft', 'Enter');
r = await ev(() => { const c = window.__vrstar, d = c.run.data; return { mode: c.runScreen.mode, fleet: d.fleet.map((x) => x.ship), items: d.items, flag: d.ship, left: c.run.vault.ships.filter((x) => !x.out).map((x) => x.ship), disk: JSON.parse(localStorage.getItem('vrstar.vault')).ships.length }; });
ok(r.mode === 'story' && r.flag === kept.ship && r.fleet.join() === [kept.ship, 'talon'].join() && JSON.stringify(r.items) === JSON.stringify(kept.items) && r.left.join() === 'talon' && r.disk === 2, 'the stored ship comes along with its upgrades, plus the starter; the other stays stored: ' + JSON.stringify(r));
// losing the run: a stored ship that was shot down is gone, one that survived comes home with what it has now, ships gained are lost
const lose = async (flagIt) => {
  await ev((flagIt) => { const c = window.__vrstar, run = c.run, d = run.data; d.story = []; d.pending = null; d.crossroads = false; run.addShip('bassdrop'); const v = d.fleet.find((x) => x.vault); v.items = { ...v.items, armour: 1 }; if (!flagIt) run.setFlag(d.fleet.find((x) => !x.vault).id); else run.setFlag(v.id); c.runScreen.show('map'); run.startMission({ id: 'l', kind: 'skirmish', row: 0, next: [] }); }, flagIt);
  await wait(2500); await ev(() => { const c = window.__vrstar; c.player.protect = 0; c.CONFIG.eject.lastChance = 0; c.player.hit(99999, c.ship.position); }); await until(() => !window.__vrstar.run.inMission && window.__vrstar.game.state === 'run'); await wait(1200);
  return ev(() => { const c = window.__vrstar; return { out: c.run.last.outcome, v: c.run.vault.ships }; });
};
r = await lose(false); await p.screenshot({ path: out + '/lost.png' });
ok(r.out === 'lose' && r.v.length === 2 && r.v[0].ship === kept.ship && r.v[0].items.armour === 1 && r.v.every((x) => !x.out), 'run lost, stored ship survived: it comes home: ' + JSON.stringify(r));
await ev(() => { const c = window.__vrstar, run = c.run; c.runScreen.show('map'); run.newRun(); run.muster([run.vault.ships[0].id]); });
r = await lose(true);
ok(r.out === 'lose' && r.v.length === 1 && r.v[0].ship === 'talon', 'run lost in the stored ship: it is gone: ' + JSON.stringify(r));
// retiring brings the others home as well; abandoning too
r = await ev(() => { const run = window.__vrstar.run, v = run.vault, ids = () => v.ships.map((x) => x.ship + (x.out ? '*' : '')).join(); window.__vrstar.game.state = 'menu'; run.newRun(); run.muster(v.ships.map((x) => x.id)); const a = ids(); run.abandon(); const b = ids();
  run.newRun(); run.muster(v.ships.map((x) => x.id)); run.addShip('corvette'); run.data.crossroads = true; run.retire(run.data.fleet.find((x) => x.ship === 'corvette').id); return { a, b, c: ids() }; });
ok(r.a === 'talon*' && r.b === 'talon' && r.c === 'talon,corvette', 'abandon and retire bring them home, retire adds the one you chose: ' + JSON.stringify(r));
// a full place in storage: name the ship to replace
r = await ev(() => { const v = window.__vrstar.run.vault; [...v.ships].forEach((x) => v.remove(x.id)); const a = v.add('lance', {}), no = v.add('bastion', {}), yes = v.add('bastion', {}, v.ships[0].id); return { a, no, yes, now: v.ships.map((x) => x.ship) }; });
ok(r.a && !r.no && r.yes && r.now.join() === 'bastion', 'storage has the same places as a fleet: ' + JSON.stringify(r));

}
ok(!errs.length, 'no page errors ' + errs.slice(0, 5).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK');
await b.close();
process.exit(fails ? 1 : 0);
