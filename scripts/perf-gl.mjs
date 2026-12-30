// Every order the game gives the graphics chip in a frame of a fight, on an emulated Quest (both eyes): how many, which, and how much is sent over.
// The Quest's browser carries them all out on one core, so their number counts as much as triangles do.
import fs from 'node:fs';
const pw = await import(process.env.PW_PATH || 'playwright'); const chromium = pw.chromium || pw.default.chromium;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const presets = process.argv.length > 2 ? process.argv.slice(2) : ['solo', 'team', 'carriers'];
const jobs = presets.flatMap((x) => [[x, true], [x, false]]);
const one = async ([preset, ink]) => {
  const p = await b.newPage({ viewport: { width: 320, height: 200 } }); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript({ content: fs.readFileSync('/tmp/iw/iwer.js', 'utf8') });
  await p.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    window.__c = { on: false, n: {}, bytes: {} }; const P = WebGL2RenderingContext.prototype;
    for (const k of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, k); if (typeof d.value !== 'function') continue; const f = d.value; P[k] = function (...a) { if (__c.on) { const g = /^uniform/.test(k) ? 'uniform' : /^draw(Arrays|Elements)/.test(k) ? 'draw' : /^vertexAttrib|VertexAttrib/.test(k) ? 'attribute' : k; __c.n[g] = (__c.n[g] || 0) + 1;
      if (/^(bufferSubData|bufferData|texSubImage2D|texImage2D|texSubImage3D)$/.test(k)) { const v = a.find((x) => ArrayBuffer.isView(x)), im = a.find((x) => x && x.width && x.height && !ArrayBuffer.isView(x)); const who = im ? 'canvas ' + im.width + 'x' + im.height : k; const len = k === 'bufferSubData' && a[4] ? a[4] * v.BYTES_PER_ELEMENT : v ? v.byteLength : im ? im.width * im.height * 4 : 0; const e = __c.bytes[who] ||= [0, 0]; e[0]++; e[1] += len; } } return f.apply(this, a); }; } });
  await p.goto(`http://127.0.0.1:${process.env.PORT || 5199}/?lobby&once`); await p.waitForFunction(() => window.__vrstar?.game?.state === 'menu', null, { timeout: 60000 }); await p.waitForTimeout(500);
  await p.evaluate(([preset, ink]) => { const c = __vrstar; c.pickPreset(preset); if (!/carrier/.test(preset)) c.setMap('orbit'); c.ink.set(ink); document.getElementById('VRButton').click(); }, [preset, ink]);
  await p.waitForFunction(() => __vrstar.renderer.xr.isPresenting, null, { timeout: 20000 });
  await p.evaluate(() => { const c = __vrstar; c.launchMission(); c.player.protect = 1e9; const V = c.ship.position.constructor; const f0 = c.flight.update.bind(c.flight); c.flight.update = (dt, k) => { f0(dt, k); const A = c.fighters.all.filter((f) => f.active && !f.dead), at = A.length ? A[0].model.position : new V(0, 180, -1000); c.ship.position.copy(at).add(new V(120, 60, 200)); c.ship.quaternion.setFromRotationMatrix(c.ship.matrix.clone().lookAt(c.ship.position, at, new V(0, 1, 0))); }; });
  await p.waitForTimeout(9000);
  const r = await p.evaluate(async () => { const R = __vrstar.renderer; let frames = 0; const f = R.render.bind(R); R.render = (s, c) => { if (s === __vrstar.scene) frames++; f(s, c); }; __c.n = {}; __c.bytes = {}; __c.on = true; await new Promise((ok) => { const t0 = performance.now(), w = () => (frames > 60 || performance.now() - t0 > 14000 ? ok() : setTimeout(w, 50)); w(); }); __c.on = false; return { frames, n: __c.n, bytes: __c.bytes }; });
  await p.close(); return { preset, ink, r, errs };
};
for (let i = 0; i < jobs.length; i += 3) for (const { preset, ink, r, errs } of await Promise.all(jobs.slice(i, i + 3).map(one))) {
  const per = (x) => +(x / r.frames).toFixed(1), all = Object.values(r.n).reduce((a, x) => a + x, 0);
  console.log(`== ${preset} ${ink ? 'COMIC INK' : 'classic'}: ${per(all)} orders a frame (${r.frames} frames) | ` + Object.entries(r.n).sort((a, z) => z[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${per(v)}`).join(', '));
  console.log('   sent: ' + Object.entries(r.bytes).sort((a, z) => z[1][1] - a[1][1]).slice(0, 8).map(([k, [n, x]]) => `${k} ${per(n)}x ${(x / r.frames / 1000).toFixed(1)} kB`).join(', '), errs.slice(0, 2));
}
await b.close();
