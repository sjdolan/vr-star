// Which top-level scene groups make renderer.render slow: hides one group at a time and times the render.
// node scripts/perf-render-split.mjs [map] [preset digit]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const map = process.argv[2] || 'garrison', key = process.argv[3] || '4';
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(5000);
const r = await p.evaluate(() => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null);
  const time = (n = 8) => { c.renderer.render(c.scene, c.camera); const t = performance.now(); for (let i = 0; i < n; i++) c.renderer.render(c.scene, c.camera); return +((performance.now() - t) / n).toFixed(2); };
  const out = { all: time() };
  const kids = c.scene.children.filter((o) => o.visible);
  const names = new Map();
  for (const o of kids) {
    let tris = 0, meshes = 0; o.traverse((m) => { if (m.isMesh && m.visible) { meshes++; const g = m.geometry; tris += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3; } });
    o.visible = false; const t = time(4); o.visible = true;
    const k = (o.name || o.type) + (o.userData && o.userData.kind ? ':' + o.userData.kind : '');
    const prev = names.get(k) || { n: 0, save: 0, meshes: 0, ktris: 0 };
    prev.n++; prev.save += out.all - t; prev.meshes += meshes; prev.ktris += Math.round(tris / 1000); names.set(k, prev);
  }
  out.groups = [...names].map(([k, v]) => [k, v.n, +v.save.toFixed(1), v.meshes, v.ktris]).sort((a, b) => b[2] - a[2]).slice(0, 14);
  return out;
});
console.log(map, JSON.stringify(r.all)); for (const g of r.groups) console.log('  ', JSON.stringify(g));
await b.close();
