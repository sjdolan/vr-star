// The menus hang out in space (src/ui/menuPanel.js): nothing of the cockpit may cover any part of one, seen from a PC's view or from the headset's seat;
// a rock in the way does not hide it; and in a turret the pause menu is inside, drawn over the bars.
//   node scripts/test-menus-space.mjs [menus | ship,ship,...] [outdir for pictures]   Needs vite on :5199, PW_PATH optional. (No first argument: everything, a few minutes.)
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const only = process.argv[2], out = process.argv[3]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 960, height: 600 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript(() => {   // hand-cranked frames on a clock of our own
  let now = 1000, q = []; performance.now = () => now; window.requestAnimationFrame = (f) => q.push(f);
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } };
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.titleScreen);
await p.evaluate(async () => {
  await (await import('/src/ui/comic.js')).fontsReady;
  const c = window.__vrstar, M = await import('/src/ui/menuPanel.js'), T = await import('/node_modules/three/build/three.module.js'), V = T.Vector3;
  c.CONFIG.audio.enabled = false; const draw = c.renderer.render.bind(c.renderer); c.renderer.render = () => {}; window.__step(60);
  const menu = () => { let m = null; c.ship.traverseVisible((o) => { if (o.isMesh && o.renderOrder >= 5000 && o.geometry.type === 'PlaneGeometry' && String(o.material.onBeforeCompile).includes('uBehind')) m = o; }); return m; };
  // How many of 14 x 14 spots on the menu that is up are hidden from the eye by something solid (vr: as the headset's seat sees it)
  window.__look = (vr, pic) => {
    const cam = c.camera, s = c.CONFIG.seat, m = menu(); if (!m) return null;
    const P = cam.position.clone(), Q = cam.quaternion.clone(), fov = cam.fov, im = m.material.map.image;
    if (vr) {
      const d = m.position.clone().sub(s.q ? cam.position : new V()).length();
      M.placeOutside(m, { H: im.height, W: im.width, widthDeg: 2 * Math.atan(m.scale.x / 2 / d) * 180 / Math.PI, camera: cam, inVR: true });
      cam.position.set(s.x, s.y, s.z); cam.rotation.set(0.1, 0, 0); if (s.q) cam.quaternion.premultiply(s.q); cam.fov = 90; cam.updateProjectionMatrix();
    }
    const root = c.ship.parent; root.updateMatrixWorld(true);   // (the hangar, or the arena)
    const eye = cam.getWorldPosition(new V()), ray = new T.Raycaster(), solid = []; let hidden = 0;
    const gather = () => (c.flightDeck.docked ? root : c.ship).traverseVisible((o) => { if (o.isMesh && o !== m && o.renderOrder < 900 && o.material.depthWrite && !o.material.transparent) solid.push(o); });
    if (c.flightDeck.docked) { const r = c.renderer.render; c.renderer.render = gather; c.flightDeck.draw(); c.renderer.render = r; } else gather();   // (in the hangar the cockpit is left out of the picture, and the deck and the ships must not be in the way)
    if (m.material.depthTest) for (let i = 0; i < 196; i++) {
      ray.set(eye, m.localToWorld(new V((i % 14 + 0.5) / 14 - 0.5, (0.5 - (Math.floor(i / 14) + 0.5) / 14) * m.geometry.parameters.height, 0)).sub(eye).normalize()); ray.near = 0.06; ray.far = c.CONFIG.launch.space.behind;
      if (ray.intersectObjects(solid, false).length) hidden++;
    }
    const r = { hidden, solid: solid.length, docked: c.flightDeck.docked, inside: !m.material.depthTest, pic: null };
    if (pic) { draw(root, cam); r.pic = c.renderer.domElement.toDataURL('image/jpeg', 0.85); }
    cam.position.copy(P); cam.quaternion.copy(Q); cam.fov = fov; cam.updateProjectionMatrix(); return r;
  };
});
const check = async (name, inside = false) => { for (const vr of [false, true]) {
  const r = await p.evaluate(([vr, pic]) => window.__look(vr, pic), [vr, !!out]);
  ok(r && r.solid > (r.docked ? 0 : 3) && !r.hidden && r.inside === inside, `${name}, ${vr ? 'headset' : 'PC'}: ${!r ? 'no menu is up' : inside ? 'inside, over everything' : r.hidden ? r.hidden + ' of 196 spots hidden' : 'in full view'}`);
  if (r && r.pic) fs.writeFileSync(`${out}/${name.replace(/\W+/g, '-')}-${vr ? 'vr' : 'pc'}.jpg`, Buffer.from(r.pic.split(',')[1], 'base64'));
} };
if (!only || only === 'menus') {
  const open = {
    title: () => {}, calibrate: (c) => c.calibrate.open(), controls: (c) => { dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' })); window.__step(3); c.openSettings(); window.__step(5); c.controlsScreen.open(() => {}); }, lobby: (c) => { dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' })); window.__step(3); c.openLobby(); }, single: (c) => c.openSingle(), players: (c) => c.openPlayers(), duel: (c) => c.openDuel(), patchbay: (c) => c.openPatchbay(), settings: (c) => c.openSettings(),
    map: (c) => { c.run.newRun(); const d = c.run.data; d.pending = null; d.story = []; d.muster = false; c.runScreen.show('map'); }, hangar: (c) => c.runScreen.show('hangar'),
    'mixing deck': (c) => { c.runScreen.show('map'); window.__step(5); c.deck.open('campaign', () => {}); },
  };
  for (const [name, f] of Object.entries(open)) { await p.evaluate(`(${f})(window.__vrstar); window.__step(60);`); await check(name); }
}
const ships = only === 'menus' ? [] : only ? only.split(',') : ['talon', 'kestrel', 'bassdrop', 'corvette', 'lance', 'bastion', 'sforzando', 'chorister', 'requiem', 'lowdown']   /* (not the gunboats: only the AI flies those) */;
if (ships.length) {
  const key = (code, n) => p.evaluate(([code, n]) => { dispatchEvent(new KeyboardEvent('keydown', { code })); window.__step(3); dispatchEvent(new KeyboardEvent('keyup', { code })); window.__step(n); }, [code, n]);
  await p.evaluate(() => { window.__vrstar.openLobby(); window.__step(50); }); await key('Space', 200);
  for (const ship of ships) {
    await p.evaluate((ship) => { const c = window.__vrstar; c.player.hit = () => {}; c.seats.reset(); c.classes.restore(); c.classes.apply(ship); window.__step(30); }, ship);
    for (const seat of await p.evaluate(() => ['pilot', ...(window.__vrstar.classes.big() ? window.__vrstar.turrets.turrets.map((t) => t.id) : [])])) {
      if (seat !== 'pilot') await p.evaluate((s) => { window.__vrstar.seats.go(s); window.__step(120); }, seat);
      await key('Escape', 60); await check(`paused in ${ship} ${seat}`, seat !== 'pilot'); await key('Escape', 10);
    }
  }
}
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
