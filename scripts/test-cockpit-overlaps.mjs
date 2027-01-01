// Cockpits: no two surfaces (but for the same plain paint twice) that the pilot can see lie in the same plane on top of each other (they flicker as your head moves).
//   node scripts/test-cockpit-overlaps.mjs [ship[:faction],...]        (needs vite on :5199 and PW_PATH)
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const ships = (process.argv[2] || 'talon,kestrel,bassdrop').split(',');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } }); p.setDefaultTimeout(60000);
await p.addInitScript(() => {   // frames are stepped by hand
  let q = [], t = 0; window.requestAnimationFrame = (f) => q.push(f); window.__step = (n) => { for (let i = 0; i < n; i++) { t += 50; const r = q; q = []; r.forEach((f) => f(t)); } };
  localStorage.setItem('vrstar.look', 'ink');
});
await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby&once`); await p.waitForFunction(() => window.__vrstar && window.__vrstar.CONFIG);
await p.evaluate(() => window.__step(20)); await p.keyboard.press('Space');
for (let i = 0; i < 30 && !(await p.evaluate(() => { window.__step(3); return window.__vrstar.game.state === 'playing'; })); i++) await p.waitForTimeout(200);
let bad = 0;
for (const s of ships) {
  const r = await p.evaluate(async (s) => {
    const THREE = await import('/node_modules/three/build/three.module.js').catch(() => import('three'));
    const c = window.__vrstar, [k, f] = s.split(':'); c.classes.apply(k, f || null); window.__step(4);
    const inv = c.ship.matrixWorld.clone().invert(), M = new THREE.Matrix4(), T = [], V = (...a) => new THREE.Vector3(...a);
    c.ship.updateWorldMatrix(true, true); inv.copy(c.ship.matrixWorld).invert();
    c.ship.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry.attributes.position || o.material.side === THREE.BackSide || /ownHull|neon/.test(o.name) || (o.material.transparent && o.material.opacity < 0.9)) return;
      let path = o.name; for (let q = o.parent; q && q !== c.ship; q = q.parent) if (q.name) path = `${q.name}/${path}`;
      const g = o.geometry, pos = g.attributes.position, ix = g.index, n = (ix ? ix.count : pos.count) / 3, two = o.material.side === THREE.DoubleSide; M.multiplyMatrices(inv, o.matrixWorld);
      const range = g.drawRange, to = Math.min(n, (range.start + range.count) / 3), cnt = o.isInstancedMesh ? o.count : 1, I = new THREE.Matrix4();
      for (let q = 0; q < cnt; q++) for (let i = range.start / 3; i < to; i++) {
        const t = [0, 1, 2].map((j) => { const v = V().fromBufferAttribute(pos, ix ? ix.getX(i * 3 + j) : i * 3 + j); if (o.isInstancedMesh) { o.getMatrixAt(q, I); v.applyMatrix4(I); } return v.applyMatrix4(M); });
        if (Math.min(...t.map((v) => v.length())) > 2.2) continue;
        const nn = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])); if (nn.length() < 2e-7) continue; nn.normalize();
        if (nn.dot(t[0]) > -1e-4) { if (!two) continue; nn.negate(); t.reverse(); }   // turned away from the eye at (0,0,0)
        const C = !o.material.map && g.attributes.color, paint = C ? [0, 1, 2].map((j) => C.getComponent(ix ? ix.getX(i * 3) : i * 3, j).toFixed(3)).join() : null;
        T.push({ t, paint, n: nn, d: nn.dot(t[0]), path, id: o.id, box: new THREE.Box3().setFromPoints(t) });
      }
    });
    const overlap = (A, B, n) => {   // how much of B lies on A, and where
      let poly = A; for (let k = 0; k < 3 && poly.length; k++) { const a = B[k], inn = n.clone().cross(B[(k + 1) % 3].clone().sub(a)), out = []; poly.forEach((P, q) => { const Q = poly[(q + 1) % poly.length], x = inn.dot(P.clone().sub(a)), y = inn.dot(Q.clone().sub(a)); if (x >= 0) out.push(P); if ((x >= 0) !== (y >= 0)) out.push(P.clone().lerp(Q, x / (x - y))); }); poly = out; }
      if (poly.length < 3) return [0]; let area = 0; for (let q = 1; q < poly.length - 1; q++) area += poly[q].clone().sub(poly[0]).cross(poly[q + 1].clone().sub(poly[0])).length() / 2;
      return [area, poly.reduce((v, x) => v.add(x), V()).divideScalar(poly.length)];
    };
    const ray = new THREE.Ray(V(), V()), hit = V(), seen = (at) => { const L = at.length(); ray.direction.copy(at).normalize(); return !T.some((x) => x.n.dot(ray.direction) < 0 && ray.intersectTriangle(x.t[0], x.t[1], x.t[2], false, hit) && hit.length() < L - 0.0015); };
    T.sort((x, y) => x.d - y.d); const out = {};
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length && T[j].d - T[i].d < 0.0002; j++) {
      const a = T[i], e = T[j]; if ((a.id === e.id && a.paint && a.paint === e.paint) || a.n.dot(e.n) < 0.99999 || !a.box.intersectsBox(e.box)) continue;
      const [area, at] = overlap(a.t, e.t, a.n); if (area < 1e-6 || !seen(at)) continue;
      const key = `${[a.path, e.path].sort().join(' + ')} facing ${a.n.toArray().map((v) => v.toFixed(1))} near ${at.toArray().map((v) => v.toFixed(1))}`, O = out[key] ||= { mm2: 0, at: at.toArray().map((v) => +v.toFixed(3)).join() }; O.mm2 += area * 1e6;
    }
    return { n: T.length, out: Object.entries(out).sort((x, y) => y[1].mm2 - x[1].mm2) };
  }, s);
  bad += r.out.length; console.log(`${r.out.length ? 'FAIL' : 'ok  '} ${s}: ${r.out.length} places where surfaces share a plane (${r.n} triangles)`);
  for (const [k, v] of r.out.slice(0, 40)) console.log(`      ${Math.round(v.mm2)} mm2 at ${v.at}: ${k}`);
}
await b.close(); process.exit(bad ? 1 : 0);
