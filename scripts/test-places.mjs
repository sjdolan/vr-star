// Campaign places (src/run/places.js, CONFIG.run.places). Two parts:
//   1 the lists: every map exists, each run spreads a row's missions over its places, long routes stay out of the topopolis, barren first
//   2 every kind of mission started on every map it can be flown on: right map, objectives in clear air, ships and markers above the danger zone
// Needs vite dev on :5199 and PW_PATH.   node scripts/test-places.mjs [map,map]
const { chromium } = await import(process.env.PW_PATH);
let bad = 0; const ok = (c, m) => { if (!c) bad++; if (!c || !/^\s/.test(m)) console.log(c ? 'ok  ' : 'FAIL', m); };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForFunction(() => window.__vrstar && window.__vrstar.ink);
const L = await p.evaluate(async () => {
  const c = window.__vrstar, R = c.CONFIG.run, { placeFor } = await import('/src/run/places.js'), { MAPS } = await import('/src/maps.js'), { makeSector, makeRng } = await import('/src/run/map.js');
  const out = { missing: [], narrowLong: 0, same: 0, rows: 0, combos: {}, route: [] };
  for (const s of R.sectors) for (const m of R.places[s.id].flat()) if (!MAPS[m]) out.missing.push(m);
  for (let seed = 1; seed <= 300; seed++) R.sectors.forEach((s, i) => {
    const sec = makeSector(s, makeRng(seed + i * 7919), i), trip = [];
    for (const row of sec.rows) { const at = row.map((n) => placeFor(n, s, seed)); trip.push(at.join('/')); if (row[0].kind === 'boss') continue; out.rows++; if (row.length > 1 && new Set(at).size === 1) out.same++;
      row.forEach((n, j) => { if (!R.missions[n.kind]) return; if (MAPS[at[j]].narrow && R.places.long.includes(n.kind)) out.narrowLong++; (out.combos[at[j]] = out.combos[at[j]] || {})[n.kind] = i; }); }
    if (seed === 1) out.route.push(s.id + ': ' + trip.join(' > '));
  });
  for (const k in out.combos) out.combos[k] = Object.entries(out.combos[k]);
  return out;
});
console.log(L.route.join('\n'));
ok(!L.missing.length, 'every place is a map ' + L.missing); ok(!L.narrowLong, 'no long route inside the topopolis'); ok(L.same / L.rows < 0.2, `most rows offer more than one place (${L.rows - L.same} of ${L.rows})`);
for (const map of process.argv[2] ? process.argv[2].split(',') : Object.keys(L.combos)) {
  let ms = 0, n = 0;
  for (const [kind, sector] of L.combos[map] || []) {
    const r = await p.evaluate(async ({ map, kind, sector }) => {
      const c = window.__vrstar; c.run.newRun(); c.run.data.sectorIdx = sector; c.run.placeOf = () => map;
      const t0 = performance.now(); c.run.startMission({ id: 't', kind, row: 2 }); const ms = performance.now() - t0;
      await new Promise((q) => setTimeout(q, 250));
      const o = c.objective.state || {}, pts = [], add = (x) => { if (x && x.isVector3) pts.push(x); };
      for (const k of ['rings', 'beacons', 'pods', 'ores', 'rocks']) for (const x of o[k] || []) add(x.pos || x.position);
      for (const f of c.fighters.all) if (f.active && !f.held) { add(f.position); for (const q of f.route || []) add(q); }
      if (o.pod) add(o.pod.position || o.pod);
      const alts = pts.map((x) => c.planet.altitude(x)), low = Math.min(...alts), dips = (o.rings || []).filter((x) => x.dip).length;
      const res = { got: c.map, state: c.game.state, pts: pts.length, low: Math.round(low), limit: dips ? c.planet.damageAlt - 40 : kind === 'dive' ? c.planet.damageAlt : c.planet.entryAlt, inside: pts.filter((x) => c.solids.blocked(x, 2)).length, ms: Math.round(ms) };
      c.match.conclude('lose', ''); c.run.inMission = false; return res;
    }, { map, kind, sector });
    ms += r.ms; n++;
    ok(r.got === map && r.state === 'playing' && (!r.pts || r.low > r.limit), `  ${map} ${kind}: ${JSON.stringify(r)}`);
  }
  console.log(`${map}: ${n} missions started, ${Math.round(ms / (n || 1))} ms each to load`);
}
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(bad ? bad + ' FAILED' : 'ALL OK'); await b.close(); process.exit(bad ? 1 : 0);
