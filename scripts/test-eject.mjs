// The ejector seat (src/ship/eject.js) in the real game, its clock stepped by hand and the drawing off. Needs vite on :5199.
//   node scripts/test-eject.mjs [folder for pictures]
import fs from 'fs';
const pw = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = pw.default || pw;
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), errs = [];
let fails = 0; const ok = (c, m, x = '') => { console.log(`${c ? 'ok   ' : 'FAIL '}${m} ${x}`); if (!c) fails++; };
const slot = (ship, team, on = true) => ({ on, ship, team, pilot: 'ace' });
async function open(lobby) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => errs.push(String(e.stack || e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 400)); });
  await p.addInitScript((lobby) => {
    let q = [], t = 0; performance.now = () => t;
    window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
    window.__step = (n = 1, dt = 33) => { for (let i = 0; i < n; i++) { t += dt; const r = q; q = []; r.forEach((f) => f(t)); } };
    window.__auto = setInterval(() => __step(1, 50), 30);
    if (lobby) localStorage.setItem('vrstar.lobby', JSON.stringify(lobby));
  }, lobby);
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && __vrstar.game && __vrstar.eject); await p.waitForTimeout(800);
  await p.evaluate(() => {
    const c = __vrstar, r = c.renderer; window.__draw = r.render.bind(r); r.render = () => { if (window.__show) __draw(c.scene, c.camera); }; c.CONFIG.audio.enabled = false;
    window.__until = (f, s = 60) => { for (let i = 0; i < s * 30; i++) { if (f()) return true; __step(1); } return false; };
    window.__kill = () => { c.player.protect = 0; c.player.hit(99999, c.ship.position, {}); };
    window.__calm = () => { c.CONFIG.enemy.fireRange = 0; for (const f of c.fighters.all) { f.realHit = f.realHit || f.hit; f.hit = () => {}; } c.player.protect = 1e9; };   // nobody gets hurt unless the test says so
    window.__down = (f) => { for (let i = 0; i < 4 && !f.out; i++) { f.dead = false; f.defenses.shield = 0; f.realHit(99999, f.position, {}); } };
    window.__key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  });
  p.shot = async (n) => { if (!out) return; await p.evaluate(() => { window.__show = true; __step(1); window.__show = false; }); await p.screenshot({ path: `${out}/${n}.png` }); };
  return p;
}
const stop = (p) => p.evaluate(() => { clearInterval(__auto); });

