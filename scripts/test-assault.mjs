// Phase 8 hardpoints (src/run/assault.js): node scripts/test-assault.mjs [orbit ice ring dyson blast]   (needs vite on :5199 and PW_PATH)
// On each station: the parts sit on the hull and can be hit from outside, the stages open one after the other, and the way out.
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const out = process.env.SHOTS || '/tmp/shots';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e) + (e.stack || '').split('\n')[1]));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), shot = (n) => p.screenshot({ path: `${out}/assault-${n}.png` });
const until = async (f, a, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a)) return true; await wait(200); } return false; };
await p.goto('http://127.0.0.1:5199/?lobby&once'); await ev(() => localStorage.clear()); await p.reload(); await wait(3500);
const launch = async (map, sec = 1) => {
  await ev(([map, sec]) => { const c = window.__vrstar; c.run.newRun(); c.run.data.sectorIdx = sec; c.run.placeOf = () => map; c.run.startMission({ id: 't', kind: 'hardpoints', row: 2, col: 0, next: [] }); }, [map, sec]);
  await until(() => window.__vrstar.game.state === 'playing' && window.__vrstar.match.active && window.__vrstar.objective.state);
  await ev(() => { window.__vrstar.player.hit = () => {}; }); await wait(1200);
};
const look = (role) => ev((role) => {   // every live part of this kind: on the hull, with a clear line from 200 m straight out
  const c = window.__vrstar, st = c.objective.state.st.mesh.position;
  return c.fighters.all.filter((f) => f.active && !f.held && !f.dead && f.role === role).map((f) => { const n = f.position.clone().set(0, 1, 0).applyQuaternion(f.quaternion), o = f.position.clone().addScaledVector(n, 200); return { d: Math.round(f.position.distanceTo(st)), clear: c.solids.segmentHit(o, f.position, null) < 0, foot: c.solids.segmentHit(f.position, f.position.clone().addScaledVector(n, -20), null) >= 0, hull: Math.round(f.defenses.maxHull), alt: c.planet ? Math.round(c.planet.altitude(f.position)) : 0 }; });
}, role);
const kill = (role) => ev((role) => { const c = window.__vrstar; for (const f of c.fighters.all) if (f.active && !f.held && !f.dead && f.role === role) for (let i = 0; i < 4 && !f.dead; i++) f.hit(99999, f.position, { source: c.player }); }, role);
const state = () => ev(() => { const c = window.__vrstar, o = c.objective.state; return { stage: o && o.stage, over: c.match.over, up: c.fighters.all.filter((f) => f.active && !f.held && !f.dead && f.team !== c.player.team && !f.mount).length, money: Math.round(c.run.mission ? c.run.mission.money : 0) }; });
const face = (role, dist) => ev(([role, dist]) => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.active && !x.held && !x.dead && x.role === role), n = f.position.clone().set(0, 1, 0).applyQuaternion(f.quaternion), s = c.ship; s.position.copy(f.position).addScaledVector(n, dist); const m = s.matrix.clone().lookAt(s.position, f.position, n.clone().set(0, 1, 0.01)); s.quaternion.setFromRotationMatrix(m); }, [role, dist]);

const want = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
for (const map of ['orbit', 'ice', 'ring', 'dyson']) {
  if (!on(map)) continue;
  await launch(map); await shot(map);
  const g = await look('gen'), u = await look('gun');
  ok(g.length === 3 && u.length === 2 && [...g, ...u].every((x) => x.clear && x.foot), `${map}: 3 generators and 2 batteries on the hull ` + JSON.stringify([g, u]));
  await face('gen', 110); await wait(500); await shot(map + '-gen'); await face('gun', 70); await wait(400); await shot(map + '-gun');
  await kill('gen'); await wait(600); let s = await state(); const w = await look('vent');
  ok(s.stage === 'vents' && w.length === 2 && w.every((x) => x.clear && x.foot) && s.up >= 3, `${map}: the weak points open, more fighters come ` + JSON.stringify([s, w]));
  await face('vent', 100); await wait(500); await shot(map + '-vent');
  await kill('vent'); await wait(600); s = await state(); const c = await look('core'); ok(s.stage === 'core' && c.length === 1 && (map === 'orbit' ? c[0].d < 3 : c[0].clear), `${map}: the core opens ` + JSON.stringify(c));
  if (map === 'orbit') {
    await ev(() => { const c = window.__vrstar, st = c.objective.state.st, z = c.ship.position.clone().set(0, 0, 1).applyQuaternion(st.quat); c.ship.position.copy(st.mesh.position).addScaledVector(z, 170); c.ship.quaternion.copy(st.quat); }); await wait(500); await shot('core');
    const e = await ev(() => { const c = window.__vrstar, f = c.fighters.all.find((x) => x.role === 'core' && x.active), h = f.defenses.hull; f.hit(4, f.position, { source: c.player }); const a = h - f.defenses.hull; c.entities.emit('hit', { target: f, point: f.position.clone(), damage: 4, perfect: true }); return { plain: a, bonus: h - a - f.defenses.hull, inner: f.inner, aimed: c.fighters.all.filter((x) => x.active && x.target === f).length }; });
    ok(e.inner && !e.aimed && e.bonus > 0, 'a PERFECT shot hurts the core more, and it is yours alone ' + JSON.stringify(e));
  }
  await kill('core'); await wait(500); s = await state(); ok(s.stage === 'out', `${map}: get out ` + JSON.stringify(s)); await shot(map + '-out');
  await ev(() => { const c = window.__vrstar; c.ship.position.copy(c.objective.state.st.mesh.position).y += 900; }); await until(() => window.__vrstar.match.over);
  const r = await ev(() => { const c = window.__vrstar; return [c.match.result.outcome, c.match.result.detail]; }); ok(r[0] === 'win' && /in time/.test(r[1]), `${map}: away in time = win ` + JSON.stringify(r));
  await until(() => window.__vrstar.game.state === 'run');
}
if (on('blast')) {
  await launch('orbit'); await ev(() => { const c = window.__vrstar; window.__hold = setInterval(() => c.objective.state && c.objective.state.st && c.ship.position.copy(c.objective.state.st.mesh.position), 30); }); await kill('gen'); await wait(500); await kill('vent'); await wait(500); await kill('core'); await wait(500);
  await ev(() => { window.__vrstar.objective.state.out = 0.2; }); await until(() => window.__vrstar.match.over);
  const r = await ev(() => { const c = window.__vrstar; return { out: c.match.result.outcome, detail: c.match.result.detail, now: c.player.defenses.hull, hull: +c.player.defenses.hullFraction.toFixed(2), dead: c.player.dead }; }); await ev(() => clearInterval(window.__hold)); ok(r.out === 'win' && /blast/.test(r.detail) && r.hull <= 0.21 && !r.dead, 'caught in the blast: alive, just ' + JSON.stringify(r));
  await until(() => window.__vrstar.game.state === 'run'); await ev(() => { const c = window.__vrstar; c.run.placeOf = () => 'ice'; c.run.startMission({ id: 'u', kind: 'patrol', row: 0, col: 0, next: [] }); }); await wait(2500);
  ok(await ev(() => window.__vrstar.fighters.all.every((f) => !f.mount && !f.inner)), 'the next mission has no trace of it');
}
ok(!errs.length, 'no page errors ' + [...new Set(errs)].slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'all ok'); await b.close(); process.exit(fails ? 1 : 0);
