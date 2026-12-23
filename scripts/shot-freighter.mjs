// Screenshots of the cargo freighter in its two paints (escort = SUSTAIN, raid = BOOTLEG): node scripts/shot-freighter.mjs   (vite :5199, PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForTimeout(3500);
for (const [kind, pick] of [['escort', 'ward'], ['raid', 'frs']]) {
  await p.evaluate((kind) => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind, row: 2 }); }, kind);
  await p.waitForTimeout(2500);
  for (const [name, off] of [['side', [150, 30, -20]], ['front', [-60, 40, -170]], ['rear', [70, 25, 160]]]) {
    await p.evaluate(({ pick, off }) => { const c = window.__vrstar, o = c.objective.state; const f = pick === 'ward' ? o.ward : o.frs[1]; c.player.hit = () => {};
      for (const x of c.fighters.all) if (x !== f && x.active) x.position.set(1e5, 0, 0);
      const T = window.__vrstar.THREE || f.position.constructor; const v = new T(off[0], off[1], off[2]).applyQuaternion(f.quaternion).add(f.position);
      c.ship.position.copy(v); c.ship.lookAt(f.position); c.ship.rotateY(Math.PI); c.flight.state.vel.set(0, 0, 0); c.flight.state.speed = 0; }, { pick, off });
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${out}/freighter-${kind}-${name}.png` });
  }
  await p.evaluate(() => window.__vrstar.match.conclude('win', '')); await p.waitForTimeout(9000);
}
await b.close();
