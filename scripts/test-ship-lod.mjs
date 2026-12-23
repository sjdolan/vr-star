// Far ships as one merged piece (shipLod.js): draw calls for the whole fleet with every ship detailed vs every ship as its
// far copy, and screenshots of a few ships both ways at a distance (look should match).
// node scripts/test-ship-lod.mjs   (needs vite on :5199)
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate(() => { localStorage.setItem('vrstar.map', 'garrison'); localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.look', 'ink'); });
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit9'); await p.waitForTimeout(300); await p.keyboard.press('Space'); await p.waitForTimeout(4000);
const out = {};
for (const cls of ['talon', 'corvette', 'lance', 'bastion', 'kestrel']) {
  const r = await p.evaluate(async ({ cls }) => {
    const c = window.__vrstar; c.renderer.setAnimationLoop(null);
    const roots = new Map(); c.scene.traverse((o) => roots.set(o.position, o));
    const s = (c.ships || []).find((x) => x.cls === cls && x !== c.player); if (!s) return null;
    const root = roots.get(s.position);
    // hide every other ship; put the camera at 18 radii, looking at it from the side
    for (const o of c.ships) { const r2 = roots.get(o.position); if (r2 && o !== s && o !== c.player) r2.visible = false; }
    const rad = s.radius || 10;
    c.ship.position.copy(root.position).add(new root.position.constructor(rad * 18 * 0.7, rad * 4, rad * 18 * 0.7));
    c.ship.lookAt(root.position); c.ship.rotateY(Math.PI); c.scene.updateMatrixWorld(true);
    const mr = s.model || root; const det = mr.getObjectByName('shipDetail'), far = mr.getObjectByName('shipLod');
    if (!det || !far) return { noLod: true };
    const shot = async (useFar) => { det.visible = !useFar; far.visible = useFar; c.ink.update(1, c.camera); c.renderer.render(c.scene, c.camera); const calls = c.renderer.info.render.calls; return { calls, img: c.renderer.domElement.toDataURL('image/png') }; };
    // count this ship's own calls: total minus total with the ship hidden
    const base = (() => { root.visible = false; c.renderer.render(c.scene, c.camera); const n = c.renderer.info.render.calls; root.visible = true; return n; })();
    const a = await shot(false), bb = await shot(true);
    for (const o of c.ships) { const r2 = roots.get(o.position); if (r2 && !o.dead) r2.visible = true; }
    det.visible = true; far.visible = false;
    return { detailCalls: a.calls - base, farCalls: bb.calls - base, imgA: a.img, imgB: bb.img };
  }, { cls });
  if (!r || r.noLod) { out[cls] = r; continue; }
  const fs = await import('fs');
  fs.writeFileSync(`/tmp/lod-${cls}-detail.png`, Buffer.from(r.imgA.split(',')[1], 'base64'));
  fs.writeFileSync(`/tmp/lod-${cls}-far.png`, Buffer.from(r.imgB.split(',')[1], 'base64'));
  out[cls] = { detailCalls: r.detailCalls, farCalls: r.farCalls };
}
console.log(JSON.stringify(out), errs.slice(0, 3));
await b.close();
