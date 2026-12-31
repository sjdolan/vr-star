// Leaving out the rocks, debris and mines that are out of view (src/render/cullInstances.js) must not change the picture: every frozen view is drawn
// with it on and with it off, on a PC and (with the headset imitation of test-quest-emu.mjs) for both eyes in VR.
//   node scripts/test-cull.mjs [maps]        (needs vite on :5199 and PW_PATH; IWER=/tmp/iw/iwer.js for the VR part)
import fs from 'node:fs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const maps = process.argv.slice(2).length ? process.argv.slice(2) : ['orbit', 'neon', 'lava'], iwer = process.env.IWER || '/tmp/iw/iwer.js';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
async function open(vr) {
  const p = await b.newPage({ viewport: { width: 480, height: 300 } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') p.errs.push(m.text().slice(0, 200)); });
  if (vr) await p.addInitScript({ content: fs.readFileSync(iwer, 'utf8') });
  await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby&once`); await p.waitForFunction(() => window.__vrstar?.game?.state === 'menu', null, { timeout: 40000 }); return p;
}
const jobs = maps.map((map) => async () => {
  const p = await open(false);
  const r = await p.evaluate((map) => {
    const c = __vrstar, R = c.renderer, gl = R.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, V = c.ship.position.constructor; R.setAnimationLoop(null);
    c.pickPreset('team'); c.setMap(map); c.launchMission(); c.ink.set(true); c.player.protect = 1e9;
    const shot = (on) => { c.cull.on = on; R.render(c.scene, c.camera); const a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return [a, R.info.render.triangles, c.cull.drawn, c.cull.of]; };
    const out = { map, different: 0, before: 0, after: 0, drawn: 0, of: 0 };
    for (let i = 0; i < 8; i++) {
      for (let k = 0; k < 4; k++) c.entities.update(1 / 30, c);
      c.ship.quaternion.setFromAxisAngle(new V(0.3, 1, 0.2).normalize(), i * 0.8); c.scene.updateMatrixWorld(true); c.ink.scan(); c.ink.update(0.6, c.camera);
      const all = shot(false), seen = shot(true); for (let k = 0; k < all[0].length; k++) if (all[0][k] !== seen[0][k]) out.different++;
      out.before += all[1]; out.after += seen[1]; out.drawn += seen[2]; out.of += seen[3];
    }
    c.cull.on = true; let left = 0; c.scene.traverse((o) => { if (o.userData.cullEach && (o.instanceMatrix === o.userData.cullEach.matrix || o.count > o.instanceMatrix.count)) left++; });
    return { ...out, left };
  }, map);
  ok(r.different === 0 && r.left === 0 && r.of > 0 && r.drawn < r.of && !p.errs.length, `${map}: same picture from 8 sides, ${Math.round(100 - 100 * r.after / r.before)}% fewer triangles ${JSON.stringify(r)} ${p.errs.slice(0, 2)}`); await p.close();
});
if (fs.existsSync(iwer)) jobs.push(async () => {
  const p = await open(true);
  await p.evaluate(() => { const c = __vrstar; c.pickPreset('team'); c.setMap('orbit'); c.ink.set(true); document.getElementById('VRButton').click(); });
  await p.waitForFunction(() => __vrstar.renderer.xr.isPresenting, null, { timeout: 20000 }); await p.evaluate(() => { __vrstar.launchMission(); __vrstar.player.protect = 1e9; });
  await p.waitForTimeout(5000);
  const r = await p.evaluate(() => new Promise((done) => {
    const c = __vrstar, R = c.renderer, gl = R.getContext(), f = R.render.bind(R), out = { frames: 0, different: 0, lit: 0, eyes: 0, before: 0, after: 0 };
    R.render = (s, cam) => {
      if (s !== c.scene || out.frames >= 4 || !R.xr.isPresenting || R.getRenderTarget() === null && !R.xr.enabled) return f(s, cam);
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, shot = (on) => { c.cull.on = on; f(s, cam); const a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return [a, R.info.render.triangles]; };
      const all = shot(false), seen = shot(true); out.frames++; out.eyes = R.xr.getCamera().cameras.length; out.before += all[1]; out.after += seen[1];
      for (let k = 0; k < all[0].length; k += 4) { if (all[0][k] !== seen[0][k] || all[0][k + 1] !== seen[0][k + 1]) out.different++; if (seen[0][k] + seen[0][k + 1] + seen[0][k + 2] > 30) out.lit++; }
      c.ship.rotateY(1.3); if (out.frames === 4) done(out);
    };
    setTimeout(() => done(out), 25000);
  }));
  ok(r.frames === 4 && r.eyes === 2 && r.lit > 1000 && r.different === 0 && !p.errs.length, `VR: same picture for both eyes ${JSON.stringify(r)} ${p.errs.slice(0, 2)}`); await p.close();
}); else console.log('     (no headset imitation at ' + iwer + ': VR not tested)');
for (let i = 0; i < jobs.length; i += 2) await Promise.all(jobs.slice(i, i + 2).map((j) => j()));
await b.close(); process.exit(bad ? 1 : 0);
