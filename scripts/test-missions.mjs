// Phase 3 mission scripts (run/objectives.js): node scripts/test-missions.mjs [kind ...]   (needs vite on :5199 and PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby&once');
await p.evaluate(() => localStorage.removeItem('vrstar.run'));
await p.reload(); await p.waitForTimeout(3500);
await p.evaluate(() => { window.__vrstar.CONFIG.run.sectors[0].easy = false; });   // (the full missions: sector 1 flies lighter ones)
const want = process.argv.slice(2);
const kinds = want.length ? want : ['ambush', 'aceduel', 'holdline', 'strike', 'asteroidrun', 'timetrial', 'mining'];
const launch = (kind, row = 2) => p.evaluate(({ kind, row }) => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind, row }); return true; }, { kind, row });
const state = () => p.evaluate(() => { const c = window.__vrstar; const o = c.objective.state; return { game: c.game.state, over: c.match.over, result: c.match.result && c.match.result.outcome, last: c.run.last && c.run.last.outcome, money: c.run.currentMoney(), active: c.match.active,
  foes: c.ships.filter((s) => s !== c.player && !s.out && s.team !== c.player.team).length, held: c.fighters.all.filter((f) => f.held).length, scripted: c.match.scripted, t: o && o.t, passed: o && o.passed, mined: o && o.mined, rocks: o && o.rockCount }; });
const killFoes = () => p.evaluate(() => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.dead && f.team !== c.player.team) f.hit(99999, f.position, { source: c.player }); });
const waitFor = async (fn, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await state(); if (fn(s)) return s; await p.waitForTimeout(300); } return await state(); };

