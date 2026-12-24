// How still the picture stands when a mission starts: the longest gaps between frames, at once (startMission) and in steps (flyMission, src/loading.js).
// node scripts/perf-launch.mjs [steps|once]   (needs vite on :5199 and PW_PATH). Software drawing: compare the two, the numbers say little about a headset.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 160, height: 90 } }); p.on('pageerror', (e) => console.log('ERR', String(e.stack || e).slice(0, 600))); p.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 600)); });
await p.goto('http://127.0.0.1:5199/?lobby'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.runScreen); await p.waitForTimeout(1500);
const smooth = process.argv[2] !== 'once';
for (const [kind, place, row, ship] of [['skirmish', 'garrison', 1], ['hardpoints', 'orbit', 3], ['skirmish', 'dyson', 4, 'corvette'], ['skirmish', 'dyson', 4, 'corvette'], ['timetrial', 'neutron', 2]]) {
  const r = await p.evaluate(async ([kind, place, row, ship, smooth]) => {
    const c = window.__vrstar; c.audio.start(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.place = place; d.sectorIdx = 1; if (ship) d.ship = ship;
    const raf = () => new Promise((ok) => requestAnimationFrame(ok)); await raf(); await raf();
    const t0 = performance.now(), gaps = []; let last = t0, n = 0, slow = '', prog = c.renderer.info.programs.length, late = 0;
    const node = { id: 'x1', kind, row, next: [] }; if (smooth) c.run.flyMission(node); else c.run.startMission(node);
    let after = 0; for (; after < 30 && performance.now() - t0 < 40000;) { await raf(); const t = performance.now(); gaps.push(Math.round(t - last)); if (t - last > 50 && !after) slow += `${Math.round(t - last)}@${c.loading ? c.loading.fill : ''} `; last = t; if (!(c.loading && c.loading.busy) && c.game.state === 'playing') { if (!after) { n = gaps.length; prog = c.renderer.info.programs.length; } after++; } }
    late = c.renderer.info.programs.length - prog;
    const out = { map: c.map, ship: c.shipClass, total: Math.round(last - t0), frames: n, worstLoading: Math.max(...gaps.slice(0, n)), over50: gaps.slice(0, n).filter((x) => x > 50).length, median: gaps.slice(0, n).sort((a, b2) => a - b2)[n >> 1], afterStart: gaps.slice(n, n + 8).join(' '), lateShaders: late, slow, took: c.loading && c.loading.took };
    c.openMenu(null); c.run.abandon(); c.openTitle(); return out;
  }, [kind, place, row, ship, smooth]);
  console.log(kind, JSON.stringify(r)); await p.waitForTimeout(400);
}
await b.close();
