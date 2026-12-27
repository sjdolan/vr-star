// Each boss's trick (src/run/bossTricks.js), on a hand-cranked clock. Vite on :5199 (or URL=), PW_PATH.
// node scripts/test-boss-tricks.mjs [outdir for pictures]
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const fs = await import('fs'), out = process.argv[2] || '/tmp/boss-tricks'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
await p.goto(process.env.URL || 'http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(2000);
const ev = (f, a) => p.evaluate(f, a);
await ev(() => {
  const c = window.__vrstar, T = window.__t = { now: performance.now() / 1000, jam: [], press: 0, radio: [] };
  performance.now = () => T.now * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false;
  c.entities.on('jam', (e) => T.jam.push(e.on)); c.entities.on('jamPress', () => T.press++); c.entities.on('radio', (e) => T.radio.push(e.text));
  T.step = (dt = 1 / 60) => { const d = c.player.defenses; T.now += dt; c.elapsed += dt; d.shield = d.maxShield; d.hull = d.maxHull; c.match.update(dt); c.flight.update(dt, c.controls); c.entities.update(dt, c); };
  T.run = (secs) => { for (let s = 0; s < secs; s += 1 / 60) T.step(); };
  T.start = (sector, standing = 0) => {
    T.jam.length = T.radio.length = 0; T.press = 0; c.openMenu(null); c.run.newRun(); const d = c.run.data;
    d.sectorIdx = sector; d.standing = { authority: standing, syndicate: standing }; d.pending = null; d.story = []; c.controls.boost = false; c.controls.throttle = 0.3;
    c.run.startMission({ id: 't', kind: 'boss', row: 5, next: [] }); T.run(0.5);
  };
  T.jammer = () => c.bossTricks.jammers()[0];
  T.kill = (f) => { for (let i = 0; i < 40 && !f.dead; i++) f.hit(500, f.position, { source: c.player }); };
  T.boost = (secs) => { c.controls.boost = true; T.run(secs); const s = c.flight.state, r = { boosting: s.boosting, charge: s.boostCharge }; c.controls.boost = false; T.run(0.3); return r; };
});

let r = await ev(() => {
  const T = window.__t, c = window.__vrstar; T.start(0);
  const n = c.bossTricks.jammers().length, aims = c.objective.aims().map((a) => a.label); T.run(5); const held = T.boost(1);
  return { n, aims, held, jam: [...T.jam], press: T.press, radio: T.radio[0], foe: T.jammer().team !== c.player.team };
});
ok(r.n === 1 && r.foe && !r.held.boosting && r.held.charge === 1 && r.press === 1 && r.jam.join() === 'true' && r.aims.join() === 'JAMMER,BOSS' && /boost/.test(r.radio), `Fat Cat: the boost is dead while the jammer flies ${JSON.stringify(r)}`);
await ev(() => { const T = window.__t, c = window.__vrstar, j = T.jammer(); T.run(4); c.ship.position.copy(j.position); c.ship.position.z += 120; c.ship.position.y += 6; c.ship.quaternion.identity(); c.flight.state.vel.set(0, 0, 0); T.step(); T.step(); c.camera.rotation.set(0, 0, 0); c.ink.update(1, c.camera); });
fs.writeFileSync(`${out}/jammer.jpg`, Buffer.from((await ev(() => { const c = window.__vrstar; c.renderer.render(c.scene, c.camera); return c.renderer.domElement.toDataURL('image/jpeg', 0.9); })).split(',')[1], 'base64'));
r = await ev(() => { const T = window.__t, c = window.__vrstar; T.kill(T.jammer()); T.run(0.2); return { n: c.bossTricks.jammers().length, held: T.boost(1), jam: [...T.jam] }; });
ok(r.n === 0 && r.held.boosting && r.held.charge < 1 && r.jam.join() === 'true,false', `shot down: the boost is back ${JSON.stringify(r)}`);
r = await ev(() => {   // (every launch waits for the one before it and for room, so this takes a few minutes of game time)
  const T = window.__t, c = window.__vrstar, o = c.objective.state; for (const w of o.waves) w.at = o.t;
  for (let i = 0; i < 600 && !T.jammer() && !c.match.over; i++) { for (const f of c.ships) if (f !== c.player && !f.role && f.team !== c.player.team && !f.dead) T.kill(f); T.run(1); }
  return { second: T.jammer() && T.jammer().name, jammed: c.flight.state.boostJammed, jam: [...T.jam], t: Math.round(o.t) };
});
ok(/JAMMER 2$/.test(r.second) && r.jammed && r.jam.join() === 'true,false,true', `his second swarm brings another ${JSON.stringify(r)}`);
r = await ev(() => {
  const T = window.__t, c = window.__vrstar; c.openMenu(null); T.run(0.2); const menu = c.flight.state.boostJammed; let bad = 0, none = 0;
  for (let i = 0; i < 6; i++) {
    T.start(0, 5);
    const mine = c.fighters.all.filter((f) => f.role === 'jammer' && f.active && f.team === c.player.team).length, foes = c.fighters.all.filter((f) => f.active && !f.held && f.role !== 'boss' && f.team !== c.player.team).length;
    bad += mine + (c.bossTricks.jammers().length !== Math.min(1, foes)); none += !foes;
  }
  return { menu, bad, none };
});
ok(!r.menu && !r.bad, `gone after the fight; with a good standing it is only ever an escort still against you ${JSON.stringify(r)}`);
r = await ev(() => {
  const T = window.__t, c = window.__vrstar; T.start(0); const hull = T.jammer().defenses.maxHull; c.mix.setPreset('campaign', 0); T.start(0);
  const easy = { hull: T.jammer().defenses.maxHull, more: c.fighters.all.filter((f) => f.held && f.held.slot.role === 'jammer').length, share: c.mix.xp('campaign') }; c.mix.reset('campaign'); return { hull, easy };
});
ok(r.easy.share < 1 && r.easy.more === 0 && r.easy.hull < r.hull * 0.75, `an easier mix: a weaker jammer and no second one ${JSON.stringify(r)}`);
// THE MAGNIFICAT: the choir
r = await ev(() => {
  const T = window.__t, c = window.__vrstar; T.start(1); T.run(1);
  const b = c.objective.state.bosses[0], d = b.defenses, S = () => c.bossTricks.singers(), smack = (n) => { for (let i = 0; i < n; i++) { b.hit(10, b.position, { source: c.player }); c.entities.emit('hit', { target: b, heavy: true, grade: 'good' }); } return { shield: Math.round(100 * d.shield / d.maxShield), hull: Math.round(100 * d.hull / d.maxHull) }; };
  const cash = c.run.mission.money, out = { n: S().length, radio: T.radio.some((x) => /Sing, Descant/.test(x)), aims: c.objective.aims().map((a) => a.label), hint: c.bossTricks.hint(), three: smack(30), paid: c.run.mission.money - cash };
  T.run(3); out.fleet = c.ships.filter((f) => f !== c.player && f.team === c.player.team && !f.dead && f.focus).map((f) => f.focus.role);
  return out;
});
ok(r.n === 3 && r.radio && r.aims.join() === 'SINGER,BOSS' && /3 SINGERS/.test(r.hint) && r.three.shield === 100 && r.three.hull === 100 && r.paid === 0, `the Magnificat: nothing hurts it while three sing, and it pays nothing ${JSON.stringify(r)}`);
ok(r.fleet.length > 0 && r.fleet.every((x) => x === 'singer'), `your fleet goes for the singers ${r.fleet}`);
await ev(() => { const T = window.__t, c = window.__vrstar, b = c.objective.state.bosses[0]; T.run(4); c.ship.position.copy(b.position); c.ship.position.x += 330; c.ship.position.y += 50; c.ship.lookAt(c.ship.position.clone().multiplyScalar(2).sub(b.position)); T.step(); T.step(); c.camera.rotation.set(0, 0, 0); c.ink.update(1, c.camera); });
fs.writeFileSync(`${out}/choir.jpg`, Buffer.from((await ev(() => { const c = window.__vrstar; c.renderer.render(c.scene, c.camera); return c.renderer.domElement.toDataURL('image/jpeg', 0.9); })).split(',')[1], 'base64'));
r = await ev(() => {
  const T = window.__t, c = window.__vrstar, b = c.objective.state.bosses[0], d = b.defenses, got = [], smack = (n) => { for (let i = 0; i < n; i++) b.hit(10, b.position, { source: c.player }); return [Math.round(100 * d.shield / d.maxShield), d.hull < d.maxHull]; };
  while (c.bossTricks.singers().length) { T.kill(c.bossTricks.singers()[0]); T.run(0.1); got.push(c.bossTricks.singers().length ? smack(40) : [0, false]); }
  const pays = !b.noPay, open = smack(12); return { got, open, pays, floor: d.floor };
});
ok(r.got[0].join() === '67,false' && r.got[1].join() === '33,false' && r.open[1] && r.pays && r.floor === 0, `each singer down weakens the shield; with nobody left the hull can be hurt ${JSON.stringify(r)}`);
// THE MAESTOSO: the volley. You hang 380 m off its flank while everybody else is taken out of the fight.
await ev(() => {
  const T = window.__t, c = window.__vrstar, V3 = c.ship.position.constructor;
  T.steps = []; c.entities.on('volley', (e) => T.steps.push(e.step)); T.took = 0; const hit = c.player.hit; c.player.hit = (d, ...a) => { T.took += d; return hit.call(c.player, d, ...a); };
  T.flank = () => {
    T.start(2); T.boss = c.objective.state.bosses[0]; for (const f of c.fighters.all) if (f !== T.boss && f.active && !f.held) { f.vanish(); f.out = true; }
    T.hold();
  };
  T.hold = () => { const b = T.boss, st = c.flight.state; c.ship.position.copy(b.position).add(new V3(380, 40, 0).applyQuaternion(b.quaternion)); c.ship.quaternion.copy(b.quaternion); st.vel.set(0, 0, 0); st.nudge.set(0, 0, 0); st.impulse.set(0, 0, 0); c.controls.throttle = 0.4; };
  T.phase = () => (T.boss.volley || {}).phase;
  T.until = (test, most = 60, each) => { let t = 0; while (!test() && t < most) { if (each) each(); T.step(); t += 1 / 60; } return t; };
  // one whole round, with or without a dodge as they fire -> { shots in each phase, damage you took from the volley }
  T.round = (dodge) => {
    const out = { free: 0, count: 0, fire: 0, reload: 0 }, seen = [], on = (e) => {}; T.until(() => T.phase() === 'count', 60, T.hold); T.until(() => T.phase() === 'free'); T.until(() => T.phase() === 'count', 60, T.hold);
    T.steps.length = 0; let last = T.boss.stats.turretShots || 0;
    const go = (each) => { const ph = T.phase(); if (each) each(); T.step(); const n = T.boss.stats.turretShots || 0; out[ph] += n - last; last = n; if (seen[seen.length - 1] !== ph) seen.push(ph); };
    while (T.phase() === 'count') go(T.steps.length < 4 ? T.hold : null);
    T.took = 0; if (dodge) c.controls.thrustY = 1; for (let i = 0; i < 100; i++) go(); c.controls.thrustY = 0; const took = T.took;
    let panel = c.bossTricks.hint(); const h = T.boss.defenses.hull + T.boss.defenses.shield; T.boss.hit(4, T.boss.position, { source: c.player }); const hurt = h - T.boss.defenses.hull - T.boss.defenses.shield;
    return { out, seen, steps: [...T.steps], took: Math.round(took * 10) / 10, panel, hurt, phase: T.phase() };
  };
  T.flank();
});
r = await ev(() => { const T = window.__t; return { stay: T.round(false), call: T.radio.some((x) => /my count/.test(x)) }; });
ok(r.call && r.stay.steps.join() === '1,2,3,4' && r.stay.out.count === 0 && r.stay.out.fire >= 4 && r.stay.out.reload === 0 && r.stay.took > 5, `the Maestoso counts, holds its fire, then fires everything at once ${JSON.stringify(r)}`);
ok(r.stay.phase === 'reload' && Math.abs(r.stay.hurt - 6) < 0.01 && /EMPTY/.test(r.stay.panel), 'and takes half as much damage again while it reloads');
r = await ev(() => { const T = window.__t, a = [], b = []; for (let i = 0; i < 3; i++) { b.push(T.round(true).took); a.push(T.round(false).took); } return { dodged: b, stayed: a }; });
const mid = (l) => [...l].sort((x, y) => x - y)[1];   // (the middle one: a round also counts a stray hit from something else)
ok(mid(r.dodged) < 0.4 * mid(r.stayed), `a thruster dodge on beat 1 saves you most of it ${JSON.stringify(r)}`);
for (const [step, name] of [[2, 'count'], [4, 'dodge']]) {
  await ev((step) => { const T = window.__t, c = window.__vrstar; T.until(() => T.phase() === 'free'); T.until(() => T.phase() === 'count', 60, T.hold); T.steps.length = 0; T.until(() => T.steps.includes(step), 20, step === 4 ? T.hold : null); T.hold(); c.ship.lookAt(c.ship.position.clone().multiplyScalar(2).sub(T.boss.position)); T.step(); T.step(); T.step(); c.camera.rotation.set(0, 0, 0); c.ink.update(1, c.camera); }, step);
  fs.writeFileSync(`${out}/volley-${name}.jpg`, Buffer.from((await ev(() => { const c = window.__vrstar; c.renderer.render(c.scene, c.camera); return c.renderer.domElement.toDataURL('image/jpeg', 0.9); })).split(',')[1], 'base64'));
}
r = await ev(() => { const T = window.__t, c = window.__vrstar; T.kill(T.boss); T.run(0.2); const after = c.bossTricks.hint() + (T.boss.volley ? 'still' : ''); T.start(1); return { after, other: !!c.objective.state.bosses[0].volley }; });
ok(!r.after && !r.other, `over when the ship is gone, and only his ship does it ${JSON.stringify(r)}`);
// THE PRECENTOR steals the music. (No sound here, so the song itself is only checked by the calls to mute.)
await ev(() => {
  const T = window.__t, c = window.__vrstar, R = c.rhythm; T.mutes = []; T.sil = []; const mute = R.mute, blind = R.blindfold;
  R.mute = (on) => { T.mutes.push(on); mute.call(R, on); }; R.blindfold = (on) => { T.blind = on; blind.call(R, on); };
  c.entities.on('silence', (e) => T.sil.push(e.on ? 'gone' : e.won ? 'won' : 'back'));
  T.beat = () => { const k = R.clock(); return (k.m - k.t0) / k.spb; };
  T.shot = () => c.entities.emit('rhythmShot', { grade: 'perfect', half: false });
  T.core = () => { T.start(3); for (const f of c.fighters.all) if (f.active && !f.held && f.role !== 'boss' && f.team !== c.player.team) { f.vanish(); f.out = true; } T.mutes.length = T.sil.length = 0; };
  T.gone = () => T.until(() => T.blind && T.sil[T.sil.length - 1] === 'gone', 90);
  T.core();
});
r = await ev(() => { const T = window.__t, c = window.__vrstar; T.gone(); const from = T.beat(), hint = c.bossTricks.hint(); T.until(() => T.sil.includes('back'), 30); return { bars: (T.beat() - from) / 4, hint, sil: [...T.sil], blind: T.blind, last: T.mutes[T.mutes.length - 1], volley: !!c.objective.state.bosses[0].volley, said: T.radio.filter((x) => /noise|no song/.test(x)).length }; });
ok(Math.abs(r.bars - 4) < 0.1 && r.hint === '3 PERFECTS' && !r.blind && r.last === false && !r.volley && r.said === 2, `the Core: the music goes for four bars and comes back by itself ${JSON.stringify(r)}`);
r = await ev(() => {
  const T = window.__t, c = window.__vrstar, b = c.objective.state.bosses[0]; T.sil.length = 0; T.gone(); T.run(0.5); T.shot(); T.run(0.1); const hint = c.bossTricks.hint(); T.shot(); T.shot(); T.run(0.1);
  const h = () => b.defenses.hull + b.defenses.shield, h0 = h(); b.hit(4, b.position, { source: c.player }); const hurt = h0 - h(), n = b.stats.turretShots || 0, from = T.beat(), stunned = c.bossTricks.hint(); T.until(() => !b.volley, 30);
  return { hint, hurt, stunned, bars: (T.beat() - from) / 4, shots: (b.stats.turretShots || 0) - n, sil: [...T.sil], blind: T.blind };
});
ok(r.hint === '2 PERFECTS' && r.sil.join() === 'gone,won' && !r.blind && Math.abs(r.hurt - 6) < 0.01 && r.stunned === 'STUNNED!' && r.shots === 0 && r.bars > 1.9 && r.bars < 3.1, `three PERFECTs bring it back and stun the flagship ${JSON.stringify(r)}`);
await ev(() => { const T = window.__t, c = window.__vrstar, b = c.objective.state.bosses[0]; T.sil.length = 0; T.gone(); T.run(1); c.ship.position.copy(b.position); c.ship.position.x += 400; c.ship.position.y += 60; c.ship.lookAt(c.ship.position.clone().multiplyScalar(2).sub(b.position)); T.step(); T.step(); c.camera.rotation.set(0, 0, 0); c.ink.update(1, c.camera); });
fs.writeFileSync(`${out}/silence.jpg`, Buffer.from((await ev(() => { const c = window.__vrstar; c.renderer.render(c.scene, c.camera); return c.renderer.domElement.toDataURL('image/jpeg', 0.9); })).split(',')[1], 'base64'));
r = await ev(() => { const T = window.__t, c = window.__vrstar; T.kill(c.objective.state.bosses[1]); T.run(0.2); const still = T.blind; T.kill(c.objective.state.bosses[0]); T.run(0.2); const after = { still, blind: T.blind, last: T.mutes[T.mutes.length - 1], hint: c.bossTricks.hint() }; T.sil.length = 0; T.run(50); return { after, sil: [...T.sil] }; });
ok(r.after.still && !r.after.blind && r.after.last === false && !/PERFECT/.test(r.after.hint) && !r.sil.length, `the Precentor down changes nothing; the flagship down mid-silence gives the music back for good ${JSON.stringify(r)}`);
r = await ev(() => { const T = window.__t, c = window.__vrstar; T.core(); T.gone(); c.openMenu(null); T.run(0.2); return { blind: T.blind, last: T.mutes[T.mutes.length - 1] }; });
ok(!r.blind, `leaving the fight gives it back too ${JSON.stringify(r)}`);
r = await ev(() => { const T = window.__t; return [1, 2, 3].map((s) => { T.start(s); return T.boost(0.5).boosting; }); });
ok(r.every(Boolean), `the other bosses do not jam ${r}`);
ok(!errs.length, 'no errors ' + errs.slice(0, 3));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
