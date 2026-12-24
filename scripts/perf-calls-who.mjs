// Which objects make the draw calls of ONE frame (hooks renderer.renderBufferDirect), grouped by kind.
// node scripts/perf-calls-who.mjs [map] [preset digit] [wait s]   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
const map = process.argv[2] || 'garrison', key = process.argv[3] || '4', wait = +(process.argv[4] || 6);
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.look', 'ink'); }, map);
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(wait * 1000);
const r = await p.evaluate(([process_detail, process]) => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null);
  // point at the nearest other ship so a fight is in view
  let best = null, bd = 1e9; for (const s of c.ships || []) { if (s === c.player || !s.position) continue; const d = s.position.distanceTo(c.ship.position); if (d < bd) { bd = d; best = s; } }
  const kindOf = (o) => {
    const out = o.userData && o.userData.inkOutline;
    let k = 'other';
    for (let x = o; x; x = x.parent) {
      const n = (x.name || '');
      if (x === c.ship) { k = 'cockpit'; break; }
      if (n.startsWith('world:')) { k = 'world'; break; }
      if (x.userData && x.userData.entity) { k = 'entity'; break; }
      if (x.parent === c.scene) { k = 'top:' + (n || x.type) + (x.isMesh && x.geometry ? '(' + (x.geometry.type || '') + ')' : ''); break; }
    }
    return (out ? 'outline/' : '') + k;
  };
  if (process.env.CLOSE && best) {   // fly next to the nearest ship, looking at the fight around it
    const dir = c.ship.position.clone().sub(best.position).normalize();
    c.ship.position.copy(best.position).addScaledVector(dir, +process.env.CLOSE); c.ship.lookAt(best.position); c.ship.rotateY(Math.PI); c.scene.updateMatrixWorld(true);
  }
  const rb = c.renderer.renderBufferDirect.bind(c.renderer); const counts = {}, tris = {}; let n = 0;
  c.renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) { let k = kindOf(object); if (process_detail && (k === 'cockpit' || k.startsWith('top:'))) { const path = []; for (let x = object; x && x !== c.scene && path.length < 4; x = x.parent) path.push(x.name || x.type); k += ' ' + path.reverse().join('/') + ' [' + (material.type || '') + ']'; } counts[k] = (counts[k] || 0) + 1; n++; const ic = geometry.index ? geometry.index.count : (geometry.attributes.position ? geometry.attributes.position.count : 0); const kk = k.split(' ')[0]; tris[kk] = (tris[kk] || 0) + ic / 3 * (object.isInstancedMesh ? object.count : 1); return rb(camera, scene, geometry, material, object, group); };
  c.renderer.render(c.scene, c.camera);
  return { nearest: Math.round(bd), n, calls: c.renderer.info.render.calls, tris: c.renderer.info.render.triangles, trisBy: Object.entries(tris).map(([k, v]) => [k, Math.round(v / 1000) + 'k']), by: Object.entries(counts).sort((a, b) => b[1] - a[1]) };
}, [!!process.env.DETAIL, { env: { CLOSE: process.env.CLOSE || '' } }]);
console.log(map, key, 'nearest ship', r.nearest, 'm, calls', r.calls, 'tris', Math.round(r.tris / 1000) + 'k', JSON.stringify(r.trisBy));
for (const [k, v] of r.by.slice(0, +(process.env.N || 30))) console.log('  ', String(v).padStart(4), k);
await b.close();
