// Multiview trial in an emulated Quest 3 (IWER, /tmp/iw/iwer.js, see test-quest-emu.mjs): enter VR on both renderers,
// launch a fleet battle, report draw calls per frame and whether multiview was really used.
// node scripts/test-multiview-vr.mjs [preset] [secs]
import fs from 'fs';
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const preset = process.argv[2] || '4', secs = +(process.argv[3] || 8);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const out = {};
for (const mode of ['standard', 'mv']) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 240)));
  p.on('console', (m) => { if (m.type() === 'error' || /multiview|XRManager/i.test(m.text())) errs.push(m.type() + ': ' + m.text().slice(0, 240)); });
  await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
  await p.goto(`http://127.0.0.1:5199/?lobby&once&renderer=${mode}`); await p.evaluate(() => { localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.map', 'garrison'); localStorage.setItem('vrstar.look', 'classic'); });
  await p.reload(); await p.waitForTimeout(3500);
  await p.click('#VRButton', { force: true }); await p.waitForTimeout(2500);
  await p.keyboard.press('Digit' + preset); await p.waitForTimeout(300); await p.keyboard.press('Space');
  await p.waitForTimeout(secs * 1000);
  const r = await p.evaluate(() => {
    const R = window.__vrstar.renderer, i = R.info.render;
    return { presenting: R.xr.isPresenting, multiview: R.xr.useMultiview ? R.xr.useMultiview() : false,
      hasExt: !!(R.getContext && R.getContext() && R.getContext().getExtension('OVR_multiview2')), calls: i.drawCalls !== undefined ? i.drawCalls : i.calls, tris: i.triangles, state: window.__vrstar.game && window.__vrstar.game.state };
  });
  out[mode] = { ...r, errs: [...new Set(errs)].slice(0, 6) };
  await p.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
