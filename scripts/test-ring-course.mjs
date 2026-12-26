// The ring trial's course in every sector, on every map it can be flown on: no long gaps, nothing blocked, every ring there.
//   npx vite --port 5199 &   node scripts/test-ring-course.mjs [courses per map, default 4]
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const tries = +process.argv[2] || 4;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } }); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.run, null, { timeout: 60000 });
let bad = 0;
for (let sector = 0; sector < 4; sector++) {
  const places = await p.evaluate(async (sec) => (await import('/src/run/single.js')).placesOf('timetrial', sec), sector);
  for (const place of places) {
    const r = await p.evaluate(async ([sector, place, tries]) => {
      const c = window.__vrstar, S = c.CONFIG.run.missions.timetrial.script, out = { gaps: [], worst: [], blocked: 0, n: [], par: [] };
      c.renderer.setAnimationLoop(null);
      for (let k = 0; k < tries; k++) {
        c.run.startSingle({ kind: 'timetrial', sector, place, upgrades: 0, fleet: ['talon'] });
        const o = c.objective.state; let from = c.ship.position.clone();
        for (const x of o.rings) { const d = x.pos.distanceTo(from); out.gaps.push(d); if (d > S.legMax + 1) out.worst.push(`#${x.index}:${Math.round(d)}${x.dip ? 'dip' : ''}`); if (c.solids.segmentHit(from, x.pos, null) >= 0) out.blocked++; from = x.pos; }
        out.n.push(o.rings.length); out.par.push(Math.round(o.par));
        c.run.scrapMission && c.run.scrapMission(); c.openMenu(null);
        await new Promise((q) => setTimeout(q, 0));
      }
      out.gaps.sort((a, b) => a - b);
      return { n: out.n[0], want: S.countBySector[sector], par: out.par, mean: Math.round(out.gaps.reduce((a, x) => a + x, 0) / out.gaps.length), max: Math.round(out.gaps.at(-1)), min: Math.round(out.gaps[0]), blocked: out.blocked, over: out.worst.length, worst: out.worst.slice(0, 8) };
    }, [sector, place, tries]);
    const fine = !r.over && !r.blocked && r.n === r.want; if (!fine) bad++;
    console.log(fine ? 'ok  ' : 'FAIL', `sector ${sector + 1} ${place}`, JSON.stringify(r));
  }
}
if (errs.length) { bad++; console.log('page errors', errs.slice(0, 3)); }
await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
