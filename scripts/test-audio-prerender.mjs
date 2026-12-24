// Pre-recorded sounds: every sound effect is recorded as soon as sound starts, a track's notes are recorded when
// the match launches, and during play nothing is built live (no oscillators / filters made on the real context).
// node scripts/test-audio-prerender.mjs   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript(() => {
  const W = window; W.__live = 0; W.__count = false;
  for (const m of ['createOscillator', 'createBiquadFilter']) {
    const f = AudioContext.prototype[m];
    AudioContext.prototype[m] = function () { if (W.__count) W.__live++; return f.call(this); };
  }
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run'));
await p.reload(); await p.waitForTimeout(2500); await p.mouse.click(100, 100); await p.waitForTimeout(1500);
const lobby = await p.evaluate(() => window.__vrstar.audio.prerendered());
await p.keyboard.press('Digit0'); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(6000);
const r = await p.evaluate(async () => {
  const a = window.__vrstar.audio;
  window.__count = true; window.__live = 0;
  const calls = [['heavyLaser', 'perfect'], ['heavyLaser', 'good'], ['heavyLaser', 'fair'], ['laser'], ['misfire'], ['hit'], ['drift', true], ['drift', false], ['select'], ['explosion'],
    ['enemyLaser', 0.7], ['shieldHit'], ['hullHit'], ['shieldDown'], ['crash', 0.5], ['rockHit', 0.6]];
  for (let i = 0; i < 3; i++) { for (const [n, ...args] of calls) a[n](...args); await new Promise((res) => setTimeout(res, 2500)); }
  return { liveNodes: window.__live };
});
console.log('recorded in lobby:', lobby.length, lobby.join(' '));
console.log('live nodes during 7.5 s of play + every sound effect x3:', r.liveNodes, errs.length ? errs : 'no page errors');
const ok = lobby.length === 16 && r.liveNodes === 0 && !errs.length; console.log(ok ? 'OK' : 'FAIL'); await b.close(); process.exit(ok ? 0 : 1);
