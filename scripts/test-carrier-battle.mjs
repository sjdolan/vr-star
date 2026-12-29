// A whole carrier battle (src/world/carrierBattle.js) on a fast clock, you only looking on: the phases, the
// stock, launches out of the bays, the carriers on the move, the big guns, a repair for you, and the end.
//   node scripts/test-carrier-battle.mjs [preset]      (needs vite on :5199 and PW_PATH; presets carriers, carriers2)      SHOTS=<folder>: pictures too
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const PRESET = process.argv[2] || 'carriers', SHOTS = process.env.SHOTS;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: SHOTS ? 1100 : 480, height: SHOTS ? 660 : 300 } }); const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) bad++; };
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });   // (no sound: the beat then runs on the page clock, which this script drives)
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.game && window.__vrstar.game.state === 'menu', null, { timeout: 60000 }); await p.waitForTimeout(800);
await p.evaluate((preset) => {
  const c = window.__vrstar; c.pickPreset(preset); c.launchMission(); c.renderer.setAnimationLoop(null);
  const T = window.__T = { t: 1000, launches: 0, salvos: 0, deaths: { team1: 0, team2: 0 }, over: null, dodged: 0 }; performance.now = () => T.t * 1000; c.rhythm.begin(true);
  c.entities.on('salvo', () => T.salvos++); T.cards = []; c.entities.on('phaseCard', ({ key }) => T.cards.push(key)); c.entities.on('matchOver', (r) => { T.over = r; });
  for (const e of ['enemyDestroyed', 'allyDestroyed']) c.entities.on(e, ({ enemy, killer }) => { T.deaths[enemy.team]++; if (killer && killer.name === 'BIG GUN') T.byGuns = (T.byGuns || 0) + 1; });
  c.avoid.request = () => false;
  window.__run = (secs, until = () => false) => { const dt = 1 / 30; for (let i = 0; i < secs * 30 && !until(); i++) { T.t += dt; c.elapsed += dt; c.match.update(dt); if (!T.hide) c.flight.update(dt, c.controls); c.entities.update(dt, c); } };
}, PRESET);
const run = (s) => p.evaluate((s) => { __run(s); const c = __vrstar, B = c.battle; return { phase: B.phase, salvos: B.salvos, sides: B.sides.map((s) => ({ stock: s.stock, shield: s.shield, hull: s.hull, lost: s.lost, z: Math.round(s.h.center.z) })), alive: c.ships.filter((s) => !s.dead).length, title: B.active ? B.title() : '', lines: B.active ? B.lines() : [], match: c.match.phase, crashes: c.fighters.all.filter((f) => f.active).reduce((a, f) => a + f.stats.crashes, 0) }; }, s);
const shot = async (name, pos, at) => { if (!SHOTS) return; await p.evaluate(([pos, at]) => { const c = __vrstar; if (pos) { const V = c.ship.position.constructor, h = c.battle.sides[pos[3]].h; c.ship.position.set(pos[0], pos[1], pos[2]).applyQuaternion(h.quat).add(h.center); const m = c.ship.matrix.clone(); m.lookAt(c.ship.position, new V(...at).applyQuaternion(h.quat).add(h.center), new V(0, 1, 0)); c.ship.quaternion.setFromRotationMatrix(m); } c.scene.updateMatrixWorld(true); c.ink.update(0.6, c.camera); c.carriers.view(c.camera); c.beams.flush(); c.renderer.render(c.scene, c.camera); }, [pos, at]); await p.screenshot({ path: `${SHOTS}/${PRESET}-${name}.png` }); };

let s = await run(1); check(s.phase === 1 && s.sides.every((x) => x.stock === 12), `phase 1, both hangars full: ${s.title} | ${s.lines.join(' | ')}`); const z0 = await p.evaluate(() => __vrstar.battle && [1400, -3400]);
// you are shot down: back out of a bay of your own carrier, and it costs a fighter
let r = await p.evaluate(() => { const c = __vrstar, P = c.player, B = c.battle, [a, b] = B.sides, V = c.ship.position.constructor, pos = new V(), q = c.ship.quaternion.clone(); B.launch(pos, q); return { facing: new V(0, 0, -1).applyQuaternion(q).dot(b.h.center.clone().sub(a.h.center).normalize()), apart: a.h.center.distanceTo(b.h.center), main: a.h.bays[0].s }; });
check(r.facing > 0.9 && r.apart > 4800 && r.main === 1, `the main deck looks at the enemy carrier, 5 km away ${JSON.stringify(r)}`);
r = await p.evaluate(() => { const c = __vrstar, P = c.player, B = c.battle; P.protect = 0; const before = B.sides[0].stock; P.die(null); __run(6, () => c.match.phase === 'alive'); const h = B.sides[0].h, v = c.ship.position.clone().sub(h.center).applyQuaternion(h.invQuat);
  const y = h.bays.reduce((a, y) => Math.min(a, Math.hypot(v.x - y.s * y.x, v.y - y.y, v.z - y.z)), 1e9); return { cost: before - B.sides[0].stock, phase: c.match.phase, fromBay: y, lives: P.lives, stock: B.sides[0].stock }; });
