// AI crashes with the avoid worker on vs off, stepping the game at 90 Hz and letting the worker's answers arrive
// between frames (so they land 1-2 frames late, like on the headset).
// node scripts/eval-avoid-worker.mjs [secs] [maps]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const secs = +(process.argv[2] || 90), maps = (process.argv[3] || 'orbit,ice,garrison').split(',');
const tot = { on: { crashes: 0, dmg: 0, aiMin: 0, late: 0 }, off: { crashes: 0, dmg: 0, aiMin: 0 } };
for (const map of maps) for (const mode of ['off', 'on']) {
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
  await p.reload(); await p.waitForTimeout(3000);
  await p.keyboard.press('Digit9'); await p.waitForTimeout(300); await p.keyboard.press('Space'); await p.waitForTimeout(2500);
  const r = await p.evaluate(async ({ secs, on }) => {
    const c = window.__vrstar; c.renderer.setAnimationLoop(null);
    c.avoid.enabled = on; c.crashLog = [];
    c.player.dead = true; c.player.spectator = true;   // (the AI fights itself)
    const N = Math.round(secs * 90), dt = 1 / 90;
    const tick = () => new Promise((res) => setTimeout(res, 0));
    const st0 = { ...c.avoid.stats };
    for (let i = 0; i < N; i++) { c.entities.update(dt, c); c.avoid.flush(); await tick(); }
    const ai = (c.ships || []).filter((s) => s !== c.player).length;
    const st = c.avoid.stats;
    return { crashes: c.crashLog.length, dmg: c.crashLog.reduce((a, l) => a + l.dmg, 0), aiMin: ai * secs / 60, sent: st.sent - st0.sent, answered: st.answered - st0.answered, local: st.local - st0.local };
  }, { secs, on: mode === 'on' });
  const t = tot[mode]; t.crashes += r.crashes; t.dmg += r.dmg; t.aiMin += r.aiMin;
  console.log(map, mode, JSON.stringify(r));
}
for (const m of ['off', 'on']) { const t = tot[m]; console.log(m, 'crashes/AI-min', (t.crashes / t.aiMin).toFixed(2), 'dmg/AI-min', (t.dmg / t.aiMin).toFixed(2)); }
await b.close();
