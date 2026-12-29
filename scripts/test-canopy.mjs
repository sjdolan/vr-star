// The rules of canopy damage, in the real game with the drawing switched off. Needs vite on :5199.   node scripts/test-canopy.mjs
const pw = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = pw.default || pw;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }), errs = [];
const p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => errs.push(String(e.stack || e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 400)); });
await p.addInitScript(() => {
  let q = [], t = 0; performance.now = () => t;   // (the game's clock only moves with the frames we step)
  window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.__step = (n = 1, dt = 16) => { for (let i = 0; i < n; i++) { t += dt; const r = q; q = []; r.forEach((f) => f(t)); } }; window.__auto = setInterval(() => __step(1, 50), 60);
  localStorage.setItem('vrstar.lobby', JSON.stringify({ ffa: false, slots: [{ on: true, ship: 'talon', team: 1 }, { on: true, ship: 'talon', team: 2 }, ...Array(8).fill({ on: false, ship: 'talon', team: 2 })] }));
});
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && __vrstar.game); await p.waitForTimeout(1500);
await p.evaluate(() => { const r = __vrstar.renderer; window.__draw = r.render.bind(r); r.render = () => {}; }); await p.keyboard.press('Space', { delay: 250 });
for (let i = 1; i <= 80 && await p.evaluate(() => __vrstar.game.state !== 'playing'); i++) { await p.waitForTimeout(500); if (i % 6 === 0 && await p.evaluate(() => !__vrstar.loading.busy && __vrstar.game.state !== 'playing')) await p.keyboard.press('Space', { delay: 250 }); }
await p.waitForTimeout(2500);
if (await p.evaluate(() => __vrstar.game.state) !== 'playing') { console.log('FAIL: the fight did not start'); await b.close(); process.exit(1); }
const out = await p.evaluate(async () => {
  clearInterval(__auto); const c = __vrstar, P = c.player, res = [], ok = (n, v, x = '') => res.push(`${v ? 'ok  ' : 'FAIL'} ${n} ${x}`);
  const heard = [], real = c.audio.canopy; c.audio.canopy = (l, o) => { heard.push([l, o]); real(l, o); }; const last = () => heard[heard.length - 1];
  for (const f of c.fighters.all) f.hit = () => {}; c.CONFIG.enemy.fireRange = 0; c.CONFIG.eject.lastChance = 0; const mix = c.mix.damage; c.mix.damage = () => 1;
  const fresh = () => { P.respawn(); P.protect = 0; __step(2); }, hit = (dmg) => { P.protect = 0; P.defenses.shield = 0; P.hit(dmg, null, {}); __step(1); }, rnd = Math.random;
  const lucky = (fn, v = 0) => { let first = true; Math.random = () => (first ? (first = false, v) : rnd()); try { fn(); } finally { Math.random = rnd; } };
  const D = P.defenses, home = c.ship.position.clone(), set = (h) => { c.ship.position.copy(home);   /* (or it drifts into the station) */ D.hull = D.maxHull * h; __step(1); };
  fresh(); set(0.6); for (let i = 0; i < 3; i++) lucky(() => hit(4)); ok('above 30% no hit cracks it', c.canopy.level === 0, `hull ${D.hullFraction.toFixed(2)}`);
  set(0.34); P.protect = 0; D.shield = 12; lucky(() => { P.hit(4, null, {}); __step(1); }); ok('a hit the shields take does nothing', c.canopy.level === 0);
  set(0.34); lucky(() => hit(4)); const l1 = c.canopy.level; ok('below 30% a hit cracks it', l1 > 0 && c.canopy.cracks === 1 && last()[0] > 0 && !last()[1], `level ${l1.toFixed(2)}`);
  // in front of you: how near dead ahead (degrees) the drawn corners of a mesh come, and the warning
  const nearest = (m) => { const a = m.geometry.attributes.position.array, n = m.geometry.index ? 130 * 8 : m.geometry.drawRange.count; let best = 180; for (let i = 0; i < n; i++) { const [x, y, z] = a.subarray(i * 3, i * 3 + 3), l = Math.hypot(x, y, z); if (l > 0.01) best = Math.min(best, Math.acos(-z / l) * 57.3); } return best; };
  const parts = c.ship.getObjectByName('canopyDamage').children, sign = c.view.getObjectByName('canopySign'); let near = nearest(parts[0]);
  ok('the first crack is in front of you, clear of the crosshair', near > 3.5 && near < 9, `${near.toFixed(1)} deg`); ok('CANOPY DAMAGED flashes up', sign.visible);
  set(0.29); lucky(() => hit(2), 0.99); ok('an unlucky roll does not', c.canopy.cracks === 1); set(0.29); lucky(() => hit(4)); ok('the next one makes it worse', c.canopy.level > l1 + 0.2 && c.canopy.cracks === 2);
  const l2 = c.canopy.level; __step(60, 100); ok('...and goes away', !sign.visible); ok('it creeps on', c.canopy.level > l2 + 0.03, `${l2.toFixed(2)} -> ${c.canopy.level.toFixed(2)}`);
  D.repair({ hull: D.maxHull * 0.2 }); { const l = c.canopy.level, n = c.canopy.cracks; __step(100, 50); ok('repaired above 30%: still cracked, no worse', l > 0 && c.canopy.level === l && c.canopy.cracks === n && last()[0] > 0, l.toFixed(2)); } fresh(); ok('new ship: whole', c.canopy.level === 0 && last()[0] === 0);
  set(0.29); lucky(() => hit(4)); { const l = c.canopy.level; c.entities.emit('playerRepaired', {}); __step(1); ok('repaired in a carrier\'s bay: new glass', l > 0 && c.canopy.level === 0 && c.canopy.cracks === 0); } fresh();
  set(0.2); lucky(() => hit(4)); ok('below 15% it can go', c.canopy.open && last()[1]); const g = c.ship.getObjectByName('cockpit').children.find((x) => x.visible); let glass = 0; g.traverse((m) => { if (m.name === 'glass' && m.visible) glass++; }); ok('the glass is gone', glass === 0); ok('CANOPY BROKEN flashes up', sign.visible); near = nearest(parts[1]); ok('a hole in front of you with glass round it', near > 3 && near < 14, `${near.toFixed(1)} deg`);
  D.repair({ hull: 3 }); __step(1); ok('a small repair does not bring it back', c.canopy.open); D.repair({ hull: 20 }); __step(1); glass = 0; g.traverse((m) => { if (m.name === 'glass' && m.visible) glass++; }); ok('nor does a big one', c.canopy.open && glass === 0 && last()[1]);
  set(0.2); lucky(() => hit(4)); hit(400); ok('destroyed while open', P.dead && c.canopy.open); for (let i = 0; i < 200 && (P.dead || c.match.phase !== 'alive'); i++) __step(1, 100); ok('new life, new canopy', !c.canopy.open && c.canopy.level === 0 && !last()[1]);
  // the running sound chain: a laser's loudness as it leaves the muffling, whole / cracked / open
  if (c.audio.rig()) {
    const { ac, master } = c.audio.rig(), an = ac.createAnalyser(); an.fftSize = 32768; master.connect(an); const buf = new Float32Array(an.fftSize), v = []; c.rhythm.stop();
    for (const [l, o] of [[0, false], [1, false], [1, true]]) { real(l, o); await new Promise((r) => setTimeout(r, 1800)); c.audio.laser(); await new Promise((r) => setTimeout(r, 300)); an.getFloatTimeDomainData(buf); v.push(Math.sqrt(buf.reduce((a, x) => a + x * x, 0) / buf.length)); }
    real(0, false); ok('lasers and engine: loud, dull, silent', ac.state === 'running' && v[0] > v[1] * 1.3 && v[2] < 1e-4, v.map((x) => x.toFixed(5)).join(' '));
  }
  // draw calls (one frame each)
  const cd = c.ship.getObjectByName('canopyDamage'), calls = (v) => { cd.visible = v; c.renderer.info.reset(); __draw(c.scene, c.camera); return [c.renderer.info.render.calls, c.renderer.info.render.triangles]; };
  const diff = () => { const a = calls(false), z = calls(true); return `+${z[0] - a[0]} draw call, +${z[1] - a[1]} triangles`; };
  const w = diff(); ok('whole glass costs nothing', w.startsWith('+0 '), w); set(0.34); for (let i = 0; i < 7; i++) { set(0.29); lucky(() => hit(0.4)); } __step(30, 50); ok('seven cracks', c.canopy.cracks === 7, diff());
  let t0 = Date.now(); set(0.29); lucky(() => hit(0.4)); ok('time for a hit with 7 cracks', true, `${Date.now() - t0} ms incl. 2 game frames`);
  set(0.2); t0 = Date.now(); lucky(() => hit(4)); const tb = Date.now() - t0; __step(4, 50); ok('open', c.canopy.open, `${diff()}, ${tb} ms`); __step(60, 100); ok('open, once the warning and the pieces are gone', !sign.visible, diff());
  // turret: the same damage follows you to the other seat and back
  fresh(); c.classes.apply('corvette'); __step(3); set(0.29); lucky(() => hit(D.maxHull * 0.05)); c.seats.go('dorsal'); __step(20, 60); const root = cd.position.length(); ok('cracks follow into a turret', c.canopy.cracks === 1 && c.seats.current === 'dorsal' && root > 1, `pod at ${root.toFixed(1)} m`);
  c.seats.go('pilot'); __step(20, 60); ok('and back to the bridge', cd.position.length() === 0 && c.canopy.cracks === 1);
  // odds: how often a ship under steady fire gets cracks / loses its canopy before it dies
  for (const [k, dmg] of [['talon', 4], ['kestrel', 4], ['bassdrop', 4], ['corvette', 4], ['lance', 4]]) {
    fresh(); c.classes.apply(k); __step(2); let cr = 0, op = 0, n = 0; const N = 300, S = P.shake;
    for (let i = 0; i < N; i++) { D.reset(); P.dead = false; D.shield = Math.random() * dmg; c.entities.emit('playerRespawn', {}); let a = false, o = false; hull: while (D.hull > dmg) { const s = D.shield; P.protect = 0; P.hit(dmg, null, {}); if (P.dead) break hull; a = a || c.canopy.level > 0; o = o || c.canopy.open; } cr += a; op += o; }
    ok(`odds ${k}`, true, `cracked ${Math.round(cr / N * 100)}%, blown out ${Math.round(op / N * 100)}% of the times it was shot down`);
  }
  c.game.state = 'menu'; __step(1); ok('no damage left in the menu', c.canopy.level === 0 && !last()[1]);
  return res;
});
console.log(out.join('\n')); console.log(errs.slice(0, 5).join('\n') || 'no errors'); await b.close(); process.exit(errs.length || out.some((x) => x.startsWith('FAIL')) ? 1 : 0);