check(r.phase === 'alive' && r.cost === 1 && r.fromBay < 60, `shot down: back out of a bay (${r.fromBay.toFixed(0)} m from its door), one fighter less ${JSON.stringify(r)}`);
r = await p.evaluate(() => { const c = __vrstar, P = c.player; const go = []; for (let i = 0; i < 8; i++) { c.controls.throttle = 1; __run(1); go.push(+c.controls.throttle.toFixed(2), Math.round(c.flight.state.speed)); } const h = c.battle.sides[0].h, v = c.ship.position.clone().sub(h.center).applyQuaternion(h.invQuat); return { dead: P.dead, hull: P.defenses.hull / P.defenses.maxHull, out: Math.round(-v.x), go: go.join(' ') }; });
check(!r.dead && r.out < -600, `flying straight out of the bay goes well: ${JSON.stringify(r)}`);
// your repair
r = await p.evaluate(() => { const c = __vrstar, P = c.player, h = c.battle.sides[0].h, y = h.bays[0], d = P.defenses, put = (x) => { c.ship.position.set(x, y.y, y.z).applyQuaternion(h.quat).add(h.center); c.flight.reset(); }; P.protect = 0; d.hull = 5; d.shield = 0; let mended = false; c.entities.on('playerRepaired', () => { mended = true; }); const b0 = c.battle.sides[0].stock; const hint = c.battle.aims().map((a) => a.label); put(y.s * (y.x + 400)); __run(0.1); put(y.s * (y.x - 30)); c.controls.throttle = 0; __run(3); return { hull: d.hull / d.maxHull, shield: d.shield / d.maxShield, cost: b0 - c.battle.sides[0].stock, hint, phase: c.match.phase, dark: c.match.fade.alpha, mended }; });
check(r.mended && r.hull === 1 && r.shield === 1 && r.dark < 0.01 && r.hint.includes('REPAIR'), `into your own bay: repaired ${JSON.stringify(r)}`);
// no fighters left: you wait, and get the next one before the AI does
r = await p.evaluate(() => { const c = __vrstar, P = c.player, S = c.battle.sides[0]; S.stock = 0; S.refill = 12; P.protect = 0; P.die(null); __run(8); const mid = c.match.phase, line = c.battle.lines()[2]; __run(8); return { mid, line, after: c.match.phase, dead: P.dead, stock: S.stock, active: c.match.active }; });
check(r.mid === 'spectating' && r.after === 'alive' && !r.dead && r.stock === 0, `hangar empty: wait for the next fighter ${JSON.stringify(r)}`);
// from here on you only look on
await p.evaluate(() => { const c = __vrstar; __T.hide = true; c.player.dead = c.player.spectator = true; c.controls.throttle = 0; c.ship.position.set(0, 900, -1000); c.battle.sides[0].stock = 12; });
s = await run(60); console.log('     ', JSON.stringify(s)); await p.evaluate(() => __run(200, () => __vrstar.battle.phase === 2)); r = await p.evaluate(() => { const [a, b] = __vrstar.battle.sides; return a.h.center.distanceTo(b.h.center); }); check(r > 3000 && r < 3400, `phase 1 brings the carriers into range: ${Math.round(r)} m apart`); s = await run(45); console.log('     ', JSON.stringify(s));
check(s.phase === 2, `phase 2 has begun: ${s.title} | ${s.lines.join(' | ')}`);
r = await p.evaluate(() => { const c = __vrstar, h = c.battle.sides[1].h, L = c.carriers.solid, V = c.ship.position.constructor, y = h.bays[0]; const at = (x, Y, z) => new V(x, Y, z).applyQuaternion(h.quat).add(h.center), out = { normal: new V() }; return { mesh: h.mesh.position.distanceTo(h.center), hullSolid: c.solids.contact(at(100, 100, 300), 6, out), bayOpen: !c.solids.contact(at(y.s * (y.x - 30), y.y, y.z), 6, out), tunnelOpen: !c.solids.contact(at(0, 0, 300), 6, out) }; });
check(r.mesh === 0 && r.hullSolid && r.bayOpen && r.tunnelOpen, `collision moves with the carriers ${JSON.stringify(r)}`);
// the big guns: a shot every half beat, the two sides in turn, and each bolt takes its time
r = await p.evaluate(() => { const c = __vrstar, fired = [], took = []; let on = true; c.entities.on('salvoFired', () => on && fired.push(__T.t)); c.entities.on('salvo', () => on && fired.length && took.push(__T.t)); const k0 = c.rhythm.clock(); __run(14); on = false; const gaps = fired.slice(1).map((x, i) => x - fired[i]); return { shots: fired.length, beat: k0.spb, gap: +(gaps.reduce((a, x) => a + x, 0) / gaps.length).toFixed(2), landed: took.length, flight: +(__vrstar.CONFIG.carrierBattle.guns.flight * k0.spb).toFixed(1), live: c.beams.live.size }; });
check(Math.abs(r.gap - r.beat / 2) < 0.06 && r.landed > 10 && r.flight > 3, `the big guns fire every half beat: ${JSON.stringify(r)}`);
// pictures of the exchange
if (SHOTS) { await p.evaluate(() => { __T.hide = false; }); await shot('salvo', [-250, 420, 1150, 0], [900, 0, -200]); await shot('from-bay', [260, 120, -900, 0], [900, 0, 200]); await shot('between', [700, 60, -1100, 0], [500, 0, 300]); await p.evaluate(() => { __T.hide = true; }); }
await run(60); s = await run(60); console.log('     ', JSON.stringify(s));
check(s.phase === 3 && s.salvos >= 100 && s.sides.every((x) => x.shield === 0), `at the end of phase 2 the shields are down: ${s.title} | ${s.lines.join(' | ')}`);
check(s.sides.every((x, i) => Math.abs(x.z - z0[i]) > 500), `the carriers have closed in: ${z0} -> ${s.sides.map((x) => x.z)}`);
// a big gun: your side's shots go through, the enemy's hurt it, the last one survives
r = await p.evaluate(() => { const c = __vrstar, S = c.battle.sides[1], g = S.guns, V = c.ship.position.constructor, h = S.h, P = c.player, out = { normal: new V() }; const tip = (x) => new V(x.at.x + 150 * x.at.k, x.at.y, x.at.z + 15 * x.at.k).applyQuaternion(h.quat).add(h.center);
  const solid0 = c.solids.contact(tip(g[0]), 6, out); g[0].hit(1e4, null, { source: c.fighters.all.find((f) => f.team === 'team2') }); const own = g[0].dead; for (const x of g) x.hit(1e4, null, { source: P }); const solid1 = c.solids.contact(tip(g[0]), 6, out); return { own, left: g.filter((x) => !x.dead).length, solid0, solid1 }; });
