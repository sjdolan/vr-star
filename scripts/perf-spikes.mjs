// Find the slow frames of AI updates in a fleet fight: per spike, how many obstacle tests ran and in which calls.
// node scripts/perf-spikes.mjs [fleet|garrisonfleet] [secs]
const PWM = await import(process.env.PW_PATH || '/opt/node-tools/node_modules/playwright/index.js'); const { chromium } = PWM.default || PWM;
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 480, height: 270 } });
const s = process.argv[2] || 'fleet', secs = +(process.argv[3] || 40);
await p.goto('http://127.0.0.1:5199/?lobby&once'); await p.evaluate((m) => { localStorage.setItem('vrstar.map', m); localStorage.removeItem('vrstar.run'); }, s.startsWith('garrison') ? 'garrison' : 'orbit');
await p.reload(); await p.waitForTimeout(3500);
await p.keyboard.press('Digit9'); await p.waitForTimeout(300); await p.keyboard.press('Space'); await p.waitForTimeout(3000);
await p.evaluate(() => {
  const c = window.__vrstar, S = c.solids; window.__spk = [];
  const cnt = { seg: 0, contact: 0, blocked: 0 };
  for (const k of ['segmentHit', 'contact', 'blocked']) { const f = S[k]; S[k] = function (...a) { cnt[k === 'segmentHit' ? 'seg' : k]++; return f.apply(this, a); }; }
  for (const e of c.entities.list) { if (!e.enemy) continue; const u = e.update, f = e.enemy;
    e.update = function (...a) { cnt.seg = cnt.contact = cnt.blocked = 0; const st0 = f.state; const t0 = performance.now(); u.apply(this, a); const d = performance.now() - t0;
      if (d > 4) window.__spk.push({ ms: +d.toFixed(1), name: f.name, cls: f.cls, state: st0 + '>' + f.state, dead: f.dead, ...cnt }); }; }
});
await p.waitForTimeout(secs * 1000);
const r = await p.evaluate(() => window.__spk.sort((a, b) => b.ms - a.ms).slice(0, 25));
for (const x of r) console.log(JSON.stringify(x));
await b.close();
