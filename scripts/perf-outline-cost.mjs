// What the ink outline draws cost on the CPU: renderer.render() time with outlines shown vs hidden (ink look on both times).
// GPU draws are stubbed out so only the CPU side counts (headless GPU emulation would swamp it). node scripts/perf-outline-cost.mjs
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
for (const s of (process.argv[2] || 'garrisonfleet,ice,rings').split(',')) {
  const map = s.startsWith('ice') ? 'ice' : s.startsWith('garrison') ? 'garrison' : 'orbit';
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.look', 'ink'); }, map);
  await p.reload(); await p.waitForTimeout(3500);
  if (s === 'rings') await p.evaluate(() => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind: 'timetrial', row: 2 }); });
  else { await p.keyboard.press(s.endsWith('fleet') ? 'Digit5' : 'Digit1'); await p.waitForTimeout(300); await p.keyboard.press('Space'); }
  await p.waitForTimeout(4000);
  const r = await p.evaluate(() => {
    const c = window.__vrstar, R = c.renderer, gl = R.getContext();
    const de = gl.drawElements, da = gl.drawArrays, dei = gl.drawElementsInstanced, dai = gl.drawArraysInstanced;
    gl.drawElements = gl.drawArrays = gl.drawElementsInstanced = gl.drawArraysInstanced = () => {};
    const outl = []; c.scene.traverse((o) => { if (o.userData.inkOutline) outl.push([o, o.visible]); });
    const time = () => { const t = []; let calls = 0; for (let i = 0; i < 60; i++) { const t0 = performance.now(); R.render(c.scene, c.camera); t.push(performance.now() - t0); calls = R.info.render.calls; } t.sort((a, b) => a - b); return { ms: +t[30].toFixed(2), calls }; };
    time();
    const on = time();
    for (const [o] of outl) o.visible = false;
    const off = time();
    for (const [o, v] of outl) o.visible = v;
    Object.assign(gl, { drawElements: de, drawArrays: da, drawElementsInstanced: dei, drawArraysInstanced: dai });
    return { on, off, saved: +(on.ms - off.ms).toFixed(2), savedPct: Math.round(100 * (on.ms - off.ms) / on.ms) };
  });
  console.log(s, JSON.stringify(r));
}
await b.close();
