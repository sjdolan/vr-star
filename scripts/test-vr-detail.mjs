// VR DETAIL while in VR (src/render/liveScale.js) on an emulated Quest, with WebXR Layers (as the Quest has; imitated here) and without.
// (Without them the emulator always draws at the size of the page: only the asked-for scale is checked there.)
//   node scripts/test-vr-detail.mjs      (needs vite on :5199, PW_PATH, and /tmp/iw/iwer.js: see test-quest-emu.mjs)
import fs from 'node:fs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
let bad = 0;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all([true, false].map(async (layers) => {
  const say = [], check = (ok, what) => { say.push((ok ? 'ok    ' : 'FAIL  ') + what); if (!ok) bad++; };
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }); const errs = [], warns = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 250)); else if (/THREE|WebGL|VR reso/.test(m.text())) warns.push(m.text().slice(0, 200)); });
  await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
  await p.addInitScript((layers) => {
    window.__log = { made: [], destroyed: 0, active: null, next: null, starts: 0 };
    if (!layers) { if (window.XRWebGLBinding) delete window.XRWebGLBinding.prototype.createProjectionLayer; const L = window.XRWebGLLayer; window.XRWebGLLayer = class extends L { constructor(s, gl, o) { super(s, gl, o); __log.made.push(o.framebufferScaleFactor); } }; return; }
    const S = window.XRSession.prototype, up = S.updateRenderState, raf = S.requestAnimationFrame;
    window.XRWebGLBinding = class {
      constructor(session, gl) { this.session = session; this.gl = gl; }
      createProjectionLayer(o) { const gl = this.gl, w = Math.round(640 * o.scaleFactor), h = Math.round(320 * o.scaleFactor), bound = gl.getParameter(gl.TEXTURE_BINDING_2D), tex = (f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); return t; };
        const l = { scale: o.scaleFactor, textureWidth: w, textureHeight: h, ignoreDepthValues: true, color: tex(gl.RGBA8), depth: tex(o.depthFormat), destroy: () => { gl.deleteTexture(l.color); gl.deleteTexture(l.depth); l.gone = true; __log.destroyed++; } }; gl.bindTexture(gl.TEXTURE_2D, bound); __log.made.push(o.scaleFactor); return l; }
      getViewSubImage(l, view) { if (l !== __log.active || l.gone) throw new Error('getViewSubImage: this layer is not the active one'); const w = l.textureWidth / 2; return { colorTexture: l.color, depthStencilTexture: l.depth, viewport: { x: view.eye === 'right' ? w : 0, y: 0, width: w, height: l.textureHeight } }; }
    };
    S.updateRenderState = function (st) { if (st.layers) { __log.next = st.layers[0]; if (!this.__base) { this.__base = true; up.call(this, { baseLayer: new XRWebGLLayer(this, document.querySelector('canvas').getContext('webgl2')) }); } return; } return up.call(this, st); };
    S.requestAnimationFrame = function (f) { return raf.call(this, (t, fr) => { if (__log.next) { __log.active = __log.next; __log.next = null; } f(t, fr); }); };
  }, layers);
  await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.waitForFunction(() => window.__vrstar?.game?.state === 'menu', null, { timeout: 60000 }); await p.waitForTimeout(1500);
  await p.evaluate(() => { __vrstar.renderer.xr.addEventListener('sessionstart', () => __log.starts++); }); await p.evaluate(() => document.getElementById('VRButton').click()); await p.waitForFunction(() => __vrstar.renderer.xr.isPresenting, null, { timeout: 15000 });
  await p.evaluate(() => { const c = __vrstar; c.pickPreset('solo'); c.launchMission(); }); await p.waitForTimeout(3000);
  const st = () => p.evaluate(async () => { const c = __vrstar, R = c.renderer, gl = R.getContext(), x = R.xr; let n = 0; const t0 = c.elapsed; await new Promise((f) => setTimeout(f, 1500));
    const l = x.getBaseLayer(); let lit = null; if (l.color) { const fb = gl.createFramebuffer(), was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.color, 0); const px = new Uint8Array(l.textureWidth * l.textureHeight * 4); gl.readPixels(0, 0, l.textureWidth, l.textureHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was); gl.deleteFramebuffer(fb); let a = 0; const q = [0, 0]; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 60) q[(i / 4) % l.textureWidth < l.textureWidth / 2 ? 0 : 1]++; lit = q.map((v) => +(v / (px.length / 8)).toFixed(2)); }
    const t = R.getRenderTarget(); return { label: c.vrDetail.label, pending: c.vrDetail.pending, made: __log.made, destroyed: __log.destroyed, target: t && [t.width, t.height], lit, runs: c.elapsed > t0, inVR: x.isPresenting, gl: gl.getError(), starts: __log.starts }; });
  const a = await st(); check(a.inVR && a.runs && a.label === 'HIGH', 'in VR at HIGH ' + JSON.stringify(a));
  await p.evaluate(() => __vrstar.vrDetail.next()); const m = await st(); check(m.runs && m.label === 'MEDIUM' && !m.pending && m.made.at(-1) === 0.85 && (!layers || m.target[0] < a.target[0]), 'MEDIUM at once ' + JSON.stringify(m));
  await p.evaluate(() => { __vrstar.vrDetail.next(); __vrstar.vrDetail.next(); __vrstar.vrDetail.next(); __vrstar.vrDetail.next(); }); const l = await st(); check(l.runs && l.label === 'LOW' && l.made.at(-1) === 0.7 && (!layers || l.target[0] < m.target[0]), 'LOW after four quick presses ' + JSON.stringify(l));
  if (layers) { check([a, m, l].every((s) => s.lit.every((v) => v > 0.1)), `both eyes get a picture every time ${JSON.stringify([a.lit, m.lit, l.lit])}`); check(l.destroyed === l.made.length - 1, 'the old layers are thrown away'); }
  await p.evaluate(() => __vrstar.renderer.xr.getSession().end()); await p.waitForTimeout(1500);
  const e = await p.evaluate(() => { const c = __vrstar, d = document.querySelector('canvas'); return { inVR: c.renderer.xr.isPresenting, size: [d.width, d.height], target: c.renderer.getRenderTarget() }; }); check(!e.inVR && e.size.join() === '640,400' && !e.target, 'out of VR: the screen has its own size again ' + JSON.stringify(e));
  await p.evaluate(() => document.getElementById('VRButton').click()); await p.waitForFunction(() => __vrstar.renderer.xr.isPresenting, null, { timeout: 15000 }); const g = await st(); check(g.runs && g.made.at(-1) === 0.7 && !g.pending, 'back in VR: still LOW ' + JSON.stringify(g));
  check(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | ')); if (warns.length) say.push('      warnings: ' + [...new Set(warns)].slice(0, 5).join(' | '));
  console.log(`== ${layers ? 'with' : 'without'} WebXR Layers\n` + say.join('\n'));
}));
await b.close(); process.exit(bad ? 1 : 0);