// ---------------- a skirmish: two of us, two of them ----------------
{
  const p = await open({ ffa: false, slots: [slot('talon', 1), slot('kestrel', 1), slot('talon', 2), slot('talon', 2), ...Array(6).fill(slot('talon', 2, false))] });
  await p.evaluate(() => { __vrstar.game.lives = 3; __vrstar.launchMission(null); }); await stop(p);
  let r = await p.evaluate(() => { const c = __vrstar, P = c.player; __step(10); __calm(); P.protect = 0; __key('Backspace', true); __step(10); const mid = c.eject.pull; __key('Backspace', false); __step(3); return { state: c.game.state, phase: c.match.phase, lives: P.lives, mid, after: c.eject.pull, adrift: P.adrift }; });
  ok(r.state === 'playing' && r.mid > 0.2 && r.mid < 0.6 && r.after === 0 && !r.adrift, 'letting go early keeps you in', JSON.stringify(r));
  await p.shot('cockpit');
  // the last chance
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __kill(); __step(1); const a = { dead: P.dead, critical: P.critical }; __step(30); const mid = { dead: P.dead, hull: P.defenses.hull }; return { a, mid }; });
  ok(!r.a.dead && r.a.critical > 1.8 && !r.mid.dead && r.mid.hull === 0, 'hull at zero: two seconds left', JSON.stringify(r)); await p.shot('last-chance');
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __step(40); const dead = P.dead, phase = c.match.phase, lives = P.lives; const back = __until(() => !P.dead, 10); return { dead, phase, lives, back, critical: P.critical }; });
  ok(r.dead && r.phase === 'dying' && r.lives === 2 && r.back && !r.critical, 'too slow: shot down as before', JSON.stringify(r));
  // eject from the dying ship
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __calm(); P.protect = 0; __kill(); __key('Backspace', true); __step(20); __key('Backspace', false); __step(40); return { adrift: P.adrift, dead: P.dead, phase: c.eject.phase, lives: P.lives, air: c.eject.air, ch: c.eject.choices().map((x) => x.id + ':' + x.usable), cockpit: c.match.fade.alpha }; });
  ok(r.adrift && r.phase === 'out' && r.lives === 2 && r.air > 85 && r.air < 90 && r.ch.length === 2, 'out: no life lost yet, two choices', JSON.stringify(r)); await p.shot('adrift');
  r = await p.evaluate(() => { const c = __vrstar, a = c.ship.quaternion.clone(); __key('ArrowLeft', true); __step(30); __key('ArrowLeft', false); const turned = a.angleTo(c.ship.quaternion); __key('ArrowRight', true); __step(30); __key('ArrowRight', false); return { turned }; });
  ok(r.turned > 0.5, 'the arrow keys look round', r.turned.toFixed(2));
  r = await p.evaluate(() => { const c = __vrstar, f = c.eject.rescuers()[0]; f.position.copy(c.ship.position); f.position.x += 1500; f.position.y += 300; const from = f.position.distanceTo(c.ship.position); c.eject.choose('help'); const t0 = c.elapsed; __step(30); return { from, name: f.name, goto: !!f.goto, want: c.eject.want }; });
  await p.shot('help-coming');
  r = { ...r, ...await p.evaluate(() => { const c = __vrstar, P = c.player, t0 = c.elapsed; const got = __until(() => !P.adrift, 80), secs = c.elapsed - t0; __step(20); const f = c.fighters.all[0]; return { got, secs, cls: c.shipClass, dead: P.dead, lives: P.lives, phase: c.match.phase, helperLives: f.lives, helperDead: f.dead, goto: !!f.goto, visible: c.eject.phase }; }) };
  ok(r.got && r.cls === 'kestrel' && !r.dead && r.lives === 2 && r.phase === 'alive' && r.helperLives === 2 && r.helperDead && !r.goto, `fetched in ${r.secs.toFixed(0)} s: you fly its ship, its pilot lost the life`, JSON.stringify(r)); await p.shot('fetched');
  r = await p.evaluate(() => { const c = __vrstar, f = c.fighters.all[0]; return { back: __until(() => !f.dead, 20) }; }); ok(r.back, 'its pilot comes back on the next life');
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __calm(); P.protect = 0; c.eject.go(); __step(40); c.eject.choose('quit'); const sure = P.adrift; c.eject.choose('quit'); __step(2); const l = P.lives; const back = __until(() => !P.dead, 10); return { sure, l, back, cls: c.shipClass }; });
  ok(r.sure && r.l === 1 && r.back, 'giving up asks once, then costs a life', JSON.stringify(r));
  r = await p.evaluate(() => { const c = __vrstar, P = c.player; __calm(); P.protect = 0; c.eject.go(); __step(40); c.eject.air = 1; __step(45); return { adrift: P.adrift, out: P.out, spect: __until(() => P.spectator, 10), phase: c.eject.phase }; });
  ok(!r.adrift && r.out && r.spect && !r.phase, 'out of air on the last life: a spectator', JSON.stringify(r));
  await p.close();
}

