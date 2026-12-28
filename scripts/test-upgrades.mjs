// The Uptempo Engines and Power Amplifier upgrades: measured in flight, on your ship and on one the AI flies, then the ship overview.
// node scripts/test-upgrades.mjs [outdir for pictures]   (vite :5199 or URL=; PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, want) => Math.abs(a - want) < 0.01;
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
  const c = window.__vrstar, V = c.ship.position.constructor; c.CONFIG.audio.enabled = false; c.CONFIG.eject.lastChance = 0;
  window.__render = c.renderer.render; c.renderer.render = () => {}; window.__step(30);
  const safe = () => { const d = c.player.defenses; d.shield = d.maxShield; d.hull = d.maxHull; };
  // A mission in `ship` with these upgrades on it (and on a Sawtooth of yours that the AI flies)
  window.__fly = (ship, items) => {
    if (c.run.inMission) { c.openMenu(null); window.__step(20); }
    c.run.newRun(); const d = c.run.data; d.pending = null; d.story = []; d.muster = false;
    d.fleet[0].ship = ship; d.ship = ship; Object.assign(d.fleet[0].items, items); c.run.addShip('talon'); Object.assign(d.fleet[1].items, items);
    c.run.startMission({ id: 't', kind: 'skirmish', row: 0, next: [] });
    window.__step(60); for (let i = 0; i < 600 && !c.rhythm.started; i++) window.__step(1);
    const mate = c.fighters.all.find((f) => f.active && f.runTag && f.runTag.startsWith('ship:'));
    const res = { mate: { top: mate.topSpeed, dmg: mate.tune.dmg, shells: mate.tune.shells } };
    // full throttle through empty space
    const P = c.solids.providers, real = P.splice(0, P.length);
    window.__step(400, () => { safe(); c.controls.throttle = 1; c.controls.boost = false; }); res.speed = c.flight.state.speed;
    // what a bolt, a bomb and a turret shell of yours do to whatever they hit
    const hurt = (shoot) => {
      let got = 0; const fwd = new V(0, 0, -1).applyQuaternion(c.ship.quaternion), t = { position: c.ship.position.clone().addScaledVector(fwd, 100), velocity: new V(), radius: 90, dead: false, team: 9, cls: 'talon', hit(x) { got = got || x; } };
      const keep = c.targets.splice(0, c.targets.length, t); t.velocity.copy(c.flight.state.velocity); shoot(c.ship.position.clone(), fwd, c.flight.state.velocity.clone());
      window.__step(90, () => { safe(); t.position.addScaledVector(t.velocity, 1 / 60); }); c.targets.splice(0, c.targets.length, ...keep); return got;
    };
    res.bolt = hurt(() => { const take = c.rhythm.takeShot; let left = 1; c.rhythm.takeShot = () => (left-- > 0 ? { damage: 3, mult: 1, grade: 'good', perfect: false, bar: false } : null); window.__step(1); c.rhythm.takeShot = take; });
    res.bomb = hurt((o, f, v) => c.turretGuns.fireBomb(o, f, v, 8)) ;
    res.flak = hurt((o, f, v) => c.turretGuns.fireAI(o, f, v, 6, null));
    P.push(...real); return res;
  };
});
const plain = await ev(() => { const c = window.__vrstar; return { max: c.CONFIG.flight.maxSpeed, guns: c.player.guns && c.player.guns.damage }; });
for (const ship of ['talon', 'corvette']) {
  const a = await ev((s) => window.__fly(s, {}), ship);
  for (const l of [1, 2]) {
    const u = await ev(([s, n]) => window.__fly(s, { engines: n, poweramp: n }), [ship, l]);
    ok(near(u.speed / a.speed, 1 + 0.08 * l), `${ship} Mk ${l}: top speed ${a.speed.toFixed(1)} -> ${u.speed.toFixed(1)} m/s`);
    for (const k of ['bolt', 'bomb', 'flak']) ok(a[k] > 0 && near(u[k] / a[k], 1 + 0.15 * l), `${ship} Mk ${l}: ${k} damage ${a[k].toFixed(2)} -> ${u[k].toFixed(2)}`);
    ok(near(u.mate.top / a.mate.top, 1 + 0.08 * l) && near(u.mate.dmg, 1 + 0.15 * l) && near(u.mate.shells, 1 + 0.15 * l), `...and on your ship that the AI flies ${JSON.stringify(u.mate)}`);
  }
}
const back = await ev(() => { const c = window.__vrstar; c.openMenu(null); window.__step(20); return { max: c.CONFIG.flight.maxSpeed, guns: c.player.guns.damage }; });
ok(back.max === plain.max && back.guns === 1, 'after the mission every number is back to normal');
// the screens
const look = async (name, f, a) => { await ev(f, a); await ev(() => { const c = window.__vrstar; window.__step(40); c.renderer.render = window.__render; window.__step(2); }); await p.screenshot({ path: `${out}/${name}.png` }); await ev(() => { window.__vrstar.renderer.render = () => {}; }); };
await look('upgrades-reward', () => { const c = window.__vrstar; c.run.newRun(); c.run.data.story = []; c.run.data.pending = { type: 'reward', offers: ['engines', 'poweramp', 'heavycells'], from: 'TEST' }; c.run.data.items.engines = 1; c.runScreen.show('reward'); });
await look('upgrades-overview', () => { const c = window.__vrstar; c.run.data.pending = null; Object.assign(c.run.data.items, { engines: 1, poweramp: 2, armour: 1 }); c.runScreen.show('ship'); });
await look('upgrades-overview-all', async () => { const c = window.__vrstar, { ITEM_IDS, maxLevel } = await import('/src/run/items.js'); for (const id of ITEM_IDS) c.run.data.items[id] = maxLevel(id); for (const r of ['slingshot', 'sidestep', 'slipstream', 'laststand', 'overdrive', 'syncopation']) c.run.giveRelic(r); c.runScreen.show('ship'); });
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await b.close(); process.exit(fails ? 1 : 0);
