// Boss fights start facing the pulsar / black hole, with the boss arriving between you and it (CONFIG.world.faceStar: src/spawns.js, src/run/bossHail.js).
// Needs vite on :5199 (or PORT) and PW_PATH. node scripts/test-face-star.mjs [outdir] [starts per boss]   (steps the game by hand; outdir = a folder for pictures, '' = none)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '', runs = +(process.argv[3] || 3), fs = await import('fs'); if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: out ? { width: 1280, height: 720 } : { width: 320, height: 180 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby&once&hail`); await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(2000);
await p.evaluate(() => {
  const c = window.__vrstar, T = window.__t = { now: performance.now() / 1000 };
  performance.now = () => T.now * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false;
  T.step = (dt = 1 / 60) => { T.now += dt; c.elapsed += dt; c.controls.fire = false; c.bossHail.control(c.controls, dt); c.match.update(dt); c.flight.update(dt, c.controls); c.entities.update(dt, c); };
  T.until = (test, most = 40) => { let s = 0; while (!test() && s < most) { T.step(); s += 1 / 60; } return s; };
  T.start = (sector) => { c.run.newRun(); c.run.data.sectorIdx = sector; c.run.startMission({ id: 't', kind: 'boss', row: 6, next: [] }); };
  T.foe = () => c.ships.find((s) => s.role === 'boss');
  T.off = (pos) => { const v = c.ship.worldToLocal(pos.clone()); return Math.round(Math.acos(-v.normalize().z) * 57.3); };           // degrees off your nose
  T.flat = (pos) => { const a = pos.clone().sub(c.ship.position).setY(0), s = c.planet.center.clone().sub(c.ship.position).setY(0); return Math.round(a.angleTo(s) * 57.3); };   // degrees from the star, seen from above
  T.nearer = () => Math.round(c.ship.position.distanceTo(c.planet.center) - T.foe().position.distanceTo(c.planet.center));               // metres the boss is nearer to it than you
});
const shot = async (n) => { if (!out) return; const d = await p.evaluate(() => { const c = window.__vrstar; c.camera.rotation.set(0, 0, 0); c.ink.update(1, c.camera); c.renderer.render(c.scene, c.camera); return c.renderer.domElement.toDataURL('image/jpeg', 0.9); }); fs.writeFileSync(`${out}/${n}.jpg`, Buffer.from(d.split(',')[1], 'base64')); };
for (let si = 0; si < 4; si++) for (let n = 0; n < runs; n++) for (const turn of n ? [0] : [0, 1.2]) {
  const tag = `boss ${si}, start ${n}${turn ? ', turned 69 degrees away' : ''}`;
  const a = await p.evaluate((si) => { const T = window.__t, c = window.__vrstar; T.start(si); T.step(); return { map: c.CONFIG.world.faceStar, star: T.off(c.planet.center), nearer: T.nearer(), seen: c.solids.segmentHit(c.ship.position, c.planet.center.clone().sub(c.ship.position).setLength(1500).add(c.ship.position)) < 0 }; }, si);
  ok(a.map && a.seen && a.star <= 4 && a.nearer > 500, `${tag}: you face it from the start ${JSON.stringify(a)}`);
  const r = await p.evaluate((turn) => { const T = window.__t, c = window.__vrstar; T.until(() => false, 0.5); if (turn) c.ship.rotateY(turn); T.until(() => c.bossHail.phase === 'jump'); T.step(); return 1; }, turn);
  if (!turn && !n) { await p.evaluate(() => window.__t.until(() => false, 0.5)); await shot(`${si}-0-streak`); }
  const j = await p.evaluate(() => { const T = window.__t; T.until(() => false, 1.6); const f = T.foe(); return { off: T.off(f.position), fromStar: T.flat(f.position), nearer: T.nearer(), d: Math.round(f.position.distanceTo(window.__vrstar.ship.position)) }; });
  ok(j.off < 36 && j.d > 1300 && (turn || (j.fromStar <= 20 && j.nearer > 1200)), `${tag}: the boss is in front of you${turn ? '' : ' and of it'} ${JSON.stringify(j)}`);
  if (!turn && !n) await shot(`${si}-1-there`);
}
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
