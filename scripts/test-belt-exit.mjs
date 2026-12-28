// ASTEROID RUN: the belt goes on from the last beacon to the jump gate (src/run/objectives.js startRun, src/run/departure.js place).
// node scripts/test-belt-exit.mjs   (needs vite on :5199 and PW_PATH; SHOTS = a folder for pictures, RUNS = how many belts to lay per ship)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
await p.goto('http://127.0.0.1:5199/?lobby'); await p.evaluate(() => localStorage.clear()); await p.reload();
await p.waitForFunction(() => window.__vrstar && window.__vrstar.run); await p.waitForTimeout(2500);
await p.evaluate(() => {
  const c = window.__vrstar, S = window.__sim = { t: 100 }; performance.now = () => S.t * 1000; c.renderer.setAnimationLoop(null); c.avoid.request = () => false;
  window.go = (s) => { const dt = 1 / 30; for (let n = 0; n < s * 30; n++) { S.t += dt; c.elapsed += dt; c.flight.update(dt, c.controls); c.match.update(dt); c.entities.update(dt, c); } };
  window.begin = (ship, place, sector) => { c.run.abandon(); c.run.newRun(); const d = c.run.data; d.story = []; d.pending = null; d.muster = false; d.place = place; d.ship = ship; d.fleet[0].ship = ship; d.sectorIdx = sector; c.run.startMission({ id: 'b', kind: 'asteroidrun', row: 2, col: 0, next: [] }); go(0.2); };
  window.rocks = () => { const r = []; c.scene.traverse((o) => { if (o.isInstancedMesh && o.userData.inkCull) for (let i = 0; i < o.count; i++) { const m = o.matrixWorld.clone(); o.getMatrixAt(i, m); const e = m.elements; r.push({ p: c.ship.position.clone().set(e[12], e[13], e[14]), r: Math.hypot(e[0], e[1], e[2]) }); } }); return r; };
  // past all the beacons, looking the way the last leg went
  window.finishRun = () => { const o = c.objective.state, B = o.beacons, n = B.length; for (let i = 0; i < n; i++) { c.player.protect = 9; c.ship.position.copy(B[i].pos); if (i) c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(B[i - 1].pos, B[i].pos, c.ship.up)); c.ship.updateMatrixWorld(true); go(0.1); } };
});
const N = +(process.env.RUNS || 5);
for (const [ship, place, sector] of [['talon', 'orbit', 0], ['talon', 'ice', 1], ['corvette', 'neutron', 1], ['talon', 'gas', 2], ['talon', 'neon', 2]]) {
  const all = await p.evaluate(({ ship, place, sector, N }) => { const c = window.__vrstar, out = [];
    for (let k = 0; k < N; k++) {
      begin(ship, place, sector); const plan = c.objective.exit() && c.objective.exit().clone(), last = c.objective.state.beacons.at(-1).pos.clone(); finishRun();
      const g = c.departure.gate.position, r = rocks(), len = g.distanceTo(last), dir = g.clone().sub(last).normalize();
      const at = r.map((x) => { const v = x.p.clone().sub(last), u = v.dot(dir); return { u, off: v.addScaledVector(dir, -u).length() }; }).filter((x) => x.off < 320 && x.u > 100 && x.u < len + 130).sort((a, b) => a.u - b.u);
      let gap = 0, prev = 120; for (const x of at) { gap = Math.max(gap, x.u - prev); prev = Math.max(prev, x.u); } gap = Math.max(gap, len - prev);
      out.push({ leaving: c.match.leaving, planned: !!plan && plan.distanceTo(g) < 1, len: Math.round(len), rocks: at.length, total: r.length, gap: Math.round(gap), near: Math.round(Math.min(...r.map((x) => x.p.distanceTo(g) - x.r))), blocked: c.solids.blocked(g, c.departure.radius) });
      if (k < N - 1) c.openMenu(null);
    }
    return out; }, { ship, place, sector, N });
  ok(all.every((x) => x.leaving && !x.blocked), `${ship} ${place}: a gate opens, and nothing is in it`);
  ok(all.filter((x) => x.planned).length >= N - 1, `it opens where the belt leads: ${all.filter((x) => x.planned).length} of ${N}`);
  ok(all.filter((x) => x.planned).every((x) => x.rocks >= x.len * 0.025 && x.gap < 350 && x.near > 60 && x.near < 400), 'rocks all the way ' + JSON.stringify(all.map((x) => [x.len, x.rocks, x.total, x.gap, x.near])));
}
// the picture, and what it costs to draw: looking from the last beacon to the gate
await p.evaluate(() => { const c = window.__vrstar; c.openMenu(null); begin('talon', 'orbit', 0); });
const cost = () => p.evaluate(() => { const c = window.__vrstar; c.scene.updateMatrixWorld(true); if (c.ink) c.ink.scan(); c.renderer.info.autoReset = false; c.renderer.info.reset(); c.renderer.render(c.scene, c.camera); return { calls: c.renderer.info.render.calls, tris: c.renderer.info.render.triangles }; });
console.log('at the start', JSON.stringify(await cost()));
await p.evaluate(() => { const c = window.__vrstar; finishRun(); c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(c.ship.position, c.departure.gate.position, c.ship.up)); c.controls.throttle = 0; go(3); });
console.log('on the way to the gate', JSON.stringify(await cost()));
if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/belt-exit.png` });
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close(); process.exit(fails ? 1 : 0);
