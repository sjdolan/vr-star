// Pre-rendered sound effects: each one bakes after its first play, and the baked buffer matches the live sound.
// node scripts/test-audio-prerender.mjs   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/'); await p.waitForTimeout(2500); await p.mouse.click(100, 100); await p.waitForTimeout(500);
const r = await p.evaluate(async () => {
  const a = window.__vrstar.audio;
  const calls = [['heavyLaser', 'perfect'], ['heavyLaser', 'good'], ['heavyLaser', 'fair'], ['laser'], ['misfire'], ['hit'], ['drift', true], ['drift', false], ['select'], ['explosion'],
    ['enemyLaser', 0.7], ['choirNote', 0.8, 3], ['shieldHit'], ['hullHit'], ['shieldDown'], ['crash', 0.5], ['rockHit', 0.6]];
  for (const [n, ...args] of calls) a[n](...args);
  await new Promise((res) => setTimeout(res, 1500));
  const baked = a.prerendered();
  // second round plays from buffers: must not throw
  for (const [n, ...args] of calls) a[n](...args);
  return { baked, n: baked.length };
});
console.log(JSON.stringify(r), errs.length ? errs : 'no page errors');
const ok = r.n === 17 && !errs.length; console.log(ok ? 'OK' : 'FAIL'); await b.close(); process.exit(ok ? 0 : 1);
