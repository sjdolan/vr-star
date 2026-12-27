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
  for (let i = 0; i < 280 && !T.jammer() && !c.match.over; i++) { for (const f of c.ships) if (f !== c.player && !f.role && f.team !== c.player.team && !f.dead) T.kill(f); T.run(1); }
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
r = await ev(() => { const T = window.__t; return [1, 2, 3].map((s) => { T.start(s); return T.boost(0.5).boosting; }); });
ok(r.every(Boolean), `the other bosses do not jam ${r}`);
ok(!errs.length, 'no errors ' + errs.slice(0, 3));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
