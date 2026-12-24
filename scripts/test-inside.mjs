// Two AI fighters start inside the station hub and fight. Reports crashes and where/why. `node scripts/test-inside.mjs [rounds] [secs]`
const { chromium } = await import(process.env.PW_PATH || 'playwright');
const R = +process.argv[2] || 4, SECS = +process.argv[3] || 40;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto(process.env.URL || 'http://localhost:5199/?lobby&once'); await p.waitForTimeout(5000);
const r = await p.evaluate(([R, SECS]) => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null); c.game.state = 'playing'; if (!window.__NORHYTHM && c.rhythm) c.rhythm.begin(true);   // Stephen's game is the Rhythm mode: test in it (slower ships)
  const [A, B] = c.fighters.foes;
  for (const f of c.fighters.all) f.configure(null);
  A.configure({ team: 'A', name: 'A' }); B.configure({ team: 'B', name: 'B' }); c.ships = [c.player, A, B];
  const V = c.ship.position.constructor, st = c.station, out = { crashes: 0, deaths: 0, tIn: 0, tOut: 0, escapes: 0, notes: [] };
  const inside = (f) => { const d = f.position.clone().sub(st.center); return d.length() < 450; };
  for (let r = 0; r < R; r++) {
    c.match.start(99); c.player.dead = true; c.player.spectator = true;
    for (let i = 0; i < 5; i++) c.entities.update(1 / 60, c);
    for (const [f, sx] of [[A, -1], [B, 1]]) {
      f.position.copy(st.center).add(new V(sx * 60, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60));
      const look = new V(-sx, 0, 0).applyQuaternion(st.quat); f.quaternion.setFromRotationMatrix(new c.ship.matrix.constructor().lookAt(new V(), look, new V(0, 1, 0)));
      f.speed = 90; f.vel.copy(look).multiplyScalar(90); f.velocity.copy(f.vel); f.nudge.set(0, 0, 0); f.drift = false; f.defenses.reset(); f.dead = false; f.state = 'attack';
    }
    A.__lc = A.stats.crashes; B.__lc = B.stats.crashes; const base = { a: A.stats.crashes, b: B.stats.crashes };
    for (let i = 0; i < 60 * SECS; i++) {
      c.entities.update(1 / 60, c); c.match.update && c.match.update(1 / 60);
      for (const f of [A, B]) { if (f.stats.crashes > (f.__lc || 0)) { f.__lc = f.stats.crashes; if (out.notes.length < 60) { const d = f.position.clone().sub(st.center).applyQuaternion(st.quat.clone().invert()); out.notes.push(`${f.__ps}:${d.x.toFixed(0)},${d.y.toFixed(0)},${d.z.toFixed(0)} v${Math.round(f.speed)}`); } } f.__ps = f.state; }
      if (A.dead) { out.deaths++; A.defenses.reset(); A.dead = false; A.position.copy(st.center).add(new V(-60, 0, 0)); }
      if (B.dead) { out.deaths++; B.defenses.reset(); B.dead = false; B.position.copy(st.center).add(new V(60, 0, 0)); }
      if (inside(A)) out.tIn += 1 / 60; else out.tOut += 1 / 60;
    }
    out.crashes += (A.stats.crashes - base.a) + (B.stats.crashes - base.b);
  }
  for (const f of [A, B]) for (const k of Object.keys(f.stats)) if (/^(crash_|hit_|leave|unstuck)/.test(k) && f.stats[k]) out[k] = (out[k] || 0) + f.stats[k];
  out.tIn = Math.round(out.tIn); out.tOut = Math.round(out.tOut);
  return out;
}, [R, SECS]);
console.log(JSON.stringify(r)); console.error(errs.slice(0, 3));
await b.close();
