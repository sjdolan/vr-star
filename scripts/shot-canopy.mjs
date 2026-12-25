// Canopy damage pictures: node scripts/shot-canopy.mjs <outDir> [ships] [views]. Needs vite on :5199. A ship can be ship:faction, a view fwd | vr | left | up.
// For each ship: one crack, badly cracked, blown out. Frames are stepped by hand, so only the ones we need are drawn.
const pw = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = pw.default || pw;
const [out = '/tmp', ships = 'talon,kestrel,bassdrop', views = 'fwd'] = process.argv.slice(2);
const LOOK = { fwd: null, vr: [-0.05, 0], left: [0.05, 1.0], up: [0.9, 0] };
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }), errs = [];
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(90000);
p.on('pageerror', (e) => errs.push(String(e.stack || e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 400)); });
await p.addInitScript(() => {
  let q = [], t = 0; performance.now = () => t;   // (the game's clock only moves with the frames we step)
  window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.__step = (n = 1, dt = 16) => { for (let i = 0; i < n; i++) { t += dt; const r = q; q = []; r.forEach((f) => f(t)); } }; window.__auto = setInterval(() => __step(1, 50), 120);
  localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'talon', team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(8).fill({ on: false, ship: 'talon', team: 2 })] }));
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && __vrstar.game); await p.waitForTimeout(3000); await p.keyboard.press('Space', { delay: 250 });
for (let i = 1; i <= 80 && await p.evaluate(() => __vrstar.game.state !== 'playing'); i++) { await p.waitForTimeout(500); if (i % 6 === 0 && await p.evaluate(() => !__vrstar.loading.busy && __vrstar.game.state !== 'playing')) await p.keyboard.press('Space', { delay: 250 }); }
await p.waitForTimeout(2500);
if (await p.evaluate(() => __vrstar.game.state) !== 'playing') { console.log('FAIL: the fight did not start'); await b.close(); process.exit(1); }
await p.evaluate(() => {
  clearInterval(__auto); document.querySelectorAll('button').forEach((x) => { if (/VR/.test(x.textContent)) x.style.display = 'none'; });
  const c = __vrstar, cam = c.camera, set = cam.rotation.set.bind(cam.rotation), eye = cam.position.clone();
  cam.rotation.set = (x, y, z, o) => { if (window.__look) { cam.position.set(0, 0, 0); return set(...window.__look, 0, 'YXZ'); } if (!c.seats.gunner) cam.position.copy(eye); return set(x, y, z, o); };
  c.enemy.position.set(0, 0, -3000); c.CONFIG.ai && (c.CONFIG.enemy.fireRange = 0);
  // a hit that leaves this share of the hull, from this side of the ship; `luck` decides the dice
  window.__hit = (left, x, y, z, luck = 0) => {
    const P = c.player, d = P.defenses, r = Math.random; P.protect = 0; d.shield = 0; d.hull = d.maxHull * (left + 0.084); __step(1);
    const at = c.ship.localToWorld(c.camera.position.clone().set(x * 200, y * 200, z * 200)); let n = 0; Math.random = () => (n++ < 1 ? luck : r());
    d.shield = 0; const m = c.mix.damage; c.mix.damage = () => 1; P.hit(d.hull - d.maxHull * left, at, { source: { position: at } }); c.mix.damage = m; Math.random = r; P.shake = 0;
  };
});
const state = () => p.evaluate(() => { const c = __vrstar.canopy; return [c.level.toFixed(2), c.open, c.cracks].join(' '); });
for (const s of ships.split(',')) {
  const [k, f, seat] = s.split(':');
  await p.evaluate(([k, f]) => { __vrstar.player.respawn(); __vrstar.classes.apply(k, f || null); __step(6, 60); }, [k, f]); await p.waitForTimeout(300);
  if (seat) await p.evaluate((n) => { __vrstar.seats.go(n); __step(12, 100); }, seat);
  const shot = async (stage) => { for (const v of views.split(',')) { await p.evaluate((l) => { window.__look = l; __vrstar.player.shake = 0; __step(2, 30); }, LOOK[v]); await p.screenshot({ path: `${out}/${s.replaceAll(':', '-')}-${stage}-${v}.png` }); } console.log(s, stage, await state()); };
  await p.evaluate(() => { __hit(0.27, 0.6, 0.35, -1); __step(20, 20); }); await shot('1crack');
  await p.evaluate(() => { for (const [x, y] of [[-0.8, 0.3], [0.1, 0.9], [-0.3, 0.2], [0.9, 0.1]]) { __hit(0.2, x, y, -1); __step(20, 20); } __step(200, 100); }); await shot('cracked');
  await p.evaluate(() => { __hit(0.1, 0.4, 0.3, -1); __step(4, 40); }); if (k === 'talon') await shot('burst'); await p.evaluate(() => __step(30, 60)); await shot('open');
}
console.log(errs.slice(0, 5).join('\n') || 'no errors'); await b.close();
