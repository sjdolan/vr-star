// Which objects make the draw calls: counts in-frustum visible meshes (and their triangles) by top-level group.
// node scripts/perf-drawcalls.mjs [orbit|ice|rings|fleet|garrison]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
for (const s of (process.argv[2] || 'rings,fleet').split(',')) {
  const map = s.startsWith('ice') ? 'ice' : 'orbit';
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.look', 'ink'); }, map);
  await p.reload(); await p.waitForTimeout(3500);
  if (s === 'rings') await p.evaluate(() => { const c = window.__vrstar; c.run.newRun(); c.run.startMission({ id: 't', kind: 'timetrial', row: 2 }); });
  else { await p.keyboard.press(s === 'fleet' ? 'Digit5' : 'Digit1'); await p.waitForTimeout(300); await p.keyboard.press('Space'); }
  await p.waitForTimeout(4000);
  const r = await p.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
    const c = window.__vrstar, cam = c.camera, M4 = cam.matrixWorld.constructor;
    const F = new (c.scene.constructor.prototype.constructor === Object ? Object : Object)();
    const calls = new Map(); let n = 0;
    const orig = c.renderer.renderBufferDirect;
    c.renderer.renderBufferDirect = function (camera, scene, geo, mat, obj, group) {
      let top = obj; const path = [];
      while (top.parent && top.parent !== c.scene && top.parent !== c.ship) { top = top.parent; }
      let key = (top.parent === c.ship ? 'ship/' : '') + (top.name || top.type) + (obj.userData.inkOutline ? ' [outline]' : '');
      const tri = (geo.index ? (group ? group.count : geo.index.count) : geo.attributes.position.count) / 3 * (obj.isInstancedMesh ? obj.count : 1);
      const e = calls.get(key) || [0, 0]; e[0]++; e[1] += tri; calls.set(key, e); n++;
      return orig.apply(this, arguments);
    };
    requestAnimationFrame(() => { c.renderer.renderBufferDirect = orig;
      res({ n, rows: [...calls].sort((a, b) => b[1][0] - a[1][0]).slice(0, 30).map(([k, [cc, t]]) => `${String(cc).padStart(4)} calls ${String(Math.round(t / 1000)).padStart(5)}k tri  ${k}`) });
    });
  })));
  console.log('=== ' + s + ' total calls ' + r.n); console.log(r.rows.join('\n'));
}
await b.close();