check(!r.own && r.left === 1 && r.solid0 && !r.solid1, `guns: only the enemy can break them, one always survives ${JSON.stringify(r)}`); await shot('guns-gone', [900, 250, -600, 1], [200, 0, 0]);
let mins = 0; while (mins++ < 14 && !(await p.evaluate(() => !!__T.over))) { await p.evaluate(() => __run(59, () => !!__T.over)); s = await run(1); console.log('     ', JSON.stringify(s)); }
await shot('end', [900, 500, 900, 1], [0, 0, 0]);
r = await p.evaluate(() => { __run(12); const c = __vrstar, h = c.carriers.list; return { over: __T.over, deaths: __T.deaths, byGuns: __T.byGuns || 0, salvos: __T.salvos, state: c.game.state, active: c.battle.active, back: h.map((x) => Math.round(x.center.z)), launches: c.fighters.all.filter((f) => f.active).reduce((a, f) => a + (f.stats.lane_dock || 0), 0), guns: c.targets.filter((t) => t.name === 'BIG GUN').length }; }); console.log('     ', JSON.stringify(r));
check((await p.evaluate(() => __T.cards.join())).startsWith('phase1,phase2,phase3'), `a card for each phase: ${await p.evaluate(() => __T.cards.join())}`);
check(r.over && ['win', 'lose'].includes(r.over.outcome), `one side wins: ${r.over && r.over.names}`); check(r.state === 'menu' && !r.active && r.back.join() === z0.join() && r.guns === 0, 'back in the lobby, the carriers back where they start');
// again: everything starts afresh, and other presets do not notice
r = await p.evaluate(() => { const c = __vrstar; __T.over = null; c.launchMission(); __run(2); const B = c.battle, o = { normal: c.ship.position.clone() }, g = B.sides[1].guns[0], h = B.sides[1].h, t = c.ship.position.clone().set(g.at.x + 150 * g.at.k, g.at.y, g.at.z + 15 * g.at.k).applyQuaternion(h.quat).add(h.center); return { phase: B.phase, stock: B.sides.map((s) => s.stock), hull: B.sides.map((s) => s.hull), barrel: c.solids.contact(t, 6, o) }; });
check(r.phase === 1 && r.stock.join() === '12,12' && r.barrel, `a second battle starts afresh, guns whole ${JSON.stringify(r)}`);
check(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
await b.close(); process.exit(bad ? 1 : 0);
