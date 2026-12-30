// What the comic ink look costs to draw while AI pilots fight round you: calls, triangles and corners by kind, for one eye, averaged over a fight.
//   node scripts/perf-ink.mjs [preset ...]      (needs vite on :5199 and PW_PATH; PORT=5198 for another copy)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const presets = process.argv.length > 2 ? process.argv.slice(2) : ['solo', 'team', 'fleet', 'carriers'];
const out = await Promise.all(presets.map(async (preset) => {
  const p = await b.newPage({ viewport: { width: 320, height: 200 } }); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; });
  await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby&once`); await p.waitForFunction(() => window.__vrstar?.game?.state === 'menu', null, { timeout: 60000 }); await p.waitForTimeout(500);
  const r = await p.evaluate((preset) => {
    const c = window.__vrstar; c.pickPreset(preset); if (!c.carriers || !/carrier/.test(preset)) if (!/carrier/.test(preset)) c.setMap('orbit'); c.launchMission(); c.renderer.setAnimationLoop(null); let T = 1000; performance.now = () => T * 1000; c.ink.set(true); c.ink.scan(); c.avoid.request = () => false;
    const V = c.ship.position.constructor, R = c.renderer, rb = R.renderBufferDirect.bind(R), sum = {}; let shots = 0;
    const seen = new WeakMap(), corners = (g) => { if (!g.index) return g.attributes.position.count; if (!seen.has(g)) seen.set(g, new Set(g.index.array).size); return seen.get(g); };   // (what the chip works out at least once)
    const kind = (o) => { const line = o.userData.inkOutline ? ' ink' : ''; if (o.isPoints || o.isLine || o.isSprite) return 'points/lines'; for (let x = o; x && x !== c.scene; x = x.parent) { if (x === c.ship) return 'cockpit' + line; if (x.name === 'shipDetail') return 'ships near' + line; if (x.name === 'shipLod') return 'ships far' + line; if (c.carriers && c.carriers.list.some((h) => h.mesh === x)) return 'carriers' + line; } return (o.isInstancedMesh ? 'world many' : 'world') + line; };
    R.renderBufferDirect = (cam, sc, geo, mat, o, g) => { const t0 = R.info.render.triangles, c0 = R.info.render.calls; rb(cam, sc, geo, mat, o, g); const n = R.info.render.calls - c0; if (!n) return; const e = sum[kind(o)] ||= [0, 0, 0]; e[0] += n; e[1] += R.info.render.triangles - t0; e[2] += corners(geo) * (o.isInstancedMesh ? o.count : 1); };
    // you sit still, looking at the middle of the fight, 350 m from it
    c.player.protect = 1e9;
    for (let i = 0; i < 900; i++) { const dt = 1 / 30; T += dt; c.elapsed += dt; c.match.update(dt); c.entities.update(dt, c);
      const A = c.fighters.all.filter((f) => f.active && !f.dead), mid = new V(); for (const f of A) mid.add(f.model.position); if (A.length) mid.divideScalar(A.length); else mid.set(0, 180, -1000);
      const near = A.sort((a, z) => a.model.position.distanceTo(mid) - z.model.position.distanceTo(mid))[0], at = near ? near.model.position : mid;
      c.ship.position.copy(at).add(new V(120, 60, 200)); c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(c.ship.position, at, new V(0, 1, 0)));
      if (i % 30 === 29) { c.scene.updateMatrixWorld(true); c.ink.update(0.6, c.camera); c.carriers?.view(c.camera); R.render(c.scene, c.camera); shots++; } }
    return { shots, sum };
  }, preset);
  return [preset, r, errs];
}));
for (const [k, r, errs] of out) { const S = r.sum, f = (e) => `${(e[0] / r.shots).toFixed(1)} calls ${(e[1] / r.shots / 1000).toFixed(1)}k tris ${(e[2] / r.shots / 1000).toFixed(1)}k corners`, add = (t) => Object.entries(S).filter(([n]) => t(n)).reduce((a, [, e]) => a.map((v, i) => v + e[i]), [0, 0, 0]);
  console.log(`== ${k}: ${f(add(() => true))}   ink alone: ${f(add((n) => / ink$/.test(n)))}`); for (const [n, e] of Object.entries(S).sort((a, z) => z[1][0] - a[1][0])) console.log('   ', n.padEnd(18), f(e)); if (errs.length) console.log(errs.slice(0, 3)); }
await b.close();
