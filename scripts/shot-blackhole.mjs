// Pictures of the black hole (the Core map): from the cockpit, and zoomed in with the ship hidden; counts the lit pixels inside it.
// Needs vite on :5199 (or PORT) and PW_PATH. node scripts/shot-blackhole.mjs <outdir> [pixel ratio]
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp/hole', fs = await import('fs'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: +(process.argv[3] || 1) }), errs = [];
p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || /shader/i.test(m.text())) errs.push(m.text()); });
await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby&once`); await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(2000);
await p.keyboard.press('Space'); await p.waitForFunction(() => window.__vrstar.game.state === 'playing', null, { timeout: 15000 }); await p.waitForTimeout(1000);
await p.evaluate(() => window.__vrstar.setMap('core')); await p.waitForTimeout(800);   // (after the launch, which loads the lobby's own map)
const shot = async (name, o = {}) => {
  const r = await p.evaluate((o) => {
    const c = window.__vrstar, cam = c.camera, V = cam.position.constructor;
    c.renderer.setAnimationLoop(null);
    c.ship.position.set(...(o.at || [0, 0, 0])); c.ship.rotation.set(0, 0, 0);
    const d = c.planet.center.clone().sub(c.ship.position); c.ship.rotation.y = Math.atan2(-d.x, -d.z) + (o.yaw || 0);
    for (const e of c.ships) if (e.position && e.position !== c.ship.position) e.position.set(0, 3000, 9000);
    c.entities.update(1 / 60, c); c.ship.position.set(...(o.at || [0, 0, 0]));
    c.ship.updateMatrixWorld(true); cam.rotation.set(0, 0, 0); c.ink.update(1, cam);
    let view = cam;
    if (o.fov) { view = cam.clone(false); c.scene.add(view); view.fov = o.fov; view.position.copy(c.ship.position); view.up.set(0, 1, 0); view.lookAt(c.planet.center.clone().add(new V(0, o.up || 0, 0))); view.updateProjectionMatrix(); c.ship.visible = false; }
    c.renderer.info.autoReset = false; c.renderer.info.reset();
    c.renderer.render(c.scene, view); c.ship.visible = true;
    return { url: c.renderer.domElement.toDataURL('image/png'), calls: c.renderer.info.render.calls };
  }, o);
  fs.writeFileSync(`${out}/${name}.png`, Buffer.from(r.url.split(',')[1], 'base64')); console.log(name, r.calls, 'draws');
};
await shot('cockpit');
await shot('close', { fov: 40 });
await shot('edge', { fov: 6, up: 9000 });
await shot('high', { fov: 50, at: [0, 2500, 0] });
await shot('side', { fov: 50, at: [3000, 400, 1500] });
console.log(errs.slice(0, 5).join('\n') || 'no errors'); await b.close();
