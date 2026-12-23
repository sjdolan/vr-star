// Solo flight with shots: how loud the mix gets before the master limiter, and how hard the limiter squashes.
// node scripts/probe-shot-peaks.mjs [shotsPerSec] [secs] [grade]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const rate = +(process.argv[2] || 0), secs = +(process.argv[3] || 10), grade = process.argv[4] || 'perfect';
await p.addInitScript(() => {
  const W = window; W.__comps = [];
  const cdc = BaseAudioContext.prototype.createDynamicsCompressor;
  BaseAudioContext.prototype.createDynamicsCompressor = function () { const c = cdc.call(this); W.__comps.push(c); return c; };
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run'));
await p.reload(); await p.waitForTimeout(3000);
await p.mouse.click(100, 100);
await p.keyboard.press('Digit0'); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(5000);
const r = await p.evaluate(async ({ rate, secs, grade }) => {
  const a = window.__vrstar.audio, { ac, master } = a.rig();
  const an = ac.createAnalyser(); an.fftSize = 2048; master.connect(an);   // pre-limiter (master gain applied)
  const lim = window.__comps.find((c) => c.threshold.value === -3) || window.__comps[0];
  const buf = new Float32Array(an.fftSize); let peaks = [], red = [], lows = [];
  let next = performance.now();
  const t0 = performance.now();
  while (performance.now() - t0 < secs * 1000) {
    if (rate && performance.now() >= next) { a.heavyLaser(grade); next += 1000 / rate; }
    an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v));
    peaks.push(m); red.push(lim.reduction);
    { const fb = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(fb); const hz = ac.sampleRate / an.fftSize;
      let lo = 0, all = 0; fb.forEach((db, i) => { const e = Math.pow(10, db / 10); all += e; if (i * hz < 120) lo += e; }); lows.push(lo / all); }
    await new Promise((res) => setTimeout(res, 20));
  }
  const s = (x) => x.slice().sort((p, q) => p - q), P = s(peaks), R = s(red);
  const q = (x, f) => +x[Math.min(x.length - 1, Math.floor(x.length * f))].toFixed(2);
  return { peakMed: q(P, 0.5), peak95: q(P, 0.95), peakMax: q(P, 0.999), over1: peaks.filter((v) => v > 1).length, redMed: q(R, 0.5), redMin: +R[0].toFixed(1), n: peaks.length, bassShare: q(s(lows), 0.5), bass95: q(s(lows), 0.95) };
}, { rate, secs, grade });
console.log('rate', rate, grade, JSON.stringify(r));
await b.close();
