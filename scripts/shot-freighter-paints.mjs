// The freighter in every faction paint (scripts/lineup/freighter.html). Needs vite dev on :5199 and PW_PATH.  node scripts/shot-freighter-paints.mjs outdir
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1600, height: 700 } });
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:5199/scripts/lineup/freighter.html'); await p.waitForFunction(() => window.ready, null, { timeout: 20000 });
for (const v of ['front34', 'side', 'rear34']) { await p.evaluate((v) => window.shot(v), v); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/freighter-paints-${v}.png` }); }
console.log(errs.slice(0, 4).join('\n') || 'no errors'); await b.close();
