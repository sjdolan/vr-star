// How the cargo missions play out with YOU parked out of the fight (untouchable): node scripts/eval-cargo.mjs [secs] [kinds...]   (vite :5199, PW_PATH)
//   escort:  does the freighter make its gate (time, hull left), do raiders go for it, does the wingman stay with it
//   raid:    how long the convoy takes, what the escorts do
//   salvage: how many pods the scavengers grab with nobody stopping them
//   rescue:  do the pickets keep circling the wreck
// PLAYER_OFF=1 parks you 3 km away (default: you stay where you start, protected).
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const secs = +(process.argv[2] || 140);
const kinds = process.argv.slice(3).length ? process.argv.slice(3) : ['escort', 'raid', 'salvage', 'rescue'];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/'); await p.evaluate(() => localStorage.removeItem('vrstar.run')); await p.reload(); await p.waitForTimeout(3500);
for (const kind of kinds) {
  await p.evaluate((kind) => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind, row: 2 }); }, kind);
  await p.waitForTimeout(2000);
  const r = await p.evaluate(async ({ secs, kind, off, help }) => {
    const c = window.__vrstar, o = c.objective.state;
    c.player.hit = () => {};
    if (off) c.ship.position.addScaledVector(c.ship.position.clone().normalize(), 3000);
    const log = [], t0 = performance.now(); let n = 0, onWard = 0, att = 0, wingD = [], crashes = 0;
    const ward = o.ward;
    c.entities.on('allyDestroyed', (e) => log.push(`${Math.round(o.t)}s ${e.enemy.name} down`));
    c.entities.on('enemyDestroyed', (e) => log.push(`${Math.round(o.t)}s ${e.enemy.name} down${e.killer ? '' : ' (crash)'}`));
    c.entities.on('shipJumped', (e) => log.push(`${Math.round(o.t)}s ${e.ship.name} jumped`));
    while (performance.now() - t0 < secs * 1000 && !c.match.over) {
      await new Promise((res) => setTimeout(res, 500)); n++;
      if (off) { c.flight.state.vel.set(0, 0, 0); }
      // HELP=12: stand in for you: every 12 s one hostile near the ward (or the convoy) is shot down by "you"
      if (help && n % (help * 2) === 0) { const tgtW = o.ward || (o.frs && o.frs.find((f) => !f.dead)); const fs = c.fighters.all.filter((f) => f.active && !f.dead && f.team !== c.player.team && (kind === 'raid' ? f.cls === 'freighter' : f.cls !== 'freighter')).sort((a, b) => a.position.distanceTo(tgtW ? tgtW.position : c.ship.position) - b.position.distanceTo(tgtW ? tgtW.position : c.ship.position)); if (fs[0]) for (let k = 0; k < 6; k++) fs[0].hit(9999, fs[0].position, { source: c.player }); }
      if (kind === 'escort' && ward && !ward.dead) {
        const foes = c.fighters.all.filter((f) => f.active && !f.dead && f.team !== c.player.team);
        att += foes.length; onWard += foes.filter((f) => f.target === ward).length;
        for (const f of c.fighters.all) if (f.active && !f.dead && f.team === c.player.team && f !== ward) wingD.push(Math.round(f.position.distanceTo(ward.position)));
        if (n % 20 === 0) log.push(`${Math.round(o.t)}s ward ${Math.round(100 * ward.defenses.hullFraction)}% hull, ${Math.round(100 * ward.defenses.shieldFraction)}% sh, wp ${ward.routeIdx}/${ward.route.length - 1}, ${Math.round(ward.position.distanceTo(o.gate.pos))} m to gate, v ${Math.round(ward.velocity.length())}`);
      }
      if (kind === 'raid' && n % 20 === 0) log.push(`${Math.round(o.t)}s ` + o.frs.map((f) => `${f.cargo}:${f.dead ? (f.jumped ? 'gone' : 'dead') : Math.round(f.position.distanceTo(o.gate.pos)) + 'm wp' + f.routeIdx}`).join(' '));
      if (kind === 'salvage' && n % 20 === 0) log.push(`${Math.round(o.t)}s hauls ${o.scav.map((f) => f.haul).join('/')} left ${o.pods.filter((x) => !x.taken).length}`);
      if (kind === 'rescue' && n % 20 === 0) log.push(`${Math.round(o.t)}s pickets ` + c.fighters.all.filter((f) => f.role === 'picket' && f.active).map((f) => Math.round(f.position.distanceTo(o.pod))).join('/') + ' m from wreck; you ' + Math.round(c.ship.position.distanceTo(o.pod)));
    }
    wingD.sort((a, b) => a - b);
    return { t: Math.round(o.t), over: c.match.over, result: c.match.result && c.match.result.outcome, money: c.run.currentMoney(), log, attackersOnWard: att ? +(onWard / att).toFixed(2) : null, wingMedian: wingD[Math.floor(wingD.length / 2)] };
  }, { secs, kind, off: !!process.env.PLAYER_OFF, help: +(process.env.HELP || 0) });
  console.log('=== ' + kind, JSON.stringify({ ...r, log: undefined })); for (const l of r.log) console.log('   ' + l);
  await p.evaluate(() => { const c = window.__vrstar; if (!c.match.over) c.match.conclude('lose', ''); }); await p.waitForTimeout(9000);
}
if (errs.length) console.log('ERRORS', errs.slice(0, 5));
await b.close();
