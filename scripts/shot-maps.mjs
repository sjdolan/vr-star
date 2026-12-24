// Screenshots + numbers for each map (lobby, then a launched Rhythm-mode match), and the in-place map swap.
// Needs vite dev on :5199 and PW_PATH=<global>/playwright/index.mjs.  node scripts/shot-maps.mjs <outdir> [maps...]
const { chromium } = await import(process.env.PW_PATH);
const out = process.argv[2] || '/tmp/maps';
const maps = process.argv.slice(3).length ? process.argv.slice(3) : ['orbit', 'ice', 'neutron'];
const fs = await import('fs'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:5199/?lobby&once');
await p.evaluate(() => { localStorage.setItem('vrstar.rhythmOn', '1'); localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'talon', team: 1 }, { on: true, ship: 'talon', team: 1 }, { on: true, ship: 'talon', team: 2 }, { on: true, ship: 'talon', team: 2 }, ...Array.from({ length: 4 }, () => ({ on: false, ship: 'talon', team: 2 }))] })); });
for (const id of maps) {
  await p.evaluate((id) => localStorage.setItem('vrstar.map', id), id);
  await p.reload();
  await p.waitForTimeout(3500);
  await p.screenshot({ path: `${out}/${id}-lobby.png` });
  await p.keyboard.press('Space');
  await p.waitForTimeout(2500);
  const info = await p.evaluate(() => {
    const c = window.__vrstar; const r = c.renderer;
    r.info.autoReset = false; r.info.reset(); r.render(c.scene, c.camera);
    const tri = r.info.render.triangles, calls = r.info.render.calls; r.info.autoReset = true;
    return { map: c.map, state: c.game.state, rhythm: c.game.rhythm, tri, calls, hulks: c.hulks.hulks.length, rocks: c.asteroids.list.length, station: !!c.station,
      alt: c.planet ? Math.round(c.planet.altitude(c.ship.position)) : null, ships: c.ships.length };
  });
  console.log(JSON.stringify(info));
  const views = { fwd: [0, 0], down: [-1.1, 0], left: [0, 1.4], right: [0, -1.4], back: [0, 3.14], up: [0.9, 0] };
  for (const [name, [pitch, yaw]] of Object.entries(views)) {
    await p.evaluate(([pitch, yaw]) => { const c = window.__vrstar; c.ship.position.set(0, 0, 0); c.ship.rotation.set(pitch, yaw, 0, 'YXZ'); c.player.dead = false; }, [pitch, yaw]);
    await p.waitForTimeout(250);
    await p.screenshot({ path: `${out}/${id}-${name}.png` });
  }
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
}
// In-place swap timing (lobby).
await p.evaluate(() => window.__vrstar.openMenu(null));
const t = await p.evaluate(() => { const c = window.__vrstar; const res = {}; for (const id of ['ice', 'neutron', 'gas', 'lava', 'neon', 'moon', 'orbit']) { const t0 = performance.now(); c.setMap(id); res[id] = Math.round(performance.now() - t0); } return res; });
console.log('swap ms', JSON.stringify(t));
console.log(errs.slice(0, 10).join('\n') || 'no errors');
await b.close();
