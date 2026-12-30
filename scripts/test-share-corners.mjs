// Do models that share their corners look exactly the same? One frozen frame is drawn with the shared corners, then with every triangle on its own again.
//   (npx vite --port 5199 &)  PW_PATH=... node scripts/test-share-corners.mjs
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium; const port = process.env.PORT || 5199;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = 0;
await Promise.all(['team', 'vsAuthority', 'carriers2'].map(async (preset) => {
  const p = await b.newPage({ viewport: { width: 700, height: 420 } }); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`http://127.0.0.1:${port}/?lobby&once`); await p.waitForFunction(() => window.__vrstar?.game?.state === 'menu', null, { timeout: 60000 });
  const r = await p.evaluate((x) => {
    const c = __vrstar, R = c.renderer; R.setAnimationLoop(null); c.pickPreset(x); if (x === 'team') c.setMap('orbit'); c.launchMission(); c.ink.set(true); c.ink.scan(); const q = c.ship.quaternion;
    c.fighters.all.filter((f) => f.active).slice(0, 3).forEach((f, i) => { f.model.position.set(-14 + i * 14, 5, -45 - i * 5).applyQuaternion(q).add(c.ship.position); f.model.quaternion.copy(q); f.model.rotateY(2.5); if (f.lod) f.lod.update(c.ship.position); });
    c.scene.updateMatrixWorld(true); c.ink.scan(); c.ink.update(0.6, c.camera); c.carriers?.view?.(c.camera);
    const gl = R.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const shot = () => { R.render(c.scene, c.camera); const a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
    shot(); const one = shot(), again = shot(); let shared = 0; const seen = new Set();
    c.scene.traverse((o) => { const g = o.geometry; if (!g || seen.has(g) || !g.index || g.userData.cuts || !g.attributes.position) return; seen.add(g);
      const ix = g.index.array, n = g.attributes.position.count; if (ix.length !== n) return; for (let i = 0; i < n; i++) if (ix[i] > i) return;   // (ours: each points at an earlier corner)
      g.setIndex(null); shared++; });
    const two = shot(), diff = (a, d) => { let k = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - d[i]), Math.abs(a[i + 1] - d[i + 1]), Math.abs(a[i + 2] - d[i + 2])) > 8) k++; return k; };
    let lit = 0; for (let i = 0; i < one.length; i += 4) if (one[i] + one[i + 1] + one[i + 2] > 30) lit++;
    return { shared, lit, still: diff(one, again), different: diff(one, two), of: W * H };
  }, preset);
  const ok = r.shared > 10 && r.lit > 1000 && r.different <= r.still + r.of * 0.0005 && !errs.length; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', preset, JSON.stringify(r), errs.slice(0, 2)); await p.close();
}));
await b.close(); process.exit(bad ? 1 : 0);
