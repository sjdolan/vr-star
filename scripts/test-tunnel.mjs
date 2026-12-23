// Station tunnel run test: start the AI outside a tunnel mouth and see if it flies all the way through cleanly.
// `node scripts/test-tunnel.mjs [trials]` (needs vite dev server on :5199 and PW_PATH)
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const N = +process.argv[2] || 24;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(process.env.URL || 'http://localhost:5199/?lobby&once'); await p.waitForTimeout(5000);
const r = await p.evaluate(([N, RC]) => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null); c.game.state = 'playing'; if (!window.__NORHYTHM && c.rhythm) c.rhythm.begin(true);   // Stephen's game is the Rhythm mode: test in it (slower ships)
  const [A, B] = c.fighters.foes;
  for (const f of c.fighters.all) f.configure(null);
  A.configure({ team: 'A', name: 'A' }); B.configure({ team: 'B', name: 'B' }); c.ships = [c.player, A, B];
  c.match.start(99); c.player.dead = true; c.player.spectator = true;
  for (let i = 0; i < 5; i++) c.entities.update(1 / 60, c);
  const V = c.ship.position.constructor, st = c.station;
  const out = { ok: 0, crash: 0, timeout: 0, noTunnel: 0, trials: N, notes: [] };
  const tunnelIdx = (t) => t % 6; const AX = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  for (let t = 0; t < N; t++) {
    const a = AX[t % 6], ax = new V(...a).applyQuaternion(st.quat);
    const perp1 = new V(1, 0, 0).cross(ax).normalize(); if (perp1.lengthSq() < 0.1) perp1.set(0, 1, 0).cross(ax).normalize();
    const perp2 = new V().crossVectors(ax, perp1);
    const dist = 700 + Math.random() * 300, off = Math.tan((Math.random() * 18) * Math.PI / 180) * dist, th = Math.random() * 6.283;
    const start = st.center.clone().addScaledVector(ax, dist + 446).addScaledVector(perp1, Math.cos(th) * off).addScaledVector(perp2, Math.sin(th) * off);
    A.position.copy(start); B.position.copy(start).addScalar(3000);
    const look = st.center.clone().sub(start).normalize(); look.x += (Math.random() - 0.5) * 0.2; look.y += (Math.random() - 0.5) * 0.2; look.normalize();
    A.quaternion.setFromRotationMatrix(new c.ship.matrix.constructor().lookAt(new V(), look, new V(0, 1, 0)));
    A.speed = 160; A.defenses.reset(); if (RC) A.defenses.shield = 0.5; A.dead = false; A.hitAge = 99; A.vel.copy(look).multiplyScalar(160); A.velocity.copy(A.vel); A.nudge.set(0, 0, 0); A.drift = false;
    const before = { done: A.stats.threadsDone, crashes: A.stats.crashes }; A.state = 'attack';
    if (!A.startThread(B, 'tunnel', !!RC)) { out.noTunnel++; continue; }
    for (let i = 0; i < 60 * 45 && (A.state === 'thread' || A.state === 'recharge'); i++) { B.position.copy(A.position).addScalar(3000); c.entities.update(1 / 60, c); if (A.dead) break; }
    { const d = A.position.clone().sub(st.center), al = d.dot(ax), rad = d.clone().addScaledVector(ax, -al).length(); A._end = { al: Math.round(al), rad: Math.round(rad), st: A.state, sp: Math.round(A.speed), tn: tunnelIdx(t) }; }
    const done = RC ? (A.stats.rechargeTime > 3 && !A.dead) : A.stats.threadsDone > before.done, crashed = A.stats.crashes > before.crashes;
    if (done && !crashed) out.ok++; else { out.notes.push((crashed?'C':'T')+JSON.stringify(A._end)); if (crashed) out.crash++; else out.timeout++; }
  }
  return out;
}, [N, !!process.env.RECHARGE]);
console.log(JSON.stringify(r)); console.error(errs.slice(0, 3));
await b.close();
