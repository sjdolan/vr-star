// The title screen with Quest 3 controllers (IWER, set up as in test-quest-emu.mjs): it hangs in the hangar, raised, clear of the dashboard,
// behind the cockpit, and every button can be pointed at with the laser.
//   node scripts/test-title-vr.mjs [picture.png]   Needs vite on :5199 and /tmp/iw/iwer.js.
import fs from 'fs';
const PW = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PW.default || PW;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.titleScreen);
await p.evaluate(() => { const c = window.__vrstar; c.CONFIG.audio.enabled = false; window.__draw = c.renderer.render; window.__quick = (sc) => sc.updateMatrixWorld(); c.renderer.render = window.__quick; });   // (quick frames: nothing drawn, everything in its place)
await p.click('#VRButton', { force: true }); await p.waitForFunction(() => window.__vrstar.renderer.xr.isPresenting && window.__vrstar.controls.xr); await p.waitForTimeout(1500);

// point the right controller at a spot on the panel (canvas pixels, 1280 x 960); returns where the panel is and what the laser picked
const aim = async (x, y) => {
  const at = await p.evaluate(([x, y]) => {
    const c = window.__vrstar, m = c.titleScreen.pointerTarget.panel, V = m.position.constructor, d = window.__iwer.controllers.right;
    m.updateWorldMatrix(true, false); c.rig.updateWorldMatrix(true, false);
    d.position.set(0.2, 1.2, -0.3);
    const from = new V(0.2, 1.2, -0.3), to = c.rig.worldToLocal(m.localToWorld(new V(x / 1280 - 0.5, (0.5 - y / 960) * 0.75, 0))).sub(from).normalize();
    const q = c.camera.quaternion.clone().setFromUnitVectors(new V(0, 0, -1), to); d.quaternion.set(q.x, q.y, q.z, q.w);
    return { far: m.position.length(), up: Math.atan2(m.position.y, -m.position.z) * 180 / Math.PI };
  }, [x, y]);
  await p.waitForTimeout(250);
  return { ...at, ...await p.evaluate(() => ({ sel: window.__vrstar.titleScreen.sel, state: window.__vrstar.game.state })) };
};
const spots = [[250, 480], [250, 560], [250, 640], [250, 722], [250, 803], [250, 884], [1050, 790], [1050, 880]];
let s; const got = []; for (const [x, y] of spots) { s = await aim(x, y); got.push(s.sel); }
ok(got.join() === '0,1,2,3,4,5,6,7', 'the laser finds every button: ' + got.join());
ok(s.far > 10 && s.up > 10 && s.up < 24, `it is over the runway of the hangar, a little above the nose: ${s.far.toFixed(0)} m, ${s.up.toFixed(0)} degrees`);
// a line of sight from the seat to each button: nothing solid of the cockpit in the way
const hidden = await p.evaluate(async (spots) => {
  const { Raycaster } = await import('/node_modules/three/build/three.module.js');
  const c = window.__vrstar, m = c.titleScreen.pointerTarget.panel, V = m.position.constructor, eye = c.ship.localToWorld(new V()), out = [], solid = [];
  c.ship.updateMatrixWorld(true);
  c.ship.traverseVisible((o) => { if (o.isMesh && o !== m && o.material.depthWrite && !o.material.transparent) solid.push(o); });
  const ray = new Raycaster();
  for (const [x, y] of spots) { ray.set(eye, m.localToWorld(new V(x / 1280 - 0.5, (0.5 - y / 960) * 0.75, 0)).sub(eye).normalize()); ray.near = 0.1; ray.far = 6; if (ray.intersectObjects(solid, false).length) out.push([x, y]); }
  return { out, solid: solid.length };
}, spots).catch((e) => String(e));
ok(hidden.out && !hidden.out.length && hidden.solid > 3, 'no button is behind the cockpit ' + JSON.stringify(hidden));
if (process.argv[2]) { await aim(250, 560); await p.evaluate(() => { const c = window.__vrstar; c.renderer.render = window.__draw; }); await p.waitForTimeout(4000); await p.screenshot({ path: process.argv[2] }); await p.evaluate(() => { window.__vrstar.renderer.render = window.__quick; }); await p.waitForTimeout(500); }
await aim(250, 560); for (const v of [1, 0]) { await p.evaluate((v) => window.__iwer.controllers.right.updateButtonValue('trigger', v), v); await p.waitForTimeout(250); }
ok(await p.evaluate(() => window.__vrstar.game.state) === 'menu', 'the trigger on SKIRMISH opens the lobby');
ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
