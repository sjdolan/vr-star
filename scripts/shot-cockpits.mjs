// Cockpit comparison: `node scripts/shot-cockpits.mjs outdir [looks] [ships]`. Needs vite dev on :5199 (PW_PATH optional).
// For each look (ink, classic) and ship (talon, kestrel, corvette + its two turret pods) it saves
// <look>-<ship>-<view>.png for views fwd / up / down / left (up/down/left from the VR eye point).
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const PAL = process.env.PAL || ''; // cockpit colour scheme name (see textures.js COCKPIT_PALETTES)
const looks = (process.argv[3] || 'ink,classic').split(',');
const ships = (process.argv[4] || 'talon,kestrel,corvette').split(',');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const errs = [];
const VIEWS = { fwd: null, up: [1.15, 0], down: [-1.0, 0.0], left: [-0.25, 1.5] };
async function views(p, name, seated) {
  for (const [v, pv] of Object.entries(VIEWS)) {
    if (!seated && v !== 'fwd') continue;
    await p.evaluate((pv) => { window.__look = pv; }, pv);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/${name}-${v}.png` });
  }
  await p.evaluate(() => { window.__look = null; });
}
for (const look of looks) {
  for (const ship of ships) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
    await p.addInitScript(([look, ship, PAL]) => {
      localStorage.setItem('vrstar.look', look); if (PAL) localStorage.setItem('vrstar.cockpitPalette', PAL);
      localStorage.setItem('vrstar.rhythmOn', '1');
      localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship, team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(6).fill({ on: false, ship: 'talon', team: 2 })] }));
    }, [look, ship, PAL]);
    await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(4500);
    await p.keyboard.press('Space'); await p.waitForTimeout(3000);
    // force the head-look angle (pitch, yaw) from the VR eye point; null = normal PC view
    await p.evaluate(() => {
      const c = window.__vrstar, cam = c.camera, set = cam.rotation.set.bind(cam.rotation), eye = cam.position.clone();
      cam.rotation.set = (x, y, z, o) => { if (window.__look && !c.seats.gunner) { cam.position.set(0, 0, 0.05); return set(window.__look[0], window.__look[1], 0, 'YXZ'); } if (!c.seats.gunner) cam.position.copy(eye); return set(x, y, z, o); };
    });
    await views(p, `${look}-${ship}`, true);
    if (ship === 'corvette') {
      // in a turret the view follows the barrels; for the "down" shot look at the pod floor instead (pod space)
      await p.evaluate(() => { const c = window.__vrstar, pose = c.seats.poseCamera; c.seats.poseCamera = (cam) => { pose(cam); if (window.__pod) cam.rotation.set(...window.__pod, 'YXZ'); }; });
      for (const [seat, key, down] of [['dorsal', 'Digit2', [-1.0, 0, 0]], ['ventral', 'Digit3', [1.0, 0, Math.PI]]]) {
        await p.keyboard.press(key); await p.waitForTimeout(2000);
        await p.screenshot({ path: `${out}/${look}-${seat}-fwd.png` });
        await p.evaluate((d) => { window.__pod = d; }, down); await p.waitForTimeout(400);
        await p.screenshot({ path: `${out}/${look}-${seat}-down.png` });
        await p.evaluate(() => { window.__pod = null; });
      }
    }
    console.log(look, ship, await p.evaluate(() => window.__vrstar.player.cls));
    await p.close();
  }
}
console.log(errs.slice(0, 5).join('\n') || 'no errors');
await b.close();
