// How busy the sound is in a battle: sources playing at once, sources started per second, and how hard the
// master limiter is squashing (its gain reduction in dB). Real-time loop, so the game's own sound runs.
// node scripts/probe-audio-load.mjs [map] [preset digit] [secs]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const map = process.argv[2] || 'garrison', key = process.argv[3] || '4', secs = +(process.argv[4] || 12);
await p.addInitScript(() => {
  const W = window; W.__aud = { live: 0, started: 0, comps: [], maxLive: 0, byType: {} };
  const P = AudioScheduledSourceNode.prototype, st = P.start;
  P.start = function (...a) { const A = W.__aud; A.live++; A.started++; A.maxLive = Math.max(A.maxLive, A.live); const k = this.constructor.name; A.byType[k] = (A.byType[k] || 0) + 1; this.addEventListener('ended', () => { A.live--; }); return st.apply(this, a); };
  const cdc = BaseAudioContext.prototype.createDynamicsCompressor;
  BaseAudioContext.prototype.createDynamicsCompressor = function () { const c = cdc.call(this); W.__aud.comps.push(c); return c; };
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
await p.reload(); await p.waitForTimeout(3000);
await p.mouse.click(100, 100);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(6000);
const r = await p.evaluate(async (secs) => {
  const A = window.__aud, samples = [];
  const s0 = A.started; A.maxLive = A.live;
  for (let i = 0; i < secs * 10; i++) {
    await new Promise((res) => setTimeout(res, 100));
    samples.push([A.live, ...A.comps.map((c) => +c.reduction.toFixed(1))]);
  }
  const live = samples.map((s) => s[0]).sort((a, b) => a - b);
  const red = A.comps.map((_, j) => { const v = samples.map((s) => s[j + 1]).sort((a, b) => a - b); return { min: v[0], med: v[v.length >> 1] }; });
  return { startedPerSec: Math.round((A.started - s0) / secs), liveMed: live[live.length >> 1], liveMax: A.maxLive, limiters: red, byType: A.byType };
}, secs);
console.log(map, key, JSON.stringify(r));
await b.close();
