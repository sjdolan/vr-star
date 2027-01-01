// Mission roles (run/objectives.js applyRoles): node scripts/eval-escort.mjs [secs] [kinds...]   (needs vite on :5199 and PW_PATH)
// Flies Hold the Line / Destroyer Strike / Bomber Assault with you parked and untouchable, and reports how the escorts stay with
// the ship they guard (distance to it, share of time more than 1.2 km out) and how often attackers aim at it.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const secs = +(process.argv[2] || 60), off = +(process.env.PLAYER_OFF || 0);   // PLAYER_OFF=1500: park you this far from the guarded ship (pulls fighters away from it)
const kinds = process.argv.slice(3).length ? process.argv.slice(3) : ['holdline', 'strike', 'bomber'];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForTimeout(3500);
for (const kind of kinds) {
  await p.evaluate((kind) => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind, row: 3 }); }, kind);
  await p.waitForTimeout(2000);
  const r = await p.evaluate(async ({ secs, off }) => {
    const c = window.__vrstar;
    c.player.hit = () => {};
    const big = (f) => { const L = c.classes ? null : null; return ['corvette', 'lance', 'bastion', 'bassdrop'].includes(f.cls); };
    const sides = { ally: (f) => f.team === c.player.team, foe: (f) => f.team !== c.player.team };
    const st = {};
    const t0 = performance.now();
    let n = 0;
    while (performance.now() - t0 < secs * 1000) {
      await new Promise((res) => setTimeout(res, 250));
      if (c.match.over) break;
      if (c.objective.state && c.objective.state.timeLeft !== undefined) c.objective.state.timeLeft = 999;   // hold the line: keep it going
      n++;
      if (off) { const w = c.fighters.all.find((f) => f.active && !f.dead && big(f)); if (w) { c.ship.position.copy(w.position).add(c.ship.position.clone().sub(w.position).setLength(off)); c.flight.state.vel.set(0, 0, 0); } }
      for (const side of ['ally', 'foe']) {
        const ships = c.fighters.all.filter((f) => f.active && !f.dead && sides[side](f));
        const ward = ships.find(big);
        if (!ward) continue;
        const s = st[side] || (st[side] = { ward: ward.cls, escortD: [], far: 0, samples: 0, wardMove: 0, start: ward.position.clone() });
        s.wardMove = Math.max(s.wardMove, ward.position.distanceTo(s.start));
        for (const f of ships) if (f !== ward && !big(f)) { const d = f.position.distanceTo(ward.position); s.escortD.push(d); s.samples++; if (d > 1200) s.far++; }
        const other = c.fighters.all.filter((f) => f.active && !f.dead && !sides[side](f) && !big(f));
        s.aimed = (s.aimed || 0) + other.filter((f) => f.target === ward).length; s.att = (s.att || 0) + other.length;
        for (const f of other) if (f.plan) { s.plans = s.plans || {}; s.plans[f.plan] = (s.plans[f.plan] || 0) + 1; }
        s.wardHp = Math.round(100 * (ward.defenses.hull + ward.defenses.shield) / (ward.defenses.maxHull + ward.defenses.maxShield));
      }
    }
    const out = {};
    for (const [k, s] of Object.entries(st)) { s.escortD.sort((a, b) => a - b); const q = (x) => Math.round(s.escortD[Math.floor(x * (s.escortD.length - 1))] || 0);
      out[k] = { ward: s.ward, escortMedian: q(0.5), escortP90: q(0.9), farShare: +(s.far / Math.max(1, s.samples)).toFixed(2), wardMoved: Math.round(s.wardMove), attackersOnWard: +((s.aimed || 0) / Math.max(1, s.att)).toFixed(2), plans: s.plans, wardHp: s.wardHp }; }
    return { secs: n / 4, over: c.match.over, out };
  }, { secs, off });
  console.log(kind, JSON.stringify(r));
  await p.evaluate(() => window.__vrstar.match.over || window.__vrstar.match.conclude && window.__vrstar.match.conclude('lose', '')); await p.waitForTimeout(9000);
}
if (errs.length) console.log('ERRORS', errs.slice(0, 5));
await b.close();
