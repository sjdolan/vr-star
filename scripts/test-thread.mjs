// Arch threading test: start the AI at random spots/angles in front of an arch and see if it flies through cleanly.
// `node scripts/test-thread.mjs [trials]` (needs vite dev server on :5199 and PW_PATH)
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const N = +process.argv[2] || 30;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(process.env.URL || 'http://localhost:5199/?lobby&once'); await p.waitForTimeout(5000);
const r = await p.evaluate((N) => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null); c.game.state = 'playing'; if (!window.__NORHYTHM && c.rhythm) c.rhythm.begin(true);   // Stephen's game is the Rhythm mode: test in it (slower ships)
  const [A, B] = c.fighters.foes;
  for (const f of c.fighters.all) f.configure(null);
  A.configure({ team: 'A', name: 'A' }); B.configure({ team: 'B', name: 'B' }); c.ships = [c.player, A, B];
  c.match.start(99); c.player.dead = true; c.player.spectator = true;
  for (let i = 0; i < 5; i++) c.entities.update(1 / 60, c);
  const V = c.ship.position.constructor, Q = c.ship.quaternion.constructor;
  const out = { ok: 0, crash: 0, timeout: 0, noArch: 0, trials: N, detail: [] };
  const arches = c.arches.list;
  for (let t = 0; t < N; t++) {
    const arch = arches[t % arches.length];
    const ax = new V(0, 0, 1).applyQuaternion(arch.quat);
    // random start 450-700 m out, within ~25 deg of the axis, nose pointing roughly at the hole
    const perp1 = new V(1, 0, 0).cross(ax).normalize(); if (perp1.lengthSq() < 0.1) perp1.set(0, 1, 0).cross(ax).normalize();
    const perp2 = new V().crossVectors(ax, perp1);
    const dist = 450 + Math.random() * 250, off = Math.tan((Math.random() * 25) * Math.PI / 180) * dist, th = Math.random() * 6.283;
    const start = arch.pos.clone().addScaledVector(ax, dist * (t % 2 ? 1 : -1)).addScaledVector(perp1, Math.cos(th) * off).addScaledVector(perp2, Math.sin(th) * off);
    A.position.copy(start); B.position.copy(start).addScalar(3000);
    const look = arch.pos.clone().sub(start).normalize(); look.x += (Math.random() - 0.5) * 0.25; look.y += (Math.random() - 0.5) * 0.25; look.normalize();
    const m = new c.ship.matrix.constructor().lookAt(new V(), look, new V(0, 1, 0));
    A.quaternion.setFromRotationMatrix(m); A.speed = 160; A.defenses.reset(); A.dead = false; A.hitAge = 99;
    A.vel.copy(look).multiplyScalar(160); A.velocity.copy(A.vel); A.nudge.set(0, 0, 0); A.drift = false;
    const before = { done: A.stats.threadsDone, crashes: A.stats.crashes };
    A.state = 'attack';
    if (!A.startThread(B)) { out.noArch++; continue; }
    let i = 0;
    for (; i < 60 * 7 && A.state === 'thread'; i++) { B.position.copy(A.position).addScalar(3000); c.entities.update(1 / 60, c); if (A.dead) break; }
    const done = A.stats.threadsDone > before.done, crashed = A.stats.crashes > before.crashes;
    if (done && !crashed) out.ok++; else if (crashed) out.crash++; else out.timeout++;
    out.detail.push(`${arch.scale.toFixed(0)}m ${done ? 'done' : 'fail'}${crashed ? '+crash' : ''}`);
  }
  return out;
}, N);
console.log(JSON.stringify(r)); console.error(errs.slice(0, 3));
await b.close();
