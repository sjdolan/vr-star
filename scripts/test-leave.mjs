// A fighter starts at a random spot inside the station hub (random heading) and is told to leave. `node scripts/test-leave.mjs [trials]`
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const N = +process.argv[2] || 30;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(process.env.URL || 'http://localhost:5199/?lobby&once'); await p.waitForTimeout(5000);
const r = await p.evaluate((N) => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null); c.game.state = 'playing'; if (c.rhythm) c.rhythm.begin(true);
  const [A, B] = c.fighters.foes;
  for (const f of c.fighters.all) f.configure(null);
  A.configure({ team: 'A', name: 'A' }); B.configure({ team: 'B', name: 'B' }); c.ships = [c.player, A, B];
  c.match.start(99); c.player.dead = true; c.player.spectator = true;
  for (let i = 0; i < 5; i++) c.entities.update(1 / 60, c);
  const V = c.ship.position.constructor, st = c.station, out = { ok: 0, crash: 0, timeout: 0, trials: N, secs: 0, notes: [] };
  for (let t = 0; t < N; t++) {
    A.position.copy(st.center).add(new V((Math.random() - 0.5) * 150, (Math.random() - 0.5) * 150, (Math.random() - 0.5) * 150).applyQuaternion(st.quat));
    B.position.copy(st.center).addScalar(5000);
    const look = new V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    A.quaternion.setFromRotationMatrix(new c.ship.matrix.constructor().lookAt(new V(), look, new V(0, 1, 0)));
    A.speed = 45; A.defenses.reset(); A.dead = false; A.hitAge = 99; A.vel.copy(look).multiplyScalar(45); A.velocity.copy(A.vel); A.nudge.set(0, 0, 0); A.drift = false; A.state = 'attack';
    const b0 = { c: A.stats.crashes, d: A.stats.leaveDone || 0 };
    if (!A.startLeave()) { out.notes.push('noexit'); continue; }
    let i = 0;
    for (; i < 60 * 24 && A.state === 'leave'; i++) { B.position.copy(st.center).addScalar(5000); c.entities.update(1 / 60, c); if (A.dead) break; }
    out.secs += i / 60;
    if ((A.stats.leaveDone || 0) > b0.d && A.stats.crashes === b0.c) out.ok++; else if (A.stats.crashes > b0.c) out.crash++; else out.timeout++;
  }
  out.secs = Math.round(out.secs / N * 10) / 10; out.crashes = A.stats.crashes; out.unstuck = A.stats.unstuck || 0;
  return out;
}, N);
console.log(JSON.stringify(r)); console.error(errs.slice(0, 3));
await b.close();
