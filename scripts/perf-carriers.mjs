// What the carrier battle costs to draw: calls and triangles by kind, for both pairs, from the start of the battle to close by.
// node scripts/perf-carriers.mjs   (needs vite on :5199 and PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const errs = [];
const out = await Promise.all(['carriers', 'carriers2'].map(async (preset) => {
  const p = await b.newPage({ viewport: { width: 480, height: 300 } }); p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar?.game?.state === 'menu', null, { timeout: 60000 }); await p.waitForTimeout(800);
  return p.evaluate((preset) => {
    const c = window.__vrstar; c.pickPreset(preset); c.launchMission(); c.renderer.setAnimationLoop(null); c.ink.scan();
    const V = c.ship.position.constructor, R = c.renderer, res = {}, rb = R.renderBufferDirect.bind(R); let by = {};
    const kind = (o) => { const line = o.userData.inkOutline ? ' ink' : '';
      for (let x = o; x; x = x.parent) { const i = c.carriers.list.findIndex((h) => h.mesh === x); if (i >= 0) return c.carriers.list[i].faction + (o.userData.ghost ? ' ghost' : line || (c.carriers.list[i].mesh.children.indexOf(o) ? ' lit' : ' hull')); if (x === c.ship) return 'cockpit' + line; if ((c.ships || []).some((s) => s !== c.player && (s.object || s.mesh || s.root || s.group) === x)) return 'ships' + line; if (x.parent === c.scene) return (x.name || x.type) + line; } return 'other'; };
    R.renderBufferDirect = (cam, sc, geo, mat, o, g) => { const t0 = R.info.render.triangles, c0 = R.info.render.calls; rb(cam, sc, geo, mat, o, g); const k = kind(o), e = by[k] = by[k] || [0, 0]; e[0] += R.info.render.calls - c0; e[1] += R.info.render.triangles - t0; };
    const h = c.carriers.list[1], look = (name, from) => { const at = h.center.clone(); c.ship.position.copy(at).add(new V(...from).applyQuaternion(h.quat)); const m = c.ship.matrix.clone().lookAt(c.ship.position, at, new V(0, 1, 0)); c.ship.quaternion.setFromRotationMatrix(m); c.scene.updateMatrixWorld(true); c.ink.update(0.6, c.camera); c.carriers.view(c.camera); by = {}; R.render(c.scene, c.camera);
      const all = Object.values(by).reduce((a, e) => [a[0] + e[0], a[1] + e[1]], [0, 0]); res[name] = { calls: all[0], k: Math.round(all[1] / 1000), by: Object.entries(by).sort((a, z) => z[1][1] - a[1][1]).slice(0, 12).map(([k, e]) => `${k} ${e[0]}/${(e[1] / 1000).toFixed(1)}k`).join(' | ') }; };
    look('4500 m', [4400, 700, -600]); look('2000 m', [1900, 400, -500]); c.carriers.moveTo(1); look('700 m', [650, 160, -250]); look('200 m', [380, 90, -300]); look('outside, both', [900, 300, -2600]);
    res.geo = c.carriers.list.map((h) => h.faction + ' ' + h.mesh.children.filter((o) => !o.userData.ghost).map((o) => { const g = o.geometry; return Math.round((g.index ? g.index.count : g.attributes.position.count) / 3) + ' tris ' + g.attributes.position.count + ' corners'; }).join(', '));
    return [preset, res];
  }, preset);
}));
for (const [k, r] of out) { console.log('== ' + k, r.geo.join(' ; ')); for (const [n, v] of Object.entries(r)) if (n !== 'geo') console.log(`${n}: ${v.calls} calls, ${v.k}k tris\n    ${v.by}`); }
console.log(errs.length ? errs.slice(0, 3) : 'no page errors'); await b.close();