for (const kind of kinds) {
  console.log('--- ' + kind);
  await launch(kind); await p.waitForTimeout(2500);
  let s = await state();
  ok(s.game === 'playing' && s.active, kind + ' launched');
  await p.screenshot({ path: `${out}/mission-${kind}-start.png` });
  if (kind === 'ambush') {
    ok(s.held === 2 && s.foes === 1, `ambush: 1 foe now, 2 held (foes ${s.foes}, held ${s.held})`);
    await killFoes(); s = await waitFor((x) => x.held === 0);
    ok(s.held === 0 && s.foes >= 2, `ambush springs after the first kill (foes ${s.foes}, held ${s.held})`);
    await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/mission-ambush-wave.png` });
    ok(!s.over, 'ambush not over while reinforcements live');
    for (let i = 0; i < 12; i++) { await killFoes(); await p.waitForTimeout(300); }
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'ambush won when all dead: ' + s.result);
  }
  if (kind === 'aceduel') {
    const r = await p.evaluate(() => { const c = window.__vrstar; const f = c.fighters.all.find((x) => x.active && x.team !== c.player.team); return { name: f.name, hull: f.defenses.maxHull, lvl: f.level }; });
    ok(/^[A-Z]F\d (KYRIE|GLORIA|SANCTUS|LACRIMOSA|TENEBRAE)$/.test(r.name) && r.hull > 0, 'ace named ' + JSON.stringify(r));
    await p.waitForTimeout(800); await p.screenshot({ path: `${out}/mission-aceduel.png` });
    for (let i = 0; i < 8; i++) { await killFoes(); await p.waitForTimeout(300); }
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'duel won: ' + s.result);
  }
  if (kind === 'holdline') {
    const r = await p.evaluate(() => { const c = window.__vrstar; const g = c.objective.state.guard; return { guard: !!g, cls: g && g.cls }; });
    ok(r.guard && r.cls === 'corvette', 'guard corvette found');
    ok(s.scripted, 'scripted');
    // a quiet start: nobody there for ten seconds, then the first group arrives and a wingman says so
    ok(s.foes === 0 && s.held === 8, `quiet start: ${s.foes} enemies, ${s.held} to come`);
    await p.evaluate(() => { const c = window.__vrstar; window.__said = []; if (!window.__hear) { window.__hear = true; c.entities.on('radio', (e) => window.__said.push(e.speaker + ': ' + e.text)); } });
    if (s.t < 9) { await p.evaluate(() => { window.__vrstar.objective.state.t = 9; }); }
    ok((await state()).foes === 0, 'still nobody after 9 s'); s = await waitFor((x) => x.foes > 0, 15000);
    ok(s.foes > 0 && s.t >= 10 && s.held === 6, `the first ones arrive at ${(+s.t).toFixed(1)} s (${s.foes})`);
    await waitFor(() => false, 6000); const said = await p.evaluate(() => window.__said);
    ok(said.some((x) => /(ahead|behind( us)?|left|right|above( us)?|below( us)?|around us)!$/.test(x)), 'a wingman calls them out: ' + JSON.stringify(said));
    ok((await p.evaluate(() => window.__vrstar.objective.state.timeLeft)) > 105, 'the clock waited for them');
    await p.evaluate(() => { window.__vrstar.objective.state.t = 36; }); await p.waitForTimeout(800);
    s = await state(); ok(s.held === 4, 'wave 2 released (held ' + s.held + ')');
    await p.screenshot({ path: `${out}/mission-holdline-wave2.png` });
    await p.evaluate(() => { window.__vrstar.objective.state.t = 66; }); await p.waitForTimeout(800); s = await state(); ok(s.held === 2 && !s.over, 'wave 3 released (held ' + s.held + ')');
    await p.evaluate(() => { window.__vrstar.objective.state.t = 96; }); await p.waitForTimeout(800); s = await state(); ok(s.held === 0 && !s.over, 'the final wave released (held ' + s.held + ')');
    await p.evaluate(() => { window.__vrstar.objective.state.timeLeft = 0.2; });
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'line held -> win: ' + s.result);
    // losing the corvette loses
    await p.waitForTimeout(9000); s = await state();
    await launch(kind); await p.waitForTimeout(2500);
    await p.evaluate(() => { const g = window.__vrstar.objective.state.guard; g.hit(99999, g.position, {}); g.hit(99999, g.position, {}); g.hit(99999, g.position, {}); });
    s = await waitFor((x) => x.over, 15000); ok(s.result === 'lose', 'corvette lost -> lose: ' + s.result);
  }
  if (kind === 'strike') {
    const r = await p.evaluate(() => { const c = window.__vrstar; const f = c.fighters.all.find((x) => x.active && x.cls === 'lance'); return { hull: f.defenses.maxHull, shield: f.defenses.maxShield, base: c.classes && 0 }; });
    console.log('lance', JSON.stringify(r)); ok(r.hull > 0, 'lance present, scaled');
    await p.screenshot({ path: `${out}/mission-strike.png` });
    for (let i = 0; i < 20; i++) { await killFoes(); await p.waitForTimeout(300); }
    s = await waitFor((x) => x.over, 25000); ok(s.result === 'win', 'strike won: ' + s.result);
  }
  if (kind === 'asteroidrun') {
    ok(s.rocks > 60, 'belt rocks: ' + s.rocks);
    await p.waitForTimeout(500); await p.screenshot({ path: `${out}/mission-asteroidrun.png` });
    const r = await p.evaluate(() => { const c = window.__vrstar; const o = c.objective.state; const sp = c.solids.blocked(o.goal, 100); const n = c.solids.providers.length; return { goalBlocked: sp, providers: n, d: c.ship.position.distanceTo(o.goal) }; });
    ok(!r.goalBlocked, 'goal is clear; ' + JSON.stringify(r));
    const beyond = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; const b0 = o.beacons[0].pos; const dir = b0.clone().sub(o.start).normalize(); return c.fighters.all.filter((f) => f.active && f.team !== c.player.team).map((f) => +(f.position.clone().sub(o.start).dot(dir) / b0.distanceTo(o.start)).toFixed(2)); });
    ok(beyond.length === 3, 'three hunters');
    ok(beyond.length && beyond.every((x) => x > 0.2 && x < 0.9), 'hunters sit between you and the beacon (fraction along the way): ' + beyond);
    for (let i = 0; i < 3; i++) { await p.evaluate((i) => { const c = window.__vrstar; c.ship.position.copy(c.objective.state.beacons[i].pos); }, i); await p.waitForTimeout(250); if (i < 2) { const st = await p.evaluate(() => window.__vrstar.objective.state.nextB); ok(st === i + 1, 'beacon ' + (i + 1) + ' passed, next ' + st); } }
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'all 3 beacons -> win: ' + s.result);
    await p.waitForTimeout(600);
    const frozen = await p.evaluate(async () => { const c = window.__vrstar; const f = c.fighters.all.find((x) => x.active && !x.dead); if (!f) return 'none'; const a = f.position.clone(); await new Promise((r) => setTimeout(r, 400)); return a.distanceTo(f.position) < 0.01; });
    ok(frozen === true || frozen === 'none', 'enemies stop when the mission is decided: ' + frozen);
    await p.waitForTimeout(9000);
    const n = await p.evaluate(() => window.__vrstar.solids.providers.length); ok(n === 7, 'belt solids removed after: ' + n);
  }
  if (kind === 'timetrial') {
    const r = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; return { n: o.rings.length, par: o.par, limit: o.limit, len: o.rings.map((x) => Math.round(x.radius)).join(',') }; });
    ok(r.n === 25, 'rings: ' + JSON.stringify(r));
    const dips = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; return o.rings.filter((x) => x.dip).map((x) => Math.round(c.planet.altitude(x.pos))); });
    ok(dips.length === 3 && Math.abs(dips[0] - 740) < 5 && Math.abs(dips[1] - 615) < 5 && Math.abs(dips[2] - 740) < 5, 'dip rings inside the atmosphere zone, the middle one just inside the burn: ' + dips);
    await p.waitForTimeout(500); await p.screenshot({ path: `${out}/mission-rings.png` });
    // fly through ring 0 by teleport, then fire on the beat
    await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state, R = o.rings[0]; c.ship.position.copy(R.pos).addScaledVector(R.normal, -3); o.prev.copy(c.ship.position); });
    await p.waitForTimeout(100);
    await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state, R = o.rings[0]; c.ship.position.copy(R.pos).addScaledVector(R.normal, 3); });
    await p.waitForTimeout(200);
    s = await state(); ok(s.passed === 1, 'first ring passed: ' + s.passed);
    const boost = await p.evaluate(() => { const c = window.__vrstar; const f = c.flight.state; const b = f.impulse.length(); c.entities.emit('fire', { linked: true, heavy: true, perfect: false }); return { before: b, after: f.impulse.length(), boosts: c.objective.state.boosts }; });
    ok(boost.after > boost.before + 100 && boost.boosts === 1, 'on-beat shot after a ring boosts: ' + JSON.stringify(boost));
    // the rest
    for (let i = 1; i < 25; i++) {
      await p.evaluate((i) => { const c = window.__vrstar, o = c.objective.state, R = o.rings[i]; c.ship.position.copy(R.pos).addScaledVector(R.normal, -3); o.prev.copy(c.ship.position); }, i);
      await p.evaluate(() => new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))));
      await p.evaluate((i) => { const c = window.__vrstar, o = c.objective.state, R = o.rings[i]; c.ship.position.copy(R.pos).addScaledVector(R.normal, 3); }, i);
      await p.waitForFunction((i) => { const o = window.__vrstar.objective.state; return !o || o.passed > i; }, i, { timeout: 3000 }).catch(() => {});
    }
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'all rings -> win: ' + s.result);
    ok(s.money >= 25 * 2 + 20, 'credits for rings + medal: ' + s.money);
  }
  if (kind === 'mining') {
    ok(s.mined === 0, 'mining starts');
    const n = await p.evaluate(() => window.__vrstar.objective.state.ore.length); ok(n >= 18, 'ore rocks: ' + n);
    await p.screenshot({ path: `${out}/mission-mining.png` });
    // a real bolt-style hit through ctx.targets, as the laser code does
    const r = await p.evaluate(() => { const c = window.__vrstar, o = c.objective.state; const t = o.ore[0]; const before = c.run.currentMoney(); t.hit(999, t.position, {}); return { gain: c.run.currentMoney() - before, mined: o.mined, inTargets: c.targets.includes(t) }; });
    ok(r.gain > 0 && r.mined === 1 && !r.inTargets, 'cracking ore pays: ' + JSON.stringify(r));
    // the rocks are solid: flown into, you bounce off; a cracked one leaves nothing behind; and bolts reach the ore, not the rock around it
    const ram = await p.evaluate(async () => {
      const c = window.__vrstar, o = c.objective.state, t = o.ore.find((x) => !x.dead), gone = o.ore.find((x) => x.dead), v = t.position.clone();
      const inside = c.solids.blocked(t.position, 0), ghost = c.solids.blocked(gone.position, 0);
      c.ship.quaternion.set(0, 0, 0, 1); c.ship.position.copy(t.position).add(v.set(0, 0, t.radius + 60));
      c.flight.state.velocity.set(0, 0, -90); c.flight.state.speed = 90;
      let closest = 1e9; const t0 = performance.now();
      while (performance.now() - t0 < 4000) { await new Promise((q) => requestAnimationFrame(q)); closest = Math.min(closest, c.ship.position.distanceTo(t.position) - t.solidRadius); }
      return { inside, ghost, closest: Math.round(closest * 10) / 10 };
    });
    ok(ram.inside && !ram.ghost && ram.closest > -1 && ram.closest < 30, 'ore is solid, cracked ore is gone: ' + JSON.stringify(ram));
    const shot = await p.evaluate(async () => {
      const { segmentHitShip } = await import('/src/world/shipShapes.js');
      const c = window.__vrstar, t = c.objective.state.ore.find((x) => !x.dead), a = t.position.clone(), seg = a.clone(), bad = [];
      for (let i = 0; i < 400; i++) {   // bolt steps of 5 to 40 m, from outside, toward the rock
        const d = seg.randomDirection().clone(); a.copy(t.position).addScaledVector(d, t.radius + Math.random() * 20);
        seg.copy(d).negate().multiplyScalar(5 + Math.random() * 35);
        const rock = c.solids.segmentHit(a, a.clone().add(seg), null), ore = segmentHitShip(t, a, seg);
        if (rock >= 0 && !(ore >= 0 && ore <= rock)) bad.push([rock, ore]);
      }
      return bad.length;
    });
    ok(shot === 0, 'every bolt that reaches the rock hits the ore first (missed ' + shot + ')');
    await p.evaluate(() => { const o = window.__vrstar.objective.state; for (const t of o.ore) if (!t.dead) t.hit(999, t.position, {}); });
    s = await waitFor((x) => x.over); ok(s.result === 'win', 'field cleared -> win: ' + s.result);
    const tg = await p.evaluate(() => window.__vrstar.targets.filter((t) => t.ore).length); ok(tg === 0, 'ore removed from targets');
  }
  // results screen
  s = await waitFor((x) => x.game === 'run' && x.last, 25000);
  ok(s.game === 'run' && (s.last === 'win' || s.last === 'lose'), kind + ' -> run screen (' + s.last + ')');
  if (kind === 'mining' || kind === 'timetrial') await p.screenshot({ path: `${out}/mission-${kind}-result.png` });
}
console.log(errs.length ? 'ERRORS:\n' + errs.slice(0, 6).join('\n') : 'no page errors');
ok(!errs.length, 'no page errors');
await b.close(); process.exit(fails ? 1 : 0);