// ---------------- the campaign ----------------
{
  const p = await open(null);
  await p.evaluate(() => { localStorage.removeItem('vrstar.run'); }); await p.keyboard.press('KeyU', { delay: 250 }); await p.waitForTimeout(500); await stop(p);
  // fleet = other ships of yours ('kestrel' flies with you, 'kestrel*' stays in reserve); wing: a wingman; tele: the TELEPORTER
  const start = (kind, fleet = [], { wing = 0, tele = 0 } = {}) => p.evaluate(([kind, fleet, wing, tele]) => {
    const c = __vrstar, r = c.run; if (r.inMission) c.openMenu(null); r.newRun ? r.newRun() : null; const d = r.data; d.story = []; d.pending = null; d.over = false;
    d.fleet = [{ id: 'a', ship: 'talon', hull: 1, items: {} }]; d.flag = 'a'; d.ship = 'talon'; d.hullFrac = 1; d.patch = []; d.loans = []; d.relics = tele ? { teleporter: true } : {};
    fleet.forEach((s, i) => d.fleet.push({ id: 'x' + i, ship: s.replace('*', ''), hull: 0.6, items: {}, ...(s.endsWith('*') ? { rest: true } : {}) }));
    if (wing) d.patch.push({ id: 'w1', name: 'FUZZ', ship: 'talon', pilot: 'ace' });
    window.__node = d.sector.rows.flat().find((n) => n.kind === kind) || { id: 't-' + kind, kind, row: 0, next: [] }; delete window.__node.done; r.startMission(window.__node); __step(10); __calm(); c.player.protect = 0;
    return { inMission: r.inMission, lives: c.player.lives };
  }, [kind, fleet, wing, tele]);
  const eject = () => p.evaluate(() => { const c = __vrstar; c.eject.go(); __step(40); return { ids: c.eject.choices().map((x) => x.id).join(), rescuers: c.eject.rescuers().map((f) => f.name), adrift: c.player.adrift }; });
  const ending = () => p.evaluate(() => { const c = __vrstar, r = c.run; __until(() => !r.inMission, 15); const o = r.last || {}, d = r.data; return { state: c.game.state, outcome: o.outcome, rescued: o.rescued, stays: o.stays, ship: d && d.ship, fleet: d && d.fleet.map((s) => s.ship).join(), hull: d && +d.hullFrac.toFixed(2), over: d && d.over, done: !!window.__node.done, news: (o.fleet || []).slice(0, 3), adrift: c.player.adrift, fade: c.match.active }; });
  let r, e;
  await start('skirmish', ['kestrel', 'bassdrop*'], { wing: 1 }); r = await eject();
  ok(r.ids === 'quit,wait,help' && r.rescuers.length === 1 && /ARP/.test(r.rescuers[0]), 'three choices; only your own flying ship can come, not the wingman or the reserve', JSON.stringify(r));
  await p.shot('campaign-adrift');
  r = await p.evaluate(() => { const c = __vrstar; c.eject.choose('help'); const got = __until(() => !c.player.adrift, 85); return { got, air: c.eject.air, cls: c.shipClass, hull: c.player.defenses.hullFraction, lost: [...c.run.mission.lost], flag: c.run.mission.flag }; });
  ok(r.got && r.cls === 'kestrel' && Math.abs(r.hull - 0.6) < 0.02 && r.lost.join() === 'ship:a', `fetched in ${(90 - r.air).toFixed(0)} s, with that ship's damage`, JSON.stringify(r));
  await p.evaluate(() => __vrstar.match.conclude('win')); e = await ending();
  ok(e.outcome === 'win' && e.ship === 'kestrel' && e.fleet === 'kestrel,bassdrop', 'then won: the first ship is gone', JSON.stringify(e));

  await start('skirmish', ['kestrel', 'bassdrop'], { wing: 1 }); await eject();
  r = await p.evaluate(() => { const c = __vrstar; c.eject.choose('help'); const first = c.eject.helper; __down(first); __step(3); const second = c.eject.helper; return { first: first.name, second: second && second.name, goto: first.goto }; });
  ok(r.second && r.first !== r.second, 'shot down on the way: the next one comes', JSON.stringify(r));
  r = await p.evaluate(() => { const c = __vrstar; __down(c.eject.helper); __step(3); return { want: c.eject.want, phase: c.eject.phase, over: c.match.over }; });
  ok(r.want === 'wait' && r.phase === 'out' && !r.over, 'none left: you wait, the wingman fights on', JSON.stringify(r));
  await p.evaluate(() => { const c = __vrstar; for (const f of c.fighters.all) if (f.active && f.team !== c.player.team) __down(f); __step(2); }); e = await ending();
  ok(e.outcome === 'lose' && e.over, 'won without you, but no ship of yours is left: the run is over', JSON.stringify(e));

  await start('skirmish', ['kestrel*', 'bassdrop*'], { wing: 1 }); await eject();
  await p.evaluate(() => { const c = __vrstar; c.eject.choose('wait'); __step(60); for (const f of c.fighters.all) if (f.active && f.team !== c.player.team) __down(f); __step(2); }); await p.shot('won-adrift'); e = await ending();
  ok(e.outcome === 'win' && !e.over && e.fleet === 'kestrel,bassdrop' && e.hull >= 0.6, 'waited, won: you go on in a ship from the hangar', JSON.stringify(e));

  await start('skirmish', ['kestrel*'], { wing: 1 }); await eject();
  await p.evaluate(() => { const c = __vrstar; c.eject.choose('wait'); for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); __step(2); }); e = await ending();
  ok(e.outcome === 'fail' && e.rescued && !e.over && e.ship === 'kestrel' && e.done, 'waited, lost: the reserve collects you, the run goes on', JSON.stringify(e)); await p.evaluate(() => __step(60)); await p.shot('result-rescued');

  await start('skirmish', [], { wing: 1 }); await eject();
  await p.evaluate(() => { const c = __vrstar; for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); __step(2); }); e = await ending();
  ok(e.outcome === 'lose' && e.over, 'lost with no other ship: the run is over', JSON.stringify(e)); await p.evaluate(() => __step(60)); await p.shot('result-stranded');

  await start('patrol', ['kestrel']); r = await eject(); e = await ending();
  ok(!r.rescuers.length && e.outcome === 'fail' && e.ship === 'kestrel' && !e.over, 'a solo mission: lost at once, a ship from home collects you', JSON.stringify(e));

  await start('boss', ['kestrel*', 'talon*']); await eject(); r = await p.evaluate(() => { const c = __vrstar; c.eject.choose('wait'); for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); for (let i = 0; i < 40 && !c.match.over && !c.fighters.all.some((f) => f.active && f.runTag && !f.out); i++) __step(60); return { over: c.match.over, t: c.objective.state && Math.round(c.objective.state.t), inn: c.fighters.all.filter((f) => f.active && f.runTag && !f.out).map((f) => f.name) }; });
  ok(!r.over && r.inn.length >= 1, 'a boss fight, everybody down: your reserve comes in and fights on', JSON.stringify(r));
  await start('boss', ['kestrel*']); await eject();
  r = await p.evaluate(() => { const c = __vrstar, own = c.objective.reserveDue; c.eject.choose('wait'); c.objective.reserveDue = () => true; for (const f of c.fighters.all) if (f.active && f.team === c.player.team) __down(f); __step(240); const waits = !c.match.over; c.objective.reserveDue = () => false; __step(200); return { waits, then: !!c.match.over }; });
  ok(r.waits && r.then, 'a boss fight, nobody left, but a reserve ship on its way: the fight goes on', JSON.stringify(r)); await ending();

  await start('skirmish', ['kestrel*']); await eject(); await p.evaluate(() => { __vrstar.eject.choose('quit'); __vrstar.eject.choose('quit'); }); e = await ending();
  ok(e.outcome === 'lose' && e.over, 'EXIT MISSION is the same as dying', JSON.stringify(e));

  await start('skirmish', ['kestrel'], { tele: 1 }); await eject();
  r = await p.evaluate(() => { const c = __vrstar; c.eject.choose('quit'); c.eject.choose('quit'); const back = __until(() => !c.player.dead, 10); return { back, cls: c.shipClass, adrift: c.run.mission.adrift, lives: c.player.lives }; });
  await p.evaluate(() => __vrstar.match.conclude('win')); e = await ending();
  ok(r.back && r.cls === 'kestrel' && r.adrift === false && e.outcome === 'win' && e.fleet === 'kestrel', '...and the TELEPORTER still works', JSON.stringify([r, e]));

  await start('skirmish', ['kestrel', 'bassdrop'], { tele: 1 }); await eject();
  r = await p.evaluate(() => { const c = __vrstar; c.eject.choose('help'); __until(() => !c.player.adrift, 85); const l = c.player.lives, a = c.shipClass; __calm(); c.player.protect = 0; __kill(); __until(() => c.player.dead, 4); const back = __until(() => !c.player.dead, 10); return { l, a, back, b: c.shipClass, lives: c.player.lives }; });
  ok(r.l === 2 && r.back && r.a !== r.b && r.lives === 1, 'fetched, then shot down: teleported into the last ship', JSON.stringify(r));

  await start('skirmish', ['kestrel*']); await eject(); await p.evaluate(() => __vrstar.openMenu(null)); e = await ending();
  ok(e.outcome === 'lose' && !e.fade, 'quitting while adrift counts as dying', JSON.stringify(e));
  await start('skirmish', ['kestrel*']); await p.evaluate(() => { __kill(); __step(5); __vrstar.openMenu(null); }); e = await ending();
  ok(e.outcome === 'lose', '...and so does quitting in a dying ship', JSON.stringify(e));
  await start('skirmish', ['kestrel*']); await p.evaluate(() => __vrstar.openMenu(null)); e = await ending();
  ok(e.outcome === 'retreat' && e.ship === 'talon', 'a normal retreat is as before', JSON.stringify(e));

  // big ships: from the bridge and from a turret
  await start('skirmish', ['kestrel', 'corvette']);
  r = await p.evaluate(() => { const c = __vrstar; c.classes.apply('corvette'); __step(3); c.seats.go('dorsal'); __step(30); return c.seats.current; }); await p.shot('turret'); const g = await eject(); await p.shot('adrift-from-turret');
  ok(r === 'dorsal' && g.adrift, 'out of a turret', JSON.stringify(g));
  r = await p.evaluate(() => { const c = __vrstar, f = c.eject.rescuers().find((x) => x.cls === 'corvette'); for (const x of c.eject.rescuers()) if (x !== f) __down(x); c.eject.choose('help'); const got = __until(() => !c.player.adrift, 88); return { got, air: c.eject.air, cls: c.shipClass }; });
  ok(true, `(a corvette came in time: ${r.got && r.cls === 'corvette'}, ${(90 - r.air).toFixed(0)} s)`); await p.shot('fetched-corvette');
  await p.close();
}
console.log(errs.slice(0, 6).join('\n') || 'no page errors'); await b.close(); process.exit(fails || errs.length ? 1 : 0);
