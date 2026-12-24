// Laser bolt pictures: `node scripts/shot-bolts.mjs outdir [port]`. Needs vite dev on that port (5199).
// The game's clock is stepped by hand and only the frames we look at are drawn, so every run shows the same moments.
//   own-N.png     your cannons, from the cockpit (Rhythm mode, a PERFECT shot last)      cross-N.png   a foe's bolts flying across the view
//   ship-N.png    a hit on a ship       rock-N.png   a splat on a wreck or rock       behind.png   incoming fire       battle.png   four against four
// Also prints draw calls with 0 and 24 bolts in the air, and any page errors.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp', port = process.argv[3] || 5199, look = process.env.LOOK || 'ink';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const errs = [], p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (/failed|Error|error/.test(m.text())) errs.push(m.text().slice(0, 400)); });
await p.addInitScript((lk) => {
  localStorage.setItem('vrstar.look', lk); localStorage.setItem('vrstar.rhythmOn', '0'); localStorage.removeItem('vrstar.map');
  const s = (ship, team) => ({ on: true, ship, team });
  localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [s('talon', 1), s('talon', 1), s('talon', 1), s('kestrel', 1), s('talon', 2), s('talon', 2), s('kestrel', 2), s('talon', 2)] }));
}, look);
await p.goto(`http://127.0.0.1:${port}/?lobby&once`); await p.waitForTimeout(4000);
await p.keyboard.press('Space'); await p.waitForTimeout(2500);
await p.evaluate(() => {
  const c = window.__vrstar, R = c.renderer, V = c.ship.position.constructor; R.setAnimationLoop(null);
  const w = window.__w = { V, c, F: c.fighters.all };
  let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.game.state = 'playing';
  // only the effects move: bolts, sparks, beams, explosions. Ships stand still where we put them.
  const lasers = [...c.entities.list].find((e) => e.fireBolt);
  w.own = lasers;
  w.step = (dt) => { c.elapsed += dt; for (const e of [c.sparks, c.beams, c.explosions]) if (e) e.update(dt, c); lasers.update(dt, c); for (const f of w.F) f.__upd(dt); if (c.beams) c.beams.flush(); };
  w.run = (t) => { for (let i = 0; i < Math.round(t * 120); i++) w.step(1 / 120); };
  w.at = (x, y, z) => c.ship.localToWorld(new V(x, y, z));
  w.dir = (x, y, z) => new V(x, y, z).normalize().applyQuaternion(c.ship.quaternion);
  const zero = new V();
  w.F.forEach((f) => { f.__upd = () => {}; f.position.copy(w.at(0, 0, 9000)); f.velocity.set(0, 0, 0); });
  // the bolts of each AI ship live in its own entity: run just that part by ending the match around it
  for (const e of c.entities.list) if (e.enemy) e.enemy.__upd = (dt) => { const s = c.game.state; c.game.state = 'menu'; e.update(dt, c); c.game.state = s; };
  w.zero = zero; w.draw = () => { R.info.reset(); R.render(c.scene || c.ship.parent, c.camera); return R.info.render.calls; };
});
const shot = async (name) => { await p.evaluate(() => window.__w.draw()); await p.screenshot({ path: `${out}/${name}.png` }); };
const ev = (f) => p.evaluate(f);
// your own cannons
const own = (n) => p.evaluate((g) => { const w = window.__w, c = w.c; for (const s of [-1, 1]) { const o = w.at(s * 0.85, -0.5, -0.9), d = w.at(0, 0, -300).sub(o).normalize(); w.own.fireBolt(o, d, w.zero, 0.01, 2); }
  if (g === 'perfect' && c.beams) for (const x of c.beams.live) { x.perfect = true; x.power = c.CONFIG.fx.bolt.perfectPower; } }, n);
await own(null); await ev(() => window.__w.run(0.034)); await shot('own-1');
await ev(() => window.__w.run(0.06)); await shot('own-2');
await ev(() => window.__w.run(1.6));
await own('perfect'); await ev(() => window.__w.run(0.075)); await shot('own-perfect');
await ev(() => window.__w.run(1.6));
// a foe shooting across the view, 45 m away
await ev(() => { const w = window.__w, f = w.F[5]; f.position.copy(w.at(-46, 6, -60)); f.quaternion.setFromUnitVectors(new w.V(0, 0, -1), w.dir(1, -0.02, -0.12)); for (const s of [-1, 1]) f.showBolt(w.at(-40, 6 + s, -60), w.dir(1, -0.02, -0.12), w.zero, 1.8); w.run(0.034); });
await shot('cross-1'); await ev(() => window.__w.run(0.034)); await shot('cross-2');
await ev(() => { window.__w.run(1.6); });
// a hit on a ship 60 m ahead (bolts have no damage here)
await ev(() => { const w = window.__w, f = w.F[5]; f.position.copy(w.at(0, 5, -60)); f.dead = false; for (const s of [-1, 1]) w.own.fireBolt(w.at(s * 25, 5, -30), w.at(0, 5, -60).sub(w.at(s * 25, 5, -30)).normalize(), w.zero, 0.01, 2); w.run(0.067); });
await shot('ship-1'); await ev(() => window.__w.run(0.12)); await shot('ship-2');
await ev(() => { const w = window.__w; w.run(1.6); w.F[5].position.copy(w.at(0, 0, 9000)); });
// a splat on a wall: a stand-in rock 50 m ahead
await ev(() => { const w = window.__w, c = w.c, real = c.solids, n = w.dir(0.3, 0.2, 1), q = w.at(0, 4, -55); w.real = real;
  c.solids = Object.assign(Object.create(real), { segmentHit(a, b, out) { const u = a.clone().sub(q).dot(n), v = b.clone().sub(q).dot(n); if (u > 0 && v <= 0) { if (out) out.copy(n); return u / (u - v); } return -1; } });
  for (const s of [-1, 1]) w.own.fireBolt(w.at(s * 18, 4, -20), w.at(s * 7, 4, -55).sub(w.at(s * 18, 4, -20)).normalize(), w.zero, 1, 2); w.run(0.075); });
await shot('rock-1'); await ev(() => window.__w.run(0.12)); await shot('rock-2');
await ev(() => { const w = window.__w; w.c.solids = w.real; w.run(1.6); });
// fire coming at you
await ev(() => { const w = window.__w, f = w.F[5]; f.position.copy(w.at(20, 14, -190)); for (const s of [-1, 1]) f.showBolt(w.at(20 + s, 14, -185), w.dir(-0.03, -0.07, 1), w.zero, 1.8); w.run(0.134); });
await shot('behind'); await ev(() => window.__w.run(1.6));
// a crowd of bolts, and what they cost
const calls = await ev(() => { const w = window.__w, a = w.draw(); w.F.slice(0, 6).forEach((f, i) => { f.position.copy(w.at((i - 2.5) * 45, (i % 3) * 22, -150 - 30 * i)); });
  const base = w.draw();
  w.F.slice(0, 6).forEach((f, i) => { for (let k = 0; k < 4; k++) { const t = w.at((2.5 - i) * 50, (k - 1) * 20, -120 - 30 * k); f.showBolt(f.position.clone(), t.sub(f.position).normalize(), w.zero, 1.8); w.run(0.017); } });
  return { empty: a, ships: base, with24bolts: w.draw() }; });
await p.screenshot({ path: `${out}/battle.png` });
console.log(JSON.stringify(calls)); console.log(errs.join('\n') || 'no errors');
await b.close();
