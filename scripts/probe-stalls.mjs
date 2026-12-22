// Main-thread stalls that can starve the music scheduler: frame gaps and long tasks, duel vs Fleet 5v5, Rhythm on.
// Needs vite on PORT (default 5199) and PW_PATH.
const PWM = await import(process.env.PW_PATH); const { chromium } = PWM.default || PWM;
const port = process.env.PORT || 5199;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
await p.goto(`http://127.0.0.1:${port}/?lobby`); await p.evaluate(() => localStorage.setItem('vrstar.rhythmOn', '1'));
for (const [key, label] of (process.env.SCEN || 'Digit1:duel,Digit5:fleet5').split(',').map((s) => s.split(':'))) {
  await p.goto(`http://127.0.0.1:${port}/?lobby`); await p.waitForTimeout(3500);
  await p.keyboard.press(key); await p.waitForTimeout(300);
  await p.keyboard.press('Space'); await p.waitForTimeout(4000);
  const r = await p.evaluate(() => new Promise((res) => {
    const gaps = [], longs = []; let last = performance.now();
    const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => longs.push(e.duration))); po.observe({ entryTypes: ['longtask'] });
    const end = last + 10000;
    (function f() { const n = performance.now(); gaps.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else { po.disconnect(); gaps.sort((a, b) => a - b);
      res({ frames: gaps.length, p50: gaps[gaps.length >> 1].toFixed(1), p99: gaps[Math.floor(gaps.length * 0.99)].toFixed(1), max: gaps[gaps.length - 1].toFixed(0), longTasks: longs.length, over200: longs.filter((d) => d > 200).length }); } })();
  }));
  console.log(label, JSON.stringify(r));
}
await b.close();
