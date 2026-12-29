// AI pilots flying the carriers' tunnels and bays (src/enemies/lanes.js), over and over from random places round the hulls: how many make it, how long it
// takes, what they hit. On a fast clock, nobody shooting.
//   node scripts/test-lanes.mjs [seconds of flying] [preset]    KNOCKS=1: they get thrown off course on the final approach, to see them try again    (needs vite on :5199 and PW_PATH; presets carriers, carriers2)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const SECS = +(process.argv[2] || 300), PRESET = process.argv[3] || 'carriers', KNOCKS = !!process.env.KNOCKS;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 480, height: 300 } }); const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) bad++; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.game && window.__vrstar.game.state === 'menu', null, { timeout: 60000 }); await p.waitForTimeout(800);
const r = await p.evaluate(([secs, preset, knocks]) => {
  const c = window.__vrstar; c.pickPreset(preset); c.launchMission(); for (const s of c.battle.sides) c.battle.parts.openUp(s);   // (their tunnels are open: phase 4)
  c.renderer.setAnimationLoop(null);
  let T = 1000; performance.now = () => T * 1000; c.rhythm.begin(true); c.player.dead = true; c.player.spectator = true;
  const V = c.ship.position.constructor, L = c.carriers.list, F = c.fighters.all.filter((x) => x.active), rnd = (a, z) => a + Math.random() * (z - a);
  const kinds = []; for (let k = 0; k < F.length; k++) kinds.push([k % 5 < 2 ? 'tunnel' : 'bay', k % 2]);
  for (const x of F) { x.lives = 999; for (const k of Object.keys(x.stats)) x.stats[k] = 0; }
  const place = (x, h) => { const at = new V(); do at.set(rnd(-1900, 1900), rnd(-300, 700), rnd(-1500, 1500)).add(h.center); while (c.solids.contact(at, 60, { normal: new V(), depth: 0 }) || c.planet.altitude(at) < c.planet.entryAlt + 260); x.deployAt(at, new V(rnd(-1, 1), rnd(-0.3, 0.3), rnd(-1, 1)).add(at)); };
  const log = {}, fails = [], row = (h, kind) => log[L[h].faction + ' ' + kind] || (log[L[h].faction + ' ' + kind] = { runs: 0, ok: 0, missed: 0, forced: 0, failed: 0, crashes: 0, damage: 0, secs: [] });
  const run = new Map(), t0 = Date.now(); let n = 0, waits = 0;
  const wrap = (x) => { let g = x.lane; return g; };
  for (let i = 0; i < secs * 60; i++) {
    T += 1 / 60; c.elapsed += 1 / 60;
    F.forEach((x, k) => {
      let R = run.get(x);
      if (R && (x.dead && !(x.inBay > 0) || (!x.lane && !(x.inBay > 0)))) {   // over
        const w = row(R.h, R.kind); w.runs++; w.crashes += x.stats.crashes - R.crashes; w.damage += (x.stats.crashDamage || 0) - R.dmg; w.missed += R.L.tries;
        const good = !x.dead && (R.kind === 'bay' ? R.docked : R.L.phase === 'in');
        if (good) { w.ok++; w.secs.push((i - R.at) / 60); if (R.L.tries >= 3) w.forced++; } else { w.failed++; if (fails.length < 8) fails.push([L[R.h].faction, R.kind, x.cls, R.L.phase, 'step ' + R.L.step + '/' + R.L.path.length, 'tries ' + R.L.tries, 't ' + R.L.time.toFixed(0), 'off ' + R.L.off.toFixed(0), 'speed ' + x.speed.toFixed(0), x.dead ? 'dead' : ''].join(' ')); }
        run.delete(x); R = null;
      }
      if (R) { if (x.inBay > 0) R.docked = true; return; }
      if (x.dead) return;
      const [kind, h] = kinds[(k + n++) % kinds.length]; place(x, L[h]);
      if (x.flyLane(kind, h)) run.set(x, { L: wrap(x), h, kind, at: i, crashes: x.stats.crashes, dmg: x.stats.crashDamage || 0 }); else waits++;
    });
    if (knocks && i % 60 === 0) for (const x of F) if (x.lane && x.lane.phase === 'line' && Math.random() < 0.25) x.nudge.add(new V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).setLength(70));
    c.entities.update(1 / 60, c);
    for (const x of F) { x.defenses.shield = x.defenses.maxShield; x.defenses.hull = x.defenses.maxHull; if (!x.lane) x.target = null; }
  }
  for (const w of Object.values(log)) { w.secs.sort((a, z) => a - z); w.median = w.secs[w.secs.length >> 1]; w.slowest = w.secs[w.secs.length - 1]; w.damage = Math.round(w.damage); delete w.secs; }
  return { log, fails, waits, ms: ((Date.now() - t0) / (secs * 60)).toFixed(2) };
}, [SECS, PRESET, KNOCKS]);
console.table(r.log); console.log(r.fails.join('\n')); console.log('ms per tick', r.ms);
const all = Object.values(r.log), sum = (k) => all.reduce((a, w) => a + w[k], 0);
check(all.length === 4, 'both carriers, tunnel and bays');
check(sum('ok') / sum('runs') > 0.97, `they get there: ${sum('ok')} of ${sum('runs')}`);
check(sum('crashes') / sum('runs') < (KNOCKS ? 0.5 : 0.1), `they do not scrape the walls: ${sum('crashes')} crashes`);
check(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await b.close(); process.exit(bad ? 1 : 0);
