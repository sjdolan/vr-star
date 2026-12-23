// The multiview trial renderer (?renderer=mv): the game starts, a fleet battle runs without page errors,
// and draw calls / a screenshot are taken for both renderers.  node scripts/test-multiview.mjs [preset] [secs]
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const preset = process.argv[2] || '4', secs = +(process.argv[3] || 8);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const out = {};
for (const mode of ['standard', 'mv']) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  await p.goto(`http://127.0.0.1:5199/?lobby&once&renderer=${mode}`); await p.evaluate(() => { localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.map', 'garrison'); });
  await p.reload(); await p.waitForTimeout(3500);
  await p.mouse.click(100, 100);
  await p.keyboard.press('Digit' + preset); await p.waitForTimeout(300); await p.keyboard.press('Space');
  await p.waitForTimeout(secs * 1000);
  const r = await p.evaluate(() => { const i = window.__vrstar.renderer.info.render; return { mv: !!window.__vrstar.multiview, calls: i.drawCalls !== undefined ? i.drawCalls : i.calls, tris: i.triangles }; });
  await p.screenshot({ path: `/tmp/mv-${mode}.png` });
  out[mode] = { ...r, errs: errs.slice(0, 6), nErr: errs.length };
  await p.close();
}
console.log(JSON.stringify(out, null, 1));
await b.close();
