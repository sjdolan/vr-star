// Objective arrows in every mission, and the fleet / Teleporter rules.  node scripts/test-campaign-fixes.mjs [arrows|fleet] [outdir]   (vite :5199 or BASE=url; PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const part = process.argv[2] || 'all', out = process.argv[3] || '/tmp/fixes';
(await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 960, height: 600 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto(process.env.BASE || 'http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForTimeout(3000);
const fly = (kind, setup = '') => p.evaluate(async ({ kind, setup }) => {
  const c = window.__vrstar; if (c.run.inMission) { c.run.inMission = false; }
  c.player.hit = c.player.__hit || (c.player.__hit = c.player.hit);
  c.run.newRun(); c.run.data.pending = null; c.run.data.story = []; new Function('c', setup)(c);
  c.run.startMission({ id: 't', kind, row: 1, next: [] });
  await new Promise((r) => setTimeout(r, 1200));
}, { kind, setup });

if (part !== 'fleet') {
  const want = { aceduel: 'ACE', strike: 'DESTROYER', boss: 'BOSS', holdline: 'GUARD', bomber: 'BOMBER', asteroidrun: 'BEACON', timetrial: 'RING', mining: 'ORE', salvage: 'SALVAGE', rescue: 'PILOT', escort: 'FREIGHTER', raid: 'FREIGHTER', ambush: null };
  for (const [kind, label] of Object.entries(want)) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(kind)) continue;
    await fly(kind);
    const r = await p.evaluate(async (label) => {
      const c = window.__vrstar, A = c.objective.arrows, V3 = c.ship.position.constructor; c.player.hit = () => {};
const lockedOn = () => c.objective.aims().filter((a) => a.ship && a.ship === c.targeting.selected).map((a) => a.label + ' (locked: the yellow arrow has it)');
      const tick = () => new Promise((r) => setTimeout(r, 350));
      const seen = new Set(), res = {};
      // turn right round: from some heading the arrow must show, pointing the right way
      for (const yaw of [0, 1.6, 3.1, 4.7]) {
        c.ship.quaternion.setFromAxisAngle(new V3(0, 1, 0), yaw); await tick();
        for (const it of A.items) if (it.mesh.visible) seen.add(it.key.replace(/ [\d.]+ k?m#.*$/, ''));
      }
      const g = c.objective.state && c.objective.state.guard; for (const l of lockedOn()) seen.add(l);
      return { seen: [...seen], g: g && { p: g.position.distanceTo(c.ship.position), dead: g.dead, out: g.out, j: g.jumping, sel: c.targeting.selected === g }, over: c.match.over, st: c.game.state, dead: c.player.dead };
    }, label);
    ok(label ? r.seen.some((x) => x.startsWith(label)) : !r.seen.length, `${kind}: arrows ${r.seen.join(', ') || 'none'}${label && !r.seen.length ? ' ' + JSON.stringify(r) : ''}`);
    if (['escort', 'timetrial', 'salvage'].includes(kind)) await p.screenshot({ path: `${out}/arrow-${kind}.png` });
  }
}
if (part !== 'arrows') {
  // your corvette flies along in every mission that takes company, Teleporter or not, and is never mistaken for the mission's own ship
  for (const tele of [false, true]) for (const kind of ['escort', 'holdline', 'skirmish', 'raid']) {
    await fly(kind, `c.run.addShip('corvette'); c.run.data.loans = [1,2].map((i) => ({ id: 'l' + i, faction: 'authority', ship: 'allegro', name: 'L' + i, left: 2 })); c.run.addWingman({ name: 'ECHO', ship: 'talon', pilot: 'ace' }); if (${tele}) c.run.data.relics.teleporter = true;`);
    const r = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state, mine = c.fighters.all.find((f) => f.runTag && f.runTag.startsWith('ship:')); const w = o && (o.ward || o.guard); return { on: !!mine && mine.active && c.ships.includes(mine), cls: mine && mine.cls, wardOwn: !!(w && w === mine), ward: w && w.cls, lives: c.player.lives, route: !!(mine && mine.route) }; });
    ok(r.on && r.cls === 'corvette' && !r.wardOwn && !r.route && r.lives === (tele ? 2 : 1), `${kind}, teleporter ${tele}: ${JSON.stringify(r)}`);
  }
  const die = async () => { await p.evaluate(() => { const c = window.__vrstar; c.player.protect = 0; c.CONFIG.eject.lastChance = 0; c.player.hit(99999, c.ship.position); }); await p.waitForFunction(() => !window.__vrstar.run.inMission || !window.__vrstar.player.dead, null, { timeout: 40000 }); return p.evaluate(() => { const c = window.__vrstar; return { cls: c.shipClass, inMission: c.run.inMission, over: c.run.data.over }; }); };
  await fly('skirmish', "c.run.addShip('corvette'); c.run.data.relics.teleporter = true;");
  let r = await die(); ok(r.inMission && r.cls === 'corvette', 'dying with the Teleporter puts you in the corvette flying with you ' + JSON.stringify(r));
  await fly('skirmish', "c.run.addShip('corvette'); c.run.reserves().forEach((s) => c.run.setRest(s.id, true)); c.run.data.relics.teleporter = true;");
  r = await die(); ok(!r.inMission && r.over, 'a ship left in the hangar is out of reach: the run ends ' + JSON.stringify(r));
}
if (errs.length) { fails++; console.log('ERRORS', errs.slice(0, 5)); }
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
