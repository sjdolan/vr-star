// The campaign hangar and your standing orders, in a browser: keyboard, mouse, pad / Quest stick and pointer; orders saved and carried into a mission.
// node scripts/test-hangar.mjs [outdir]   (vite :5199 or BASE=url; PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp/hangar'; (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if ((m.type() === 'error' && !/404/.test(m.text())) || /no picture/.test(m.text())) errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
await p.goto(process.env.BASE || 'http://127.0.0.1:5199/?lobby&once'); await ev(() => localStorage.removeItem('vrstar.run')); await p.reload(); await wait(3000);
const st = () => ev(() => { const h = window.__vrstar.runScreen.hangar, r = window.__vrstar.run; return { mode: window.__vrstar.runScreen.mode, picked: h.picked, row: h.focus.row, i: h.focus.i, flag: r.data.flag, orders: Object.fromEntries([...r.data.fleet, ...r.data.loans, ...r.data.patch].map((x) => [x.id, x.order || null])), escorts: r.data.escorts }; });
const key = async (...ks) => { for (const k of ks) { await p.keyboard.press(k); await wait(350); } };
const shot = async (n) => { await wait(900); await p.screenshot({ path: `${out}/${n}.png` }); };
await ev(() => { const c = window.__vrstar, d = (c.run.newRun(), c.run.data); d.story = []; d.pending = null; d.money = 640; d.hullFrac = 0.82; d.items = { shieldcap: 1, nozzles: 2 };
  d.fleet = [{ id: 'f1', ship: 'talon', hull: 0.82 }, { id: 'f2', ship: 'corvette', hull: 0.55 }, { id: 'f3', ship: 'bassdrop', hull: 1 }]; d.flag = 'f1';
  d.loans = [{ id: 'l1', faction: 'authority', ship: 'allegro', name: 'AUTHORITY ALLEGRO 1', left: 2 }]; d.patch = [{ id: 'w1', name: 'FUZZ', ship: 'kestrel', pilot: 'ace' }]; c.run.save(); c.runScreen.show('hangar'); });
await shot('flagship');
let s = await st(); ok(s.mode === 'hangar' && s.picked === 'f1' && s.row === 'list', 'opens on the ship you fly');

// --- keyboard ---
await key('ArrowDown'); s = await st(); ok(s.picked === 'f2', 'down: the next ship');
await shot('corvette');
await key('ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter'); s = await st(); ok(s.row === 'orders' && s.i === 2 && s.orders.f2 === 'defend', 'right into the orders, Enter gives DEFEND ' + JSON.stringify(s));
await shot('corvette-defend');
await key('ArrowLeft', 'ArrowLeft', 'ArrowLeft'); s = await st(); ok(s.row === 'list', 'left comes back to the list');
await key('ArrowUp', 'ArrowUp'); s = await st(); ok(s.picked === 'w1', 'up wraps round to the last one'); await shot('wingman');
await key('ArrowRight', 'ArrowDown'); s = await st(); ok(s.row === 'bottom', 'down to the bottom row');

