// How hard the master limiter squashes the mix (gain reduction, dB) while battle sounds fire at a fight's pace on top of the music.
// node scripts/probe-audio-mix.mjs   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
await p.addInitScript(() => {
  window.__comps = [];
  const cdc = BaseAudioContext.prototype.createDynamicsCompressor;
  BaseAudioContext.prototype.createDynamicsCompressor = function () { const c = cdc.call(this); window.__comps.push(c); return c; };
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => { localStorage.setItem('vrstar.map', 'orbit'); localStorage.removeItem('vrstar.run'); });
await p.reload(); await p.waitForTimeout(3000); await p.mouse.click(100, 100);
await p.keyboard.press('Digit0'); await p.waitForTimeout(300); await p.keyboard.press('Space'); await p.waitForTimeout(5000);
const r = await p.evaluate(async () => {
  const c = window.__vrstar, A = c.audio || null;
  const lim = window.__comps[0];
  const sample = async (ms, fire) => { const v = []; const t0 = performance.now(); let k = 0;
    while (performance.now() - t0 < ms) { if (fire) fire(k++); await new Promise((r) => setTimeout(r, 50)); v.push(lim.reduction); }
    v.sort((a, b) => a - b); return { worst: +v[0].toFixed(1), p10: +v[Math.floor(v.length * 0.1)].toFixed(1), med: +v[v.length >> 1].toFixed(1) }; };
  const au = c.audio;
  if (!au) return 'no audio handle';
  const music = await sample(4000);
  const spb = c.rhythm.spb;
  const battle = await sample(6000, (k) => {
    if (k % Math.round(spb / 0.05) === 0) au.heavyLaser(k % 3 === 0);           // you, on every beat
    au.enemyLaser(0.7); if (k % 2) au.enemyLaser(0.4);                          // the AI around you
    if (k % 7 === 0) au.shieldHit(); if (k % 23 === 0) au.hullHit(); if (k % 30 === 0) au.explosion(); if (k % 3 === 0) au.hit();
  });
  return { music, battle };
});
console.log(JSON.stringify(r));
await b.close();
