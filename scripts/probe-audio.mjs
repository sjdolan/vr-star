// Counts WebAudio nodes created per second and AudioContexts made, duel vs Fleet 5v5, Rhythm on.
// Needs vite on PORT (default 5199) and PW_PATH.
const PWM = await import(process.env.PW_PATH); const { chromium } = PWM.default || PWM;
const port = process.env.PORT || 5199;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.addInitScript(() => {
  window.__au = { ctx: 0, nodes: {}, total: 0 };
  const AC = window.AudioContext;
  window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__au.ctx++; } };
  for (const k of Object.getOwnPropertyNames(BaseAudioContext.prototype)) {
    if (!k.startsWith('create')) continue;
    const f = BaseAudioContext.prototype[k];
    BaseAudioContext.prototype[k] = function (...a) { window.__au.nodes[k] = (window.__au.nodes[k] || 0) + 1; window.__au.total++; return f.apply(this, a); };
  }
});
await p.goto(`http://127.0.0.1:${port}/?lobby`); await p.evaluate(() => { localStorage.setItem('vrstar.rhythmOn', '1'); });
for (const [key, label] of [['Digit1', 'duel'], ['Digit5', 'fleet5']]) {
  await p.goto(`http://127.0.0.1:${port}/?lobby`); await p.waitForTimeout(3500);
  await p.keyboard.press(key); await p.waitForTimeout(300);
  await p.keyboard.press('Space'); await p.waitForTimeout(4000);
  const a = await p.evaluate(() => ({ ...window.__au, nodes: { ...window.__au.nodes }, t: performance.now(), rh: !!(window.__vrstar.rhythm && window.__vrstar.rhythm.active) }));
  await p.waitForTimeout(10000);
  const z = await p.evaluate(() => ({ ...window.__au, nodes: { ...window.__au.nodes }, t: performance.now() }));
  const s = (z.t - a.t) / 1000, per = {};
  for (const k in z.nodes) per[k] = +(((z.nodes[k] - (a.nodes[k] || 0)) / s).toFixed(1));
  console.log(label, 'rhythm', a.rh, 'contexts', z.ctx, 'nodes/s', ((z.total - a.total) / s).toFixed(1), JSON.stringify(per));
}
console.log(errs.join('\n') || 'no errors'); await b.close();
