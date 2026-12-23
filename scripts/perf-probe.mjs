// Draw calls / triangles / JS time per frame in the scenes Stephen saw dips in.
// node scripts/perf-probe.mjs   (needs vite on :5199; PW_PATH optional)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
const scen = (process.argv[2] || 'orbit,ice,icestation,rings').split(',');
const measure = (label) => p.evaluate((label) => new Promise((res) => {
  const c = window.__vrstar, V = c.ship.position.constructor, Q = c.ship.quaternion.constructor;
  const base = c.ship.quaternion.clone(); const dirs = [[0, 0], [Math.PI / 2, 0], [Math.PI, 0], [-Math.PI / 2, 0], [0, Math.PI / 2], [0, -Math.PI / 2]];
  const out = []; let i = 0;
  const step = () => {
    if (i > 0) { const inf = c.renderer.info.render; out.push(inf.calls + '/' + Math.round(inf.triangles / 1000) + 'k'); }
    if (i >= dirs.length) { c.ship.quaternion.copy(base);
      let meshes = 0, vis = 0, inst = 0; c.scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) { meshes++; if (o.visible) vis++; if (o.isInstancedMesh) inst++; } });
      res({ label, views: out.join(' '), meshes, inst, programs: c.renderer.info.programs.length, geoms: c.renderer.info.memory.geometries, tex: c.renderer.info.memory.textures, ink: c.ink && c.ink.enabled });
      return; }
    const [y, x] = dirs[i++]; const q = new Q().setFromAxisAngle(new V(0, 1, 0), y).multiply(new Q().setFromAxisAngle(new V(1, 0, 0), x));
    c.ship.quaternion.copy(base).multiply(q); requestAnimationFrame(() => requestAnimationFrame(step));
  };
  step();
}), label);
for (const s of scen) {
  const map = s.startsWith('ice') ? 'ice' : s === 'neutron' ? 'neutron' : s.startsWith('garrison') ? 'garrison' : ['gas', 'lava', 'neon', 'moon', 'ring', 'topo', 'dyson'].find((m) => s.startsWith(m)) || 'orbit';
  await p.goto((process.env.URL || 'http://127.0.0.1:5199/?lobby&once')); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
  await p.reload(); await p.waitForTimeout(3500);
  if (s === 'rings') { await p.evaluate(() => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind: 'timetrial', row: 2 }); }); await p.waitForTimeout(3000); }
  else if (s.endsWith('fleet')) { await p.keyboard.press('Digit5'); await p.waitForTimeout(300); await p.keyboard.press('Space'); await p.waitForTimeout(3000); }
  else { await p.keyboard.press('Space'); await p.waitForTimeout(3000); }
  if (s === 'icestation') await p.evaluate(() => { const c = window.__vrstar; c.ship.position.set(-520, 360, -1250 + 420 + 150); c.ship.quaternion.identity(); });
  // JS time per frame, per entity (median over ~120 frames; headless desktop CPU, so expect the Quest to be ~3-5x slower)
  const js = await p.evaluate(() => new Promise((res) => {
    const c = window.__vrstar, T = new Map();
    const wrapped = [];
    let k = 0;
    for (const e of c.entities.list) { if (!e.update) continue; const f = e.update, id = (e.name || (e.object && e.object.name) || 'e' + (k++)); e.update = function (...a) { const t0 = performance.now(); const r = f.apply(this, a); const d = performance.now() - t0; (T.get(id) || T.set(id, []).get(id)).push(d); return r; }; wrapped.push([e, f]); }
    const R = c.renderer, rf = R.render; const rt = []; R.render = function (...a) { const t0 = performance.now(); rf.apply(this, a); rt.push(performance.now() - t0); };
    let n = 0; const tick = () => { if (++n < 120) return requestAnimationFrame(tick);
      for (const [e, f] of wrapped) e.update = f; R.render = rf;
      const med = (a) => { a = [...a].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
      const mx = (a) => Math.max(...a);
      const rows = [...T].map(([id, a]) => [id, +med(a).toFixed(2), +mx(a).toFixed(1), +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)]).sort((x, y) => y[3] - x[3]).slice(0, 10);
      res({ total: +rows.reduce((x, r) => x + r[3], 0).toFixed(2), top: rows });
    }; requestAnimationFrame(tick);
  }));
  console.log(s, 'JS ms/frame (id, median, max, mean):', JSON.stringify(js));
  for (const ink of [true, false]) {
    await p.evaluate((ink) => { const c = window.__vrstar; c.ink.set(ink); }, ink);
    console.log(JSON.stringify(await measure(s + (ink ? ' ink' : ' classic'))));
  }
}
// JS cost per entity (fleet only, last scenario): which updates are heavy
console.log(errs.slice(0, 5).join('\n') || 'no errors'); await b.close();
