// solids.focus(): segment tests inside the focus ball must give exactly the same answer as without it.
// node scripts/test-solids-focus.mjs   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
let fails = 0;
for (const map of process.argv.slice(2).length ? process.argv.slice(2) : ['orbit', 'ice', 'neutron', 'moon']) {
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => localStorage.setItem('vrstar.map', m), map);
  await p.reload(); await p.waitForTimeout(3000);
  const r = await p.evaluate(() => {
    const c = window.__vrstar, S = c.solids, V = c.ship.position.constructor;
    // beat gates and mines answer the AI's focused look-ahead differently on purpose (always shut / with room round them)
    for (const x of [c.gates.solid, c.mines.solid]) { const i = S.providers.indexOf(x); if (i >= 0) S.providers.splice(i, 1); }
    let diff = 0, hits = 0, n = 0, tFull = 0, tFoc = 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let k = 0; k < 200; k++) {
      // a ball somewhere near rocks / wrecks / the station
      const centre = new V(rnd(-1500, 1500), rnd(-1500, 1500), rnd(-1500, 1500));
      if (k % 4 === 0 && c.station) centre.copy(c.station.center).add(new V(rnd(-500, 500), rnd(-500, 500), rnd(-500, 500)));
      const R = rnd(150, 780);
      const segs = [];
      for (let j = 0; j < 60; j++) {
        const a = centre.clone().add(new V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(Math.random() * R * 0.5));
        const d = new V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
        const maxL = R - a.distanceTo(centre);
        segs.push([a, a.clone().addScaledVector(d, Math.random() * maxL)]);
      }
      let t0 = performance.now(); const full = segs.map(([a, b]) => S.segmentHit(a, b, null)); tFull += performance.now() - t0;
      t0 = performance.now(); S.focus(centre, R); const foc = segs.map(([a, b]) => S.segmentHit(a, b, null)); S.unfocus(); tFoc += performance.now() - t0;
      for (let j = 0; j < segs.length; j++) { n++; if (full[j] >= 0) hits++; if (Math.abs(full[j] - foc[j]) > 1e-9) diff++; }
    }
    // after unfocus, everything is tested again
    const far = S.segmentHit(new V(0, 0, 0), new V(0, 0, -5000), null);
    return { n, hits, diff, speedup: +(tFull / tFoc).toFixed(1), farOk: far === S.segmentHit(new V(0, 0, 0), new V(0, 0, -5000), null) };
  });
  console.log(map, JSON.stringify(r));
  if (r.diff || !r.hits) fails++;
}
console.log(fails ? 'FAIL' : 'ok: focused tests match'); await b.close(); process.exit(fails ? 1 : 0);
