// Rough GPU (pixel) cost per kind of thing, in a battle: renders a big frame with swiftshader, waits for it to finish
// (gl.finish), and compares with each kind hidden. Software GL, so only the SHARES mean anything, not the ms.
// node scripts/perf-gpu-split.mjs [map] [preset digit] [size]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const size = +(process.argv[4] || 900);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: size, height: size } });
const map = process.argv[2] || 'garrison', key = process.argv[3] || '4';
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.look', 'ink'); }, map);
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(9000);   // let the fight start (bolts, explosions)
const r = await p.evaluate(() => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null);
  const gl = c.renderer.getContext();
  // look at the nearest enemy, so the fight is on screen
  const me = c.ship.position; let best = null, bd = 1e9;
  for (const s of c.ships || []) { if (s === c.player || !s.position) continue; const d = s.position.distanceTo(me); if (d < bd) { bd = d; best = s; } }
  if (best) c.ship.lookAt(best.position), c.ship.rotateY(Math.PI);   // (ships look down -z)
  c.scene.updateMatrixWorld(true);
  const time = (n = 4) => { c.renderer.render(c.scene, c.camera); gl.finish(); const t = performance.now(); for (let i = 0; i < n; i++) c.renderer.render(c.scene, c.camera); gl.finish(); return (performance.now() - t) / n; };
  const all = time();
  const groups = {
    transparent: (o) => o.material && !Array.isArray(o.material) && o.material.transparent,
    additive: (o) => o.material && !Array.isArray(o.material) && o.material.blending === 2,
    inkOutlines: (o) => o.userData && o.userData.inkOutline,
    points: (o) => o.isPoints,
    instanced: (o) => o.isInstancedMesh,
    shaderMats: (o) => o.material && o.material.isShaderMaterial && !o.material.transparent,
  };
  const out = { nearest: Math.round(bd), allMs: +all.toFixed(1), calls: c.renderer.info.render.calls };
  for (const [k, f] of Object.entries(groups)) {
    const hid = []; c.scene.traverse((o) => { if (o.visible && (o.isMesh || o.isPoints || o.isLine || o.isSprite) && f(o)) { o.visible = false; hid.push(o); } });
    const t = time(); hid.forEach((o) => (o.visible = true));
    out[k] = { n: hid.length, sharePct: Math.round(100 * (all - t) / all) };
  }
  // top-level groups
  for (const o of c.scene.children) if (o.visible && o.children.length) { o.visible = false; const t = time(2); o.visible = true; const pct = Math.round(100 * (all - t) / all); if (pct >= 4) out['grp:' + (o.name || o.type)] = pct; }
  return out;
});
console.log(map, key, JSON.stringify(r));
await b.close();
