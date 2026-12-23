// Two-eye (multiview) render WITHOUT VR: on the trial renderer (?renderer=mv), render the scene once into a 2-layer
// multiview render target with a 2-camera ArrayCamera, the way the headset path does, plus a normal one-eye render
// for reference. Saves /tmp/mvh-left.png, /tmp/mvh-right.png, /tmp/mvh-ref.png and reports draw calls.
// node scripts/test-multiview-headless.mjs [preset] [secs]
import fs from 'fs';
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const preset = process.argv[2] || '4', secs = +(process.argv[3] || 6);
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
// SwiftShader has OVR_multiview2 but not the multisampled variant the Quest browser offers: map it to the plain one (no MSAA).
await p.addInitScript(() => {
  const g = WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension = function (n) {
    const e = g.call(this, n);
    if (n === 'OVR_multiview2' && e && !e.framebufferTextureMultisampleMultiviewOVR) e.framebufferTextureMultisampleMultiviewOVR = (t, a, tex, lvl, samples, base, num) => e.framebufferTextureMultiviewOVR(t, a, tex, lvl, base, num);
    return e;
  };
});
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.goto('http://127.0.0.1:5199/?renderer=mv'); await p.evaluate(() => { localStorage.removeItem('vrstar.run'); localStorage.setItem('vrstar.map', 'garrison'); });
await p.reload(); await p.waitForTimeout(3500);
await p.mouse.click(100, 100);
await p.keyboard.press('Digit' + preset); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(secs * 1000);
if (process.env.REBUILD) await p.evaluate(() => { window.__rebuild = true; });
const r = await p.evaluate(async () => {
  const c = window.__vrstar, R = c.renderer, W = c.WGPU, cam = c.camera, scene = c.scene;
  c.paused = true;
  R.setAnimationLoop(null); await new Promise((res) => setTimeout(res, 100));   // as in VR: nothing else renders between frames
  const w = 480, h = 480;
  const mk = (mv) => new W.RenderTarget(w, h, { depth: mv ? 2 : 1, multiview: mv, samples: 4, depthTexture: new W.DepthTexture(w, h, W.UnsignedIntType, undefined, undefined, undefined, undefined, undefined, undefined, W.DepthFormat, mv ? 2 : 1) });
  const eyes = [-0.032, 0.032].map((dx) => { const e = new W.PerspectiveCamera(90, 1, cam.near, cam.far); e.viewport = new W.Vector4(0, 0, w, h); cam.updateMatrixWorld(); e.matrixWorld.copy(cam.matrixWorld).multiply(new W.Matrix4().makeTranslation(dx, 0, 0)); e.matrixWorldInverse.copy(e.matrixWorld).invert(); e.updateProjectionMatrix(); return e; });
  const arr = new W.ArrayCamera(eyes); arr.isMultiViewCamera = true; arr.matrixWorld.copy(cam.matrixWorld); arr.matrixWorldInverse.copy(cam.matrixWorldInverse); arr.projectionMatrix.copy(eyes[0].projectionMatrix); arr.projectionMatrixInverse.copy(eyes[0].projectionMatrixInverse);
  arr.matrixAutoUpdate = false; for (const e of eyes) e.matrixAutoUpdate = false;
  const rt = mk(true); rt.texture.isArrayTexture = true;
  const prev = R.getRenderTarget();
  // the way XRManager does it: the multiview target is the renderer's OUTPUT target (render target stays null)
  const prevOut = R.getOutputRenderTarget ? R.getOutputRenderTarget() : null;
  R.setOutputRenderTarget(rt); const fbt = R.needsFrameBufferTarget; R.setOutputRenderTarget(prevOut);
  if (window.__rebuild) scene.traverse((o) => { const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.needsUpdate = true; }); });
  const gl = R.getContext(); const errsPerFrame = [];
  for (let k = 0; k < 4; k++) { while (gl.getError()); R.setRenderTarget(null); R.setOutputRenderTarget(rt); R.render(scene, arr); R.setOutputRenderTarget(prevOut); let n = 0; while (gl.getError()) n++; errsPerFrame.push(n); }
  const mvCalls = R.info.render.drawCalls;
  
  const read = async (t, layer) => { const px = await R.readRenderTargetPixelsAsync(t, 0, 0, w, h, 0, layer); return Array.from(px); };
  const L = await read(rt, 0), Rr = await read(rt, 1);
  const ref = mk(false); const one = eyes[0].clone(); one.matrixAutoUpdate = false; one.matrixWorld.copy(eyes[0].matrixWorld); one.matrixWorldInverse.copy(eyes[0].matrixWorldInverse);
  R.setRenderTarget(ref); R.render(scene, one); const oneCalls = R.info.render.drawCalls;
  const F = await read(ref, 0);
  R.setRenderTarget(prev);
  return { w, h, mvCalls, oneCalls, fbt, errsPerFrame, L, R: Rr, F };
});
// write PNGs (raw RGBA -> PNG via a tiny encoder in the page is heavy; use playwright to draw them on a canvas)
const page2 = await b.newPage();
for (const [name, data] of [['left', r.L], ['right', r.R], ['ref', r.F]]) {
  const url = await page2.evaluate(({ data, w, h }) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); const id = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) id.data[(h - 1 - y) * w * 4 + x] = data[y * w * 4 + x];   // GL rows are bottom-up
    g.putImageData(id, 0, 0); return cv.toDataURL('image/png'); }, { data, w: r.w, h: r.h });
  fs.writeFileSync(`/tmp/mvh-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
const diff = (a, c) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]); return +(d / (a.length / 4) / 3).toFixed(1); };
console.log(JSON.stringify({ errsPerFrame: r.errsPerFrame, frameBufferTarget: r.fbt, mvCalls: r.mvCalls, oneEyeCalls: r.oneCalls, leftVsRef: diff(r.L, r.F), leftVsRight: diff(r.L, r.R), errs: [...new Set(errs)].slice(0, 8) }, null, 1));
await b.close();
