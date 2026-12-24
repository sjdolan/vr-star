// AI CPU cost with every pilot fighting right next to the station (ice giant drum / orbit tunnels): ms per frame for all AI updates.
// node scripts/perf-station-ai.mjs [ice|orbit]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
for (const map of (process.argv[2] || 'ice,orbit').split(',')) {
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); }, map);
  await p.reload(); await p.waitForTimeout(3500);
  await p.keyboard.press('Digit5'); await p.waitForTimeout(300); await p.keyboard.press('Space'); await p.waitForTimeout(3000);
  const r = await p.evaluate(() => new Promise((res) => {
    const c = window.__vrstar, V = c.ship.position.constructor, st = c.CONFIG.station, ctr = new V(...st.position);
    const fs = c.fighters.all.filter((f) => f.active && !f.dead);
    const place = () => fs.forEach((f, i) => { const d = new V(Math.sin(i * 2.1), Math.cos(i * 1.3) * 0.5, Math.cos(i * 2.1)).normalize(); f.position.copy(ctr).addScaledVector(d, (st.radius || 300) + 60 + 40 * (i % 3)); });
    place(); c.ship.position.copy(ctr).add(new V(0, 0, (st.radius || 300) + 250));
    const ents = [...c.entities.list].filter((e) => fs.some((f) => e.enemy === f)); const times = [];
    const wr = ents.map((e) => { const u = e.update; e.update = function (...a) { const t0 = performance.now(); u.apply(this, a); times.push(performance.now() - t0); }; return [e, u]; });
    let n = 0, acc = []; const tick = () => { const sum = times.splice(0).reduce((a, b) => a + b, 0); if (n > 0) acc.push(sum); if (n % 40 === 0) place(); if (++n < 160) return requestAnimationFrame(tick);
      wr.forEach(([e, u]) => (e.update = u)); acc.sort((a, b) => a - b);
      res({ pilots: fs.length, wrapped: ents.length, meanMs: +(acc.reduce((a, b) => a + b, 0) / acc.length).toFixed(2), p95: +acc[Math.floor(acc.length * 0.95)].toFixed(2), max: +acc[acc.length - 1].toFixed(2) }); };
    requestAnimationFrame(tick);
  }));
  console.log(map, JSON.stringify(r));
}
await b.close();
