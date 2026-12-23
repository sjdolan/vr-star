// Do your ships do as they are told? node scripts/eval-orders.mjs [kinds,comma] [tries] [ship] [seconds]   (vite :5199 or BASE=url; PW_PATH)
// Flies each mission on a fast clock with one ship of yours under each order; you fly slowly ahead and cannot be hurt.
// Reports, for the time that ship is alive: how far it is from you and from the ward (metres, average), and the share of its targets that are the
// mission's target, the share of the time it has nobody to fight, and how long it lived.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const [kinds = 'strike,bomber,escort,holdline,raid,skirmish', tries = 2, ship = 'talon', secs = 60] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const one = async (kind) => {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  await p.goto(process.env.BASE || 'http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(2500);
  const lines = [];
  for (const order of [null, 'attack', 'defend', 'stay']) {
    const r = await p.evaluate(async ({ kind, order, tries, ship, secs }) => {
      const c = window.__vrstar, S = window.__fast = window.__fast || { t: 100 };
      if (!S.on) { S.on = true; performance.now = () => S.t * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false; }
      c.player.hit = () => {};
      const dt = 1 / 45, V = c.ship.position.constructor, v = new V(), R = { n: 0, you: 0, ward: 0, wn: 0, onT: 0, tn: 0, idle: 0, life: 0, max: 0 };
      for (let k = 0; k < tries; k++) {
        c.run.newRun(); c.run.data.sectorIdx = 1; const e = c.run.addShip(ship); e.order = order;
        c.run.startMission({ id: 't', kind, row: 2, next: [] });
        const f = c.fighters.all.find((x) => x.runTag === 'ship:' + e.id), o = c.objective.state, W = c.objective.roles();
        let t = 0, n = 0;
        while (!c.match.over && t < secs && !f.out && !f.dead) {
          S.t += dt; t += dt; c.elapsed += dt;
          v.set(0, 0, -45).applyQuaternion(c.ship.quaternion); c.ship.position.addScaledVector(v, dt); c.flight.state.speed = 45;
          c.match.update(dt); c.entities.update(dt, c);
          if (++n % 15 === 0 && t > 5) {
            const targets = o ? (o.target ? [o.target] : o.bosses || o.frs || []) : W ? [W.wards.foe] : [], ward = o && (o.guard || (!o.frs && o.ward));
            const dy = f.position.distanceTo(c.ship.position); R.n++; R.you += dy; R.max = Math.max(R.max, dy);
            if (ward && !ward.dead) { R.wn++; R.ward += f.position.distanceTo(ward.position); }
            if (f.target) { R.tn++; if (targets.includes(f.target)) R.onT++; } else R.idle++;
          }
          if (n % 400 === 0) await new Promise((r) => setTimeout(r, 0));
        }
        R.life += t / tries;
        for (let i = 0; i < 900 && c.run.inMission; i++) { S.t += dt; c.match.conclude && !c.match.over && c.match.conclude('win'); c.match.update(dt); }
      }
      return R;
    }, { kind, order, tries: +tries, ship, secs: +secs });
    lines.push(`${kind.padEnd(9)} ${(order || 'none').padEnd(7)} from you ${Math.round(r.you / r.n)} (max ${Math.round(r.max)})  from ward ${r.wn ? Math.round(r.ward / r.wn) : '-'}  on mission target ${r.tn ? Math.round(100 * r.onT / r.tn) : '-'}%  no fight ${Math.round(100 * r.idle / r.n)}%  lived ${Math.round(r.life)} s`);
  }
  console.log(lines.join('\n') + (errs.length ? '\nERRORS ' + errs.slice(0, 3) : '')); await p.close();
};
await Promise.all(kinds.split(',').map(one));
await b.close();
