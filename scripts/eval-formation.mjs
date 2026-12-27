// Does your fleet keep formation, with you at the head, until the fight starts? node scripts/eval-formation.mjs [kinds,comma] [tries] [fleet,comma] [sector]   (vite :5199 or BASE=url; PW_PATH)
// You fly at the nearest enemy (throttle: THROTTLE=0..1, default 0.8; WEAVE=1 swings the nose about on the way) on a fast clock. For each mission, with the formation on and off:
//   ahead   = at the moment the sides meet (an enemy within 750 m of one of you): how far the foremost ship of yours is ahead of you (metres, along the line to the enemy; negative = behind you)
//   ahead4  = the same 4 seconds later;  off = average distance from its place;  far = the worst;  t = seconds until they met;  crash = ships of yours damaged by crashes before that
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const [kinds = 'skirmish,elite,strike,holdline,escort,raid,boss', tries = 2, fleet = 'talon,talon,kestrel', sector = 1] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const one = async (kind) => {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  await p.goto(process.env.BASE || 'http://127.0.0.1:5199/?lobby&once'); await p.waitForTimeout(2500);
  for (const on of [true, false]) {
    const r = await p.evaluate(async ({ kind, on, tries, fleet, sector, thr, weave }) => {
      const c = window.__vrstar, S = window.__fast = window.__fast || { t: 100 };
      if (!S.on) { S.on = true; performance.now = () => S.t * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false; }
      const cfg = c.CONFIG || (await import('/src/config.js')).CONFIG; cfg.ai.wing.on = on; cfg.eject.lastChance = 0;
      const V = c.ship.position.constructor, Q = c.ship.quaternion.constructor, v = new V(), g = new V(), q = new Q(), dt = 1 / 45, out = [];
      for (let k = 0; k < tries; k++) {
        c.run.newRun(); c.run.data.sectorIdx = sector; for (const s of fleet) c.run.addShip(s);
        c.player.hit = () => {};
        c.run.startMission({ id: 't' + k, kind, row: 2, next: [] });
        const wing = c.fighters.all.filter((f) => f.active && f.team === c.player.team && f.cls !== 'freighter' && !(f.cls === 'corvette' && !f.runTag));
        const foes = () => c.ships.filter((s) => s.team !== c.player.team && !s.dead && !s.out);
        let t = 0, met = -1, o = { n: 0, off: 0, far: 0, start: 0, crash: 0, wing: wing.length, ahead: null, ahead4: null };
        o.start = Math.round(Math.max(0, ...wing.map((f) => f.position.distanceTo(c.ship.position))));
        const ahead = () => { const es = foes(); if (!es.length) return null; g.set(0, 0, 0); for (const e of es) g.add(e.position); g.divideScalar(es.length).sub(c.ship.position).normalize();
          return Math.round(Math.max(...wing.filter((f) => !f.dead).map((f) => v.copy(f.position).sub(c.ship.position).dot(g)))); };
        for (const f of wing) f.stats.crashes = 0;
        while (t < 90 && !c.match.over) {
          S.t += dt; t += dt; c.elapsed += dt;
          const es = foes().sort((x, y) => x.position.distanceTo(c.ship.position) - y.position.distanceTo(c.ship.position));
          if (es.length) { v.copy(es[0].position).sub(c.ship.position).normalize(); if (weave) v.add(g.set(Math.sin(t * 0.9), Math.sin(t * 0.6), 0).multiplyScalar(0.9)).normalize();
            const f0 = new V(0, 0, -1).applyQuaternion(c.ship.quaternion), an = f0.angleTo(v); if (an > 1e-3) { const ax = f0.clone().cross(v).normalize(); c.ship.quaternion.premultiply(q.setFromAxisAngle(ax, Math.min(an, 1.2 * dt))).normalize(); } }
          c.controls.throttle = thr; c.controls.pitch = c.controls.yaw = c.controls.roll = 0;
          c.flight.update(dt, c.controls); c.match.update(dt); c.entities.update(dt, c);
          if (met < 0 && es.length) {
            const near = Math.min(...es.map((e) => Math.min(e.position.distanceTo(c.ship.position), ...wing.filter((f) => !f.dead).map((f) => e.position.distanceTo(f.position)))));
            if (near < 750) { met = t; o.ahead = ahead(); o.t = Math.round(t); o.crash = wing.reduce((a, f) => a + (f.stats.crashes || 0), 0); }
          }
          if (met < 0 && on && t > 3 && c.formation.on) for (const f of wing) if (c.formation.has(f) && !f.dead) { const d = c.formation.goal(f, v).distanceTo(f.position); o.n++; o.off += d; o.far = Math.max(o.far, d); }
          if (met >= 0 && t - met > 4) { o.ahead4 = ahead(); break; }
          if (Math.round(t * 45) % 300 === 0) await new Promise((r) => setTimeout(r, 0));
        }
        out.push(`[wing ${o.wing} start ${o.start} t ${o.t} ahead ${o.ahead} ahead4 ${o.ahead4} off ${o.n ? Math.round(o.off / o.n) : '-'} far ${Math.round(o.far)} crash ${o.crash}]`);
        for (let i = 0; i < 900 && c.run.inMission; i++) { S.t += dt; !c.match.over && c.match.conclude('win'); c.match.update(dt); }
      }
      return out;
    }, { kind, on, tries: +tries, fleet: fleet.split(',').filter(Boolean), sector: +sector, thr: +(process.env.THROTTLE || 0.8), weave: !!process.env.WEAVE });
    console.log(kind.padEnd(9), on ? 'formation' : 'old      ', r.join(' '));
  }
  if (errs.length) console.log(kind, 'ERRORS', [...new Set(errs)].slice(0, 4)); await p.close();
};
const todo = kinds.split(','); await Promise.all([0, 1].map(async () => { while (todo.length) await one(todo.shift()); }));
await b.close();
