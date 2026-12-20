// Faction ship lineups (scripts/lineup/factions.html). Needs vite dev on :5199 and PW_PATH.  node scripts/shot-factions.mjs outdir
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 800 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:5199/scripts/lineup/factions.html'); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
const shots = (process.argv[3] || 'syndicate:front34,authority:front34,choir:front34,syndicate:rear34,authority:rear34,choir:rear34,capitals-syndicate:front34,capitals-authority:front34,capitals-choir:front34').split(',');
for (const s of shots) { const [g, v] = s.split(':'); await p.evaluate(([g, v]) => window.shot(g, v), [g, v]); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/${g}-${v}.png` }); }
console.log(errs.slice(0, 6).join('\n') || 'no errors'); await b.close();
