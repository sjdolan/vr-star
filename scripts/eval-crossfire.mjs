// Is crossfire even? The two fleets fight it out with nobody else there, and we count who wins.
//   node scripts/eval-crossfire.mjs [battles per place, 6]     (needs vite on :5199 and PW_PATH)
// Each side should win about half, over all sectors (CONFIG.run.missions.crossfire: scaleBySector and the Authority's `level`).
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const tries = +(process.argv[2] || 6), places = [[0, 3], [1, 2], [2, 2], [3, 1]];   // [sector, row]
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const all = [0, 0];
await Promise.all(places.map(async ([sec, row]) => {
  const p = await b.newPage({ viewport: { width: 160, height: 90 } });
  await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  await p.goto('http://127.0.0.1:5199/?lobby'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(2500);
  const won = [0, 0];
  for (let k = 0; k < tries; k++) {
    const w = await p.evaluate(async ([sec, row, k]) => {
      const c = window.__vrstar, S = window.__sim = window.__sim || { t: 100 };
      if (!S.on) { S.on = true; performance.now = () => S.t * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false; }   // our own clock, much faster than real time
      c.run.newRun(); c.run.data.sectorIdx = sec; c.player.hit = () => {};
      c.run.startMission({ id: 't', kind: 'crossfire', row, col: k % 3, next: [] }); c.controls.throttle = 0;
      const dt = 1 / 30;
      for (let n = 1; !c.match.over && n < 12000; n++) { S.t += dt; c.elapsed += dt; c.flight.update(dt, c.controls); c.match.update(dt); c.entities.update(dt, c); if (n % 300 === 0) await new Promise((r) => setTimeout(r, 0)); }
      const L = ['team1', 'team2'].map((t) => c.fighters.all.filter((f) => f.active && f.team === t && !f.out).length);
      for (let i = 0; i < 1500 && c.run.inMission; i++) { S.t += dt; c.match.update(dt); }
      return L[0] > L[1] ? 0 : 1;
    }, [sec, row, k]);
    won[w]++; all[w]++;
  }
  console.log(`sector ${sec + 1}, row ${row + 1}: Authority ${won[0]}, Syndicate ${won[1]}`); await p.close();
}));
console.log(`all: Authority ${all[0]}, Syndicate ${all[1]}`);
await b.close();
