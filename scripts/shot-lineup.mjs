// Side-by-side portrait of Kestrel, Talon and Bass Drop (left to right) from several angles. Needs vite dev on :5199 and PW_PATH.  node scripts/shot-lineup.mjs outdir
const pw = await import(process.env.PW_PATH); const chromium = pw.chromium || pw.default.chromium;
const out = process.argv[2] || '/tmp';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1400, height: 560 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:5199/scripts/lineup/lineup.html'); await p.waitForFunction(() => window.ready, null, { timeout: 20000 });
for (const v of ['front34', 'side', 'top', 'rear34', 'under']) { await p.evaluate((v) => window.shot(v), v); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/lineup-${v}.png` }); }
console.log(errs.slice(0, 4).join('\n') || 'no errors'); await b.close();
