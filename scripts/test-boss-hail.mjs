// The opening of a boss fight (src/run/bossHail.js): the boss jumps in after you, hails you, the comic title card slams in, a second message, and the fight begins.
// Needs vite on :5199 and PW_PATH. node scripts/test-boss-hail.mjs [outdir] [ship,ship...]   (steps the game by hand; pictures of every stage for every boss)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp/boss-hail', ships = (process.argv[3] || 'talon').split(','); (await import('fs')).mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
await p.goto('http://127.0.0.1:5199/?lobby&once&hail'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(2000);
await p.evaluate(() => {
  const c = window.__vrstar, T = window.__t = { now: performance.now() / 1000, slams: [], jumps: 0, shots: 0, opened: null };
  performance.now = () => T.now * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false;
  c.entities.on('bossSlam', (e) => { const k = c.rhythm.clock(); T.slams.push({ step: e.step, off: k.started ? Math.abs((k.m - k.t0) / k.spb - Math.round((k.m - k.t0) / k.spb)) * k.spb : 0, t: T.now }); });
  c.entities.on('bossJump', () => T.jumps++); c.entities.on('enemyFire', () => T.shots++); c.entities.on('fire', () => T.shots++);
  T.step = (dt = 1 / 60, fire = false) => { T.now += dt; c.elapsed += dt; c.controls.fire = fire; c.bossHail.control(c.controls, dt); c.match.update(dt); c.flight.update(dt, c.controls); c.entities.update(dt, c); };
  T.until = (test, most = 40) => { let s = 0; while (!test() && s < most) { T.step(); s += 1 / 60; } return s; };
  T.draw = () => { c.camera.rotation.set(0, 0, 0); c.ink.update(1, c.camera); c.renderer.render(c.scene, c.camera); };
  T.start = (sector, ship) => { c.run.newRun(); const d = c.run.data; d.sectorIdx = sector; d.standing = { authority: 3, syndicate: 0 }; if (ship !== 'talon') c.run.setFlag(c.run.addShip(ship).id); T.slams = []; T.jumps = 0; T.shots = 0; c.run.startMission({ id: 't', kind: 'boss', row: 6, next: [] }); };
  T.gone = (f) => { for (let o = f.model; o; o = o.parent) if (!o.visible) return true; return false; };
  T.foes = () => c.ships.filter((s) => s !== c.player && s.team !== c.player.team && !s.out);
});
const shot = async (n) => { const d = await p.evaluate(() => { window.__t.draw(); return window.__vrstar.renderer.domElement.toDataURL('image/jpeg', 0.9); }); (await import('fs')).writeFileSync(`${out}/${n}.jpg`, Buffer.from(d.split(',')[1], 'base64')); };
// (the sudden half turn of sector 2 can swing you into a wingman, which knocks your nose 30 degrees aside after they have come: hence the wide limit)
for (const ship of ships) for (let si = 0; si < 4; si++) {
  const tag = `${ship}-${si}`;
  let r = await p.evaluate(([si, ship]) => { const T = window.__t, c = window.__vrstar; T.start(si, ship); c.controls.throttle = si === 1 ? 1 : 0.3; T.until(() => false, 1.5); return { phase: c.bossHail.phase, foes: T.foes().length, seen: T.foes().filter((f) => !f.dead || !T.gone(f)).length, clock: c.objective.state.t, marks: c.objective.marks().length }; }, [si, ship]);
  ok(r.phase === 'wait' && r.foes > 0 && !r.seen && !r.clock && !r.marks, `${tag}: at first nobody is there ${JSON.stringify(r)}`);
  await p.evaluate(() => { const T = window.__t, c = window.__vrstar; if (c.run.data.sectorIdx === 2) c.ship.rotateY(2); T.until(() => c.bossHail.phase === 'jump'); T.until(() => false, 0.86); }); await shot(tag + '-0-jump');
  r = await p.evaluate(() => { const T = window.__t, c = window.__vrstar; const secs = T.until(() => c.bossHail.phase === 'first'); T.until(() => false, 0.6); const f = T.foes(); return { secs, here: f.filter((x) => !x.dead).length, of: f.length, jumps: T.jumps, d: Math.round(f[0].position.distanceTo(c.ship.position)), off: Math.round(Math.acos(-c.ship.worldToLocal(f[0].position.clone()).normalize().z) * 57.3) }; });
  ok(r.here === r.of && r.jumps === r.of && r.d > 1300 && r.d < 1900 && r.off < 65, `${tag}: they have all jumped in, ahead of you ${JSON.stringify(r)}`); await shot(tag + '-1-first');
  r = await p.evaluate(() => { const T = window.__t, c = window.__vrstar, f = T.foes()[0], h = f.hull + f.shield; f.hit(50, f.position, { source: c.player }); return f.hull + f.shield === h; }); ok(r, `${tag}: no harm done while they talk`);
  for (let i = 0; i < 3; i++) { r = await p.evaluate((i) => { const T = window.__t; const s = T.until(() => T.slams.length > i); T.until(() => false, 0.5); return { s, x: T.slams[i] }; }, i); ok(r.x && r.x.step === i && r.x.off < 0.03, `${tag}: slam ${i + 1}, on the beat (${(r.x ? r.x.off * 1000 : -1).toFixed(0)} ms off)`); await shot(`${tag}-${2 + i}-slam`); }
  await p.evaluate(() => { const T = window.__t, c = window.__vrstar; T.until(() => c.bossHail.phase === 'second'); T.until(() => false, 0.6); }); await shot(tag + '-5-second');
  r = await p.evaluate(() => { const T = window.__t, c = window.__vrstar, shots = T.shots; T.until(() => !c.bossHail.active); const near = Math.round(T.foes()[0].position.distanceTo(c.ship.position)), clock = c.objective.state.t, truce = c.truce, left = c.view.getObjectByName('bossHail'); const t1 = T.now; T.until(() => T.shots > shots, 60); return { quiet: +(T.now - t1).toFixed(1), near, shots, clock, truce, gone: !left, after: T.shots, dur: T.slams[0] && +(T.now - T.slams[0].t).toFixed(1), over: c.match.over }; });
  ok(r.near > 1200 && !r.shots && r.clock < 0.1 && !r.truce && r.gone && r.after > 0, `${tag}: then the fight begins ${JSON.stringify(r)}`);
}
// holding FIRE skips it; the trigger does not go off until it has been let go
let r = await p.evaluate(() => { const T = window.__t, c = window.__vrstar; T.start(0, 'talon'); T.until(() => c.bossHail.phase === 'first'); let s = 0; while (c.bossHail.active && s < 5) { T.step(1 / 60, true); s += 1 / 60; } const n = T.shots; T.step(1 / 60, true); const quiet = !c.controls.fire; T.step(1 / 60, false); T.now += 1 / 60; c.controls.fire = true; c.bossHail.control(c.controls, 1 / 60); return { s: +s.toFixed(2), n, quiet, back: c.controls.fire, foes: T.foes().every((f) => !f.dead) }; });
ok(r.s < 1.6 && !r.n && r.quiet && r.back && r.foes, 'hold FIRE to skip ' + JSON.stringify(r));
// leaving in the middle leaves nothing behind, and the next mission has its enemies
r = await p.evaluate(() => { const T = window.__t, c = window.__vrstar; T.start(1, 'talon'); T.until(() => c.bossHail.phase === 'card'); c.openMenu(null); const a = c.bossHail.active, t = c.truce; c.run.newRun(); c.run.startMission({ id: 't', kind: 'skirmish', row: 1, next: [] }); T.until(() => false, 0.5); return { a, t, left: !!c.view.getObjectByName('bossHail'), foes: T.foes().filter((f) => !f.dead).length }; });
ok(!r.a && !r.t && !r.left && r.foes > 0, 'quitting during the hail ' + JSON.stringify(r));
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
