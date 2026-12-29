// How much do the carriers shimmer from afar? Each one is drawn at Quest sharpness from several distances and compared with the truth:
//   flicker  surfaces fighting for the same pixel: the picture against one from the same spot whose depth buffer rounds a hair differently (from afar a carrier has one of its own: src/world/carrierDepth.js)
//   depth  the picture against the same one with a depth buffer that has precision to spare
//   fine   details smaller than a pixel: that against one drawn 4 x as sharp and averaged
// Numbers = mean difference per pixel of the carrier, 0..255.   node scripts/test-shimmer.mjs [outdir: pictures, and below each what flickers]     (needs vite on :5199 and PW_PATH)
import fs from 'node:fs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium; const OUT = process.argv[2];
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const rows = {}; const errs = [];
await Promise.all(['carriers', 'carriers2'].map(async (preset) => {
  const p = await b.newPage({ viewport: { width: 320, height: 200 } }); p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar?.game?.state === 'menu', null, { timeout: 60000 }); await p.waitForTimeout(800);
  await p.evaluate(async (preset) => { window.__RT = (await import('/node_modules/.vite/deps/three.js')).WebGLRenderTarget; const c = window.__vrstar; c.pickPreset(preset); c.launchMission(); c.renderer.setAnimationLoop(null); c.ink.scan(); }, preset);
  for (const i of [0, 1]) for (const dist of [700, 1800, 3500, 5000]) {
    const r = await p.evaluate(([i, dist, want, near]) => {
      const c = window.__vrstar, h = c.carriers.list[i], V = c.ship.position.constructor, W = 900, H = 360, R = c.renderer, cam = c.camera.clone();
      const keep = c.scene.children.map((o) => [o, o.visible]); const root = h.mesh; let top = root; while (top.parent !== c.scene) top = top.parent;
      for (const o of c.scene.children) if (o !== top && !o.isLight) o.visible = false; const sib = root.parent.children.map((o) => [o, o.visible]); for (const o of root.parent.children) if (o !== root && !o.isLight) o.visible = false;
      const RT = new window.__RT(W, H, { samples: 4 }), big = new window.__RT(W * 4, H * 4, { samples: 0 });
      const fov = 2 * Math.atan(H * 0.0011 / 2) * 180 / Math.PI; cam.fov = fov; cam.aspect = W / H; cam.matrixAutoUpdate = true; cam.parent = null;
      const shoot = (near, t, turn, own = 1) => { cam.near = near; cam.far = 12000; cam.updateProjectionMatrix(); const at = new V(0, 0, 0).applyQuaternion(h.quat).add(h.center), from = new V(0.86, 0.22, -0.46).normalize().multiplyScalar(dist).applyQuaternion(h.quat).add(h.center); cam.position.copy(from); cam.up.set(0, 1, 0); cam.lookAt(at); cam.rotateY(turn * 0.0011); cam.updateMatrixWorld(true); c.ink.update(1, cam); if (c.carriers.view) { c.carriers.view(cam); for (const x of c.carriers.list) x.near.value *= own; } R.setRenderTarget(t); R.setClearColor(0, 1); R.clear(); R.render(c.scene, cam); const a = new Uint8Array(t.width * t.height * 4); R.readRenderTargetPixels(t, 0, 0, t.width, t.height, a); R.setRenderTarget(null); return a; };
      const near0 = near || c.camera.near; let flick = 0, depth = 0, fine = 0, n = 0, pic = null;
      for (const turn of [0, 0.4]) {
        const real = shoot(near0, RT, turn), again = shoot(near0 * 1.013, RT, turn, 1.013), good = shoot(60, RT, turn, 1.8), sharp = shoot(60, big, turn, 1.8);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4, s = [0, 0, 0]; for (let a = 0; a < 4; a++) for (let e = 0; e < 4; e++) { const k = ((y * 4 + a) * W * 4 + x * 4 + e) * 4; for (let j = 0; j < 3; j++) s[j] += sharp[k + j] / 16; }
          if (s[0] + s[1] + s[2] < 6) continue; n++; for (let j = 0; j < 3; j++) { flick += Math.abs(real[o + j] - again[o + j]) / 3; depth += Math.abs(real[o + j] - good[o + j]) / 3; fine += Math.abs(good[o + j] - s[j]) / 3; } }
        if (!turn && want) { const cv = document.createElement('canvas'); cv.width = W; cv.height = H * 2; const g = cv.getContext('2d'); [real, real.map((v, k) => k % 4 === 3 ? 255 : Math.min(255, Math.abs(v - again[k]) * 2))].forEach((a, q) => { const im = g.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(a.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); for (let k = 0; k < im.data.length; k += 4) for (let j = 0; j < 3; j++) im.data[k + j] = Math.min(255, 255 * Math.pow(im.data[k + j] / 255, 1 / 2.2)); g.putImageData(im, 0, q * H); }); pic = cv.toDataURL('image/png'); }
      }
      for (const [o, v] of [...keep, ...sib]) o.visible = v; RT.dispose(); big.dispose();
      return { name: h.faction, flick: +(flick / n).toFixed(2), depth: +(depth / n).toFixed(2), fine: +(fine / n).toFixed(2), n: n / 2, pic };
    }, [i, dist, !!OUT, +(process.env.NEAR || 0)]).catch((e) => ({ name: 'error ' + String(e).slice(0, 200) }));
    (rows[r.name] ||= {})[dist + ' m'] = `${r.flick} / ${r.depth} / ${r.fine}`; if (r.pic) fs.writeFileSync(`${OUT}/${r.name}-${dist}.png`, Buffer.from(r.pic.split(',')[1], 'base64'));
  }
}));
console.log('flicker / depth / fine'); console.table(rows); console.log(errs.length ? errs.slice(0, 3) : 'no page errors'); await b.close();
