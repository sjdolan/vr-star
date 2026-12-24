// The AI's avoid worker gives the same answers as the main thread, and takes the work off it.
// node scripts/test-avoid-worker.mjs [map] [preset digit]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') errs.push(m.text()); });
const map = process.argv[2] || 'ice', key = process.argv[3] || '9';
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(3000);
const r = await p.evaluate(async () => {
  const c = window.__vrstar, { probeAvoid } = await import('/src/enemies/avoidProbe.js'), { CONFIG } = await import('/src/config.js');
  // 1) same answers: for every request the worker gets, also work it out here, then compare when the worker replies
  const req0 = c.avoid.request.bind(c.avoid);
  let same = 0, diff = 0, maxD = 0;
  c.avoid.request = (q, cb) => {
    const loc = probeAvoid(c.solids, q, { urgency: 0, held: false, choice: [0, 0, 0] });
    const L = { u: loc.urgency, h: loc.held, x: loc.choice.slice() };
    return req0(q, (o) => {
      const d = Math.abs(o.urgency - L.u) + (o.held !== L.h ? 1 : 0) + (L.h ? Math.abs(o.choice[0] - L.x[0]) + Math.abs(o.choice[1] - L.x[1]) + Math.abs(o.choice[2] - L.x[2]) : 0);
      if (d < 1e-9) same++; else { diff++; maxD = Math.max(maxD, d); }
      cb(o);
    });
  };
  await new Promise((res) => setTimeout(res, 6000));
  c.avoid.request = req0;
  const st1 = { ...c.avoid.stats };
  // 2) main-thread time of the game step, worker on vs off (the loop keeps running; time entities.update)
  const eu = c.entities.update.bind(c.entities); let acc = 0, n = 0, segN = 0, worst = 0;
  const sh = c.solids.segmentHit; c.solids.segmentHit = (a, b2, o) => { segN++; return sh(a, b2, o); };
  c.entities.update = (dt, x) => { const t = performance.now(); eu(dt, x); const e = performance.now() - t; acc += e; n++; if (e > worst) worst = e; };
  const time = async (on) => { c.avoid.enabled = on; await new Promise((res) => setTimeout(res, 500)); acc = 0; n = 0; segN = 0; worst = 0; await new Promise((res) => setTimeout(res, 5000)); const st = { ...c.avoid.stats }; return { st, ms: +(acc / n).toFixed(2), worst: +worst.toFixed(1), segPerFrame: Math.round(segN / n), frames: n }; };
  const onMs = await time(true), offMs = await time(false), onMs2 = await time(true);
  c.entities.update = eu; c.solids.segmentHit = sh;
  return { ships: (c.ships || []).length, same, diff, maxD, stats: st1, entMsWorker: [onMs, onMs2], entMsMain: offMs };
});
console.log(map, JSON.stringify(r)); if (errs.length) console.log('errors:', errs.slice(0, 5));
await b.close();
