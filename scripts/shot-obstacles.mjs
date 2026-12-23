// Pictures of the maps and their obstacles without the cockpit, the draw loop stopped (one render per picture).
// Needs vite dev on :5199 and PW_PATH.   node scripts/shot-obstacles.mjs <outdir> <map> [views: fwd,down,up,side,back,tunnel,spire,crystal,gate,mine]
const { chromium } = await import(process.env.PW_PATH);
const [, , out, map, views = 'fwd,down,tunnel,spire,crystal,gate,mine'] = process.argv;
const fs = await import('fs'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1100, height: 650 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || /THREE/.test(m.text())) errs.push(m.text().slice(0, 400)); });
await p.addInitScript((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar && window.__vrstar.ink, null, { timeout: 60000 });
for (const v of views.split(',')) {
  const url = await p.evaluate((v) => {
    const c = window.__vrstar, s = c.ship, V = s.position.constructor; c.renderer.setAnimationLoop(null);
    for (const o of s.children) if (!o.isCamera && !o.children.includes(c.camera)) o.visible = false;
    const T = { tunnel: c.shapes.solid.list.find((r) => r.kind === 'tunnel'), spire: c.shapes.solid.list.find((r) => r.kind === 'spire'), crystal: c.shapes.solid.list.find((r) => r.kind === 'crystal'), gate: c.gates.list[0], mine: c.mines.list[0] }[v];
    if (v === 'fwd') { s.position.set(0, 0, 0); s.rotation.set(0.05, 0, 0); }
    else if (v === 'down') { s.position.set(0, 0, 0); s.rotation.set(-1.0, 0.4, 0, 'YXZ'); }
    else if (v === 'side' || v === 'up' || v === 'back') { s.position.set(0, 0, 0); s.rotation.set(v === 'up' ? 1.1 : 0.1, v === 'side' ? 1.4 : v === 'back' ? 3.14 : 0, 0, 'YXZ'); }
    else if (!T) return null;
    else {
      const R = T.bound || 12, d = new V(0, 0, 1).applyQuaternion(T.quat); if (v === 'spire' || v === 'crystal') d.set(0.4, 0.15, 1).normalize(); d.y += 0.1; d.x += 0.2;
      s.position.copy(T.pos).addScaledVector(d.normalize(), R * (v === 'tunnel' ? 1.6 : 2.6)); s.up.set(0, 1, 0);
      const e = s.position.clone().multiplyScalar(2).sub(T.pos); s.lookAt(e);   // (lookAt turns +z to the point; the ship flies along -z)
    }
    c.camera.position.set(0, 0, 0); c.elapsed = v === 'gate' ? 0.05 : 0.66; c.rhythm.started = false;
    s.updateMatrixWorld(true);
    c.entities.list.forEach((e) => { if (e.update && e !== c.rhythm) try { e.update(0.0001, c); } catch (x) { /* menu */ } });
    for (const o of s.children) if (!o.isCamera && !o.children.includes(c.camera)) o.visible = false;
    c.ink.scan(); c.ink.update(1, c.camera); c.renderer.render(c.scene, c.camera);
    return c.renderer.domElement.toDataURL('image/jpeg', 0.88);
  }, v);
  if (url) fs.writeFileSync(`${out}/${map}-${v}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
}
console.log(map, errs.slice(0, 5).join('\n') || 'no errors');
await b.close();
