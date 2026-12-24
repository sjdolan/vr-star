// How much of the frame's game code is the AI's obstacle probing (ctx.solids calls) vs everything else.
// node scripts/perf-ai-split.mjs [map] [preset digit]   (needs vite on :5199). Steps the sim itself: 600 frames at 1/90 s.
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
const map = process.argv[2] || 'garrison', key = process.argv[3] || '5';
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, map);
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit' + key); await p.waitForTimeout(300); await p.keyboard.press('Space');
await p.waitForTimeout(5000);
const r = await p.evaluate(() => {
  const c = window.__vrstar; c.renderer.setAnimationLoop(null);
  const S = c.solids, T = { seg: 0, contact: 0, blocked: 0, nSeg: 0 };
  for (const k of ['segmentHit', 'contact', 'blocked']) {
    const f = S[k].bind(S);
    S[k] = (...a) => { const t = performance.now(); const v = f(...a); T[k === 'segmentHit' ? 'seg' : k] += performance.now() - t; if (k === 'segmentHit') T.nSeg++; return v; };
  }
  const N = 600, dt = 1 / 90; let ent = 0, worst = 0, rend = 0, nR = 0, calls = 0; const rts = []; const prog0 = c.renderer.info.programs.length;
  const fr = [];
  for (let i = 0; i < N; i++) {
    const s0 = T.seg + T.contact + T.blocked, t = performance.now();
    c.entities.update(dt, c); if (c.match) c.match.update(dt, c);
    const e = performance.now() - t; ent += e; fr.push([e, T.seg + T.contact + T.blocked - s0]);
    if (i % 3 === 0) { const t2 = performance.now(); c.renderer.render(c.scene, c.camera); const rt = performance.now() - t2; rend += rt; nR++; rts.push(rt); calls += c.renderer.info.render.calls; }
  }
  fr.sort((a, b) => b[0] - a[0]);
  const ai = (c.ships || []).length;
  return { frames: N, ships: ai, updateMs: +(ent / N).toFixed(2), solidsMs: +((T.seg + T.contact + T.blocked) / N).toFixed(2),
    segPerFrame: Math.round(T.nSeg / N), renderMs: +(rend / nR).toFixed(2), renderMed: +rts.sort((a,b)=>a-b)[rts.length>>1].toFixed(2), renderTop: rts.slice(-6).map((x)=>Math.round(x)), newPrograms: c.renderer.info.programs.length - prog0, calls: Math.round(calls / nR), contactMs: +(T.contact / N).toFixed(2), worst5: fr.slice(0, 5).map(([a, b]) => `${a.toFixed(1)}/${b.toFixed(1)}`) };
});
console.log(map, JSON.stringify(r));
await b.close();
