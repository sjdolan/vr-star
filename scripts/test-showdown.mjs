// The showdown at the end of a volume 8 campaign: your carrier against the Oratorio (src/run/oratorio.js, src/world/carrierBattle.js).
// node scripts/test-showdown.mjs [win lane lose early quit eject adrift single | odds]   (needs vite on :5199 or PORT, and PW_PATH; SHOTS = a folder for pictures)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS, want = process.argv.slice(2), part = (x) => !want.length || want.includes(x);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: out ? { width: 960, height: 540 } : { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e.stack || e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (out) await p.screenshot({ path: `${out}/showdown-${n}.png` }); };
const until = async (f, ms = 90000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f)) return true; await wait(50); } return false; };
if (want.includes('odds')) await p.addInitScript(() => {   // (a clock we can turn by hand)
  let now = performance.now(), q = [], id = 0; performance.now = () => now; window.requestAnimationFrame = (f) => { q.push(f); return ++id; };
  window.__step = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const r = q; q = []; for (const f of r) f(now); } }; window.__auto = setInterval(() => window.__step(4), 30);
});
await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby`); await ev(() => localStorage.clear()); await p.reload(); await until(() => window.__vrstar && window.__vrstar.runScreen); await wait(1500);
await ev(() => { window.__radio = []; window.__horns = 0; window.__vrstar.entities.on('foghorn', () => window.__horns++); window.__vrstar.entities.on('radio', (e) => window.__radio.push(e.speaker + ': ' + e.text)); });
// the last boss of a campaign, with the career as it would be; `win` = both bosses go down
async function finale({ met = 2, volume = 8, open = volume, mate = true, more = 0, standing = null } = {}) {
  await ev(({ met, volume, open, mate, more, standing }) => {
    const c = window.__vrstar, k = c.run.career; c.run.abandon(); localStorage.setItem('vrstar.career', JSON.stringify({ v: 1, xp: 0, starter: 'talon', volume, volumeOpen: open, oratorio: met })); k.reload();
    c.run.newRun(); const d = c.run.data; Object.assign(d, { story: [], pending: null, muster: false, sectorIdx: 3 }); window.__radio.length = 0; if (standing) Object.assign(d.standing, standing);
    d.carrier = { parts: ['engine', 'domes', 'guns'], extras: { stock: 1, domes: 1, refill: 1 } }; if (mate) c.run.addWingman({ name: 'TESTER', ship: 'talon', pilot: 'ace' }); for (let i = 0; i < more; i++) c.run.addWingman({ name: 'MATE' + i, ship: 'talon', pilot: 'ace' });
    c.CONFIG.run.bossHail.on = false; c.runScreen.show('map'); c.run.flyMission({ id: 'last', kind: 'boss', row: 3, col: 0, next: [] });
  }, { met, volume, open, mate, more, standing });
  await until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy && !window.__vrstar.arrival.active); await wait(300);
  await ev(() => { const c = window.__vrstar; window.__safe = setInterval(() => { if (!window.__mortal && c.player && !c.player.dead) c.player.protect = 9; }, 50); window.__mortal = false; });
}
const beat = () => ev(() => { const c = window.__vrstar; for (const f of c.objective.state.bosses) { f.lives = 1; c.objective.state.bosses.forEach((x) => { x.defenses.floor = 0; x.defenses.shield = 0; x.hit(99999, x.position.clone()); }); } });
const arrived = () => until(() => window.__vrstar.oratorio.here);
const results = () => until(() => window.__vrstar.game.state === 'run', 90000);
const after = () => ev(() => { const c = window.__vrstar; clearInterval(window.__safe); clearInterval(window.__fly); return { out: c.run.last && c.run.last.outcome, victory: c.run.last && c.run.last.victory, story: c.run.last && c.run.last.story, encore: c.run.last && c.run.last.encore, met: c.run.career.oratorio, louder: c.run.last.louder, locked: c.run.last.locked, open: c.run.career.volumeOpen, xp: c.run.last.xp.parts.map((x) => x[0]).join(), left: !!c.oratorio.hull, providers: c.solids.providers.length, sealed: c.battle.parts.sealed }; });
const look = () => ev(() => { const c = window.__vrstar, O = c.oratorio, mid = O.hull.center.clone().add(O.loop.center).multiplyScalar(0.5), t = c.ship.position; c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(t, mid, c.ship.up)); });
const joined = () => until(() => window.__vrstar.oratorio.fought && window.__vrstar.battle.active, 60000);
const state = () => ev(() => { const c = window.__vrstar, B = c.battle; return { phase: B.phase, sides: B.sides.map((s) => [s.stock, +s.hull.toFixed(2), s.domes.filter((d) => !d.dead).length]), ships: [1, 2].map((t) => c.ships.filter((s) => s.team === 'team' + t && !s.out && !s.held).length), match: c.match.phase, gate: c.departure.gate.visible }; });
const kill = () => ev(() => { const c = window.__vrstar; window.__mortal = true; c.CONFIG.eject.lastChance = 0; c.player.protect = 0; c.player.hit(99999, c.ship.position); });
const quick = () => ev(() => { const c = window.__vrstar; c.CONFIG.carrierBattle.salvos = 2; c.battle.plan.seconds = 1; });   // (the big guns need fewer salvos)
const wreck = (who) => ev(async (who) => { const c = window.__vrstar, s = c.battle.sides[who], by = { team: who ? 'team1' : 'team2', name: 'TEST' }; for (const d of s.domes) d.hit(1e6, d.position.clone(), { source: by }); await new Promise((r) => setTimeout(r, 1500)); s.reactor.hit(1e6, s.reactor.position.clone(), { source: by }); }, who);

if (part('win')) {
  console.log('--- the showdown, won');
  await finale({ standing: { authority: 3 } }); ok(await ev(() => window.__vrstar.oratorio.chapter() === 'showdown' && window.__vrstar.oratorio.final && !window.__vrstar.oratorio.loop.mesh.visible && !window.__vrstar.battle.active), 'both carriers are built, out of sight'); await beat();
  ok(await arrived(), 'the Oratorio jumps in'); ok(await until(() => window.__vrstar.oratorio.loop.mesh.visible, 30000), 'then the Loop Station'); await look(); await wait(2500); await look(); await wait(200); await shot('1-both');
  ok(await joined(), 'and the battle begins'); await look(); await wait(600); await shot('2-guns'); const s = await state();
  ok(s.phase === 1 && !s.gate && s.match === 'alive' && s.ships[0] >= 4 && s.ships[1] >= 3, 'no gate, both sides have ships: ' + JSON.stringify(s)); ok(await ev(() => window.__horns) === 2, 'two foghorns'); ok(await ev(() => window.__radio.some((x) => /Loop Station is here! The Authority/.test(x))), 'the help is announced when it is there');
  const d = await ev(() => { const O = window.__vrstar.oratorio; return [O.hull.center.distanceTo(O.loop.center), O.loop.center.clone().sub(O.hull.center).applyQuaternion(O.hull.invQuat).x]; }); ok(Math.abs(d[0] - 4400) < 60 && d[1] > 4300, 'far apart, face to face: ' + d.map(Math.round));
  await ev(() => { window.__gap = () => window.__vrstar.oratorio.hull.center.distanceTo(window.__vrstar.oratorio.loop.center); }); ok(await until(() => window.__vrstar.battle.phase === 2, 90000), 'they close in, and the big guns open fire'); const g = await ev(() => window.__gap()); ok(g > 3000 && g < 3250, 'in range: ' + Math.round(g) + ' m'); await look(); await wait(600); await shot('2b-fire');
  ok(await ev(() => ['getting into range', 'In range!'].every((x) => window.__radio.some((y) => y.includes(x)))), 'and you are told'); await quick(); ok(await until(() => window.__vrstar.battle.phase === 3, 60000), 'the shield falls'); ok(await ev(() => Math.abs(window.__gap() - 1600) < 5), 'side by side'); await look(); await wait(500); await shot('3-domes');
  const stock = await ev(() => window.__vrstar.battle.sides[0].stock); await kill(); ok(await until(() => window.__vrstar.player.dead, 5000), 'shot down'); ok(await until(() => window.__vrstar.match.phase === 'alive' && !window.__vrstar.player.dead, 30000), 'and you launch again');
  const near = await ev(() => { const c = window.__vrstar; return [Math.round(c.ship.position.distanceTo(c.oratorio.loop.center)), c.battle.sides[0].stock, c.run.mission.lost.size]; }); ok(near[0] < 1300 && near[1] === stock - 1 && near[2] === 0, 'from your own carrier, with one fighter fewer there, and no ship lost: ' + near); await ev(() => { window.__mortal = false; }); await wait(300); await shot('4-relaunch');
  await wreck(1); ok(await results(), 'the reactor goes, and it ends'); const r = await after(); await wait(1500); await shot('5-ending');
  ok(r.out === 'win' && r.victory && r.encore.beaten && r.story.join() === 'core_showdown' && /showdown/.test(r.xp) && !r.locked, 'the run is won ' + JSON.stringify(r)); ok(!r.left && await ev(() => !window.__vrstar.carriers && !window.__vrstar.battle.sides.length), 'and it is cleared away');
}
if (part('lane')) {   // the whole way between the two places has to be free of rocks
  await finale(); const r = await ev(() => { const c = window.__vrstar, O = c.oratorio, P = c.ship.position, j = (k) => (Math.random() - 0.5) * k, res = []; O.begin();
    for (let i = 0; i < 40; i++) { P.set(j(6000), Math.random() * 1400 - 300, j(6000)); c.ship.quaternion.setFromEuler(new c.ship.rotation.constructor(j(0.8), Math.random() * 6.28, 0)); const at = O.choose().clone(), v = P.clone(); let inside = 0; for (let k = 0; k < 500; k++) { v.set(Math.random() * 4400, j(700), j(2300)).add(at); if (c.solids.blocked(v, 0)) inside++; } res.push([Math.round(P.distanceTo(at)), Math.round(P.distanceTo(v.copy(at).setX(at.x + 4400))), inside]); }
    return [0, 1, 2].map((i) => res.map((x) => x[i]).sort((a, b) => a - b)).map((l) => [l[0], l[20], l[39]]); });
  ok(r[2][2] === 0 && r[0][0] > 1000 && r[1][0] > 500, 'metres from you to the Oratorio, to the Loop Station, rocks on the way (least, middle, most): ' + JSON.stringify(r)); await ev(() => { clearInterval(window.__safe); window.__vrstar.openMenu(null); }); await wait(300);
}
if (part('lose')) {
  console.log('--- lost'); await finale(); await beat(); await joined(); ok(await ev(() => window.__radio.some((x) => /and so is The Patch/.test(x))), 'nobody likes you: The Patch comes'); await quick(); await until(() => window.__vrstar.battle.phase === 3, 60000); await wreck(0);
  ok(await results(), 'your reactor goes'); const r = await after(); ok(r.out === 'lose' && !r.victory && !r.encore && !/showdown/.test(r.xp) && await ev(() => window.__vrstar.run.last.showdown && window.__vrstar.run.data.over), 'the run is lost ' + JSON.stringify(r)); await wait(800); await shot('6-lost');
}
if (part('early')) { await finale({ mate: false }); await beat(); await arrived(); await kill(); ok(await results(), 'shot down before the Loop Station is there'); const r = await after(); ok(r.out === 'lose', 'lost ' + JSON.stringify(r)); }
if (part('quit')) { await finale(); await beat(); await joined(); await ev(() => window.__vrstar.openMenu(null)); const r = await after(); ok(r.out !== 'win', 'you quit in the middle: no win ' + JSON.stringify(r)); await wait(300); }
if (part('eject')) {
  await finale(); await beat(); await joined(); await ev(() => { window.__mortal = true; window.__vrstar.player.protect = 0; window.__vrstar.eject.go(); }); ok(await until(() => window.__vrstar.player.adrift, 15000), 'you eject in the battle'); await ev(() => window.__vrstar.eject.forfeit()); ok(await until(() => window.__vrstar.match.phase === 'alive' && !window.__vrstar.player.dead && !window.__vrstar.player.adrift, 40000), 'and launch again from your carrier ' + JSON.stringify(await state())); await ev(() => window.__vrstar.openMenu(null)); await after(); await wait(300);
}
if (part('adrift')) {
  await finale(); await beat(); await arrived(); await ev(() => { window.__mortal = true; window.__vrstar.player.protect = 0; window.__vrstar.eject.go(); }); ok(await until(() => window.__vrstar.player.adrift, 15000), 'you ejected before the Loop Station came'); ok(await joined(), 'the battle begins all the same'); ok(await until(() => window.__vrstar.match.phase === 'alive' && !window.__vrstar.player.dead && !window.__vrstar.player.adrift, 40000), 'and you launch from it ' + JSON.stringify(await state())); await ev(() => window.__vrstar.openMenu(null)); await after(); await wait(300);
}
if (part('single')) {
  await ev(() => { const c = window.__vrstar; window.__single = null; c.entities.on('singleOver', (e) => { window.__single = e; }); c.run.startSingle({ kind: 'oratorio3', sector: 0, place: null, upgrades: 1, fleet: ['talon', 'talon', null, null, null, null] }, true); });
  await until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy); await ev(() => { const c = window.__vrstar; window.__mortal = false; window.__safe = setInterval(() => { if (!window.__mortal) c.player.protect = 9; }, 50); });
  ok(await joined(), 'SINGLE MISSION: straight to the showdown'); await quick(); await until(() => window.__vrstar.battle.phase === 3, 60000); await wreck(1); ok(await until(() => window.__single, 60000), 'and it ends ' + JSON.stringify(await ev(() => window.__single && [window.__single.outcome, window.__single.detail]))); ok(await ev(() => window.__single && window.__single.outcome === 'win'), 'won'); await ev(() => clearInterval(window.__safe));
}
if (want.includes('odds')) {   // how long it takes and who wins when you do nothing at all: MIN minutes of game at most, on a stepped clock
  await ev(() => { const c = window.__vrstar; c.entities.on('singleOver', (e) => { window.__single = e; }); window.__single = null; c.run.startSingle({ kind: 'oratorio3', sector: 0, place: null, upgrades: 1, fleet: ['talon', 'talon', null, null, null, null] }, true); });
  await until(() => window.__vrstar.game.state === 'playing' && !window.__vrstar.loading.busy); await joined();
  await ev(() => { const c = window.__vrstar; clearInterval(window.__auto); c.renderer.render = () => {}; c.rhythm.enabled = false; }); const t0 = Date.now(); let t = 0, last = ''; const log = [];
  while (!(await ev(() => window.__single)) && t < (+process.env.MIN || 9) * 60 && Date.now() - t0 < 240000) { await ev(() => window.__step(60 * 15)); t += 15; const s = await ev(() => { const B = window.__vrstar.battle; return B.sides.length ? { ph: B.phase, s: B.sides.map((s) => [s.stock, +s.hull.toFixed(2), s.domes.filter((d) => !d.dead).length, s.lost]) } : null; }); if (s) { last = s; log.push(`${t}s ${JSON.stringify(s)}`); } }
  console.log(log.filter((_, i) => i % 3 === 0).join('\n')); console.log('ODDS', t, 's', await ev(() => window.__single && window.__single.outcome), JSON.stringify(last));
}
ok(!errs.length, 'no errors ' + errs.slice(0, 4).join(' | ').slice(0, 1200));
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
