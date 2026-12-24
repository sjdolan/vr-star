// Do the cargo freighters always fly straight to their gate? node scripts/test-lanes.mjs [tries] [map,map]   (vite :5199, or BASE=url; PW_PATH)
// Steps the freighters' own update on a fast clock (no fight), on every map the campaign uses for them, for Cargo Escort and Convoy Raid. Checks: all jump
// out, how long it takes, how far the nose ever strays from the straight line to the gate, whether anything solid is touched, and that rolling to face
// an enemy leaves the heading alone.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const tries = +(process.argv[2] || 5);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(process.env.BASE || 'http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForTimeout(3500);
let bad = 0;
const { maps, sectorOf } = await p.evaluate(() => { const c = window.__vrstar, R = c.CONFIG.run, sectorOf = {}; R.sectors.forEach((s, i) => R.places[s.id].flat().forEach((m) => { if (m !== 'topo') sectorOf[m] = i; })); return { maps: Object.keys(sectorOf), sectorOf }; });   // (nobody flies freighters inside the topopolis: CONFIG.run.places.long)
const only = process.argv[3] ? process.argv[3].split(',') : maps;
for (const place of only) for (const kind of ['escort', 'raid']) {
  const sector = sectorOf[place];
  const rows = [];
  for (let k = 0; k < tries; k++) {
    rows.push(await p.evaluate(async ({ sector, kind, place }) => {
      const c = window.__vrstar;
      c.run.newRun(); c.run.data.sectorIdx = sector;
      c.run.placeOf = () => place; c.run.startMission({ id: 't', kind, row: 1 });
      await new Promise((r) => setTimeout(r, 300));
      const o = c.objective.state, list = o.ward && !o.frs ? [o.ward] : o.frs;
      const out = [], V = c.ship.position.constructor, hit = { normal: new V(), depth: 0 };
      for (const f of list) {
        const gate = f.route[f.route.length - 1], len = f.route[0].distanceTo(gate), fwd = new V(), up = new V(), d = new V();
        const foe = c.ships.find((s) => s !== f && !s.dead && s.team !== f.team && s.position), keep = foe && foe.position.clone();
        const entity = [...c.entities.list].find((x) => x.enemy === f);
        let t = 0, worst = 0, touch = 0, roll = 0; const up0 = new V(0, 1, 0).applyQuaternion(f.quaternion);
        while (!f.arrived && t < 300) {
          if (foe) foe.position.copy(f.position).add(d.set(200, -260, 0));   // someone sits under its belly: it should roll over
          entity.update(1 / 30); t += 1 / 30;
          fwd.set(0, 0, -1).applyQuaternion(f.quaternion); d.copy(gate).sub(f.route[0]);
          worst = Math.max(worst, fwd.angleTo(d) * 57.3);
          up.set(0, 1, 0).applyQuaternion(f.quaternion); roll = Math.max(roll, up.angleTo(up0) * 57.3);
          if (c.solids.contact(f.position, 22, hit)) touch++;
        }
        if (foe) foe.position.copy(keep);
        out.push({ ok: f.arrived, t: Math.round(t), len: Math.round(len), worst: +worst.toFixed(1), touch, roll: Math.round(roll), miss: Math.round(f.position.distanceTo(gate)) });
      }
      const map = c.run.mission.spec.map;
      c.match.conclude('lose', ''); c.run.inMission = false;
      return { map, out };
    }, { sector, kind, place }));
    await p.waitForTimeout(300);
  }
  const all = rows.flatMap((r) => r.out), max = (f) => Math.max(...all.map(f)), fails = all.filter((r) => !r.ok || r.touch || r.worst > 15 || r.miss > 70).length;
  bad += fails;
  for (const r of all) if (!r.ok || r.touch || r.worst > 15 || r.miss > 70) console.log('   BAD ' + JSON.stringify(r));
  console.log(`${rows[0].map} ${kind}: ${all.filter((r) => r.ok).length}/${all.length} reached the gate, ${Math.min(...all.map((r) => r.t))}-${max((r) => r.t)} s, nose off the line max ${max((r) => r.worst)} deg, touched something ${all.filter((r) => r.touch).length}, rolled up to ${max((r) => r.roll)} deg, jumps ${max((r) => r.miss)} m from the ring centre`);
}
if (errs.length) console.log('ERRORS', errs.slice(0, 5));
await b.close();
console.log(bad || errs.length ? `FAIL (${bad})` : 'PASS'); process.exit(bad || errs.length ? 1 : 0);
