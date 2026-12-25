// Phase 5b browser test: a new run opens on the story cards, each sector's boss flies on its pulsar map with the owner's ships,
// winning a boss shows its last words and moves to the next sector, the finale ends the run; screenshots of the new maps.
// Needs vite dev on :5199 and PW_PATH (a module exporting playwright's chromium).  node scripts/test-sectors.mjs [outdir]
const PWM = await import(process.env.PW_PATH || 'playwright'); const { chromium } = PWM.default || PWM;
const out = process.argv[2] || '/tmp/sectors';
const fs = await import('fs'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const mode = () => p.evaluate(() => window.__vrstar.runScreen.mode);
// (a new screen takes a moment to accept input: longer on a busy machine)
const enter = async () => { await p.waitForFunction(() => window.__vrstar.game.state !== 'run' || window.__vrstar.runScreen.armed, null, { timeout: 20000 }).catch(() => {}); await p.keyboard.press('Enter'); };
await p.goto('http://127.0.0.1:5199/?lobby&once');
await p.evaluate(() => localStorage.removeItem('vrstar.run'));
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('KeyU'); await p.waitForTimeout(1200);
ok((await mode()) === 'story', 'a new run opens on a story card');
ok((await p.evaluate(() => window.__vrstar.runScreen.story.id)) === 'intro', 'the intro card first');
await p.waitForTimeout(3200); await p.screenshot({ path: out + '/story-intro.png' });
for (let i = 0; i < 4 && (await mode()) === 'story'; i++) { await enter(); await p.waitForTimeout(500); await enter(); await p.waitForTimeout(600); }
ok((await mode()) === 'reward', 'then the free upgrade (' + (await mode()) + ')');
for (let i = 0; i < 8 && (await mode()) === 'reward'; i++) { await p.waitForTimeout(600); await enter(); await p.waitForTimeout(400); }   // (a card takes no key for its first moments)
ok((await mode()) === 'map', 'then the map');
await p.screenshot({ path: out + '/map-syndicate.png' });
// a regular mission in the Syndicate sector: foes are Syndicate ships
await p.evaluate(() => { const c = window.__vrstar; c.run.startMission({ id: 'test', kind: 'skirmish', row: 0, next: [] }); });
await p.waitForTimeout(2500);
let info = await p.evaluate(() => { const c = window.__vrstar; return { map: c.map, foes: c.fighters.all.filter((f) => f.active && f.team !== c.player.team).map((f) => f.cls + ':' + f.faction), track: c.rhythm.track && c.rhythm.track.name }; });
console.log(JSON.stringify(info));
ok(info.foes.length && info.foes.every((x) => x.endsWith(':syndicate')), 'skirmish foes are Syndicate');
await p.evaluate(() => window.__vrstar.openMenu(null)); await p.waitForTimeout(1200);   // quit = retreat
ok((await mode()) === 'result', 'quitting a mission = retreat result');
const kill = () => p.evaluate(() => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.dead && f.team !== c.player.team && f.role === 'boss') f.hit(99999, f.position, { source: c.player }); });
for (const si of (process.env.SECTORS || '0,1,2,3').split(',').map(Number)) {   // (SECTORS=0,1 flies only those bosses)
  await p.evaluate((si) => { const c = window.__vrstar; c.run.data.sectorIdx = si; c.run.data.current = null; c.player.defenses.hull = c.player.defenses.maxHull; c.run.data.hullFrac = 1;
    const sec = c.CONFIG.run.sectors[si]; c.run.data.sector = { rows: [[{ id: 'x', kind: 'boss', row: sec.rows, next: [] }]], boss: null }; c.runScreen.show('map'); }, si);
  await p.waitForTimeout(4000);
  await enter(); await p.waitForTimeout(900); await enter(); await p.waitForTimeout(900);   // (the mission's cover first)
  ok((await mode()) === 'story', `sector ${si}: the boss taunts first`);
  await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/taunt-${si}.png` });
  for (let i = 0; i < 3 && (await p.evaluate(() => window.__vrstar.game.state)) === 'run'; i++) { await enter(); await p.waitForTimeout(500); }
  await p.waitForTimeout(3000);
  info = await p.evaluate(() => { const c = window.__vrstar; return { state: c.game.state, map: c.map, bosses: c.fighters.all.filter((f) => f.active && f.role === 'boss').map((f) => `${f.name}/${f.cls}/${f.faction}/${Math.round(f.defenses.maxHull)}`), foes: c.fighters.all.filter((f) => (f.active || f.held) && f.team !== c.player.team).length, allies: c.fighters.all.filter((f) => f.active && f.team === c.player.team).length, track: c.rhythm.track && c.rhythm.track.name }; });
  console.log(`sector ${si}`, JSON.stringify(info));
  ok(info.state === 'playing' && info.bosses.length >= 1, `sector ${si}: boss mission flying`);
  // look at the pulsar / black hole
  for (const [name, pitch, yaw] of [['fwd', 0, 0], ['star', -0.25, null]]) {
    await p.evaluate(([pitch, yaw]) => { const c = window.__vrstar; c.ship.position.set(0, 0, 0); const d = c.CONFIG.world.sunDir; const y = yaw === null ? Math.atan2(-d[0], -d[2]) : yaw; c.ship.rotation.set(pitch, y, 0, 'YXZ'); }, [pitch, yaw]);
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${out}/boss-${si}-${name}.png` });
  }
  await p.waitForTimeout(30000);   // the first wave launches
  info = await p.evaluate(() => { const c = window.__vrstar; return { foes: c.fighters.all.filter((f) => f.active && f.team !== c.player.team).length, held: c.fighters.all.filter((f) => f.held).length, dead: c.player.dead }; });
  console.log('  after 30 s', JSON.stringify(info));
  await p.evaluate(() => { window.__vrstar.player.defenses.hull = window.__vrstar.player.defenses.maxHull; });
  for (let i = 0; i < 6; i++) { await kill(); await p.waitForTimeout(500); }
  await p.waitForFunction(() => !!window.__vrstar.runScreen.story, null, { timeout: 40000 }).catch(() => {});   // (the victory fade first; slow on a busy machine)
  await p.waitForTimeout(500);
  const m = await mode(), sid = await p.evaluate(() => window.__vrstar.runScreen.story && window.__vrstar.runScreen.story.id);
  ok(m === 'story' && /^beaten_/.test(sid || ''), `sector ${si}: boss down -> last words (${m} ${sid})`);
  await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/beaten-${si}.png` });
  for (let i = 0; i < 6 && (await mode()) === 'story'; i++) { await enter(); await p.waitForTimeout(500); }
  if (si === 3) { ok((await mode()) === 'camp', 'after the finale you may store a ship'); await p.waitForTimeout(1500); await enter(); await p.waitForTimeout(1000); }
  const r = await p.evaluate(() => { const c = window.__vrstar; return { mode: c.runScreen.mode, last: c.run.last.outcome, victory: c.run.last.victory, idx: c.run.data.sectorIdx, story: c.run.data.story }; });
  console.log('  result', JSON.stringify(r));
  ok(r.mode === 'result' && r.last === 'win', `sector ${si}: results`);
  if (si < 3) ok(r.idx === si + 1 && (await p.evaluate(() => window.__vrstar.run.data.crossroads)), `sector ${si}: on to the next sector, carry on or retire`);
  else ok(r.victory, 'finale wins the run');
  await p.screenshot({ path: `${out}/result-${si}.png` });
  if (si < 3) { for (let i = 0; i < 6 && (await mode()) !== 'story'; i++) { if ((await mode()) === 'reward') { await p.evaluate(() => { window.__vrstar.run.takeReward(null); window.__vrstar.runScreen.show('map'); window.__vrstar.run.carryOn(); window.__vrstar.openRun(); }); } else await enter(); await p.waitForTimeout(1500); }
    ok((await mode()) === 'story', `sector ${si}: arrival card`); await p.waitForTimeout(2500); await p.screenshot({ path: `${out}/arrive-${si + 1}.png` });
    for (let i = 0; i < 6 && (await mode()) === 'story'; i++) { await enter(); await p.waitForTimeout(500); }
    if ((await mode()) === 'reward') { await enter(); await p.waitForTimeout(600); } }
}
// Garrison Orbit (no station) and the Core map, numbers
for (const id of ['garrison', 'core', 'pulsar_syndicate']) {
  const r = await p.evaluate((id) => { const c = window.__vrstar; c.setMap(id); const R = c.renderer; R.info.autoReset = false; R.info.reset(); R.render(c.scene, c.camera); const tri = R.info.render.triangles; R.info.autoReset = true; return { id, station: !!c.station, hulks: c.hulks.hulks.length, rocks: c.asteroids.list.length, tri }; }, id);
  console.log(JSON.stringify(r));
}
console.log(errs.slice(0, 10).join('\n') || 'no errors');
console.log(fails ? `${fails} FAILED` : 'ALL OK');
await b.close();
process.exit(fails ? 1 : 0);