// --- mouse / Quest pointer: every order and button by its place on the panel ---
const click = (row, i) => ev(({ row, i }) => { const c = window.__vrstar, h = c.runScreen.hangar, r = row === 'list' ? null : h.rows()[row][i].rect; h.click({ x: r.x + r.w / 2, y: r.y + r.h / 2 }); }, { row, i });
await click('orders', 3); s = await st(); ok(s.orders.w1 === 'stay', 'clicking STAY WITH ME gives the order');
await click('orders', 0); s = await st(); ok(s.orders.w1 === null, 'NO ORDERS takes it back');
await click('orders', 1); s = await st(); ok(s.orders.w1 === 'attack', 'ATTACK OBJECTIVE');
{ // a real mouse click on the third row of the list
  const at = await ev(() => { const c = window.__vrstar; let panel = null; c.ship.traverse((o) => { if (o.isMesh && o.visible && o.renderOrder === 5000 && o.parent === c.ship && o.material.map && o.material.map.image && o.material.map.image.width === 1280) panel = o; });
    c.camera.updateMatrixWorld(); const v = new c.ship.position.constructor(200 / 1280 - 0.5, (0.5 - 330 / 960) * 960 / 1280, 0); panel.localToWorld(v); v.project(c.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; });
  await p.mouse.click(at.x, at.y); await wait(400); s = await st(); ok(s.picked === 'f3', 'a mouse click on the list picks that ship ' + JSON.stringify(s));
}
await ev(() => { const h = window.__vrstar.runScreen.hangar; h.hover({ x: 200, y: 180 }); }); s = await st(); ok(s.picked === 'f3', 'pointing at another ship does not change the one shown');

// --- pad and Quest sticks arrive as menuNav / menuNavY / menuA ---
const stick = async (o) => { await ev((o) => { const c = window.__vrstar.controls; for (const [k, v] of Object.entries(o)) Object.defineProperty(c, k, { get: () => v, set() {}, configurable: true }); }, o); await wait(350);
  await ev((o) => { const c = window.__vrstar.controls; for (const k of Object.keys(o)) Object.defineProperty(c, k, { value: 0, writable: true, configurable: true }); }, o); await wait(350); };
await stick({ menuNavY: -1 }); s = await st(); ok(s.picked === 'l1', 'stick down: next ship ' + s.picked); await shot('loaner');
await stick({ menuNav: 1 }); await stick({ menuNav: 1 }); await stick({ menuA: true }); s = await st(); ok(s.orders.l1 === 'attack', 'stick right and A: ATTACK ' + JSON.stringify(s));

// --- fly another ship; its old order is kept for when the AI has it back ---
await ev(() => { const h = window.__vrstar.runScreen.hangar; h.click({ x: 200, y: 260 }); }); await click('bottom', 0); s = await st(); ok(s.flag === 'f2' && s.picked === 'f2', 'FLY THIS SHIP: you now fly the corvette'); await shot('fly-corvette');
await ev(() => { const h = window.__vrstar.runScreen.hangar; h.click({ x: 200, y: 260 }); }); await click('bottom', 0); s = await st(); ok(s.flag === 'f1' && s.orders.f2 === 'defend', 'and back: the corvette kept its order ' + JSON.stringify(s));
await key('Escape'); s = await st(); ok(s.mode === 'map', 'Esc: back to the map');

// --- a reload keeps the orders, and a mission carries them ---
await p.reload(); await wait(3000); await ev(() => { window.__vrstar.run.resume(); }); s = await st(); ok(s.orders.f2 === 'defend' && s.orders.w1 === 'attack', 'orders are saved with the run');
await ev(() => window.__vrstar.run.startMission({ id: 't', kind: 'strike', row: 2, next: [] })); await wait(2500);
const m = await ev(() => { const c = window.__vrstar; return c.fighters.all.filter((f) => f.runTag).map((f) => ({ tag: f.runTag, order: f.order, guardsYou: f.guard === c.player, focus: f.focus && f.focus.cls })); });
ok(m.length === 4 && m.find((x) => x.tag === 'ship:f2').guardsYou && !m.find((x) => x.tag === 'ship:f3').order && m.find((x) => x.tag === 'loan:l1').focus === 'lance', 'destroyer strike: ' + JSON.stringify(m));
// a full hangar still fits
await ev(() => { const c = window.__vrstar, d = c.run.data; c.run.inMission = false; d.fleet = ['talon', 'corvette', 'lance', 'bastion'].map((k, i) => ({ id: 'f' + (i + 1), ship: k, hull: 1 - i * 0.25, order: [null, 'attack', 'defend', 'stay'][i] })); d.flag = 'f1';
  d.loans = ['allegro', 'allegro', 'shuffle', 'shuffle'].map((k, i) => ({ id: 'l' + i, faction: i < 2 ? 'authority' : 'syndicate', ship: k, name: `${i < 2 ? 'AUTHORITY' : 'SYNDICATE'} ${k.toUpperCase()} ${i % 2 + 1}`, left: 1 }));
  d.patch = ['SIDECHAIN', 'PORTAMENTO', 'LFO'].map((n, i) => ({ id: 'w' + i, name: n, ship: ['talon', 'kestrel', 'bassdrop'][i], pilot: 'ace' })); c.runScreen.show('hangar'); });
await wait(1500); await ev(() => window.__vrstar.runScreen.hangar.click({ x: 200, y: 285 })); await shot('full');
ok(!errs.length, 'no page errors ' + errs.slice(0, 4).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
